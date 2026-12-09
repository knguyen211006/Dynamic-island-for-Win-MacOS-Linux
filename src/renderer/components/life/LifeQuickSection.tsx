import { AlarmClock, Link2, Pause, Play, Plus, Timer, Type, Wifi, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IslandBridgeApi } from '../../../preload';
import {
  analyzeText,
  buildWifiQrPayload,
  cleanTrackingUrl,
  parseNaturalAlarm,
  transformText,
} from '../../../shared/lifeUtils';
import type { LifeDataState } from '../../../shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatTimer } from '../../utils/formatters';
import type { MultiTimerItem } from '../LifePanel';

interface LifeQuickSectionProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  multiTimers: MultiTimerItem[];
  onAddMultiTimer: (label: string, mins: number) => void;
  onToggleMultiTimer: (id: string) => void;
  onDeleteMultiTimer: (id: string) => void;
  holdPopup: () => void;
  releasePopup: () => void;
  onPlayClick: () => void;
}

export function LifeQuickSection({
  bridge,
  life,
  multiTimers,
  onAddMultiTimer,
  onToggleMultiTimer,
  onDeleteMultiTimer,
  holdPopup,
  releasePopup,
  onPlayClick,
}: LifeQuickSectionProps) {
  const { locale, t } = useI18n();
  const [quickView, setQuickView] = useState<'alarm' | 'qr' | 'url' | 'text'>('alarm');
  const [alarmInput, setAlarmInput] = useState('');
  const [mtLabel, setMtLabel] = useState('');
  const [mtMins, setMtMins] = useState('6');
  const [wifiSsid, setWifiSsid] = useState(life.wifiProfile.ssid);
  const [wifiPassword, setWifiPassword] = useState(life.wifiProfile.password);
  const [wifiQrImg, setWifiQrImg] = useState('');
  const [customQrText, setCustomQrText] = useState('');
  const [customQrImg, setCustomQrImg] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlCleaned, setUrlCleaned] = useState('');
  const [textDraft, setTextDraft] = useState('');
  const [textCopied, setTextCopied] = useState(false);

  const focusedFieldRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestWifiRef = useRef({
    ssid: wifiSsid,
    password: wifiPassword,
    security: life.wifiProfile.security,
  });
  latestWifiRef.current = {
    ssid: wifiSsid,
    password: wifiPassword,
    security: life.wifiProfile.security,
  };

  useEffect(() => {
    if (focusedFieldRef.current !== 'wifiSsid') setWifiSsid(life.wifiProfile.ssid);
  }, [life.wifiProfile.ssid]);

  useEffect(() => {
    if (focusedFieldRef.current !== 'wifiPassword') setWifiPassword(life.wifiProfile.password);
  }, [life.wifiProfile.password]);

  const flushWifiSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      void bridge.updateLife({ wifiProfile: { ...latestWifiRef.current } });
    }
  }, [bridge]);

  const scheduleWifiSave = useCallback(
    (nextSsid: string, nextPass: string) => {
      latestWifiRef.current = { ...latestWifiRef.current, ssid: nextSsid, password: nextPass };
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void bridge.updateLife({ wifiProfile: { ...latestWifiRef.current } });
      }, 360);
    },
    [bridge],
  );

  useEffect(() => () => flushWifiSave(), [flushWifiSave]);

  useEffect(() => {
    if (quickView !== 'qr') return;
    if (!wifiSsid.trim()) {
      setWifiQrImg('');
      return;
    }
    let cancelled = false;
    const payload = buildWifiQrPayload(wifiSsid, wifiPassword, life.wifiProfile.security);
    void bridge.generateQr(payload).then((img) => {
      if (!cancelled) setWifiQrImg(img);
    });
    return () => {
      cancelled = true;
    };
  }, [quickView, wifiSsid, wifiPassword, life.wifiProfile.security, bridge]);

  const textStats = useMemo(() => analyzeText(textDraft), [textDraft]);

  const handleAddAlarm = () => {
    const parsed = parseNaturalAlarm(alarmInput);
    if (!parsed) return;
    onPlayClick();
    void bridge.updateLife({
      alarms: [
        ...life.alarms,
        { id: crypto.randomUUID(), label: parsed.label, triggerAt: parsed.triggerAt, fired: false },
      ],
    });
    setAlarmInput('');
  };

  const handleAddMultiTimerSubmit = () => {
    onPlayClick();
    onAddMultiTimer(mtLabel.trim() || t(`Hẹn giờ ${mtMins}p`, `Timer ${mtMins}m`), Number(mtMins) || 5);
    setMtLabel('');
  };

  const handleGenerateCustomQr = async () => {
    if (!customQrText.trim()) return;
    onPlayClick();
    setCustomQrImg(await bridge.generateQr(customQrText));
  };

  const handleCleanUrl = async () => {
    onPlayClick();
    const src = urlInput.trim() || (await bridge.readClipboardText());
    const cleaned = cleanTrackingUrl(src);
    setUrlInput(src);
    setUrlCleaned(cleaned);
    if (cleaned) await bridge.copyToClipboard(cleaned);
  };

  return (
    <div className="subpanel-body">
      <div className="pill-subnav">
        <button type="button" className={`mini-btn ${quickView === 'alarm' ? 'accent' : ''}`} onClick={() => setQuickView('alarm')}>
          <AlarmClock size={10} /> {t('Báo thức & Nhiều hẹn giờ', 'Alarms & Multi-Timers')}
        </button>
        <button type="button" className={`mini-btn ${quickView === 'qr' ? 'accent' : ''}`} onClick={() => setQuickView('qr')}>
          <Wifi size={10} /> {t('QR Wi-Fi & QR Link', 'Wi-Fi & Link QR')}
        </button>
        <button type="button" className={`mini-btn ${quickView === 'url' ? 'accent' : ''}`} onClick={() => setQuickView('url')}>
          <Link2 size={10} /> {t('Dọn link rác', 'Clean URL')}
        </button>
        <button type="button" className={`mini-btn ${quickView === 'text' ? 'accent' : ''}`} onClick={() => setQuickView('text')}>
          <Type size={10} /> {t('Chuẩn hóa chữ', 'Text Tools')}
        </button>
      </div>

      {quickView === 'alarm' && (
        <div className="dev-split-grid">
          <div className="dev-col">
            <div className="dev-col-title">
              <AlarmClock size={11} /> {t('Báo thức tự nhiên', 'Natural Alarms')}
            </div>
            <div className="input-inline-group">
              <input
                value={alarmInput}
                spellCheck={false}
                onChange={(e) => setAlarmInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddAlarm();
                }}
                placeholder={t('15p tắt bếp • 30s thử • 21:30 gọi mẹ...', '15m stove • 30s test • 21:30 call mom...')}
                className="compact-input"
              />
              <button type="button" className="icon-chip accent-chip" title={t('Đặt báo thức', 'Set alarm')} onClick={handleAddAlarm}>
                <Plus size={11} />
              </button>
            </div>
            <div className="shelf-list">
              {life.alarms.length === 0 ? (
                <div className="dev-empty">{t('Chưa đặt báo thức nào', 'No alarms set')}</div>
              ) : (
                life.alarms.map((a) => (
                  <div key={a.id} className="dev-row">
                    <span className="meet-badge">
                      {new Date(a.triggerAt).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </span>
                    <span className="shelf-name" style={{ flex: 1 }}>
                      {a.label}
                    </span>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa báo thức', 'Delete alarm')}
                      onClick={() =>
                        void bridge.updateLife({ alarms: life.alarms.filter((x) => x.id !== a.id) })
                      }
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="dev-col">
            <div className="dev-col-title">
              <Timer size={11} /> {t('Nhiều bộ hẹn giờ (Nấu ăn / Giặt đồ)', 'Multi-Timers (Cooking / Laundry)')}
            </div>
            <div className="input-inline-group">
              <input
                value={mtLabel}
                spellCheck={false}
                onChange={(e) => setMtLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddMultiTimerSubmit();
                }}
                placeholder={t('Luộc trứng, Nồi cơm...', 'Boil eggs, Pasta...')}
                className="compact-input"
              />
              <input
                type="number"
                min={1}
                value={mtMins}
                onChange={(e) => setMtMins(e.target.value)}
                className="compact-input mins-in"
                title={t('Số phút', 'Minutes')}
              />
              <button
                type="button"
                className="icon-chip accent-chip"
                title={t('Bắt đầu đếm ngược', 'Start countdown')}
                onClick={handleAddMultiTimerSubmit}
              >
                <Plus size={11} />
              </button>
            </div>
            <div className="shelf-list">
              {multiTimers.length === 0 ? (
                <div className="dev-empty">{t('Chưa có hẹn giờ nào đang chạy', 'No active timers')}</div>
              ) : (
                multiTimers.map((mt) => (
                  <div key={mt.id} className="dev-row">
                    <span className="port-badge">{formatTimer(mt.remainingSec)}</span>
                    <span className="shelf-name" style={{ flex: 1 }}>
                      {mt.label}
                    </span>
                    <button
                      type="button"
                      className="icon-chip"
                      title={mt.running ? t('Tạm dừng', 'Pause') : t('Tiếp tục', 'Resume')}
                      onClick={() => onToggleMultiTimer(mt.id)}
                    >
                      {mt.running ? <Pause size={10} /> : <Play size={10} />}
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa hẹn giờ', 'Delete timer')}
                      onClick={() => onDeleteMultiTimer(mt.id)}
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {quickView === 'qr' && (
        <div className="dev-split-grid">
          <div className="dev-col">
            <div className="dev-col-title">{t('QR Wi-Fi cho khách', 'Guest Wi-Fi QR')}</div>
            <div className="input-inline-group">
              <input
                value={wifiSsid}
                spellCheck={false}
                autoComplete="off"
                onFocus={() => {
                  focusedFieldRef.current = 'wifiSsid';
                }}
                onBlur={() => {
                  focusedFieldRef.current = null;
                  flushWifiSave();
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  setWifiSsid(next);
                  scheduleWifiSave(next, wifiPassword);
                }}
                placeholder={t('Tên Wi-Fi (SSID)...', 'Wi-Fi Name (SSID)...')}
                className="compact-input"
              />
              <select
                value={life.wifiProfile.security}
                onMouseDown={holdPopup}
                onFocus={holdPopup}
                onBlur={releasePopup}
                onChange={(e) => {
                  releasePopup();
                  const sec = e.target.value as 'WPA' | 'WEP' | 'nopass';
                  void bridge.updateLife({ wifiProfile: { ...latestWifiRef.current, security: sec } });
                }}
                className="audio-out-select method-sel"
              >
                <option value="WPA">WPA</option>
                <option value="WEP">WEP</option>
                <option value="nopass">{t('Mở', 'Open')}</option>
              </select>
            </div>
            {life.wifiProfile.security !== 'nopass' && (
              <input
                value={wifiPassword}
                spellCheck={false}
                autoComplete="off"
                onFocus={() => {
                  focusedFieldRef.current = 'wifiPassword';
                }}
                onBlur={() => {
                  focusedFieldRef.current = null;
                  flushWifiSave();
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  setWifiPassword(next);
                  scheduleWifiSave(wifiSsid, next);
                }}
                placeholder={t('Mật khẩu Wi-Fi...', 'Wi-Fi Password...')}
                className="compact-input"
              />
            )}
            {wifiQrImg ? (
              <img src={wifiQrImg} alt="WiFi QR" className="mini-qr-img" />
            ) : (
              <span className="dev-empty">
                {t('Nhập tên Wi-Fi để hiện mã QR kết nối nhanh', 'Enter Wi-Fi SSID to generate instant join QR')}
              </span>
            )}
          </div>
          <div className="dev-col">
            <div className="dev-col-title">{t('Tạo mã QR Link / SĐT nhanh', 'Quick Link / Phone QR')}</div>
            <div className="input-inline-group">
              <input
                value={customQrText}
                spellCheck={false}
                onChange={(e) => setCustomQrText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleGenerateCustomQr();
                }}
                placeholder={t('Dán đường dẫn hoặc SĐT rồi Enter...', 'Paste URL or phone and press Enter...')}
                className="compact-input"
              />
              <button type="button" className="mini-btn accent" onClick={() => void handleGenerateCustomQr()}>
                {t('Tạo', 'Make')}
              </button>
            </div>
            {customQrImg ? (
              <img src={customQrImg} alt="QR" className="mini-qr-img" />
            ) : (
              <span className="dev-empty">{t('Quét ngay bằng camera điện thoại', 'Scan instantly with your phone camera')}</span>
            )}
          </div>
        </div>
      )}

      {quickView === 'url' && (
        <div className="subpanel-body">
          <div className="input-inline-group">
            <input
              value={urlInput}
              spellCheck={false}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCleanUrl();
              }}
              placeholder={t(
                'Dán link Shopee / TikTok / Facebook có ?utm_...&fbclid=... (để trống = lấy từ bộ nhớ tạm)',
                'Paste URL with ?utm_...&fbclid=... (leave empty to clean clipboard URL)',
              )}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={() => void handleCleanUrl()}>
              {t('Dọn & Chép', 'Clean & Copy')}
            </button>
          </div>
          {urlCleaned && (
            <div className="webhook-bar">
              <code style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{urlCleaned}</code>
              <span className="status-flash">{t('Đã chép!', 'Copied!')}</span>
            </div>
          )}
        </div>
      )}

      {quickView === 'text' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <span className="shelf-caption">
              {textStats.words} {t('từ', 'words')} • {textStats.chars} {t('ký tự', 'chars')} • {t('Đọc', 'Read')} ~
              {textStats.readSeconds}s • {t('Nói', 'Speak')} ~{textStats.speakSeconds}s
            </span>
            <div className="shelf-toolbar-actions">
              {(
                [
                  ['upper', t('IN HOA', 'UPPER')],
                  ['lower', t('chữ thường', 'lower')],
                  ['title', t('Tiêu Đề', 'Title')],
                  ['clean', t('Dọn khoảng trắng', 'Trim')],
                ] as const
              ).map(([mode, lbl]) => (
                <button key={mode} type="button" className="mini-btn" onClick={() => setTextDraft(transformText(textDraft, mode))}>
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                className="mini-btn accent"
                onClick={async () => {
                  await bridge.copyToClipboard(textDraft);
                  setTextCopied(true);
                  window.setTimeout(() => setTextCopied(false), 1400);
                }}
              >
                {textCopied ? t('Đã chép!', 'Copied!') : t('Sao chép', 'Copy')}
              </button>
            </div>
          </div>
          <textarea
            value={textDraft}
            spellCheck={false}
            onChange={(e) => setTextDraft(e.target.value)}
            placeholder={t(
              'Dán đoạn văn để đếm từ, ước tính thời gian thuyết trình và chuẩn hóa định dạng...',
              'Paste text to count words, estimate speaking time, and normalize casing...',
            )}
            className="note-textarea"
          />
        </div>
      )}
    </div>
  );
}
