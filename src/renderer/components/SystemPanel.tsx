import {
  ArrowDown,
  ArrowUp,
  Bluetooth,
  Camera,
  CloudRain,
  Coffee,
  Cpu,
  HardDrive,
  Lock,
  Mic,
  MicOff,
  Moon,
  Pipette,
  ScanText,
  Sun,
} from 'lucide-react';
import type { IslandBridgeApi } from '../../preload';
import type { BluetoothDeviceInfo, SystemTelemetry, WeatherInfo } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatRate, formatUptime } from '../utils/formatters';
import { TelemetrySparkline } from './TelemetrySparkline';

interface SystemPanelProps {
  bridge: IslandBridgeApi;
  telemetry: SystemTelemetry | null;
  cpuHistory: number[];
  ramHistory: number[];
  accentPalette: { primary: string; fillTop: string };
  weather: WeatherInfo | null;
  bluetooth: BluetoothDeviceInfo[];
  zenActive: boolean;
  caffeineActive: boolean;
  pickedColor: string | null;
  onToggleZen: () => void;
  onPickColor: () => void;
  onCollapse: () => void;
  onPlayClick: () => void;
}

export function SystemPanel({
  bridge,
  telemetry,
  cpuHistory,
  ramHistory,
  accentPalette,
  weather,
  bluetooth,
  zenActive,
  caffeineActive,
  pickedColor,
  onToggleZen,
  onPickColor,
  onCollapse,
  onPlayClick,
}: SystemPanelProps) {
  const { lang, t } = useI18n();

  return (
    <section className="system-panel">
      <div className="spark-grid">
        <div className="metric-card">
          <div className="metric-head">
            <span className="metric-label">
              <Cpu size={13} className="accent-theme" /> CPU
            </span>
            <strong className="metric-value">{telemetry?.cpuPercent ?? 0}%</strong>
          </div>
          <TelemetrySparkline
            values={cpuHistory}
            stroke={accentPalette.primary}
            fillTop={accentPalette.fillTop}
            width={290}
            height={44}
          />
        </div>

        <div className="metric-card">
          <div className="metric-head">
            <span className="metric-label">
              <HardDrive size={13} className="accent-violet" /> RAM
            </span>
            <strong className="metric-value">
              {telemetry ? `${telemetry.memoryUsedGb}/${telemetry.memoryTotalGb} GB` : '--'}
            </strong>
          </div>
          <TelemetrySparkline
            values={ramHistory}
            stroke="#a78bfa"
            fillTop="rgba(167, 139, 250, 0.30)"
            width={290}
            height={44}
          />
        </div>
      </div>

      <div className="telemetry-pills-row">
        <div className="stat-chip">
          <ArrowDown size={11} className="accent-theme" />
          <span>{formatRate(telemetry?.netRxBytesPerSec ?? 0)}</span>
          <ArrowUp size={11} className="accent-violet" />
          <span>{formatRate(telemetry?.netTxBytesPerSec ?? 0)}</span>
        </div>

        {weather && (
          <div className="stat-chip">
            {weather.rainAlert ? (
              <CloudRain size={11} className="accent-theme" />
            ) : (
              <Sun size={11} className="accent-amber" />
            )}
            <span>
              {weather.city} {weather.tempC}°C ({weather.condition})
            </span>
          </div>
        )}

        <div className="stat-chip">
          <Bluetooth size={11} className="accent-theme" />
          <span>
            {bluetooth.length > 0
              ? `${bluetooth[0].name}${bluetooth[0].batteryPercent !== null ? ` ${bluetooth[0].batteryPercent}%` : ''}`
              : `${t('Hoạt động', 'Uptime')} ${formatUptime(telemetry?.uptimeSeconds ?? 0, lang)}`}
          </span>
        </div>
      </div>

      <div className="core-strip">
        <span className="core-strip-label">{t('Nhân CPU', 'CPU Cores')}</span>
        <div className="core-bars">
          {(telemetry?.coreLoads ?? []).slice(0, 16).map((load, i) => (
            <div key={i} className="core-bar-track" title={`${t('Nhân', 'Core')} ${i}: ${load}%`}>
              <div className="core-bar-fill" style={{ height: `${Math.max(8, load)}%` }} />
            </div>
          ))}
        </div>
      </div>

      <div className="quick-actions-bar">
        <button
          type="button"
          className={`mini-btn ${zenActive ? 'accent' : ''}`}
          title={t(
            'Giữ sáng + Không làm phiền + Tiếng mưa êm (không bật Tập trung)',
            'Keep awake + DND + Soft rain (does not start Focus Timer)',
          )}
          onClick={onToggleZen}
        >
          <Moon size={11} /> {zenActive ? t('Zen BẬT', 'Zen ON') : 'Zen'}
        </button>
        <button
          type="button"
          className={`mini-btn ${caffeineActive ? 'amber-on' : ''}`}
          title={t('Ngăn màn hình tự động tắt', 'Prevent display sleep')}
          onClick={() => {
            onPlayClick();
            void bridge.toggleCaffeine();
          }}
        >
          <Coffee size={11} /> {caffeineActive ? t('Đang giữ sáng', 'Awake ON') : t('Giữ sáng', 'Caffeine')}
        </button>
        <button
          type="button"
          className={`mini-btn ${telemetry?.micMuted ? 'danger' : ''}`}
          title={t('Bật / Tắt Micro toàn hệ thống', 'Toggle system microphone mute')}
          onClick={() => {
            onPlayClick();
            void bridge.toggleMicMute();
          }}
        >
          {telemetry?.micMuted ? <MicOff size={11} /> : <Mic size={11} />}
          {telemetry?.micMuted ? t('Mic tắt', 'Muted') : 'Mic'}
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('Chụp ảnh vùng màn hình', 'Capture screenshot region')}
          onClick={() => {
            onPlayClick();
            onCollapse();
            window.setTimeout(() => void bridge.runQuickAction('screenshot'), 180);
          }}
        >
          <Camera size={11} /> {t('Chụp ảnh', 'Snip')}
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('Hút mã màu #HEX từ màn hình', 'Pick #HEX color from screen')}
          onClick={onPickColor}
        >
          <Pipette size={11} />
          {pickedColor ? (
            <span className="picked-inline">
              <i className="picked-dot" style={{ background: pickedColor }} />
              {pickedColor}
            </span>
          ) : (
            t('Hút màu', 'Color')
          )}
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('Quét văn bản từ ảnh trong bộ nhớ tạm', 'Extract text from clipboard image')}
          onClick={() => {
            onPlayClick();
            void bridge.runOcrClipboard();
          }}
        >
          <ScanText size={11} /> {t('Quét chữ', 'OCR')}
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('Khóa màn hình ngay', 'Lock screen now')}
          onClick={() => {
            onPlayClick();
            onCollapse();
            void bridge.runQuickAction('lock');
          }}
        >
          <Lock size={11} /> {t('Khóa', 'Lock')}
        </button>
      </div>

      {telemetry?.brightnessPercent !== null && telemetry?.brightnessPercent !== undefined && (
        <div className="brightness-box full-row">
          <Sun size={13} className="accent-amber" />
          <span className="core-strip-label">{t('Độ sáng', 'Brightness')}</span>
          <input
            type="range"
            min={5}
            max={100}
            value={telemetry.brightnessPercent}
            onChange={(e) => void bridge.setBrightness(Number(e.target.value))}
            className="volume-slider"
          />
          <span className="brightness-pct">{telemetry.brightnessPercent}%</span>
        </div>
      )}
    </section>
  );
}
