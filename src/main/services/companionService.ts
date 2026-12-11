import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { app, clipboard, shell } from 'electron';
import { tr } from '../../shared/i18n';
import type {
  CompanionStatus,
  OsCapabilityTool,
  ResolvedLanguage,
  SupportedPlatform,
} from '../../shared/types';

const execFileAsync = promisify(execFile);

const MAC_EXTRA_BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];

function buildShellEnv(): NodeJS.ProcessEnv {
  if (process.platform !== 'darwin') return process.env;
  const cur = process.env.PATH || '';
  const merged = [...MAC_EXTRA_BIN_DIRS, ...cur.split(':').filter(Boolean)];
  return { ...process.env, PATH: [...new Set(merged)].join(':') };
}

async function resolveBinary(name: string): Promise<string | null> {
  if (process.platform === 'darwin') {
    for (const dir of MAC_EXTRA_BIN_DIRS) {
      const candidate = path.join(dir, name);
      if (fsSync.existsSync(candidate)) return candidate;
    }
  }
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(cmd, [name], {
      timeout: 2200,
      windowsHide: true,
      env: buildShellEnv(),
    });
    const first = stdout.trim().split(/\r?\n/)[0]?.trim();
    return first || null;
  } catch {
    return null;
  }
}

async function copyDirRecursive(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(from, to);
    } else if (entry.isFile()) {
      await fs.copyFile(from, to);
    }
  }
}

export class CompanionService {
  private lastExtensionSyncAt = 0;

  constructor(
    private readonly getLang: () => ResolvedLanguage,
    private readonly getWebhookPort: () => number,
    private readonly onReloadAdapter: () => Promise<void>,
  ) {}

  public markExtensionActivity(): void {
    this.lastExtensionSyncAt = Date.now();
  }

  public isExtensionRecentlyActive(): boolean {
    return this.lastExtensionSyncAt > 0 && Date.now() - this.lastExtensionSyncAt < 3 * 60 * 1000;
  }

  private getPlatform(): SupportedPlatform {
    if (process.platform === 'darwin') return 'darwin';
    if (process.platform === 'linux') return 'linux';
    return 'win32';
  }

  private findBundledExtensionSource(): string | null {
    const candidates = [
      path.join(process.resourcesPath || '', 'extensions', 'axiom-youtube-sync'),
      path.join(app.getAppPath(), 'extensions', 'axiom-youtube-sync'),
      path.resolve(process.cwd(), 'extensions', 'axiom-youtube-sync'),
    ];
    for (const dir of candidates) {
      if (dir && fsSync.existsSync(path.join(dir, 'manifest.json'))) {
        return dir;
      }
    }
    return null;
  }

  public getPersistentExtensionDir(): string {
    return path.join(app.getPath('userData'), 'axiom-browser-extension');
  }

  /**
   * Copies the bundled browser extension to a permanent user-writable folder (critical for
   * Windows Portable .exe and Linux AppImage where temp mounts vanish on exit), opens the
   * folder in Explorer/Finder/Files, and copies `chrome://extensions` to clipboard.
   */
  public async extractAndOpenExtensionFolder(): Promise<{
    ok: boolean;
    extensionDir: string;
    message: string;
  }> {
    const lang = this.getLang();
    const src = this.findBundledExtensionSource();
    const dest = this.getPersistentExtensionDir();
    if (!src) {
      return {
        ok: false,
        extensionDir: dest,
        message: tr(
          lang,
          'Không tìm thấy gói tiện ích đi kèm trong bộ cài.',
          'Bundled browser extension folder was not found.',
        ),
      };
    }

    try {
      await copyDirRecursive(src, dest);
      clipboard.writeText('chrome://extensions');
      await shell.openPath(dest);
      return {
        ok: true,
        extensionDir: dest,
        message: tr(
          lang,
          'Đã mở thư mục Extension & sao chép "chrome://extensions" — chỉ cần bấm Load Unpacked!',
          'Opened extension folder & copied "chrome://extensions" — just click Load Unpacked!',
        ),
      };
    } catch (err) {
      return {
        ok: false,
        extensionDir: dest,
        message: err instanceof Error ? err.message : 'Failed to prepare extension folder',
      };
    }
  }

  private async checkCliHooksInstalled(): Promise<{ claudeCode: boolean; codex: boolean }> {
    const home = os.homedir();
    let claudeCode = false;
    let codex = false;
    try {
      const raw = await fs.readFile(path.join(home, '.claude', 'settings.json'), 'utf8');
      claudeCode = raw.includes('127.0.0.1:') && raw.includes('/ai');
    } catch {
      // Not installed
    }
    try {
      const raw = await fs.readFile(path.join(home, '.codex', 'config.toml'), 'utf8');
      codex = raw.includes('127.0.0.1:') && raw.includes('/ai');
    } catch {
      // Not installed
    }
    return { claudeCode, codex };
  }

