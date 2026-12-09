import crypto from 'node:crypto';
import type { ActivityPayloadInput, ActivitySeverity, LiveActivity } from '../../shared/types';

export class ActivityQueueService {
  private readonly items = new Map<string, LiveActivity>();
  private readonly listeners = new Set<(list: LiveActivity[]) => void>();
  private sweepTimer: NodeJS.Timeout | null = null;

  public start(): void {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => this.sweepExpired(), 1000);
  }

  public stop(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  public subscribe(listener: (list: LiveActivity[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): LiveActivity[] {
    return Array.from(this.items.values()).sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return b.createdAt - a.createdAt;
    });
  }

  public push(input: ActivityPayloadInput): LiveActivity {
    const now = Date.now();
    const id = input.id?.trim() || crypto.randomUUID();
    const existing = this.items.get(id);
    const severity = this.normalizeSeverity(input.severity);
    const progress =
      typeof input.progress === 'number' && Number.isFinite(input.progress)
        ? Math.min(100, Math.max(0, Math.round(input.progress)))
        : undefined;

    const ttlMs =
      typeof input.ttlMs === 'number' && input.ttlMs > 0
        ? Math.min(3_600_000, Math.max(1500, input.ttlMs))
        : undefined;

    const activity: LiveActivity = {
      id,
      title: String(input.title || 'Live Activity').slice(0, 120),
      subtitle: input.subtitle ? String(input.subtitle).slice(0, 180) : undefined,
      source: String(input.source || 'System').slice(0, 40),
      severity,
      progress,
      priority:
        typeof input.priority === 'number' && Number.isFinite(input.priority)
          ? Math.min(100, Math.max(0, Math.round(input.priority)))
          : 50,
      createdAt: existing?.createdAt ?? now,
      expiresAt: ttlMs ? now + ttlMs : undefined,
    };

    this.items.set(id, activity);
    this.trimOverflow();
    this.emit();
    return activity;
  }

  public dismiss(id: string): boolean {
    const removed = this.items.delete(id);
    if (removed) this.emit();
    return removed;
  }

  private trimOverflow(): void {
    const maxItems = 12;
    if (this.items.size <= maxItems) return;
    const sorted = this.list();
    for (let i = maxItems; i < sorted.length; i++) {
      this.items.delete(sorted[i].id);
    }
  }

  private sweepExpired(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, item] of this.items) {
      if (item.expiresAt && item.expiresAt <= now) {
        this.items.delete(id);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private normalizeSeverity(raw?: string): ActivitySeverity {
    if (raw === 'success' || raw === 'warning' || raw === 'accent') return raw;
    return 'info';
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
