import {
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  Bot,
  ChevronUp,
  Clock,
  Cpu,
  Heart,
  Monitor,
  Moon,
  Music,
  Pin,
  PinOff,
  Search,
  Settings,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type WheelEvent,
} from 'react';
import { DEFAULT_LIFE_DATA, DEFAULT_SETTINGS } from '../shared/defaults';
import { resolveLanguage } from '../shared/i18n';
import { solarToVietnameseLunar } from '../shared/lifeUtils';
import type {
  AccentTheme,
  AiMonitorSnapshot,
  AudioOutputDevice,
  BluetoothDeviceInfo,
  CalendarMeeting,
  ClipboardItem,
  DisplayDescriptor,
  ExpandedTab,
  IslandMode,
  IslandSettings,
  LanShareSession,
  LifeDataState,
  LifeSubTab,
  LiveActivity,
  LyricsPayload,
  MediaTrackInfo,
  NotebookEntry,
  PluginDefinition,
  ShelfFileItem,
  SmartAlarmEntry,
  SystemTelemetry,
  ToolsSubTab,
  VoiceMemoEntry,
  WeatherInfo,
} from '../shared/types';
import { ambientSynth, type AmbientChannel } from './audio/ambientSynth';
import { getIslandBridge } from './bridge';
import { AiMonitorPanel } from './components/AiMonitorPanel';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { FocusPanel } from './components/FocusPanel';
import { IslandPillView } from './components/IslandPillView';
import { LifePanel, type MultiTimerItem, type SoftboxState } from './components/LifePanel';
import { MediaPanel } from './components/MediaPanel';
import { NotebookPanel } from './components/NotebookPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { ShelfPanel } from './components/ShelfPanel';
import { SystemPanel } from './components/SystemPanel';
import { ToolsPanel } from './components/ToolsPanel';
import { I18nProvider } from './i18n/I18nContext';
import {
  ISLAND_SPRING_PRESET,
  IslandGeometrySpring,
  type IslandGeometryTarget,
} from './physics/spring';
import type { CommandPreview } from './utils/commandEngine';
import { formatClock, hexToRgbString } from './utils/formatters';
import { processImageDataUrl } from './utils/imageProcessor';

const GEOMETRY_BY_MODE: Record<IslandMode, IslandGeometryTarget> = {
  idle: { width: 280, height: 36, radius: 18 },
  compact: { width: 404, height: 42, radius: 21 },
  expanded: { width: 760, height: 424, radius: 32 },
};

const EMPTY_AI_MONITOR: AiMonitorSnapshot = {
  monitoringEnabled: true,
  agents: [],
  alerts: [],
  activeAlert: null,
  totalRequests: 0,
  lastScanAt: 0,
};

const THEME_ACCENT_HEX: Record<AccentTheme, { primary: string; fillTop: string }> = {
  cyan: { primary: '#38bdf8', fillTop: 'rgba(56, 189, 248, 0.32)' },
  emerald: { primary: '#34d399', fillTop: 'rgba(52, 211, 153, 0.32)' },
  amber: { primary: '#fbbf24', fillTop: 'rgba(251, 191, 36, 0.32)' },
  rose: { primary: '#fb7185', fillTop: 'rgba(251, 113, 133, 0.32)' },
};

const HISTORY_LIMIT = 36;