  public async getStatus(): Promise<CompanionStatus> {
    const platform = this.getPlatform();
    const lang = this.getLang();
    const hasBundledExtension = this.findBundledExtensionSource() !== null;
    const extensionDir = this.getPersistentExtensionDir();
    const cliHooksInstalled = await this.checkCliHooksInstalled();

    if (platform === 'win32') {
      return {
        platform,
        extensionConnected: this.isExtensionRecentlyActive(),
        extensionLastSyncAt: this.lastExtensionSyncAt,
        extensionDir,
        hasBundledExtension,
        homebrewAvailable: false,
        cliHooksInstalled,
        tools: [
          {
            id: 'win-audio',
            name: tr(lang, 'Đổi loa đầu ra (CoreAudio)', 'Audio Output Switcher'),
            available: true,
            mode: 'native',
            detail: tr(lang, 'Tích hợp sẵn trên Windows', 'Built-in Windows Native'),
          },
          {
            id: 'win-brightness',
            name: tr(lang, 'Chỉnh độ sáng (WMI/DDC)', 'Display Brightness'),
            available: true,
            mode: 'native',
            detail: tr(lang, 'Tích hợp sẵn trên Windows', 'Built-in Windows Native'),
          },
          {
            id: 'win-loopback',
            name: tr(lang, 'Ghi âm thanh nội bộ (WASAPI)', 'System Audio Recording'),
            available: true,
            mode: 'native',
            detail: tr(lang, 'Tự ghi âm thanh máy + micro', 'Native WASAPI loopback'),
          },
          {
            id: 'win-ocr',
            name: tr(lang, 'Quét chữ ảnh (Windows OCR)', 'Offline OCR (VI + EN)'),
            available: true,
            mode: 'native',
            detail: tr(lang, 'Tích hợp sẵn WinRT OCR', 'Built-in WinRT OCR'),
          },
        ],
        installHint: tr(
          lang,
          'Windows đã hỗ trợ gốc 100% — chỉ cần bật Extension để đồng bộ YouTube CC & ChatGPT/Claude Web.',
          'Windows is 100% native out-of-the-box — optionally load the browser extension for YouTube CC & Web AI.',
        ),
      };
    }

    if (platform === 'darwin') {
      const [brewPath, switchAudio, brightnessCli] = await Promise.all([
        resolveBinary('brew'),
        resolveBinary('SwitchAudioSource'),
        resolveBinary('brightness'),
      ]);

      const tools: OsCapabilityTool[] = [
        {
          id: 'mac-audio',
          name: tr(lang, 'Đổi loa đầu ra (Output)', 'Audio Output Switcher'),
          available: true,
          mode: switchAudio ? 'cli' : 'native',
          detail: switchAudio
            ? 'SwitchAudioSource CLI (Homebrew)'
            : tr(lang, 'CoreAudio gốc (khuyên cài thêm switchaudio-osx)', 'Native CoreAudio (switchaudio-osx optional)'),
        },
        {
          id: 'mac-brightness',
          name: tr(lang, 'Thanh kéo độ sáng', 'Display Brightness'),
          available: true,
          mode: brightnessCli ? 'cli' : 'native',
          detail: brightnessCli
            ? 'brightness CLI (Homebrew)'
            : tr(lang, 'Apple DisplayServices gốc', 'Native Apple DisplayServices'),
        },
        {
          id: 'mac-loopback',
          name: tr(lang, 'Âm thanh nội bộ khi quay (macOS 13+)', 'System Audio Capture (macOS 13+)'),
          available: true,
          mode: 'native',
          detail: tr(
            lang,
            'ScreenCaptureKit gốc (cấp quyền Screen & System Audio 1 lần)',
            'Native ScreenCaptureKit (grant Screen & System Audio once)',
          ),
        },
        {
          id: 'mac-ocr',
          name: tr(lang, 'Quét chữ ảnh (Apple Vision)', 'Offline OCR (Apple Vision)'),
          available: true,
          mode: 'native',
          detail: tr(lang, 'Apple Vision gốc (không cần cài thêm)', 'Native Apple Vision (zero install)'),
        },
      ];

      return {
        platform,
        extensionConnected: this.isExtensionRecentlyActive(),
        extensionLastSyncAt: this.lastExtensionSyncAt,
        extensionDir,
        hasBundledExtension,
        homebrewAvailable: Boolean(brewPath),
        cliHooksInstalled,
        tools,
        installHint: brewPath
          ? tr(
              lang,
              'Bấm "Cài tối ưu macOS" để tự cài switchaudio-osx + brightness qua Homebrew (tăng độ tương thích mọi màn hình & tai nghe).',
              'Click "Install macOS Tools" to add switchaudio-osx & brightness via Homebrew for maximum device compatibility.',
            )
          : tr(
              lang,
              'Đang chạy bằng API gốc của Apple (DisplayServices + CoreAudio + ScreenCaptureKit). Cài Homebrew nếu muốn bổ sung switchaudio-osx.',
              'Running on native Apple APIs (DisplayServices + CoreAudio + ScreenCaptureKit). Install Homebrew optionally for switchaudio-osx.',
            ),
      };
    }

    // Linux
    const [playerctl, brightnessctl, wpctl, pactl, tesseract] = await Promise.all([
      resolveBinary('playerctl'),
      resolveBinary('brightnessctl'),
      resolveBinary('wpctl'),
      resolveBinary('pactl'),
      resolveBinary('tesseract'),
    ]);
    const tools: OsCapabilityTool[] = [
      {
        id: 'linux-audio',
        name: tr(lang, 'Âm lượng & Đổi loa', 'Audio & Output Switcher'),
        available: Boolean(wpctl || pactl),
        mode: wpctl || pactl ? 'cli' : 'missing',
        detail: wpctl ? 'PipeWire (wpctl)' : pactl ? 'PulseAudio (pactl)' : 'Missing wpctl/pactl',
      },
      {
        id: 'linux-media',
        name: tr(lang, 'Đồng bộ nhạc (MPRIS)', 'Media Sync (MPRIS)'),
        available: Boolean(playerctl),
        mode: playerctl ? 'cli' : 'missing',
        detail: playerctl ? 'playerctl' : tr(lang, 'Chưa cài playerctl', 'playerctl not installed'),
      },
      {
        id: 'linux-brightness',
        name: tr(lang, 'Chỉnh độ sáng màn hình', 'Display Brightness'),
        available: Boolean(brightnessctl),
        mode: brightnessctl ? 'cli' : 'missing',
        detail: brightnessctl ? 'brightnessctl' : tr(lang, 'Chưa cài brightnessctl', 'brightnessctl not installed'),
      },
      {
        id: 'linux-ocr',
        name: tr(lang, 'Quét chữ ảnh (Tesseract)', 'Offline OCR (Tesseract)'),
        available: Boolean(tesseract),
        mode: tesseract ? 'cli' : 'missing',
        detail: tesseract ? 'tesseract (vie+eng)' : tr(lang, 'Chưa cài tesseract-ocr', 'tesseract-ocr not installed'),
      },
    ];

    return {
      platform,
      extensionConnected: this.isExtensionRecentlyActive(),
      extensionLastSyncAt: this.lastExtensionSyncAt,
      extensionDir,
      hasBundledExtension,
      homebrewAvailable: false,
      cliHooksInstalled,
      tools,
      installHint: 'sudo apt install -y playerctl brightnessctl tesseract-ocr tesseract-ocr-vie',
    };
  }

