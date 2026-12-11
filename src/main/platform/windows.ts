import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { shell } from 'electron';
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
import { POWERSHELL_BRIDGE_SCRIPT } from './windowsBridgeScript';

const execFileAsync = promisify(execFile);

interface RpcRequest {
  id: number;
  cmd: string;
  arg?: number | string;
}

interface RpcResponse {
  id: number;
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

interface PendingRpc {
  resolve: (res: RpcResponse) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class WindowsAdapter implements PlatformAdapter {
  public readonly platform = 'win32' as const;
  public readonly topMarginPx = 8;
  public readonly requiresCursorHitTestFallback = false;

  private proc: ChildProcessWithoutNullStreams | null = null;
  private initPromise: Promise<void> | null = null;
  private ready = false;
  private disposed = false;
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  private restartTimer: NodeJS.Timeout | null = null;
  private lastBattery: BatteryTelemetry = { hasBattery: false, percent: 100, charging: true };
  private lastBatteryPoll = 0;
  private lastBrightness: number | null = null;
  private lastBrightnessPoll = 0;

  private get bridgeScriptPath(): string {
    return path.join(os.tmpdir(), `axiom-island-bridge-${process.pid}.ps1`);
  }

  private async sweepStaleBridgeScripts(): Promise<void> {
    try {
      const tmpDir = os.tmpdir();
      const entries = await fs.readdir(tmpDir);
      const cutoff = Date.now() - 60 * 60 * 1000;
      const ownName = path.basename(this.bridgeScriptPath);
      await Promise.all(
        entries
          .filter((name) => /^axiom-island-bridge-.*\.ps1$/i.test(name) && name !== ownName)
          .map(async (name) => {
            const full = path.join(tmpDir, name);
            try {
              const st = await fs.stat(full);
              if (st.mtimeMs < cutoff) {
                await fs.unlink(full);
              }
            } catch {
              // File in use or already removed
            }
          }),
      );
    } catch {
      // Ignore temp sweep errors
    }
  }

  public async init(): Promise<void> {
    if (this.ready && this.proc) return;
    if (this.initPromise) return this.initPromise;
    this.disposed = false;
    void this.sweepStaleBridgeScripts();
    this.initPromise = this.spawnBridge().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.flushPending(new Error('WindowsAdapter disposed'));
    if (this.proc) {
      try {
        this.proc.stdin.end();
        this.proc.kill();
      } catch {
        // Ignore teardown errors
      }
      this.proc = null;
    }
    this.ready = false;
    await fs.unlink(this.bridgeScriptPath).catch(() => undefined);
  }

  private async spawnBridge(): Promise<void> {
    if (this.disposed) return;

    const scriptPath = this.bridgeScriptPath;
    try {
      await fs.writeFile(scriptPath, `\uFEFF${POWERSHELL_BRIDGE_SCRIPT}`, 'utf8');
    } catch {
      return;
    }

    return new Promise((resolve) => {
      if (this.disposed) {
        resolve();
        return;
      }

      const child = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
      );

      this.proc = child;
      this.ready = false;

      let resolved = false;
      const finishInit = () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      };

      const bootTimeout = setTimeout(finishInit, 12_000);
      const rl = readline.createInterface({ input: child.stdout });

      rl.on('line', (line) => {
        const trimmed = line.replace(/^\uFEFF/, '').trim();
        if (!trimmed.startsWith('{')) return;
        try {
          const parsed = JSON.parse(trimmed) as { ready?: boolean } & RpcResponse;
          if (parsed.ready) {
            this.ready = true;
            clearTimeout(bootTimeout);
            finishInit();
            return;
          }
          if (typeof parsed.id === 'number') {
            const waiter = this.pending.get(parsed.id);
            if (waiter) {
              clearTimeout(waiter.timer);
              this.pending.delete(parsed.id);
              waiter.resolve(parsed);
            }
          }
        } catch {
          // Ignore non-JSON lines
        }
      });

      child.on('exit', () => {
        this.ready = false;
        this.proc = null;
        clearTimeout(bootTimeout);
        finishInit();
        this.flushPending(new Error('PowerShell bridge exited'));
        if (!this.disposed && !this.restartTimer) {
          this.restartTimer = setTimeout(() => {
            this.restartTimer = null;
            void this.spawnBridge();
          }, 3000);
        }
      });

      child.on('error', () => {
        this.ready = false;
        clearTimeout(bootTimeout);
        finishInit();
      });
    });
  }

