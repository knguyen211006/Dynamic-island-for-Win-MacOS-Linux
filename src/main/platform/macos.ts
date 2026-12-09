import { execFile } from 'node:child_process';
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

async function runCmd(file: string, args: string[], timeout = 2500): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout });
    return stdout.trim();
  } catch {
    return null;
  }
}

const MACOS_MEDIA_QUERY = `
if application "Spotify" is running then
  tell application "Spotify"
    set pState to (player state as string)
    if pState is "playing" or pState is "paused" then
      set tName to name of current track
      set tArtist to artist of current track
      set tAlbum to album of current track
      set tArt to ""
      try
        set tArt to artwork url of current track
      end try
      set tPos to 0
      set tDur to 0
      try
        set tPos to player position
        set tDur to (duration of current track) / 1000
      end try
      return "Spotify" & linefeed & pState & linefeed & tName & linefeed & tArtist & linefeed & tAlbum & linefeed & tArt & linefeed & tPos & linefeed & tDur
    end if
  end tell
end if
if application "Music" is running then
  tell application "Music"
    set pState to (player state as string)
    if pState is "playing" or pState is "paused" then
      set tName to name of current track
      set tArtist to artist of current track
      set tAlbum to album of current track
      set tPos to 0
      set tDur to 0
      try
        set tPos to player position
        set tDur to duration of current track
      end try
      return "Music" & linefeed & pState & linefeed & tName & linefeed & tArtist & linefeed & tAlbum & linefeed & "" & linefeed & tPos & linefeed & tDur
    end if
  end tell
end if
return ""
`;

export class MacOSAdapter implements PlatformAdapter {
  public readonly platform = 'darwin' as const;
  public readonly topMarginPx = 0;
  public readonly requiresCursorHitTestFallback = false;

  private activeMediaApp: 'Spotify' | 'Music' = 'Spotify';
  private prevRx = 0;
  private prevTx = 0;
  private prevNetTs = 0;

  public async init(): Promise<void> {
    await this.getNetworkSpeed();
  }

  public async dispose(): Promise<void> {
    // Nothing to tear down
  }

  public async getMediaTrack(): Promise<MediaTrackInfo> {
    const out = await runCmd('osascript', ['-e', MACOS_MEDIA_QUERY]);
    if (!out) return emptyMediaTrack();
    const lines = out.split(/\r?\n/);
    if (lines.length < 3) return emptyMediaTrack();

    const sourceApp = lines[0] === 'Music' ? 'Music' : 'Spotify';
    this.activeMediaApp = sourceApp;
    const rawState = lines[1].toLowerCase();
    const state = rawState === 'playing' ? 'playing' : rawState === 'paused' ? 'paused' : 'stopped';
    const art = lines[5]?.trim();
    const pos = Number.parseFloat(lines[6] ?? '');
    const dur = Number.parseFloat(lines[7] ?? '');

    return {
      sourceApp,
      state,
      title: lines[2] ?? '',
      artist: lines[3] ?? '',
      album: lines[4] ?? '',
      artworkUrl: art && /^https?:\/\//i.test(art) ? art : undefined,
      positionSec: Number.isFinite(pos) && pos >= 0 ? Math.round(pos * 10) / 10 : undefined,
      durationSec: Number.isFinite(dur) && dur > 1 ? Math.round(dur * 10) / 10 : undefined,
      updatedAt: Date.now(),
    };
  }

  public async focusMediaSource(sourceApp: string, _trackTitle: string): Promise<boolean> {
    const low = (sourceApp || this.activeMediaApp).toLowerCase();
    const target = low.includes('chrome')
      ? 'Google Chrome'
      : low.includes('safari')
        ? 'Safari'
        : low.includes('firefox')
          ? 'Firefox'
          : low.includes('brave')
            ? 'Brave Browser'
            : low.includes('music')
              ? 'Music'
              : 'Spotify';
    const out = await runCmd('osascript', ['-e', `tell application "${target}" to activate`]);
    return out !== null;
  }

  public async sendMediaCommand(command: MediaControlCommand): Promise<boolean> {
    const verb =
      command === 'play-pause'
        ? 'playpause'
        : command === 'next'
          ? 'next track'
          : 'previous track';
    const script = `
if application "${this.activeMediaApp}" is running then
  tell application "${this.activeMediaApp}" to ${verb}
  return "ok"
end if
if application "Music" is running then
  tell application "Music" to ${verb}
  return "ok"
end if
return ""
`;
    const out = await runCmd('osascript', ['-e', script]);
    return out === 'ok';
  }

  public async getBattery(): Promise<BatteryTelemetry> {
    const out = await runCmd('pmset', ['-g', 'batt']);
    if (!out) return { hasBattery: false, percent: 100, charging: true };
    const pctMatch = out.match(/(\d+)%/);
    if (!pctMatch) return { hasBattery: false, percent: 100, charging: true };
    const charging = /AC Power|charging|charged/i.test(out) && !/discharging/i.test(out);
    return {
      hasBattery: true,
      percent: Math.min(100, Math.max(0, Number.parseInt(pctMatch[1], 10))),
      charging,
    };
  }

