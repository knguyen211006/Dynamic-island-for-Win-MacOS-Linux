export type SupportedPlatform = 'win32' | 'darwin' | 'linux';

export type IslandMode = 'idle' | 'compact' | 'expanded';

export type ExpandedTab =
  | 'media'
  | 'ai'
  | 'notes'
  | 'life'
  | 'system'
  | 'timer'
  | 'shelf'
  | 'tools'
  | 'settings';

export type LifeSubTab = 'finance' | 'daily' | 'quick' | 'garden' | 'fun';

export type ToolsSubTab =
  | 'clip'
  | 'bookmarks'
  | 'pdf'
  | 'studio'
  | 'camera'
  | 'dev'
  | 'live'
  | 'plugins';

export type AccentTheme = 'cyan' | 'emerald' | 'amber' | 'rose';

export type AppearanceMode = 'dark' | 'light';

export type IslandDisplayStyle = 'pill' | 'notch';

export type VisualizerTheme = 'equalizer' | 'neon' | 'aurora' | 'waveform';

export type IslandSkinPreset = 'none' | 'misty' | 'cyber' | 'sakura' | 'forest' | 'custom';

export type VirtualPetType = 'none' | 'puff' | 'bear' | 'mochi' | 'soot' | 'fox' | 'axolotl';

export type ClipboardCategory = 'all' | 'work' | 'personal' | 'code' | 'other';

export type BookmarkFolder = 'general' | 'work' | 'projects' | 'media';

export type WaterPlantType = 'sprout' | 'pine' | 'rose' | 'blossom';

export type IslandPosition = 'left' | 'center' | 'right';

export type AppLanguage = 'system' | 'vi' | 'en';

export type ResolvedLanguage = 'vi' | 'en';

export type MediaPlaybackState = 'playing' | 'paused' | 'stopped' | 'unavailable';

export interface MediaTrackInfo {
  title: string;
  artist: string;
  album: string;
  sourceApp: string;
  artworkUrl?: string;
  positionSec?: number;
  durationSec?: number;
  playbackRate?: number;
  state: MediaPlaybackState;
  updatedAt: number;
}

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsVariant {
  id: string;
  label: string;
  synced: boolean;
  durationSec?: number;
  lines: LyricLine[];
}

export interface LyricsPayload {
  trackKey: string;
  status: 'loading' | 'found' | 'not_found';
  synced: boolean;
  source?: 'youtube' | 'lrclib';
  durationDeltaSec?: number;
  lines: LyricLine[];
  variants?: LyricsVariant[];
  activeVariantIndex?: number;
  fetchedAt: number;
}

export interface BrowserMediaSyncPayload {
  videoId: string;
  title: string;
  artist: string;
  sourceApp?: string;
  artworkUrl?: string;
  state: 'playing' | 'paused';
  positionSec: number;
  durationSec: number;
  playbackRate?: number;
  liveCaption?: string;
  lines?: LyricLine[];
}

export interface AudioOutputDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface BluetoothDeviceInfo {
  id: string;
  name: string;
  connected: boolean;
  batteryPercent: number | null;
}

export interface BatteryTelemetry {
  hasBattery: boolean;
  percent: number;
  charging: boolean;
}

export interface SystemTelemetry {
  platform: SupportedPlatform;
  arch: string;
  hostname: string;
  cpuPercent: number;
  coreLoads: number[];
  memoryUsedGb: number;
  memoryTotalGb: number;
  memoryPercent: number;
  uptimeSeconds: number;
  battery: BatteryTelemetry;
  volumePercent: number | null;
  muted: boolean;
  micMuted: boolean | null;
  brightnessPercent: number | null;
  netRxBytesPerSec: number;
  netTxBytesPerSec: number;
  timestamp: number;
}

export interface WeatherInfo {
  city: string;
  tempC: number;
  condition: string;
  code: number;
  humidity: number;
  rainAlert: boolean;
  updatedAt: number;
}

export interface CalendarMeeting {
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  joinUrl?: string;
  source: 'ics' | 'local';
}

export interface NotebookEntry {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  images?: string[];
  reminderAt?: number;
  dailyReminderTime?: string; // HH:mm
  lastReminderFiredDate?: string; // YYYY-MM-DD
  updatedAt: number;
  createdAt: number;
}

