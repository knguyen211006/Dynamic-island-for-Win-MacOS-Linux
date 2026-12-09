import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import type { CalendarMeeting } from '../../shared/types';

function parseIcsDate(raw: string): number | null {
  const clean = raw.trim();
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4] ?? 0);
  const minute = Number(match[5] ?? 0);
  const second = Number(match[6] ?? 0);
  const isUtc = match[7] === 'Z';
  return isUtc
    ? Date.UTC(year, month, day, hour, minute, second)
    : new Date(year, month, day, hour, minute, second).getTime();
}

function extractJoinUrl(blob: string): string | undefined {
  const match = blob.match(
    /https?:\/\/(?:meet\.google\.com\/[a-z-]+|[\w.-]*zoom\.us\/j\/[\w?=&-]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s\\]+)/i,
  );
  return match?.[0];
}

function parseIcsFeed(icsText: string): CalendarMeeting[] {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const now = Date.now();
  const horizon = now + 48 * 3600 * 1000;
  const parsed: CalendarMeeting[] = [];

  for (const block of blocks) {
    const endIdx = block.indexOf('END:VEVENT');
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const summaryMatch = body.match(/^SUMMARY[^:]*:(.*)$/m);
    const startMatch = body.match(/^DTSTART[^:]*:(.*)$/m);
    const endMatch = body.match(/^DTEND[^:]*:(.*)$/m);
    const uidMatch = body.match(/^UID[^:]*:(.*)$/m);

    if (!summaryMatch || !startMatch) continue;
    const startAt = parseIcsDate(startMatch[1]);
    if (!startAt) continue;
    const endAt = (endMatch && parseIcsDate(endMatch[1])) || startAt + 30 * 60 * 1000;
    if (endAt < now - 5 * 60 * 1000 || startAt > horizon) continue;

    parsed.push({
      id: uidMatch?.[1]?.trim() || `ics-${startAt}-${summaryMatch[1].trim()}`,
      title: summaryMatch[1].trim().replace(/\\,/g, ',').slice(0, 90),
      startAt,
      endAt,
      joinUrl: extractJoinUrl(body),
      source: 'ics',
    });
  }

  return parsed;
}

export class CalendarService {
  private localMeetings: CalendarMeeting[] = [];
  private icsMeetings: CalendarMeeting[] = [];
  private readonly listeners = new Set<(list: CalendarMeeting[]) => void>();

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'axiom-meetings.json');
  }

  public subscribe(listener: (list: CalendarMeeting[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): CalendarMeeting[] {
    const now = Date.now();
    return [...this.localMeetings, ...this.icsMeetings]
      .filter((m) => m.endAt >= now - 10 * 60 * 1000)
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, 12);
  }

  public async load(): Promise<CalendarMeeting[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.localMeetings = parsed;
      }
    } catch {
      this.localMeetings = [];
    }
    return this.list();
  }

  public async addLocalMeeting(input: {
    title: string;
    minutesFromNow: number;
    joinUrl?: string;
  }): Promise<CalendarMeeting[]> {
    const startAt = Date.now() + Math.max(1, input.minutesFromNow) * 60 * 1000;
    this.localMeetings.push({
      id: crypto.randomUUID(),
      title: String(input.title || 'Cuộc họp nhanh').slice(0, 90),
      startAt,
      endAt: startAt + 45 * 60 * 1000,
      joinUrl: input.joinUrl?.trim() || undefined,
      source: 'local',
    });
    await this.saveLocal();
    this.emit();
    return this.list();
  }

  public async removeMeeting(id: string): Promise<CalendarMeeting[]> {
    this.localMeetings = this.localMeetings.filter((m) => m.id !== id);
    this.icsMeetings = this.icsMeetings.filter((m) => m.id !== id);
    await this.saveLocal();
    this.emit();
    return this.list();
  }

  public async syncIcs(icsUrl: string): Promise<CalendarMeeting[]> {
    const trimmed = icsUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      this.icsMeetings = [];
      this.emit();
      return this.list();
    }
    try {
      const res = await fetch(trimmed, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return this.list();
      const text = await res.text();
      this.icsMeetings = parseIcsFeed(text);
      this.emit();
    } catch {
      // Keep previous meetings if offline
    }
    return this.list();
  }

  private async saveLocal(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(this.localMeetings, null, 2), 'utf8');
    } catch {
      // Ignore save errors
    }
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
