import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';
import type {
  ActivityPayloadInput,
  AiAgentSession,
  AiAlertEvent,
  AiMonitorSnapshot,
  AudioOutputDevice,
  BluetoothDeviceInfo,
  BookmarkFolder,
  BookmarkItem,
  CalendarMeeting,
  ClipboardCategory,
  ClipboardItem,
  CompanionStatus,
  DisplayDescriptor,
  DockerContainerInfo,
  IslandRect,
  IslandSettings,
  IslandStateSnapshot,
  LanShareSession,
  LifeDataState,
  ListeningPortInfo,
  LiveActivity,
  LyricsPayload,
  MediaControlCommand,
  MediaTrackInfo,
  NotebookEntry,
  PdfToolResult,
  PluginDefinition,
  QuickSystemAction,
  ScreenSourceInfo,
  ShelfFileItem,
  SmartHomeTile,
  SystemTelemetry,
  VoiceMemoEntry,
  WeatherInfo,
} from '../shared/types';

export interface IslandBridgeApi {
  getInitialState: () => Promise<IslandStateSnapshot>;
  sendMediaCommand: (command: MediaControlCommand) => Promise<boolean>;
  focusMediaSource: () => Promise<boolean>;
  refreshLyrics: () => Promise<LyricsPayload | null>;
  setVolume: (percent: number) => Promise<{ percent: number | null; muted: boolean }>;
  toggleMute: () => Promise<{ percent: number | null; muted: boolean }>;
  toggleMicMute: () => Promise<boolean | null>;
  setBrightness: (percent: number) => Promise<number | null>;
  listAudioOutputs: () => Promise<AudioOutputDevice[]>;
  setAudioOutput: (deviceId: string) => Promise<AudioOutputDevice[]>;
  runQuickAction: (action: QuickSystemAction) => Promise<boolean>;
  setAutoLaunch: (enabled: boolean) => Promise<boolean>;
  toggleCaffeine: () => Promise<boolean>;
  setCaffeine: (enable: boolean) => Promise<boolean>;
  readClipboardText: () => Promise<string>;
  runOcrClipboard: () => Promise<string>;
  runOcrFile: (filePath: string) => Promise<string>;
  openExternalUrl: (url: string) => Promise<boolean>;

  addShelfPaths: (paths: string[]) => Promise<ShelfFileItem[]>;
  pickShelfFiles: () => Promise<ShelfFileItem[]>;
  openShelfFile: (filePath: string) => Promise<boolean>;
  revealShelfFile: (filePath: string) => Promise<boolean>;
  removeShelfFile: (id: string) => Promise<ShelfFileItem[]>;
  clearShelf: () => Promise<ShelfFileItem[]>;
  zipShelfFiles: (paths: string[]) => Promise<string | null>;
  readImageDataUrl: (filePath: string) => Promise<string | null>;
  saveProcessedImage: (payload: {
    originalPath: string;
    dataUrl: string;
    suffix: string;
    ext: 'webp' | 'jpg';
  }) => Promise<string | null>;
  startLanShare: (filePath: string) => Promise<LanShareSession | null>;
  stopLanShare: () => Promise<boolean>;

  createNote: (payload?: { title?: string; content?: string }) => Promise<NotebookEntry>;
  updateNote: (payload: {
    id: string;
    title?: string;
    content?: string;
    images?: string[];
    reminderAt?: number | null;
    dailyReminderTime?: string | null;
    lastReminderFiredDate?: string;
  }) => Promise<NotebookEntry[]>;
  toggleNotePin: (id: string) => Promise<NotebookEntry[]>;
  deleteNote: (id: string) => Promise<NotebookEntry[]>;
  exportNoteMarkdown: (note: NotebookEntry) => Promise<boolean>;

