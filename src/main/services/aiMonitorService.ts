import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { tr } from '../../shared/i18n';
import type {
  ActivitySeverity,
  AiAgentCategory,
  AiAgentSession,
  AiAgentStatus,
  AiAlertEvent,
  AiMonitorSnapshot,
  AiWebhookPayloadInput,
  LiveActivity,
  ResolvedLanguage,
} from '../../shared/types';
import { AiSessionWatcher, detectNeedsUserReply, type AiSessionEvent } from './aiSessionWatcher';

const execFileAsync = promisify(execFile);

interface ProcessRule {
  id: string;
  name: string;
  category: AiAgentCategory;
  match: (imageNameLower: string, cmdLineLower: string) => boolean;
  defaultPort?: number;
}

interface PortRule {
  port: number;
  id: string;
  name: string;
  category: AiAgentCategory;
  requireProcessPattern?: RegExp;
}

const PROCESS_RULES: ProcessRule[] = [
  {
    id: 'auto-antigravity',
    name: 'Antigravity',
    category: 'ide',
    match: (img, cmd) =>
      img === 'antigravity.exe' ||
      img === 'antigravity' ||
      img.startsWith('antigravity-') ||
      cmd.includes('antigravity'),
  },
  {
    id: 'auto-claude-code',
    name: 'Claude Code',
    category: 'agent',
    match: (img, cmd) =>
      img === 'claude.exe' ||
      img === 'claude' ||
      cmd.includes('@anthropic-ai/claude-code') ||
      /\bclaude-code\b/.test(cmd),
  },
  {
    id: 'auto-codex',
    name: 'Codex',
    category: 'agent',
    match: (img, cmd) =>
      img === 'codex.exe' ||
      img === 'codex' ||
      (!img.includes('sandbox-service') && /\b@openai\/codex\b/.test(cmd)),
  },
  {
    id: 'auto-chatgpt',
    name: 'ChatGPT',
    category: 'agent',
    match: (img) => img === 'chatgpt.exe' || img === 'chatgpt',
  },
  {
    id: 'auto-copilot',
    name: 'GitHub Copilot',
    category: 'agent',
    match: (img, cmd) =>
      img === 'copilot-runtime.exe' ||
      img.includes('copilot-language-server') ||
      img.includes('copilot-agent') ||
      cmd.includes('copilot-language-server'),
  },
  {
    id: 'auto-cursor',
    name: 'Cursor',
    category: 'ide',
    match: (img) => img === 'cursor.exe' || img === 'cursor',
  },
  {
    id: 'auto-windsurf',
    name: 'Windsurf',
    category: 'ide',
    match: (img) => img === 'windsurf.exe' || img === 'windsurf',
  },
  {
    id: 'auto-gemini-cli',
    name: 'Gemini CLI',
    category: 'agent',
    match: (img, cmd) =>
      img === 'gemini.exe' ||
      cmd.includes('@google/gemini-cli') ||
      /\bgemini-cli\b/.test(cmd),
  },
  {
    id: 'auto-aider',
    name: 'Aider',
    category: 'agent',
    match: (img, cmd) => img === 'aider.exe' || img === 'aider' || /\baider\b/.test(cmd),
  },
  {
    id: 'auto-opencode',
    name: 'OpenCode',
    category: 'agent',
    match: (img) => img === 'opencode.exe' || img === 'opencode',
  },
  {
    id: 'auto-orca',
    name: 'Orca AI',
    category: 'agent',
    match: (img) => img === 'orca.exe' || img === 'orca',
  },
  {
    id: 'auto-ollama',
    name: 'Ollama',
    category: 'local-llm',
    defaultPort: 11434,
    match: (img) =>
      img === 'ollama.exe' ||
      img === 'ollama app.exe' ||
      img === 'ollama_llama_server.exe' ||
      img === 'ollama',
  },
  {
    id: 'auto-lmstudio',
    name: 'LM Studio',
    category: 'local-llm',
    defaultPort: 1234,
    match: (img) =>
      img === 'lm studio.exe' || img === 'lm studio' || img === 'lms.exe' || img === 'lms',
  },
  {
    id: 'auto-llamacpp',
    name: 'llama.cpp',
    category: 'local-llm',
    match: (img) =>
      img === 'llama-server.exe' ||
      img === 'llama-server' ||
      img === 'llama-cli.exe' ||
      img === 'llama-cli',
  },
  {
    id: 'auto-vllm',
    name: 'vLLM',
    category: 'local-llm',
    match: (img, cmd) => img.includes('vllm') || /\bvllm\b/.test(cmd),
  },
  {
    id: 'auto-jan',
    name: 'Jan AI',
    category: 'local-llm',
    defaultPort: 1337,
    match: (img) => img === 'jan.exe' || img === 'jan',
  },
  {
    id: 'auto-gpt4all',
    name: 'GPT4All',
    category: 'local-llm',
    defaultPort: 4891,
    match: (img) => img === 'gpt4all.exe' || img === 'gpt4all',
  },
];

const PORT_RULES: PortRule[] = [
  { port: 11434, id: 'auto-ollama', name: 'Ollama', category: 'local-llm' },
  { port: 1234, id: 'auto-lmstudio', name: 'LM Studio', category: 'local-llm' },
  { port: 8188, id: 'auto-comfyui', name: 'ComfyUI', category: 'local-llm' },
  { port: 7860, id: 'auto-sdwebui', name: 'Stable Diffusion', category: 'local-llm' },
  { port: 1337, id: 'auto-jan', name: 'Jan AI', category: 'local-llm' },
  { port: 4891, id: 'auto-gpt4all', name: 'GPT4All', category: 'local-llm' },
  {
    port: 8000,
    id: 'auto-vllm',
    name: 'vLLM / AI API',
    category: 'local-llm',
    requireProcessPattern: /(python|vllm|uvicorn|litellm)/i,
  },
  {
    port: 8080,
    id: 'auto-llamacpp',
    name: 'llama.cpp Server',
    category: 'local-llm',
    requireProcessPattern: /(llama|kobold|localai)/i,
  },
];