  public async getVolume(): Promise<VolumeState> {
    const out = await runCmd('osascript', [
      '-e',
      'set v to get volume settings\nreturn (output volume of v as string) & "," & (output muted of v as string)',
    ]);
    if (!out) return { percent: null, muted: false };
    const [volStr, mutedStr] = out.split(',');
    const parsed = Number.parseInt(volStr ?? '', 10);
    return {
      percent: Number.isNaN(parsed) ? null : Math.min(100, Math.max(0, parsed)),
      muted: mutedStr?.trim() === 'true',
    };
  }

  public async setVolume(percent: number): Promise<VolumeState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    await runCmd('osascript', [
      '-e',
      `set volume output volume ${clamped}${clamped > 0 ? ' without output muted' : ''}`,
    ]);
    return this.getVolume();
  }

  public async toggleMute(): Promise<VolumeState> {
    await runCmd('osascript', [
      '-e',
      'set cur to output muted of (get volume settings)\nset volume output muted (not cur)',
    ]);
    return this.getVolume();
  }

  public async getMicMuted(): Promise<boolean | null> {
    const out = await runCmd('osascript', ['-e', 'input volume of (get volume settings)']);
    if (out === null) return null;
    const val = Number.parseInt(out, 10);
    return Number.isNaN(val) ? null : val === 0;
  }

  public async toggleMicMute(): Promise<boolean | null> {
    const cur = await this.getMicMuted();
    if (cur === null) return null;
    const target = cur ? 75 : 0;
    await runCmd('osascript', ['-e', `set volume input volume ${target}`]);
    return !cur;
  }

  public async getBrightness(): Promise<number | null> {
    const out = await runCmd('brightness', ['-l']);
    if (!out) return null;
    const match = out.match(/brightness\s+([0-9.]+)/i);
    if (!match) return null;
    return Math.min(100, Math.max(0, Math.round(Number.parseFloat(match[1]) * 100)));
  }

  public async setBrightness(percent: number): Promise<number | null> {
    const clamped = Math.max(5, Math.min(100, Math.round(percent)));
    const ok = await runCmd('brightness', [(clamped / 100).toFixed(2)]);
    return ok !== null ? clamped : null;
  }

  public async getNetworkSpeed(): Promise<NetworkThroughput> {
    const out = await runCmd('netstat', ['-ibn']);
    if (!out) return { rxBytesPerSec: 0, txBytesPerSec: 0 };
    let rx = 0;
    let tx = 0;
    const seenIfaces = new Set<string>();
    for (const line of out.split(/\r?\n/)) {
      if (!line.startsWith('en')) continue;
      const cols = line.trim().split(/\s+/);
      if (cols.length < 10) continue;
      if (seenIfaces.has(cols[0])) continue;
      seenIfaces.add(cols[0]);
      rx += Number.parseInt(cols[6], 10) || 0;
      tx += Number.parseInt(cols[9], 10) || 0;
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
  }

  public async isFullscreenAppActive(): Promise<boolean> {
    const out = await runCmd('osascript', [
      '-e',
      'tell application "System Events" to get value of attribute "AXFullScreen" of front window of (first application process whose frontmost is true)',
    ]);
    return out === 'true';
  }

  public async listAudioOutputs(): Promise<AudioOutputDevice[]> {
    const allOut = await runCmd('SwitchAudioSource', ['-a', '-t', 'output']);
    const curOut = await runCmd('SwitchAudioSource', ['-c', '-t', 'output']);
    if (!allOut) return [];
    return allOut
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ id: name, name, isDefault: name === curOut }));
  }

  public async setAudioOutput(deviceId: string): Promise<AudioOutputDevice[]> {
    await runCmd('SwitchAudioSource', ['-s', deviceId, '-t', 'output']);
    return this.listAudioOutputs();
  }

  public async getBluetoothDevices(): Promise<BluetoothDeviceInfo[]> {
    const out = await runCmd('system_profiler', ['SPBluetoothDataType', '-json'], 4000);
    if (!out) return [];
    try {
      const parsed = JSON.parse(out) as {
        SPBluetoothDataType?: Array<{ device_connected?: Array<Record<string, Record<string, string>>> }>;
      };
      const connectedGroups = parsed.SPBluetoothDataType?.[0]?.device_connected ?? [];
      const list: BluetoothDeviceInfo[] = [];
      for (const group of connectedGroups) {
        for (const [name, details] of Object.entries(group)) {
          const batStr = details.device_batteryLevelMain ?? details.device_batteryLevelLeft ?? '';
          const match = batStr.match(/(\d+)/);
          list.push({
            id: details.device_address || name,
            name,
            connected: true,
            batteryPercent: match ? Number.parseInt(match[1], 10) : null,
          });
        }
      }
      return list;
    } catch {
      return [];
    }
  }

  public async runOcrOnImageFile(imagePath: string): Promise<string> {
    const out = await runCmd('tesseract', [imagePath, 'stdout'], 8000);
    return out ?? '';
  }

  public async runQuickAction(action: QuickSystemAction): Promise<boolean> {
    if (action === 'screenshot') {
      execFile('screencapture', ['-i', '-c'], () => undefined);
      return true;
    }
    if (action === 'lock') {
      execFile('pmset', ['displaysleepnow'], () => undefined);
      return true;
    }
    return false;
  }
}
