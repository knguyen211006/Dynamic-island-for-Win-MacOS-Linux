import fs from 'node:fs';
import path from 'node:path';
import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron';
import { resolveLanguage, tr } from '../shared/i18n';
import { IPC_CHANNELS } from '../shared/ipc';
import type { AppLanguage } from '../shared/types';
import type { ActivityQueueService } from './services/activityQueue';
import type { LiveActivityWebhookServer } from './services/activityServer';
import type { AiMonitorService } from './services/aiMonitorService';
import type { SettingsStore } from './services/settingsStore';
import type { IslandWindowManager } from './windowManager';

export const TRAY_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <rect x="2" y="9" width="28" height="14" rx="7" fill="#0d0f14" stroke="#38bdf8" stroke-width="2.2"/>
  <circle cx="11" cy="16" r="3" fill="#38bdf8"/>
  <rect x="17" y="13.5" width="8" height="5" rx="2.5" fill="#e2e8f0"/>
</svg>`;

export interface TrayDeps {
  windowManager: IslandWindowManager;
  settingsStore: SettingsStore;
  activityQueue: ActivityQueueService;
  aiMonitor: AiMonitorService;
  webhookServer: LiveActivityWebhookServer;
  sendToRenderer: (channel: string, payload: unknown) => void;
  isCaffeineActive: () => boolean;
  toggleCaffeine: () => boolean;
  getAutoLaunchEnabled: () => boolean;
  setAutoLaunchEnabled: (enabled: boolean) => boolean;
  setLanguage: (language: AppLanguage) => Promise<void>;
  toggleAiBell: () => Promise<void>;
  toggleAiMonitor: () => Promise<void>;
  toggleHideFromCapture: () => Promise<void>;
}

export class TrayManager {
  private tray: Tray | null = null;

  constructor(private readonly deps: TrayDeps) {}

  public create(): void {
    if (this.tray) return;
    const appIconPath = path.join(__dirname, '..', 'assets', 'icon.png');
    const icon = fs.existsSync(appIconPath)
      ? nativeImage.createFromPath(appIconPath).resize({ width: 20, height: 20, quality: 'best' })
      : nativeImage
          .createFromDataURL(
            `data:image/svg+xml;base64,${Buffer.from(TRAY_ICON_SVG).toString('base64')}`,
          )
          .resize({ width: 18, height: 18 });
    this.tray = new Tray(icon);
    this.refresh();
    this.tray.on('click', () => {
      this.deps.sendToRenderer(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, null);
    });
  }

  public refresh(): void {
    if (!this.tray) return;
    const lang = resolveLanguage(this.deps.settingsStore.get().language, app.getLocale());
    this.tray.setToolTip(
      tr(
        lang,
        `Axiom Island v${app.getVersion()} — Dynamic Island đa nền tảng`,
        `Axiom Island v${app.getVersion()} — Cross-platform Dynamic Island`,
      ),
    );
    this.tray.setContextMenu(this.buildMenu());
  }

  private buildMenu(): Menu {
    const settings = this.deps.settingsStore.get();
    const osLocale = app.getLocale();
    const lang = resolveLanguage(settings.language, osLocale);
    const autoResolved = resolveLanguage('system', osLocale).toUpperCase();

    const displays = this.deps.windowManager.getDisplays();
    const displayItems: MenuItemConstructorOptions[] = displays.map((d) => ({
      label: `${d.label} (${d.width}x${d.height})${d.isPrimary ? tr(lang, ' • Chính', ' • Primary') : ''}`,
      type: 'radio',
      checked: d.isActive,
      click: () => {
        this.deps.windowManager.selectDisplay(d.id);
        this.refresh();
      },
    }));

    const languageItems: MenuItemConstructorOptions[] = [
      {
        label: tr(lang, `Theo hệ thống (${autoResolved})`, `System Default (${autoResolved})`),
        type: 'radio',
        checked: settings.language === 'system',
        click: () => {
          void this.deps.setLanguage('system');
        },
      },
      {
        label: 'Tiếng Việt',
        type: 'radio',
        checked: settings.language === 'vi',
        click: () => {
          void this.deps.setLanguage('vi');
        },
      },
      {
        label: 'English',
        type: 'radio',
        checked: settings.language === 'en',
        click: () => {
          void this.deps.setLanguage('en');
        },
      },
    ];

    return Menu.buildFromTemplate([
      { label: `Axiom Island v${app.getVersion()} (${process.platform})`, enabled: false },
      { type: 'separator' },
      {
        label: tr(
          lang,
          `Mở rộng / Thu gọn (${settings.toggleShortcut})`,
          `Expand / Collapse (${settings.toggleShortcut})`,
        ),
        click: () => this.deps.sendToRenderer(IPC_CHANNELS.TOGGLE_EXPAND_SHORTCUT, null),
      },
      {
        label: tr(
          lang,
          'Hiện / Ẩn thanh Island (Ctrl/Cmd+Shift+I)',
          'Show / Hide Island (Ctrl/Cmd+Shift+I)',
        ),
        click: () => this.deps.windowManager.toggleVisibility(),
      },
      {
        label: tr(lang, 'Giữ màn hình luôn sáng (Caffeine)', 'Keep Display Awake (Caffeine)'),
        type: 'checkbox',
        checked: this.deps.isCaffeineActive(),
        click: () => {
          this.deps.toggleCaffeine();
        },
      },
      {
        label: tr(lang, 'Khởi động cùng hệ thống', 'Launch at System Startup'),
        type: 'checkbox',
        checked: this.deps.getAutoLaunchEnabled(),
        click: (item) => {
          this.deps.setAutoLaunchEnabled(item.checked);
        },
      },
      {
        label: tr(lang, 'Ngôn ngữ hệ thống', 'System Language'),
        submenu: languageItems,
      },
      {
        label: tr(lang, 'Chọn màn hình hiển thị', 'Select Display'),
        submenu: displayItems,
      },
      {
        label: tr(lang, 'Ẩn khỏi chụp / quay / chia sẻ màn hình', 'Hide from Screenshots & Screen Share'),
        type: 'checkbox',
        checked: settings.hideFromCapture,
        click: () => {
          void this.deps.toggleHideFromCapture();
        },
      },
      {
        label: tr(lang, 'Giám sát AI đang chạy', 'Monitor Running AIs'),
        type: 'checkbox',
        checked: settings.aiMonitorEnabled,
        click: () => {
          void this.deps.toggleAiMonitor();
        },
      },
      {
        label: tr(lang, 'Chuông thông báo AI (Ting-Ting)', 'AI Alert Bell (Ting-Ting)'),
        type: 'checkbox',
        checked: settings.aiBellEnabled,
        click: () => {
          void this.deps.toggleAiBell();
        },
      },
      {
        label: tr(lang, 'Gửi thử thông báo AI (Ting-Ting)', 'Send Test AI Alert (Ting-Ting)'),
        click: () => {
          this.deps.aiMonitor.triggerTestRequest();
        },
      },
      {
        label: tr(lang, 'Gửi thông báo Live thử nghiệm', 'Send Test Live Activity'),
        click: () => {
          this.deps.activityQueue.push({
            title: tr(lang, 'Hệ thống hoạt động ổn định', 'System Running Smoothly'),
            subtitle: tr(
              lang,
              `Webhook đang lắng nghe tại 127.0.0.1:${this.deps.webhookServer.port}`,
              `Webhook listening on 127.0.0.1:${this.deps.webhookServer.port}`,
            ),
            source: 'Axiom',
            severity: 'success',
            progress: 100,
            priority: 85,
            ttlMs: 8000,
          });
        },
      },
      { type: 'separator' },
      {
        label: tr(lang, 'Thoát Axiom Island', 'Quit Axiom Island'),
        click: () => app.quit(),
      },
    ]);
  }
}
