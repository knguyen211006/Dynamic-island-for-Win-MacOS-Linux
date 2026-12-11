import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type {
  AudioOutputDevice,
  BatteryTelemetry,
  BluetoothDeviceInfo,
  MediaControlCommand,
  MediaTrackInfo,
  QuickSystemAction,
} from '../../shared/types';
import {
  emptyMediaTrack,
  type NetworkThroughput,
  type PlatformAdapter,
  type VolumeState,
} from './base';

const execFileAsync = promisify(execFile);

async function runCmd(file: string, args: string[], timeout = 2000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout });
    return stdout.trim();
  } catch {
    return null;
  }
}

export class LinuxAdapter implements PlatformAdapter {
  public readonly platform = 'linux' as const;
  public readonly topMarginPx = 6;
  public readonly requiresCursorHitTestFallback = true;

  private batteryPath: string | null | undefined = undefined;
  private backlightPath: string | null | undefined = undefined;
  private audioBackend: 'wpctl' | 'pactl' | 'none' = 'none';
  private hasPlayerctl = false;
  private hasBluetoothctl = false;
  private hasBrightnessctl = false;
  private isWayland = false;
  private lastBattery: BatteryTelemetry = { hasBattery: false, percent: 100, charging: true };
  private lastBatteryPoll = 0;
  private lastBrightness: number | null = null;
  private lastBrightnessPoll = 0;
  private lastArtKey = '';
  private lastArtDataUrl: string | undefined = undefined;
  private prevRx = 0;
  private prevTx = 0;
  private prevNetTs = 0;

  public async init(): Promise<void> {
    this.isWayland = Boolean(
      process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE?.toLowerCase() === 'wayland',
    );
    const [hasWpctl, hasPactl, hasPlayer, hasBt, hasBright] = await Promise.all([
      runCmd('which', ['wpctl']),
      runCmd('which', ['pactl']),
      runCmd('which', ['playerctl']),
      runCmd('which', ['bluetoothctl']),
      runCmd('which', ['brightnessctl']),
    ]);
    this.audioBackend = hasWpctl !== null ? 'wpctl' : hasPactl !== null ? 'pactl' : 'none';
    this.hasPlayerctl = hasPlayer !== null;
    this.hasBluetoothctl = hasBt !== null;
    this.hasBrightnessctl = hasBright !== null;
    this.batteryPath = await this.discoverSysfsDir('/sys/class/power_supply', /^(BAT\d+|macsmc-battery)$/i);
    this.backlightPath = await this.discoverSysfsDir('/sys/class/backlight', /.+/);
    await this.getNetworkSpeed();
  }

  public async dispose(): Promise<void> {
    // Nothing to tear down
  }

  private async discoverSysfsDir(root: string, pattern: RegExp): Promise<string | null> {
    try {
      const entries = await fs.readdir(root);
      const match = entries.find((name) => pattern.test(name));
      return match ? path.join(root, match) : null;
    } catch {
      return null;
    }
  }

  private async resolveArtUrl(rawUrl: string): Promise<string | undefined> {
    if (!rawUrl) return undefined;
    if (rawUrl === this.lastArtKey) return this.lastArtDataUrl;
    this.lastArtKey = rawUrl;

    if (/^https?:\/\//i.test(rawUrl)) {
      this.lastArtDataUrl = rawUrl;
      return rawUrl;
    }
    if (rawUrl.startsWith('file://')) {
      try {
        const localPath = fileURLToPath(rawUrl);
        const buf = await fs.readFile(localPath);
        if (buf.length > 0 && buf.length <= 512 * 1024) {
          const ext = path.extname(localPath).toLowerCase();
          const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
          this.lastArtDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
          return this.lastArtDataUrl;
        }
      } catch {
        // Ignore unreadable local artwork
      }
    }
    this.lastArtDataUrl = undefined;
    return undefined;
  }