  /**
   * Auto-detects the OS and installs or copies the recommended companion tools.
   * On macOS with Homebrew, installs `switchaudio-osx` and `brightness` then reloads the adapter.
   */
  public async installRecommendedOsTools(): Promise<{ ok: boolean; message: string }> {
    const lang = this.getLang();
    if (process.platform === 'win32') {
      return {
        ok: true,
        message: tr(lang, 'Windows đã có đầy đủ tính năng gốc — không cần cài thêm!', 'Windows is already 100% native!'),
      };
    }

    if (process.platform === 'darwin') {
      const brewPath = await resolveBinary('brew');
      if (!brewPath) {
        const cmd =
          '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" && brew install switchaudio-osx brightness';
        clipboard.writeText(cmd);
        return {
          ok: false,
          message: tr(
            lang,
            'Chưa thấy Homebrew — đã sao chép lệnh cài vào Clipboard, hãy dán vào Terminal (hoặc dùng tiếp API gốc của Apple).',
            'Homebrew not found — copied install command to Clipboard (native Apple APIs still work).',
          ),
        };
      }

      try {
        await execFileAsync(brewPath, ['install', 'switchaudio-osx', 'brightness'], {
          timeout: 120_000,
          env: buildShellEnv(),
        });
        await this.onReloadAdapter();
        return {
          ok: true,
          message: tr(
            lang,
            'Đã cài xong switchaudio-osx & brightness trên macOS và kích hoạt ngay!',
            'Installed switchaudio-osx & brightness on macOS and activated!',
          ),
        };
      } catch (err) {
        clipboard.writeText('brew install switchaudio-osx brightness');
        return {
          ok: false,
          message: tr(
            lang,
            `Không cài tự động được (${err instanceof Error ? err.message.slice(0, 60) : 'brew error'}) — đã chép lệnh vào Clipboard.`,
            `Auto-install failed — copied "brew install switchaudio-osx brightness" to Clipboard.`,
          ),
        };
      }
    }

    // Linux: copy distro-friendly package install command
    const hasPacman = (await resolveBinary('pacman')) !== null;
    const hasDnf = (await resolveBinary('dnf')) !== null;
    const cmd = hasPacman
      ? 'sudo pacman -S --needed playerctl brightnessctl tesseract tesseract-data-vie'
      : hasDnf
        ? 'sudo dnf install -y playerctl brightnessctl tesseract tesseract-langpack-vie'
        : 'sudo apt install -y playerctl brightnessctl tesseract-ocr tesseract-ocr-vie';
    clipboard.writeText(cmd);
    return {
      ok: true,
      message: tr(
        lang,
        'Đã sao chép lệnh cài gói Linux vào Clipboard — dán vào Terminal để chạy.',
        'Copied Linux package install command to Clipboard — paste in Terminal.',
      ),
    };
  }