export interface VoiceMemoEntry {
  id: string;
  title: string;
  filePath: string;
  durationSec: number;
  createdAt: number;
}

export interface VietQrProfile {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
}

export interface ExpenseEntry {
  id: string;
  amountVnd: number;
  note: string;
  createdAt: number;
}

export interface SubscriptionEntry {
  id: string;
  name: string;
  amountVnd: number;
  billingDay: number; // 1..31
}

export interface CountdownEvent {
  id: string;
  title: string;
  targetDateIso: string; // YYYY-MM-DD
}

export interface HabitEntry {
  id: string;
  name: string;
  completedDates: string[]; // YYYY-MM-DD
}

export interface WorldClockCity {
  id: string;
  label: string;
  timeZone: string;
}

export interface SmartAlarmEntry {
  id: string;
  label: string;
  triggerAt: number;
  fired: boolean;
}

export interface TallyCounterEntry {
  id: string;
  name: string;
  count: number;
}

export interface SmartHomeTile {
  id: string;
  name: string;
  url: string;
  method: 'GET' | 'POST';
  body?: string;
  authHeader?: string;
}

export interface PinnedPhotoEntry {
  id: string;
  label: string;
  dataUrl: string;
}

export interface WaterGardenState {
  goalMl: number;
  cupMl: number;
  plantType: WaterPlantType;
  logsByDate: Record<string, number>;
  remindEnabled: boolean;
  remindIntervalMin: number;
  lastDrinkAt: number;
}

export interface LifeDataState {
  vietQr: VietQrProfile;
  monthlyBudgetVnd: number;
  expenses: ExpenseEntry[];
  subscriptions: SubscriptionEntry[];
  countdowns: CountdownEvent[];
  habits: HabitEntry[];
  worldClocks: WorldClockCity[];
  alarms: SmartAlarmEntry[];
  spinnerOptions: string[];
  tallies: TallyCounterEntry[];
  smartHome: SmartHomeTile[];
  pinnedPhotos: PinnedPhotoEntry[];
  wifiProfile: { ssid: string; password: string; security: 'WPA' | 'WEP' | 'nopass' };
  waterGarden: WaterGardenState;
}

export interface ListeningPortInfo {
  port: number;
  pid: number;
  processName: string;
  address: string;
}

export interface DockerContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  running: boolean;
}

export interface LanShareSession {
  active: boolean;
  url: string;
  qrDataUrl: string;
  fileName: string;
  expiresAt: number;
}

export interface PluginDefinition {
  id: string;
  name: string;
  description: string;
  badge?: string;
  actionType: 'url' | 'activity' | 'command';
  target: string;
  enabled: boolean;
}

export interface IslandSettings {
  language: AppLanguage;
  theme: AccentTheme;
  appearanceMode: AppearanceMode;
  displayStyle: IslandDisplayStyle;
  visualizerTheme: VisualizerTheme;
  islandSkin: IslandSkinPreset;
  customSkinDataUrl: string;
  hideFromCapture: boolean;
  petType: VirtualPetType;
  clipboardSkipSecrets: boolean;
  position: IslandPosition;
  scale: number;
  glassOpacity: number;
  soundEffects: boolean;
  hoverToPeek: boolean;
  autoHideFullscreen: boolean;
  showWeatherInIdle: boolean;
  showLyricsInCompact: boolean;
  weatherCity: string;
  calendarIcsUrl: string;
  toggleShortcut: string;
  aiMonitorEnabled: boolean;
  aiBellEnabled: boolean;
  aiFlashEnabled: boolean;
}

export type AiAgentStatus = 'running' | 'thinking' | 'waiting' | 'done' | 'error' | 'idle';

export type AiAgentCategory = 'agent' | 'local-llm' | 'ide' | 'web-ai' | 'webhook';

export interface AiAgentSession {
  id: string;
  name: string;
  category: AiAgentCategory;
  status: AiAgentStatus;
  source: 'auto' | 'webhook';
  pid?: number;
  processCount?: number;
  memoryMb?: number;
  port?: number;
  model?: string;
  message?: string;
  progress?: number;
  requestCount: number;
  startedAt: number;
  updatedAt: number;
}

