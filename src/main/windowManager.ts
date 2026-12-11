import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, nativeImage, screen, type Display } from 'electron';
import { OVERLAY_HEIGHT, OVERLAY_WIDTH } from '../shared/defaults';
import type { DisplayDescriptor, IslandDisplayStyle, IslandPosition, IslandRect } from '../shared/types';
import { buildRoundedRectShape } from '../shared/windowShape';
import type { PlatformAdapter } from './platform';

const INITIAL_PILL_BOUNDS: IslandRect = {
  x: Math.round((OVERLAY_WIDTH - 280) / 2),
  y: 6,
  width: 280,
  height: 36,
  radius: 18,
};

export class IslandWindowManager {
  private window: BrowserWindow | null = null;
  private activeDisplayId: number | null = null;
  private cachedDisplay: Display | null = null;
  private cachedWinBounds: { x: number; y: number } | null = null;
  private position: IslandPosition = 'center';
  private displayStyle: IslandDisplayStyle = 'pill';
  private hideFromCapture = false;
  private islandBounds: IslandRect = { ...INITIAL_PILL_BOUNDS };
  private lastShapeKey = '';
  private lastShapeRectCount = 0;
  private isIgnoringMouse = true;
  private cursorPollTimer: NodeJS.Timeout | null = null;
  private pointerLockedByRenderer = false;
  private isExpanded = false;
  private isPinned = false;
  private expandedAt = 0;
  private suppressBlurCount = 0;
  private rendererBlurSuppressed = false;
  private rendererBlurTimer: NodeJS.Timeout | null = null;
  private userHidden = false;
  private fullscreenHidden = false;
  private hoverToPeek = true;
  private topEdgeHoverSince = 0;
  private peekTriggered = false;

  private readonly displayListeners = new Set<(displays: DisplayDescriptor[]) => void>();
  private readonly outsideClickListeners = new Set<() => void>();
  private readonly peekListeners = new Set<() => void>();

  constructor(private readonly adapter: PlatformAdapter) {}

  public get browserWindow(): BrowserWindow | null {
    return this.window;
  }

  public get expanded(): boolean {
    return this.isExpanded;
  }

  public subscribeDisplays(listener: (displays: DisplayDescriptor[]) => void): () => void {
    this.displayListeners.add(listener);
    return () => this.displayListeners.delete(listener);
  }

  public onOutsideClickCollapse(listener: () => void): () => void {
    this.outsideClickListeners.add(listener);
    return () => this.outsideClickListeners.delete(listener);
  }

  public onPeekOpen(listener: () => void): () => void {
    this.peekListeners.add(listener);
    return () => this.peekListeners.delete(listener);
  }

  public setPosition(pos: IslandPosition): void {
    if (this.position === pos) return;
    this.position = pos;
    this.reposition();
  }

  public setDisplayStyle(style: IslandDisplayStyle): void {
    if (this.displayStyle === style) return;
    this.displayStyle = style;
    this.islandBounds = { ...this.islandBounds, flatTop: style === 'notch' };
    this.reposition();
    this.applyWindowShape(this.islandBounds, true);
  }

  public setContentProtection(enabled: boolean): void {
    this.hideFromCapture = enabled;
    if (this.window && !this.window.isDestroyed()) {
      this.window.setContentProtection(enabled);
    }
  }

  public setHoverToPeek(enabled: boolean): void {
    this.hoverToPeek = enabled;
  }

  public setFullscreenHidden(hidden: boolean): void {
    if (this.fullscreenHidden === hidden) return;
    this.fullscreenHidden = hidden;
    this.syncVisibility();
  }

  public setBlurSuppressed(suppressed: boolean): void {
    if (this.rendererBlurTimer) {
      clearTimeout(this.rendererBlurTimer);
      this.rendererBlurTimer = null;
    }
    this.rendererBlurSuppressed = suppressed;
    if (suppressed) {
      // Safety valve so a missed blur/change event can never freeze auto-collapse permanently
      this.rendererBlurTimer = setTimeout(() => {
        this.rendererBlurSuppressed = false;
        this.rendererBlurTimer = null;
      }, 20_000);
    }
  }

  public async withBlurSuppressed<T>(fn: () => Promise<T>): Promise<T> {
    this.suppressBlurCount++;
    try {
      return await fn();
    } finally {
      setTimeout(() => {
        this.suppressBlurCount = Math.max(0, this.suppressBlurCount - 1);
      }, 280);
    }
  }