  saveVoiceMemo: (payload: {
    title: string;
    base64Audio: string;
    durationSec: number;
  }) => Promise<VoiceMemoEntry>;
  readVoiceMemo: (id: string) => Promise<string | null>;
  deleteVoiceMemo: (id: string) => Promise<VoiceMemoEntry[]>;
  revealVoiceMemo: (filePath: string) => Promise<boolean>;

  updateLife: (patch: Partial<LifeDataState>) => Promise<LifeDataState>;
  generateQr: (text: string) => Promise<string>;
  translateText: (payload: {
    text: string;
    from: string;
    to: string;
  }) => Promise<{ translated: string; detectedSource: string }>;
  triggerSmartHome: (tile: SmartHomeTile) => Promise<{ ok: boolean; status: number }>;
  pickLifePhoto: () => Promise<{ label: string; dataUrl: string } | null>;

  copyClipboardItem: (id: string) => Promise<boolean>;
  toggleClipboardPin: (id: string) => Promise<ClipboardItem[]>;
  setClipboardCategory: (
    id: string,
    category: Exclude<ClipboardCategory, 'all'>,
  ) => Promise<ClipboardItem[]>;
  removeClipboardItem: (id: string) => Promise<ClipboardItem[]>;
  clearClipboardHistory: () => Promise<ClipboardItem[]>;

  pickAndAddBookmarks: (type: 'file' | 'folder', folder: BookmarkFolder) => Promise<BookmarkItem[]>;
  addBookmarkPaths: (paths: string[], folder?: BookmarkFolder) => Promise<BookmarkItem[]>;
  setBookmarkFolder: (id: string, folder: BookmarkFolder) => Promise<BookmarkItem[]>;
  removeBookmark: (id: string) => Promise<BookmarkItem[]>;
  openBookmark: (targetPath: string) => Promise<boolean>;
  revealBookmark: (targetPath: string) => Promise<boolean>;

  pickPdfToolFiles: (kind: 'images' | 'pdf' | 'pdfs' | 'office') => Promise<string[]>;
  imagesToPdf: (paths: string[]) => Promise<PdfToolResult>;
  mergePdfs: (paths: string[]) => Promise<PdfToolResult>;
  splitPdf: (pdfPath: string, rangeExpr: string) => Promise<PdfToolResult>;
  reorderRotatePdf: (
    pdfPath: string,
    pageOrderExpr: string,
    rotateDeg: number,
  ) => Promise<PdfToolResult>;
  optimizePdf: (pdfPath: string) => Promise<PdfToolResult>;
  officeToPdf: (officePath: string) => Promise<PdfToolResult>;

  capturePrimaryDesktop: () => Promise<string | null>;
  listScreenSources: () => Promise<ScreenSourceInfo[]>;
  prepareScreenRecording: (sourceId: string, withSystemAudio: boolean) => Promise<boolean>;
  saveAnnotatedImage: (payload: {
    dataUrl: string;
    copyToClipboard?: boolean;
    saveToDesktop?: boolean;
  }) => Promise<{ savedPath: string | null; copied: boolean }>;
  pinImageOnDesktop: (payload: { dataUrl: string; title?: string }) => Promise<boolean>;
  saveScreenRecording: (payload: {
    base64Video: string;
    ext?: 'mp4' | 'webm';
  }) => Promise<string | null>;
  pickCustomSkinImage: () => Promise<string | null>;

  addMeeting: (payload: {
    title: string;
    minutesFromNow: number;
    joinUrl?: string;
  }) => Promise<CalendarMeeting[]>;
  removeMeeting: (id: string) => Promise<CalendarMeeting[]>;
  refreshCalendar: () => Promise<CalendarMeeting[]>;
  refreshWeather: () => Promise<WeatherInfo | null>;

  listListeningPorts: () => Promise<ListeningPortInfo[]>;
  killPid: (pid: number) => Promise<boolean>;
  listDockerContainers: () => Promise<DockerContainerInfo[]>;
  dockerAction: (payload: { id: string; action: 'start' | 'stop' | 'restart' }) => Promise<boolean>;

