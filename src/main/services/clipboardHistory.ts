import crypto from 'node:crypto';
import { clipboard } from 'electron';
import type { ClipboardItem } from '../../shared/types';

export class ClipboardHistoryService {
  private items: ClipboardItem[] = [];
  private lastSeenText = '';
  private pollTimer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(list: ClipboardItem[]) => void>();
  private readonly maxItems = 16;

  public start(): void {
    if (this.pollTimer) return;
    try {
      this.lastSeenText = clipboard.readText() || '';
      if (this.lastSeenText.trim()) {
        this.record(this.lastSeenText, false);
      }
    } catch {
      this.lastSeenText = '';
    }

    this.pollTimer = setInterval(() => {
      try {
        const text = clipboard.readText() || '';
        if (text !== this.lastSeenText) {
          this.lastSeenText = text;
          this.record(text, true);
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
    this.lastSeenText = found.text;
    clipboard.writeText(found.text);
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

  private record(rawText: string, notify: boolean): void {
    const trimmed = rawText.trim();
    if (!trimmed || rawText.length > 64_000) return;

    const existing = this.items.find((item) => item.text === rawText);
    if (existing) {
      existing.copiedAt = Date.now();
      if (notify) this.emit();
      return;
    }

    const preview = trimmed.replace(/\s+/g, ' ').slice(0, 140);
    this.items.unshift({
      id: crypto.randomUUID(),
      text: rawText,
      preview,
      pinned: false,
      copiedAt: Date.now(),
    });

    // Keep all pinned items + newest unpinned up to maxItems
    const pinned = this.items.filter((i) => i.pinned);
    const unpinned = this.items.filter((i) => !i.pinned).slice(0, Math.max(4, this.maxItems - pinned.length));
    this.items = [...pinned, ...unpinned];

    if (notify) this.emit();
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
