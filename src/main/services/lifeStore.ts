import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import { DEFAULT_LIFE_DATA } from '../../shared/defaults';
import type { LifeDataState } from '../../shared/types';

export { DEFAULT_LIFE_DATA };

export class LifeStoreService {
  private state: LifeDataState = structuredClone(DEFAULT_LIFE_DATA);
  private readonly listeners = new Set<(next: LifeDataState) => void>();

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'axiom-life.json');
  }

  public subscribe(listener: (next: LifeDataState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(): LifeDataState {
    return structuredClone(this.state);
  }

  public async load(): Promise<LifeDataState> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LifeDataState>;
      this.state = {
        ...structuredClone(DEFAULT_LIFE_DATA),
        ...parsed,
        vietQr: { ...DEFAULT_LIFE_DATA.vietQr, ...(parsed.vietQr ?? {}) },
        wifiProfile: { ...DEFAULT_LIFE_DATA.wifiProfile, ...(parsed.wifiProfile ?? {}) },
        waterGarden: {
          ...structuredClone(DEFAULT_LIFE_DATA.waterGarden),
          ...(parsed.waterGarden ?? {}),
        },
      };
    } catch {
      this.state = structuredClone(DEFAULT_LIFE_DATA);
    }
    return this.get();
  }

  public async update(patch: Partial<LifeDataState>): Promise<LifeDataState> {
    this.state = {
      ...this.state,
      ...patch,
      vietQr: patch.vietQr ? { ...this.state.vietQr, ...patch.vietQr } : this.state.vietQr,
      wifiProfile: patch.wifiProfile
        ? { ...this.state.wifiProfile, ...patch.wifiProfile }
        : this.state.wifiProfile,
      waterGarden: patch.waterGarden
        ? { ...this.state.waterGarden, ...patch.waterGarden }
        : this.state.waterGarden,
    };
    await this.save();
    this.emit();
    return this.get();
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  private emit(): void {
    const snap = this.get();
    for (const listener of this.listeners) listener(snap);
  }
}
