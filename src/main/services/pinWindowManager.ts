import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow, nativeImage, screen } from 'electron';

/**
 * Manages lightweight frameless always-on-top floating image pin windows on the desktop.
 * Uses temp HTML files (instead of data: URLs) so large 1080p/4K screenshots never hit Chromium URL limits.
 * Users can drag, resize, adjust opacity with mouse wheel, or close with double-click / Esc / X button.
 */
export class PinWindowManager {
  private readonly windows = new Map<BrowserWindow, string>();

  constructor() {
    void this.sweepOrphanedPinFiles();
  }

  private async sweepOrphanedPinFiles(): Promise<void> {
    try {
      const tmpDir = os.tmpdir();
      const entries = await fs.promises.readdir(tmpDir);
      const cutoff = Date.now() - 6 * 60 * 60 * 1000;
      await Promise.all(
        entries
          .filter((name) => /^axiom-pin-.*\.html$/i.test(name))
          .map(async (name) => {
            const full = path.join(tmpDir, name);
            try {
              const st = await fs.promises.stat(full);
              if (st.mtimeMs < cutoff) await fs.promises.unlink(full);
            } catch {
              // Ignore
            }
          }),
      );
    } catch {
      // Ignore
    }
  }

  public pinImage(dataUrl: string, title = 'Axiom Pin', hideFromCapture = false): boolean {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
    const img = nativeImage.createFromDataURL(dataUrl);
    if (img.isEmpty()) return false;

    const size = img.getSize();
    const display = screen.getPrimaryDisplay().workArea;
    const maxW = Math.min(540, Math.round(display.width * 0.42));
    const maxH = Math.min(420, Math.round(display.height * 0.45));
    const ratio = Math.min(1, maxW / Math.max(1, size.width), maxH / Math.max(1, size.height));
    const width = Math.max(180, Math.round(size.width * ratio));
    const height = Math.max(120, Math.round(size.height * ratio));

    const offset = (this.windows.size % 5) * 24;
    const win = new BrowserWindow({
      width,
      height,
      x: display.x + display.width - width - 32 - offset,
      y: display.y + 72 + offset,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: true,
      movable: true,
      skipTaskbar: true,
      hasShadow: true,
      title,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setAlwaysOnTop(true, 'floating');
    win.setContentProtection(hideFromCapture);

    const safeTitle = title.replace(/[<>&"']/g, '');
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
    background: transparent; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  }
  .frame {
    position: relative; width: 100%; height: 100%; border-radius: 14px; overflow: hidden;
    border: 1.5px solid rgba(56, 189, 248, 0.55); background: #0b0f17;
    box-sizing: border-box; -webkit-app-region: drag;
  }
  img {
    width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none;
  }
  .bar {
    position: absolute; top: 6px; right: 6px; display: flex; gap: 5px;
    opacity: 0; transition: opacity 160ms ease; -webkit-app-region: no-drag;
  }
  .frame:hover .bar { opacity: 1; }
  button {
    border: 1px solid rgba(255,255,255,0.22); background: rgba(9, 11, 16, 0.82); color: #f8fafc;
    border-radius: 999px; width: 24px; height: 24px; font-size: 12px; font-weight: 700;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  }
  button:hover { background: rgba(251, 113, 133, 0.85); }
  .hint {
    position: absolute; left: 8px; bottom: 6px; font-size: 10px; color: rgba(248,250,252,0.75);
    background: rgba(9, 11, 16, 0.7); padding: 2px 7px; border-radius: 999px;
    opacity: 0; transition: opacity 160ms ease; pointer-events: none;
  }
  .frame:hover .hint { opacity: 1; }
</style>
</head>
<body>
  <div class="frame" id="frame">
    <img src="${dataUrl}" alt="${safeTitle}" />
    <div class="bar">
      <button id="closeBtn" title="Close (Esc)">✕</button>
    </div>
    <div class="hint">Kéo để di chuyển • Cuộn chuột chỉnh độ mờ • Esc / Nhấp đúp đóng</div>
  </div>
  <script>
    let op = 1;
    const frame = document.getElementById('frame');
    document.getElementById('closeBtn').addEventListener('click', () => window.close());
    window.addEventListener('dblclick', () => window.close());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
    window.addEventListener('wheel', (e) => {
      op = Math.max(0.28, Math.min(1, op + (e.deltaY < 0 ? 0.08 : -0.08)));
      frame.style.opacity = String(op);
    }, { passive: true });
  </script>
</body>
</html>`;

    const tmpHtml = path.join(os.tmpdir(), `axiom-pin-${crypto.randomUUID()}.html`);
    try {
      fs.writeFileSync(tmpHtml, html, 'utf8');
      void win.loadFile(tmpHtml);
    } catch {
      win.destroy();
      return false;
    }

    this.windows.set(win, tmpHtml);
    win.on('closed', () => {
      const fileToClean = this.windows.get(win);
      this.windows.delete(win);
      if (fileToClean) {
        fs.promises.unlink(fileToClean).catch(() => undefined);
      }
    });
    return true;
  }

  public setContentProtectionAll(enabled: boolean): void {
    for (const win of this.windows.keys()) {
      if (!win.isDestroyed()) {
        win.setContentProtection(enabled);
      }
    }
  }

  public closeAll(): void {
    for (const [win, tmpFile] of this.windows.entries()) {
      if (!win.isDestroyed()) win.close();
      fs.promises.unlink(tmpFile).catch(() => undefined);
    }
    this.windows.clear();
  }
}
