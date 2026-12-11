import {
  Bell,
  BellOff,
  BellRing,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FolderOpen,
  Plug,
  Power,
  RefreshCw,
  Send,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type {
  AiAgentCategory,
  AiAgentStatus,
  AiMonitorSnapshot,
  IslandSettings,
  ResolvedLanguage,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';

interface AiMonitorPanelProps {
  bridge: IslandBridgeApi;
  aiMonitor: AiMonitorSnapshot;
  settings: IslandSettings;
  webhookPort: number;
  onToggleBell: () => void;
  onToggleMonitor: () => void;
  onToggleFlash: () => void;
  onPlayClick: () => void;
}

function formatAge(ts: number, lang: ResolvedLanguage): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (lang === 'en') {
    if (sec < 5) return 'just now';
    if (sec < 60) return `${sec}s ago`;
    if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
    return `${Math.floor(sec / 3600)}h ago`;
  }
  if (sec < 5) return 'vừa xong';
  if (sec < 60) return `${sec}s trước`;
  if (sec < 3600) return `${Math.floor(sec / 60)} phút trước`;
  return `${Math.floor(sec / 3600)} giờ trước`;
}

function getStatusLabel(status: AiAgentStatus, lang: ResolvedLanguage): string {
  const map: Record<AiAgentStatus, [string, string]> = {
    running: ['Đang chạy', 'Running'],
    thinking: ['Đang xử lý', 'Thinking'],
    waiting: ['Chờ duyệt', 'Needs Input'],
    done: ['Hoàn thành', 'Done'],
    error: ['Lỗi', 'Error'],
    idle: ['Sẵn sàng', 'Ready'],
  };
  const pair = map[status] ?? map.running;
  return lang === 'en' ? pair[1] : pair[0];
}

function getCategoryTag(cat: AiAgentCategory): string {
  if (cat === 'local-llm') return 'LLM';
  if (cat === 'ide') return 'IDE';
  if (cat === 'web-ai') return 'WEB';
  if (cat === 'webhook') return 'REQ';
  return 'AI';
}

export function AiMonitorPanel({
  bridge,
  aiMonitor,
  settings,
  webhookPort,
  onToggleBell,
  onToggleMonitor,
  onToggleFlash,
  onPlayClick,
}: AiMonitorPanelProps) {
  const { lang, t } = useI18n();
  const [scanning, setScanning] = useState(false);
  const [copiedMode, setCopiedMode] = useState<'curl' | 'ps' | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [connectStatus, setConnectStatus] = useState('');
  const [showIdleBg, setShowIdleBg] = useState(false);

  const flashConnect = (msg: string) => {
    setConnectStatus(msg);
    window.setTimeout(() => setConnectStatus(''), 4800);
  };

  // Split genuinely active AI / loaded models vs dormant background processes
  const activeAgents = aiMonitor.agents.filter(
    (a) => a.status !== 'idle' || Boolean(a.model),
  );
  const idleBgAgents = aiMonitor.agents.filter(
    (a) => a.status === 'idle' && !a.model,
  );
  const runningCount = activeAgents.filter(
    (a) => a.status === 'running' || a.status === 'thinking' || a.status === 'waiting',
  ).length;

  const submitAlertDecision = async (
    alertId: string,
    agentName: string,
    decision: 'approved' | 'denied' | 'replied',
    replyText?: string,
  ) => {
    onPlayClick();
    const res = await bridge.respondToAiAlert({ alertId, decision, replyText });
    if (decision === 'replied') {
      setReplyDrafts((prev) => ({ ...prev, [alertId]: '' }));
    }
    if (res?.delivery === 'web-ai') {
      flashConnect(
        t(`Đã gửi thẳng phản hồi vào ${agentName}!`, `Sent reply directly to ${agentName}!`),
      );
    } else if (res?.delivery === 'webhook') {
      flashConnect(
        t(`Đã gửi phản hồi trực tiếp cho ${agentName}!`, `Delivered decision directly to ${agentName}!`),
      );
    } else if (res?.delivery === 'clipboard-focused') {
      flashConnect(
        t(
          `Đã chép & mở ${agentName} — nhấn Ctrl+V + Enter để gửi!`,
          `Copied & focused ${agentName} — press Ctrl+V + Enter!`,
        ),
      );
    } else if (replyText?.trim()) {
      flashConnect(
        t(`Đã chép câu trả lời vào Clipboard cho ${agentName}!`, `Copied reply to Clipboard for ${agentName}!`),
      );
    }
  };

  const curlCmd =
    lang === 'en'
      ? `curl -X POST http://127.0.0.1:${webhookPort}/ai -H "Content-Type: application/json" -d "{\\"agent\\":\\"Claude Code\\",\\"status\\":\\"done\\",\\"title\\":\\"Task Complete\\",\\"message\\":\\"All checks passed — ready for review\\"}"`
      : `curl -X POST http://127.0.0.1:${webhookPort}/ai -H "Content-Type: application/json" -d "{\\"agent\\":\\"Claude Code\\",\\"status\\":\\"done\\",\\"title\\":\\"AI đã xử lý xong\\",\\"message\\":\\"Đã chạy xong tác vụ và chờ bạn kiểm tra\\"}"`;

  const psCmd =
    lang === 'en'
      ? `Invoke-RestMethod -Method Post -Uri http://127.0.0.1:${webhookPort}/ai -ContentType 'application/json' -Body '{"agent":"Codex","status":"waiting","title":"Approval Needed","message":"Confirm deployment command"}'`
      : `Invoke-RestMethod -Method Post -Uri http://127.0.0.1:${webhookPort}/ai -ContentType 'application/json' -Body '{"agent":"Codex","status":"waiting","title":"AI cần xác nhận","message":"Hoàn tất build — nhấn để kiểm tra"}'`;

  const copySnippet = async (kind: 'curl' | 'ps', text: string) => {
    onPlayClick();
    await bridge.copyToClipboard(text);
    setCopiedMode(kind);
    window.setTimeout(() => setCopiedMode(null), 1600);
  };

  const handleRefresh = async () => {
    onPlayClick();
    setScanning(true);
    try {
      await bridge.refreshAiMonitor();
    } finally {
      window.setTimeout(() => setScanning(false), 300);
    }
  };

  return (
    <section className="ai-panel">
      <div className="ai-toolbar">
        <div className="ai-toolbar-left">
          <span
            className={`live-dot ${
              settings.aiMonitorEnabled && runningCount > 0
                ? 'severity-success pulse-accent'
                : settings.aiMonitorEnabled
                  ? 'severity-info'
                  : 'severity-warning'
            }`}
          />
          <strong className="ai-toolbar-title">
            {settings.aiMonitorEnabled
              ? t(
                  `${runningCount} AI đang chạy`,
                  `${runningCount} AI running`,
                )
              : t('Giám sát đang tạm dừng', 'Monitoring paused')}
          </strong>
          <span className="ai-req-counter">
            {aiMonitor.totalRequests} {t('request', 'req')}
          </span>
        </div>

        <div className="ai-toolbar-actions">
          <button
            type="button"
            data-ai-bell-toggle="1"
            className={`mini-btn ${settings.aiBellEnabled ? 'ai-bell-btn-on' : 'ai-bell-btn-muted'}`}
            title={
              settings.aiBellEnabled
                ? t('Đang bật chuông Ting-Ting — nhấn để tắt chuông', 'Ting-Ting bell ON — click to mute')
                : t('Đã tắt chuông — nhấn để bật lại chuông', 'Bell MUTED — click to unmute')
            }
            onClick={onToggleBell}
          >
            {settings.aiBellEnabled ? <Bell size={11} /> : <BellOff size={11} />}
            {settings.aiBellEnabled ? t('Chuông: BẬT', 'Bell: ON') : t('Tắt chuông', 'Bell: OFF')}
          </button>

          <button
            type="button"
            className={`mini-btn ${settings.aiFlashEnabled ? 'accent' : ''}`}
            title={t('Bật / Tắt sáng nhấp nháy Dynamic Island', 'Toggle Dynamic Island flash glow')}
            onClick={onToggleFlash}
          >
            <Zap size={11} />
            {settings.aiFlashEnabled ? t('Nháy: BẬT', 'Flash: ON') : t('Nháy: TẮT', 'Flash: OFF')}
          </button>

          <button
            type="button"
            className={`mini-btn ${settings.aiMonitorEnabled ? 'ai-bell-btn-on' : 'ai-bell-btn-muted'}`}
            title={t('Bật / Tắt tự động quét tiến trình & hoàn thành task AI', 'Toggle automatic AI process & task-completion monitoring')}
            onClick={onToggleMonitor}
          >
            <Power size={11} />
            {settings.aiMonitorEnabled ? t('Quét: BẬT', 'Scan: ON') : t('Quét: TẮT', 'Scan: OFF')}
          </button>

          <button
            type="button"
            data-ai-test-btn="1"
            className="mini-btn amber-on"
            title={t('Gửi thử một request AI để nghe Ting-Ting & xem đèn nháy', 'Send a test AI request to preview Ting-Ting & flash')}
            onClick={() => {
              void bridge.triggerTestAiRequest();
            }}
          >
            <BellRing size={11} />
            {t('Thử Ting-Ting', 'Test Alert')}
          </button>

          <button
            type="button"
            className="icon-chip"
            disabled={scanning}
            title={t('Quét lại các AI đang chạy', 'Rescan running AIs')}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={11} className={scanning ? 'spin-icon' : ''} />
          </button>
        </div>
      </div>

      <div className="ai-split-grid">
        {/* Left: Truly Active AI Agents & Loaded Models Only */}
        <div className="dev-col ai-col">
          <div className="ai-col-head">
            <span className="dev-col-title">
              <Bot size={12} className="accent-theme" />
              {t('AI & Model đang chạy thật', 'Active AI & Models')} ({activeAgents.length})
            </span>
          </div>

          {activeAgents.length === 0 ? (
            <div className="ai-empty">
              <Bot size={20} className="accent-theme" />
              <p>
                {settings.aiMonitorEnabled
                  ? t(
                      'Chưa có AI hoặc model nào đang xử lý lúc này. Khi bạn gửi prompt tới ChatGPT, Codex, Claude Code, Antigravity, VS Code Copilot hoặc nạp model Ollama/LM Studio, nó sẽ hiện ngay tại đây.',
                      'No AI or local model is actively running right now. Send a prompt in ChatGPT, Codex, Claude, Antigravity, VS Code, or load an Ollama/LM Studio model to see it live here.',
                    )
                  : t('Bật "Quét: BẬT" để tự động phát hiện AI đang chạy.', 'Enable "Scan: ON" to detect running AI tools.')}
              </p>
            </div>
          ) : (
            <div className="shelf-list">
              {activeAgents.map((agent) => (
                <div key={agent.id} className={`ai-agent-card status-${agent.status}`}>
                  <div className="ai-agent-top">
                    <span className={`live-dot ai-dot-${agent.status}`} />
                    <strong className="ai-agent-name">{agent.name}</strong>
                    <span className="ai-cat-tag">{getCategoryTag(agent.category)}</span>
                    <span className={`ai-status-pill status-${agent.status}`}>
                      {getStatusLabel(agent.status, lang)}
                    </span>
                    <button
                      type="button"
                      className="icon-chip"
                      title={
                        agent.port
                          ? `http://127.0.0.1:${agent.port}`
                          : t(`Mở cửa sổ ${agent.name}`, `Focus ${agent.name} window`)
                      }
                      onClick={() => {
                        onPlayClick();
                        if (agent.port) {
                          void bridge.openExternalUrl(`http://127.0.0.1:${agent.port}`);
                        } else {
                          void bridge.focusAiAgent({ appTarget: agent.name, pid: agent.pid });
                        }
                      }}
                    >
                      <ExternalLink size={10} />
                    </button>
                    {agent.source === 'webhook' && (
                      <button
                        type="button"
                        className="icon-chip"
                        title={t('Xóa phiên AI này', 'Remove agent session')}
                        onClick={() => void bridge.removeAiAgent(agent.id)}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>

                  <div className="ai-agent-meta">
                    {agent.model && <span className="ai-model-chip">{agent.model}</span>}
                    {agent.port && <span className="ai-meta-item">:{agent.port}</span>}
                    {agent.source === 'auto' && agent.processCount && (
                      <span className="ai-meta-item">
                        {agent.processCount} {t('tiến trình', 'proc')}
                        {agent.memoryMb ? ` • ${agent.memoryMb} MB` : ''}
                      </span>
                    )}
                    {agent.requestCount > 0 && (
                      <span className="ai-meta-item accent-theme">
                        {agent.requestCount} {t('request', 'req')}
                      </span>
                    )}
                  </div>

                  {agent.message && <p className="ai-agent-msg">{agent.message}</p>}

                  {agent.progress !== undefined && (
                    <div className="activity-bar-track">
                      <div
                        className={`activity-bar-fill severity-bg-${
                          agent.status === 'done'
                            ? 'success'
                            : agent.status === 'waiting' || agent.status === 'error'
                              ? 'warning'
                              : 'info'
                        }`}
                        style={{ width: `${agent.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {idleBgAgents.length > 0 && (
            <div className="ai-idle-bg-wrap">
              <button
                type="button"
                data-ai-idle-toggle="1"
                className="ai-idle-bg-toggle"
                onClick={() => {
                  onPlayClick();
                  setShowIdleBg((v) => !v);
                }}
              >
                <span>
                  {t('Đang mở ở nền (chờ)', 'Idle in background')} ({idleBgAgents.length}):{' '}
                  {idleBgAgents
                    .slice(0, 3)
                    .map((a) => a.name)
                    .join(', ')}
                  {idleBgAgents.length > 3 ? '…' : ''}
                </span>
                {showIdleBg ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              </button>
              {showIdleBg && (
                <div className="ai-idle-bg-list">
                  {idleBgAgents.map((a) => (
                    <div key={a.id} className="ai-idle-bg-row">
                      <span className="ai-idle-bg-name">
                        {a.name}
                        {a.port ? ` :${a.port}` : ''}
                      </span>
                      <span className="ai-meta-item">
                        {a.memoryMb ? `${a.memoryMb} MB` : t('Sẵn sàng', 'Ready')}
                      </span>
                      <button
                        type="button"
                        className="icon-chip"
                        title={t(`Mở ${a.name}`, `Open ${a.name}`)}
                        onClick={() => {
                          onPlayClick();
                          void bridge.focusAiAgent({ appTarget: a.name, pid: a.pid });
                        }}
                      >
                        <ExternalLink size={9} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Incoming AI Requests & Bell Notifications */}
        <div className="dev-col ai-col">
          <div className="ai-col-head">
            <span className="dev-col-title">
              {settings.aiBellEnabled ? (
                <Bell size={12} className="accent-amber" />
              ) : (
                <BellOff size={12} className="accent-rose" />
              )}
              {t('Thông báo & Request tới', 'Incoming AI Alerts')} ({aiMonitor.alerts.length})
            </span>
            {aiMonitor.alerts.length > 0 && (
              <button
                type="button"
                className="mini-btn danger"
                onClick={() => {
                  onPlayClick();
                  void bridge.clearAiAlerts();
                }}
              >
                <Trash2 size={10} /> {t('Xóa hết', 'Clear')}
              </button>
            )}
          </div>

          <div className="ai-webhook-box">
            <code className="ai-endpoint-code">POST http://127.0.0.1:{webhookPort}/ai</code>
            <div className="ai-copy-btns">
              <button
                type="button"
                data-ai-connect-web-btn="1"
                className="mini-btn accent"
                title={t(
                  'Cài tiện ích mở rộng có sẵn để tự bắt reply ChatGPT, Claude, Gemini, DeepSeek, Perplexity Web',
                  'Open bundled extension to auto-detect ChatGPT, Claude, Gemini, DeepSeek & Perplexity Web replies',
                )}
                onClick={async () => {
                  onPlayClick();
                  const res = await bridge.openBundledExtension();
                  flashConnect(res.message);
                }}
              >
                <FolderOpen size={10} /> Web AI
              </button>
              <button
                type="button"
                data-ai-install-hooks-btn="1"
                className="mini-btn"
                title={t(
                  'Tự nối Hook cho Claude Code (Antigravity, Codex, VS Code Copilot, Cline & Roo Code tự theo dõi sẵn)',
                  'Auto-install Claude Code Stop/Notification hooks (Antigravity, Codex, VS Code Copilot, Cline & Roo auto-watched)',
                )}
                onClick={async () => {
                  onPlayClick();
                  const res = await bridge.installAiCliHooks();
                  flashConnect(res.message);
                }}
              >
                <Plug size={10} /> CLI Hook
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => void copySnippet('curl', curlCmd)}
              >
                {copiedMode === 'curl' ? <Check size={10} className="accent-green" /> : <Copy size={10} />}
                cURL
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => void copySnippet('ps', psCmd)}
              >
                {copiedMode === 'ps' ? <Check size={10} className="accent-green" /> : <Copy size={10} />}
                PS1
              </button>
            </div>
          </div>
          {connectStatus && <p className="sync-guide-feedback">{connectStatus}</p>}

          {aiMonitor.alerts.length === 0 ? (
            <div className="ai-empty">
              <BellRing size={20} className="accent-amber" />
              <p>
                {t(
                  'Tự động bắt sự kiện hoàn thành / chờ duyệt từ Antigravity, Codex, Claude Code, Gemini CLI, Ollama hoặc Webhook — reo Ting-Ting & sáng nhấp nháy ngay.',
                  'Automatically detects task completion & approval prompts from Antigravity, Codex, Claude Code, Gemini CLI, Ollama, or Webhook — chimes Ting-Ting & flashes live.',
                )}
              </p>
            </div>
          ) : (
            <div className="shelf-list">
              {aiMonitor.alerts.map((al) => (
                <div key={al.id} className={`ai-alert-card ${!al.read ? 'is-unread' : ''} status-${al.status}`}>
                  <div className="ai-alert-card-head">
                    <span className={`live-dot ai-dot-${al.status}`} />
                    <span className="ai-alert-agent">{al.agentName}</span>
                    <span className="ai-alert-time">{formatAge(al.createdAt, lang)}</span>
                    {(al.appTarget || al.tabUrl || al.pid) && (
                      <button
                        type="button"
                        className="icon-chip accent-chip"
                        title={t(
                          `Mở ${al.appTarget || al.agentName}`,
                          `Focus ${al.appTarget || al.agentName}`,
                        )}
                        onClick={() => {
                          onPlayClick();
                          void bridge.focusAiAgent({
                            appTarget: al.appTarget || al.agentName,
                            tabUrl: al.tabUrl,
                            pid: al.pid,
                          });
                        }}
                      >
                        <ExternalLink size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa thông báo', 'Dismiss alert')}
                      onClick={() => void bridge.dismissAiAlert(al.id)}
                    >
                      <X size={10} />
                    </button>
                  </div>
                  <strong className="ai-alert-card-title">{al.title}</strong>
                  {al.command && <code className="ai-alert-cmd">$ {al.command}</code>}
                  <p className="ai-alert-card-msg">{al.message}</p>
                  {al.decision && (
                    <span className={`ai-decision-tag is-${al.decision}`}>
                      {al.decision === 'approved'
                        ? t('✓ Đã cho phép', '✓ Approved')
                        : al.decision === 'denied'
                          ? t('✕ Đã từ chối', '✕ Denied')
                          : `${t('Đã trả lời', 'Replied')}: ${al.replyText ?? ''}`}
                    </span>
                  )}
                  {!al.decision && (
                    <div className="ai-decision-bar">
                      {al.actionable && (
                        <>
                          <button
                            type="button"
                            className="ai-action-approve-btn"
                            onClick={() =>
                              void submitAlertDecision(al.id, al.agentName, 'approved')
                            }
                          >
                            <Check size={10} /> {t('Cho phép', 'Approve')}
                          </button>
                          <button
                            type="button"
                            className="ai-action-deny-btn"
                            onClick={() =>
                              void submitAlertDecision(al.id, al.agentName, 'denied')
                            }
                          >
                            <X size={10} /> {t('Từ chối', 'Deny')}
                          </button>
                        </>
                      )}
                      <input
                        type="text"
                        value={replyDrafts[al.id] ?? ''}
                        onFocus={() => bridge.setBlurSuppressed(true)}
                        onBlur={() => window.setTimeout(() => bridge.setBlurSuppressed(false), 160)}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [al.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (replyDrafts[al.id] ?? '').trim()) {
                            e.preventDefault();
                            void submitAlertDecision(
                              al.id,
                              al.agentName,
                              'replied',
                              replyDrafts[al.id],
                            );
                          }
                        }}
                        placeholder={
                          al.agentId.startsWith('web-')
                            ? t(`Nhắn thẳng tới ${al.agentName}...`, `Reply directly to ${al.agentName}...`)
                            : t('Trả lời nhanh...', 'Quick reply...')
                        }
                        className="compact-input ai-reply-in"
                      />
                      <button
                        type="button"
                        className="icon-chip accent-chip"
                        title={t('Gửi phản hồi', 'Send reply')}
                        onClick={() => {
                          const txt = (replyDrafts[al.id] ?? '').trim();
                          if (!txt) return;
                          void submitAlertDecision(al.id, al.agentName, 'replied', txt);
                        }}
                      >
                        <Send size={10} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