  public setExpandedState(expanded: boolean, pinned: boolean): void {
    const opening = expanded && !this.isExpanded;
    this.isExpanded = expanded;
    this.isPinned = pinned;
    if (opening) {
      this.expandedAt = Date.now();
    }
    if (expanded && this.window && !this.window.isDestroyed()) {
      if (!this.window.isVisible()) {
        this.window.show();
      }
      this.window.focus();
    }
  }

  public create(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) {
      return this.window;
    }

    const display = this.resolveActiveDisplay();
    this.activeDisplayId = display.id;
    const { x, y } = this.computeOrigin(display);

    const appIconPath = path.join(__dirname, '..', 'assets', 'icon.png');
    const appIcon = fs.existsSync(appIconPath) ? nativeImage.createFromPath(appIconPath) : null;

    const win = new BrowserWindow({
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT,
      x,
      y,
      title: '',
      ...(appIcon && !appIcon.isEmpty() ? { icon: appIcon } : {}),
      frame: false,
      thickFrame: false,
      roundedCorners: false,
      autoHideMenuBar: true,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      focusable: true,
      show: false,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    win.setMenu(null);
    win.setMenuBarVisibility(false);
    win.setTitle('');
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setContentProtection(this.hideFromCapture);
    win.setIgnoreMouseEvents(true, { forward: true });
    this.isIgnoringMouse = true;
    this.window = win;
    this.applyWindowShape(this.islandBounds, true);

    if (process.platform === 'darwin') {
      app.dock?.hide();
    }

    const prodIndexPath = path.join(__dirname, '..', 'dist', 'index.html');
    const isDevMode = process.argv.includes('--dev') || Boolean(process.env.VITE_DEV_SERVER_URL);
    const devServerUrl = isDevMode
      ? process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173'
      : '';

    let fellBackToFile = false;
    win.webContents.on('did-fail-load', () => {
      if (devServerUrl && !fellBackToFile && !win.isDestroyed()) {
        fellBackToFile = true;
        void win.loadFile(prodIndexPath);
      }
    });

    if (devServerUrl) {
      void win.loadURL(devServerUrl);
    } else {
      void win.loadFile(prodIndexPath);
    }

    let shown = false;
    const showOverlay = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      void this.ensureNativeChromeStripped().finally(() => {
        this.syncVisibility();
      });
    };

    win.once('ready-to-show', showOverlay);
    win.webContents.once('did-finish-load', showOverlay);
    win.on('show', () => {
      this.applyWindowShape(this.islandBounds, true);
      void this.ensureNativeChromeStripped();
    });
    win.on('focus', () => void this.ensureNativeChromeStripped());

    win.on('blur', () => {
      this.applyWindowShape(this.islandBounds, true);
      void this.ensureNativeChromeStripped();
      if (Date.now() - this.expandedAt < 220) return;
      if (
        this.isExpanded &&
        !this.isPinned &&
        this.suppressBlurCount === 0 &&
        !this.rendererBlurSuppressed
      ) {
        this.isExpanded = false;
        this.pointerLockedByRenderer = false;
        this.applyIgnoreMouse(true);
        for (const listener of this.outsideClickListeners) {
          listener();
        }
      }
    });

    win.on('closed', () => {
      this.stopCursorWatcher();
      this.window = null;
    });

    this.window = win;
    this.bindDisplayEvents();
    this.startCursorWatcher();
    return win;
  }

  public async ensureNativeChromeStripped(): Promise<{
    beforeStyle: string;
    afterStyle: string;
  } | null> {
    if (!this.window || this.window.isDestroyed() || !this.adapter.sanitizeOverlayWindow) {
      return null;
    }
    try {
      const buf = this.window.getNativeWindowHandle();
      const hwnd =
        buf.length >= 8 ? buf.readBigInt64LE(0).toString() : String(buf.readInt32LE(0));
      return await this.adapter.sanitizeOverlayWindow(hwnd);
    } catch {
      return null;
    }
  }

