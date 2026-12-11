import path from 'node:path';
import { app, globalShortcut, powerSaveBlocker, session } from 'electron';
import { resolveLanguage, tr } from '../shared/i18n';
import { IPC_CHANNELS } from '../shared/ipc';
import type {
  AppLanguage,
  BluetoothDeviceInfo,
  BrowserMediaSyncPayload,
  IslandSettings,
  IslandStateSnapshot,
  MediaTrackInfo,
  ResolvedLanguage,
} from '../shared/types';
import { registerIpcHandlers, type MainRuntimeState } from './ipcHandlers';
import {
  buildBaseTelemetry,
  CpuTelemetrySampler,
  createPlatformAdapter,
  emptyMediaTrack,
  type PlatformAdapter,
} from './platform';
import { ActivityQueueService } from './services/activityQueue';
import { LiveActivityWebhookServer } from './services/activityServer';
import { AiMonitorService } from './services/aiMonitorService';
import { CalendarService } from './services/calendarService';
import { ClipboardHistoryService } from './services/clipboardHistory';
import { DevToolsService } from './services/devToolsService';
import { FileShelfService } from './services/fileShelf';
import { LanShareService } from './services/lanShareService';
import { LifeActionsService } from './services/lifeActionsService';
import { LifeStoreService } from './services/lifeStore';
import { LyricsService } from './services/lyricsService';
import { NotebookService } from './services/notebookService';
import { PluginLoaderService } from './services/pluginLoader';
import { SettingsStore } from './services/settingsStore';
import { SmartDropService } from './services/smartDropService';
import { VoiceMemoService } from './services/voiceMemoService';
import { WeatherService } from './services/weatherService';
import { TrayManager } from './trayManager';
import { IslandWindowManager } from './windowManager';

// Allow crisp Web Audio "Ting-Ting" notification bell chimes even before first click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let adapter: PlatformAdapter;
let windowManager: IslandWindowManager;
let trayManager: TrayManager;
let settingsStore: SettingsStore;
let activityQueue: ActivityQueueService;
let aiMonitor: AiMonitorService;
let webhookServer: LiveActivityWebhookServer;
let fileShelf: FileShelfService;
let clipboardHistory: ClipboardHistoryService;
let notebookService: NotebookService;
let voiceMemoService: VoiceMemoService;
let lifeStore: LifeStoreService;
let lifeActions: LifeActionsService;
let weatherService: WeatherService;
let lyricsService: LyricsService;
let calendarService: CalendarService;
let devToolsService: DevToolsService;
let lanShareService: LanShareService;
let smartDropService: SmartDropService;
let pluginLoader: PluginLoaderService;
let cpuSampler: CpuTelemetrySampler;

const timers: NodeJS.Timeout[] = [];
let latestMedia: MediaTrackInfo = emptyMediaTrack();
let latestBluetooth: BluetoothDeviceInfo[] = [];
let knownBtIds = new Set<string>();
let btInitialized = false;
let caffeineBlockerId: number | null = null;
let runtime: MainRuntimeState;

