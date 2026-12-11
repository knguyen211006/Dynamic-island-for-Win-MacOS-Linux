import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, shell } from 'electron';
import type { BookmarkFolder, BookmarkItem } from '../../shared/types';

export class BookmarksService {
  private items: BookmarkItem[] = [];
  private readonly listeners = new Set<(list: BookmarkItem[]) => void>();

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'axiom-bookmarks.json');
  }

  public subscribe(listener: (list: BookmarkItem[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): BookmarkItem[] {
    return [...this.items].sort((a, b) => b.createdAt - a.createdAt);
  }

  public async load(): Promise<BookmarkItem[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.items = parsed.filter(
          (b): b is BookmarkItem =>
            typeof b === 'object' &&
            b !== null &&
            typeof b.id === 'string' &&
            typeof b.path === 'string',
        );
      }
    } catch {
      this.items = [];
    }
    return this.list();
  }

  public async addPaths(
    rawPaths: string[],
    folder: BookmarkFolder = 'general',
  ): Promise<BookmarkItem[]> {
    let changed = false;
    for (const p of rawPaths) {
      if (!p || this.items.some((i) => i.path === p)) continue;
      try {
        const st = await fs.stat(p);
        const label = path.basename(p) || p;
        this.items.unshift({
          id: crypto.randomUUID(),
          label: label.slice(0, 80),
          path: p,
          isDirectory: st.isDirectory(),
          folder,
          createdAt: Date.now(),
        });
        changed = true;
      } catch {
        // Skip unreadable path
      }
    }
    if (changed) {
      this.items = this.items.slice(0, 120);
      await this.save();
      this.emit();
    }
    return this.list();
  }

  public async setFolder(id: string, folder: BookmarkFolder): Promise<BookmarkItem[]> {
    const found = this.items.find((b) => b.id === id);
    if (found && found.folder !== folder) {
      found.folder = folder;
      await this.save();
      this.emit();
    }
    return this.list();
  }

  public async remove(id: string): Promise<BookmarkItem[]> {
    const prev = this.items.length;
    this.items = this.items.filter((b) => b.id !== id);
    if (this.items.length !== prev) {
      await this.save();
      this.emit();
    }
    return this.list();
  }

  public async open(targetPath: string): Promise<boolean> {
    if (!targetPath) return false;
    return (await shell.openPath(targetPath)) === '';
  }

  public reveal(targetPath: string): boolean {
    if (!targetPath) return false;
    shell.showItemInFolder(targetPath);
    return true;
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(this.items, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  private emit(): void {
    const snap = this.list();
    for (const listener of this.listeners) listener(snap);
  }
}
