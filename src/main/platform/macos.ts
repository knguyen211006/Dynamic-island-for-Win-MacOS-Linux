import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import path from 'node:path';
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

const MAC_BIN_SEARCH_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];

function buildMacEnv(): NodeJS.ProcessEnv {
  const cur = process.env.PATH || '';
  const merged = [...MAC_BIN_SEARCH_DIRS, ...cur.split(':').filter(Boolean)];
  return { ...process.env, PATH: [...new Set(merged)].join(':') };
}

function resolveMacBin(name: string): string | null {
  for (const dir of MAC_BIN_SEARCH_DIRS) {
    const p = path.join(dir, name);
    if (fsSync.existsSync(p)) return p;
  }
  return null;
}

async function runCmd(file: string, args: string[], timeout = 2500): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout, env: buildMacEnv() });
    return stdout.trim();
  } catch {
    return null;
  }
}

const MACOS_GET_BRIGHTNESS_JXA = `
ObjC.import('CoreGraphics');
ObjC.import('Foundation');
function run() {
  try {
    var b = $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/DisplayServices.framework');
    if (b) b.load;
    ObjC.bindFunction('DisplayServicesGetBrightness', ['int', ['unsigned int', 'float*']]);
    var mainId = $.CGMainDisplayID();
    var ref = Ref();
    var err = $.DisplayServicesGetBrightness(mainId, ref);
    if (err === 0 && typeof ref[0] === 'number' && !isNaN(ref[0])) {
      return String(Math.round(ref[0] * 100));
    }
  } catch (e) {}
  return '';
}
`;

