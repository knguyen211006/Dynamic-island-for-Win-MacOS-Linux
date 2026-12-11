import {
  ArrowUpRight,
  Camera,
  Copy,
  Download,
  Mic,
  MicOff,
  Pencil,
  Pin,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  Type,
  Undo2,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { ScreenSourceInfo } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatTimer } from '../utils/formatters';

type DrawTool = 'pen' | 'arrow' | 'rect' | 'text';

interface DrawOp {
  tool: DrawTool;
  color: string;
  points: Array<{ x: number; y: number }>;
  text?: string;
}

interface ScreenStudioViewProps {
  bridge: IslandBridgeApi;
  recordingSecs: number;
  recordingActive: boolean;
  onStartRecording: (sourceId: string, withSystemAudio: boolean, withMic: boolean) => Promise<void>;
  onStopRecording: () => void;
  onPlayClick: () => void;
}

const COLORS = ['#fb7185', '#fbbf24', '#34d399', '#38bdf8', '#ffffff'];

export function ScreenStudioView({
  bridge,
  recordingSecs,
  recordingActive,
  onStartRecording,
  onStopRecording,
  onPlayClick,
}: ScreenStudioViewProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'annotate' | 'record'>('annotate');

  // Capture & Annotate state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string>('');
  const [tool, setTool] = useState<DrawTool>('arrow');
  const [color, setColor] = useState<string>(COLORS[0]);
  const [textDraft, setTextDraft] = useState('Note');
  const [ops, setOps] = useState<DrawOp[]>([]);
  const [draftOp, setDraftOp] = useState<DrawOp | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  // Screen Recorder state
  const [sources, setSources] = useState<ScreenSourceInfo[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [withSystemAudio, setWithSystemAudio] = useState(true);
  const [withMic, setWithMic] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const countdownTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void bridge.getCompanionStatus().then((st) => setIsMac(st.platform === 'darwin'));
  }, [bridge]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 2400);
  };

  const refreshSources = useCallback(() => {
    void bridge.listScreenSources().then((list) => {
      setSources(list);
      setSelectedSourceId((prev) => (list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ''));
    });
  }, [bridge]);

  useEffect(() => {
    if (mode === 'record' && sources.length === 0) {
      refreshSources();
    }
  }, [mode, sources.length, refreshSources]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, []);

  const redraw = useCallback(
    (list: DrawOp[], active: DrawOp | null) => {
      const canvas = canvasRef.current;
      const img = bgImgRef.current;
      if (!canvas || !img) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const all = active ? [...list, active] : list;
      for (const op of all) {
        if (op.points.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = op.color;
        ctx.fillStyle = op.color;
        ctx.lineWidth = Math.max(3, canvas.width / 260);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (op.tool === 'pen') {
          ctx.beginPath();
          ctx.moveTo(op.points[0].x, op.points[0].y);
          for (let i = 1; i < op.points.length; i++) {
            ctx.lineTo(op.points[i].x, op.points[i].y);
          }
          ctx.stroke();
        } else if (op.tool === 'rect' && op.points.length >= 2) {
          const p0 = op.points[0];
          const p1 = op.points[op.points.length - 1];
          ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
        } else if (op.tool === 'arrow' && op.points.length >= 2) {
          const p0 = op.points[0];
          const p1 = op.points[op.points.length - 1];
          const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
          const head = Math.max(14, canvas.width / 55);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p1.x - head * Math.cos(angle - Math.PI / 6), p1.y - head * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(p1.x - head * Math.cos(angle + Math.PI / 6), p1.y - head * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        } else if (op.tool === 'text' && op.text) {
          const p0 = op.points[0];
          const fontSize = Math.max(20, Math.round(canvas.width / 38));
          ctx.font = `700 ${fontSize}px Inter, Segoe UI, sans-serif`;
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 6;
          ctx.fillText(op.text, p0.x, p0.y);
        }
        ctx.restore();
      }
    },
    [],
  );

  useEffect(() => {
    if (!capturedUrl || mode !== 'annotate') return;
    const applyImg = (img: HTMLImageElement) => {
      bgImgRef.current = img;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = img.naturalWidth || 1280;
        canvas.height = img.naturalHeight || 720;
      }
      redraw(ops, draftOp);
    };
    // Reuse already-decoded image if returning from 'record' tab to 'annotate'
    if (bgImgRef.current && bgImgRef.current.src === capturedUrl && bgImgRef.current.complete) {
      applyImg(bgImgRef.current);
      return;
    }
    const img = new Image();
    img.onload = () => applyImg(img);
    img.src = capturedUrl;
  }, [capturedUrl, mode]);

  useEffect(() => {
    redraw(ops, draftOp);
  }, [ops, draftOp, redraw]);

  const toCanvasPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handleCapture = async () => {
    onPlayClick();
    const url = await bridge.capturePrimaryDesktop();
    if (url) {
      setCapturedUrl(url);
      setOps([]);
      setDraftOp(null);
      flash(t('Đã chụp màn hình — vẽ chú thích hoặc ghim nổi ngay!', 'Captured — annotate or pin!'));
    } else {
      flash(t('Không chụp được màn hình', 'Screen capture failed'));
    }
  };

  const exportCanvasDataUrl = (): string => {
    const canvas = canvasRef.current;
    if (!canvas) return capturedUrl;
    return canvas.toDataURL('image/png');
  };

  const handleTriggerRecord = () => {
    onPlayClick();
    if (countdown > 0) {
      if (countdownTimerRef.current) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdown(0);
      return;
    }
    if (recordingActive) {
      onStopRecording();
      return;
    }
    const targetId = selectedSourceId || sources[0]?.id;
    if (!targetId) {
      flash(t('Không tìm thấy màn hình để quay', 'No display source available'));
      return;
    }
    setCountdown(3);
    let left = 3;
    if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      setCountdown(left);
      if (left <= 0) {
        if (countdownTimerRef.current) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        void onStartRecording(targetId, withSystemAudio, withMic);
      }
    }, 1000);
  };

  return (
    <div className="subpanel-body studio-panel">
      <div className="shelf-toolbar">
        <div className="shelf-toolbar-actions">
          <button
            type="button"
            className={`mini-btn ${mode === 'annotate' ? 'accent' : ''}`}
            onClick={() => {
              onPlayClick();
              setMode('annotate');
            }}
          >
            <Camera size={11} /> {t('Chụp & Chú thích', 'Capture & Annotate')}
          </button>
          <button
            type="button"
            className={`mini-btn ${mode === 'record' ? 'accent' : ''}`}
            onClick={() => {
              onPlayClick();
              setMode('record');
            }}
          >
            <Video size={11} /> {t('Quay màn hình', 'Screen Recorder')}
          </button>
        </div>
        {statusMsg && <span className="status-flash">{statusMsg}</span>}
      </div>

      {mode === 'annotate' ? (
        <div className="studio-annotate-body">
          <div className="studio-tools-bar">
            <button type="button" className="mini-btn accent" onClick={() => void handleCapture()}>
              <Camera size={11} /> {t('Chụp màn hình', 'Capture')}
            </button>
            {(
              [
                { id: 'arrow', icon: ArrowUpRight, label: t('Mũi tên', 'Arrow') },
                { id: 'rect', icon: Square, label: t('Khung', 'Box') },
                { id: 'pen', icon: Pencil, label: t('Bút', 'Pen') },
                { id: 'text', icon: Type, label: t('Chữ', 'Text') },
              ] as const
            ).map((it) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.id}
                  type="button"
                  className={`icon-chip ${tool === it.id ? 'is-pinned' : ''}`}
                  title={it.label}
                  onClick={() => setTool(it.id)}
                >
                  <Icon size={11} />
                </button>
              );
            })}
            {tool === 'text' && (
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder={t('Chữ...', 'Label...')}
                className="compact-input studio-text-in"
              />
            )}
            <div className="studio-colors">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`studio-color-dot ${color === c ? 'is-active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
            <button
              type="button"
              className="icon-chip"
              title={t('Hoàn tác', 'Undo')}
              disabled={ops.length === 0}
              onClick={() => setOps((prev) => prev.slice(0, -1))}
            >
              <Undo2 size={11} />
            </button>
            <button
              type="button"
              className="icon-chip"
              title={t('Xóa nét vẽ', 'Clear')}
              disabled={ops.length === 0}
              onClick={() => setOps([])}
            >
              <Trash2 size={11} />
            </button>
            {capturedUrl && (
              <>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={async () => {
                    const res = await bridge.saveAnnotatedImage({
                      dataUrl: exportCanvasDataUrl(),
                      copyToClipboard: true,
                    });
                    flash(
                      res.copied
                        ? t('Đã chép ảnh vào bộ nhớ tạm!', 'Copied image to clipboard!')
                        : t('Không chép được ảnh', 'Failed to copy image'),
                    );
                  }}
                >
                  <Copy size={10} /> {t('Chép', 'Copy')}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={async () => {
                    const res = await bridge.saveAnnotatedImage({
                      dataUrl: exportCanvasDataUrl(),
                      saveToDesktop: true,
                    });
                    flash(
                      res.savedPath
                        ? t('Đã lưu PNG ra Desktop!', 'Saved PNG to Desktop!')
                        : t('Không lưu được ảnh PNG', 'Failed to save PNG'),
                    );
                  }}
                >
                  <Download size={10} /> PNG
                </button>
                <button
                  type="button"
                  className="mini-btn amber-on"
                  title={t('Ghim ảnh nổi luôn nằm trên màn hình', 'Pin floating image always-on-top')}
                  onClick={async () => {
                    const ok = await bridge.pinImageOnDesktop({
                      dataUrl: exportCanvasDataUrl(),
                      title: 'Axiom Screenshot',
                    });
                    flash(
                      ok
                        ? t('Đã ghim ảnh nổi trên màn hình!', 'Pinned floating window!')
                        : t('Không ghim được ảnh nổi', 'Failed to pin floating image'),
                    );
                  }}
                >
                  <Pin size={10} /> {t('Ghim nổi', 'Pin')}
                </button>
              </>
            )}
          </div>

          <div className="studio-canvas-wrap">
            {capturedUrl ? (
              <canvas
                ref={canvasRef}
                className="studio-canvas"
                onPointerDown={(e) => {
                  const pt = toCanvasPoint(e);
                  if (tool === 'text') {
                    setOps((prev) => [
                      ...prev,
                      { tool: 'text', color, points: [pt], text: textDraft || 'Note' },
                    ]);
                    return;
                  }
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraftOp({ tool, color, points: [pt, pt] });
                }}
                onPointerMove={(e) => {
                  if (!draftOp) return;
                  const pt = toCanvasPoint(e);
                  if (draftOp.tool === 'pen') {
                    setDraftOp((prev) =>
                      prev ? { ...prev, points: [...prev.points, pt] } : null,
                    );
                  } else {
                    setDraftOp((prev) =>
                      prev ? { ...prev, points: [prev.points[0], pt] } : null,
                    );
                  }
                }}
                onPointerUp={() => {
                  if (draftOp) {
                    setOps((prev) => [...prev, draftOp]);
                    setDraftOp(null);
                  }
                }}
              />
            ) : (
              <div className="shelf-empty">
                <Camera size={22} className="accent-theme" />
                <p>
                  {t(
                    'Bấm "Chụp màn hình" để vẽ mũi tên, khung, chữ chú thích rồi sao chép, lưu PNG hoặc Ghim nổi lên desktop.',
                    'Click "Capture" to draw arrows, boxes, or labels, then copy, save PNG, or Pin floating on desktop.',
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="studio-record-body">
          <div className="studio-source-grid">
            {sources.map((src) => (
              <button
                key={src.id}
                type="button"
                className={`studio-source-card ${selectedSourceId === src.id ? 'is-selected' : ''}`}
                onClick={() => setSelectedSourceId(src.id)}
              >
                {src.thumbnailDataUrl && (
                  <img src={src.thumbnailDataUrl} alt={src.name} className="studio-source-thumb" />
                )}
                <span>{src.name}</span>
              </button>
            ))}
          </div>

          <div className="studio-record-controls">
            <button
              type="button"
              className={`toggle-chip ${withSystemAudio ? 'is-on' : ''}`}
              disabled={recordingActive}
              onClick={() => setWithSystemAudio((v) => !v)}
            >
              {withSystemAudio ? <Volume2 size={11} /> : <VolumeX size={11} />}{' '}
              {t('Âm thanh máy', 'System Audio')}: {withSystemAudio ? t('BẬT', 'ON') : t('TẮT', 'OFF')}
            </button>
            <button
              type="button"
              className={`toggle-chip ${withMic ? 'is-on' : ''}`}
              disabled={recordingActive}
              onClick={() => setWithMic((v) => !v)}
            >
              {withMic ? <Mic size={11} /> : <MicOff size={11} />}{' '}
              {t('Micro', 'Microphone')}: {withMic ? t('BẬT', 'ON') : t('TẮT', 'OFF')}
            </button>
            <button
              type="button"
              className="icon-chip"
              title={t('Làm mới danh sách màn hình', 'Refresh display sources')}
              disabled={recordingActive}
              onClick={() => {
                onPlayClick();
                refreshSources();
              }}
            >
              <RefreshCw size={11} />
            </button>
            <button
              type="button"
              className={`action-primary ${recordingActive ? 'is-live' : ''}`}
              onClick={handleTriggerRecord}
            >
              {recordingActive ? <Square size={12} /> : <Video size={12} />}
              <span>
                {countdown > 0
                  ? t(`Hủy (${countdown}s)...`, `Cancel (${countdown}s)...`)
                  : recordingActive
                    ? `${t('Dừng & Lưu video', 'Stop & Save')} (${formatTimer(recordingSecs)})`
                    : t('Quay màn hình (3s)', 'Record Screen (3s)')}
              </span>
            </button>
          </div>
          <p className="timer-hint">
            {t(
              'Bạn có thể thu gọn thanh Island khi đang quay — chấm đỏ REC sẽ hiện ở đỉnh màn hình. Bật "Ẩn khỏi chụp/quay" trong Cài đặt để đảo không lọt vào video.',
              'You can collapse the Island while recording — a live red REC indicator stays on top. Enable "Hide from Capture" in Settings to keep the Island out of videos.',
            )}
          </p>
          {isMac && withSystemAudio && (
            <div className="mac-audio-perm-bar">
              <span>
                {t(
                  'macOS 13+ ghi âm thanh nội bộ trực tiếp qua Apple ScreenCaptureKit (chỉ cần cấp quyền Screen & System Audio 1 lần; macOS cũ tự dùng BlackHole nếu có).',
                  'macOS 13+ captures internal audio natively via Apple ScreenCaptureKit (grant Screen & System Audio once; older macOS auto-uses BlackHole if present).',
                )}
              </span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => {
                  onPlayClick();
                  void bridge.openAudioCaptureSettings();
                }}
              >
                <ShieldCheck size={10} /> {t('Mở quyền macOS', 'macOS Settings')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
