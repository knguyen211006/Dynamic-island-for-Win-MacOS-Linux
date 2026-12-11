import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import type { NotebookEntry } from '../../shared/types';

export class NotebookService {
  private notes: NotebookEntry[] = [];
  private readonly listeners = new Set<(list: NotebookEntry[]) => void>();

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'axiom-notes.json');
  }

  public subscribe(listener: (list: NotebookEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): NotebookEntry[] {
    return [...this.notes].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }

  public async load(): Promise<NotebookEntry[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.notes = parsed.filter(
          (n): n is NotebookEntry =>
            typeof n === 'object' && n !== null && typeof n.id === 'string',
        );
      }
    } catch {
      const now = Date.now();
      this.notes = [
        {
          id: crypto.randomUUID(),
          title: 'Ghi chú nhanh',
          content:
            '- [ ] Gõ nhanh ghi chú ở đây (tự lưu ngay lập tức)\n- [ ] Bấm Ctrl+K gõ `>note nội dung` để thêm ghi chú từ mọi nơi\n- [ ] Nhấn trực tiếp vào ô [ ] để đánh dấu hoàn thành',
          pinned: true,
          createdAt: now,
          updatedAt: now,
        },
      ];
      await this.save();
    }
    return this.list();
  }

  public async create(title = 'Ghi chú mới', content = ''): Promise<NotebookEntry> {
    const now = Date.now();
    const note: NotebookEntry = {
      id: crypto.randomUUID(),
      title: String(title || 'Ghi chú mới').slice(0, 100),
      content: String(content || ''),
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    this.notes.unshift(note);
    await this.save();
    this.emit();
    return note;
  }

  public async update(
    id: string,
    patch: {
      title?: string;
      content?: string;
      images?: string[];
      reminderAt?: number | null;
      dailyReminderTime?: string | null;
      lastReminderFiredDate?: string;
    },
  ): Promise<NotebookEntry[]> {
    const found = this.notes.find((n) => n.id === id);
    if (!found) return this.list();
    if (typeof patch.title === 'string') {
      found.title = patch.title.slice(0, 100);
    }
    if (typeof patch.content === 'string') {
      found.content = patch.content.slice(0, 100_000);
    }
    if (Array.isArray(patch.images)) {
      found.images = patch.images
        .filter((u): u is string => typeof u === 'string' && u.startsWith('data:image/'))
        .slice(0, 6);
    }
    if (patch.reminderAt === null) {
      found.reminderAt = undefined;
    } else if (typeof patch.reminderAt === 'number' && Number.isFinite(patch.reminderAt)) {
      found.reminderAt = patch.reminderAt;
    }
    if (patch.dailyReminderTime === null) {
      found.dailyReminderTime = undefined;
    } else if (typeof patch.dailyReminderTime === 'string') {
      found.dailyReminderTime = /^\d{2}:\d{2}$/.test(patch.dailyReminderTime)
        ? patch.dailyReminderTime
        : undefined;
    }
    if (typeof patch.lastReminderFiredDate === 'string') {
      found.lastReminderFiredDate = patch.lastReminderFiredDate;
    }
    found.updatedAt = Date.now();
    await this.save();
    this.emit();
    return this.list();
  }

  public async togglePin(id: string): Promise<NotebookEntry[]> {
    const found = this.notes.find((n) => n.id === id);
    if (found) {
      found.pinned = !found.pinned;
      await this.save();
      this.emit();
    }
    return this.list();
  }

  public async remove(id: string): Promise<NotebookEntry[]> {
    const prev = this.notes.length;
    this.notes = this.notes.filter((n) => n.id !== id);
    if (this.notes.length !== prev) {
      await this.save();
      this.emit();
    }
    return this.list();
  }

  public async replaceAll(imported: NotebookEntry[]): Promise<NotebookEntry[]> {
    if (!Array.isArray(imported)) return this.list();
    this.notes = imported.slice(0, 100).map((n) => ({
      id: typeof n.id === 'string' && n.id ? n.id : crypto.randomUUID(),
      title: String(n.title || 'Imported Note').slice(0, 100),
      content: String(n.content || '').slice(0, 100_000),
      pinned: Boolean(n.pinned),
      images: Array.isArray(n.images) ? n.images.slice(0, 6) : undefined,
      reminderAt: typeof n.reminderAt === 'number' ? n.reminderAt : undefined,
      dailyReminderTime: typeof n.dailyReminderTime === 'string' ? n.dailyReminderTime : undefined,
      lastReminderFiredDate:
        typeof n.lastReminderFiredDate === 'string' ? n.lastReminderFiredDate : undefined,
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
      updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now(),
    }));
    await this.save();
    this.emit();
    return this.list();
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(this.notes, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