interface RawProcessEntry {
  imageName: string;
  pid: number;
  memoryMb: number;
  cmdLine: string;
}

interface RawPortEntry {
  port: number;
  pid: number;
}

async function runCmd(file: string, args: string[], timeout = 2800): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout, windowsHide: true });
    return stdout;
  } catch {
    return null;
  }
}

function normalizeStatus(raw?: string): AiAgentStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'running' || s === 'active' || s === 'working' || s === 'streaming') return 'running';
  if (s === 'thinking' || s === 'reasoning' || s === 'processing') return 'thinking';
  if (
    s === 'waiting' ||
    s === 'approval' ||
    s === 'permission' ||
    s === 'input' ||
    s === 'attention' ||
    s === 'notification' ||
    s === 'ask'
  ) {
    return 'waiting';
  }
  if (s === 'done' || s === 'completed' || s === 'complete' || s === 'success' || s === 'finished' || s === 'stop') {
    return 'done';
  }
  if (s === 'error' || s === 'failed' || s === 'fail') return 'error';
  if (s === 'idle' || s === 'ready') return 'idle';
  return 'running';
}

function statusToSeverity(status: AiAgentStatus, explicit?: ActivitySeverity): ActivitySeverity {
  if (explicit === 'info' || explicit === 'success' || explicit === 'warning' || explicit === 'accent') {
    return explicit;
  }
  if (status === 'done') return 'success';
  if (status === 'waiting' || status === 'error') return 'warning';
  if (status === 'thinking') return 'accent';
  return 'info';
}

function slugifyId(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'agent';
}

export class AiMonitorService {
  private monitoringEnabled = true;
  private scanTimer: NodeJS.Timeout | null = null;
  private sweepTimer: NodeJS.Timeout | null = null;
  private scanning = false;
  private hasBaselineScan = false;
  private lastScanAt = 0;
  private totalRequests = 0;

  private readonly autoAgents = new Map<string, AiAgentSession>();
  private readonly webhookAgents = new Map<string, AiAgentSession>();
  private readonly sessionStates = new Map<
    string,
    {
      status: AiAgentStatus;
      model?: string;
      message?: string;
      progress?: number;
      requestCount: number;
      updatedAt: number;
    }
  >();
  private readonly alerts: AiAlertEvent[] = [];
  private readonly alertQueue: AiAlertEvent[] = [];
  private activeAlert: AiAlertEvent | null = null;
  private activeAlertShownAt = 0;
  private lastScanFingerprint = '';
  private lastOllamaModelsKey = '';
  private readonly sessionWatcher: AiSessionWatcher;
  private readonly pendingDecisions = new Map<
    string,
    (res: { decision: 'approved' | 'denied' | 'replied'; replyText?: string }) => void
  >();
  private readonly resolvedDecisions = new Map<
    string,
    { decision: 'approved' | 'denied' | 'replied'; replyText?: string; respondedAt: number }
  >();
  private readonly outboundWebReplies: Array<{
    id: string;
    agentId: string;
    tabUrl?: string;
    text: string;
    createdAt: number;
  }> = [];

  private readonly snapshotListeners = new Set<(snapshot: AiMonitorSnapshot) => void>();
  private readonly alertListeners = new Set<(alert: AiAlertEvent) => void>();

  constructor(private readonly getLang: () => ResolvedLanguage) {
    this.sessionWatcher = new AiSessionWatcher(getLang, (ev) => this.handleSessionEvent(ev));
  }

  public start(): void {
    if (!this.sweepTimer) {
      this.sweepTimer = setInterval(() => this.sweepExpired(), 1000);
    }
    if (!this.scanTimer) {
      this.scanTimer = setInterval(() => {
        if (this.monitoringEnabled) {
          void this.scanNow();
        }
      }, 8000);
    }
    if (this.monitoringEnabled) {
      this.sessionWatcher.start();
      void this.scanNow();
    }
  }

