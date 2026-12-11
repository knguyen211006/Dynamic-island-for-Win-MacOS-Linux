import {
  AlarmClock,
  ArrowDown,
  Battery,
  BatteryCharging,
  Bell,
  BellOff,
  BellRing,
  Bluetooth,
  Bot,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  CloudRain,
  Coffee,
  Droplets,
  ExternalLink,
  MicOff,
  Square,
  Sun,
  Video,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type {
  AiAgentSession,
  AiMonitorSnapshot,
  BluetoothDeviceInfo,
  IslandMode,
  IslandSettings,
  LiveActivity,
  MediaTrackInfo,
  SmartAlarmEntry,
  SystemTelemetry,
  WeatherInfo,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatRate, formatTimer, getSoftboxToneLabel } from '../utils/formatters';
import { AudioSpectrumCanvas } from './AudioSpectrumCanvas';
import { IslandPet, type PetMood } from './IslandPet';
import type { MultiTimerItem, SoftboxState } from './LifePanel';

interface IslandPillViewProps {
  mode: IslandMode;
  clockText: string;
  nowMs: number;
  lunarTooltip: string;
  settings: IslandSettings;
  weather: WeatherInfo | null;
  telemetry: SystemTelemetry | null;
  media: MediaTrackInfo;
  mediaActive: boolean;
  activeLyricText: string;
  realFft: boolean;
  accentPrimary: string;
  zenActive: boolean;
  caffeineActive: boolean;
  ringingAlarm: SmartAlarmEntry | null;
  onSnoozeAlarm: (alarm: SmartAlarmEntry) => void;
  onDismissAlarm: (alarm: SmartAlarmEntry) => void;
  breathingPhase: { label: string; expanded: boolean } | null;
  breathingSecs: number;
  onStopBreathing: () => void;
  softbox: SoftboxState;
  isSoftboxPill: boolean;
  onSoftboxChange: (next: SoftboxState) => void;
  volumeHud: { percent: number; muted: boolean } | null;
  nearestMultiTimer: MultiTimerItem | null;
  upcomingMeeting: { title: string; startAt: number } | null;
  topActivity: LiveActivity | null;
  heavyNetwork: boolean;
  timerRunning: boolean;
  timerRemaining: number;
  aiMonitor: AiMonitorSnapshot;
  busyAiAgent: AiAgentSession | null;
  bluetooth: BluetoothDeviceInfo[];
  petMood: PetMood;
  waterPercent: number;
  screenRecordingSecs: number;
  onStopScreenRecording: () => void;
  onToggleAiBell: () => void;
  onDismissAiAlert: () => void;
  onNextAiAlert: () => void;
  onFocusAiAgent: (payload: { appTarget?: string; tabUrl?: string; pid?: number }) => void;
  onRespondAiAlert: (alertId: string, decision: 'approved' | 'denied') => void;
  onOpenAiMonitor: () => void;
}

export function IslandPillView({
  mode,
  clockText,
  nowMs,
  lunarTooltip,
  settings,
  weather,
  telemetry,
  media,
  mediaActive,
  activeLyricText,
  realFft,
  accentPrimary,
  zenActive,
  caffeineActive,
  ringingAlarm,
  onSnoozeAlarm,
  onDismissAlarm,
  breathingPhase,
  breathingSecs,
  onStopBreathing,
  softbox,
  isSoftboxPill,
  onSoftboxChange,
  volumeHud,
  nearestMultiTimer,
  upcomingMeeting,
  topActivity,
  heavyNetwork,
  timerRunning,
  timerRemaining,
  aiMonitor,
  busyAiAgent,
  bluetooth,
  petMood,
  waterPercent,
  screenRecordingSecs,
  onStopScreenRecording,
  onToggleAiBell,
  onDismissAiAlert,
  onNextAiAlert,
  onFocusAiAgent,
  onRespondAiAlert,
  onOpenAiMonitor,
}: IslandPillViewProps) {
  const { lang, t } = useI18n();
  const runningAiCount = aiMonitor.agents.filter(
    (a) => a.status === 'running' || a.status === 'thinking' || a.status === 'waiting',
  ).length;
  const activeAiAlert = aiMonitor.activeAlert;
  const aiBellEnabled = settings.aiBellEnabled;
  const firstBtWithBat = bluetooth.find((b) => b.batteryPercent !== null);
  const isNotch = settings.displayStyle === 'notch';

  if (mode === 'idle') {
    return (
      <div className={`pill-row idle-row ${isNotch ? 'is-notch-bar' : ''}`} title={lunarTooltip}>
        <div className="pill-cluster">
          {settings.petType !== 'none' ? (
            <IslandPet
              type={settings.petType}
              mood={petMood}
              size={22}
              title={t('Thú ảo Axiom — nhấn để cưng nựng!', 'Axiom Pet — click to pet!')}
            />
          ) : (
            <span className="live-dot pulse-accent" />
          )}
          <span className="pill-clock">{clockText}</span>
          {settings.showWeatherInIdle && weather && (
            <span className="pill-weather" title={`${weather.city}: ${weather.condition}`}>
              {weather.rainAlert ? (
                <CloudRain size={11} className="accent-theme" />
              ) : (
                <Sun size={11} className="accent-amber" />
              )}
              {weather.tempC}°
            </span>
          )}
          {zenActive && <span className="zen-micro-badge">ZEN</span>}
          {!zenActive && caffeineActive && <Coffee size={11} className="accent-amber" />}
          {settings.aiMonitorEnabled && runningAiCount > 0 && (
            <span
              className="ai-micro-badge"
              title={t(`${runningAiCount} AI đang chạy`, `${runningAiCount} AI running`)}
            >
              <Bot size={10} />
              {runningAiCount}
            </span>
          )}
          {!aiBellEnabled && (
            <span title={t('Chuông thông báo AI đang tắt', 'AI bell muted')}>
              <BellOff size={10} className="accent-rose" />
            </span>
          )}
          {telemetry?.micMuted === true && <MicOff size={11} className="accent-rose" />}
        </div>
        {isNotch && (
          <div className="pill-cluster notch-mid-strip">
            {firstBtWithBat && (
              <span className="notch-chip" title={firstBtWithBat.name}>
                <Bluetooth size={10} className="accent-theme" />
                {firstBtWithBat.name.slice(0, 10)} {firstBtWithBat.batteryPercent}%
              </span>
            )}
            <span className="notch-chip" title={t('Tiến độ uống nước hôm nay', 'Daily hydration')}>
              <Droplets size={10} className="accent-theme" /> {waterPercent}%
            </span>
          </div>
        )}
        <div className="pill-cluster muted-cluster">
          <span className="pill-metric">CPU {telemetry?.cpuPercent ?? 0}%</span>
          {telemetry?.battery.hasBattery && (
            <span className="pill-battery">
              {telemetry.battery.charging ? (
                <BatteryCharging size={12} className="accent-green" />
              ) : (
                <Battery size={12} />
              )}
              {telemetry.battery.percent}%
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="pill-row compact-row">
      {ringingAlarm ? (
        <div className="alarm-ring-row" onClick={(e) => e.stopPropagation()}>
          <AlarmClock size={15} className="accent-amber" />
          <strong className="compact-title">{ringingAlarm.label}</strong>
          <button type="button" className="mini-btn amber-on" onClick={() => onSnoozeAlarm(ringingAlarm)}>
            {t('Nhắc lại 5p', 'Snooze 5m')}
          </button>
          <button type="button" className="mini-btn danger" onClick={() => onDismissAlarm(ringingAlarm)}>
            {t('Tắt', 'Dismiss')}
          </button>
        </div>
      ) : screenRecordingSecs > 0 ? (
        <div className="alarm-ring-row" onClick={(e) => e.stopPropagation()}>
          <span className="rec-live-dot" />
          <Video size={14} className="accent-rose" />
          <strong className="compact-title">
            {t('Đang quay màn hình', 'Recording Screen')} • {formatTimer(screenRecordingSecs)}
          </strong>
          <button type="button" className="mini-btn danger" onClick={onStopScreenRecording}>
            <Square size={10} /> {t('Dừng & Lưu', 'Stop & Save')}
          </button>
        </div>
      ) : activeAiAlert ? (
        <div
          className="ai-alert-pill-row"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAiMonitor();
          }}
        >
          {settings.petType !== 'none' && activeAiAlert.status === 'done' ? (
            <IslandPet type={settings.petType} mood="celebrate" size={26} interactive={false} />
          ) : (
            <span
              className={`ai-bell-orb tone-${activeAiAlert.status}`}
              title={
                aiBellEnabled
                  ? t('Chuông thông báo đang reo', 'Notification bell active')
                  : t('Chuông thông báo đang tắt', 'Notification bell muted')
              }
            >
              {aiBellEnabled ? (
                <BellRing size={14} className="bell-ring-shake" />
              ) : (
                <BellOff size={13} className="accent-rose" />
              )}
            </span>
          )}
          <div className="ai-alert-pill-text">
            <div className="ai-alert-pill-top">
              <span className="ai-pill-agent-tag">{activeAiAlert.agentName}</span>
              {aiMonitor.queuedAlertCount > 0 && (
                <span
                  className="ai-queue-pill-badge"
                  title={t(
                    `Còn ${aiMonitor.queuedAlertCount} thông báo AI đang chờ trong hàng đợi`,
                    `${aiMonitor.queuedAlertCount} more AI alerts queued`,
                  )}
                >
                  +{aiMonitor.queuedAlertCount}
                </span>
              )}
              <strong className="compact-title">{activeAiAlert.title}</strong>
            </div>
            <span className="ai-alert-pill-sub" title={activeAiAlert.command || activeAiAlert.message}>
              {activeAiAlert.command ? `$ ${activeAiAlert.command}` : activeAiAlert.message}
            </span>
          </div>
          <div className="ai-alert-pill-actions" onClick={(e) => e.stopPropagation()}>
            {(activeAiAlert.appTarget || activeAiAlert.tabUrl) && (
              <button
                type="button"
                className="icon-chip accent-chip"
                title={t(
                  `Mở ${activeAiAlert.appTarget || 'cửa sổ AI'}`,
                  `Jump to ${activeAiAlert.appTarget || 'AI window'}`,
                )}
                onClick={() =>
                  onFocusAiAgent({
                    appTarget: activeAiAlert.appTarget,
                    tabUrl: activeAiAlert.tabUrl,
                    pid: activeAiAlert.pid,
                  })
                }
              >
                <ExternalLink size={11} />
              </button>
            )}
            {aiMonitor.queuedAlertCount > 0 && (
              <button
                type="button"
                className="mini-btn amber-on"
                title={t('Xem thông báo AI tiếp theo trong hàng đợi', 'Show next queued AI alert')}
                onClick={onNextAiAlert}
              >
                <ChevronRight size={11} />
              </button>
            )}
            {activeAiAlert.actionable && !activeAiAlert.decision && (
              <>
                <button
                  type="button"
                  className="ai-action-approve-btn"
                  title={t('Cho phép chạy lệnh này', 'Approve')}
                  onClick={() => onRespondAiAlert(activeAiAlert.id, 'approved')}
                >
                  <Check size={11} /> {t('Duyệt', 'Approve')}
                </button>
                <button
                  type="button"
                  className="ai-action-deny-btn"
                  title={t('Từ chối', 'Deny')}
                  onClick={() => onRespondAiAlert(activeAiAlert.id, 'denied')}
                >
                  <X size={11} />
                </button>
              </>
            )}
            <button
              type="button"
              data-pill-bell-btn="1"
              className={`ai-bell-pill-btn ${aiBellEnabled ? 'is-bell-on' : 'is-bell-muted'}`}
              title={
                aiBellEnabled
                  ? t('Tắt chuông thông báo AI', 'Mute AI notification bell')
                  : t('Bật lại chuông thông báo AI', 'Unmute AI notification bell')
              }
              onClick={onToggleAiBell}
            >
              {aiBellEnabled ? <BellOff size={11} /> : <Bell size={11} />}
              {!activeAiAlert.actionable && (
                <span>{aiBellEnabled ? t('Tắt chuông', 'Mute') : t('Bật chuông', 'Unmute')}</span>
              )}
            </button>
            <button
              type="button"
              className="icon-chip"
              title={t('Đóng thông báo', 'Dismiss')}
              onClick={onDismissAiAlert}
            >
              <X size={11} />
            </button>
          </div>
        </div>
      ) : breathingPhase ? (
        <div className="alarm-ring-row" onClick={(e) => e.stopPropagation()}>
          <Wind size={15} className="accent-theme" />
          <strong className="compact-title">{breathingPhase.label}</strong>
          <span className="compact-badge theme-badge">{breathingSecs}s</span>
          <button type="button" className="icon-chip" title={t('Dừng bài tập thở', 'Stop breathing')} onClick={onStopBreathing}>
            <X size={11} />
          </button>
        </div>
      ) : isSoftboxPill ? (
        <div className="softbox-pill-row" onClick={(e) => e.stopPropagation()}>
          <Sun size={15} />
          <strong>
            {t('Đèn Softbox', 'Softbox Light')} • {getSoftboxToneLabel(softbox.tone, lang)} ({softbox.brightness}%)
          </strong>
          <button
            type="button"
            className="softbox-btn"
            onClick={() => {
              const order: Array<SoftboxState['tone']> = ['warm', 'neutral', 'cool'];
              const next = order[(order.indexOf(softbox.tone) + 1) % order.length];
              onSoftboxChange({ ...softbox, tone: next });
            }}
          >
            {t('Đổi màu', 'Tone')}
          </button>
          <button
            type="button"
            className="softbox-btn"
            onClick={() => onSoftboxChange({ ...softbox, active: false })}
          >
            {t('Tắt đèn', 'Off')}
          </button>
        </div>
      ) : volumeHud !== null ? (
        <div className="volume-hud-inline">
          {volumeHud.muted || volumeHud.percent === 0 ? (
            <VolumeX size={14} className="accent-rose" />
          ) : (
            <Volume2 size={14} className="accent-theme" />
          )}
          <div className="volume-hud-track">
            <div className="volume-hud-fill" style={{ width: `${volumeHud.percent}%` }} />
          </div>
          <span className="compact-badge theme-badge">{volumeHud.percent}%</span>
        </div>
      ) : (
        <>
          <div className="pill-cluster compact-left">
            {mediaActive ? (
              <>
                {media.artworkUrl ? (
                  <img src={media.artworkUrl} alt="" className="compact-art-thumb" />
                ) : (
                  <AudioSpectrumCanvas
                    active={true}
                    realFft={realFft}
                    theme={settings.visualizerTheme}
                    bars={6}
                    width={26}
                    height={16}
                    accent={accentPrimary}
                  />
                )}
                <span className="compact-title" title={activeLyricText || media.title}>
                  {settings.showLyricsInCompact && activeLyricText ? `♪ ${activeLyricText}` : media.title}
                </span>
              </>
            ) : nearestMultiTimer ? (
              <>
                <AlarmClock size={13} className="accent-amber" />
                <span className="compact-title">{nearestMultiTimer.label}</span>
              </>
            ) : upcomingMeeting ? (
              <>
                <Calendar size={13} className="accent-amber" />
                <span className="compact-title">{upcomingMeeting.title}</span>
              </>
            ) : topActivity ? (
              <>
                <span className={`live-dot severity-${topActivity.severity}`} />
                <span className="compact-title">{topActivity.title}</span>
              </>
            ) : busyAiAgent ? (
              <>
                <Bot size={13} className="accent-theme" />
                <span className="compact-title">
                  {busyAiAgent.name}
                  {busyAiAgent.model ? ` • ${busyAiAgent.model}` : busyAiAgent.message ? ` • ${busyAiAgent.message}` : ''}
                </span>
              </>
            ) : heavyNetwork ? (
              <>
                <ArrowDown size={13} className="accent-theme" />
                <span className="compact-title">
                  ↓ {formatRate(telemetry?.netRxBytesPerSec ?? 0)} • ↑ {formatRate(telemetry?.netTxBytesPerSec ?? 0)}
                </span>
              </>
            ) : (
              <>
                <Clock size={13} className="accent-amber" />
                <span className="compact-title">{t('Đang tập trung', 'Focus session')}</span>
              </>
            )}
          </div>

          <div className="pill-cluster compact-right">
            {zenActive && <span className="zen-micro-badge">ZEN</span>}
            {!zenActive && caffeineActive && <Coffee size={11} className="accent-amber" />}
            {mediaActive && media.artworkUrl && (
              <AudioSpectrumCanvas
                active={true}
                realFft={realFft}
                theme={settings.visualizerTheme}
                bars={5}
                width={22}
                height={15}
                accent={accentPrimary}
              />
            )}
            {nearestMultiTimer ? (
              <span className="compact-badge amber-badge">{formatTimer(nearestMultiTimer.remainingSec)}</span>
            ) : timerRunning ? (
              <span className="compact-badge amber-badge">{formatTimer(timerRemaining)}</span>
            ) : upcomingMeeting ? (
              <span className="compact-badge amber-badge">
                {Math.max(0, Math.ceil((upcomingMeeting.startAt - nowMs) / 60_000))}
                {t('p', 'm')}
              </span>
            ) : topActivity?.progress !== undefined ? (
              <span className="compact-badge theme-badge">{topActivity.progress}%</span>
            ) : busyAiAgent && !mediaActive ? (
              <span className={`compact-badge ${busyAiAgent.status === 'waiting' ? 'amber-badge' : 'theme-badge'}`}>
                {busyAiAgent.progress !== undefined
                  ? `${busyAiAgent.progress}%`
                  : busyAiAgent.status === 'waiting'
                    ? t('Chờ duyệt', 'Waiting')
                    : busyAiAgent.status === 'thinking'
                      ? t('Đang xử lý', 'Thinking')
                      : t('AI chạy', 'AI Live')}
              </span>
            ) : (
              <span className="compact-badge neutral-badge">{media.sourceApp || clockText}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
