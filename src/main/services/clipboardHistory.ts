import crypto from 'node:crypto';
import { clipboard, nativeImage } from 'electron';
import type { ClipboardCategory, ClipboardItem } from '../../shared/types';

const SECRET_CLIPBOARD_FORMATS = [
  'org.nspasteboard.concealedtype',
  'org.nspasteboard.transienttype',
  'com.agilebits.onepassword',
  'excludeclipboardcontentfrommonitorprocessing',
];

function looksLikeSecret(text: string): boolean {
  const s = text.trim();
  if (!s || /\s/.test(s)) return false;
  // Common API keys & tokens
  if (/^(sk-[a-zA-Z0-9_-]{16,}|gh[pousr]_[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[0-9A-Za-z-]{16,})$/.test(s)) {
    return true;
  }
  // High-complexity single-word password (12..48 chars with 4 char classes, not a URL/path)
  if (
    s.length >= 12 &&
    s.length <= 48 &&
    !/^https?:\/\//i.test(s) &&
    !/^[a-z]:\\/i.test(s) &&
    /[a-z]/.test(s) &&
    /[A-Z]/.test(s) &&
    /\d/.test(s) &&
    /[^a-zA-Z0-9]/.test(s)
  ) {
    return true;
  }
  return false;
}

function guessCategory(text: string): Exclude<ClipboardCategory, 'all'> {
  if (/^https?:\/\//i.test(text) || /[{};()=>]|^(npm|pnpm|git|curl|docker|python|node)\s/i.test(text)) {
    return 'code';
  }
  return 'other';
}

export class ClipboardHistoryService {
  private items: ClipboardItem[] = [];
  private lastSeenText = '';
  private lastSeenImageSig = '';
  private skipSecrets = true;
  private pollTimer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(list: ClipboardItem[]) => void>();
  private readonly maxItems = 28;

  public setSkipSecrets(enabled: boolean): void {
    this.skipSecrets = enabled;
  }

  public start(): void {
    if (this.pollTimer) return;
    try {
      this.lastSeenText = clipboard.readText() || '';
      if (this.lastSeenText.trim() && !this.isConcealedOrSecret(this.lastSeenText)) {
        this.recordText(this.lastSeenText, false);
      }
    } catch {
      this.lastSeenText = '';
    }

    this.pollTimer = setInterval(() => {
      try {
        if (this.hasConcealedFormat()) return;

        const text = clipboard.readText() || '';
        if (!text) {
          this.lastSeenText = '';
        } else if (text !== this.lastSeenText) {
          this.lastSeenText = text;
          if (!this.isConcealedOrSecret(text)) {
            this.recordText(text, true);
          }
          return;
        }

        // Fast metadata check: only read/encode clipboard image when an image format is present
        const formats = clipboard.availableFormats();
        const hasImgFmt = formats.some((f) => f.toLowerCase().includes('image'));
        if (!hasImgFmt) {
          this.lastSeenImageSig = '';
          return;
        }
        const img = clipboard.readImage();
        if (!img.isEmpty()) {
          const size = img.getSize();
          const bmp = img.toBitmap();
          // O(1) fast fingerprint (width x height x byteLen + 32 sampled bytes) avoids re-encoding PNG every 850ms!
          const step = Math.max(1, Math.floor(bmp.length / 32));
          let sampleHash = 2166136261;
          for (let i = 0; i < bmp.length; i += step) {
            sampleHash = Math.imul(sampleHash ^ bmp[i], 16777619) >>> 0;
          }
          const sig = `${size.width}x${size.height}:${bmp.length}:${sampleHash}`;
          if (sig !== this.lastSeenImageSig) {
            this.lastSeenImageSig = sig;
            if (size.width > 0 && size.height > 0 && bmp.length <= 48 * 1024 * 1024) {
              const thumb =
                size.width > 360 ? img.resize({ width: 360, quality: 'good' }) : img;
              this.recordImage(thumb.toDataURL(), size.width, size.height);
            }
          }
        }
      } catch {
        // Ignore transient clipboard lock errors on Windows
      }
    }, 850);
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    // RAM-only privacy: clear history in memory on stop
    this.items = [];
  }

  public subscribe(listener: (list: ClipboardItem[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): ClipboardItem[] {
    return [...this.items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.copiedAt - a.copiedAt;
    });
  }

  public copyItem(id: string): boolean {
    const found = this.items.find((item) => item.id === id);
    if (!found) return false;
    if (found.kind === 'image' && found.imageDataUrl) {
      const ni = nativeImage.createFromDataURL(found.imageDataUrl);
      if (ni.isEmpty()) return false;
      const sz = ni.getSize();
      const bmp = ni.toBitmap();
      const step = Math.max(1, Math.floor(bmp.length / 32));
      let sampleHash = 2166136261;
      for (let i = 0; i < bmp.length; i += step) {
        sampleHash = Math.imul(sampleHash ^ bmp[i], 16777619) >>> 0;
      }
      this.lastSeenImageSig = `${sz.width}x${sz.height}:${bmp.length}:${sampleHash}`;
      clipboard.writeImage(ni);
    } else {
      this.lastSeenText = found.text;
      clipboard.writeText(found.text);
    }
    found.copiedAt = Date.now();
    this.emit();
    return true;
  }

  public togglePin(id: string): ClipboardItem[] {
    const found = this.items.find((item) => item.id === id);
    if (found) {
      found.pinned = !found.pinned;
      this.emit();
    }
    return this.list();
  }

  public setCategory(
    id: string,
    category: Exclude<ClipboardCategory, 'all'>,
  ): ClipboardItem[] {
    const found = this.items.find((item) => item.id === id);
    if (found && found.category !== category) {
      found.category = category;
      this.emit();
    }
    return this.list();
  }

  public remove(id: string): ClipboardItem[] {
    const prev = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length !== prev) this.emit();
    return this.list();
  }

  public clearUnpinned(): ClipboardItem[] {
    const prev = this.items.length;
    this.items = this.items.filter((item) => item.pinned);
    if (this.items.length !== prev) this.emit();
    return this.list();
  }

  private hasConcealedFormat(): boolean {
    if (!this.skipSecrets) return false;
    try {
      const formats = clipboard.availableFormats().map((f) => f.toLowerCase());
      return formats.some((f) => SECRET_CLIPBOARD_FORMATS.some((s) => f.includes(s)));
    } catch {
      return false;
    }
  }

  private isConcealedOrSecret(text: string): boolean {
    if (!this.skipSecrets) return false;
    return this.hasConcealedFormat() || looksLikeSecret(text);
  }

  private recordText(rawText: string, notify: boolean): void {
    const trimmed = rawText.trim();
    if (!trimmed || rawText.length > 64_000) return;

    const existing = this.items.find((item) => item.kind === 'text' && item.text === rawText);
    if (existing) {
      existing.copiedAt = Date.now();
      if (notify) this.emit();
      return;
    }

    const preview = trimmed.replace(/\s+/g, ' ').slice(0, 140);
    this.items.unshift({
      id: crypto.randomUUID(),
      kind: 'text',
      text: rawText,
      preview,
      category: guessCategory(trimmed),
      pinned: false,
      copiedAt: Date.now(),
    });

    this.trim();
    if (notify) this.emit();
  }

  private recordImage(dataUrl: string, width: number, height: number): void {
    this.items.unshift({
      id: crypto.randomUUID(),
      kind: 'image',
      text: '',
      preview: `Image ${width}×${height}`,
      imageDataUrl: dataUrl,
      category: 'personal',
      pinned: false,
      copiedAt: Date.now(),
    });
    this.trim();
    this.emit();
  }

  private trim(): void {
    const pinned = this.items.filter((i) => i.pinned);
    const unpinned = this.items
      .filter((i) => !i.pinned)
      .slice(0, Math.max(6, this.maxItems - pinned.length));
    this.items = [...pinned, ...unpinned];
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