export interface AiAlertEvent {
  id: string;
  agentId: string;
  agentName: string;
  title: string;
  message: string;
  status: AiAgentStatus;
  severity: ActivitySeverity;
  source: 'auto' | 'webhook';
  progress?: number;
  sound: boolean;
  flash: boolean;
  actionable?: boolean;
  command?: string;
  pid?: number;
  appTarget?: string;
  tabUrl?: string;
  decision?: 'approved' | 'denied' | 'replied';
  replyText?: string;
  createdAt: number;
  expiresAt?: number;
  read: boolean;
}

export interface AiMonitorSnapshot {
  monitoringEnabled: boolean;
  agents: AiAgentSession[];
  alerts: AiAlertEvent[];
  activeAlert: AiAlertEvent | null;
  queuedAlertCount: number;
  totalRequests: number;
  lastScanAt: number;
}

export interface OsCapabilityTool {
  id: string;
  name: string;
  available: boolean;
  mode: 'native' | 'cli' | 'missing';
  detail: string;
}

export interface CompanionStatus {
  platform: SupportedPlatform;
  extensionConnected: boolean;
  extensionLastSyncAt: number;
  extensionDir: string;
  hasBundledExtension: boolean;
  homebrewAvailable: boolean;
  cliHooksInstalled: { claudeCode: boolean; codex: boolean };
  tools: OsCapabilityTool[];
  installHint: string;
}

export interface AiWebhookPayloadInput {
  id?: string;
  agent?: string;
  name?: string;
  title?: string;
  message?: string;
  subtitle?: string;
  status?: string;
  severity?: ActivitySeverity;
  model?: string;
  progress?: number;
  sound?: boolean;
  silent?: boolean;
  flash?: boolean;
  actionable?: boolean;
  command?: string;
  appTarget?: string;
  tabUrl?: string;
  category?: AiAgentCategory;
  ttlMs?: number;
  hook_event_name?: string;
  tool_name?: string;
  cwd?: string;
  type?: string;
  'last-assistant-message'?: string;
}

export type ActivitySeverity = 'info' | 'success' | 'warning' | 'accent';

export interface LiveActivity {
  id: string;
  title: string;
  subtitle?: string;
  source: string;
  severity: ActivitySeverity;
  progress?: number;
  priority: number;
  createdAt: number;
  expiresAt?: number;
}

export interface ShelfFileItem {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  extension: string;
  isDirectory: boolean;
  addedAt: number;
}

export interface ClipboardItem {
  id: string;
  kind: 'text' | 'image' | 'file';
  text: string;
  preview: string;
  imageDataUrl?: string;
  filePath?: string;
  category: Exclude<ClipboardCategory, 'all'>;
  pinned: boolean;
  copiedAt: number;
}

export interface BookmarkItem {
  id: string;
  label: string;
  path: string;
  isDirectory: boolean;
  folder: BookmarkFolder;
  createdAt: number;
}

export interface PdfToolResult {
  ok: boolean;
  outputPaths?: string[];
  pageCount?: number;
  message: string;
}

export interface ScreenSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
}

export interface DisplayDescriptor {
  id: number;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
  isActive: boolean;
}

export interface IslandRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  flatTop?: boolean;
}

export type QuickSystemAction = 'screenshot' | 'lock';

export interface IslandStateSnapshot {
  platform: SupportedPlatform;
  systemLocale: string;
  telemetry: SystemTelemetry;
  media: MediaTrackInfo;
  lyrics: LyricsPayload | null;
  audioOutputs: AudioOutputDevice[];
  bluetooth: BluetoothDeviceInfo[];
  weather: WeatherInfo | null;
  meetings: CalendarMeeting[];
  notes: NotebookEntry[];
  voiceMemos: VoiceMemoEntry[];
  life: LifeDataState;
  activities: LiveActivity[];
  shelf: ShelfFileItem[];
  clipboard: ClipboardItem[];
  bookmarks: BookmarkItem[];
  displays: DisplayDescriptor[];
  plugins: PluginDefinition[];
  lanShare: LanShareSession | null;
  settings: IslandSettings;
  aiMonitor: AiMonitorSnapshot;
  caffeineActive: boolean;
  webhookPort: number;
  autoLaunch: boolean;
}

export type MediaControlCommand = 'play-pause' | 'next' | 'previous';

export interface ActivityPayloadInput {
  id?: string;
  title: string;
  subtitle?: string;
  source?: string;
  severity?: ActivitySeverity;
  progress?: number;
  priority?: number;
  ttlMs?: number;
}
