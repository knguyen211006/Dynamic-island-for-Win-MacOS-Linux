import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PluginDefinition } from '../../shared/types';

export class PluginLoaderService {
  private plugins: PluginDefinition[] = [];
  private readonly listeners = new Set<(list: PluginDefinition[]) => void>();

  public get pluginsDir(): string {
    return path.join(os.homedir(), '.axiom-island', 'plugins');
  }

  public subscribe(listener: (list: PluginDefinition[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public list(): PluginDefinition[] {
    return [...this.plugins];
  }

  public async reload(): Promise<PluginDefinition[]> {
    await fs.mkdir(this.pluginsDir, { recursive: true });
    const entries = await fs.readdir(this.pluginsDir);
    const jsonFiles = entries.filter((f) => f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      const starter: PluginDefinition = {
        id: 'github-trending',
        name: 'GitHub Xu hướng',
        description: 'Mở trang GitHub Trending trên trình duyệt mặc định',
        badge: 'WEB',
        actionType: 'url',
        target: 'https://github.com/trending',
        enabled: true,
      };
      const starter2: PluginDefinition = {
        id: 'ping-toast',
        name: 'Thông báo thử nghiệm',
        description: 'Bắn một thông báo hoạt động trực tiếp lên thanh Axiom Island',
        badge: 'LIVE',
        actionType: 'activity',
        target: 'Mọi hệ thống đang chạy mượt mà!',
        enabled: true,
      };
      await fs.writeFile(
        path.join(this.pluginsDir, 'github-trending.json'),
        JSON.stringify(starter, null, 2),
        'utf8',
      );
      await fs.writeFile(
        path.join(this.pluginsDir, 'ship-celebration.json'),
        JSON.stringify(starter2, null, 2),
        'utf8',
      );
      jsonFiles.push('github-trending.json', 'ship-celebration.json');
    }

    const loaded: PluginDefinition[] = [];
    for (const file of jsonFiles.slice(0, 24)) {
      try {
        const raw = await fs.readFile(path.join(this.pluginsDir, file), 'utf8');
        const parsed = JSON.parse(raw) as Partial<PluginDefinition>;
        if (!parsed.name || !parsed.target) continue;
        const actionType =
          parsed.actionType === 'url' ||
          parsed.actionType === 'activity' ||
          parsed.actionType === 'command'
            ? parsed.actionType
            : 'activity';
        loaded.push({
          id: parsed.id || path.basename(file, '.json'),
          name: String(parsed.name).slice(0, 60),
          description: String(parsed.description || '').slice(0, 140),
          badge: parsed.badge ? String(parsed.badge).slice(0, 10) : actionType.toUpperCase(),
          actionType,
          target: String(parsed.target),
          enabled: parsed.enabled !== false,
        });
      } catch {
        // Ignore malformed plugin files
      }
    }

    this.plugins = loaded;
    this.emit();
    return this.list();
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
