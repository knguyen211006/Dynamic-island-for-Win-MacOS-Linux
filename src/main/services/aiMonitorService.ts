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
  private readonly alerts: AiAlertEvent[] = [];
  private activeAlert: AiAlertEvent | null = null;
  private lastOllamaModelsKey = '';

  private readonly snapshotListeners = new Set<(snapshot: AiMonitorSnapshot) => void>();
  private readonly alertListeners = new Set<(alert: AiAlertEvent) => void>();

  constructor(private readonly getLang: () => ResolvedLanguage) {}

  public start(): void {
    if (!this.sweepTimer) {
      this.sweepTimer = setInterval(() => this.sweepExpired(), 1000);
    }
    if (!this.scanTimer) {
      this.scanTimer = setInterval(() => {
        if (this.monitoringEnabled) {
          void this.scanNow();
        }
      }, 5000);
    }
    if (this.monitoringEnabled) {
      void this.scanNow();
    }
  }

  public stop(): void {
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
      void this.scanNow();
    } else {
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
        if (s.status === 'waiting') return 5;
        if (s.status === 'error') return 4;
        if (s.status === 'running' || s.status === 'thinking') return 3;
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
            detected.set(rule.id, {
              id: rule.id,
              name: rule.name,
              category: rule.category,
              status: 'running',
              source: 'auto',
              pid: proc.pid,
              processCount: 1,
              memoryMb: Math.round(proc.memoryMb),
              port: prev?.port,
              model: prev?.model,
              message: prev?.message,
              requestCount: prev?.requestCount ?? 0,
              startedAt: prev?.startedAt ?? now,
              updatedAt: now,
            });
          }
          break;
        }
      }

      // 2) Match known local AI server ports
      let ollamaPortOpen = false;
      for (const p of ports) {
        for (const pr of PORT_RULES) {
          if (p.port !== pr.port) continue;
          const procName = pidToName.get(p.pid) || '';
          if (pr.requireProcessPattern && !pr.requireProcessPattern.test(procName)) continue;

          if (pr.port === 11434) ollamaPortOpen = true;
          const existing = detected.get(pr.id);
          const prev = this.autoAgents.get(pr.id);
          if (existing) {
            existing.port = p.port;
          } else {
            detected.set(pr.id, {
              id: pr.id,
              name: pr.name,
              category: pr.category,
              status: 'running',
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

      // Replace autoAgents map cleanly
      this.autoAgents.clear();
      for (const [id, session] of detected) {
        this.autoAgents.set(id, session);
      }

      this.lastScanAt = now;
      this.hasBaselineScan = true;
      this.emitSnapshot();
      return this.getSnapshot();
    } finally {
      this.scanning = false;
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
    const status = normalizeStatus(rawStatus);
    if (!title) {
      if (status === 'done') {
        title = tr(lang, `${agentName} đã hoàn thành`, `${agentName} completed`);
      } else if (status === 'waiting') {
        title = tr(lang, `${agentName} đang chờ xác nhận`, `${agentName} waiting for input`);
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

    const agent: AiAgentSession = {
      id: agentId,
      name: agentName.slice(0, 48),
      category: 'webhook',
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
      ttlMs,
    });

    return { agent, alert };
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
      title: tr(lang, 'Ting-Ting! Có request AI mới', 'Ting-Ting! Incoming AI Request'),
      message: tr(
        lang,
        'AI đã xử lý xong tác vụ và đang chờ bạn kiểm tra',
        'AI task completed and is awaiting your review',
      ),
      progress: 100,
      sound: true,
      flash: true,
      ttlMs: 12_000,
    });
  }

  public dismissActiveAlert(): boolean {
    if (!this.activeAlert) return false;
    this.activeAlert.read = true;
    const inList = this.alerts.find((a) => a.id === this.activeAlert?.id);
    if (inList) inList.read = true;
    this.activeAlert = null;
    this.emitSnapshot();
    return true;
  }

  public dismissAlert(id: string): AiMonitorSnapshot {
    const idx = this.alerts.findIndex((a) => a.id === id);
    if (idx >= 0) {
      this.alerts.splice(idx, 1);
    }
    if (this.activeAlert?.id === id) {
      this.activeAlert = null;
    }
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public clearAlerts(): AiMonitorSnapshot {
    this.alerts.length = 0;
    this.activeAlert = null;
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
      createdAt: now,
      expiresAt: now + params.ttlMs,
      read: false,
    };

    this.alerts.unshift(alert);
    if (this.alerts.length > 30) {
      this.alerts.length = 30;
    }
    this.activeAlert = alert;

    this.emitSnapshot();
    for (const listener of this.alertListeners) {
      listener({ ...alert });
    }
    return alert;
  }

  private sweepExpired(): void {
    const now = Date.now();
    let changed = false;

    if (this.activeAlert?.expiresAt && this.activeAlert.expiresAt <= now) {
      this.activeAlert = null;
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

    const out = await runCmd('ps', ['-axo', 'pid=,rss=,comm=,args=']);
    if (!out) return [];
    const rows: RawProcessEntry[] = [];
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/);
      if (!match) continue;
      const pid = Number.parseInt(match[1], 10);
      if (!pid || pid === process.pid) continue;
      const rssKb = Number.parseInt(match[2], 10) || 0;
      const comm = match[3].split('/').pop() || match[3];
      rows.push({
        imageName: comm,
        pid,
        memoryMb: rssKb / 1024,
        cmdLine: match[4] || comm,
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
    if (!out) return [];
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

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    for (const listener of this.snapshotListeners) {
      listener(snap);
    }
  }
}
