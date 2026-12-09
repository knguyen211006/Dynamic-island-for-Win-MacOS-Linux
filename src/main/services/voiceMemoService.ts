import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import type { VoiceMemoEntry } from '../../shared/types';

export class VoiceMemoService {
  private memos: VoiceMemoEntry[] = [];
  private readonly listeners = new Set<(list: VoiceMemoEntry[]) => void>();

  private get dirPath(): string {
    return path.join(app.getPath('userData'), 'voice-memos');
  }

  private get metaPath(): string {
    return path.join(this.dirPath, 'index.json');
  }

  public subscribe(listener: (list: VoiceMemoEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): VoiceMemoEntry[] {
    return [...this.memos].sort((a, b) => b.createdAt - a.createdAt);
  }

  public async load(): Promise<VoiceMemoEntry[]> {
    try {
      const raw = await fs.readFile(this.metaPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.memos = parsed;
      }
    } catch {
      this.memos = [];
    }
    return this.list();
  }

  public async saveMemo(payload: {
    title: string;
    base64Audio: string;
    durationSec: number;
  }): Promise<VoiceMemoEntry> {
    await fs.mkdir(this.dirPath, { recursive: true });
    const id = crypto.randomUUID();
    const filePath = path.join(this.dirPath, `memo-${Date.now()}.webm`);
    const cleanB64 = payload.base64Audio.replace(/^data:[^,]+,/, '');
    await fs.writeFile(filePath, Buffer.from(cleanB64, 'base64'));

    const entry: VoiceMemoEntry = {
      id,
      title: String(
        payload.title ||
          `Ghi âm ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`,
      ).slice(0, 80),
      filePath,
      durationSec: Math.max(1, Math.round(payload.durationSec)),
      createdAt: Date.now(),
    };

    this.memos.unshift(entry);
    this.memos = this.memos.slice(0, 30);
    await this.saveIndex();
    this.emit();
    return entry;
  }

  public async readAudioDataUrl(id: string): Promise<string | null> {
    const found = this.memos.find((m) => m.id === id);
    if (!found) return null;
    try {
      const buf = await fs.readFile(found.filePath);
      return `data:audio/webm;base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  public async remove(id: string): Promise<VoiceMemoEntry[]> {
    const found = this.memos.find((m) => m.id === id);
    this.memos = this.memos.filter((m) => m.id !== id);
    if (found) {
      await fs.unlink(found.filePath).catch(() => undefined);
      await this.saveIndex();
      this.emit();
    }
    return this.list();
  }

  private async saveIndex(): Promise<void> {
    await fs.mkdir(this.dirPath, { recursive: true });
    await fs.writeFile(this.metaPath, JSON.stringify(this.memos, null, 2), 'utf8');
  }

  private emit(): void {
    const snap = this.list();
    for (const listener of this.listeners) listener(snap);
  }
}
