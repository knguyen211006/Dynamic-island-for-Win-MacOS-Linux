import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ShelfFileItem } from '../../shared/types';

export class FileShelfService {
  private items: ShelfFileItem[] = [];
  private readonly listeners = new Set<(list: ShelfFileItem[]) => void>();
  private readonly maxFiles = 24;

  public subscribe(listener: (list: ShelfFileItem[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): ShelfFileItem[] {
    return [...this.items];
  }

  public async addPaths(rawPaths: string[]): Promise<ShelfFileItem[]> {
    let changed = false;
    for (const rawPath of rawPaths) {
      const resolved = path.resolve(rawPath);
      if (this.items.some((item) => item.path === resolved)) continue;
      try {
        const stat = await fs.stat(resolved);
        const name = path.basename(resolved);
        const ext = stat.isDirectory() ? 'folder' : path.extname(name).replace(/^\./, '').toLowerCase() || 'file';
        this.items.unshift({
          id: crypto.randomUUID(),
          name,
          path: resolved,
          sizeBytes: stat.isDirectory() ? 0 : stat.size,
          extension: ext,
          isDirectory: stat.isDirectory(),
          addedAt: Date.now(),
        });
        changed = true;
      } catch {
        // Skip unreadable paths
      }
    }

    if (this.items.length > this.maxFiles) {
      this.items = this.items.slice(0, this.maxFiles);
      changed = true;
    }

    if (changed) this.emit();
    return this.list();
  }

  public remove(id: string): ShelfFileItem[] {
    const prevLen = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length !== prevLen) this.emit();
    return this.list();
  }

  public clear(): ShelfFileItem[] {
    if (this.items.length > 0) {
      this.items = [];
      this.emit();
    }
    return this.list();
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
