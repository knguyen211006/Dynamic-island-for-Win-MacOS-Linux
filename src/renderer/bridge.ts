import type { IslandBridgeApi } from '../preload';
import { DEFAULT_LIFE_DATA, DEFAULT_SETTINGS } from '../shared/defaults';
import type {
  ActivityPayloadInput,
  AiAlertEvent,
  AiMonitorSnapshot,
  CalendarMeeting,
  ClipboardItem,
  DisplayDescriptor,
  IslandSettings,
  IslandStateSnapshot,
  LifeDataState,
  LiveActivity,
  MediaTrackInfo,
  NotebookEntry,
  ShelfFileItem,
  SystemTelemetry,
  VoiceMemoEntry,
} from '../shared/types';

function createFallbackBridge(): IslandBridgeApi {
  let volume = 68;
  let muted = false;
  let micMuted = false;
  let brightness: number | null = 80;
  let autoLaunch = false;
  let caffeine = false;
  let settings: IslandSettings = { ...DEFAULT_SETTINGS };
  let life: LifeDataState = structuredClone(DEFAULT_LIFE_DATA);
  let mediaState: MediaTrackInfo = {
    title: 'Midnight Telemetry (Preview)',
    artist: 'Axiom Synth Engine',
    album: 'Axiom Island v1.1',
    sourceApp: 'Preview',
    state: 'playing',
    updatedAt: Date.now(),
  };
  let notes: NotebookEntry[] = [];
  let voiceMemos: VoiceMemoEntry[] = [];
  let meetings: CalendarMeeting[] = [];
  let activities: LiveActivity[] = [];
  let aiMonitor: AiMonitorSnapshot = {
    monitoringEnabled: true,
    agents: [],
    alerts: [],
    activeAlert: null,
    totalRequests: 0,
    lastScanAt: Date.now(),
  };
  let shelf: ShelfFileItem[] = [];
  let clipboardItems: ClipboardItem[] = [];
  const displays: DisplayDescriptor[] = [
    {
      id: 1,
      label: 'Primary Display',
      width: 1920,
      height: 1080,
      scaleFactor: 1,
      isPrimary: true,
      isActive: true,
    },
  ];

  const makeTelemetry = (): SystemTelemetry => ({
    platform: 'win32',
    arch: 'x64',
    hostname: 'preview-host',
    cpuPercent: 20,
    coreLoads: [16, 22, 14, 28, 19, 15, 24, 18],
    memoryUsedGb: 7.4,
    memoryTotalGb: 16,
    memoryPercent: 46,
    uptimeSeconds: 18420,
    battery: { hasBattery: true, percent: 87, charging: true },
    volumePercent: volume,
    muted,
    micMuted,
    brightnessPercent: brightness,
    netRxBytesPerSec: 120_000,
    netTxBytesPerSec: 32_000,
    timestamp: Date.now(),
  });

  return {
    getInitialState: async (): Promise<IslandStateSnapshot> => ({
      platform: 'win32',
      systemLocale: typeof navigator !== 'undefined' ? navigator.language || 'vi-VN' : 'vi-VN',
      telemetry: makeTelemetry(),
      media: mediaState,
      lyrics: null,
      audioOutputs: [{ id: 'default', name: 'System Speakers', isDefault: true }],
      bluetooth: [],
      weather: {
        city: 'Ho Chi Minh City',
        tempC: 30,
        condition: 'Partly Cloudy',
        code: 2,
        humidity: 70,
        rainAlert: false,
        updatedAt: Date.now(),
      },
      meetings,
      notes,
      voiceMemos,
      life,
      activities,
      shelf,
      clipboard: clipboardItems,
      displays,
      plugins: [],
      lanShare: null,
      settings,
      aiMonitor,
      caffeineActive: caffeine,
      webhookPort: 47821,
      autoLaunch,
    }),
    sendMediaCommand: async () => true,
    focusMediaSource: async () => false,
    refreshLyrics: async () => null,
    setVolume: async (p) => {
      volume = p;
      return { percent: volume, muted };
    },
    toggleMute: async () => {
      muted = !muted;
      return { percent: volume, muted };
    },
    toggleMicMute: async () => {
      micMuted = !micMuted;
      return micMuted;
    },
    setBrightness: async (p) => {
      brightness = p;
      return brightness;
    },
    listAudioOutputs: async () => [{ id: 'default', name: 'System Speakers', isDefault: true }],
    setAudioOutput: async () => [{ id: 'default', name: 'System Speakers', isDefault: true }],
    runQuickAction: async () => true,
    setAutoLaunch: async (e) => {
      autoLaunch = e;
      return autoLaunch;
    },
    toggleCaffeine: async () => {
      caffeine = !caffeine;
      return caffeine;
    },
    setCaffeine: async (enable) => {
      caffeine = enable;
      return caffeine;
    },
    readClipboardText: async () => '',
    runOcrClipboard: async () => '',
    runOcrFile: async () => '',
    openExternalUrl: async () => true,
    addShelfPaths: async () => shelf,
    pickShelfFiles: async () => shelf,
    openShelfFile: async () => true,
    revealShelfFile: async () => true,
    removeShelfFile: async () => shelf,
    clearShelf: async () => {
      shelf = [];
      return shelf;
    },
    zipShelfFiles: async () => null,
    readImageDataUrl: async () => null,
    saveProcessedImage: async () => null,
    startLanShare: async () => null,
    stopLanShare: async () => true,
    createNote: async (p) => {
      const n: NotebookEntry = {
        id: crypto.randomUUID(),
        title: p?.title || 'Untitled Note',
        content: p?.content || '',
        pinned: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      notes = [n, ...notes];
      return n;
    },
    updateNote: async (p) => {
      notes = notes.map((n) =>
        n.id === p.id
          ? { ...n, title: p.title ?? n.title, content: p.content ?? n.content, updatedAt: Date.now() }
          : n,
      );
      return notes;
    },
    toggleNotePin: async (id) => {
      notes = notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n));
      return notes;
    },
    deleteNote: async (id) => {
      notes = notes.filter((n) => n.id !== id);
      return notes;
    },
    exportNoteMarkdown: async () => true,
    saveVoiceMemo: async (p) => {
      const m: VoiceMemoEntry = {
        id: crypto.randomUUID(),
        title: p.title,
        filePath: '',
        durationSec: p.durationSec,
        createdAt: Date.now(),
      };
      voiceMemos = [m, ...voiceMemos];
      return m;
    },
    readVoiceMemo: async () => null,
    deleteVoiceMemo: async (id) => {
      voiceMemos = voiceMemos.filter((m) => m.id !== id);
      return voiceMemos;
    },
    revealVoiceMemo: async () => true,
    updateLife: async (patch) => {
      life = { ...life, ...patch };
      return life;
    },
    generateQr: async () => '',
    translateText: async (p) => ({ translated: p.text, detectedSource: p.from }),
    triggerSmartHome: async () => ({ ok: true, status: 200 }),
    pickLifePhoto: async () => null,
    copyClipboardItem: async () => true,
    toggleClipboardPin: async () => clipboardItems,
    removeClipboardItem: async () => clipboardItems,
    clearClipboardHistory: async () => {
      clipboardItems = [];
      return clipboardItems;
    },
    addMeeting: async () => meetings,
    removeMeeting: async () => meetings,
    refreshCalendar: async () => meetings,
    refreshWeather: async () => null,
    listListeningPorts: async () => [],
    killPid: async () => false,
    listDockerContainers: async () => [],
    dockerAction: async () => false,
    reloadPlugins: async () => [],
    runPlugin: async () => true,
    openPluginsFolder: async () => true,
    updateSettings: async (patch) => {
      settings = { ...settings, ...patch };
      return settings;
    },
    exportSettingsJson: async () => true,
    importSettingsJson: async () => true,
    refreshAiMonitor: async () => aiMonitor,
    triggerTestAiRequest: async () => {
      const now = Date.now();
      const alert: AiAlertEvent = {
        id: crypto.randomUUID(),
        agentId: 'webhook-preview',
        agentName: 'Axiom AI Monitor',
        title: 'Ting-Ting! Incoming AI Request',
        message: 'Preview AI request alert',
        status: 'waiting',
        severity: 'warning',
        source: 'webhook',
        progress: 100,
        sound: true,
        flash: true,
        createdAt: now,
        expiresAt: now + 10_000,
        read: false,
      };
      const agent = {
        id: 'webhook-preview',
        name: 'Axiom AI Monitor',
        category: 'webhook' as const,
        status: 'waiting' as const,
        source: 'webhook' as const,
        requestCount: 1,
        startedAt: now,
        updatedAt: now,
      };
      aiMonitor = {
        ...aiMonitor,
        agents: [agent],
        alerts: [alert, ...aiMonitor.alerts],
        activeAlert: alert,
        totalRequests: aiMonitor.totalRequests + 1,
      };
      return { agent, alert };
    },
    dismissAiAlert: async (id) => {
      aiMonitor = {
        ...aiMonitor,
        alerts: aiMonitor.alerts.filter((a) => a.id !== id),
        activeAlert: aiMonitor.activeAlert?.id === id ? null : aiMonitor.activeAlert,
      };
      return aiMonitor;
    },
    dismissActiveAiAlert: async () => {
      aiMonitor = { ...aiMonitor, activeAlert: null };
      return true;
    },
    clearAiAlerts: async () => {
      aiMonitor = { ...aiMonitor, alerts: [], activeAlert: null };
      return aiMonitor;
    },
    markAllAiAlertsRead: async () => {
      aiMonitor = {
        ...aiMonitor,
        alerts: aiMonitor.alerts.map((a) => ({ ...a, read: true })),
      };
      return aiMonitor;
    },
    removeAiAgent: async (id) => {
      aiMonitor = {
        ...aiMonitor,
        agents: aiMonitor.agents.filter((a) => a.id !== id),
      };
      return aiMonitor;
    },
    pushActivity: async (input: ActivityPayloadInput) => {
      const next: LiveActivity = {
        id: input.id || crypto.randomUUID(),
        title: input.title,
        subtitle: input.subtitle,
        source: input.source || 'Local',
        severity: input.severity || 'info',
        progress: input.progress,
        priority: input.priority ?? 50,
        createdAt: Date.now(),
      };
      activities = [next, ...activities];
      return next;
    },
    dismissActivity: async () => true,
    selectDisplay: async () => displays,
    setPointerPassthrough: () => undefined,
    setExpandedState: () => undefined,
    setBlurSuppressed: () => undefined,
    reportIslandBounds: () => undefined,
    copyToClipboard: async (text) => {
      await navigator.clipboard?.writeText(text).catch(() => undefined);
      return true;
    },
    startNativeDrag: () => undefined,
    getPathForFile: (file) => file.name,

    onTelemetry: () => () => undefined,
    onMedia: () => () => undefined,
    onLyrics: () => () => undefined,
    onAudioOutputs: () => () => undefined,
    onBluetooth: () => () => undefined,
    onWeather: () => () => undefined,
    onMeetings: () => () => undefined,
    onNotes: () => () => undefined,
    onVoiceMemos: () => () => undefined,
    onLife: () => () => undefined,
    onActivities: () => () => undefined,
    onShelf: () => () => undefined,
    onClipboard: () => () => undefined,
    onLanShare: () => () => undefined,
    onPlugins: () => () => undefined,
    onSettings: () => () => undefined,
    onAiMonitor: () => () => undefined,
    onAiAlertTriggered: () => () => undefined,
    onCaffeine: () => () => undefined,
    onDisplays: () => () => undefined,
    onToggleExpandShortcut: () => () => undefined,
    onCollapseIsland: () => () => undefined,
    onPeekOpen: () => () => undefined,
  };
}

let cachedBridge: IslandBridgeApi | null = null;

export function getIslandBridge(): IslandBridgeApi {
  if (!cachedBridge) {
    cachedBridge = window.axiomIsland ?? createFallbackBridge();
  }
  return cachedBridge;
}
