import type { IslandRect } from './types';

export interface ShapeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Generates a pixel-accurate rounded-rectangle region as horizontal scanline rectangles
 * for Electron's native `BrowserWindow.setShape()`.
 * On Windows 11, clipping the overlay HWND strictly to the Dynamic Island pill geometry
 * eliminates the upstream DWM top-bar / inactive-frame white band across empty transparent pixels.
 */
export function buildRoundedRectShape(rect: IslandRect): ShapeRect[] {
  const rx = Math.max(0, Math.floor(rect.x));
  const ry = Math.max(0, Math.floor(rect.y));
  const rw = Math.max(4, Math.ceil(rect.x + rect.width) - rx);
  const rh = Math.max(4, Math.ceil(rect.y + rect.height) - ry);
  const maxR = Math.min(Math.floor(rw / 2), Math.floor(rh / 2));
  const rawR = typeof rect.radius === 'number' && Number.isFinite(rect.radius) ? rect.radius : maxR;
  const r = Math.max(0, Math.min(Math.round(rawR), maxR));

  if (r <= 1) {
    return [{ x: rx, y: ry, width: rw, height: rh }];
  }

  const rects: ShapeRect[] = [];
  const flatTop = Boolean(rect.flatTop);

  if (flatTop) {
    // Notch mode: flat top edge flush with top screen bezel, rounded bottom corners only
    const topBandH = rh - r;
    if (topBandH > 0) {
      rects.push({ x: rx, y: ry, width: rw, height: topBandH });
    }
  } else {
    // Top rounded cap (1 DIP scanlines)
    for (let i = 0; i < r; i++) {
      const dy = r - i - 0.5;
      const dx = Math.sqrt(Math.max(0, r * r - dy * dy));
      const inset = Math.max(0, Math.round(r - dx));
      const w = Math.max(2, rw - inset * 2);
      rects.push({ x: rx + inset, y: ry + i, width: w, height: 1 });
    }

    // Solid center band
    const midH = rh - r * 2;
    if (midH > 0) {
      rects.push({ x: rx, y: ry + r, width: rw, height: midH });
    }
  }

  // Bottom rounded cap (1 DIP scanlines)
  for (let i = 0; i < r; i++) {
    const dy = i + 0.5;
    const dx = Math.sqrt(Math.max(0, r * r - dy * dy));
    const inset = Math.max(0, Math.round(r - dx));
    const w = Math.max(2, rw - inset * 2);
    rects.push({ x: rx + inset, y: ry + rh - r + i, width: w, height: 1 });
  }

  return rects;
}