export function App() {
  const bridge = useMemo(() => getIslandBridge(), []);
  const islandRef = useRef<HTMLDivElement | null>(null);
  const springRef = useRef<IslandGeometrySpring>(new IslandGeometrySpring(GEOMETRY_BY_MODE.idle));
  const rafRef = useRef<number>(0);
  const volumeHudTimerRef = useRef<number | null>(null);
  const bellRepeatTimerRef = useRef<number | null>(null);
  const scaleRef = useRef<number>(1);

  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [activeTab, setActiveTab] = useState<ExpandedTab>('media');
  const [lifeSubTab, setLifeSubTab] = useState<LifeSubTab>('finance');
  const [toolsSubTab, setToolsSubTab] = useState<ToolsSubTab>('clip');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [clockText, setClockText] = useState(() => formatClock(new Date()));
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [settings, setSettings] = useState<IslandSettings>(DEFAULT_SETTINGS);
  const [systemLocale, setSystemLocale] = useState<string>(() =>
    typeof navigator !== 'undefined' ? navigator.language || 'vi-VN' : 'vi-VN',
  );
  const [life, setLife] = useState<LifeDataState>(() => structuredClone(DEFAULT_LIFE_DATA));
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([12, 14]);
  const [ramHistory, setRamHistory] = useState<number[]>([40, 40]);
  const [media, setMedia] = useState<MediaTrackInfo>({
    title: '',
    artist: '',
    album: '',
    sourceApp: '',
    state: 'unavailable',
    updatedAt: 0,
  });
  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [realFft, setRealFft] = useState(false);

  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([]);
  const [bluetooth, setBluetooth] = useState<BluetoothDeviceInfo[]>([]);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [meetings, setMeetings] = useState<CalendarMeeting[]>([]);
  const [notes, setNotes] = useState<NotebookEntry[]>([]);
  const [voiceMemos, setVoiceMemos] = useState<VoiceMemoEntry[]>([]);
  const [activities, setActivities] = useState<LiveActivity[]>([]);
  const [aiMonitor, setAiMonitor] = useState<AiMonitorSnapshot>(EMPTY_AI_MONITOR);
  const [shelf, setShelf] = useState<ShelfFileItem[]>([]);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [displays, setDisplays] = useState<DisplayDescriptor[]>([]);
  const [plugins, setPlugins] = useState<PluginDefinition[]>([]);
  const [lanShare, setLanShare] = useState<LanShareSession | null>(null);
  const [caffeineActive, setCaffeineActive] = useState(false);
  const [webhookPort, setWebhookPort] = useState(47821);
  const [autoLaunch, setAutoLaunch] = useState(false);

  const [pickedColor, setPickedColor] = useState<string | null>(null);
  const [volumeHud, setVolumeHud] = useState<{ percent: number; muted: boolean } | null>(null);

  const [zenActive, setZenActive] = useState(false);
  const [breathingSecs, setBreathingSecs] = useState(0);
  const [softbox, setSoftbox] = useState<SoftboxState>({ active: false, tone: 'warm', brightness: 85 });
  const [multiTimers, setMultiTimers] = useState<MultiTimerItem[]>([]);
  const [ringingAlarm, setRingingAlarm] = useState<SmartAlarmEntry | null>(null);

  const [ambientLevels, setAmbientLevels] = useState<Record<AmbientChannel, number>>({
    rain: 0,
    fire: 0,
    brown: 0,
    cafe: 0,
  });

  const [timerDuration, setTimerDuration] = useState(25 * 60);
  const [timerRemaining, setTimerRemaining] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  scaleRef.current = settings.scale;
  const settingsRef = useRef<IslandSettings>(settings);
  settingsRef.current = settings;
  const activeAiAlertIdRef = useRef<string | null>(null);
  activeAiAlertIdRef.current = aiMonitor.activeAlert?.id ?? null;

  const lang = useMemo(
    () => resolveLanguage(settings.language, systemLocale),
    [settings.language, systemLocale],
  );
  const t = useCallback((vi: string, en: string) => (lang === 'en' ? en : vi), [lang]);

  const playClick = useCallback(() => {
    ambientSynth.playClickTone(settings.soundEffects);
  }, [settings.soundEffects]);

  const visibleActivities = useMemo(
    () => (zenActive ? activities.filter((a) => a.priority >= 80) : activities),
    [activities, zenActive],
  );
  const topActivity = visibleActivities[0] ?? null;
  const activeAiAlert = aiMonitor.activeAlert;
  const runningAiCount = useMemo(
    () =>
      aiMonitor.agents.filter(
        (a) => a.status === 'running' || a.status === 'thinking' || a.status === 'waiting',
      ).length,
    [aiMonitor.agents],
  );
  const unreadAiAlertsCount = useMemo(
    () => aiMonitor.alerts.filter((a) => !a.read).length,
    [aiMonitor.alerts],
  );
  const busyAiAgent = useMemo(
    () =>
      aiMonitor.agents.find(
        (a) =>
          (a.source === 'webhook' &&
            (a.status === 'running' || a.status === 'thinking' || a.status === 'waiting')) ||
          (a.category === 'local-llm' && Boolean(a.model) && a.status === 'running'),
      ) ?? null,
    [aiMonitor.agents],
  );
  const isAiFlashing = Boolean(activeAiAlert && activeAiAlert.flash && settings.aiFlashEnabled);
  const mediaActive = media.state === 'playing' && Boolean(media.title);
  const heavyNetwork =
    (telemetry?.netRxBytesPerSec ?? 0) >= 256_000 || (telemetry?.netTxBytesPerSec ?? 0) >= 256_000;

  const upcomingMeeting = useMemo(
    () => meetings.find((m) => m.startAt - nowMs <= 15 * 60 * 1000 && m.endAt > nowMs) ?? null,
    [meetings, nowMs],
  );

  const nearestMultiTimer = useMemo(
    () =>
      multiTimers
        .filter((t) => t.running && t.remainingSec > 0)
        .sort((a, b) => a.remainingSec - b.remainingSec)[0] ?? null,
    [multiTimers],
  );

  const lunarTooltip = useMemo(() => solarToVietnameseLunar(new Date(nowMs)).label, [
    Math.floor(nowMs / 3_600_000),
  ]);

  const breathingPhase = useMemo(() => {
    if (breathingSecs <= 0) return null;
    const cycle = (60 - breathingSecs) % 16;
    if (cycle < 4) return { label: t(`Hít vào (${4 - cycle}s)`, `Inhale (${4 - cycle}s)`), expanded: true };
    if (cycle < 8) return { label: t(`Giữ hơi (${8 - cycle}s)`, `Hold (${8 - cycle}s)`), expanded: true };
    if (cycle < 12) return { label: t(`Thở ra (${12 - cycle}s)`, `Exhale (${12 - cycle}s)`), expanded: false };
    return { label: t(`Thả lỏng (${16 - cycle}s)`, `Rest (${16 - cycle}s)`), expanded: false };
  }, [breathingSecs, t]);

  const effectiveMode: IslandMode = useMemo(() => {
    if (expanded || dragOver || cmdOpen) return 'expanded';
    if (
      ringingAlarm !== null ||
      activeAiAlert !== null ||
      breathingSecs > 0 ||
      softbox.active ||
      volumeHud !== null ||
      mediaActive ||
      timerRunning ||
      nearestMultiTimer !== null ||
      topActivity !== null ||
      busyAiAgent !== null ||
      upcomingMeeting !== null ||
      heavyNetwork
    ) {
      return 'compact';
    }
    return 'idle';
  }, [
    expanded,
    dragOver,
    cmdOpen,
    ringingAlarm,
    activeAiAlert,
    breathingSecs,
    softbox.active,
    volumeHud,
    mediaActive,
    timerRunning,
    nearestMultiTimer,
    topActivity,
    busyAiAgent,
    upcomingMeeting,
    heavyNetwork,
  ]);

  const effectiveModeRef = useRef<IslandMode>(effectiveMode);
  effectiveModeRef.current = effectiveMode;
  const accentPalette = THEME_ACCENT_HEX[settings.theme];

  const reportSpringBounds = useCallback(
    (moving: boolean) => {
      const spring = springRef.current;
      const scale = scaleRef.current;
      const w = spring.width.value * scale;
      const h = spring.height.value * scale;
      const r = spring.radius.value * scale;
      const pad = moving ? 1.5 : 0;
      const stageW = window.innerWidth || 860;
      const x = Math.max(0, (stageW - w) / 2 - pad);
      const y = Math.max(0, 6 - pad);
      bridge.reportIslandBounds({
        x,
        y,
        width: w + pad * 2,
        height: h + pad * 2,
        radius: Number((r + pad).toFixed(1)),
      });
    },
    [bridge],
  );

  const reportBoundsNow = useCallback(() => {
    const el = islandRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const scaledRadius = Number((springRef.current.radius.value * scaleRef.current).toFixed(1));
    bridge.reportIslandBounds({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      radius: scaledRadius,
    });
  }, [bridge]);

  useLayoutEffect(() => {
    const el = islandRef.current;
    if (!el) return;
    const g = springRef.current;
    el.style.width = `${g.width.value.toFixed(2)}px`;
    el.style.height = `${g.height.value.toFixed(2)}px`;
    el.style.borderRadius = `${g.radius.value.toFixed(2)}px`;
    reportBoundsNow();
  }, [reportBoundsNow]);

  const kickSpring = useCallback(
    (target: IslandGeometryTarget, impulse = 0) => {
      springRef.current.setTarget(target, impulse);
      if (rafRef.current) return;

      let lastTs = performance.now();
      let lastReportTs = 0;

      const tick = (now: number) => {
        const dt = Math.min(0.025, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const spring = springRef.current;
        const moving = spring.step(dt, ISLAND_SPRING_PRESET);
        const el = islandRef.current;

        if (el) {
          el.style.width = `${spring.width.value.toFixed(2)}px`;
          el.style.height = `${spring.height.value.toFixed(2)}px`;
          el.style.borderRadius = `${spring.radius.value.toFixed(2)}px`;
        }

        if (now - lastReportTs >= 14 || !moving) {
          lastReportTs = now;
          reportSpringBounds(moving);
        }

        if (moving) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          rafRef.current = 0;
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [reportSpringBounds],
  );

  useEffect(() => {
    bridge.setExpandedState(expanded, pinned);
  }, [bridge, expanded, pinned]);

  useEffect(() => {
    if (effectiveMode === 'expanded') {
      kickSpring(GEOMETRY_BY_MODE.expanded, 65);
      return;
    }
    if (breathingPhase) {
      kickSpring(
        breathingPhase.expanded
          ? { width: 410, height: 58, radius: 29 }
          : { width: 256, height: 40, radius: 20 },
        breathingPhase.expanded ? 45 : -30,
      );
      return;
    }
    if (softbox.active) {
      kickSpring({ width: 560, height: 54, radius: 27 }, 55);
      return;
    }
    if (ringingAlarm) {
      kickSpring({ width: 440, height: 52, radius: 26 }, 80);
      return;
    }
    if (activeAiAlert) {
      kickSpring({ width: 492, height: 56, radius: 28 }, 118);
      return;
    }
    kickSpring(GEOMETRY_BY_MODE[effectiveMode], -22);
  }, [effectiveMode, breathingPhase, softbox.active, ringingAlarm, activeAiAlert, kickSpring]);

  useEffect(() => {
    window.setTimeout(reportBoundsNow, 60);
  }, [settings.scale, reportBoundsNow]);

  // Initial state & Main -> Renderer subscriptions
  useEffect(() => {
    let mounted = true;
    void bridge.getInitialState().then((snapshot) => {
      if (!mounted) return;
      setSettings(snapshot.settings);
      if (snapshot.systemLocale) setSystemLocale(snapshot.systemLocale);
      setLife(snapshot.life);
      setTelemetry(snapshot.telemetry);
      setCpuHistory([snapshot.telemetry.cpuPercent, snapshot.telemetry.cpuPercent]);
      setRamHistory([snapshot.telemetry.memoryPercent, snapshot.telemetry.memoryPercent]);
      setMedia(snapshot.media);
      setLyrics(snapshot.lyrics);
      setAudioOutputs(snapshot.audioOutputs);
      setBluetooth(snapshot.bluetooth);
      setWeather(snapshot.weather);
      setMeetings(snapshot.meetings);
      setNotes(snapshot.notes);
      setVoiceMemos(snapshot.voiceMemos);
      setActivities(snapshot.activities);
      if (snapshot.aiMonitor) setAiMonitor(snapshot.aiMonitor);
      setShelf(snapshot.shelf);
      setClipboardItems(snapshot.clipboard);
      setDisplays(snapshot.displays);
      setPlugins(snapshot.plugins);
      setLanShare(snapshot.lanShare);
      setCaffeineActive(snapshot.caffeineActive);
      setWebhookPort(snapshot.webhookPort);
      setAutoLaunch(snapshot.autoLaunch);
      reportBoundsNow();
    });

    const unsubs = [
      bridge.onTelemetry((next) => {
        setTelemetry(next);
        setCpuHistory((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), next.cpuPercent]);
        setRamHistory((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), next.memoryPercent]);
      }),
      bridge.onMedia(setMedia),
      bridge.onLyrics((next) => {
        setLyrics(next);
      }),
      bridge.onAudioOutputs(setAudioOutputs),
      bridge.onBluetooth(setBluetooth),
      bridge.onWeather(setWeather),
      bridge.onMeetings(setMeetings),
      bridge.onNotes(setNotes),
      bridge.onVoiceMemos(setVoiceMemos),
      bridge.onLife(setLife),
      bridge.onActivities((next) => {
        setActivities((prev) => {
          if (next.length > prev.length) {
            kickSpring(GEOMETRY_BY_MODE[effectiveModeRef.current], 125);
          }
          return next;
        });
      }),
      bridge.onShelf(setShelf),
      bridge.onClipboard(setClipboardItems),
      bridge.onLanShare(setLanShare),
      bridge.onPlugins(setPlugins),
      bridge.onSettings(setSettings),
      bridge.onAiMonitor(setAiMonitor),
      bridge.onAiAlertTriggered((alert) => {
        if (bellRepeatTimerRef.current) {
          window.clearTimeout(bellRepeatTimerRef.current);
          bellRepeatTimerRef.current = null;
        }
        if (alert.sound && settingsRef.current.aiBellEnabled) {
          ambientSynth.playTingTing();
          if (alert.status === 'waiting' || alert.status === 'error') {
            bellRepeatTimerRef.current = window.setTimeout(() => {
              bellRepeatTimerRef.current = null;
              if (
                settingsRef.current.aiBellEnabled &&
                activeAiAlertIdRef.current === alert.id
              ) {
                ambientSynth.playTingTing();
              }
            }, 3400);
          }
        }
        if (alert.flash && settingsRef.current.aiFlashEnabled) {
          if (effectiveModeRef.current === 'expanded') {
            kickSpring(GEOMETRY_BY_MODE.expanded, 75);
          } else {
            kickSpring({ width: 492, height: 56, radius: 28 }, 135);
          }
        }
      }),
      bridge.onCaffeine(setCaffeineActive),
      bridge.onDisplays(setDisplays),
      bridge.onToggleExpandShortcut(() => setExpanded((prev) => !prev)),
      bridge.onCollapseIsland(() => {
        setCmdOpen(false);
        setExpanded(false);
      }),
      bridge.onPeekOpen(() => setExpanded(true)),
    ];

    return () => {
      mounted = false;
      unsubs.forEach((fn) => fn());
      ambientSynth.stopAll();
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (volumeHudTimerRef.current) window.clearTimeout(volumeHudTimerRef.current);
      if (bellRepeatTimerRef.current) window.clearTimeout(bellRepeatTimerRef.current);
    };
  }, [bridge, kickSpring, reportBoundsNow]);

  // Clock, alarms, multi-timers, breathing, lyrics & focus timer loops
  useEffect(() => {
    setClockText(formatClock(new Date(), lang));
    const id = window.setInterval(() => {
      const now = new Date();
      setClockText(formatClock(now, lang));
      setNowMs(now.getTime());
    }, 1000);
    return () => window.clearInterval(id);
  }, [lang]);

  useEffect(() => {
    const due = life.alarms.find((a) => !a.fired && a.triggerAt <= nowMs);
    if (!due) return;
    ambientSynth.playChime();
    setRingingAlarm(due);
    void bridge.updateLife({
      alarms: life.alarms.map((a) => (a.id === due.id ? { ...a, fired: true } : a)),
    });
  }, [life.alarms, nowMs, bridge]);

  useEffect(() => {
    if (!multiTimers.some((item) => item.running)) return;
    const id = window.setInterval(() => {
      setMultiTimers((prev) =>
        prev.map((item) => {
          if (!item.running) return item;
          if (item.remainingSec <= 1) {
            ambientSynth.playChime();
            void bridge.pushActivity({
              id: `mt-${item.id}`,
              title: t(`${item.label} — Đã hết giờ!`, `${item.label} — Time's up!`),
              subtitle: t('Bộ hẹn giờ đã hoàn thành', 'Multi-timer finished'),
              source: t('Hẹn giờ', 'Timer'),
              severity: 'success',
              progress: 100,
              priority: 96,
              ttlMs: 9000,
            });
            return { ...item, remainingSec: 0, running: false };
          }
          return { ...item, remainingSec: item.remainingSec - 1 };
        }),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [multiTimers, bridge, t]);

  useEffect(() => {
    if (breathingSecs <= 0) return;
    const id = window.setInterval(() => setBreathingSecs((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [breathingSecs > 0]);

  const [livePosSec, setLivePosSec] = useState<number | null>(null);
  const [lyricOffsetSec, setLyricOffsetSec] = useState(0);
  const [lyricVariantIdx, setLyricVariantIdx] = useState(0);
  const lyricOffsetCacheRef = useRef<Map<string, number>>(new Map());
  const posAnchorRef = useRef<{ posSec: number; tsMs: number; rate: number } | null>(null);

  const mediaTrackCacheKey = `${media.title}|${media.artist}|${Math.round(media.durationSec ?? 0)}`;

  useEffect(() => {
    setLyricOffsetSec(lyricOffsetCacheRef.current.get(mediaTrackCacheKey) ?? 0);
  }, [mediaTrackCacheKey]);

  useEffect(() => {
    setLyricVariantIdx(lyrics?.activeVariantIndex ?? 0);
  }, [lyrics?.trackKey, lyrics?.activeVariantIndex]);

  useEffect(() => {
    if (typeof media.positionSec === 'number' && Number.isFinite(media.positionSec)) {
      const rate = media.playbackRate && media.playbackRate > 0.2 ? media.playbackRate : 1;
      const anchorTs =
        typeof media.updatedAt === 'number' && Math.abs(Date.now() - media.updatedAt) < 5000
          ? media.updatedAt
          : Date.now();
      posAnchorRef.current = { posSec: media.positionSec, tsMs: anchorTs, rate };
      const initialLive =
        media.state === 'playing'
          ? Math.min(
              media.durationSec ?? Number.POSITIVE_INFINITY,
              media.positionSec + ((Date.now() - anchorTs) / 1000) * rate,
            )
          : media.positionSec;
      setLivePosSec(initialLive);
    } else if (media.state === 'unavailable' || !media.title) {
      posAnchorRef.current = null;
      setLivePosSec(null);
    }
  }, [media.positionSec, media.updatedAt, media.state, media.title, media.durationSec, media.playbackRate]);

  useEffect(() => {
    if (media.state !== 'playing' || !posAnchorRef.current) return;
    const id = window.setInterval(() => {
      const anchor = posAnchorRef.current;
      if (!anchor) return;
      const elapsed = ((Date.now() - anchor.tsMs) / 1000) * anchor.rate;
      const maxDur =
        typeof media.durationSec === 'number' && media.durationSec > 0
          ? media.durationSec
          : Number.POSITIVE_INFINITY;
      setLivePosSec(Math.max(0, Math.min(maxDur, anchor.posSec + elapsed)));
    }, 100);
    return () => window.clearInterval(id);
  }, [media.state, media.durationSec]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemaining((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          ambientSynth.playChime();
          void bridge.pushActivity({
            id: 'axiom-focus-done',
            title: t('Hoàn thành phiên tập trung', 'Focus Session Complete'),
            subtitle: t(
              `Đã hoàn tất ${Math.round(timerDuration / 60)} phút làm việc sâu`,
              `Completed ${Math.round(timerDuration / 60)} minutes of deep focus`,
            ),
            source: t('Tập trung', 'Focus'),
            severity: 'success',
            progress: 100,
            priority: 95,
            ttlMs: 9000,
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerDuration, bridge, t]);

  useEffect(() => {
    const onKeyDown = (evt: KeyboardEvent) => {
      if ((evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === 'k') {
        evt.preventDefault();
        setExpanded(true);
        setCmdOpen((prev) => !prev);
      } else if (evt.key === 'Escape') {
        if (cmdOpen) setCmdOpen(false);
        else if (expanded) setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, cmdOpen]);

  // Chế độ Thư giãn Zen: Giữ sáng + Không làm phiền + Tạm dừng nhạc + Tiếng mưa êm (KHÔNG bật Focus Timer & KHÔNG tắt loa tổng!)
  const toggleZenMode = useCallback(async () => {
    playClick();
    if (!zenActive) {
      setZenActive(true);
      await bridge.setCaffeine(true);
      if (media.state === 'playing') {
        await bridge.sendMediaCommand('play-pause');
      }
      ambientSynth.setLevel('rain', 32);
      setAmbientLevels(ambientSynth.getLevels());
      void bridge.pushActivity({
        id: 'zen-mode',
        title: t('Chế độ Thư giãn Zen: BẬT', 'Zen Mode: ON'),
        subtitle: t('Giữ sáng • Không làm phiền • Tiếng mưa êm', 'Keep Awake • DND • Soft Rain'),
        source: 'Zen',
        severity: 'accent',
        priority: 85,
        ttlMs: 4500,
      });
    } else {
      setZenActive(false);
      await bridge.setCaffeine(false);
      ambientSynth.setLevel('rain', 0);
      setAmbientLevels(ambientSynth.getLevels());
      void bridge.pushActivity({
        id: 'zen-mode',
        title: t('Chế độ Thư giãn Zen: TẮT', 'Zen Mode: OFF'),
        subtitle: t('Đã khôi phục chế độ hiển thị bình thường', 'Normal mode restored'),
        source: 'Zen',
        severity: 'info',
        priority: 85,
        ttlMs: 3500,
      });
    }
  }, [zenActive, media.state, bridge, playClick, t]);

  const handlePillWheel = (evt: WheelEvent<HTMLDivElement>) => {
    if (expanded) return;
    evt.preventDefault();
    const base = volumeHud?.percent ?? telemetry?.volumePercent ?? 50;
    const nextVol = Math.max(0, Math.min(100, base + (evt.deltaY < 0 ? 4 : -4)));
    setVolumeHud({ percent: nextVol, muted: nextVol === 0 });
    void bridge.setVolume(nextVol);

    if (volumeHudTimerRef.current) window.clearTimeout(volumeHudTimerRef.current);
    volumeHudTimerRef.current = window.setTimeout(() => {
      setVolumeHud(null);
      volumeHudTimerRef.current = null;
    }, 1500);
  };

  const handleDragOver = (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault();
    evt.stopPropagation();
    if (!dragOver) {
      setDragOver(true);
      setExpanded(true);
      setActiveTab('shelf');
      bridge.setPointerPassthrough(false);
    }
  };

  const handleDragLeave = (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault();
    if (!evt.currentTarget.contains(evt.relatedTarget as Node | null)) setDragOver(false);
  };

  const handleDrop = async (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault();
    evt.stopPropagation();
    setDragOver(false);
    const files = Array.from(evt.dataTransfer.files);
    if (files.length === 0) return;
    const paths = files.map((f) => bridge.getPathForFile(f)).filter((p): p is string => Boolean(p));
    if (paths.length > 0) {
      await bridge.addShelfPaths(paths);
      kickSpring(GEOMETRY_BY_MODE.expanded, 160);
      await bridge.pushActivity({
        id: 'shelf-drop-toast',
        title: t(`Đã ghim ${paths.length} tệp vào Kệ tệp`, `Pinned ${paths.length} file(s) to Shelf`),
        subtitle: files[0]?.name,
        source: t('Kệ tệp', 'Shelf'),
        severity: 'accent',
        priority: 65,
        ttlMs: 4000,
      });
    }
  };

  const handlePickColor = async () => {
    playClick();
    if (!window.EyeDropper) {
      void bridge.pushActivity({
        title: t('Không hỗ trợ Ống hút màu', 'Eyedropper Not Supported'),
        subtitle: t('Cần trình duyệt hỗ trợ EyeDropper API', 'Requires EyeDropper API support'),
        source: t('Màu sắc', 'Color'),
        severity: 'warning',
        ttlMs: 3500,
      });
      return;
    }
    const prevPinned = pinned;
    bridge.setBlurSuppressed(true);
    setPinned(true);
    try {
      const result = await new window.EyeDropper().open();
      if (result?.sRGBHex) {
        const hex = result.sRGBHex.toUpperCase();
        setPickedColor(hex);
        await bridge.copyToClipboard(hex);
        void bridge.pushActivity({
          id: 'color-pick',
          title: t(`Đã sao chép mã màu: ${hex}`, `Copied color: ${hex}`),
          subtitle: hexToRgbString(hex),
          source: t('Hút màu', 'Eyedropper'),
          severity: 'accent',
          priority: 80,
          ttlMs: 5000,
        });
      }
    } catch {
      // Cancelled
    } finally {
      setPinned(prevPinned);
      window.setTimeout(() => bridge.setBlurSuppressed(false), 200);
    }
  };

  const handleSmartConvertImage = async (file: ShelfFileItem, format: 'webp' | 'jpg') => {
    playClick();
    const rawUrl = await bridge.readImageDataUrl(file.path);
    if (!rawUrl) return;
    try {
      const processed = await processImageDataUrl(rawUrl, format, 0.82);
      await bridge.saveProcessedImage({
        originalPath: file.path,
        dataUrl: processed,
        suffix: format === 'webp' ? 'clean' : 'compressed',
        ext: format,
      });
    } catch {
      // Ignore image decode errors
    }
  };

  const toggleAiBell = useCallback(async () => {
    const nextEnabled = !settingsRef.current.aiBellEnabled;
    if (!nextEnabled) {
      ambientSynth.stopTingTing();
      if (bellRepeatTimerRef.current) {
        window.clearTimeout(bellRepeatTimerRef.current);
        bellRepeatTimerRef.current = null;
      }
    } else {
      ambientSynth.playTingTing();
    }
    await bridge.updateSettings({ aiBellEnabled: nextEnabled });
  }, [bridge]);

  const handleDismissAiAlert = useCallback(() => {
    ambientSynth.stopTingTing();
    if (bellRepeatTimerRef.current) {
      window.clearTimeout(bellRepeatTimerRef.current);
      bellRepeatTimerRef.current = null;
    }
    void bridge.dismissActiveAiAlert();
  }, [bridge]);

  const handleOpenAiMonitor = useCallback(() => {
    playClick();
    if (bellRepeatTimerRef.current) {
      window.clearTimeout(bellRepeatTimerRef.current);
      bellRepeatTimerRef.current = null;
    }
    setActiveTab('ai');
    setExpanded(true);
    void bridge.markAllAiAlertsRead();
    void bridge.dismissActiveAiAlert();
  }, [bridge, playClick]);

  const handleExecuteCommand = async (preview: CommandPreview) => {
    playClick();
    if (preview.copyValue) {
      await bridge.copyToClipboard(preview.copyValue);
      void bridge.pushActivity({
        title: t(`Đã sao chép ${preview.copyValue}`, `Copied ${preview.copyValue}`),
        subtitle: t('Kết quả Thanh lệnh đã lưu vào bộ nhớ tạm', 'Command result copied to clipboard'),
        source: t('Thanh lệnh', 'Command'),
        severity: 'success',
        ttlMs: 3500,
      });
      return;
    }
    if (preview.actionId === 'note' && preview.payload) {
      await bridge.createNote({ title: preview.payload.slice(0, 36), content: preview.payload });
      setActiveTab('notes');
      return;
    }
    if (preview.actionId === 'snip') {
      setExpanded(false);
      window.setTimeout(() => void bridge.runQuickAction('screenshot'), 180);
    } else if (preview.actionId === 'lock') {
      setExpanded(false);
      void bridge.runQuickAction('lock');
    } else if (preview.actionId === 'caffeine') void bridge.toggleCaffeine();
    else if (preview.actionId === 'zen') void toggleZenMode();
    else if (preview.actionId === 'breathe') {
      setExpanded(false);
      setBreathingSecs(60);
    } else if (preview.actionId === 'mic') void bridge.toggleMicMute();
    else if (preview.actionId === 'mute') void bridge.toggleMute();
    else if (preview.actionId === 'ocr') void bridge.runOcrClipboard();
    else if (preview.actionId === 'color') void handlePickColor();
    else if (preview.actionId === 'ports') {
      setActiveTab('tools');
      setToolsSubTab('dev');
    } else if (preview.actionId === 'ai') {
      setActiveTab('ai');
      void bridge.markAllAiAlertsRead();
    } else if (preview.actionId === 'bell') {
      void toggleAiBell();
    }
  };

  const handleAmbientChange = (channel: AmbientChannel, value: number) => {
    ambientSynth.setLevel(channel, value);
    setAmbientLevels(ambientSynth.getLevels());
  };

  const handleSimulateWebhook = () => {
    playClick();
    const id = `deploy-${Date.now()}`;
    const steps = [
      { progress: 25, subtitle: t('Đang biên dịch gói Axiom Island...', 'Compiling Axiom Island bundles...') },
      {
        progress: 65,
        subtitle: t(
          'Đang kiểm tra bộ kết nối Windows / macOS / Linux...',
          'Verifying Windows / macOS / Linux adapters...',
        ),
      },
      {
        progress: 100,
        subtitle: t('Hoàn tất kiểm thử — mọi tính năng đều xanh!', 'All checks green — ready to ship!'),
        severity: 'success' as const,
      },
    ];
    steps.forEach((step, idx) => {
      window.setTimeout(() => {
        void bridge.pushActivity({
          id,
          title:
            step.progress === 100
              ? t('Triển khai hoàn tất', 'Deployment Complete')
              : t('Đang đóng gói Axiom Island', 'Building Axiom Island'),
          subtitle: step.subtitle,
          source: 'Webhook',
          severity: step.severity ?? 'accent',
          progress: step.progress,
          priority: 90,
          ttlMs: step.progress === 100 ? 6000 : 12000,
        });
      }, idx * 1000);
    });
  };

  const cycleDisplay = () => {
    if (displays.length <= 1) return;
    playClick();
    const next = displays[(displays.findIndex((d) => d.isActive) + 1) % displays.length];
    if (next) void bridge.selectDisplay(next.id);
  };

  const activeLyricLines = useMemo(() => {
    if (!lyrics || lyrics.status !== 'found') return [];
    if (lyrics.variants && lyrics.variants.length > 0) {
      return lyrics.variants[lyricVariantIdx % lyrics.variants.length]?.lines ?? lyrics.lines;
    }
    return lyrics.lines;
  }, [lyrics, lyricVariantIdx]);

  const { activeLyricIndex, activeLyricText, nextLyricText, isIntroWait } = useMemo(() => {
    if (!lyrics || lyrics.status !== 'found' || activeLyricLines.length === 0) {
      return { activeLyricIndex: -1, activeLyricText: '', nextLyricText: '', isIntroWait: false };
    }
    // Never fake-scroll unsynced plain lyrics during instrumental intros
    if (!lyrics.synced || livePosSec === null) {
      return { activeLyricIndex: -1, activeLyricText: '', nextLyricText: '', isIntroWait: false };
    }

    const firstVocalIdx = activeLyricLines.findIndex((l) => l.text.length > 0);
    if (firstVocalIdx === -1) {
      return { activeLyricIndex: -1, activeLyricText: '', nextLyricText: '', isIntroWait: false };
    }

    const effectiveSec = livePosSec + lyricOffsetSec;
    if (effectiveSec < activeLyricLines[firstVocalIdx].timeSec) {
      // Instrumental intro: do NOT show lyrics before the singer actually begins singing
      return {
        activeLyricIndex: -1,
        activeLyricText: '',
        nextLyricText: '',
        isIntroWait: true,
      };
    }

    let idx = firstVocalIdx;
    for (let i = firstVocalIdx; i < activeLyricLines.length; i++) {
      if (activeLyricLines[i].timeSec <= effectiveSec) {
        idx = i;
      } else {
        break;
      }
    }

    const cur = activeLyricLines[idx];
    if (!cur || cur.text.length === 0) {
      // Mid-song instrumental break marker
      return {
        activeLyricIndex: -1,
        activeLyricText: '',
        nextLyricText: '',
        isIntroWait: true,
      };
    }

    let nextText = '';
    for (let j = idx + 1; j < activeLyricLines.length; j++) {
      if (activeLyricLines[j].text.length > 0) {
        nextText = activeLyricLines[j].text;
        break;
      }
    }

    return {
      activeLyricIndex: idx,
      activeLyricText: cur.text,
      nextLyricText: nextText,
      isIntroWait: false,
    };
  }, [lyrics, activeLyricLines, livePosSec, lyricOffsetSec]);

  const applyLyricOffset = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(-90, Math.min(90, Number(nextVal.toFixed(1))));
      lyricOffsetCacheRef.current.set(mediaTrackCacheKey, clamped);
      setLyricOffsetSec(clamped);
    },
    [mediaTrackCacheKey],
  );

  const handleSyncLyricToLine = useCallback(
    (lineTimeSec: number) => {
      if (livePosSec === null) return;
      applyLyricOffset(lineTimeSec - livePosSec);
    },
    [livePosSec, applyLyricOffset],
  );

  const handleCycleLyricVariant = useCallback(() => {
    const total = lyrics?.variants?.length ?? 0;
    if (total <= 1) return;
    setLyricVariantIdx((prev) => (prev + 1) % total);
    applyLyricOffset(0);
  }, [lyrics?.variants?.length, applyLyricOffset]);

  const handleFocusMediaSource = useCallback(() => {
    playClick();
    void bridge.focusMediaSource().then((focused) => {
      if (focused && !pinned) {
        setCmdOpen(false);
        setExpanded(false);
      }
    });
  }, [bridge, pinned, playClick]);

  const softboxBg =
    softbox.tone === 'warm'
      ? `rgba(255, 224, 178, ${softbox.brightness / 100})`
      : softbox.tone === 'cool'
        ? `rgba(219, 238, 255, ${softbox.brightness / 100})`
        : `rgba(255, 252, 245, ${softbox.brightness / 100})`;

  const isSoftboxPill =
    softbox.active && effectiveMode !== 'expanded' && !breathingPhase && !ringingAlarm;

  const shellStyle: CSSProperties = {
    transform: `translate3d(0, 0, 0) scale(${settings.scale})`,
    transformOrigin: 'top center',
    backgroundColor: isSoftboxPill ? softboxBg : `rgba(9, 11, 16, ${settings.glassOpacity})`,
  };

  return (
    <I18nProvider language={settings.language} systemLocale={systemLocale}>
      <div
        className={`stage-root theme-${settings.theme}`}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && expanded && !pinned) {
            setCmdOpen(false);
            setExpanded(false);
          }
        }}
      >
      <div
        ref={islandRef}
        className={`island-shell mode-${effectiveMode} ${dragOver ? 'is-drag-over' : ''} ${isSoftboxPill ? 'is-softbox-lit' : ''} ${isAiFlashing ? `is-ai-flashing ai-flash-${activeAiAlert?.status ?? 'running'}` : ''}`}
        style={shellStyle}
        onMouseEnter={() => bridge.setPointerPassthrough(false)}
        onMouseLeave={() => {
          if (!dragOver) bridge.setPointerPassthrough(true);
        }}
        onWheel={handlePillWheel}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => void handleDrop(e)}
        onClick={() => {
          if (!expanded && !ringingAlarm && !breathingPhase && !isSoftboxPill) {
            playClick();
            if (activeAiAlert) {
              handleOpenAiMonitor();
            } else {
              setExpanded(true);
            }
          }
        }}
      >
        <div className="island-specular" aria-hidden="true" />
        {isAiFlashing && <div className="island-flash-aura" aria-hidden="true" />}

        {effectiveMode !== 'expanded' ? (
          <IslandPillView
            mode={effectiveMode}
            clockText={clockText}
            nowMs={nowMs}
            lunarTooltip={lunarTooltip}
            settings={settings}
            weather={weather}
            telemetry={telemetry}
            media={media}
            mediaActive={mediaActive}
            activeLyricText={activeLyricText}
            realFft={realFft}
            accentPrimary={accentPalette.primary}
            zenActive={zenActive}
            caffeineActive={caffeineActive}
            ringingAlarm={ringingAlarm}
            onSnoozeAlarm={(alarm) => {
              void bridge.updateLife({
                alarms: [
                  ...life.alarms.filter((a) => a.id !== alarm.id),
                  { ...alarm, triggerAt: Date.now() + 5 * 60 * 1000, fired: false },
                ],
              });
              setRingingAlarm(null);
            }}
            onDismissAlarm={(alarm) => {
              void bridge.updateLife({ alarms: life.alarms.filter((a) => a.id !== alarm.id) });
              setRingingAlarm(null);
            }}
            breathingPhase={breathingPhase}
            breathingSecs={breathingSecs}
            onStopBreathing={() => setBreathingSecs(0)}
            softbox={softbox}
            isSoftboxPill={isSoftboxPill}
            onSoftboxChange={setSoftbox}
            volumeHud={volumeHud}
            nearestMultiTimer={nearestMultiTimer}
            upcomingMeeting={upcomingMeeting}
            topActivity={topActivity}
            heavyNetwork={heavyNetwork}
            timerRunning={timerRunning}
            timerRemaining={timerRemaining}
            aiMonitor={aiMonitor}
            busyAiAgent={busyAiAgent}
            onToggleAiBell={() => void toggleAiBell()}
            onDismissAiAlert={handleDismissAiAlert}
            onOpenAiMonitor={handleOpenAiMonitor}
          />
        ) : (
          <div className="expanded-surface" onClick={(e) => e.stopPropagation()}>
            <header className="island-header">
              <nav className="tab-strip" aria-label={t('Danh mục Axiom Island', 'Axiom Island Navigation')}>
                {(
                  [
                    { id: 'media', label: t('Nhạc', 'Media'), icon: Music },
                    {
                      id: 'ai',
                      label: 'AI',
                      icon: Bot,
                      count: unreadAiAlertsCount > 0 ? unreadAiAlertsCount : runningAiCount,
                      dot: runningAiCount > 0 || Boolean(activeAiAlert),
                    },
                    { id: 'notes', label: t('Ghi chú', 'Notes'), icon: BookOpen, count: notes.length },
                    { id: 'life', label: t('Đời sống', 'Life'), icon: Heart },
                    { id: 'system', label: t('Hệ thống', 'System'), icon: Cpu },
                    { id: 'timer', label: t('Tập trung', 'Focus'), icon: Clock, dot: timerRunning },
                    { id: 'shelf', label: t('Kệ tệp', 'Shelf'), icon: Upload, count: shelf.length },
                    { id: 'tools', label: t('Công cụ', 'Tools'), icon: Wrench },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-tab={tab.id}
                      className={`tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
                      onClick={() => {
                        playClick();
                        setActiveTab(tab.id);
                        if (tab.id === 'ai') {
                          void bridge.markAllAiAlertsRead();
                        }
                      }}
                    >
                      <Icon size={12} />
                      <span>{tab.label}</span>
                      {'dot' in tab && tab.dot && <span className="tab-dot" />}
                      {'count' in tab && tab.count > 0 && <span className="tab-count">{tab.count}</span>}
                    </button>
                  );
                })}
              </nav>

              <div className="header-actions">
                <button
                  type="button"
                  data-header-bell-btn="1"
                  className={`icon-chip ${!settings.aiBellEnabled ? 'is-bell-muted' : activeAiAlert ? 'is-bell-ringing' : ''}`}
                  title={
                    settings.aiBellEnabled
                      ? t('Chuông thông báo AI: ĐANG BẬT (Nhấn để tắt chuông)', 'AI Notification Bell: ON (Click to mute)')
                      : t('Chuông thông báo AI: ĐÃ TẮT (Nhấn để bật lại)', 'AI Notification Bell: MUTED (Click to unmute)')
                  }
                  onClick={() => void toggleAiBell()}
                >
                  {!settings.aiBellEnabled ? (
                    <BellOff size={12} />
                  ) : activeAiAlert ? (
                    <BellRing size={12} className="bell-ring-shake" />
                  ) : (
                    <Bell size={12} />
                  )}
                </button>
                <button
                  type="button"
                  data-zen-btn="1"
                  className={`icon-chip ${zenActive ? 'is-pinned' : ''}`}
                  title={t(
                    'Chế độ Thư giãn Zen (Giữ sáng + Không làm phiền + Tiếng mưa êm — không bật Tập trung)',
                    'Zen Mode (Keep Awake + DND + Soft Rain — does not start Focus Timer)',
                  )}
                  onClick={() => void toggleZenMode()}
                >
                  <Moon size={12} />
                </button>
                <button
                  type="button"
                  data-cmd-btn="1"
                  className="icon-chip"
                  title={t('Thanh lệnh nhanh (Ctrl+K)', 'Quick Command Bar (Ctrl+K)')}
                  onClick={() => {
                    playClick();
                    setCmdOpen(true);
                  }}
                >
                  <Search size={12} />
                </button>
                <button
                  type="button"
                  data-settings-btn="1"
                  className={`icon-chip ${activeTab === 'settings' ? 'is-pinned' : ''}`}
                  title={t('Cài đặt & Sao lưu', 'Settings & Backup')}
                  onClick={() => {
                    playClick();
                    setActiveTab(activeTab === 'settings' ? 'media' : 'settings');
                  }}
                >
                  <Settings size={12} />
                </button>
                <button
                  type="button"
                  className={`icon-chip ${pinned ? 'is-pinned' : ''}`}
                  title={
                    pinned
                      ? t('Đang ghim mở (không tự thu)', 'Pinned open (no auto-collapse)')
                      : t('Nhấn ra màn hình để tự thu gọn', 'Click outside to auto-collapse')
                  }
                  onClick={() => {
                    playClick();
                    setPinned((p) => !p);
                  }}
                >
                  {pinned ? <Pin size={12} /> : <PinOff size={12} />}
                </button>
                {displays.length > 1 && (
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Chuyển màn hình hiển thị', 'Switch Display')}
                    onClick={cycleDisplay}
                  >
                    <Monitor size={12} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-chip"
                  title={t('Thu gọn', 'Collapse')}
                  onClick={() => {
                    playClick();
                    setExpanded(false);
                  }}
                >
                  <ChevronUp size={14} />
                </button>
              </div>
            </header>

            {activeAiAlert && (
              <div className={`ai-expanded-toast status-${activeAiAlert.status}`}>
                <span className={`ai-bell-orb small tone-${activeAiAlert.status}`}>
                  {settings.aiBellEnabled ? (
                    <BellRing size={12} className="bell-ring-shake" />
                  ) : (
                    <BellOff size={12} className="accent-rose" />
                  )}
                </span>
                <div
                  className="ai-expanded-toast-body"
                  onClick={() => {
                    setActiveTab('ai');
                    void bridge.markAllAiAlertsRead();
                    handleDismissAiAlert();
                  }}
                >
                  <span className="ai-pill-agent-tag">{activeAiAlert.agentName}</span>
                  <strong className="ai-toast-title">{activeAiAlert.title}</strong>
                  <span className="ai-toast-msg">{activeAiAlert.message}</span>
                </div>
                <button
                  type="button"
                  className={`ai-bell-pill-btn ${settings.aiBellEnabled ? 'is-bell-on' : 'is-bell-muted'}`}
                  onClick={() => void toggleAiBell()}
                >
                  {settings.aiBellEnabled ? <BellOff size={11} /> : <Bell size={11} />}
                  <span>
                    {settings.aiBellEnabled ? t('Tắt chuông', 'Mute') : t('Bật chuông', 'Unmute')}
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-chip"
                  title={t('Đóng thông báo', 'Dismiss')}
                  onClick={handleDismissAiAlert}
                >
                  <X size={11} />
                </button>
              </div>
            )}

            <main className="island-body">
              {activeTab === 'ai' && (
                <AiMonitorPanel
                  bridge={bridge}
                  aiMonitor={aiMonitor}
                  settings={settings}
                  webhookPort={webhookPort}
                  onToggleBell={() => void toggleAiBell()}
                  onToggleMonitor={() => {
                    playClick();
                    void bridge.updateSettings({ aiMonitorEnabled: !settings.aiMonitorEnabled });
                  }}
                  onToggleFlash={() => {
                    playClick();
                    void bridge.updateSettings({ aiFlashEnabled: !settings.aiFlashEnabled });
                  }}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'media' && (
                <MediaPanel
                  bridge={bridge}
                  media={media}
                  livePositionSec={livePosSec}
                  lyrics={lyrics}
                  lyricLines={activeLyricLines}
                  activeLyricIndex={activeLyricIndex}
                  activeLyricText={activeLyricText}
                  nextLyricText={nextLyricText}
                  isIntroWait={isIntroWait}
                  lyricOffsetSec={lyricOffsetSec}
                  lyricVariantIndex={lyricVariantIdx}
                  onCycleLyricVariant={handleCycleLyricVariant}
                  onSyncToLine={handleSyncLyricToLine}
                  onAdjustLyricOffset={(delta) => applyLyricOffset(lyricOffsetSec + delta)}
                  onResetLyricOffset={() => applyLyricOffset(0)}
                  realFft={realFft}
                  onToggleRealFft={() => setRealFft((v) => !v)}
                  onFocusSource={handleFocusMediaSource}
                  accentPrimary={accentPalette.primary}
                  telemetry={telemetry}
                  audioOutputs={audioOutputs}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'notes' && (
                <NotebookPanel bridge={bridge} notes={notes} voiceMemos={voiceMemos} onPlayClick={playClick} />
              )}

              {activeTab === 'life' && (
                <LifePanel
                  bridge={bridge}
                  life={life}
                  subTab={lifeSubTab}
                  onSubTabChange={setLifeSubTab}
                  multiTimers={multiTimers}
                  onAddMultiTimer={(label, mins) => {
                    const sec = Math.max(10, Math.round(mins * 60));
                    setMultiTimers((prev) => [
                      ...prev,
                      { id: crypto.randomUUID(), label, totalSec: sec, remainingSec: sec, running: true },
                    ]);
                  }}
                  onToggleMultiTimer={(id) =>
                    setMultiTimers((prev) => prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t)))
                  }
                  onDeleteMultiTimer={(id) => setMultiTimers((prev) => prev.filter((t) => t.id !== id))}
                  breathingActive={breathingSecs > 0}
                  onStartBreathing={() => {
                    setExpanded(false);
                    setBreathingSecs(60);
                  }}
                  softbox={softbox}
                  onSoftboxChange={(next) => {
                    setSoftbox(next);
                    if (next.active && !softbox.active) setExpanded(false);
                  }}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'system' && (
                <SystemPanel
                  bridge={bridge}
                  telemetry={telemetry}
                  cpuHistory={cpuHistory}
                  ramHistory={ramHistory}
                  accentPalette={accentPalette}
                  weather={weather}
                  bluetooth={bluetooth}
                  zenActive={zenActive}
                  caffeineActive={caffeineActive}
                  pickedColor={pickedColor}
                  onToggleZen={() => void toggleZenMode()}
                  onPickColor={() => void handlePickColor()}
                  onCollapse={() => setExpanded(false)}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'timer' && (
                <FocusPanel
                  bridge={bridge}
                  timerDuration={timerDuration}
                  timerRemaining={timerRemaining}
                  timerRunning={timerRunning}
                  onSelectPreset={(sec) => {
                    setTimerDuration(sec);
                    setTimerRemaining(sec);
                    setTimerRunning(false);
                  }}
                  onToggleTimer={() => {
                    playClick();
                    if (timerRemaining === 0) setTimerRemaining(timerDuration);
                    setTimerRunning((p) => !p);
                  }}
                  onResetTimer={() => {
                    playClick();
                    setTimerRunning(false);
                    setTimerRemaining(timerDuration);
                  }}
                  ambientLevels={ambientLevels}
                  onAmbientChange={handleAmbientChange}
                  onStopAllAmbient={() => {
                    ambientSynth.stopAll();
                    setAmbientLevels({ rain: 0, fire: 0, brown: 0, cafe: 0 });
                  }}
                  meetings={meetings}
                  nowMs={nowMs}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'shelf' && (
                <ShelfPanel
                  bridge={bridge}
                  shelf={shelf}
                  lanShare={lanShare}
                  dragOver={dragOver}
                  onSmartConvertImage={(f, fmt) => void handleSmartConvertImage(f, fmt)}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'tools' && (
                <ToolsPanel
                  bridge={bridge}
                  subTab={toolsSubTab}
                  onSubTabChange={setToolsSubTab}
                  clipboardItems={clipboardItems}
                  activities={activities}
                  plugins={plugins}
                  micMuted={telemetry?.micMuted ?? null}
                  webhookPort={webhookPort}
                  onSimulateWebhook={handleSimulateWebhook}
                  onPlayClick={playClick}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsPanel
                  bridge={bridge}
                  settings={settings}
                  autoLaunch={autoLaunch}
                  onToggleAutoLaunch={async () => {
                    playClick();
                    setAutoLaunch(await bridge.setAutoLaunch(!autoLaunch));
                  }}
                  onPlayClick={playClick}
                />
              )}
            </main>

            <CommandPaletteModal
              open={cmdOpen}
              onClose={() => setCmdOpen(false)}
              onExecute={(preview) => void handleExecuteCommand(preview)}
            />
          </div>
        )}
      </div>
    </div>
    </I18nProvider>
  );
}
