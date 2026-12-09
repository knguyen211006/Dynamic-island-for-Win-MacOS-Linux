import { Dices, Home, Image as ImageIcon, Minus, Plus, RotateCcw, Sun, Trash2, Wind, X } from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../../preload';
import type { LifeDataState } from '../../../shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { getSoftboxToneLabel } from '../../utils/formatters';
import type { SoftboxState } from '../LifePanel';

interface LifeFunSectionProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  breathingActive: boolean;
  onStartBreathing: () => void;
  softbox: SoftboxState;
  onSoftboxChange: (next: SoftboxState) => void;
  holdPopup: () => void;
  releasePopup: () => void;
  onPlayClick: () => void;
}

export function LifeFunSection({
  bridge,
  life,
  breathingActive,
  onStartBreathing,
  softbox,
  onSoftboxChange,
  holdPopup,
  releasePopup,
  onPlayClick,
}: LifeFunSectionProps) {
  const { lang, t } = useI18n();
  const [funView, setFunView] = useState<'spin' | 'tally' | 'photo' | 'home'>('spin');
  const [spinResult, setSpinResult] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [spinNewOpt, setSpinNewOpt] = useState('');
  const [tallyNewName, setTallyNewName] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [shName, setShName] = useState('');
  const [shUrl, setShUrl] = useState('');
  const [shMethod, setShMethod] = useState<'POST' | 'GET'>('POST');
  const [shBody, setShBody] = useState('');

  const handleSpin = () => {
    if (spinning || life.spinnerOptions.length === 0) return;
    onPlayClick();
    setSpinning(true);
    let ticks = 0;
    const iv = window.setInterval(() => {
      const pick = life.spinnerOptions[Math.floor(Math.random() * life.spinnerOptions.length)];
      setSpinResult(pick);
      ticks++;
      if (ticks >= 16) {
        window.clearInterval(iv);
        setSpinning(false);
      }
    }, 75);
  };

  const handleAddSpinnerOption = () => {
    if (!spinNewOpt.trim()) return;
    onPlayClick();
    void bridge.updateLife({ spinnerOptions: [...life.spinnerOptions, spinNewOpt.trim()] });
    setSpinNewOpt('');
  };

  const handleAddTally = () => {
    if (!tallyNewName.trim()) return;
    onPlayClick();
    void bridge.updateLife({
      tallies: [...life.tallies, { id: crypto.randomUUID(), name: tallyNewName.trim(), count: 0 }],
    });
    setTallyNewName('');
  };

  const handleAddSmartHome = () => {
    if (!shName.trim() || !shUrl.trim()) return;
    onPlayClick();
    void bridge.updateLife({
      smartHome: [
        ...life.smartHome,
        {
          id: crypto.randomUUID(),
          name: shName.trim(),
          url: shUrl.trim(),
          method: shMethod,
          body: shMethod === 'POST' && shBody.trim() ? shBody.trim() : undefined,
        },
      ],
    });
    setShName('');
    setShUrl('');
    setShBody('');
  };

  return (
    <div className="subpanel-body">
      <div className="pill-subnav">
        <button type="button" className={`mini-btn ${funView === 'spin' ? 'accent' : ''}`} onClick={() => setFunView('spin')}>
          <Dices size={10} /> {t('Ăn gì & Hít thở & Đèn', 'Spinner & Breathe & Light')}
        </button>
        <button type="button" className={`mini-btn ${funView === 'tally' ? 'accent' : ''}`} onClick={() => setFunView('tally')}>
          <Plus size={10} /> {t('Máy đếm nhanh', 'Tally Counters')}
        </button>
        <button type="button" className={`mini-btn ${funView === 'photo' ? 'accent' : ''}`} onClick={() => setFunView('photo')}>
          <ImageIcon size={10} /> {t('Ảnh ghim', 'Pinned Photos')} ({life.pinnedPhotos.length})
        </button>
        <button type="button" className={`mini-btn ${funView === 'home' ? 'accent' : ''}`} onClick={() => setFunView('home')}>
          <Home size={10} /> {t('Nhà thông minh', 'Smart Home')}
        </button>
      </div>

      {funView === 'spin' && (
        <div className="dev-split-grid">
          <div className="dev-col">
            <div className="dev-col-title">{t('Vòng quay "Hôm nay ăn gì?"', 'Decision Spinner ("What to eat?")')}</div>
            <div className="spinner-banner">
              <strong>{spinResult || t('Bấm quay để chốt đơn!', 'Click Spin to decide!')}</strong>
            </div>
            <div className="input-inline-group">
              <button type="button" className="action-primary" onClick={handleSpin}>
                <Dices size={13} /> {spinning ? t('Đang quay...', 'Spinning...') : t('Quay ngay', 'Spin')}
              </button>
              <input
                value={spinNewOpt}
                spellCheck={false}
                onChange={(e) => setSpinNewOpt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddSpinnerOption();
                }}
                placeholder={t('Thêm món...', 'Add option...')}
                className="compact-input"
              />
              <button type="button" className="icon-chip accent-chip" title={t('Thêm lựa chọn', 'Add option')} onClick={handleAddSpinnerOption}>
                <Plus size={11} />
              </button>
            </div>
            <div className="note-checklist-strip">
              {life.spinnerOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="check-pill"
                  title={t('Nhấn để xóa món này', 'Click to remove')}
                  onClick={() =>
                    void bridge.updateLife({ spinnerOptions: life.spinnerOptions.filter((x) => x !== opt) })
                  }
                >
                  <span>{opt}</span>
                  <X size={9} />
                </button>
              ))}
            </div>
          </div>

          <div className="dev-col">
            <div className="dev-col-title">{t('Hít thở 60s & Đèn sáng mặt', '60s Breathing & Face Light')}</div>
            <button
              type="button"
              className={`action-primary ${breathingActive ? 'is-live' : ''}`}
              onClick={() => {
                onPlayClick();
                onStartBreathing();
              }}
            >
              <Wind size={14} />
              <span>{breathingActive ? t('Đang hít thở...', 'Breathing active...') : t('Hít thở xả căng thẳng 60s', 'Start 60s Breathing')}</span>
            </button>
            <div className="setting-card">
              <div className="setting-head-inline">
                <span className="setting-label">
                  <Sun size={11} /> {t('Đèn sáng mặt Softbox', 'Softbox Fill Light')}
                </span>
                <button
                  type="button"
                  className={`mini-btn ${softbox.active ? 'amber-on' : ''}`}
                  onClick={() => onSoftboxChange({ ...softbox, active: !softbox.active })}
                >
                  {softbox.active ? t('Đang BẬT', 'Light ON') : t('Bật đèn', 'Turn On')}
                </button>
              </div>
              <div className="segmented-row">
                {(['warm', 'neutral', 'cool'] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    className={`seg-btn ${softbox.tone === tone ? 'is-active' : ''}`}
                    onClick={() => onSoftboxChange({ ...softbox, tone })}
                  >
                    {getSoftboxToneLabel(tone, lang)}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={30}
                max={100}
                value={softbox.brightness}
                onChange={(e) => onSoftboxChange({ ...softbox, brightness: Number(e.target.value) })}
                className="volume-slider"
              />
            </div>
          </div>
        </div>
      )}

      {funView === 'tally' && (
        <div className="subpanel-body">
          <div className="input-inline-group">
            <input
              value={tallyNewName}
              spellCheck={false}
              onChange={(e) => setTallyNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddTally();
              }}
              placeholder={t('Tên bộ đếm (Đơn hàng, Hiệp tập, Ly nước...)', 'Counter name (Orders, Sets, Water...)')}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={handleAddTally}>
              <Plus size={11} /> {t('Thêm', 'Add')}
            </button>
          </div>
          <div className="world-grid">
            {life.tallies.map((item) => (
              <div key={item.id} className="metric-card">
                <div className="metric-head">
                  <span className="metric-label">{item.name}</span>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Xóa bộ đếm', 'Delete counter')}
                    onClick={() =>
                      void bridge.updateLife({ tallies: life.tallies.filter((x) => x.id !== item.id) })
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
                <div className="tally-row">
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Giảm 1', 'Decrease')}
                    onClick={() =>
                      void bridge.updateLife({
                        tallies: life.tallies.map((x) =>
                          x.id === item.id ? { ...x, count: Math.max(0, x.count - 1) } : x,
                        ),
                      })
                    }
                  >
                    <Minus size={11} />
                  </button>
                  <strong style={{ fontSize: 20 }}>{item.count}</strong>
                  <button
                    type="button"
                    className="icon-chip accent-chip"
                    title={t('Tăng 1', 'Increase')}
                    onClick={() =>
                      void bridge.updateLife({
                        tallies: life.tallies.map((x) => (x.id === item.id ? { ...x, count: x.count + 1 } : x)),
                      })
                    }
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Đặt về 0', 'Reset to 0')}
                    onClick={() =>
                      void bridge.updateLife({
                        tallies: life.tallies.map((x) => (x.id === item.id ? { ...x, count: 0 } : x)),
                      })
                    }
                  >
                    <RotateCcw size={10} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {funView === 'photo' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <span className="shelf-caption">
              {t(
                'Ghim ảnh thẻ xe, vé, lịch hoặc ảnh cá nhân để xem nhanh',
                'Pin parking passes, tickets, schedules, or quick reference images',
              )}
            </span>
            <button
              type="button"
              className="mini-btn accent"
              onClick={async () => {
                const picked = await bridge.pickLifePhoto();
                if (!picked) return;
                void bridge.updateLife({
                  pinnedPhotos: [
                    { id: crypto.randomUUID(), label: picked.label, dataUrl: picked.dataUrl },
                    ...life.pinnedPhotos,
                  ].slice(0, 8),
                });
              }}
            >
              <Plus size={11} /> {t('Ghim ảnh', 'Pin Photo')}
            </button>
          </div>
          {lightboxPhoto ? (
            <div className="photo-lightbox" onClick={() => setLightboxPhoto(null)}>
              <img src={lightboxPhoto} alt={t('Ảnh đã ghim', 'Pinned photo')} className="photo-lightbox-img" />
            </div>
          ) : life.pinnedPhotos.length === 0 ? (
            <div className="shelf-empty">
              <ImageIcon size={20} className="accent-theme" />
              <p>
                {t(
                  'Nhấn Ghim ảnh để lưu thẻ xe, vé xem phim hoặc mã QR hay dùng.',
                  'Click Pin Photo to store tickets, passes, or frequently scanned QR codes.',
                )}
              </p>
            </div>
          ) : (
            <div className="photo-grid">
              {life.pinnedPhotos.map((ph) => (
                <div key={ph.id} className="photo-thumb-card">
                  <img src={ph.dataUrl} alt={ph.label} className="photo-thumb" onClick={() => setLightboxPhoto(ph.dataUrl)} />
                  <button
                    type="button"
                    className="icon-chip photo-del"
                    title={t('Xóa ảnh', 'Delete photo')}
                    onClick={() =>
                      void bridge.updateLife({ pinnedPhotos: life.pinnedPhotos.filter((x) => x.id !== ph.id) })
                    }
                  >
                    <Trash2 size={9} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {funView === 'home' && (
        <div className="subpanel-body">
          <div className="input-inline-group">
            <select
              value={shMethod}
              onMouseDown={holdPopup}
              onFocus={holdPopup}
              onBlur={releasePopup}
              onChange={(e) => {
                releasePopup();
                setShMethod(e.target.value as 'POST' | 'GET');
              }}
              className="audio-out-select method-sel"
            >
              <option value="POST">POST</option>
              <option value="GET">GET</option>
            </select>
            <input
              value={shName}
              spellCheck={false}
              onChange={(e) => setShName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSmartHome();
              }}
              placeholder={t('Tên thiết bị (Đèn ngủ, Quạt...)', 'Device name (Desk Lamp, Fan...)')}
              className="compact-input"
            />
            <input
              value={shUrl}
              spellCheck={false}
              onChange={(e) => setShUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSmartHome();
              }}
              placeholder={t('Đường dẫn HTTP Webhook...', 'HTTP Webhook URL...')}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={handleAddSmartHome}>
              <Plus size={11} /> {t('Thêm', 'Add')}
            </button>
          </div>
          {shMethod === 'POST' && (
            <div className="input-inline-group">
              <input
                value={shBody}
                spellCheck={false}
                onChange={(e) => setShBody(e.target.value)}
                placeholder={t(
                  'Nội dung JSON tùy chọn (vd {"entity_id":"light.desk"})...',
                  'Optional JSON body (e.g. {"entity_id":"light.desk"})...',
                )}
                className="compact-input"
              />
            </div>
          )}
          <div className="shelf-list">
            {life.smartHome.map((tile) => (
              <div key={tile.id} className="dev-row">
                <Home size={12} className="accent-theme" />
                <div className="dev-info">
                  <span className="shelf-name">
                    {tile.name} ({tile.method})
                  </span>
                  <span className="shelf-size">{tile.url}</span>
                </div>
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={() => {
                    onPlayClick();
                    void bridge.triggerSmartHome(tile);
                  }}
                >
                  {t('Kích hoạt', 'Trigger')}
                </button>
                <button
                  type="button"
                  className="icon-chip"
                  title={t('Xóa thiết bị', 'Delete device')}
                  onClick={() =>
                    void bridge.updateLife({ smartHome: life.smartHome.filter((x) => x.id !== tile.id) })
                  }
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
