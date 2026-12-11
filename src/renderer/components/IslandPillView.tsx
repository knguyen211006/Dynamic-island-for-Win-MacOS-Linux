import {
  AlarmClock,
  ArrowDown,
  Battery,
  BatteryCharging,
  Bell,
  BellOff,
  BellRing,
  Bot,
  Calendar,
  Clock,
  CloudRain,
  Coffee,
  MicOff,
  Sun,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type {
  AiAgentSession,
  AiMonitorSnapshot,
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
  onToggleAiBell: () => void;
  onDismissAiAlert: () => void;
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
  onToggleAiBell,
  onDismissAiAlert,
  onOpenAiMonitor,
}: IslandPillViewProps) {
  const { lang, t } = useI18n();
  const runningAiCount = aiMonitor.agents.filter(
    (a) => a.status === 'running' || a.status === 'thinking' || a.status === 'waiting',
  ).length;
  const activeAiAlert = aiMonitor.activeAlert;
  const aiBellEnabled = settings.aiBellEnabled;

  if (mode === 'idle') {
    return (
      <div className="pill-row idle-row" title={lunarTooltip}>
        <div className="pill-cluster">
          <span className="live-dot pulse-accent" />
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
      ) : activeAiAlert ? (
        <div
          className="ai-alert-pill-row"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAiMonitor();
          }}
        >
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
          <div className="ai-alert-pill-text">
            <div className="ai-alert-pill-top">
              <span className="ai-pill-agent-tag">{activeAiAlert.agentName}</span>
              <strong className="compact-title">{activeAiAlert.title}</strong>
            </div>
            <span className="ai-alert-pill-sub" title={activeAiAlert.message}>
              {activeAiAlert.message}
            </span>
          </div>
          <div className="ai-alert-pill-actions" onClick={(e) => e.stopPropagation()}>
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
              <span>{aiBellEnabled ? t('Tắt chuông', 'Mute') : t('Bật chuông', 'Unmute')}</span>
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
                  <AudioSpectrumCanvas active={true} realFft={realFft} bars={6} width={26} height={16} accent={accentPrimary} />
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
              <AudioSpectrumCanvas active={true} realFft={realFft} bars={5} width={22} height={15} accent={accentPrimary} />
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
              <span className="compact-badge theme-badge">
                {busyAiAgent.progress !== undefined
                  ? `${busyAiAgent.progress}%`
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