  public setIslandBounds(rect: IslandRect): void {
    if (
      Number.isFinite(rect.x) &&
      Number.isFinite(rect.y) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height)
    ) {
      const rx = Math.max(0, Math.floor(rect.x));
      const ry = Math.max(0, Math.floor(rect.y));
      const next: IslandRect = {
        x: rx,
        y: ry,
        width: Math.max(40, Math.ceil(rect.x + rect.width) - rx),
        height: Math.max(24, Math.ceil(rect.y + rect.height) - ry),
        radius:
          typeof rect.radius === 'number' && Number.isFinite(rect.radius)
            ? Math.max(0, Math.round(rect.radius))
            : undefined,
        flatTop:
          typeof rect.flatTop === 'boolean' ? rect.flatTop : this.displayStyle === 'notch',
      };
      this.islandBounds = next;
      this.applyWindowShape(next, false);
    }
  }

  public getAppliedShapeSummary(): {
    enabled: boolean;
    key: string;
    rectCount: number;
    bounds: IslandRect;
  } {
    return {
      enabled: process.platform === 'win32',
      key: this.lastShapeKey,
      rectCount: this.lastShapeRectCount,
      bounds: { ...this.islandBounds },
    };
  }

  private applyWindowShape(rect: IslandRect, force: boolean): void {
    if (process.platform !== 'win32' || !this.window || this.window.isDestroyed()) return;
    const r = rect.radius ?? Math.min(Math.floor(rect.width / 2), Math.floor(rect.height / 2));
    const flatTop = Boolean(rect.flatTop ?? this.displayStyle === 'notch');
    const key = `${rect.x},${rect.y},${rect.width},${rect.height},${r},${flatTop ? 1 : 0}`;
    if (!force && key === this.lastShapeKey) return;
    this.lastShapeKey = key;
    try {
      const shapeRects = buildRoundedRectShape({ ...rect, radius: r, flatTop });
      this.window.setShape(shapeRects);
      this.lastShapeRectCount = shapeRects.length;
    } catch {
      // Ignore if window is tearing down
    }
  }

  public setPointerPassthrough(passthrough: boolean): void {
    this.pointerLockedByRenderer = !passthrough;
    this.applyIgnoreMouse(passthrough);
  }

  public toggleVisibility(): boolean {
    this.userHidden = !this.userHidden;
    this.syncVisibility();
    return !this.userHidden;
  }

  public selectDisplay(displayId: number): DisplayDescriptor[] {
    const exists = screen.getAllDisplays().some((d) => d.id === displayId);
    if (exists) {
      this.activeDisplayId = displayId;
      this.reposition();
    }
    const list = this.getDisplays();
    this.emitDisplays(list);
    return list;
  }

  public getDisplays(): DisplayDescriptor[] {
    const primaryId = screen.getPrimaryDisplay().id;
    const all = screen.getAllDisplays();
    if (this.activeDisplayId === null || !all.some((d) => d.id === this.activeDisplayId)) {
      this.activeDisplayId = primaryId;
    }
    return all.map((d, idx) => ({
      id: d.id,
      label: d.label || `Màn hình ${idx + 1}`,
      width: d.bounds.width,
      height: d.bounds.height,
      scaleFactor: d.scaleFactor,
      isPrimary: d.id === primaryId,
      isActive: d.id === this.activeDisplayId,
    }));
  }

  public reposition(): void {
    if (!this.window || this.window.isDestroyed()) return;
    const display = this.resolveActiveDisplay();
    const { x, y } = this.computeOrigin(display);
    this.window.setBounds({
      x,
      y,
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT,
    });
    this.cachedWinBounds = { x, y };
  }

  public dispose(): void {
    if (this.rendererBlurTimer) {
      clearTimeout(this.rendererBlurTimer);
      this.rendererBlurTimer = null;
    }
    this.stopCursorWatcher();
    if (this.window && !this.window.isDestroyed()) {
      this.window.close();
    }
    this.window = null;
  }

  private syncVisibility(): void {
    if (!this.window || this.window.isDestroyed()) return;
    const shouldShow = !this.userHidden && (!this.fullscreenHidden || this.isExpanded);
    if (shouldShow && !this.window.isVisible()) {
      this.window.showInactive();
    } else if (!shouldShow && this.window.isVisible()) {
      this.window.hide();
    }
  }

  private resolveActiveDisplay(): Display {
    const all = screen.getAllDisplays();
    const found = all.find((d) => d.id === this.activeDisplayId);
    const resolved = found ?? screen.getPrimaryDisplay();
    this.cachedDisplay = resolved;
    return resolved;
  }

  private computeOrigin(display: Display): { x: number; y: number } {
    let x: number;
    if (this.position === 'left') {
      x = display.bounds.x + 12;
    } else if (this.position === 'right') {
      x = display.bounds.x + display.bounds.width - OVERLAY_WIDTH - 12;
    } else {
      x = display.bounds.x + (display.bounds.width - OVERLAY_WIDTH) / 2;
    }
    const y =
      this.displayStyle === 'notch'
        ? display.bounds.y
        : display.bounds.y + this.adapter.topMarginPx;
    return { x: Math.round(x), y: Math.round(y) };
  }

  private applyIgnoreMouse(ignore: boolean): void {
    if (!this.window || this.window.isDestroyed()) return;
    if (this.isIgnoringMouse === ignore) return;
    this.isIgnoringMouse = ignore;
    if (ignore) {
      this.window.setIgnoreMouseEvents(true, { forward: true });
    } else {
      this.window.setIgnoreMouseEvents(false);
    }
  }

  private startCursorWatcher(): void {
    this.stopCursorWatcher();
    const intervalMs = this.adapter.requiresCursorHitTestFallback ? 42 : 50;
    let lastX = Number.NaN;
    let lastY = Number.NaN;
    let lastBoundsKey = '';

    this.cursorPollTimer = setInterval(() => {
      if (!this.window || this.window.isDestroyed()) return;
      if (this.userHidden && !this.hoverToPeek) return;

      const cursor = screen.getCursorScreenPoint();
      const display = this.cachedDisplay ?? this.resolveActiveDisplay();
      const boundsKey = `${this.islandBounds.x},${this.islandBounds.y},${this.islandBounds.width},${this.islandBounds.height}`;
      const moved = cursor.x !== lastX || cursor.y !== lastY;
      const boundsChanged = boundsKey !== lastBoundsKey;
      lastX = cursor.x;
      lastY = cursor.y;
      lastBoundsKey = boundsKey;

      const winPos = this.cachedWinBounds ?? this.window.getBounds();

      // Hover-to-Peek: touching the top 4px edge over the island zone for 260ms wakes/peeks it
      if (this.hoverToPeek) {
        const inHorizontalZone =
          cursor.x >= winPos.x + 120 && cursor.x <= winPos.x + OVERLAY_WIDTH - 120;
        const touchingTopEdge = cursor.y <= display.bounds.y + 4 && inHorizontalZone;
        if (touchingTopEdge) {
          if (this.topEdgeHoverSince === 0) {
            this.topEdgeHoverSince = Date.now();
          } else if (!this.peekTriggered && Date.now() - this.topEdgeHoverSince >= 260) {
            this.peekTriggered = true;
            if (!this.window.isVisible()) {
              this.window.showInactive();
            }
            if (!this.isExpanded) {
              for (const listener of this.peekListeners) listener();
            }
          }
        } else {
          this.topEdgeHoverSince = 0;
          this.peekTriggered = false;
        }
      }

      if ((!moved && !boundsChanged) || !this.window.isVisible()) return;

      const pad = 10;
      const absLeft = winPos.x + this.islandBounds.x - pad;
      const absTop = winPos.y + this.islandBounds.y - pad;
      const absRight = absLeft + this.islandBounds.width + pad * 2;
      const absBottom = absTop + this.islandBounds.height + pad * 2;

      const inside =
        cursor.x >= absLeft &&
        cursor.x <= absRight &&
        cursor.y >= absTop &&
        cursor.y <= absBottom;

      if (!inside) {
        this.pointerLockedByRenderer = false;
        this.applyIgnoreMouse(true);
      } else if (this.pointerLockedByRenderer || inside) {
        this.applyIgnoreMouse(false);
      }
    }, intervalMs);
  }

  private stopCursorWatcher(): void {
    if (this.cursorPollTimer) {
      clearInterval(this.cursorPollTimer);
      this.cursorPollTimer = null;
    }
  }

  private bindDisplayEvents(): void {
    const refresh = () => {
      this.cachedDisplay = null;
      this.cachedWinBounds = null;
      this.reposition();
      this.emitDisplays(this.getDisplays());
    };
    screen.on('display-added', refresh);
    screen.on('display-removed', refresh);
    screen.on('display-metrics-changed', refresh);
  }

  private emitDisplays(displays: DisplayDescriptor[]): void {
    for (const listener of this.displayListeners) {
      listener(displays);
    }
  }
}
