import {
  Bell,
  Bookmark,
  Box,
  Camera,
  Check,
  ClipboardList,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Mic,
  MicOff,
  Pin,
  Play,
  Plug,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Skull,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type {
  BookmarkItem,
  ClipboardCategory,
  ClipboardItem,
  DockerContainerInfo,
  ListeningPortInfo,
  LiveActivity,
  PluginDefinition,
  ResolvedLanguage,
  ToolsSubTab,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { BookmarksView } from './BookmarksView';
import { PdfToolsView } from './PdfToolsView';
import { ScreenStudioView } from './ScreenStudioView';

interface ToolsPanelProps {
  bridge: IslandBridgeApi;
  subTab: ToolsSubTab;
  onSubTabChange: (tab: ToolsSubTab) => void;
  clipboardItems: ClipboardItem[];
  clipboardSkipSecrets: boolean;
  bookmarks: BookmarkItem[];
  activities: LiveActivity[];
  plugins: PluginDefinition[];
  micMuted: boolean | null;
  webhookPort: number;
  recordingActive: boolean;
  recordingSecs: number;
  onStartRecording: (sourceId: string, withSystemAudio: boolean, withMic: boolean) => Promise<void>;
  onStopRecording: () => void;
  onSimulateWebhook: () => void;
  onPlayClick: () => void;
  onCelebrate?: () => void;
}

function formatRelativeAge(ts: number, lang: ResolvedLanguage): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (lang === 'en') {
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    return `${Math.floor(diffSec / 3600)}h ago`;
  }
  if (diffSec < 60) return `${diffSec} giây trước`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  return `${Math.floor(diffSec / 3600)} giờ trước`;
}

export function ToolsPanel({
  bridge,
  subTab,
  onSubTabChange,
  clipboardItems,
  clipboardSkipSecrets,
  bookmarks,
  activities,
  plugins,
  micMuted,
  webhookPort,
  recordingActive,
  recordingSecs,
  onStartRecording,
  onStopRecording,
  onSimulateWebhook,
  onPlayClick,
  onCelebrate,
}: ToolsPanelProps) {
  const { lang, t } = useI18n();
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [clipFilter, setClipFilter] = useState<ClipboardCategory>('all');
  const [copiedCurl, setCopiedCurl] = useState(false);

  const clipCatLabels: Record<ClipboardCategory, string> = {
    all: t('Tất cả', 'All'),
    work: t('Công việc', 'Work'),
    personal: t('Cá nhân', 'Personal'),
    code: 'Code',
    other: t('Khác', 'Other'),
  };
  const clipCatOrder: Array<Exclude<ClipboardCategory, 'all'>> = ['work', 'personal', 'code', 'other'];
  const visibleClips =
    clipFilter === 'all'
      ? clipboardItems
      : clipboardItems.filter((c) => c.category === clipFilter);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState('');
  const [camBright, setCamBright] = useState(false);

  const [ports, setPorts] = useState<ListeningPortInfo[]>([]);
  const [containers, setContainers] = useState<DockerContainerInfo[]>([]);
  const [devLoading, setDevLoading] = useState(false);

  const refreshDev = useCallback(async () => {
    setDevLoading(true);
    try {
      const [p, d] = await Promise.all([
        bridge.listListeningPorts(),
        bridge.listDockerContainers(),
      ]);
      setPorts(p);
      setContainers(d);
    } finally {
      setDevLoading(false);
    }
  }, [bridge]);

  useEffect(() => {
    if (subTab === 'dev') {
      void refreshDev();
    }
  }, [subTab, refreshDev]);

  useEffect(() => {
    if (subTab !== 'camera' || !camActive) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    setCamError('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError(t('Thiết bị không hỗ trợ mở camera.', 'Camera access is not supported on this device.'));
      setCamActive(false);
      return;
    }

    void navigator.mediaDevices
      .getUserMedia({ video: { width: 420, height: 240, facingMode: 'user' }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((trTrack) => trTrack.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play().catch(() => undefined);
        }
      })
      .catch((err) => {
        setCamError(
          err instanceof Error
            ? t(`Không mở được camera: ${err.message}`, `Camera error: ${err.message}`)
            : t('Chưa cấp quyền hoặc không tìm thấy Webcam', 'Camera permission denied or not found'),
        );
        setCamActive(false);
      });

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((trTrack) => trTrack.stop());
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [subTab, camActive, t]);

  const curlSnippet =
    lang === 'en'
      ? `curl -X POST http://127.0.0.1:${webhookPort}/activity -H "Content-Type: application/json" -d "{\\"title\\":\\"Deploy Ready\\",\\"subtitle\\":\\"Build succeeded\\",\\"progress\\":100,\\"severity\\":\\"success\\",\\"ttlMs\\":7000}"`
      : `curl -X POST http://127.0.0.1:${webhookPort}/activity -H "Content-Type: application/json" -d "{\\"title\\":\\"Triển khai xong\\",\\"subtitle\\":\\"Bản dựng đã sẵn sàng\\",\\"progress\\":100,\\"severity\\":\\"success\\",\\"ttlMs\\":7000}"`;

  return (
    <section className="tools-panel">
      <div className="subtab-strip tools-subtab-strip">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'clip' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('clip');
          }}
        >
          <ClipboardList size={11} /> {t('Clipboard', 'Clipboard')} ({clipboardItems.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'bookmarks' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('bookmarks');
          }}
        >
          <Bookmark size={11} /> {t('Bookmark', 'Bookmarks')} ({bookmarks.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'pdf' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('pdf');
          }}
        >
          <FileText size={11} /> PDF
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'studio' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('studio');
          }}
        >
          <Video size={11} /> {t('Chụp & Quay', 'Capture')}
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'camera' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('camera');
          }}
        >
          <Camera size={11} /> {t('Gương', 'Mirror')}
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'dev' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('dev');
          }}
        >
          <Terminal size={11} /> Dev
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'live' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('live');
          }}
        >
          <Bell size={11} /> Hook ({activities.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'plugins' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            onSubTabChange('plugins');
          }}
        >
          <Plug size={11} /> {t('Plugin', 'Plugins')}
        </button>
      </div>

      {subTab === 'clip' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <div className="cat-pill-row">
              {(['all', 'work', 'personal', 'code', 'other'] as ClipboardCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`cat-pill cat-${cat} ${clipFilter === cat ? 'is-active' : ''}`}
                  onClick={() => {
                    onPlayClick();
                    setClipFilter(cat);
                  }}
                >
                  {clipCatLabels[cat]}
                </button>
              ))}
              {clipboardSkipSecrets && (
                <span
                  className="clip-ram-badge"
                  title={t('Lưu RAM riêng tư • Tự bỏ qua mật khẩu & API key • Ctrl+Shift+V dán nhanh', 'RAM-only private • Skips passwords & API keys • Ctrl+Shift+V quick paste')}
                >
                  <ShieldCheck size={10} /> RAM
                </span>
              )}
            </div>
            {clipboardItems.some((c) => !c.pinned) && (
              <button
                type="button"
                className="mini-btn danger"
                onClick={() => void bridge.clearClipboardHistory()}
              >
                <Trash2 size={11} /> {t('Xóa hết', 'Clear')}
              </button>
            )}
          </div>
          {visibleClips.length === 0 ? (
            <div className="shelf-empty">
              <ClipboardList size={20} className="accent-theme" />
              <p>
                {t(
                  'Sao chép chữ hoặc ảnh ở bất kỳ đâu — lưu RAM riêng tư, tự lọc mật khẩu, nhấn Ctrl+Shift+V để mở dán nhanh.',
                  'Copy text or images anywhere — RAM-only private storage, skips passwords, press Ctrl+Shift+V for quick paste.',
                )}
              </p>
            </div>
          ) : (
            <div className="shelf-list">
              {visibleClips.map((item) => (
                <div
                  key={item.id}
                  className="clip-item"
                  onClick={async () => {
                    onPlayClick();
                    const ok = await bridge.copyClipboardItem(item.id);
                    if (ok) {
                      setCopiedClipId(item.id);
                      window.setTimeout(() => setCopiedClipId(null), 1200);
                    }
                  }}
                >
                  {item.kind === 'image' && item.imageDataUrl && (
                    <img src={item.imageDataUrl} alt="" className="clip-img-thumb" />
                  )}
                  <div className="clip-text-wrap">
                    <span className="clip-preview" title={item.text || item.preview}>
                      {item.preview}
                    </span>
                    <span className="clip-meta">
                      <span className={`clip-cat-dot cat-${item.category}`} />
                      {clipCatLabels[item.category]} •{' '}
                      {copiedClipId === item.id
                        ? t('Đã sao chép!', 'Copied!')
                        : formatRelativeAge(item.copiedAt, lang)}
                    </span>
                  </div>
                  <div className="shelf-item-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="mini-btn"
                      title={t('Đổi thư mục màu', 'Cycle color folder')}
                      onClick={() => {
                        const next =
                          clipCatOrder[
                            (clipCatOrder.indexOf(item.category) + 1) % clipCatOrder.length
                          ];
                        void bridge.setClipboardCategory(item.id, next);
                      }}
                    >
                      {clipCatLabels[item.category]}
                    </button>
                    {item.kind === 'image' && item.imageDataUrl && (
                      <button
                        type="button"
                        className="icon-chip"
                        title={t('Ghim ảnh nổi lên desktop', 'Pin image floating on desktop')}
                        onClick={() =>
                          void bridge.pinImageOnDesktop({
                            dataUrl: item.imageDataUrl!,
                            title: 'Clipboard Image',
                          })
                        }
                      >
                        <ExternalLink size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`icon-chip ${item.pinned ? 'is-pinned' : ''}`}
                      title={item.pinned ? t('Bỏ ghim', 'Unpin') : t('Ghim mục này', 'Pin item')}
                      onClick={() => void bridge.toggleClipboardPin(item.id)}
                    >
                      <Pin size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Sao chép lại', 'Copy again')}
                      onClick={() => void bridge.copyClipboardItem(item.id)}
                    >
                      {copiedClipId === item.id ? (
                        <Check size={11} className="accent-green" />
                      ) : (
                        <Copy size={11} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa mục này', 'Delete item')}
                      onClick={() => void bridge.removeClipboardItem(item.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'bookmarks' && (
        <BookmarksView bridge={bridge} bookmarks={bookmarks} onPlayClick={onPlayClick} />
      )}

      {subTab === 'pdf' && (
        <PdfToolsView
          bridge={bridge}
          onPlayClick={onPlayClick}
          onSuccessCelebrate={onCelebrate}
        />
      )}

      {subTab === 'studio' && (
        <ScreenStudioView
          bridge={bridge}
          recordingActive={recordingActive}
          recordingSecs={recordingSecs}
          onStartRecording={onStartRecording}
          onStopRecording={onStopRecording}
          onPlayClick={onPlayClick}
        />
      )}

      {subTab === 'camera' && (
        <div className="camera-panel">
          <div className={`mirror-frame ${camBright ? 'is-bright' : ''}`}>
            {camActive ? (
              <video ref={videoRef} autoPlay playsInline muted className="mirror-video" />
            ) : (
              <div className="mirror-placeholder">
                <Camera size={26} className="accent-theme" />
                <span>{camError || t('Soi gương nhanh trước khi vào họp', 'Quick mirror check before meetings')}</span>
              </div>
            )}
          </div>
          <div className="camera-controls-col">
            <button
              type="button"
              className={`action-primary ${camActive ? 'is-live' : ''}`}
              onClick={() => {
                onPlayClick();
                setCamActive((prev) => !prev);
              }}
            >
              <Camera size={14} />
              <span>{camActive ? t('Tắt gương', 'Close Mirror') : t('Mở gương Webcam', 'Open Webcam Mirror')}</span>
            </button>
            <button
              type="button"
              className={`action-ghost ${micMuted ? 'danger-outline' : ''}`}
              onClick={() => {
                onPlayClick();
                void bridge.toggleMicMute();
              }}
            >
              {micMuted ? <MicOff size={14} className="accent-rose" /> : <Mic size={14} className="accent-green" />}
              <span>
                {micMuted === null
                  ? t('Bật / Tắt Micro máy', 'Toggle System Mic')
                  : micMuted
                    ? t('Micro ĐANG TẮT (Nhấn mở)', 'Mic MUTED (Click to unmute)')
                    : t('Micro ĐANG BẬT (Nhấn tắt)', 'Mic LIVE (Click to mute)')}
              </span>
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => setCamBright((b) => !b)}
            >
              {t('Đèn viền sáng mặt', 'Face Ring Light')}: {camBright ? t('BẬT', 'ON') : t('TẮT', 'OFF')}
            </button>
            <p className="timer-hint">
              {t(
                'Camera tự động ngắt ngay khi bạn rời tab này hoặc thu gọn thanh Island.',
                'Camera turns off automatically when you leave this tab or collapse the Island.',
              )}
            </p>
          </div>
        </div>
      )}

      {subTab === 'dev' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <span className="shelf-caption">
              {t('Cổng TCP đang mở', 'Open TCP Ports')} ({ports.length}) • Docker ({containers.length})
            </span>
            <button
              type="button"
              className="mini-btn"
              disabled={devLoading}
              onClick={() => {
                onPlayClick();
                void refreshDev();
              }}
            >
              <RefreshCw size={11} /> {devLoading ? t('Đang quét...', 'Scanning...') : t('Làm mới', 'Refresh')}
            </button>
          </div>

          <div className="dev-split-grid">
            <div className="dev-col">
              <div className="dev-col-title">{t('Cổng máy cục bộ (Localhost)', 'Localhost Listening Ports')}</div>
              {ports.length === 0 ? (
                <div className="dev-empty">{t('Chưa thấy cổng phát triển nào đang mở', 'No listening dev ports found')}</div>
              ) : (
                <div className="shelf-list">
                  {ports.map((p) => (
                    <div key={`${p.port}-${p.pid}`} className="dev-row">
                      <span className="port-badge">:{p.port}</span>
                      <div className="dev-info">
                        <span className="shelf-name">{p.processName}</span>
                        <span className="shelf-size">PID {p.pid}</span>
                      </div>
                      <button
                        type="button"
                        className="icon-chip"
                        title={t(`Mở http://127.0.0.1:${p.port}`, `Open http://127.0.0.1:${p.port}`)}
                        onClick={() => void bridge.openExternalUrl(`http://127.0.0.1:${p.port}`)}
                      >
                        <ExternalLink size={10} />
                      </button>
                      <button
                        type="button"
                        className="icon-chip danger-chip"
                        title={t(`Tắt tiến trình PID ${p.pid}`, `Kill process PID ${p.pid}`)}
                        onClick={async () => {
                          onPlayClick();
                          await bridge.killPid(p.pid);
                          setTimeout(() => void refreshDev(), 300);
                        }}
                      >
                        <Skull size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="dev-col">
              <div className="dev-col-title">
                <Box size={11} /> Docker Containers
              </div>
              {containers.length === 0 ? (
                <div className="dev-empty">
                  {t('Docker chưa chạy hoặc chưa có container nào', 'Docker not running or no containers found')}
                </div>
              ) : (
                <div className="shelf-list">
                  {containers.map((c) => (
                    <div key={c.id} className="dev-row">
                      <span className={`live-dot ${c.running ? 'severity-success' : 'severity-warning'}`} />
                      <div className="dev-info">
                        <span className="shelf-name">{c.name}</span>
                        <span className="shelf-size">{c.status}</span>
                      </div>
                      <button
                        type="button"
                        className="icon-chip"
                        title={c.running ? t('Dừng container', 'Stop container') : t('Khởi chạy container', 'Start container')}
                        onClick={async () => {
                          await bridge.dockerAction({
                            id: c.id,
                            action: c.running ? 'stop' : 'start',
                          });
                          void refreshDev();
                        }}
                      >
                        {c.running ? <Square size={10} /> : <Play size={10} />}
                      </button>
                      <button
                        type="button"
                        className="icon-chip"
                        title={t('Khởi động lại', 'Restart')}
                        onClick={async () => {
                          await bridge.dockerAction({ id: c.id, action: 'restart' });
                          void refreshDev();
                        }}
                      >
                        <RotateCw size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'live' && (
        <div className="subpanel-body">
          <div className="webhook-bar">
            <div className="webhook-info">
              <Sparkles size={13} className="accent-theme" />
              <code>POST http://127.0.0.1:{webhookPort}/activity</code>
            </div>
            <div className="webhook-btns">
              <button
                type="button"
                className="mini-btn"
                onClick={async () => {
                  await bridge.copyToClipboard(curlSnippet);
                  setCopiedCurl(true);
                  window.setTimeout(() => setCopiedCurl(false), 1600);
                }}
              >
                {copiedCurl ? <Check size={11} /> : <Copy size={11} />}
                {copiedCurl ? t('Đã chép', 'Copied') : t('Lệnh cURL', 'cURL')}
              </button>
              <button type="button" className="mini-btn accent" onClick={onSimulateWebhook}>
                {t('Thử thông báo', 'Test Ping')}
              </button>
            </div>
          </div>
          {activities.length === 0 ? (
            <div className="shelf-empty">
              <Bell size={20} className="accent-violet" />
              <p>
                {t(
                  'Gửi tiến trình terminal hoặc CI/CD về cổng webhook cục bộ để hiện trực tiếp.',
                  'POST terminal or CI/CD progress to the local webhook to show Live Activities.',
                )}
              </p>
            </div>
          ) : (
            <div className="activity-list">
              {activities.map((item) => (
                <div key={item.id} className="activity-card">
                  <div className="activity-head">
                    <span className={`live-dot severity-${item.severity}`} />
                    <strong className="activity-title">{item.title}</strong>
                    <span className="activity-source">{item.source}</span>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Ẩn thông báo', 'Dismiss')}
                      onClick={() => void bridge.dismissActivity(item.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                  {item.subtitle && <p className="activity-sub">{item.subtitle}</p>}
                  {item.progress !== undefined && (
                    <div className="activity-bar-track">
                      <div
                        className={`activity-bar-fill severity-bg-${item.severity}`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'plugins' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <span className="shelf-caption">
              {t('Tự nạp từ thư mục ~/.axiom-island/plugins/*.json', 'Auto-loaded from ~/.axiom-island/plugins/*.json')}
            </span>
            <div className="shelf-toolbar-actions">
              <button
                type="button"
                className="mini-btn"
                onClick={() => void bridge.openPluginsFolder()}
              >
                <FolderOpen size={11} /> {t('Thư mục', 'Folder')}
              </button>
              <button
                type="button"
                className="mini-btn accent"
                onClick={() => void bridge.reloadPlugins()}
              >
                <RefreshCw size={11} /> {t('Tải lại', 'Reload')}
              </button>
            </div>
          </div>
          <div className="shelf-list">
            {plugins.map((pl) => (
              <div key={pl.id} className="shelf-item">
                <div className="shelf-ext">{(pl.badge || 'MOD').slice(0, 4)}</div>
                <div className="shelf-file-info">
                  <span className="shelf-name">{pl.name}</span>
                  <span className="shelf-size">{pl.description || pl.target}</span>
                </div>
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={() => {
                    onPlayClick();
                    void bridge.runPlugin(pl.id);
                  }}
                >
                  <Play size={10} /> {t('Chạy', 'Run')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
