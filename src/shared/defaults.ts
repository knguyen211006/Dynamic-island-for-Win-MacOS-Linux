import type { IslandSettings, LifeDataState } from './types';

export const OVERLAY_WIDTH = 880;
export const OVERLAY_HEIGHT = 524;

export const DEFAULT_SETTINGS: IslandSettings = {
  language: 'vi',
  theme: 'cyan',
  appearanceMode: 'dark',
  displayStyle: 'pill',
  visualizerTheme: 'equalizer',
  islandSkin: 'none',
  customSkinDataUrl: '',
  hideFromCapture: false,
  petType: 'puff',
  clipboardSkipSecrets: true,
  position: 'center',
  scale: 1,
  glassOpacity: 0.94,
  soundEffects: true,
  hoverToPeek: true,
  autoHideFullscreen: true,
  showWeatherInIdle: true,
  showLyricsInCompact: true,
  weatherCity: 'Ho Chi Minh City',
  calendarIcsUrl: '',
  toggleShortcut: 'CommandOrControl+Shift+Space',
  aiMonitorEnabled: true,
  aiBellEnabled: true,
  aiFlashEnabled: true,
};

export const DEFAULT_LIFE_DATA: LifeDataState = {
  vietQr: {
    bankBin: '970436',
    bankName: 'Vietcombank',
    accountNo: '',
    accountName: '',
  },
  monthlyBudgetVnd: 5_000_000,
  expenses: [],
  subscriptions: [
    { id: 'sub-spotify', name: 'Spotify', amountVnd: 59_000, billingDay: 15 },
    { id: 'sub-internet', name: 'Wi-Fi / Internet', amountVnd: 220_000, billingDay: 5 },
  ],
  countdowns: [
    { id: 'cd-tet', title: 'Tết Nguyên Đán 2027', targetDateIso: '2027-02-06' },
  ],
  habits: [
    { id: 'hab-gym', name: 'Tập thể dục 20p', completedDates: [] },
    { id: 'hab-read', name: 'Đọc 10 trang sách', completedDates: [] },
    { id: 'hab-sleep', name: 'Ngủ trước 12h', completedDates: [] },
  ],
  worldClocks: [
    { id: 'wc-tokyo', label: 'Tokyo', timeZone: 'Asia/Tokyo' },
    { id: 'wc-nyc', label: 'New York', timeZone: 'America/New_York' },
    { id: 'wc-london', label: 'London', timeZone: 'Europe/London' },
  ],
  alarms: [],
  spinnerOptions: ['Cơm tấm', 'Bún bò Huế', 'Phở bò', 'Bún đậu mắm tôm', 'Mì cay', 'Gà rán'],
  tallies: [
    { id: 'tal-coffee', name: 'Cà phê', count: 0 },
    { id: 'tal-sets', name: 'Hiệp tập', count: 0 },
  ],
  smartHome: [
    {
      id: 'sh-desk',
      name: 'Đèn bàn (Webhook)',
      url: 'http://127.0.0.1:8123/api/services/light/toggle',
      method: 'POST',
      body: '{"entity_id":"light.desk"}',
    },
  ],
  pinnedPhotos: [],
  wifiProfile: { ssid: '', password: '', security: 'WPA' },
  waterGarden: {
    goalMl: 2000,
    cupMl: 250,
    plantType: 'sprout',
    logsByDate: {},
    remindEnabled: true,
    remindIntervalMin: 60,
    lastDrinkAt: 0,
  },
};