  private flushPending(err: Error): void {
    for (const [, waiter] of this.pending) {
      clearTimeout(waiter.timer);
      waiter.reject(err);
    }
    this.pending.clear();
  }

  private rpc(cmd: string, arg?: number | string, timeoutMs = 3000): Promise<RpcResponse | null> {
    if (!this.proc || !this.ready || this.disposed) {
      return Promise.resolve(null);
    }

    const id = this.nextId++;
    const payload: RpcRequest = arg !== undefined ? { id, cmd, arg } : { id, cmd };

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (res) => resolve(res),
        reject: () => resolve(null),
        timer,
      });

      try {
        this.proc?.stdin.write(`${JSON.stringify(payload)}\n`);
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve(null);
      }
    });
  }

  private normalizeAppName(rawId: string): string {
    if (!rawId) return '';
    const lower = rawId.toLowerCase();
    if (lower.includes('spotify')) return 'Spotify';
    if (lower.includes('chrome')) return 'Chrome';
    if (lower.includes('msedge')) return 'Edge';
    if (lower.includes('firefox')) return 'Firefox';
    if (lower.includes('brave')) return 'Brave';
    if (lower.includes('opera')) return 'Opera';
    if (lower.includes('coccoc')) return 'Cốc Cốc';
    if (lower.includes('vlc')) return 'VLC';
    if (lower.includes('foobar')) return 'foobar2000';
    if (lower.includes('applemusic') || lower.includes('itunes')) return 'Apple Music';
    if (lower.includes('musicbee')) return 'MusicBee';
    if (lower.includes('aimp')) return 'AIMP';
    const tail = rawId.split(/[\\!._]/).filter(Boolean).pop() ?? rawId;
    return tail.replace(/\.exe$/i, '');
  }

  private toObjectArray(raw: unknown): Record<string, unknown>[] {
    if (Array.isArray(raw)) {
      return raw.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
    }
    if (typeof raw === 'object' && raw !== null) {
      return [raw as Record<string, unknown>];
    }
    return [];
  }

  public async getMediaTrack(): Promise<MediaTrackInfo> {
    const res = await this.rpc('media_get');
    if (!res?.ok || !res.data) return emptyMediaTrack();
    const stateRaw = String(res.data.state ?? 'unavailable');
    const state =
      stateRaw === 'playing' || stateRaw === 'paused' || stateRaw === 'stopped'
        ? stateRaw
        : 'unavailable';

    const art =
      typeof res.data.artworkUrl === 'string' && res.data.artworkUrl.startsWith('data:')
        ? res.data.artworkUrl
        : undefined;

    const posSec =
      typeof res.data.positionSec === 'number' && Number.isFinite(res.data.positionSec)
        ? res.data.positionSec
        : undefined;
    const durSec =
      typeof res.data.durationSec === 'number' && Number.isFinite(res.data.durationSec)
        ? res.data.durationSec
        : undefined;
    const rate =
      typeof res.data.playbackRate === 'number' &&
      Number.isFinite(res.data.playbackRate) &&
      res.data.playbackRate > 0.2
        ? res.data.playbackRate
        : 1;

    return {
      title: String(res.data.title ?? ''),
      artist: String(res.data.artist ?? ''),
      album: String(res.data.album ?? ''),
      sourceApp: this.normalizeAppName(String(res.data.sourceApp ?? '')),
      artworkUrl: art,
      positionSec: posSec,
      durationSec: durSec,
      playbackRate: rate,
      state,
      updatedAt: Date.now(),
    };
  }

  public async sendMediaCommand(command: MediaControlCommand): Promise<boolean> {
    const res = await this.rpc('media_cmd', command);
    return Boolean(res?.ok && res.data?.ok);
  }

  public async focusMediaSource(
    sourceApp: string,
    trackTitle: string,
    targetPid?: number,
  ): Promise<boolean> {
    const res = await this.rpc(
      'media_focus',
      JSON.stringify({
        sourceApp,
        title: trackTitle,
        targetPid: targetPid ?? 0,
        ignorePid: process.pid,
      }),
      3000,
    );
    return Boolean(res?.ok && res.data?.ok);
  }

  public async getBattery(): Promise<BatteryTelemetry> {
    const now = Date.now();
    if (now - this.lastBatteryPoll < 12_000 && this.lastBatteryPoll > 0) {
      return this.lastBattery;
    }
    const res = await this.rpc('battery_get');
    if (res?.ok && res.data) {
      this.lastBattery = {
        hasBattery: Boolean(res.data.hasBattery),
        percent: Number(res.data.percent ?? 100),
        charging: Boolean(res.data.charging),
      };
      this.lastBatteryPoll = now;
    }
    return this.lastBattery;
  }

  public async getVolume(): Promise<VolumeState> {
    const res = await this.rpc('volume_get');
    if (!res?.ok || !res.data) return { percent: null, muted: false };
    return {
      percent: typeof res.data.percent === 'number' ? res.data.percent : null,
      muted: Boolean(res.data.muted),
    };
  }

  public async setVolume(percent: number): Promise<VolumeState> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    const res = await this.rpc('volume_set', clamped);
    if (!res?.ok || !res.data) return { percent: clamped, muted: false };
    return {
      percent: typeof res.data.percent === 'number' ? res.data.percent : clamped,
      muted: Boolean(res.data.muted),
    };
  }

  public async toggleMute(): Promise<VolumeState> {
    const res = await this.rpc('volume_toggle_mute');
    if (!res?.ok || !res.data) return { percent: null, muted: false };
    return {
      percent: typeof res.data.percent === 'number' ? res.data.percent : null,
      muted: Boolean(res.data.muted),
    };
  }

  public async getMicMuted(): Promise<boolean | null> {
    const res = await this.rpc('mic_get');
    if (!res?.ok || !res.data || typeof res.data.muted !== 'boolean') return null;
    return res.data.muted;
  }

  public async toggleMicMute(): Promise<boolean | null> {
    const res = await this.rpc('mic_toggle');
    if (!res?.ok || !res.data || typeof res.data.muted !== 'boolean') return null;
    return res.data.muted;
  }

  public async getBrightness(): Promise<number | null> {
    const now = Date.now();
    if (now - this.lastBrightnessPoll < 15_000 && this.lastBrightnessPoll > 0) {
      return this.lastBrightness;
    }
    const res = await this.rpc('brightness_get');
    this.lastBrightnessPoll = now;
    this.lastBrightness =
      res?.ok && res.data && typeof res.data.percent === 'number' ? res.data.percent : null;
    return this.lastBrightness;
  }

  public async setBrightness(percent: number): Promise<number | null> {
    const clamped = Math.max(5, Math.min(100, Math.round(percent)));
    const res = await this.rpc('brightness_set', clamped);
    if (res?.ok && res.data && typeof res.data.percent === 'number') {
      this.lastBrightness = res.data.percent;
      this.lastBrightnessPoll = Date.now();
      return this.lastBrightness;
    }
    return null;
  }

  public async getNetworkSpeed(): Promise<NetworkThroughput> {
    const res = await this.rpc('net_get');
    if (!res?.ok || !res.data) return { rxBytesPerSec: 0, txBytesPerSec: 0 };
    return {
      rxBytesPerSec: Number(res.data.rxBytesPerSec ?? 0),
      txBytesPerSec: Number(res.data.txBytesPerSec ?? 0),
    };
  }

  public async isFullscreenAppActive(): Promise<boolean> {
    const res = await this.rpc('fullscreen_check', process.pid);
    return Boolean(res?.ok && res.data?.fullscreen);
  }

  public async listAudioOutputs(): Promise<AudioOutputDevice[]> {
    const res = await this.rpc('audio_outputs_list');
    const raw = res?.ok ? this.toObjectArray(res.data?.devices) : [];
    return raw
      .map((item) => ({
        id: String(item.id ?? ''),
        name: String(item.name ?? 'Loa mặc định'),
        isDefault: Boolean(item.isDefault),
      }))
      .filter((d) => d.id.length > 0);
  }

  public async setAudioOutput(deviceId: string): Promise<AudioOutputDevice[]> {
    const res = await this.rpc('audio_output_set', deviceId);
    const raw = res?.ok ? this.toObjectArray(res.data?.devices) : [];
    return raw
      .map((item) => ({
        id: String(item.id ?? ''),
        name: String(item.name ?? 'Loa mặc định'),
        isDefault: Boolean(item.isDefault),
      }))
      .filter((d) => d.id.length > 0);
  }

  public async getBluetoothDevices(): Promise<BluetoothDeviceInfo[]> {
    const script = `$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false); $r=@(); $devs=Get-PnpDevice -Class Bluetooth -Status OK | Where-Object { $_.FriendlyName -and $_.FriendlyName -notmatch 'Adapter|Enumerator|RFCOMM|Protocol|Radio|Generic|Microsoft Bluetooth' }; foreach($d in $devs){ $b=$null; $p=Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'; if($p -and $null -ne $p.Data){ $b=[int]$p.Data }; $r+=@{ id=[string]$d.InstanceId; name=[string]$d.FriendlyName; connected=$true; batteryPercent=$b } }; @{ devices=$r } | ConvertTo-Json -Compress -Depth 4`;
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
        { timeout: 9000, windowsHide: true },
      );
      const parsed = JSON.parse(stdout.replace(/^\uFEFF/, '').trim() || '{}') as {
        devices?: unknown;
      };
      const raw = this.toObjectArray(parsed.devices);
      const seen = new Set<string>();
      const list: BluetoothDeviceInfo[] = [];
      for (const item of raw) {
        const name = String(item.name ?? '').trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        list.push({
          id: String(item.id ?? name),
          name,
          connected: Boolean(item.connected),
          batteryPercent: typeof item.batteryPercent === 'number' ? item.batteryPercent : null,
        });
      }
      return list;
    } catch {
      return [];
    }
  }

  public async runOcrOnImageFile(imagePath: string): Promise<string> {
    const resolved = path.resolve(imagePath);
    const script = [
      `$ErrorActionPreference = 'Stop'`,
      `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)`,
      `Add-Type -AssemblyName System.Runtime.WindowsRuntime`,
      `$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]`,
      `$null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType=WindowsRuntime]`,
      `$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]`,
      `$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]`,
      `$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1') })[0]`,
      `function Await($op, $t) { $tk = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); if ($tk.Wait(8000)) { return $tk.Result } return $null }`,
      `$p = $env:AXIOM_OCR_PATH`,
      `if (-not (Test-Path -LiteralPath $p)) { Write-Output ''; exit 0 }`,
      `$bytes = [System.IO.File]::ReadAllBytes($p)`,
      `$mem = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream`,
      `$writer = New-Object Windows.Storage.Streams.DataWriter($mem.GetOutputStreamAt(0))`,
      `$writer.WriteBytes($bytes)`,
      `$null = Await ($writer.StoreAsync()) ([uint32])`,
      `$writer.DetachStream() | Out-Null`,
      `$mem.Seek(0)`,
      `$dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($mem)) ([Windows.Graphics.Imaging.BitmapDecoder])`,
      `if ($null -eq $dec) { $mem.Dispose(); Write-Output ''; exit 0 }`,
      `$bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])`,
      `$eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()`,
      `if ($null -eq $eng) { $lang = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | Select-Object -First 1; if ($lang) { $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang) } }`,
      `if ($null -eq $eng -or $null -eq $bmp) { $mem.Dispose(); Write-Output ''; exit 0 }`,
      `$res = Await ($eng.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])`,
      `$mem.Dispose()`,
      `$lines = @(); if ($res -and $res.Lines) { foreach ($ln in $res.Lines) { $lines += [string]$ln.Text } }`,
      `Write-Output ($lines -join [Environment]::NewLine)`,
    ].join('; ');

    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
        {
          timeout: 14_000,
          windowsHide: true,
          env: { ...process.env, AXIOM_OCR_PATH: resolved },
        },
      );
      return stdout.replace(/^\uFEFF/, '').trim();
    } catch {
      return '';
    }
  }

  public async sanitizeOverlayWindow(
    hwnd: string,
  ): Promise<{ beforeStyle: string; afterStyle: string } | null> {
    const res = await this.rpc('strip_chrome', hwnd, 2500);
    if (!res?.ok || !res.data) return null;
    return {
      beforeStyle: String(res.data.beforeStyle ?? ''),
      afterStyle: String(res.data.afterStyle ?? ''),
    };
  }

  public async runQuickAction(action: QuickSystemAction): Promise<boolean> {
    if (action === 'screenshot') {
      await shell.openExternal('ms-screenclip:');
      return true;
    }
    if (action === 'lock') {
      execFile('rundll32.exe', ['user32.dll,LockWorkStation'], () => undefined);
      return true;
    }
    return false;
  }
}