  public async getMediaTrack(): Promise<MediaTrackInfo> {
    if (!this.hasPlayerctl) return emptyMediaTrack();
    const out = await runCmd('playerctl', [
      'metadata',
      '--format',
      '{{status}}\t{{title}}\t{{artist}}\t{{album}}\t{{playerName}}\t{{mpris:artUrl}}\t{{position}}\t{{mpris:length}}',
    ]);
    if (!out) return emptyMediaTrack();
    const [statusRaw, title, artist, album, playerName, rawArt, rawPos, rawLen] = out.split('\t');
    const lower = (statusRaw ?? '').toLowerCase();
    const state =
      lower === 'playing' ? 'playing' : lower === 'paused' ? 'paused' : 'stopped';
    const artworkUrl = await this.resolveArtUrl(rawArt ?? '');
    const posUs = Number.parseFloat(rawPos ?? '');
    const lenUs = Number.parseFloat(rawLen ?? '');

    return {
      title: title ?? '',
      artist: artist ?? '',
      album: album ?? '',
      sourceApp: playerName ? playerName.charAt(0).toUpperCase() + playerName.slice(1) : 'MPRIS',
      artworkUrl,
      positionSec: Number.isFinite(posUs) && posUs >= 0 ? Math.round((posUs / 1_000_000) * 10) / 10 : undefined,
      durationSec: Number.isFinite(lenUs) && lenUs > 1_000_000 ? Math.round((lenUs / 1_000_000) * 10) / 10 : undefined,
      state,
      updatedAt: Date.now(),
    };
  }

  public async focusMediaSource(
    sourceApp: string,
    trackTitle: string,
    _targetPid?: number,
  ): Promise<boolean> {
    const low = sourceApp.toLowerCase();
    const candidates: string[] = [];
    if (trackTitle.trim()) candidates.push(trackTitle.trim().slice(0, 24));
    if (sourceApp.trim()) candidates.push(sourceApp.trim());
    if (low.includes('codex') || low.includes('claude') || low.includes('gemini')) {
      candidates.push('Visual Studio Code', 'Cursor', 'Antigravity', 'Terminal', 'Konsole', 'Alacritty', 'Kitty');
    } else if (low.includes('vscode') || low.includes('copilot') || low.includes('cline') || low.includes('roo')) {
      candidates.push('Visual Studio Code', 'Code', 'Cursor');
    } else if (low.includes('chatgpt')) {
      candidates.push('ChatGPT', 'Chrome', 'Firefox', 'Brave');
    }

    for (const q of [...new Set(candidates)]) {
      const wm = await runCmd('wmctrl', ['-a', q]);
      if (wm !== null) return true;
      const xdo = await runCmd('xdotool', ['search', '--name', q, 'windowactivate']);
      if (xdo !== null) return true;
    }
    return false;
  }

  public async sendMediaCommand(command: MediaControlCommand): Promise<boolean> {
    const arg =
      command === 'play-pause'
        ? 'play-pause'
        : command === 'next'
          ? 'next'
          : 'previous';
    const res = await runCmd('playerctl', [arg]);
    return res !== null;
  }

  public async getBattery(): Promise<BatteryTelemetry> {
    const now = Date.now();
    if (this.lastBatteryPoll > 0 && now - this.lastBatteryPoll < 12_000) {
      return this.lastBattery;
    }
    this.lastBatteryPoll = now;
    if (this.batteryPath === undefined) {
      this.batteryPath = await this.discoverSysfsDir('/sys/class/power_supply', /^(BAT\d+|macsmc-battery)$/i);
    }
    if (!this.batteryPath) {
      this.lastBattery = { hasBattery: false, percent: 100, charging: true };
      return this.lastBattery;
    }
    try {
      const [capStr, statusStr] = await Promise.all([
        fs.readFile(path.join(this.batteryPath, 'capacity'), 'utf8'),
        fs.readFile(path.join(this.batteryPath, 'status'), 'utf8'),
      ]);
      const percent = Math.min(100, Math.max(0, Number.parseInt(capStr.trim(), 10) || 0));
      const charging = /charging|full/i.test(statusStr) && !/discharging/i.test(statusStr);
      this.lastBattery = { hasBattery: true, percent, charging };
      return this.lastBattery;
    } catch {
      this.lastBattery = { hasBattery: false, percent: 100, charging: true };
      return this.lastBattery;
    }
  }

  public async getVolume(): Promise<VolumeState> {
    if (this.audioBackend === 'wpctl') {
      const out = await runCmd('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']);
      if (!out) return { percent: null, muted: false };
      const match = out.match(/Volume:\s*([0-9.]+)/);
      const muted = out.includes('[MUTED]');
      return {
        percent: match ? Math.min(100, Math.round(Number.parseFloat(match[1]) * 100)) : null,
        muted,
      };
    }

    if (this.audioBackend === 'pactl') {
      const [volOut, muteOut] = await Promise.all([
        runCmd('pactl', ['get-sink-volume', '@DEFAULT_SINK@']),
        runCmd('pactl', ['get-sink-mute', '@DEFAULT_SINK@']),
      ]);
      const pctMatch = volOut?.match(/(\d+)%/);
      return {
        percent: pctMatch ? Math.min(100, Number.parseInt(pctMatch[1], 10)) : null,
        muted: Boolean(muteOut && /yes/i.test(muteOut)),
      };
    }

