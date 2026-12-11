import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { tr } from '../../shared/i18n';
import type { AiAgentCategory, AiAgentStatus, ResolvedLanguage } from '../../shared/types';

export interface AiSessionEvent {
  agentId: string;
  agentName: string;
  category: AiAgentCategory;
  status: AiAgentStatus;
  model?: string;
  title: string;
  message: string;
  progress?: number;
  isNewRequest?: boolean;
  shouldAlert: boolean;
  sound: boolean;
  flash: boolean;
  actionable?: boolean;
  appTarget?: string;
}

interface WatchedFileMeta {
  provider: 'antigravity' | 'codex' | 'claude' | 'gemini' | 'vscode-chat' | 'cline' | 'roo';
  filePath: string;
  editorName?: string;
}

const INTERACTIVE_TOOL_RE =
  /ask_question|askuserquestion|ask_followup_question|request_feedback|confirm|request_user_input|approval|permission|followup_question/i;

const QUESTION_PHRASE_RE =
  /(bạn muốn|có muốn|chọn cách|bạn chọn|xác nhận|cho phép|tiếp tục không|đồng ý không|ý bạn|bạn cần|lựa chọn nào|nên làm cách nào|chạy tiếp không|should i\b|would you like\b|do you want\b|please confirm|which option|let me know|awaiting your|need your input|can i proceed|ready to proceed|want me to\b|shall i\b|do you prefer\b|please approve)/i;

/**
 * Detects whether an AI assistant's response is asking the user a question or requesting
 * approval/confirmation rather than simply reporting a finished task.
 */
export function detectNeedsUserReply(text: string, toolNames: string[] = []): boolean {
  if (toolNames.some((n) => INTERACTIVE_TOOL_RE.test(n))) {
    return true;
  }
  const clean = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;
  // Inspect the tail of the message (last ~220 chars) where questions/confirmations live
  const tail = clean.slice(-220);
  if (/\?["'”’)\]]*\s*$/.test(tail)) return true;
  if (tail.includes('?') && tail.length - tail.lastIndexOf('?') <= 95) return true;
  return QUESTION_PHRASE_RE.test(tail);
}

function cleanSnippet(raw: unknown, maxLen = 135): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return cleanSnippet(content, 240);
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const item of content) {
      if (typeof item === 'string') {
        parts.push(item);
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        if (typeof rec.text === 'string') parts.push(rec.text);
        else if (typeof rec.content === 'string') parts.push(rec.content);
        else if (typeof rec.value === 'string') parts.push(rec.value);
      }
    }
    return cleanSnippet(parts.join(' '), 240);
  }
  return '';
}