const MACOS_SET_BRIGHTNESS_JXA = `
ObjC.import('CoreGraphics');
ObjC.import('Foundation');
function run(argv) {
  try {
    var val = parseFloat(argv[0]);
    if (isNaN(val)) return '';
    val = Math.max(0.05, Math.min(1.0, val));
    var b = $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/DisplayServices.framework');
    if (b) b.load;
    ObjC.bindFunction('DisplayServicesSetBrightness', ['int', ['unsigned int', 'float']]);
    var mainId = $.CGMainDisplayID();
    var err = $.DisplayServicesSetBrightness(mainId, val);
    return err === 0 ? 'ok' : '';
  } catch (e) { return ''; }
}
`;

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
  private brightnessCliPath: string | null = null;
  private switchAudioCliPath: string | null = null;
  private tesseractCliPath: string | null = null;
  private nativeBrightnessSupported: boolean | null = null;
  private lastAudioSettings: { vol: number | null; muted: boolean; inputVol: number | null; ts: number } | null = null;
  private lastBattery: BatteryTelemetry = { hasBattery: false, percent: 100, charging: true };
  private lastBatteryPoll = 0;
  private lastBrightness: number | null = null;
  private lastBrightnessPoll = 0;
  private prevRx = 0;
  private prevTx = 0;
  private prevNetTs = 0;

  public async init(): Promise<void> {
    const [b, s, t] = await Promise.all([
      Promise.resolve(resolveMacBin('brightness')).then((p) => p ?? runCmd('which', ['brightness'])),
      Promise.resolve(resolveMacBin('SwitchAudioSource')).then(
        (p) => p ?? runCmd('which', ['SwitchAudioSource']),
      ),
      Promise.resolve(resolveMacBin('tesseract')).then((p) => p ?? runCmd('which', ['tesseract'])),
    ]);
    this.brightnessCliPath = b || null;
    this.switchAudioCliPath = s || null;
    this.tesseractCliPath = t || null;
    this.nativeBrightnessSupported = null;
    this.lastBrightnessPoll = 0;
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

  public async focusMediaSource(
    sourceApp: string,
    _trackTitle: string,
    _targetPid?: number,
  ): Promise<boolean> {
    const low = (sourceApp || this.activeMediaApp).toLowerCase();
    const candidates: string[] = low.includes('antigravity')
      ? ['Antigravity', 'Visual Studio Code']
      : low.includes('codex')
        ? ['Codex', 'Antigravity', 'Visual Studio Code', 'Cursor', 'Warp', 'iTerm2', 'iTerm', 'Terminal']
        : low.includes('claude code')
          ? ['Claude', 'Visual Studio Code', 'Cursor', 'Antigravity', 'Warp', 'iTerm2', 'Terminal']
          : low.includes('gemini cli')
            ? ['Visual Studio Code', 'Antigravity', 'Cursor', 'Warp', 'iTerm2', 'Terminal']
            : low.includes('vscode') || low.includes('visual studio code') || low.includes('copilot') || low.includes('cline') || low.includes('roo')
              ? ['Visual Studio Code', 'Cursor', 'Windsurf']
              : low.includes('cursor')
                ? ['Cursor']
                : low.includes('windsurf')
                  ? ['Windsurf']
                  : low.includes('chatgpt')
                    ? ['ChatGPT', 'Google Chrome', 'Arc', 'Safari', 'Microsoft Edge', 'Brave Browser']
                    : low.includes('claude') && !low.includes('chrome')
                      ? ['Claude', 'Google Chrome', 'Arc', 'Safari']
                      : low.includes('chrome')
                        ? ['Google Chrome']
                        : low.includes('edge')
                          ? ['Microsoft Edge']
                          : low.includes('arc')
                            ? ['Arc']
                            : low.includes('vivaldi')
                              ? ['Vivaldi']
                              : low.includes('safari')
                                ? ['Safari']
                                : low.includes('firefox')
                                  ? ['Firefox']
                                  : low.includes('brave')
                                    ? ['Brave Browser']
                                    : low.includes('opera')
                                      ? ['Opera']
                                      : low.includes('vlc')
                                        ? ['VLC']
                                        : low.includes('music')
                                          ? ['Music']
                                          : ['Spotify'];

    const scriptLines = candidates
      .map(
        (appName) => `if application "${appName}" is running then
  tell application "${appName}" to activate
  return "ok"
end if`,
      )
      .join('\n');
    const out = await runCmd('osascript', ['-e', `${scriptLines}\nreturn ""`]);
    if (out === 'ok') return true;
    // Direct fallback activate for the primary candidate
    const direct = await runCmd('osascript', ['-e', `tell application "${candidates[0]}" to activate`]);
    return direct !== null;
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
    const now = Date.now();
    if (this.lastBatteryPoll > 0 && now - this.lastBatteryPoll < 12_000) {
      return this.lastBattery;
    }
    this.lastBatteryPoll = now;
    const out = await runCmd('pmset', ['-g', 'batt']);
    if (!out) return this.lastBattery;
    const pctMatch = out.match(/(\d+)%/);
    if (!pctMatch) {
      this.lastBattery = { hasBattery: false, percent: 100, charging: true };
      return this.lastBattery;
    }
    const charging = /AC Power|charging|charged/i.test(out) && !/discharging/i.test(out);
    this.lastBattery = {
      hasBattery: true,
      percent: Math.min(100, Math.max(0, Number.parseInt(pctMatch[1], 10))),
      charging,
    };
    return this.lastBattery;
  }

  private async queryAudioSettings(force = false): Promise<{
    vol: number | null;
    muted: boolean;
    inputVol: number | null;
  }> {
    const now = Date.now();
    if (!force && this.lastAudioSettings && now - this.lastAudioSettings.ts < 900) {
      return this.lastAudioSettings;
    }
    const out = await runCmd('osascript', [
      '-e',
      'set v to get volume settings\nreturn (output volume of v as string) & "," & (output muted of v as string) & "," & (input volume of v as string)',
    ]);
    if (!out) {
      return { vol: null, muted: false, inputVol: null };
    }
    const [volStr, mutedStr, inStr] = out.split(',');
    const parsedOut = Number.parseInt(volStr ?? '', 10);
    const parsedIn = Number.parseInt(inStr ?? '', 10);
    const next = {
      vol: Number.isNaN(parsedOut) ? null : Math.min(100, Math.max(0, parsedOut)),
      muted: mutedStr?.trim() === 'true',
      inputVol: Number.isNaN(parsedIn) ? null : Math.min(100, Math.max(0, parsedIn)),
      ts: now,
    };
    this.lastAudioSettings = next;
    return next;
  }

  public async getVolume(): Promise<VolumeState> {
    const s = await this.queryAudioSettings(false);
    return { percent: s.vol, muted: s.muted };
  }

  public async setVolume(percent: number): Promise<VolumeState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    await runCmd('osascript', [
      '-e',
      `set volume output volume ${clamped}${clamped > 0 ? ' without output muted' : ''}`,
    ]);
    const s = await this.queryAudioSettings(true);
    return { percent: s.vol, muted: s.muted };
  }

  public async toggleMute(): Promise<VolumeState> {
    await runCmd('osascript', [
      '-e',
      'set cur to output muted of (get volume settings)\nset volume output muted (not cur)',
    ]);
    const s = await this.queryAudioSettings(true);
    return { percent: s.vol, muted: s.muted };
  }

  public async getMicMuted(): Promise<boolean | null> {
    const s = await this.queryAudioSettings(false);
    return s.inputVol === null ? null : s.inputVol === 0;
  }

  public async toggleMicMute(): Promise<boolean | null> {
    const cur = await this.getMicMuted();
    if (cur === null) return null;
    const target = cur ? 75 : 0;
    await runCmd('osascript', ['-e', `set volume input volume ${target}`]);
    this.lastAudioSettings = null;
    return !cur;
  }

  public async getBrightness(): Promise<number | null> {
    const now = Date.now();
    if (this.lastBrightnessPoll > 0 && now - this.lastBrightnessPoll < 15_000) {
      return this.lastBrightness;
    }
    this.lastBrightnessPoll = now;

    // Tier 1: Homebrew `brightness` CLI if installed
    if (this.brightnessCliPath) {
      const out = await runCmd(this.brightnessCliPath, ['-l']);
      const match = out?.match(/brightness\s+([0-9.]+)/i);
      if (match) {
        this.lastBrightness = Math.min(100, Math.max(0, Math.round(Number.parseFloat(match[1]) * 100)));
        return this.lastBrightness;
      }
    }

    // Tier 2: Native Apple DisplayServices via JXA (zero external tools required; works on Apple Silicon & Intel)
    if (this.nativeBrightnessSupported !== false) {
      const out = await runCmd('osascript', ['-l', 'JavaScript', '-e', MACOS_GET_BRIGHTNESS_JXA], 2200);
      const parsed = out ? Number.parseInt(out, 10) : Number.NaN;
      if (!Number.isNaN(parsed)) {
        this.nativeBrightnessSupported = true;
        this.lastBrightness = Math.min(100, Math.max(0, parsed));
        return this.lastBrightness;
      }
      this.nativeBrightnessSupported = false;
    }

    return this.lastBrightness;
  }

  public async setBrightness(percent: number): Promise<number | null> {
    const clamped = Math.max(5, Math.min(100, Math.round(percent)));
    if (this.brightnessCliPath) {
      const ok = await runCmd(this.brightnessCliPath, [(clamped / 100).toFixed(2)]);
      if (ok !== null) {
        this.lastBrightness = clamped;
        this.lastBrightnessPoll = Date.now();
        return clamped;
      }
    }

    // Native Apple DisplayServices fallback
    const ok = await runCmd(
      'osascript',
      ['-l', 'JavaScript', '-e', MACOS_SET_BRIGHTNESS_JXA, (clamped / 100).toFixed(3)],
      2200,
    );
    if (ok === 'ok') {
      this.nativeBrightnessSupported = true;
      this.lastBrightness = clamped;
      this.lastBrightnessPoll = Date.now();
      return clamped;
    }
    return null;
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
    // Tier 1: Homebrew SwitchAudioSource CLI (instant + supports full switching)
    if (this.switchAudioCliPath) {
      const [allOut, curOut] = await Promise.all([
        runCmd(this.switchAudioCliPath, ['-a', '-t', 'output']),
        runCmd(this.switchAudioCliPath, ['-c', '-t', 'output']),
      ]);
      if (allOut) {
        return allOut
          .split(/\r?\n/)
          .map((name) => name.trim())
          .filter(Boolean)
          .map((name) => ({ id: name, name, isDefault: name === curOut }));
      }
    }

    // Tier 2: Built-in macOS system_profiler SPAudioDataType (zero install — lists all real speakers/AirPods)
    const raw = await runCmd('system_profiler', ['SPAudioDataType', '-json'], 4000);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as {
        SPAudioDataType?: Array<{ _items?: Array<Record<string, unknown>> }>;
      };
      const items = parsed.SPAudioDataType?.[0]?._items ?? [];
      const out: AudioOutputDevice[] = [];
      for (const item of items) {
        const hasOut =
          typeof item.coreaudio_device_output === 'number'
            ? item.coreaudio_device_output > 0
            : Boolean(item.coreaudio_output_source || item.coreaudio_default_audio_output_device);
        const name = String(item._name || '').trim();
        if (!hasOut || !name) continue;
        out.push({
          id: name,
          name,
          isDefault: item.coreaudio_default_audio_output_device === 'spaudio_yes',
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  public async setAudioOutput(deviceId: string): Promise<AudioOutputDevice[]> {
    if (this.switchAudioCliPath) {
      await runCmd(this.switchAudioCliPath, ['-s', deviceId, '-t', 'output']);
      return this.listAudioOutputs();
    }

    // Tier 2: Native macOS Sound Output switch via CoreAudio / Control Center AppleScript fallback
    const safeName = deviceId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const switchScript = `
tell application "System Events"
  tell process "ControlCenter"
    try
      click (first menu bar item of menu bar 1 whose description is "Sound")
      delay 0.25
      click (first checkbox of scroll area 1 of group 1 of window "Control Center" whose title contains "${safeName}")
      key code 53
    end try
  end tell
end tell
`;
    await runCmd('osascript', ['-e', switchScript], 3000);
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
    // 1) Native macOS Apple Vision OCR (zero external tools required; supports Vietnamese & English)
    const jxa = `
ObjC.import('Foundation');
ObjC.import('Vision');
ObjC.import('AppKit');
function run(argv) {
  var imgPath = argv[0];
  var nsImg = $.NSImage.alloc.initWithContentsOfFile(imgPath);
  if (!nsImg) return '';
  var tiff = nsImg.TIFFRepresentation;
  if (!tiff) return '';
  var bitmap = $.NSBitmapImageRep.imageRepWithData(tiff);
  var cgImg = bitmap.CGImage;
  var req = $.VNRecognizeTextRequest.alloc.init;
  req.recognitionLevel = $.VNRequestTextRecognitionLevelAccurate;
  req.usesLanguageCorrection = true;
  var handler = $.VNImageRequestHandler.alloc.initWithCGImageOptions(cgImg, $({}));
  var ok = handler.performRequestsError($([req]), null);
  if (!ok) return '';
  var results = req.results;
  var lines = [];
  for (var i = 0; i < results.count; i++) {
    var cand = results.objectAtIndex(i).topCandidates(1);
    if (cand.count > 0) lines.push(ObjC.unwrap(cand.objectAtIndex(0).string));
  }
  return lines.join('\\n');
}
`;
    const visionOut = await runCmd('osascript', ['-l', 'JavaScript', '-e', jxa, imagePath], 9000);
    if (visionOut && visionOut.trim().length > 0) return visionOut.trim();

    // 2) Fallback to Homebrew tesseract if available
    if (this.tesseractCliPath) {
      const out = await runCmd(this.tesseractCliPath, [imagePath, 'stdout'], 8000);
      return out ?? '';
    }
    return '';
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