    return { percent: null, muted: false };
  }

  public async setVolume(percent: number): Promise<VolumeState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (this.audioBackend === 'wpctl') {
      await runCmd('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${clamped}%`]);
      if (clamped > 0) await runCmd('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', '0']);
    } else if (this.audioBackend === 'pactl') {
      await runCmd('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${clamped}%`]);
      if (clamped > 0) await runCmd('pactl', ['set-sink-mute', '@DEFAULT_SINK@', '0']);
    }
    return this.getVolume();
  }

  public async toggleMute(): Promise<VolumeState> {
    if (this.audioBackend === 'wpctl') {
      await runCmd('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle']);
    } else if (this.audioBackend === 'pactl') {
      await runCmd('pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']);
    }
    return this.getVolume();
  }

  public async getMicMuted(): Promise<boolean | null> {
    if (this.audioBackend === 'wpctl') {
      const out = await runCmd('wpctl', ['get-volume', '@DEFAULT_AUDIO_SOURCE@']);
      return out ? out.includes('[MUTED]') : null;
    }
    if (this.audioBackend === 'pactl') {
      const out = await runCmd('pactl', ['get-source-mute', '@DEFAULT_SOURCE@']);
      return out ? /yes/i.test(out) : null;
    }
    return null;
  }

  public async toggleMicMute(): Promise<boolean | null> {
    if (this.audioBackend === 'wpctl') {
      await runCmd('wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', 'toggle']);
    } else if (this.audioBackend === 'pactl') {
      await runCmd('pactl', ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']);
    }
    return this.getMicMuted();
  }

  public async getBrightness(): Promise<number | null> {
    if (!this.backlightPath) return null;
    const now = Date.now();
    if (this.lastBrightnessPoll > 0 && now - this.lastBrightnessPoll < 15_000) {
      return this.lastBrightness;
    }
    this.lastBrightnessPoll = now;
    try {
      const [curStr, maxStr] = await Promise.all([
        fs.readFile(path.join(this.backlightPath, 'brightness'), 'utf8'),
        fs.readFile(path.join(this.backlightPath, 'max_brightness'), 'utf8'),
      ]);
      const cur = Number.parseInt(curStr.trim(), 10);
      const max = Number.parseInt(maxStr.trim(), 10);
      if (!max || Number.isNaN(cur)) return this.lastBrightness;
      this.lastBrightness = Math.min(100, Math.max(0, Math.round((cur / max) * 100)));
      return this.lastBrightness;
    } catch {
      return this.lastBrightness;
    }
  }

  public async setBrightness(percent: number): Promise<number | null> {
    if (!this.hasBrightnessctl) return null;
    const clamped = Math.max(5, Math.min(100, Math.round(percent)));
    const res = await runCmd('brightnessctl', ['set', `${clamped}%`]);
    if (res !== null) {
      this.lastBrightness = clamped;
      this.lastBrightnessPoll = Date.now();
      return clamped;
    }
    return null;
  }

  public async getNetworkSpeed(): Promise<NetworkThroughput> {
    try {
      const raw = await fs.readFile('/proc/net/dev', 'utf8');
      let rx = 0;
      let tx = 0;
      for (const line of raw.split(/\r?\n/).slice(2)) {
        const [ifacePart, rest] = line.split(':');
        if (!rest) continue;
        const iface = ifacePart.trim();
        if (iface === 'lo') continue;
        const cols = rest.trim().split(/\s+/);
        rx += Number.parseInt(cols[0], 10) || 0;
        tx += Number.parseInt(cols[8], 10) || 0;
      }
      const now = Date.now();
      if (this.prevNetTs === 0) {
        this.prevRx = rx;
        this.prevTx = tx;
        this.prevNetTs = now;
        return { rxBytesPerSec: 0, txBytesPerSec: 0 };
      }
      const elapsed = Math.max(0.2, (now - this.prevNetTs) / 1000);
      const rxRate = Math.max(0, Math.round((rx - this.prevRx) / elapsed));
      const txRate = Math.max(0, Math.round((tx - this.prevTx) / elapsed));
      this.prevRx = rx;
      this.prevTx = tx;
      this.prevNetTs = now;
      return { rxBytesPerSec: rxRate, txBytesPerSec: txRate };
    } catch {
      return { rxBytesPerSec: 0, txBytesPerSec: 0 };
    }
  }

  public async isFullscreenAppActive(): Promise<boolean> {
    if (this.isWayland) return false;
    const active = await runCmd('xprop', ['-root', '_NET_ACTIVE_WINDOW']);
    const match = active?.match(/0x[0-9a-f]+/i);
    if (!match) return false;
    const props = await runCmd('xprop', ['-id', match[0], '_NET_WM_STATE']);
    return Boolean(props && props.includes('_NET_WM_STATE_FULLSCREEN'));
  }

  public async listAudioOutputs(): Promise<AudioOutputDevice[]> {
    const [sinksRaw, defRaw] = await Promise.all([
      runCmd('pactl', ['list', 'short', 'sinks']),
      runCmd('pactl', ['get-default-sink']),
    ]);
    if (sinksRaw) {
      return sinksRaw
        .split(/\r?\n/)
        .map((line) => line.split('\t'))
        .filter((cols) => cols.length >= 2)
        .map((cols) => ({
          id: cols[1].trim(),
          name: cols[1].trim().replace(/^alsa_output\./, '').replace(/\./g, ' '),
          isDefault: cols[1].trim() === defRaw,
        }));
    }

    // Pure PipeWire fallback when pipewire-pulse / pactl is not installed
    if (this.audioBackend === 'wpctl') {
      const status = await runCmd('wpctl', ['status']);
      if (!status) return [];
      const out: AudioOutputDevice[] = [];
      let inSinks = false;
      for (const line of status.split(/\r?\n/)) {
        if (/Sinks:/i.test(line)) {
          inSinks = true;
          continue;
        }
        if (inSinks && /^\s*[├└│]*\s*(Sources|Filters|Streams|Video):/i.test(line)) {
          break;
        }
        if (!inSinks) continue;
        const m = line.match(/(\*)?\s*(\d+)\.\s+(.+?)(?:\s+\[vol:|$)/);
        if (m) {
          out.push({
            id: `wpctl:${m[2]}`,
            name: m[3].trim(),
            isDefault: Boolean(m[1]),
          });
        }
      }
      return out;
    }

    return [];
  }

  public async setAudioOutput(deviceId: string): Promise<AudioOutputDevice[]> {
    if (deviceId.startsWith('wpctl:')) {
      await runCmd('wpctl', ['set-default', deviceId.slice('wpctl:'.length)]);
    } else {
      await runCmd('pactl', ['set-default-sink', deviceId]);
    }
    return this.listAudioOutputs();
  }

  public async getBluetoothDevices(): Promise<BluetoothDeviceInfo[]> {
    if (!this.hasBluetoothctl) return [];
    const out = await runCmd('bluetoothctl', ['devices', 'Connected']);
    if (!out) return [];
    const list: BluetoothDeviceInfo[] = [];
    for (const line of out.split(/\r?\n/)) {
      const match = line.match(/^Device\s+([0-9A-F:]+)\s+(.+)$/i);
      if (!match) continue;
      list.push({
        id: match[1],
        name: match[2].trim(),
        connected: true,
        batteryPercent: null,
      });
    }
    return list;
  }

  public async runOcrOnImageFile(imagePath: string): Promise<string> {
    const vieEng = await runCmd('tesseract', [imagePath, 'stdout', '-l', 'vie+eng'], 8000);
    if (vieEng) return vieEng;
    const out = await runCmd('tesseract', [imagePath, 'stdout'], 8000);
    return out ?? '';
  }

  public async runQuickAction(action: QuickSystemAction): Promise<boolean> {
    if (action === 'screenshot') {
      // Wayland + X11 screenshot tools in order of popularity
      if (this.isWayland && (await runCmd('which', ['grim'])) !== null && (await runCmd('which', ['slurp'])) !== null) {
        execFile('sh', ['-c', 'grim -g "$(slurp)" - | wl-copy'], () => undefined);
        return true;
      }
      for (const [cmd, args] of [
        ['flameshot', ['gui']],
        ['spectacle', ['-r', '-b', '-c']],
        ['gnome-screenshot', ['-a', '-c']],
        ['xfce4-screenshooter', ['-r', '-c']],
      ] as const) {
        if ((await runCmd('which', [cmd])) !== null) {
          execFile(cmd, [...args], () => undefined);
          return true;
        }
      }
      return false;
    }
    if (action === 'lock') {
      const hasLoginctl = (await runCmd('which', ['loginctl'])) !== null;
      if (hasLoginctl) {
        execFile('loginctl', ['lock-session'], () => undefined);
        return true;
      }
      if ((await runCmd('which', ['xdg-screensaver'])) !== null) {
        execFile('xdg-screensaver', ['lock'], () => undefined);
        return true;
      }
      return false;
    }
    return false;
  }
}
