import os from 'node:os';
import type {
  AudioOutputDevice,
  BatteryTelemetry,
  BluetoothDeviceInfo,
  MediaControlCommand,
  MediaTrackInfo,
  QuickSystemAction,
  SupportedPlatform,
  SystemTelemetry,
} from '../../shared/types';

export interface VolumeState {
  percent: number | null;
  muted: boolean;
}

export interface NetworkThroughput {
  rxBytesPerSec: number;
  txBytesPerSec: number;
}

export interface PlatformAdapter {
  readonly platform: SupportedPlatform;
  readonly topMarginPx: number;
  readonly requiresCursorHitTestFallback: boolean;
  init(): Promise<void>;
  dispose(): Promise<void>;
  getMediaTrack(): Promise<MediaTrackInfo>;
  sendMediaCommand(command: MediaControlCommand): Promise<boolean>;
  focusMediaSource?(sourceApp: string, trackTitle: string, targetPid?: number): Promise<boolean>;
  getBattery(): Promise<BatteryTelemetry>;
  getVolume(): Promise<VolumeState>;
  setVolume(percent: number): Promise<VolumeState>;
  toggleMute(): Promise<VolumeState>;
  getMicMuted(): Promise<boolean | null>;
  toggleMicMute(): Promise<boolean | null>;
  getBrightness(): Promise<number | null>;
  setBrightness(percent: number): Promise<number | null>;
  getNetworkSpeed(): Promise<NetworkThroughput>;
  isFullscreenAppActive(): Promise<boolean>;
  listAudioOutputs(): Promise<AudioOutputDevice[]>;
  setAudioOutput(deviceId: string): Promise<AudioOutputDevice[]>;
  getBluetoothDevices(): Promise<BluetoothDeviceInfo[]>;
  runOcrOnImageFile(imagePath: string): Promise<string>;
  runQuickAction(action: QuickSystemAction): Promise<boolean>;
  sanitizeOverlayWindow?(hwnd: string): Promise<{ beforeStyle: string; afterStyle: string } | null>;
}

interface CpuTickSnapshot {
  idle: number;
  total: number;
}

export class CpuTelemetrySampler {
  private previous: CpuTickSnapshot[] = [];

  constructor() {
    this.previous = this.capture();
  }

  private capture(): CpuTickSnapshot[] {
    return os.cpus().map((cpu) => {
      const { user, nice, sys, idle, irq } = cpu.times;
      const total = user + nice + sys + idle + irq;
      return { idle, total };
    });
  }

  public sample(): { averagePercent: number; coreLoads: number[] } {
    const current = this.capture();
    if (this.previous.length !== current.length) {
      this.previous = current;
      return { averagePercent: 0, coreLoads: current.map(() => 0) };
    }

    const coreLoads: number[] = [];
    let totalIdleDelta = 0;
    let totalTickDelta = 0;

    for (let i = 0; i < current.length; i++) {
      const prev = this.previous[i];
      const curr = current[i];
      const idleDelta = Math.max(0, curr.idle - prev.idle);
      const totalDelta = Math.max(1, curr.total - prev.total);
      totalIdleDelta += idleDelta;
      totalTickDelta += totalDelta;
      const load = Math.round(((totalDelta - idleDelta) / totalDelta) * 100);
      coreLoads.push(Math.min(100, Math.max(0, load)));
    }

    this.previous = current;
    const averagePercent =
      totalTickDelta > 0
        ? Math.min(
            100,
            Math.max(0, Math.round(((totalTickDelta - totalIdleDelta) / totalTickDelta) * 100)),
          )
        : 0;

    return { averagePercent, coreLoads };
  }
}

export function buildBaseTelemetry(
  platform: SupportedPlatform,
  cpuSampler: CpuTelemetrySampler,
  battery: BatteryTelemetry,
  volume: VolumeState,
  micMuted: boolean | null,
  brightnessPercent: number | null,
  network: NetworkThroughput,
): SystemTelemetry {
  const { averagePercent, coreLoads } = cpuSampler.sample();
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const gb = 1024 * 1024 * 1024;

  return {
    platform,
    arch: os.arch(),
    hostname: os.hostname(),
    cpuPercent: averagePercent,
    coreLoads,
    memoryUsedGb: Number((usedBytes / gb).toFixed(2)),
    memoryTotalGb: Number((totalBytes / gb).toFixed(2)),
    memoryPercent: totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0,
    uptimeSeconds: Math.floor(os.uptime()),
    battery,
    volumePercent: volume.percent,
    muted: volume.muted,
    micMuted,
    brightnessPercent,
    netRxBytesPerSec: network.rxBytesPerSec,
    netTxBytesPerSec: network.txBytesPerSec,
    timestamp: Date.now(),
  };
}

export function emptyMediaTrack(): MediaTrackInfo {
  return {
    title: '',
    artist: '',
    album: '',
    sourceApp: '',
    artworkUrl: undefined,
    state: 'unavailable',
    updatedAt: Date.now(),
  };
}