function sendToRenderer(channel: string, payload: unknown): void {
  const win = windowManager?.browserWindow;
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function getAutoLaunchEnabled(): boolean {
  try {
    return app.getLoginItemSettings().openAtLogin;
  } catch {
    return false;
  }
}

function setAutoLaunchEnabled(enabled: boolean): boolean {
  try {
    app.setLoginItemSettings({ openAtLogin: enabled });
    return app.getLoginItemSettings().openAtLogin;
  } catch {
    return false;
  }
}

function isCaffeineActive(): boolean {
  return caffeineBlockerId !== null && powerSaveBlocker.isStarted(caffeineBlockerId);
}

function setCaffeine(enable: boolean): boolean {
  const cur = isCaffeineActive();
  if (enable && !cur) {
    caffeineBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (!enable && cur && caffeineBlockerId !== null) {
    powerSaveBlocker.stop(caffeineBlockerId);
    caffeineBlockerId = null;
  }
  const active = isCaffeineActive();
  sendToRenderer(IPC_CHANNELS.CAFFEINE_UPDATE, active);
  trayManager?.refresh();
  return active;
}

function currentLang(): ResolvedLanguage {
  return resolveLanguage(settingsStore?.get().language, app.getLocale());
}

function toggleCaffeine(): boolean {
  const active = setCaffeine(!isCaffeineActive());
  const l = currentLang();
  activityQueue.push({
    id: 'caffeine-status',
    title: active
      ? tr(l, 'Chế độ Giữ sáng màn hình: BẬT', 'Keep Awake (Caffeine): ON')
      : tr(l, 'Chế độ Giữ sáng màn hình: TẮT', 'Keep Awake (Caffeine): OFF'),
    subtitle: active
      ? tr(l, 'Đã chặn tắt màn hình tự động', 'Display sleep prevented')
      : tr(l, 'Đã khôi phục chế độ nghỉ mặc định', 'Default sleep settings restored'),
    source: tr(l, 'Nguồn', 'Power'),
    severity: active ? 'warning' : 'info',
    priority: 65,
    ttlMs: 3500,
  });
  return active;
}

function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  const toggleAccel = settingsStore.get().toggleShortcut || 'CommandOrControl+Shift+Space';
  try {
    globalShortcut.register(toggleAccel, () => {
      sendToRenderer(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, null);
    });
  } catch {
    globalShortcut.register('CommandOrControl+Shift+Space', () => {
      sendToRenderer(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, null);
    });
  }
  globalShortcut.register('CommandOrControl+Shift+I', () => {
    windowManager.toggleVisibility();
  });
}

function applySettingsSideEffects(settings: IslandSettings): void {
  windowManager.setPosition(settings.position);
  windowManager.setHoverToPeek(settings.hoverToPeek);
  aiMonitor?.setMonitoringEnabled(settings.aiMonitorEnabled);
  if (!settings.autoHideFullscreen) {
    windowManager.setFullscreenHidden(false);
  }
  registerShortcuts();
  trayManager?.refresh();
}

async function pollTelemetry(): Promise<void> {
  const [battery, volume, micMuted, brightness, network] = await Promise.all([
    adapter.getBattery(),
    adapter.getVolume(),
    adapter.getMicMuted(),
    adapter.getBrightness(),
    adapter.getNetworkSpeed(),
  ]);
  runtime.volume = volume;
  runtime.micMuted = micMuted;
  runtime.brightness = brightness;
  runtime.telemetry = buildBaseTelemetry(
    adapter.platform,
    cpuSampler,
    battery,
    volume,
    micMuted,
    brightness,
    network,
  );
  sendToRenderer(IPC_CHANNELS.TELEMETRY_UPDATE, runtime.telemetry);
}

let lastFallbackArtKey = '';
let lastFallbackArtUrl: string | undefined = undefined;
let lastPosAnchor: { posSec: number; tsMs: number } | null = null;
let lastBrowserSyncTs = 0;
let lastBrowserVideoId = '';
let lastBrowserCaptionsLoadedFor = '';
let lastBrowserLiveCaption = '__INIT__';

function handleBrowserMediaSync(payload: BrowserMediaSyncPayload): void {
  const now = Date.now();
  lastBrowserSyncTs = now;

  const ytKey = `yt:${payload.videoId || payload.title}`;
  const videoChanged = payload.videoId !== lastBrowserVideoId;
  if (videoChanged) {
    lastBrowserVideoId = payload.videoId;
    lastBrowserCaptionsLoadedFor = '';
    lastBrowserLiveCaption = '__INIT__';
  }

  const next: MediaTrackInfo = {
    title: payload.title.trim(),
    artist: (payload.artist || '').trim(),
    album: 'YouTube',
    sourceApp: payload.sourceApp || 'Chrome',
    artworkUrl:
      payload.artworkUrl ||
      (payload.videoId ? `https://i.ytimg.com/vi/${payload.videoId}/hqdefault.jpg` : latestMedia.artworkUrl),
    positionSec: Number(payload.positionSec.toFixed(2)),
    durationSec:
      typeof payload.durationSec === 'number' && payload.durationSec > 1
        ? Number(payload.durationSec.toFixed(1))
        : undefined,
    playbackRate:
      typeof payload.playbackRate === 'number' && payload.playbackRate > 0.2
        ? payload.playbackRate
        : 1,
    state: payload.state === 'playing' ? 'playing' : 'paused',
    updatedAt: now,
  };

  const trackChanged =
    next.title !== latestMedia.title ||
    next.artist !== latestMedia.artist ||
    next.sourceApp !== latestMedia.sourceApp;
  const stateChanged = next.state !== latestMedia.state;
  const rateChanged = (next.playbackRate ?? 1) !== (latestMedia.playbackRate ?? 1);

  let posJumped = false;
  if (!lastPosAnchor || trackChanged || stateChanged || rateChanged || videoChanged) {
    posJumped = true;
  } else {
    const rate = latestMedia.playbackRate ?? 1;
    const expected =
      latestMedia.state === 'playing'
        ? lastPosAnchor.posSec + ((now - lastPosAnchor.tsMs) / 1000) * rate
        : lastPosAnchor.posSec;
    if (Math.abs((next.positionSec ?? 0) - expected) >= 0.45) {
      posJumped = true;
    }
  }

  if (posJumped && typeof next.positionSec === 'number') {
    lastPosAnchor = { posSec: next.positionSec, tsMs: now };
  }

  const shouldEmit =
    videoChanged ||
    trackChanged ||
    stateChanged ||
    rateChanged ||
    posJumped ||
    next.artworkUrl !== latestMedia.artworkUrl;

  latestMedia = next;
  if (shouldEmit) {
    sendToRenderer(IPC_CHANNELS.MEDIA_UPDATE, latestMedia);
  }

  if (Array.isArray(payload.lines) && payload.lines.length >= 2) {
    if (lastBrowserCaptionsLoadedFor !== ytKey) {
      lastBrowserCaptionsLoadedFor = ytKey;
      lyricsService.setExternalSyncedLyrics(ytKey, payload.lines, next.durationSec);
    }
  } else if (typeof payload.liveCaption === 'string' && lastBrowserCaptionsLoadedFor !== ytKey) {
    if (payload.liveCaption !== lastBrowserLiveCaption) {
      lastBrowserLiveCaption = payload.liveCaption;
      lyricsService.setExternalLiveCaption(ytKey, payload.positionSec, payload.liveCaption);
    }
  } else if (videoChanged || trackChanged) {
    lyricsService.clearExternalOverride();
    void lyricsService.syncForTrack(latestMedia);
  }
}

async function pollMedia(): Promise<void> {
  // Yield to exact live browser extension sync while active
  if (Date.now() - lastBrowserSyncTs < 4500) {
    return;
  }
  if (lastBrowserVideoId) {
    lastBrowserVideoId = '';
    lastBrowserCaptionsLoadedFor = '';
    lyricsService.clearExternalOverride();
  }
  const next = await adapter.getMediaTrack();
  const trackKey = `${next.title}|${next.artist}|${next.sourceApp}`;
  if (!next.artworkUrl && next.title && trackKey === lastFallbackArtKey && lastFallbackArtUrl) {
    next.artworkUrl = lastFallbackArtUrl;
  }

  const trackChanged =
    next.title !== latestMedia.title ||
    next.artist !== latestMedia.artist ||
    next.sourceApp !== latestMedia.sourceApp;

  const stateChanged = next.state !== latestMedia.state;
  const rateChanged = (next.playbackRate ?? 1) !== (latestMedia.playbackRate ?? 1);

  let posJumped = false;
  if (typeof next.positionSec === 'number') {
    if (!lastPosAnchor || trackChanged || stateChanged || rateChanged) {
      posJumped = true;
    } else {
      const rate = latestMedia.playbackRate ?? 1;
      const expected =
        latestMedia.state === 'playing'
          ? lastPosAnchor.posSec + ((Date.now() - lastPosAnchor.tsMs) / 1000) * rate
          : lastPosAnchor.posSec;
      if (Math.abs(next.positionSec - expected) >= 0.55) {
        posJumped = true;
      }
    }
  } else if (lastPosAnchor && (trackChanged || next.state === 'unavailable')) {
    lastPosAnchor = null;
  }

  const changed =
    trackChanged ||
    stateChanged ||
    rateChanged ||
    next.artworkUrl !== latestMedia.artworkUrl ||
    next.durationSec !== latestMedia.durationSec ||
    posJumped;

  if (posJumped && typeof next.positionSec === 'number') {
    lastPosAnchor = { posSec: next.positionSec, tsMs: Date.now() };
  }

  latestMedia = next;
  if (changed) {
    sendToRenderer(IPC_CHANNELS.MEDIA_UPDATE, latestMedia);
    if (trackChanged || next.state === 'unavailable') {
      void lyricsService.syncForTrack(latestMedia);
    }
    if (!next.artworkUrl && next.title && next.state !== 'unavailable' && trackKey !== lastFallbackArtKey) {
      lastFallbackArtKey = trackKey;
      lastFallbackArtUrl = undefined;
      void lyricsService.fetchFallbackArtwork(next).then((url) => {
        if (!url) return;
        lastFallbackArtUrl = url;
        if (`${latestMedia.title}|${latestMedia.artist}|${latestMedia.sourceApp}` === trackKey && !latestMedia.artworkUrl) {
          latestMedia = { ...latestMedia, artworkUrl: url };
          sendToRenderer(IPC_CHANNELS.MEDIA_UPDATE, latestMedia);
        }
      });
    }
  }
}

async function pollDevices(): Promise<void> {
  const [outputs, btDevices] = await Promise.all([
    adapter.listAudioOutputs(),
    adapter.getBluetoothDevices(),
  ]);
  runtime.outputs = outputs;
  sendToRenderer(IPC_CHANNELS.AUDIO_OUTPUTS_UPDATE, runtime.outputs);

  const nextIds = new Set(btDevices.map((d) => d.id));
  if (btInitialized) {
    const l = currentLang();
    for (const dev of btDevices) {
      if (!knownBtIds.has(dev.id)) {
        activityQueue.push({
          id: `bt-${dev.id}`,
          title: tr(l, `Đã kết nối ${dev.name}`, `Connected ${dev.name}`),
          subtitle:
            dev.batteryPercent !== null
              ? tr(l, `Bluetooth • Pin ${dev.batteryPercent}%`, `Bluetooth • Battery ${dev.batteryPercent}%`)
              : tr(l, 'Thiết bị Bluetooth đang hoạt động', 'Bluetooth device active'),
          source: 'Bluetooth',
          severity: 'accent',
          progress: dev.batteryPercent ?? undefined,
          priority: 82,
          ttlMs: 6500,
        });
      }
    }
  }
  knownBtIds = nextIds;
  btInitialized = true;
  latestBluetooth = btDevices;
  sendToRenderer(IPC_CHANNELS.BLUETOOTH_UPDATE, latestBluetooth);
}

async function pollFullscreen(): Promise<void> {
  if (!settingsStore.get().autoHideFullscreen) {
    windowManager.setFullscreenHidden(false);
    return;
  }
  windowManager.setFullscreenHidden(await adapter.isFullscreenAppActive());
}

async function bootstrap(): Promise<void> {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media' || permission === 'clipboard-read');
  });

  adapter = createPlatformAdapter();
  cpuSampler = new CpuTelemetrySampler();
  settingsStore = new SettingsStore();
  activityQueue = new ActivityQueueService();
  fileShelf = new FileShelfService();
  clipboardHistory = new ClipboardHistoryService();
  notebookService = new NotebookService();
  voiceMemoService = new VoiceMemoService();
  lifeStore = new LifeStoreService();
  lifeActions = new LifeActionsService();
  weatherService = new WeatherService();
  lyricsService = new LyricsService();
  calendarService = new CalendarService();
  devToolsService = new DevToolsService();
  lanShareService = new LanShareService();
  smartDropService = new SmartDropService();
  pluginLoader = new PluginLoaderService();
  aiMonitor = new AiMonitorService(currentLang);
  webhookServer = new LiveActivityWebhookServer(activityQueue, aiMonitor);
  webhookServer.onMediaSync(handleBrowserMediaSync);
  webhookServer.setBellHooks(
    () => settingsStore.get().aiBellEnabled,
    async (enabled: boolean) => {
      const next = await settingsStore.update({ aiBellEnabled: enabled });
      trayManager?.refresh();
      return next.aiBellEnabled;
    },
  );
  windowManager = new IslandWindowManager(adapter);

  const [initialSettings] = await Promise.all([
    settingsStore.load(),
    adapter.init(),
    notebookService.load(),
    voiceMemoService.load(),
    lifeStore.load(),
    calendarService.load(),
    pluginLoader.reload(),
  ]);

  windowManager.setPosition(initialSettings.position);
  windowManager.setHoverToPeek(initialSettings.hoverToPeek);
  aiMonitor.setMonitoringEnabled(initialSettings.aiMonitorEnabled);
  activityQueue.start();
  aiMonitor.start();
  clipboardHistory.start();

  runtime = {
    telemetry: buildBaseTelemetry(
      adapter.platform,
      cpuSampler,
      { hasBattery: false, percent: 100, charging: true },
      { percent: null, muted: false },
      null,
      null,
      { rxBytesPerSec: 0, txBytesPerSec: 0 },
    ),
    volume: { percent: null, muted: false },
    micMuted: null,
    brightness: null,
    outputs: [],
  };

  // Wire push streams from services -> renderer
  activityQueue.subscribe((list) => sendToRenderer(IPC_CHANNELS.ACTIVITIES_UPDATE, list));
  fileShelf.subscribe((list) => sendToRenderer(IPC_CHANNELS.SHELF_UPDATE, list));
  clipboardHistory.subscribe((list) => sendToRenderer(IPC_CHANNELS.CLIPBOARD_UPDATE, list));
  notebookService.subscribe((list) => sendToRenderer(IPC_CHANNELS.NOTES_UPDATE_EVENT, list));
  voiceMemoService.subscribe((list) => sendToRenderer(IPC_CHANNELS.VOICE_MEMOS_UPDATE, list));
  lifeStore.subscribe((next) => sendToRenderer(IPC_CHANNELS.LIFE_UPDATE_EVENT, next));
  weatherService.subscribe((w) => sendToRenderer(IPC_CHANNELS.WEATHER_UPDATE, w));
  lyricsService.subscribe((l) => sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, l));
  calendarService.subscribe((m) => sendToRenderer(IPC_CHANNELS.MEETINGS_UPDATE, m));
  lanShareService.subscribe((s) => sendToRenderer(IPC_CHANNELS.LAN_SHARE_UPDATE, s));
  pluginLoader.subscribe((p) => sendToRenderer(IPC_CHANNELS.PLUGINS_UPDATE, p));
  settingsStore.subscribe((s) => sendToRenderer(IPC_CHANNELS.SETTINGS_UPDATE_EVENT, s));
  aiMonitor.subscribe((snap) => sendToRenderer(IPC_CHANNELS.AI_MONITOR_UPDATE, snap));
  aiMonitor.onAlertTriggered((alert) => {
    // Ensure island is visible so the user sees the flashing AI alert
    if (windowManager.browserWindow && !windowManager.browserWindow.isDestroyed()) {
      if (!windowManager.browserWindow.isVisible()) {
        windowManager.browserWindow.showInactive();
      }
    }
    sendToRenderer(IPC_CHANNELS.AI_ALERT_TRIGGERED, alert);
  });

  lanShareService.onPhoneUpload((savedPath) => {
    const l = currentLang();
    void fileShelf.addPaths([savedPath]);
    activityQueue.push({
      id: `phone-drop-${Date.now()}`,
      title: tr(l, 'Đã nhận tệp từ điện thoại', 'File received from phone'),
      subtitle: path.basename(savedPath),
      source: tr(l, 'Truyền LAN', 'LAN Drop'),
      severity: 'success',
      priority: 92,
      ttlMs: 7000,
    });
  });

  trayManager = new TrayManager({
    windowManager,
    settingsStore,
    activityQueue,
    aiMonitor,
    webhookServer,
    sendToRenderer,
    isCaffeineActive,
    toggleCaffeine,
    getAutoLaunchEnabled,
    setAutoLaunchEnabled,
    setLanguage: async (language: AppLanguage) => {
      const next = await settingsStore.update({ language });
      applySettingsSideEffects(next);
      void weatherService.refresh(next.weatherCity, resolveLanguage(next.language, app.getLocale()));
    },
    toggleAiBell: async () => {
      const cur = settingsStore.get().aiBellEnabled;
      const next = await settingsStore.update({ aiBellEnabled: !cur });
      applySettingsSideEffects(next);
    },
    toggleAiMonitor: async () => {
      const cur = settingsStore.get().aiMonitorEnabled;
      const next = await settingsStore.update({ aiMonitorEnabled: !cur });
      applySettingsSideEffects(next);
    },
  });

  windowManager.subscribeDisplays((list) => {
    sendToRenderer(IPC_CHANNELS.DISPLAYS_UPDATE, list);
    trayManager.refresh();
  });
  windowManager.onOutsideClickCollapse(() => sendToRenderer(IPC_CHANNELS.COLLAPSE_ISLAND, null));
  windowManager.onPeekOpen(() => sendToRenderer(IPC_CHANNELS.PEEK_OPEN, null));

  registerIpcHandlers({
    adapter,
    windowManager,
    settingsStore,
    activityQueue,
    aiMonitor,
    fileShelf,
    clipboardHistory,
    notebookService,
    voiceMemoService,
    lifeStore,
    lifeActions,
    weatherService,
    lyricsService,
    calendarService,
    devToolsService,
    lanShareService,
    smartDropService,
    pluginLoader,
    runtime,
    getLatestMedia: () => latestMedia,
    getInitialSnapshot: (): IslandStateSnapshot => {
      const snapMedia =
        latestMedia.state === 'playing' && typeof latestMedia.positionSec === 'number'
          ? {
              ...latestMedia,
              positionSec: Math.min(
                latestMedia.durationSec ?? Number.POSITIVE_INFINITY,
                Number(
                  (
                    latestMedia.positionSec +
                    ((Date.now() - latestMedia.updatedAt) / 1000) * (latestMedia.playbackRate ?? 1)
                  ).toFixed(2),
                ),
              ),
              updatedAt: Date.now(),
            }
          : latestMedia;
      return {
        platform: adapter.platform,
        systemLocale: app.getLocale(),
        telemetry: runtime.telemetry,
        media: snapMedia,
        lyrics: lyricsService.get(),
        audioOutputs: runtime.outputs,
        bluetooth: latestBluetooth,
        weather: weatherService.get(),
        meetings: calendarService.list(),
        notes: notebookService.list(),
        voiceMemos: voiceMemoService.list(),
        life: lifeStore.get(),
        activities: activityQueue.list(),
        shelf: fileShelf.list(),
        clipboard: clipboardHistory.list(),
        displays: windowManager.getDisplays(),
        plugins: pluginLoader.list(),
        lanShare: lanShareService.get(),
        settings: settingsStore.get(),
        aiMonitor: aiMonitor.getSnapshot(),
        caffeineActive: isCaffeineActive(),
        webhookPort: webhookServer.port,
        autoLaunch: getAutoLaunchEnabled(),
      };
    },
    sendToRenderer,
    pollMedia,
    refreshTray: () => trayManager.refresh(),
    applySettingsSideEffects,
    setAutoLaunchEnabled,
    toggleCaffeine,
    setCaffeine,
  });

  windowManager.create();
  trayManager.create();
  registerShortcuts();

  const webhookPort = await webhookServer.start();
  await windowManager.ensureNativeChromeStripped();
  trayManager.refresh();

  console.log(
    `[Axiom Island v${app.getVersion()}] Đang chạy trên ${adapter.platform} | Webhook :${webhookPort} | Phím tắt: ${initialSettings.toggleShortcut}`,
  );

  const bootLang = currentLang();
  activityQueue.push({
    title: tr(
      bootLang,
      `Axiom Island v${app.getVersion()} sẵn sàng`,
      `Axiom Island v${app.getVersion()} ready`,
    ),
    subtitle: tr(
      bootLang,
      'Tiện ích • VietQR • Âm lịch • Ghi chú • Thư giãn',
      'Utilities • VietQR • Lunar • Notes • Zen',
    ),
    source: tr(bootLang, 'Hệ thống', 'System'),
    severity: 'accent',
    priority: 70,
    ttlMs: 5500,
  });

  void pollTelemetry();
  void pollMedia();
  void pollDevices();
  void weatherService.refresh(initialSettings.weatherCity, bootLang);
  if (initialSettings.calendarIcsUrl) {
    void calendarService.syncIcs(initialSettings.calendarIcsUrl);
  }

  timers.push(
    setInterval(() => void pollTelemetry(), 1500),
    setInterval(() => void pollMedia(), 1000),
    setInterval(() => void pollDevices(), 14_000),
    setInterval(() => void pollFullscreen(), 1400),
    setInterval(() => {
      const s = settingsStore.get();
      void weatherService.refresh(s.weatherCity, currentLang());
      if (s.calendarIcsUrl) void calendarService.syncIcs(s.calendarIcsUrl);
    }, 15 * 60 * 1000),
  );
}

let isQuitting = false;
function cleanupSync(): void {
  if (isQuitting) return;
  isQuitting = true;
  globalShortcut.unregisterAll();
  for (const t of timers) clearInterval(t);
  timers.length = 0;
  if (caffeineBlockerId !== null && powerSaveBlocker.isStarted(caffeineBlockerId)) {
    powerSaveBlocker.stop(caffeineBlockerId);
  }
  activityQueue?.stop();
  aiMonitor?.stop();
  clipboardHistory?.stop();
  void lanShareService?.stop();
  void webhookServer?.stop();
  void adapter?.dispose();
  windowManager?.dispose();
}

process.on('SIGINT', () => {
  cleanupSync();
  app.quit();
});
process.on('SIGTERM', () => {
  cleanupSync();
  app.quit();
});

app.whenReady().then(() => void bootstrap());
app.on('second-instance', () => sendToRenderer(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, null));
app.on('window-all-closed', () => {
  // Keep alive in system tray across all OSes
});
app.on('before-quit', () => cleanupSync());