  reloadPlugins: () => Promise<PluginDefinition[]>;
  runPlugin: (pluginId: string) => Promise<boolean>;
  openPluginsFolder: () => Promise<boolean>;

  updateSettings: (patch: Partial<IslandSettings>) => Promise<IslandSettings>;
  exportSettingsJson: () => Promise<boolean>;
  importSettingsJson: () => Promise<boolean>;

  refreshAiMonitor: () => Promise<AiMonitorSnapshot>;
  triggerTestAiRequest: () => Promise<{ agent: AiAgentSession; alert: AiAlertEvent }>;
  respondToAiAlert: (payload: {
    alertId: string;
    decision: 'approved' | 'denied' | 'replied';
    replyText?: string;
  }) => Promise<{ snapshot: AiMonitorSnapshot; delivery: 'webhook' | 'web-ai' | 'clipboard-focused' | 'clipboard' }>;
  dismissAiAlert: (id: string) => Promise<AiMonitorSnapshot>;
  dismissActiveAiAlert: () => Promise<boolean>;
  nextAiAlert: () => Promise<AiMonitorSnapshot>;
  focusAiAgent: (payload: { appTarget?: string; tabUrl?: string; pid?: number }) => Promise<boolean>;
  clearAiAlerts: () => Promise<AiMonitorSnapshot>;
  markAllAiAlertsRead: () => Promise<AiMonitorSnapshot>;
  removeAiAgent: (id: string) => Promise<AiMonitorSnapshot>;

  getCompanionStatus: () => Promise<CompanionStatus>;
  openBundledExtension: () => Promise<{ ok: boolean; extensionDir: string; message: string }>;
  installOsCompanionTools: () => Promise<{ ok: boolean; message: string }>;
  openAudioCaptureSettings: () => Promise<boolean>;
  installAiCliHooks: () => Promise<{ ok: boolean; installed: string[]; message: string }>;

  pushActivity: (input: ActivityPayloadInput) => Promise<LiveActivity>;
  dismissActivity: (id: string) => Promise<boolean>;
  selectDisplay: (displayId: number) => Promise<DisplayDescriptor[]>;
  setPointerPassthrough: (passthrough: boolean) => void;
  setExpandedState: (expanded: boolean, pinned: boolean) => void;
  setBlurSuppressed: (suppressed: boolean) => void;
  reportIslandBounds: (rect: IslandRect) => void;
  copyToClipboard: (text: string) => Promise<boolean>;
  startNativeDrag: (filePath: string) => void;
  getPathForFile: (file: File) => string;