  public stop(): void {
    this.sessionWatcher.stop();
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  public setMonitoringEnabled(enabled: boolean): void {
    if (this.monitoringEnabled === enabled) return;
    this.monitoringEnabled = enabled;
    if (enabled) {
      this.sessionWatcher.start();
      void this.scanNow();
    } else {
      this.sessionWatcher.stop();
      this.autoAgents.clear();
      this.emitSnapshot();
    }
  }

  public subscribe(listener: (snapshot: AiMonitorSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  public onAlertTriggered(listener: (alert: AiAlertEvent) => void): () => void {
    this.alertListeners.add(listener);
    return () => this.alertListeners.delete(listener);
  }

  public getSnapshot(): AiMonitorSnapshot {
    const merged = [...this.webhookAgents.values(), ...this.autoAgents.values()].sort((a, b) => {
      const rank = (s: AiAgentSession): number => {
        if (s.status === 'waiting') return 6;
        if (s.status === 'error') return 5;
        if (s.status === 'thinking') return 4;
        if (s.status === 'done') return 3.5;
        if (s.status === 'running') return 3;
        if (s.source === 'webhook') return 2;
        return 1;
      };
      const diff = rank(b) - rank(a);
      if (diff !== 0) return diff;
      return b.updatedAt - a.updatedAt;
    });

    return {
      monitoringEnabled: this.monitoringEnabled,
      agents: merged,
      alerts: [...this.alerts],
      activeAlert: this.activeAlert ? { ...this.activeAlert } : null,
      queuedAlertCount: this.alertQueue.length,
      totalRequests: this.totalRequests,
      lastScanAt: this.lastScanAt,
    };
  }

  public async scanNow(): Promise<AiMonitorSnapshot> {
    if (!this.monitoringEnabled || this.scanning) {
      return this.getSnapshot();
    }
    this.scanning = true;
    try {
      const now = Date.now();
      const [processes, ports] = await Promise.all([
        this.listProcesses(),
        this.listListeningPorts(),
      ]);

      const pidToName = new Map<number, string>();
      for (const p of processes) {
        pidToName.set(p.pid, p.imageName);
      }

      const detected = new Map<string, AiAgentSession>();

      // 1) Match known AI processes and aggregate multi-process apps cleanly
      for (const proc of processes) {
        const imgLower = proc.imageName.toLowerCase();
        const cmdLower = proc.cmdLine.toLowerCase();
        for (const rule of PROCESS_RULES) {
          if (!rule.match(imgLower, cmdLower)) continue;
          const existing = detected.get(rule.id);
          const prev = this.autoAgents.get(rule.id);
          if (existing) {
            existing.processCount = (existing.processCount ?? 1) + 1;
            existing.memoryMb = Number(((existing.memoryMb ?? 0) + proc.memoryMb).toFixed(0));
          } else {
            const liveState = this.sessionStates.get(rule.id);
            const isLiveFresh =
              liveState &&
              now - liveState.updatedAt <
                (liveState.status === 'thinking' || liveState.status === 'running' || liveState.status === 'waiting'
                  ? 90_000
                  : 180_000);
            // Background processes without an active session or loaded model are marked 'idle'
            // so we NEVER falsely clutter the active list with dormant apps/daemons!
            detected.set(rule.id, {
              id: rule.id,
              name: rule.name,
              category: rule.category,
              status: isLiveFresh ? liveState.status : 'idle',
              source: 'auto',
              pid: proc.pid,
              processCount: 1,
              memoryMb: Math.round(proc.memoryMb),
              port: prev?.port,
              model: (isLiveFresh ? liveState.model : undefined) ?? (prev?.status !== 'idle' ? prev?.model : undefined),
              message: isLiveFresh ? liveState.message : undefined,
              progress: isLiveFresh ? liveState.progress : undefined,
              requestCount: liveState?.requestCount ?? prev?.requestCount ?? 0,
              startedAt: prev?.startedAt ?? now,
              updatedAt: isLiveFresh ? liveState.updatedAt : now,
            });
          }
          break;
        }
      }

      // 2) Match known local AI server ports
      let ollamaPortOpen = false;
      const openAiCompatPorts: Array<{ id: string; port: number }> = [];
      for (const p of ports) {
        for (const pr of PORT_RULES) {
          if (p.port !== pr.port) continue;
          const procName = pidToName.get(p.pid) || '';
          if (pr.requireProcessPattern && !pr.requireProcessPattern.test(procName)) continue;

          if (pr.port === 11434) {
            ollamaPortOpen = true;
          } else if (
            pr.port === 1234 ||
            pr.port === 1337 ||
            pr.port === 4891 ||
            pr.port === 8000 ||
            pr.port === 8080
          ) {
            openAiCompatPorts.push({ id: pr.id, port: pr.port });
          }
          const existing = detected.get(pr.id);
          const prev = this.autoAgents.get(pr.id);
          if (existing) {
            existing.port = p.port;
          } else {
            detected.set(pr.id, {
              id: pr.id,
              name: pr.name,
              category: pr.category,
              status: 'idle',
              source: 'auto',
              pid: p.pid,
              processCount: 1,
              port: p.port,
              model: prev?.model,
              message: prev?.message,
              requestCount: prev?.requestCount ?? 0,
              startedAt: prev?.startedAt ?? now,
              updatedAt: now,
            });
          }
        }
      }

      // 2b) Probe real loaded models on OpenAI-compatible local LLM servers (LM Studio, vLLM, llama.cpp, Jan)
      if (openAiCompatPorts.length > 0) {
        await Promise.all(
          openAiCompatPorts.map(async ({ id, port }) => {
            const models = await this.probeOpenAiCompatModels(port);
            const sess = detected.get(id);
            if (!sess) return;
            if (models.length > 0) {
              sess.status = 'running';
              sess.model = models[0];
              sess.message =
                models.length > 1
                  ? models.slice(0, 3).join(', ')
                  : tr(this.getLang(), `Model đang chạy trên :${port}`, `Model loaded on :${port}`);
            } else {
              sess.status = 'idle';
              sess.model = undefined;
              sess.message = tr(this.getLang(), `Sẵn sàng trên cổng ${port}`, `Ready on port ${port}`);
            }
          }),
        );
      }

      // 3) Live Ollama active-model probe (fast local HTTP, 450ms timeout)
      if (ollamaPortOpen) {
        const runningModels = await this.probeOllamaRunningModels();
        const ollamaSession = detected.get('auto-ollama');
        const modelsKey = runningModels.join(', ');
        if (ollamaSession) {
          if (runningModels.length > 0) {
            ollamaSession.status = 'running';
            ollamaSession.model = runningModels[0];
            ollamaSession.message =
              runningModels.length > 1
                ? `${runningModels.join(', ')}`
                : tr(this.getLang(), 'Model đang tải trên bộ nhớ', 'Model loaded in memory');
          } else {
            ollamaSession.status = 'idle';
            ollamaSession.model = undefined;
            ollamaSession.message = tr(this.getLang(), 'Sẵn sàng trên cổng 11434', 'Ready on port 11434');
          }
        }

        if (this.hasBaselineScan && modelsKey !== this.lastOllamaModelsKey) {
          const lang = this.getLang();
          if (runningModels.length > 0) {
            this.pushAlert({
              agentId: 'auto-ollama',
              agentName: 'Ollama',
              title: tr(lang, `Ollama đang chạy ${runningModels[0]}`, `Ollama running ${runningModels[0]}`),
              message: tr(lang, 'Phát hiện model cục bộ đang xử lý request', 'Local LLM model started inference'),
              status: 'running',
              severity: 'accent',
              source: 'auto',
              sound: true,
              flash: true,
              ttlMs: 9000,
            });
          } else if (this.lastOllamaModelsKey) {
            this.pushAlert({
              agentId: 'auto-ollama',
              agentName: 'Ollama',
              title: tr(lang, 'Ollama đã xử lý xong', 'Ollama finished running'),
              message: tr(
                lang,
                `Model ${this.lastOllamaModelsKey} đã giải phóng`,
                `Model ${this.lastOllamaModelsKey} unloaded`,
              ),
              status: 'done',
              severity: 'success',
              source: 'auto',
              sound: true,
              flash: true,
              ttlMs: 8000,
            });
          }
        }
        this.lastOllamaModelsKey = modelsKey;
      } else {
        this.lastOllamaModelsKey = '';
      }

      // Replace autoAgents map cleanly and emit snapshot only if state meaningfully changed
      this.autoAgents.clear();
      for (const [id, session] of detected) {
        this.autoAgents.set(id, session);
      }

      this.lastScanAt = now;
      const firstBaseline = !this.hasBaselineScan;
      this.hasBaselineScan = true;
      const nextFp = [...detected.values()]
        .map((a) => `${a.id}:${a.status}:${a.model ?? ''}:${a.port ?? ''}:${a.processCount ?? 0}:${a.requestCount}`)
        .sort()
        .join('|');
      if (firstBaseline || nextFp !== this.lastScanFingerprint) {
        this.lastScanFingerprint = nextFp;
        this.emitSnapshot();
      }
      return this.getSnapshot();
    } finally {
      this.scanning = false;
    }
  }

  private handleSessionEvent(ev: AiSessionEvent): void {
    if (!this.monitoringEnabled) return;
    const now = Date.now();
    const prevState = this.sessionStates.get(ev.agentId);
    const prevAgent = this.autoAgents.get(ev.agentId);
    const deltaReq = ev.isNewRequest ? 1 : 0;
    const nextReqCount = (prevState?.requestCount ?? prevAgent?.requestCount ?? 0) + deltaReq;

    if (deltaReq > 0 || ev.shouldAlert) {
      this.totalRequests += 1;
    }

    this.sessionStates.set(ev.agentId, {
      status: ev.status,
      model: ev.model ?? prevState?.model ?? prevAgent?.model,
      message: ev.message,
      progress: ev.progress,
      requestCount: Math.max(nextReqCount, ev.shouldAlert ? (prevState?.requestCount ?? 0) + 1 : nextReqCount),
      updatedAt: now,
    });

    const updatedState = this.sessionStates.get(ev.agentId)!;
    const merged: AiAgentSession = {
      id: ev.agentId,
      name: ev.agentName,
      category: ev.category,
      status: ev.status,
      source: 'auto',
      pid: prevAgent?.pid,
      processCount: prevAgent?.processCount,
      memoryMb: prevAgent?.memoryMb,
      port: prevAgent?.port,
      model: updatedState.model,
      message: ev.message,
      progress: ev.progress,
      requestCount: updatedState.requestCount,
      startedAt: prevAgent?.startedAt ?? now,
      updatedAt: now,
    };
    this.autoAgents.set(ev.agentId, merged);

    if (ev.shouldAlert) {
      const ttlMs = ev.status === 'waiting' || ev.status === 'error' ? 16_000 : 11_000;
      this.pushAlert({
        agentId: ev.agentId,
        agentName: ev.agentName,
        title: ev.title,
        message: ev.message,
        status: ev.status,
        severity: statusToSeverity(ev.status),
        source: 'auto',
        progress: ev.progress,
        sound: ev.sound,
        flash: ev.flash,
        actionable: ev.actionable,
        pid: prevAgent?.pid,
        appTarget: ev.appTarget,
        ttlMs,
      });
    } else {
      this.emitSnapshot();
    }
  }

  public ingestWebhookRequest(input: AiWebhookPayloadInput): {
    agent: AiAgentSession;
    alert: AiAlertEvent;
  } {
    const now = Date.now();
    const lang = this.getLang();
    this.totalRequests += 1;

    // Support native Claude Code hooks, Codex notify hooks, and generic JSON payloads
    let agentName = (input.agent || input.name || '').trim();
    let rawStatus = input.status;
    let title = (input.title || '').trim();
    let message = (input.message || input.subtitle || input['last-assistant-message'] || '').trim();

    if (input.hook_event_name) {
      if (!agentName) agentName = 'Claude Code';
      const ev = input.hook_event_name.toLowerCase();
      if (!rawStatus) {
        if (ev === 'stop' || ev === 'subagentstop') rawStatus = 'done';
        else if (ev === 'notification') rawStatus = 'waiting';
        else rawStatus = 'running';
      }
      if (!title) {
        title =
          rawStatus === 'done'
            ? tr(lang, `${agentName} đã hoàn thành`, `${agentName} finished`)
            : rawStatus === 'waiting'
              ? tr(lang, `${agentName} cần bạn phản hồi`, `${agentName} needs your attention`)
              : tr(
                  lang,
                  `${agentName}${input.tool_name ? ` • ${input.tool_name}` : ''}`,
                  `${agentName}${input.tool_name ? ` • ${input.tool_name}` : ''}`,
                );
      }
      if (!message && input.cwd) {
        message = input.cwd;
      }
    } else if (input.type === 'agent-turn-complete') {
      if (!agentName) agentName = 'Codex';
      if (!rawStatus) rawStatus = 'done';
      if (!title) title = tr(lang, 'Codex đã trả lời xong', 'Codex turn complete');
    }

    if (!agentName) agentName = 'AI Agent';
    let status = normalizeStatus(rawStatus);
    if (status === 'done' && detectNeedsUserReply(`${title} ${message}`)) {
      status = 'waiting';
    }
    if (!title) {
      if (status === 'done') {
        title = tr(lang, `${agentName} đã hoàn thành`, `${agentName} completed`);
      } else if (status === 'waiting') {
        title = tr(lang, `${agentName} đang hỏi / chờ xác nhận`, `${agentName} waiting for input`);
      } else if (status === 'error') {
        title = tr(lang, `${agentName} gặp lỗi`, `${agentName} encountered an error`);
      } else {
        title = tr(lang, `Request mới từ ${agentName}`, `New request from ${agentName}`);
      }
    }
    if (!message) {
      message = tr(
        lang,
        'Đã nhận tín hiệu trực tiếp qua cổng AI Webhook',
        'Live signal received via local AI Webhook',
      );
    }

    const agentId = input.id?.trim() || `webhook-${slugifyId(agentName)}`;
    const prev = this.webhookAgents.get(agentId);
    const progress =
      typeof input.progress === 'number' && Number.isFinite(input.progress)
        ? Math.min(100, Math.max(0, Math.round(input.progress)))
        : status === 'done'
          ? 100
          : undefined;

    const category: AiAgentCategory =
      input.category === 'web-ai' ||
      input.category === 'ide' ||
      input.category === 'agent' ||
      input.category === 'local-llm'
        ? input.category
        : 'webhook';

    const agent: AiAgentSession = {
      id: agentId,
      name: agentName.slice(0, 48),
      category,
      status,
      source: 'webhook',
      model: input.model ? String(input.model).slice(0, 64) : prev?.model,
      message: message.slice(0, 180),
      progress,
      requestCount: (prev?.requestCount ?? 0) + 1,
      startedAt: prev?.startedAt ?? now,
      updatedAt: now,
    };

    this.webhookAgents.set(agentId, agent);
    this.trimWebhookAgents();

    const shouldSound = input.silent === true ? false : input.sound !== false;
    const shouldFlash = input.silent === true ? false : input.flash !== false;
    const defaultTtl = status === 'waiting' || status === 'error' ? 16_000 : 10_500;
    const ttlMs =
      typeof input.ttlMs === 'number' && input.ttlMs > 0
        ? Math.min(120_000, Math.max(3000, input.ttlMs))
        : defaultTtl;

    // Silent status updates (e.g., Web AI "thinking..." start) update the active agent list
    // without popping a notification banner or ringing the bell.
    if (input.silent === true && (status === 'thinking' || status === 'running' || status === 'idle')) {
      const quietAlert: AiAlertEvent = {
        id: crypto.randomUUID(),
        agentId,
        agentName: agent.name,
        title: title.slice(0, 120),
        message: message.slice(0, 200),
        status,
        severity: statusToSeverity(status, input.severity),
        source: 'webhook',
        progress,
        sound: false,
        flash: false,
        actionable: false,
        appTarget: input.appTarget ? String(input.appTarget).slice(0, 64) : undefined,
        tabUrl: input.tabUrl ? String(input.tabUrl).slice(0, 300) : undefined,
        createdAt: now,
        read: true,
      };
      this.emitSnapshot();
      return { agent, alert: quietAlert };
    }

    const alert = this.pushAlert({
      agentId,
      agentName: agent.name,
      title: title.slice(0, 120),
      message: message.slice(0, 200),
      status,
      severity: statusToSeverity(status, input.severity),
      source: 'webhook',
      progress,
      sound: shouldSound,
      flash: shouldFlash,
      actionable: Boolean(input.actionable) || status === 'waiting' || Boolean(input.command),
      command: input.command ? String(input.command).slice(0, 180) : undefined,
      appTarget: input.appTarget ? String(input.appTarget).slice(0, 64) : undefined,
      tabUrl: input.tabUrl ? String(input.tabUrl).slice(0, 300) : undefined,
      ttlMs,
    });

    return { agent, alert };
  }

  public waitForDecision(
    alertId: string,
    timeoutMs = 120_000,
  ): Promise<{ decision: 'approved' | 'denied' | 'replied' | 'timeout'; replyText?: string }> {
    const already = this.resolvedDecisions.get(alertId);
    if (already) return Promise.resolve({ decision: already.decision, replyText: already.replyText });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingDecisions.delete(alertId);
        resolve({ decision: 'timeout' });
      }, Math.min(180_000, Math.max(5000, timeoutMs)));

      this.pendingDecisions.set(alertId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  public getDecision(alertId: string): {
    decision: 'approved' | 'denied' | 'replied' | 'pending';
    replyText?: string;
    respondedAt?: number;
  } {
    const found = this.resolvedDecisions.get(alertId);
    if (found) return found;
    return { decision: 'pending' };
  }

  public claimOutboundWebReply(
    agentId?: string,
    tabUrl?: string,
  ): { id: string; agentId: string; tabUrl?: string; text: string } | null {
    const now = Date.now();
    // Drop expired replies older than 45s
    for (let i = this.outboundWebReplies.length - 1; i >= 0; i--) {
      if (now - this.outboundWebReplies[i].createdAt > 45_000) {
        this.outboundWebReplies.splice(i, 1);
      }
    }
    const idx = this.outboundWebReplies.findIndex((item) => {
      if (agentId && item.agentId !== agentId) return false;
      if (tabUrl && item.tabUrl) {
        // Match exact tab URL or same origin when tab navigated
        try {
          return item.tabUrl === tabUrl || new URL(item.tabUrl).origin === new URL(tabUrl).origin;
        } catch {
          return true;
        }
      }
      return true;
    });
    if (idx < 0) return null;
    const [claimed] = this.outboundWebReplies.splice(idx, 1);
    return {
      id: claimed.id,
      agentId: claimed.agentId,
      tabUrl: claimed.tabUrl,
      text: claimed.text,
    };
  }

  public respondToAlert(
    alertId: string,
    decision: 'approved' | 'denied' | 'replied',
    replyText?: string,
  ): {
    snapshot: AiMonitorSnapshot;
    delivery: 'webhook' | 'web-ai' | 'clipboard';
    targetAlert?: AiAlertEvent;
  } {
    const lang = this.getLang();
    const cleanReply = replyText?.trim().slice(0, 600) || undefined;
    const target =
      this.alerts.find((a) => a.id === alertId) ??
      (this.activeAlert?.id === alertId ? this.activeAlert : undefined);

    const agent = target
      ? this.webhookAgents.get(target.agentId) ?? this.autoAgents.get(target.agentId)
      : undefined;

    const effectiveText =
      cleanReply ??
      (decision === 'approved'
        ? tr(lang, 'Đồng ý, tiếp tục đi.', 'Yes, go ahead and proceed.')
        : decision === 'denied'
          ? tr(lang, 'Không, dừng lại giúp mình.', 'No, please stop and do not proceed.')
          : undefined);

    const waiter = this.pendingDecisions.get(alertId);
    const isWebAi = Boolean(
      target && (target.agentId.startsWith('web-') || agent?.category === 'web-ai'),
    );

    let delivery: 'webhook' | 'web-ai' | 'clipboard' = 'clipboard';
    if (waiter) {
      delivery = 'webhook';
    } else if (isWebAi && effectiveText && target) {
      delivery = 'web-ai';
      this.outboundWebReplies.push({
        id: crypto.randomUUID(),
        agentId: target.agentId,
        tabUrl: target.tabUrl,
        text: effectiveText,
        createdAt: Date.now(),
      });
      if (this.outboundWebReplies.length > 10) {
        this.outboundWebReplies.shift();
      }
    }

    if (target) {
      target.decision = decision;
      target.replyText = cleanReply;
      target.read = true;
      if (agent) {
        agent.status = decision === 'denied' ? 'idle' : isWebAi ? 'thinking' : 'running';
        agent.message =
          delivery === 'web-ai'
            ? tr(lang, `Đã gửi thẳng vào ${agent.name}: ${effectiveText}`, `Sent directly to ${agent.name}: ${effectiveText}`)
            : decision === 'approved'
              ? tr(lang, 'Đã cho phép thực thi từ Dynamic Island', 'Approved from Dynamic Island')
              : decision === 'denied'
                ? tr(lang, 'Đã từ chối từ Dynamic Island', 'Denied from Dynamic Island')
                : cleanReply || tr(lang, 'Đã phản hồi từ Dynamic Island', 'Replied from Dynamic Island');
        agent.updatedAt = Date.now();
      }
    }

    if (this.activeAlert?.id === alertId) {
      this.promoteNextQueuedAlert();
    } else {
      const qIdx = this.alertQueue.findIndex((a) => a.id === alertId);
      if (qIdx >= 0) this.alertQueue.splice(qIdx, 1);
    }

    this.resolvedDecisions.set(alertId, {
      decision,
      replyText: cleanReply,
      respondedAt: Date.now(),
    });
    if (waiter) {
      this.pendingDecisions.delete(alertId);
      waiter({ decision, replyText: cleanReply });
    }

    this.emitSnapshot();
    return {
      snapshot: this.getSnapshot(),
      delivery,
      targetAlert: target ? { ...target } : undefined,
    };
  }

  public ingestActivityWebhook(
    activity: LiveActivity,
    rawBody: Record<string, unknown>,
  ): AiAlertEvent | null {
    if (rawBody.silent === true || rawBody.ring === false) return null;
    this.totalRequests += 1;
    const status: AiAgentStatus =
      activity.severity === 'success'
        ? 'done'
        : activity.severity === 'warning'
          ? 'waiting'
          : 'running';

    return this.pushAlert({
      agentId: `webhook-${slugifyId(activity.source || 'webhook')}`,
      agentName: activity.source || 'Webhook',
      title: activity.title,
      message: activity.subtitle || tr(this.getLang(), 'Request mới gửi tới Axiom Island', 'New request received'),
      status,
      severity: activity.severity,
      source: 'webhook',
      progress: activity.progress,
      sound: rawBody.sound !== false,
      flash: rawBody.flash !== false,
      ttlMs: typeof rawBody.ttlMs === 'number' && rawBody.ttlMs >= 3000 ? rawBody.ttlMs : 9500,
    });
  }

  public triggerTestRequest(): { agent: AiAgentSession; alert: AiAlertEvent } {
    const lang = this.getLang();
    return this.ingestWebhookRequest({
      agent: 'Axiom AI Monitor',
      model: 'live-test',
      status: 'waiting',
      actionable: true,
      command: 'pnpm run build && pnpm test',
      title: tr(lang, 'Ting-Ting! AI chờ bạn duyệt lệnh', 'Ting-Ting! AI Needs Approval'),
      message: tr(
        lang,
        'Bấm Cho phép / Từ chối hoặc gửi phản hồi ngay trên đảo',
        'Approve, Deny, or reply right on the Dynamic Island',
      ),
      progress: 100,
      sound: true,
      flash: true,
      ttlMs: 18_000,
    });
  }

  public dismissActiveAlert(): boolean {
    if (!this.activeAlert) return false;
    this.activeAlert.read = true;
    const inList = this.alerts.find((a) => a.id === this.activeAlert?.id);
    if (inList) inList.read = true;
    this.promoteNextQueuedAlert();
    this.emitSnapshot();
    return true;
  }

  public advanceActiveAlert(): AiMonitorSnapshot {
    if (this.alertQueue.length === 0) {
      return this.getSnapshot();
    }
    if (this.activeAlert) {
      this.activeAlert.read = true;
      const inList = this.alerts.find((a) => a.id === this.activeAlert?.id);
      if (inList) inList.read = true;
    }
    this.promoteNextQueuedAlert();
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public dismissAlert(id: string): AiMonitorSnapshot {
    const idx = this.alerts.findIndex((a) => a.id === id);
    if (idx >= 0) {
      this.alerts.splice(idx, 1);
    }
    const qIdx = this.alertQueue.findIndex((a) => a.id === id);
    if (qIdx >= 0) {
      this.alertQueue.splice(qIdx, 1);
    }
    if (this.activeAlert?.id === id) {
      this.promoteNextQueuedAlert();
    }
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public clearAlerts(): AiMonitorSnapshot {
    this.alerts.length = 0;
    this.alertQueue.length = 0;
    this.activeAlert = null;
    this.activeAlertShownAt = 0;
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public markAllRead(): AiMonitorSnapshot {
    let changed = false;
    for (const a of this.alerts) {
      if (!a.read) {
        a.read = true;
        changed = true;
      }
    }
    if (this.activeAlert && !this.activeAlert.read) {
      this.activeAlert.read = true;
      changed = true;
    }
    if (changed) this.emitSnapshot();
    return this.getSnapshot();
  }

  public removeWebhookAgent(id: string): AiMonitorSnapshot {
    if (this.webhookAgents.delete(id)) {
      this.emitSnapshot();
    }
    return this.getSnapshot();
  }

  private promoteNextQueuedAlert(): void {
    const next = this.alertQueue.shift() ?? null;
    if (!next) {
      this.activeAlert = null;
      this.activeAlertShownAt = 0;
      return;
    }
    const now = Date.now();
    const ttl = next.status === 'waiting' || next.status === 'error' ? 14_000 : 9500;
    next.expiresAt = now + ttl;
    this.activeAlert = next;
    this.activeAlertShownAt = now;
  }

  private pushAlert(params: {
    agentId: string;
    agentName: string;
    title: string;
    message: string;
    status: AiAgentStatus;
    severity: ActivitySeverity;
    source: 'auto' | 'webhook';
    progress?: number;
    sound: boolean;
    flash: boolean;
    actionable?: boolean;
    command?: string;
    pid?: number;
    appTarget?: string;
    tabUrl?: string;
    ttlMs: number;
  }): AiAlertEvent {
    const now = Date.now();
    const alert: AiAlertEvent = {
      id: crypto.randomUUID(),
      agentId: params.agentId,
      agentName: params.agentName,
      title: params.title,
      message: params.message,
      status: params.status,
      severity: params.severity,
      source: params.source,
      progress: params.progress,
      sound: params.sound,
      flash: params.flash,
      actionable: params.actionable ?? params.status === 'waiting',
      command: params.command,
      pid: params.pid,
      appTarget: params.appTarget,
      tabUrl: params.tabUrl,
      createdAt: now,
      expiresAt: now + params.ttlMs,
      read: false,
    };

    this.alerts.unshift(alert);
    if (this.alerts.length > 40) {
      this.alerts.length = 40;
    }

    // Queueing logic: never drop rapid 2-3+ consecutive task alerts!
    if (!this.activeAlert) {
      this.activeAlert = alert;
      this.activeAlertShownAt = now;
    } else {
      const isNewUrgent = alert.status === 'waiting' || alert.status === 'error';
      const isCurUrgent = this.activeAlert.status === 'waiting' || this.activeAlert.status === 'error';
      if (isNewUrgent && !isCurUrgent) {
        // Put the less urgent alert back at the front of the queue and display the urgent one immediately
        this.alertQueue.unshift(this.activeAlert);
        this.activeAlert = alert;
        this.activeAlertShownAt = now;
      } else {
        this.alertQueue.push(alert);
      }
      if (this.alertQueue.length > 16) {
        this.alertQueue.length = 16;
      }
    }

    this.emitSnapshot();
    for (const listener of this.alertListeners) {
      listener({ ...alert });
    }
    return alert;
  }

  private sweepExpired(): void {
    const now = Date.now();
    let changed = false;

    if (this.activeAlert) {
      const hasQueued = this.alertQueue.length > 0;
      const curUrgent = this.activeAlert.status === 'waiting' || this.activeAlert.status === 'error';
      // When multiple alerts are queued, auto-advance non-urgent alerts every 5.2s so every task is shown!
      const shouldRotate = hasQueued && !curUrgent && now - this.activeAlertShownAt >= 5200;
      const isExpired = Boolean(this.activeAlert.expiresAt && this.activeAlert.expiresAt <= now);
      if (shouldRotate || isExpired) {
        this.promoteNextQueuedAlert();
        changed = true;
      }
    } else if (this.alertQueue.length > 0) {
      this.promoteNextQueuedAlert();
      changed = true;
    }

    // Expire stale webhook sessions after 30 minutes of inactivity
    for (const [id, session] of this.webhookAgents) {
      if (now - session.updatedAt > 30 * 60 * 1000) {
        this.webhookAgents.delete(id);
        changed = true;
      }
    }

    if (changed) {
      this.emitSnapshot();
    }
  }

  private trimWebhookAgents(): void {
    if (this.webhookAgents.size <= 16) return;
    const sorted = [...this.webhookAgents.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    for (let i = 16; i < sorted.length; i++) {
      this.webhookAgents.delete(sorted[i].id);
    }
  }

  private async probeOpenAiCompatModels(port: number): Promise<string[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 380);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v1/models`, {
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { data?: Array<{ id?: string; name?: string }> };
      if (!Array.isArray(data.data)) return [];
      return data.data
        .map((m) => String(m.id || m.name || '').trim())
        .filter((n) => n.length > 0)
        .slice(0, 4);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async probeOllamaRunningModels(): Promise<string[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 450);
    try {
      const res = await fetch('http://127.0.0.1:11434/api/ps', {
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
      if (!Array.isArray(data.models)) return [];
      return data.models
        .map((m) => String(m.name || m.model || '').trim())
        .filter((n) => n.length > 0);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async listProcesses(): Promise<RawProcessEntry[]> {
    if (process.platform === 'win32') {
      const out = await runCmd('tasklist.exe', ['/FO', 'CSV', '/NH']);
      if (!out) return [];
      const rows: RawProcessEntry[] = [];
      for (const line of out.split(/\r?\n/)) {
        const match = line.match(/^"([^"]+)","(\d+)","[^"]*","[^"]*","([^"]*)"/);
        if (!match) continue;
        const pid = Number.parseInt(match[2], 10);
        if (!pid || pid === process.pid) continue;
        const memDigits = match[3].replace(/[^\d]/g, '');
        const memKb = memDigits ? Number.parseInt(memDigits, 10) : 0;
        rows.push({
          imageName: match[1],
          pid,
          memoryMb: memKb / 1024,
          cmdLine: match[1],
        });
      }
      return rows;
    }

    // Use `args=` only (not `comm=,args=`) because macOS `comm` includes full paths with spaces
    // like `/Applications/LM Studio.app/Contents/MacOS/LM Studio`
    const out = await runCmd('ps', ['-axo', 'pid=,rss=,args=']);
    if (!out) return [];
    const rows: RawProcessEntry[] = [];
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\d+)\s+(\d+)\s+(.+)$/);
      if (!match) continue;
      const pid = Number.parseInt(match[1], 10);
      if (!pid || pid === process.pid) continue;
      const rssKb = Number.parseInt(match[2], 10) || 0;
      const cmdLine = match[3].trim();
      const macAppMatch = cmdLine.match(/\/Contents\/MacOS\/([^/\s][^/]*?)(?:\s+--|\s+-|$)/);
      const firstToken = cmdLine.split(/\s+/)[0] || cmdLine;
      const imageName = (macAppMatch ? macAppMatch[1] : firstToken.split('/').pop() || firstToken).trim();
      rows.push({
        imageName,
        pid,
        memoryMb: rssKb / 1024,
        cmdLine,
      });
    }
    return rows;
  }

  private async listListeningPorts(): Promise<RawPortEntry[]> {
    if (process.platform === 'win32') {
      const out = await runCmd('netstat.exe', ['-ano', '-p', 'tcp']);
      if (!out) return [];
      const seen = new Set<string>();
      const results: RawPortEntry[] = [];
      for (const line of out.split(/\r?\n/)) {
        if (!line.includes('LISTENING')) continue;
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5) continue;
        const pid = Number.parseInt(cols[4], 10);
        if (!pid || pid <= 4 || pid === process.pid) continue;
        const lastColon = cols[1].lastIndexOf(':');
        if (lastColon < 0) continue;
        const port = Number.parseInt(cols[1].slice(lastColon + 1), 10);
        if (!port) continue;
        const key = `${port}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ port, pid });
      }
      return results;
    }

    const out = await runCmd('lsof', ['-iTCP', '-sTCP:LISTEN', '-P', '-n']);
    if (out) {
      const seen = new Set<string>();
      const results: RawPortEntry[] = [];
      for (const line of out.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 9) continue;
        const pid = Number.parseInt(cols[1], 10);
        if (!pid || pid === process.pid) continue;
        const portMatch = cols[8].match(/:(\d+)$/);
        if (!portMatch) continue;
        const port = Number.parseInt(portMatch[1], 10);
        if (!port) continue;
        const key = `${port}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ port, pid });
      }
      return results;
    }

    // Linux fallback when `lsof` is not preinstalled: use `ss -tlnp` (iproute2)
    if (process.platform === 'linux') {
      const ssOut = await runCmd('ss', ['-tlnp']);
      if (!ssOut) return [];
      const seen = new Set<string>();
      const results: RawPortEntry[] = [];
      for (const line of ssOut.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5) continue;
        const localAddr = cols[3];
        const portMatch = localAddr.match(/:(\d+)$/);
        const pidMatch = line.match(/pid=(\d+)/);
        if (!portMatch || !pidMatch) continue;
        const port = Number.parseInt(portMatch[1], 10);
        const pid = Number.parseInt(pidMatch[1], 10);
        if (!port || !pid || pid === process.pid) continue;
        const key = `${port}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ port, pid });
      }
      return results;
    }

    return [];
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    for (const listener of this.snapshotListeners) {
      listener(snap);
    }
  }
}