  /** Opens OS Screen & System Audio permission panel (macOS) or Sound settings (Win/Linux). */
  public async openAudioCaptureSettings(): Promise<boolean> {
    try {
      if (process.platform === 'darwin') {
        await shell.openExternal(
          'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
        );
        return true;
      }
      if (process.platform === 'win32') {
        await shell.openExternal('ms-settings:sound');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Non-destructively installs cross-OS AI notification hooks for Claude Code (~/.claude/settings.json)
   * so Claude Code immediately notifies Axiom Island on Stop (task done) AND Notification (waiting/ask).
   */
  public async installAiCliHooks(): Promise<{ ok: boolean; installed: string[]; message: string }> {
    const lang = this.getLang();
    const port = this.getWebhookPort();
    const home = os.homedir();
    const installed: string[] = [];

    // 1) Claude Code (~/.claude/settings.json) — works identically on Windows, macOS, and Linux via curl
    const claudeDir = path.join(home, '.claude');
    const claudeSettingsPath = path.join(claudeDir, 'settings.json');
    try {
      await fs.mkdir(claudeDir, { recursive: true });
      let cfg: Record<string, unknown> = {};
      try {
        const raw = await fs.readFile(claudeSettingsPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') cfg = parsed as Record<string, unknown>;
      } catch {
        // Fresh file
      }

      const hooks = (cfg.hooks && typeof cfg.hooks === 'object'
        ? { ...(cfg.hooks as Record<string, unknown>) }
        : {}) as Record<string, unknown>;

      const hookCmd = `curl -sS -X POST http://127.0.0.1:${port}/ai -H "Content-Type: application/json" --data-binary @- >/dev/null 2>&1 || true`;
      const hookEntry = {
        hooks: [{ type: 'command', command: hookCmd }],
      };

      const ensureEvent = (evName: 'Stop' | 'Notification') => {
        const existing = Array.isArray(hooks[evName]) ? [...(hooks[evName] as unknown[])] : [];
        const alreadyHas = existing.some((item) => JSON.stringify(item).includes(`127.0.0.1:${port}/ai`));
        if (!alreadyHas) {
          existing.push(hookEntry);
          hooks[evName] = existing;
        }
      };

      ensureEvent('Stop');
      ensureEvent('Notification');
      cfg.hooks = hooks;

      await fs.writeFile(claudeSettingsPath, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');
      installed.push('Claude Code');
    } catch {
      // Ignore write failures
    }

    if (installed.length === 0) {
      return {
        ok: false,
        installed,
        message: tr(lang, 'Không ghi được cấu hình CLI hook.', 'Could not write CLI hook configuration.'),
      };
    }

    return {
      ok: true,
      installed,
      message: tr(
        lang,
        `Đã tự nối Hook thông báo cho ${installed.join(', ')} (Antigravity, Codex, VS Code Copilot, Cline & Roo Code tự quét sẵn).`,
        `Auto-wired hooks for ${installed.join(', ')} (Antigravity, Codex, VS Code Copilot, Cline & Roo Code are auto-watched).`,
      ),
    };
  }
}
