import fs from 'node:fs/promises';
import path from 'node:path';
import { app, clipboard, desktopCapturer, nativeImage, screen, session } from 'electron';
import type { ScreenSourceInfo } from '../../shared/types';

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export class ScreenCaptureService {
  private pendingSourceId: string | null = null;
  private pendingSystemAudio = true;

  /**
   * Registers Electron 35's modern DisplayMediaRequestHandler so `navigator.mediaDevices.getDisplayMedia`
   * streams real desktop frames + system loopback audio directly to MediaRecorder.
   */
  public registerDisplayMediaHandler(): void {
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen'] });
        const chosen =
          (this.pendingSourceId ? sources.find((s) => s.id === this.pendingSourceId) : null) ??
          sources[0];
        if (!chosen) {
          callback({});
          return;
        }
        // Enable native system audio loopback across all 3 OSes:
        // - Windows: WASAPI loopback
        // - macOS 13+: Apple ScreenCaptureKit / CoreAudio Process Tap (official OS permission)
        // - Linux: PipeWire / PulseAudio loopback
        callback(
          this.pendingSystemAudio
            ? { video: chosen, audio: 'loopback' }
            : { video: chosen },
        );
      } catch {
        callback({});
      }
    });
  }

  public prepareRecordingSource(sourceId: string, withSystemAudio: boolean): boolean {
    this.pendingSourceId = sourceId || null;
    this.pendingSystemAudio = Boolean(withSystemAudio);
    return true;
  }

  /**
   * Captures the primary display as a crisp PNG data URL for annotation / pinning.
   * Invoked strictly on explicit user action (never polled in background).
   */
  public async capturePrimaryDesktop(): Promise<string | null> {
    try {
      const display = screen.getPrimaryDisplay();
      const targetW = Math.min(1920, Math.round(display.size.width * Math.min(display.scaleFactor, 1.5)));
      const targetH = Math.min(1080, Math.round(display.size.height * Math.min(display.scaleFactor, 1.5)));
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: targetW, height: targetH },
      });
      const primary = sources[0];
      if (!primary || primary.thumbnail.isEmpty()) return null;
      return primary.thumbnail.toDataURL();
    } catch {
      return null;
    }
  }

  /** Lists available screens for the Screen Recorder. */
  public async listScreenSources(): Promise<ScreenSourceInfo[]> {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 240, height: 135 },
      });
      return sources.map((s) => ({
        id: s.id,
        name: s.name,
        thumbnailDataUrl: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
      }));
    } catch {
      return [];
    }
  }

  /** Saves an annotated PNG dataUrl to Desktop and/or copies it directly to clipboard. */
  public async saveAnnotatedImage(
    dataUrl: string,
    options: { copyToClipboard?: boolean; saveToDesktop?: boolean },
  ): Promise<{ savedPath: string | null; copied: boolean }> {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      return { savedPath: null, copied: false };
    }
    const img = nativeImage.createFromDataURL(dataUrl);
    if (img.isEmpty()) return { savedPath: null, copied: false };

    let copied = false;
    if (options.copyToClipboard) {
      clipboard.writeImage(img);
      copied = true;
    }

    let savedPath: string | null = null;
    if (options.saveToDesktop) {
      const outPath = path.join(app.getPath('desktop'), `axiom-shot-${stamp()}.png`);
      await fs.writeFile(outPath, img.toPNG());
      savedPath = outPath;
    }

    return { savedPath, copied };
  }

  /** Saves a recorded video (base64 dataUrl) to Desktop as .mp4 or .webm. */
  public async saveRecording(
    base64Video: string,
    ext: 'mp4' | 'webm' = 'webm',
  ): Promise<string | null> {
    if (!base64Video) return null;
    try {
      const idx = base64Video.indexOf(',');
      const pureB64 = idx >= 0 ? base64Video.slice(idx + 1) : base64Video;
      const buf = Buffer.from(pureB64, 'base64');
      if (buf.length === 0) return null;
      const safeExt = ext === 'mp4' ? 'mp4' : 'webm';
      const outPath = path.join(app.getPath('desktop'), `axiom-rec-${stamp()}.${safeExt}`);
      await fs.writeFile(outPath, buf);
      return outPath;
    } catch {
      return null;
    }
  }
}