  onTelemetry: (cb: (telemetry: SystemTelemetry) => void) => () => void;
  onMedia: (cb: (media: MediaTrackInfo) => void) => () => void;
  onLyrics: (cb: (lyrics: LyricsPayload | null) => void) => () => void;
  onAudioOutputs: (cb: (outputs: AudioOutputDevice[]) => void) => () => void;
  onBluetooth: (cb: (devices: BluetoothDeviceInfo[]) => void) => () => void;
  onWeather: (cb: (weather: WeatherInfo | null) => void) => () => void;
  onMeetings: (cb: (meetings: CalendarMeeting[]) => void) => () => void;
  onNotes: (cb: (notes: NotebookEntry[]) => void) => () => void;
  onVoiceMemos: (cb: (memos: VoiceMemoEntry[]) => void) => () => void;
  onLife: (cb: (life: LifeDataState) => void) => () => void;
  onActivities: (cb: (activities: LiveActivity[]) => void) => () => void;
  onShelf: (cb: (shelf: ShelfFileItem[]) => void) => () => void;
  onClipboard: (cb: (items: ClipboardItem[]) => void) => () => void;
  onBookmarks: (cb: (items: BookmarkItem[]) => void) => () => void;
  onQuickPasteShortcut: (cb: () => void) => () => void;
  onLanShare: (cb: (session: LanShareSession | null) => void) => () => void;
  onPlugins: (cb: (plugins: PluginDefinition[]) => void) => () => void;
  onSettings: (cb: (settings: IslandSettings) => void) => () => void;
  onAiMonitor: (cb: (snapshot: AiMonitorSnapshot) => void) => () => void;
  onAiAlertTriggered: (cb: (alert: AiAlertEvent) => void) => () => void;
  onCaffeine: (cb: (active: boolean) => void) => () => void;
  onDisplays: (cb: (displays: DisplayDescriptor[]) => void) => () => void;
  onToggleExpandShortcut: (cb: () => void) => () => void;
  onCollapseIsland: (cb: () => void) => () => void;
  onPeekOpen: (cb: () => void) => () => void;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_evt: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: IslandBridgeApi = {
  getInitialState: () => ipcRenderer.invoke(IPC_CHANNELS.GET_INITIAL_STATE),
  sendMediaCommand: (command) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_COMMAND, command),
  focusMediaSource: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_FOCUS_SOURCE),
  refreshLyrics: () => ipcRenderer.invoke(IPC_CHANNELS.LYRICS_REFRESH),
  setVolume: (percent) => ipcRenderer.invoke(IPC_CHANNELS.SET_VOLUME, percent),
  toggleMute: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_MUTE),
  toggleMicMute: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_MIC_MUTE),
  setBrightness: (percent) => ipcRenderer.invoke(IPC_CHANNELS.SET_BRIGHTNESS, percent),
  listAudioOutputs: () => ipcRenderer.invoke(IPC_CHANNELS.LIST_AUDIO_OUTPUTS),
  setAudioOutput: (deviceId) => ipcRenderer.invoke(IPC_CHANNELS.SET_AUDIO_OUTPUT, deviceId),
  runQuickAction: (action) => ipcRenderer.invoke(IPC_CHANNELS.RUN_QUICK_ACTION, action),
  setAutoLaunch: (enabled) => ipcRenderer.invoke(IPC_CHANNELS.SET_AUTO_LAUNCH, enabled),
  toggleCaffeine: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_CAFFEINE),
  setCaffeine: (enable) => ipcRenderer.invoke(IPC_CHANNELS.SET_CAFFEINE, enable),
  readClipboardText: () => ipcRenderer.invoke(IPC_CHANNELS.READ_CLIPBOARD_TEXT),
  runOcrClipboard: () => ipcRenderer.invoke(IPC_CHANNELS.RUN_OCR_CLIPBOARD),
  runOcrFile: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.RUN_OCR_FILE, filePath),
  openExternalUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.OPEN_EXTERNAL_URL, url),

  addShelfPaths: (paths) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_ADD_PATHS, paths),
  pickShelfFiles: () => ipcRenderer.invoke(IPC_CHANNELS.SHELF_PICK_FILES),
  openShelfFile: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_OPEN_FILE, filePath),
  revealShelfFile: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_REVEAL_FILE, filePath),
  removeShelfFile: (id) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_REMOVE_FILE, id),
  clearShelf: () => ipcRenderer.invoke(IPC_CHANNELS.SHELF_CLEAR),
  zipShelfFiles: (paths) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_ZIP_FILES, paths),
  readImageDataUrl: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_READ_IMAGE_DATA_URL, filePath),
  saveProcessedImage: (payload) => ipcRenderer.invoke(IPC_CHANNELS.SHELF_SAVE_PROCESSED_IMAGE, payload),
  startLanShare: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.LAN_SHARE_START, filePath),
  stopLanShare: () => ipcRenderer.invoke(IPC_CHANNELS.LAN_SHARE_STOP),

  createNote: (payload) => ipcRenderer.invoke(IPC_CHANNELS.NOTES_CREATE, payload),
  updateNote: (payload) => ipcRenderer.invoke(IPC_CHANNELS.NOTES_UPDATE, payload),
  toggleNotePin: (id) => ipcRenderer.invoke(IPC_CHANNELS.NOTES_TOGGLE_PIN, id),
  deleteNote: (id) => ipcRenderer.invoke(IPC_CHANNELS.NOTES_DELETE, id),
  exportNoteMarkdown: (note) => ipcRenderer.invoke(IPC_CHANNELS.NOTES_EXPORT_MD, note),

  saveVoiceMemo: (payload) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_MEMO_SAVE, payload),
  readVoiceMemo: (id) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_MEMO_READ, id),
  deleteVoiceMemo: (id) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_MEMO_DELETE, id),
  revealVoiceMemo: (filePath) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_MEMO_REVEAL, filePath),

  updateLife: (patch) => ipcRenderer.invoke(IPC_CHANNELS.LIFE_UPDATE, patch),
  generateQr: (text) => ipcRenderer.invoke(IPC_CHANNELS.LIFE_GENERATE_QR, text),
  translateText: (payload) => ipcRenderer.invoke(IPC_CHANNELS.LIFE_TRANSLATE, payload),
  triggerSmartHome: (tile) => ipcRenderer.invoke(IPC_CHANNELS.LIFE_TRIGGER_SMART_HOME, tile),
  pickLifePhoto: () => ipcRenderer.invoke(IPC_CHANNELS.LIFE_PICK_PHOTO),

  copyClipboardItem: (id) => ipcRenderer.invoke(IPC_CHANNELS.CLIP_COPY_ITEM, id),
  toggleClipboardPin: (id) => ipcRenderer.invoke(IPC_CHANNELS.CLIP_TOGGLE_PIN, id),
  setClipboardCategory: (id, category) =>
    ipcRenderer.invoke(IPC_CHANNELS.CLIP_SET_CATEGORY, { id, category }),
  removeClipboardItem: (id) => ipcRenderer.invoke(IPC_CHANNELS.CLIP_REMOVE_ITEM, id),
  clearClipboardHistory: () => ipcRenderer.invoke(IPC_CHANNELS.CLIP_CLEAR),

  pickAndAddBookmarks: (type, folder) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_PICK_ADD, { type, folder }),
  addBookmarkPaths: (paths, folder) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_ADD_PATHS, { paths, folder }),
  setBookmarkFolder: (id, folder) =>
    ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_SET_FOLDER, { id, folder }),
  removeBookmark: (id) => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_REMOVE, id),
  openBookmark: (targetPath) => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_OPEN, targetPath),
  revealBookmark: (targetPath) => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_REVEAL, targetPath),

  pickPdfToolFiles: (kind) => ipcRenderer.invoke(IPC_CHANNELS.PDF_PICK_FILES, kind),
  imagesToPdf: (paths) => ipcRenderer.invoke(IPC_CHANNELS.PDF_IMAGES_TO_PDF, paths),
  mergePdfs: (paths) => ipcRenderer.invoke(IPC_CHANNELS.PDF_MERGE, paths),
  splitPdf: (pdfPath, rangeExpr) =>
    ipcRenderer.invoke(IPC_CHANNELS.PDF_SPLIT, { pdfPath, rangeExpr }),
  reorderRotatePdf: (pdfPath, pageOrderExpr, rotateDeg) =>
    ipcRenderer.invoke(IPC_CHANNELS.PDF_REORDER_ROTATE, { pdfPath, pageOrderExpr, rotateDeg }),
  optimizePdf: (pdfPath) => ipcRenderer.invoke(IPC_CHANNELS.PDF_OPTIMIZE, pdfPath),
  officeToPdf: (officePath) => ipcRenderer.invoke(IPC_CHANNELS.PDF_OFFICE_TO_PDF, officePath),

  capturePrimaryDesktop: () => ipcRenderer.invoke(IPC_CHANNELS.SCREEN_CAPTURE_DESKTOP),
  listScreenSources: () => ipcRenderer.invoke(IPC_CHANNELS.SCREEN_LIST_SOURCES),
  prepareScreenRecording: (sourceId, withSystemAudio) =>
    ipcRenderer.invoke(IPC_CHANNELS.SCREEN_PREPARE_RECORDING, { sourceId, withSystemAudio }),
  saveAnnotatedImage: (payload) => ipcRenderer.invoke(IPC_CHANNELS.SCREEN_SAVE_ANNOTATED, payload),
  pinImageOnDesktop: (payload) => ipcRenderer.invoke(IPC_CHANNELS.SCREEN_PIN_IMAGE, payload),
  saveScreenRecording: (payload) => ipcRenderer.invoke(IPC_CHANNELS.SCREEN_SAVE_RECORDING, payload),
  pickCustomSkinImage: () => ipcRenderer.invoke(IPC_CHANNELS.SKIN_PICK_CUSTOM_IMAGE),

  addMeeting: (payload) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_ADD_MEETING, payload),
  removeMeeting: (id) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_REMOVE_MEETING, id),
  refreshCalendar: () => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_REFRESH),
  refreshWeather: () => ipcRenderer.invoke(IPC_CHANNELS.WEATHER_REFRESH),

  listListeningPorts: () => ipcRenderer.invoke(IPC_CHANNELS.DEV_LIST_PORTS),
  killPid: (pid) => ipcRenderer.invoke(IPC_CHANNELS.DEV_KILL_PID, pid),
  listDockerContainers: () => ipcRenderer.invoke(IPC_CHANNELS.DEV_LIST_DOCKER),
  dockerAction: (payload) => ipcRenderer.invoke(IPC_CHANNELS.DEV_DOCKER_ACTION, payload),

  reloadPlugins: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_RELOAD),
  runPlugin: (pluginId) => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_RUN, pluginId),
  openPluginsFolder: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_OPEN_FOLDER),

  updateSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
  exportSettingsJson: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_EXPORT_JSON),
  importSettingsJson: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_IMPORT_JSON),

  refreshAiMonitor: () => ipcRenderer.invoke(IPC_CHANNELS.AI_REFRESH),
  triggerTestAiRequest: () => ipcRenderer.invoke(IPC_CHANNELS.AI_TEST_REQUEST),
  respondToAiAlert: (payload) => ipcRenderer.invoke(IPC_CHANNELS.AI_RESPOND_ALERT, payload),
  dismissAiAlert: (id) => ipcRenderer.invoke(IPC_CHANNELS.AI_DISMISS_ALERT, id),
  dismissActiveAiAlert: () => ipcRenderer.invoke(IPC_CHANNELS.AI_DISMISS_ACTIVE_ALERT),
  nextAiAlert: () => ipcRenderer.invoke(IPC_CHANNELS.AI_NEXT_ALERT),
  focusAiAgent: (payload) => ipcRenderer.invoke(IPC_CHANNELS.AI_FOCUS_AGENT, payload),
  clearAiAlerts: () => ipcRenderer.invoke(IPC_CHANNELS.AI_CLEAR_ALERTS),
  markAllAiAlertsRead: () => ipcRenderer.invoke(IPC_CHANNELS.AI_MARK_ALL_READ),
  removeAiAgent: (id) => ipcRenderer.invoke(IPC_CHANNELS.AI_REMOVE_AGENT, id),

  getCompanionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_GET_STATUS),
  openBundledExtension: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_OPEN_EXTENSION),
  installOsCompanionTools: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_INSTALL_OS_TOOLS),
  openAudioCaptureSettings: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_OPEN_AUDIO_SETTINGS),
  installAiCliHooks: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_INSTALL_AI_HOOKS),

  pushActivity: (input) => ipcRenderer.invoke(IPC_CHANNELS.ACTIVITY_PUSH, input),
  dismissActivity: (id) => ipcRenderer.invoke(IPC_CHANNELS.ACTIVITY_DISMISS, id),
  selectDisplay: (displayId) => ipcRenderer.invoke(IPC_CHANNELS.SELECT_DISPLAY, displayId),
  setPointerPassthrough: (passthrough) =>
    ipcRenderer.send(IPC_CHANNELS.SET_POINTER_PASSTHROUGH, passthrough),
  setExpandedState: (expanded, pinned) =>
    ipcRenderer.send(IPC_CHANNELS.SET_EXPANDED_STATE, { expanded, pinned }),
  setBlurSuppressed: (suppressed) =>
    ipcRenderer.send(IPC_CHANNELS.SET_SUPPRESS_BLUR, suppressed),
  reportIslandBounds: (rect) => ipcRenderer.send(IPC_CHANNELS.REPORT_ISLAND_BOUNDS, rect),
  copyToClipboard: (text) => ipcRenderer.invoke(IPC_CHANNELS.COPY_TO_CLIPBOARD, text),
  startNativeDrag: (filePath) => ipcRenderer.send(IPC_CHANNELS.START_NATIVE_DRAG, filePath),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  onTelemetry: (cb) => subscribe(IPC_CHANNELS.TELEMETRY_UPDATE, cb),
  onMedia: (cb) => subscribe(IPC_CHANNELS.MEDIA_UPDATE, cb),
  onLyrics: (cb) => subscribe(IPC_CHANNELS.LYRICS_UPDATE, cb),
  onAudioOutputs: (cb) => subscribe(IPC_CHANNELS.AUDIO_OUTPUTS_UPDATE, cb),
  onBluetooth: (cb) => subscribe(IPC_CHANNELS.BLUETOOTH_UPDATE, cb),
  onWeather: (cb) => subscribe(IPC_CHANNELS.WEATHER_UPDATE, cb),
  onMeetings: (cb) => subscribe(IPC_CHANNELS.MEETINGS_UPDATE, cb),
  onNotes: (cb) => subscribe(IPC_CHANNELS.NOTES_UPDATE_EVENT, cb),
  onVoiceMemos: (cb) => subscribe(IPC_CHANNELS.VOICE_MEMOS_UPDATE, cb),
  onLife: (cb) => subscribe(IPC_CHANNELS.LIFE_UPDATE_EVENT, cb),
  onActivities: (cb) => subscribe(IPC_CHANNELS.ACTIVITIES_UPDATE, cb),
  onShelf: (cb) => subscribe(IPC_CHANNELS.SHELF_UPDATE, cb),
  onClipboard: (cb) => subscribe(IPC_CHANNELS.CLIPBOARD_UPDATE, cb),
  onBookmarks: (cb) => subscribe(IPC_CHANNELS.BOOKMARKS_UPDATE, cb),
  onQuickPasteShortcut: (cb) => subscribe(IPC_CHANNELS.QUICK_PASTE_SHORTCUT, () => cb()),
  onLanShare: (cb) => subscribe(IPC_CHANNELS.LAN_SHARE_UPDATE, cb),
  onPlugins: (cb) => subscribe(IPC_CHANNELS.PLUGINS_UPDATE, cb),
  onSettings: (cb) => subscribe(IPC_CHANNELS.SETTINGS_UPDATE_EVENT, cb),
  onAiMonitor: (cb) => subscribe(IPC_CHANNELS.AI_MONITOR_UPDATE, cb),
  onAiAlertTriggered: (cb) => subscribe(IPC_CHANNELS.AI_ALERT_TRIGGERED, cb),
  onCaffeine: (cb) => subscribe(IPC_CHANNELS.CAFFEINE_UPDATE, cb),
  onDisplays: (cb) => subscribe(IPC_CHANNELS.DISPLAYS_UPDATE, cb),
  onToggleExpandShortcut: (cb) => subscribe(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, () => cb()),
  onCollapseIsland: (cb) => subscribe(IPC_CHANNELS.COLLAPSE_ISLAND, () => cb()),
  onPeekOpen: (cb) => subscribe(IPC_CHANNELS.PEEK_OPEN, () => cb()),
};

contextBridge.exposeInMainWorld('axiomIsland', api);