function formatDurationMs(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${min}m${rem}s`;
}

function shortHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Resolves VS Code / Cursor / Windsurf / VSCodium User data directories across
 * Windows (%APPDATA%), macOS (~/Library/Application Support), and Linux (~/.config).
 */
function getEditorUserDirs(): Array<{ editorName: string; userDir: string }> {
  const home = os.homedir();
  const base =
    process.platform === 'win32'
      ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
      : process.platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support')
        : process.env.XDG_CONFIG_HOME || path.join(home, '.config');

  return [
    { editorName: 'Visual Studio Code', userDir: path.join(base, 'Code', 'User') },
    { editorName: 'Visual Studio Code', userDir: path.join(base, 'Code - Insiders', 'User') },
    { editorName: 'Cursor', userDir: path.join(base, 'Cursor', 'User') },
    { editorName: 'Windsurf', userDir: path.join(base, 'Windsurf', 'User') },
    { editorName: 'VSCodium', userDir: path.join(base, 'VSCodium', 'User') },
  ];
}

/**
 * Watches real local AI agent transcript logs across Windows, macOS, and Linux:
 * - Antigravity, Codex, Claude Code, Gemini CLI (incremental JSONL byte-offset streaming)
 * - VS Code / Cursor / Windsurf Copilot Chat Sessions + Cline & Roo Code extensions (JSON snapshot diffing)
 *
 * Detects task start, tool execution, AI follow-up questions / approval prompts, errors,
 * and task completions with zero manual curl required.
 */
export class AiSessionWatcher {
  private readonly fileOffsets = new Map<string, number>();
  private readonly fileCarry = new Map<string, string>();
  private readonly jsonState = new Map<
    string,
    { mtimeMs: number; size: number; lastKey: string; lastPhase: string }
  >();
  private readonly lastAlertKey = new Map<string, number>();
  private cachedCandidates: WatchedFileMeta[] = [];
  private lastDiscoverAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private initialized = false;
  private startedAt = 0;
  private lineSeq = 0;

  constructor(
    private readonly getLang: () => ResolvedLanguage,
    private readonly onEvent: (ev: AiSessionEvent) => void,
  ) {}

  public start(): void {
    if (this.timer) return;
    this.startedAt = Date.now();
    this.initialized = false;
    void this.poll();
    this.timer = setInterval(() => {
      void this.poll();
    }, 1200);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const now = Date.now();
      if (!this.initialized || now - this.lastDiscoverAt >= 12_000) {
        this.cachedCandidates = await this.discoverRecentFiles();
        this.lastDiscoverAt = now;
      }
      const candidates = this.cachedCandidates;
      const activeSet = new Set<string>();

      for (const meta of candidates) {
        activeSet.add(meta.filePath);
        let stat: { size: number; mtimeMs: number };
        try {
          const st = await fs.stat(meta.filePath);
          stat = { size: st.size, mtimeMs: st.mtimeMs };
        } catch {
          continue;
        }

        // JSON snapshot providers (VS Code Copilot Chat, Cline, Roo Code)
        if (meta.provider === 'vscode-chat' || meta.provider === 'cline' || meta.provider === 'roo') {
          await this.pollJsonSnapshot(meta, stat);
          continue;
        }

        // Incremental JSONL stream providers (Antigravity, Codex, Claude Code, Gemini CLI)
        if (!this.initialized) {
          this.fileOffsets.set(meta.filePath, stat.size);
          continue;
        }

        const prevOffset = this.fileOffsets.get(meta.filePath);
        if (prevOffset === undefined) {
          const startFrom = stat.mtimeMs >= this.startedAt - 4000 ? 0 : stat.size;
          this.fileOffsets.set(meta.filePath, startFrom);
          if (stat.size > startFrom) {
            await this.readDelta(meta, startFrom, stat.size);
          }
          continue;
        }

        if (stat.size < prevOffset) {
          this.fileOffsets.set(meta.filePath, 0);
          this.fileCarry.delete(meta.filePath);
          if (stat.size > 0) {
            await this.readDelta(meta, 0, stat.size);
          }
        } else if (stat.size > prevOffset) {
          await this.readDelta(meta, prevOffset, stat.size);
        }
      }

      if (this.fileOffsets.size > 100) {
        for (const key of this.fileOffsets.keys()) {
          if (!activeSet.has(key)) {
            this.fileOffsets.delete(key);
            this.fileCarry.delete(key);
          }
        }
      }
      if (this.jsonState.size > 80) {
        for (const key of this.jsonState.keys()) {
          if (!activeSet.has(key)) {
            this.jsonState.delete(key);
          }
        }
      }
      for (const [k, ts] of this.lastAlertKey) {
        if (now - ts > 60_000) this.lastAlertKey.delete(k);
      }

      this.initialized = true;
    } finally {
      this.polling = false;
    }
  }

  private async readDelta(
    meta: WatchedFileMeta,
    fromByte: number,
    toByte: number,
  ): Promise<void> {
    const maxChunk = 512 * 1024;
    const start = toByte - fromByte > maxChunk ? toByte - maxChunk : fromByte;
    const length = toByte - start;
    if (length <= 0) return;

    let chunkText = '';
    let fh: fs.FileHandle | null = null;
    try {
      fh = await fs.open(meta.filePath, 'r');
      const buf = Buffer.allocUnsafe(length);
      const { bytesRead } = await fh.read(buf, 0, length, start);
      this.fileOffsets.set(meta.filePath, start + bytesRead);
      chunkText = buf.subarray(0, bytesRead).toString('utf8');
    } catch {
      return;
    } finally {
      await fh?.close().catch(() => undefined);
    }

    const combined = (this.fileCarry.get(meta.filePath) ?? '') + chunkText;
    const lines = combined.split(/\r?\n/);
    const trailing = lines.pop() ?? '';
    this.fileCarry.set(meta.filePath, trailing.length > 64_000 ? '' : trailing);

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || !trimmed.startsWith('{')) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        continue;
      }
      this.lineSeq += 1;
      this.handleRecord(meta, parsed);
    }
  }

  private async pollJsonSnapshot(
    meta: WatchedFileMeta,
    stat: { size: number; mtimeMs: number },
  ): Promise<void> {
    if (stat.size <= 2 || stat.size > 6 * 1024 * 1024) return;
    const prev = this.jsonState.get(meta.filePath);

    if (!this.initialized) {
      this.jsonState.set(meta.filePath, {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        lastKey: 'baseline',
        lastPhase: 'baseline',
      });
      return;
    }

    if (prev && prev.mtimeMs === stat.mtimeMs && prev.size === stat.size) {
      return;
    }

    // Newly discovered file created before watcher started -> anchor silently
    if (!prev && stat.mtimeMs < this.startedAt - 4000) {
      this.jsonState.set(meta.filePath, {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        lastKey: 'baseline',
        lastPhase: 'baseline',
      });
      return;
    }

    let raw = '';
    try {
      raw = await fs.readFile(meta.filePath, 'utf8');
    } catch {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    const lang = this.getLang();
    const editor = meta.editorName || 'Visual Studio Code';

    if (meta.provider === 'vscode-chat' && parsed && typeof parsed === 'object') {
      const doc = parsed as Record<string, unknown>;
      const reqs = Array.isArray(doc.requests) ? doc.requests : [];
      const last = reqs[reqs.length - 1] as Record<string, unknown> | undefined;
      if (!last) return;

      const reqId = String(last.requestId || reqs.length);
      const isCanceled = Boolean(last.isCanceled);
      const hasResult = Boolean(last.result && typeof last.result === 'object');
      const responseItems = Array.isArray(last.response) ? last.response : [];
      const responseText = extractTextFromContent(responseItems);
      const userMsgObj = last.message as Record<string, unknown> | undefined;
      const userText = cleanSnippet(userMsgObj?.text ?? '', 100);
      const agentObj = last.agent as Record<string, unknown> | undefined;
      const modelId =
        typeof last.modelId === 'string' && last.modelId
          ? last.modelId.replace(/^copilot\//i, '')
          : undefined;
      const agentLabel =
        editor === 'Cursor'
          ? 'Cursor AI'
          : editor === 'Windsurf'
            ? 'Windsurf AI'
            : typeof agentObj?.name === 'string' && agentObj.name
              ? `VS Code • ${agentObj.name}`
              : 'VS Code Copilot';
      const agentId =
        editor === 'Cursor'
          ? 'auto-cursor'
          : editor === 'Windsurf'
            ? 'auto-windsurf'
            : 'auto-copilot';

      const phase = isCanceled ? 'canceled' : hasResult ? 'done' : 'thinking';
      const key = `${reqId}:${phase}:${shortHash(responseText.slice(-80))}`;
      if (prev && prev.lastKey === key) {
        prev.mtimeMs = stat.mtimeMs;
        prev.size = stat.size;
        return;
      }

      this.jsonState.set(meta.filePath, {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        lastKey: key,
        lastPhase: phase,
      });

      if (phase === 'thinking') {
        this.emitDedup(`vsc-think:${meta.filePath}:${reqId}`, {
          agentId,
          agentName: agentLabel,
          category: 'ide',
          status: 'thinking',
          model: modelId,
          title: tr(lang, `${agentLabel} đang trả lời`, `${agentLabel} thinking`),
          message: userText || tr(lang, 'Đang xử lý yêu cầu trong IDE...', 'Processing prompt in IDE...'),
          isNewRequest: prev?.lastPhase !== 'thinking',
          shouldAlert: false,
          sound: false,
          flash: false,
          appTarget: editor,
        });
      } else if (phase === 'done') {
        const asksUser = detectNeedsUserReply(responseText);
        const status: AiAgentStatus = asksUser ? 'waiting' : 'done';
        this.emitDedup(`vsc-done:${meta.filePath}:${reqId}:${status}`, {
          agentId,
          agentName: agentLabel,
          category: 'ide',
          status,
          model: modelId,
          title: asksUser
            ? tr(lang, `${agentLabel} đang hỏi bạn!`, `${agentLabel} asked a question!`)
            : tr(lang, `${agentLabel} đã trả lời xong!`, `${agentLabel} finished replying!`),
          message:
            cleanSnippet(responseText, 140) ||
            tr(lang, 'Đã có câu trả lời mới trong VS Code', 'New reply ready in IDE'),
          progress: asksUser ? undefined : 100,
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: asksUser,
          appTarget: editor,
        });
      }
      return;
    }

    // Cline / Roo Code / Kilo Code ui_messages.json array
    if ((meta.provider === 'cline' || meta.provider === 'roo') && Array.isArray(parsed)) {
      const last = parsed[parsed.length - 1] as Record<string, unknown> | undefined;
      if (!last) return;
      const ts = String(last.ts ?? parsed.length);
      const msgType = String(last.type ?? '');
      const askKind = String(last.ask ?? '');
      const sayKind = String(last.say ?? '');
      const text = cleanSnippet(last.text ?? '', 180);
      const key = `${ts}:${msgType}:${askKind}:${sayKind}`;

      if (prev && prev.lastKey === key) {
        prev.mtimeMs = stat.mtimeMs;
        prev.size = stat.size;
        return;
      }
      this.jsonState.set(meta.filePath, {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        lastKey: key,
        lastPhase: msgType,
      });

      const agentName = meta.provider === 'roo' ? 'Roo Code' : 'Cline';
      const agentId = meta.provider === 'roo' ? 'auto-roo-code' : 'auto-cline';

      if (msgType === 'ask' && askKind && askKind !== 'resume_task') {
        const isComplete = askKind === 'completion_result' && !detectNeedsUserReply(text);
        const status: AiAgentStatus = isComplete ? 'done' : 'waiting';
        this.emitDedup(`cline-ask:${meta.filePath}:${ts}`, {
          agentId,
          agentName,
          category: 'ide',
          status,
          title: isComplete
            ? tr(lang, `${agentName} đã hoàn thành task!`, `${agentName} task complete!`)
            : tr(lang, `${agentName} cần bạn phản hồi!`, `${agentName} needs your input!`),
          message:
            text ||
            tr(lang, 'AI trong VS Code đang chờ bạn xác nhận/trả lời', 'VS Code AI is waiting for your input'),
          progress: isComplete ? 100 : undefined,
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: !isComplete,
          appTarget: editor,
        });
      } else if (msgType === 'say' && sayKind === 'completion_result') {
        const asksUser = detectNeedsUserReply(text);
        this.emitDedup(`cline-say:${meta.filePath}:${ts}`, {
          agentId,
          agentName,
          category: 'ide',
          status: asksUser ? 'waiting' : 'done',
          title: asksUser
            ? tr(lang, `${agentName} đang hỏi bạn!`, `${agentName} asked a question!`)
            : tr(lang, `${agentName} đã hoàn thành!`, `${agentName} completed!`),
          message: text || tr(lang, 'Đã xử lý xong tác vụ trong VS Code', 'Task completed in VS Code'),
          progress: asksUser ? undefined : 100,
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: asksUser,
          appTarget: editor,
        });
      }
    }
  }

  private emitDedup(dedupKey: string, event: AiSessionEvent, cooldownMs = 1200): void {
    const now = Date.now();
    const prev = this.lastAlertKey.get(dedupKey);
    if (event.shouldAlert && prev && now - prev < cooldownMs) {
      return;
    }
    if (event.shouldAlert) {
      this.lastAlertKey.set(dedupKey, now);
    }
    this.onEvent(event);
  }

  private handleRecord(meta: WatchedFileMeta, rec: Record<string, unknown>): void {
    const lang = this.getLang();

    if (meta.provider === 'antigravity') {
      const type = String(rec.type ?? '');
      const status = String(rec.status ?? '');
      const model = typeof rec.model === 'string' && rec.model ? rec.model : undefined;
      const toolCalls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
      const content = extractTextFromContent(rec.content);

      if (type === 'USER_INPUT') {
        this.emitDedup(`ag-req:${meta.filePath}`, {
          agentId: 'auto-antigravity',
          agentName: 'Antigravity',
          category: 'ide',
          status: 'thinking',
          model,
          title: tr(lang, 'Antigravity đang xử lý yêu cầu', 'Antigravity processing request'),
          message:
            cleanSnippet(content) ||
            tr(lang, 'Đã nhận prompt mới — đang suy nghĩ...', 'Received new prompt — thinking...'),
          isNewRequest: true,
          shouldAlert: false,
          sound: false,
          flash: false,
          appTarget: 'Antigravity',
        });
        return;
      }

      if (type === 'PLANNER_RESPONSE') {
        if (toolCalls.length > 0) {
          const names = toolCalls
            .map((tc) => {
              if (tc && typeof tc === 'object') {
                const r = tc as Record<string, unknown>;
                return String(r.name || r.tool || '');
              }
              return '';
            })
            .filter(Boolean);

          const needsUser = detectNeedsUserReply('', names);
          if (needsUser) {
            this.emitDedup(`ag-wait:${meta.filePath}:${rec.step_index ?? this.lineSeq}`, {
              agentId: 'auto-antigravity',
              agentName: 'Antigravity',
              category: 'ide',
              status: 'waiting',
              model,
              title: tr(lang, 'Antigravity đang hỏi / cần bạn duyệt!', 'Antigravity needs your input!'),
              message:
                cleanSnippet(content) ||
                tr(
                  lang,
                  'AI vừa gửi câu hỏi xác nhận — nhấn để mở xem',
                  'AI asked a question — click to respond',
                ),
              shouldAlert: true,
              sound: true,
              flash: true,
              actionable: true,
              appTarget: 'Antigravity',
            });
          } else {
            this.emitDedup(`ag-run:${meta.filePath}`, {
              agentId: 'auto-antigravity',
              agentName: 'Antigravity',
              category: 'ide',
              status: 'running',
              model,
              title: tr(lang, 'Antigravity đang chạy công cụ', 'Antigravity running tools'),
              message:
                names.length > 0
                  ? tr(lang, `Đang gọi: ${names.slice(0, 3).join(', ')}`, `Running: ${names.slice(0, 3).join(', ')}`)
                  : tr(lang, 'Đang thực thi tác vụ...', 'Executing task...'),
              shouldAlert: false,
              sound: false,
              flash: false,
              appTarget: 'Antigravity',
            });
          }
          return;
        }

        // Final assistant reply without tool calls -> distinguish Question/Waiting vs Task Done!
        if (status === 'DONE' && content) {
          const asksUser = detectNeedsUserReply(content);
          const uniqueKey = `${rec.step_index ?? this.lineSeq}:${shortHash(content)}`;
          this.emitDedup(`ag-fin:${meta.filePath}:${uniqueKey}`, {
            agentId: 'auto-antigravity',
            agentName: 'Antigravity',
            category: 'ide',
            status: asksUser ? 'waiting' : 'done',
            model,
            title: asksUser
              ? tr(lang, 'Antigravity đang hỏi lại bạn!', 'Antigravity asked a follow-up!')
              : tr(lang, 'Antigravity đã hoàn thành!', 'Antigravity task complete!'),
            message: cleanSnippet(content),
            progress: asksUser ? undefined : 100,
            shouldAlert: true,
            sound: true,
            flash: true,
            actionable: asksUser,
            appTarget: 'Antigravity',
          });
        }
        return;
      }

      if (type === 'ERROR_MESSAGE') {
        this.emitDedup(`ag-err:${meta.filePath}:${rec.step_index ?? this.lineSeq}`, {
          agentId: 'auto-antigravity',
          agentName: 'Antigravity',
          category: 'ide',
          status: 'error',
          model,
          title: tr(lang, 'Antigravity gặp lỗi', 'Antigravity encountered an error'),
          message:
            cleanSnippet(content) ||
            tr(lang, 'Một bước xử lý vừa báo lỗi — kiểm tra ngay', 'A task step reported an error'),
          shouldAlert: true,
          sound: true,
          flash: true,
          appTarget: 'Antigravity',
        });
      }
      return;
    }

    if (meta.provider === 'codex') {
      const type = String(rec.type ?? '');
      const payload = (rec.payload && typeof rec.payload === 'object'
        ? rec.payload
        : {}) as Record<string, unknown>;
      const pType = String(payload.type ?? '');
      const pRole = String(payload.role ?? '');
      const codexModel =
        typeof payload.model === 'string' && payload.model
          ? payload.model
          : typeof rec.model === 'string' && rec.model
            ? rec.model
            : undefined;

      if ((type === 'turn_context' || type === 'session_meta') && codexModel) {
        this.emitDedup(`codex-model:${meta.filePath}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: 'thinking',
          model: codexModel,
          title: tr(lang, `Codex (${codexModel})`, `Codex (${codexModel})`),
          message: tr(lang, 'Đang khởi tạo phiên làm việc...', 'Starting turn...'),
          shouldAlert: false,
          sound: false,
          flash: false,
          appTarget: 'Codex',
        });
        return;
      }

      if (type === 'response_item' && pType === 'message' && pRole === 'user') {
        const text = extractTextFromContent(payload.content);
        this.emitDedup(`codex-req:${meta.filePath}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: 'thinking',
          model: codexModel,
          title: tr(lang, 'Codex đang xử lý yêu cầu', 'Codex processing request'),
          message: cleanSnippet(text) || tr(lang, 'Đang suy nghĩ...', 'Thinking...'),
          isNewRequest: true,
          shouldAlert: false,
          sound: false,
          flash: false,
          appTarget: 'Codex',
        });
        return;
      }

      if (type === 'response_item' && (pType === 'reasoning' || pType === 'function_call' || pType === 'custom_tool_call')) {
        const fnName = typeof payload.name === 'string' ? payload.name : '';
        const asksUser = detectNeedsUserReply('', fnName ? [fnName] : []);
        this.emitDedup(`codex-run:${meta.filePath}:${asksUser ? this.lineSeq : 'run'}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: asksUser ? 'waiting' : pType === 'reasoning' ? 'thinking' : 'running',
          title: asksUser
            ? tr(lang, 'Codex đang hỏi bạn!', 'Codex needs your input!')
            : tr(lang, 'Codex đang thực thi', 'Codex working'),
          message: fnName
            ? tr(lang, `Đang chạy: ${fnName}`, `Running: ${fnName}`)
            : tr(lang, 'Đang phân tích và viết mã...', 'Analyzing and coding...'),
          shouldAlert: asksUser,
          sound: asksUser,
          flash: asksUser,
          actionable: asksUser,
          appTarget: 'Codex',
        });
        return;
      }

      if (type === 'event_msg' && pType === 'task_complete') {
        const dur = formatDurationMs(
          typeof payload.duration_ms === 'number' ? payload.duration_ms : undefined,
        );
        const rawMsg = typeof payload.last_agent_message === 'string' ? payload.last_agent_message : '';
        const msg = cleanSnippet(rawMsg);
        const asksUser = detectNeedsUserReply(rawMsg);
        const suffix = dur ? ` (${dur})` : '';
        const uniqueKey = `${payload.turn_id ?? this.lineSeq}:${shortHash(rawMsg)}`;
        this.emitDedup(`codex-done:${meta.filePath}:${uniqueKey}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: asksUser ? 'waiting' : 'done',
          title: asksUser
            ? tr(lang, `Codex đang hỏi bạn!${suffix}`, `Codex asked a question!${suffix}`)
            : tr(lang, `Codex đã hoàn thành task!${suffix}`, `Codex task complete!${suffix}`),
          message:
            msg || tr(lang, 'Codex đã xử lý xong yêu cầu của bạn', 'Codex finished your request'),
          progress: asksUser ? undefined : 100,
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: asksUser,
          appTarget: 'Codex',
        });
        return;
      }

      if (type === 'event_msg' && /approval|request_user_input|permission/i.test(pType)) {
        this.emitDedup(`codex-wait:${meta.filePath}:${pType}:${this.lineSeq}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: 'waiting',
          title: tr(lang, 'Codex đang chờ bạn duyệt!', 'Codex waiting for approval!'),
          message:
            cleanSnippet(payload.reason || payload.command || payload.message) ||
            tr(lang, 'Cần bạn xác nhận thao tác trong Codex', 'Approval needed in Codex'),
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: true,
          appTarget: 'Codex',
        });
        return;
      }

      if (type === 'event_msg' && (pType === 'error' || pType === 'turn_aborted')) {
        this.emitDedup(`codex-err:${meta.filePath}:${pType}:${this.lineSeq}`, {
          agentId: 'auto-codex',
          agentName: 'Codex',
          category: 'agent',
          status: 'error',
          title: tr(lang, 'Codex báo lỗi / đã dừng', 'Codex error / aborted'),
          message:
            cleanSnippet(payload.message || payload.reason) ||
            tr(lang, 'Phiên Codex vừa dừng bất thường', 'Codex turn ended with an error'),
          shouldAlert: true,
          sound: true,
          flash: true,
          appTarget: 'Codex',
        });
      }
      return;
    }

    if (meta.provider === 'claude') {
      const type = String(rec.type ?? '');
      const message = (rec.message && typeof rec.message === 'object'
        ? rec.message
        : {}) as Record<string, unknown>;
      const model = typeof message.model === 'string' ? message.model : undefined;

      if (type === 'user' && !rec.isMeta) {
        const contentArr = Array.isArray(message.content) ? message.content : [];
        const isToolResult = contentArr.some(
          (c) => c && typeof c === 'object' && (c as Record<string, unknown>).type === 'tool_result',
        );
        if (!isToolResult) {
          const text = extractTextFromContent(message.content);
          this.emitDedup(`claude-req:${meta.filePath}`, {
            agentId: 'auto-claude-code',
            agentName: 'Claude Code',
            category: 'agent',
            status: 'thinking',
            model,
            title: tr(lang, 'Claude Code đang xử lý', 'Claude Code thinking'),
            message: cleanSnippet(text) || tr(lang, 'Đang nhận yêu cầu mới...', 'Processing prompt...'),
            isNewRequest: true,
            shouldAlert: false,
            sound: false,
            flash: false,
            appTarget: 'Claude Code',
          });
        }
        return;
      }

      if (type === 'assistant') {
        const stopReason = String(message.stop_reason ?? '');
        const text = extractTextFromContent(message.content);
        const contentArr = Array.isArray(message.content) ? message.content : [];
        const toolUseNames = contentArr
          .filter((c) => c && typeof c === 'object' && (c as Record<string, unknown>).type === 'tool_use')
          .map((c) => String((c as Record<string, unknown>).name || ''))
          .filter(Boolean);

        if (stopReason === 'tool_use') {
          const asksUser = detectNeedsUserReply('', toolUseNames);
          this.emitDedup(
            `claude-run:${meta.filePath}:${asksUser ? String(rec.uuid ?? this.lineSeq) : 'tool'}`,
            {
              agentId: 'auto-claude-code',
              agentName: 'Claude Code',
              category: 'agent',
              status: asksUser ? 'waiting' : 'running',
              model,
              title: asksUser
                ? tr(lang, 'Claude Code đang hỏi bạn!', 'Claude Code needs your input!')
                : tr(lang, 'Claude Code đang chạy công cụ', 'Claude Code running tool'),
              message:
                cleanSnippet(text) ||
                (toolUseNames.length > 0
                  ? tr(lang, `Đang gọi: ${toolUseNames.slice(0, 3).join(', ')}`, `Running: ${toolUseNames.slice(0, 3).join(', ')}`)
                  : tr(lang, 'Đang thực thi lệnh / chỉnh sửa tệp...', 'Running tools...')),
              shouldAlert: asksUser,
              sound: asksUser,
              flash: asksUser,
              actionable: asksUser,
              appTarget: 'Claude Code',
            },
          );
        } else if (stopReason === 'end_turn' || (text && !stopReason)) {
          const asksUser = detectNeedsUserReply(text);
          const uniqueKey = `${rec.uuid ?? this.lineSeq}:${shortHash(text)}`;
          this.emitDedup(`claude-done:${meta.filePath}:${uniqueKey}`, {
            agentId: 'auto-claude-code',
            agentName: 'Claude Code',
            category: 'agent',
            status: asksUser ? 'waiting' : 'done',
            model,
            title: asksUser
              ? tr(lang, 'Claude Code đang hỏi lại bạn!', 'Claude Code asked a question!')
              : tr(lang, 'Claude Code đã hoàn thành!', 'Claude Code task complete!'),
            message:
              cleanSnippet(text) ||
              tr(lang, 'Claude Code đã trả lời xong', 'Claude Code finished its response'),
            progress: asksUser ? undefined : 100,
            shouldAlert: true,
            sound: true,
            flash: true,
            actionable: asksUser,
            appTarget: 'Claude Code',
          });
        }
      }
      return;
    }

    if (meta.provider === 'gemini') {
      const type = String(rec.type ?? rec.role ?? '').toLowerCase();
      const text = extractTextFromContent(rec.content);
      const gemModel = typeof rec.model === 'string' && rec.model ? rec.model : undefined;
      if (type === 'user') {
        this.emitDedup(`gemini-req:${meta.filePath}`, {
          agentId: 'auto-gemini-cli',
          agentName: 'Gemini CLI',
          category: 'agent',
          status: 'thinking',
          model: gemModel,
          title: tr(lang, 'Gemini CLI đang xử lý', 'Gemini CLI thinking'),
          message: cleanSnippet(text) || tr(lang, 'Đang suy nghĩ...', 'Thinking...'),
          isNewRequest: true,
          shouldAlert: false,
          sound: false,
          flash: false,
          appTarget: 'Gemini CLI',
        });
      } else if (type === 'gemini' || type === 'model' || type === 'assistant') {
        const asksUser = detectNeedsUserReply(text);
        const uniqueKey = `${rec.id ?? this.lineSeq}:${shortHash(text)}`;
        this.emitDedup(`gemini-done:${meta.filePath}:${uniqueKey}`, {
          agentId: 'auto-gemini-cli',
          agentName: 'Gemini CLI',
          category: 'agent',
          status: asksUser ? 'waiting' : 'done',
          model: gemModel,
          title: asksUser
            ? tr(lang, 'Gemini CLI đang hỏi bạn!', 'Gemini CLI asked a question!')
            : tr(lang, 'Gemini CLI đã hoàn thành!', 'Gemini CLI task complete!'),
          message:
            cleanSnippet(text) || tr(lang, 'Gemini CLI đã xử lý xong', 'Gemini CLI finished response'),
          progress: asksUser ? undefined : 100,
          shouldAlert: true,
          sound: true,
          flash: true,
          actionable: asksUser,
          appTarget: 'Gemini CLI',
        });
      }
    }
  }

  private async discoverRecentFiles(): Promise<WatchedFileMeta[]> {
    const home = os.homedir();
    const cutoffMs = Date.now() - 2 * 60 * 60 * 1000; // last 2 hours
    const results: WatchedFileMeta[] = [];

    // 1) Antigravity: ~/.gemini/antigravity/brain/<conv-id>/.system_generated/logs/transcript.jsonl
    const agBrain = path.join(home, '.gemini', 'antigravity', 'brain');
    try {
      const entries = await fs.readdir(agBrain, { withFileTypes: true });
      const checks = await Promise.all(
        entries
          .filter((e) => e.isDirectory() && e.name !== 'tempmediaStorage')
          .map(async (dir) => {
            const p = path.join(agBrain, dir.name, '.system_generated', 'logs', 'transcript.jsonl');
            try {
              const st = await fs.stat(p);
              if (st.mtimeMs >= cutoffMs) return { p, mtimeMs: st.mtimeMs };
            } catch {
              // No transcript
            }
            return null;
          }),
      );
      checks
        .filter((x): x is { p: string; mtimeMs: number } => x !== null)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, 12)
        .forEach((x) => results.push({ provider: 'antigravity', filePath: x.p }));
    } catch {
      // Directory not present
    }

    // 2) Codex: ~/.codex/sessions/YYYY/MM/DD/*.jsonl (today & yesterday)
    const now = new Date();
    const dates = [now, new Date(now.getTime() - 24 * 60 * 60 * 1000)];
    for (const d of dates) {
      const yyyy = String(d.getFullYear());
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dayDir = path.join(home, '.codex', 'sessions', yyyy, mm, dd);
      try {
        const files = await fs.readdir(dayDir, { withFileTypes: true });
        for (const f of files) {
          if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
          const p = path.join(dayDir, f.name);
          try {
            const st = await fs.stat(p);
            if (st.mtimeMs >= cutoffMs) results.push({ provider: 'codex', filePath: p });
          } catch {
            // Ignore transient
          }
        }
      } catch {
        // Day dir not present
      }
    }

    // 3) Claude Code: ~/.claude/projects/<proj>/*.jsonl
    const claudeProjects = path.join(home, '.claude', 'projects');
    try {
      const projDirs = await fs.readdir(claudeProjects, { withFileTypes: true });
      for (const dir of projDirs) {
        if (!dir.isDirectory()) continue;
        const projPath = path.join(claudeProjects, dir.name);
        try {
          const files = await fs.readdir(projPath, { withFileTypes: true });
          for (const f of files) {
            if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
            const p = path.join(projPath, f.name);
            try {
              const st = await fs.stat(p);
              if (st.mtimeMs >= cutoffMs) results.push({ provider: 'claude', filePath: p });
            } catch {
              // Ignore
            }
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Directory not present
    }

    // 4) Gemini CLI: ~/.gemini/tmp/<proj>/chats/*.jsonl
    const geminiTmp = path.join(home, '.gemini', 'tmp');
    try {
      const projDirs = await fs.readdir(geminiTmp, { withFileTypes: true });
      for (const dir of projDirs) {
        if (!dir.isDirectory()) continue;
        const chatsDir = path.join(geminiTmp, dir.name, 'chats');
        try {
          const files = await fs.readdir(chatsDir, { withFileTypes: true });
          for (const f of files) {
            if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
            const p = path.join(chatsDir, f.name);
            try {
              const st = await fs.stat(p);
              if (st.mtimeMs >= cutoffMs) results.push({ provider: 'gemini', filePath: p });
            } catch {
              // Ignore
            }
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Directory not present
    }

    // 5) VS Code / Cursor / Windsurf / VSCodium: Copilot Chat + Cline + Roo Code (Windows/macOS/Linux)
    const editorDirs = getEditorUserDirs();
    for (const { editorName, userDir } of editorDirs) {
      // 5a) Workspace Copilot Chat sessions
      const wsStorage = path.join(userDir, 'workspaceStorage');
      try {
        const wsEntries = await fs.readdir(wsStorage, { withFileTypes: true });
        for (const ws of wsEntries) {
          if (!ws.isDirectory()) continue;
          const chatDir = path.join(wsStorage, ws.name, 'chatSessions');
          try {
            const chatSt = await fs.stat(chatDir);
            if (chatSt.mtimeMs < cutoffMs) continue;
            const files = await fs.readdir(chatDir, { withFileTypes: true });
            for (const f of files) {
              if (!f.isFile() || !f.name.endsWith('.json')) continue;
              const p = path.join(chatDir, f.name);
              const st = await fs.stat(p).catch(() => null);
              if (st && st.mtimeMs >= cutoffMs) {
                results.push({ provider: 'vscode-chat', filePath: p, editorName });
              }
            }
          } catch {
            // No chatSessions in this workspace
          }
        }
      } catch {
        // Editor not installed
      }

      // 5b) Empty-window Copilot Chat sessions
      const emptyChats = path.join(userDir, 'globalStorage', 'emptyWindowChatSessions');
      try {
        const files = await fs.readdir(emptyChats, { withFileTypes: true });
        for (const f of files) {
          if (!f.isFile() || !f.name.endsWith('.json')) continue;
          const p = path.join(emptyChats, f.name);
          const st = await fs.stat(p).catch(() => null);
          if (st && st.mtimeMs >= cutoffMs) {
            results.push({ provider: 'vscode-chat', filePath: p, editorName });
          }
        }
      } catch {
        // Not present
      }

      // 5c) Third-party VS Code AI extensions: Cline & Roo Code & Kilo Code
      const extTargets: Array<{ dir: string; provider: 'cline' | 'roo' }> = [
        { dir: path.join(userDir, 'globalStorage', 'saoudrizwan.claude-dev', 'tasks'), provider: 'cline' },
        { dir: path.join(userDir, 'globalStorage', 'rooveterinaryinc.roo-cline', 'tasks'), provider: 'roo' },
        { dir: path.join(userDir, 'globalStorage', 'kilocode.kilo-code', 'tasks'), provider: 'roo' },
      ];
      for (const ext of extTargets) {
        try {
          const taskDirs = await fs.readdir(ext.dir, { withFileTypes: true });
          for (const td of taskDirs) {
            if (!td.isDirectory()) continue;
            const p = path.join(ext.dir, td.name, 'ui_messages.json');
            const st = await fs.stat(p).catch(() => null);
            if (st && st.mtimeMs >= cutoffMs) {
              results.push({ provider: ext.provider, filePath: p, editorName });
            }
          }
        } catch {
          // Extension not installed
        }
      }
    }

    return results;
  }
}
