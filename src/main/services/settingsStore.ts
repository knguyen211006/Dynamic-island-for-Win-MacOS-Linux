import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import { DEFAULT_SETTINGS } from '../../shared/defaults';
import { sanitizeLanguage } from '../../shared/i18n';
import type { IslandSettings } from '../../shared/types';

export { DEFAULT_SETTINGS };

export class SettingsStore {
  private settings: IslandSettings = { ...DEFAULT_SETTINGS };
  private readonly listeners = new Set<(next: IslandSettings) => void>();

  private get filePath(): string {
    return path.join(app.getPath('userData'), 'axiom-settings.json');
  }

  public subscribe(listener: (next: IslandSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(): IslandSettings {
    return { ...this.settings };
  }

  public async load(): Promise<IslandSettings> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<IslandSettings>;
      this.settings = this.sanitize({ ...DEFAULT_SETTINGS, ...parsed });
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
    return this.get();
  }

  public async update(patch: Partial<IslandSettings>): Promise<IslandSettings> {
    this.settings = this.sanitize({ ...this.settings, ...patch });
    await this.save();
    this.emit();
    return this.get();
  }

  public async replaceAll(next: Partial<IslandSettings>): Promise<IslandSettings> {
    this.settings = this.sanitize({ ...DEFAULT_SETTINGS, ...next });
    await this.save();
    this.emit();
    return this.get();
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch {
      // Ignore disk persistence errors
    }
  }

  private sanitize(raw: IslandSettings): IslandSettings {
    const theme =
      raw.theme === 'emerald' || raw.theme === 'amber' || raw.theme === 'rose'
        ? raw.theme
        : 'cyan';
    const position =
      raw.position === 'left' || raw.position === 'right' ? raw.position : 'center';
    const scale =
      typeof raw.scale === 'number' && Number.isFinite(raw.scale)
        ? Math.min(1.12, Math.max(0.85, Number(raw.scale.toFixed(2))))
        : 1;
    const glassOpacity =
      typeof raw.glassOpacity === 'number' && Number.isFinite(raw.glassOpacity)
        ? Math.min(0.98, Math.max(0.65, Number(raw.glassOpacity.toFixed(2))))
        : 0.94;

    const appearanceMode = raw.appearanceMode === 'light' ? 'light' : 'dark';
    const displayStyle = raw.displayStyle === 'notch' ? 'notch' : 'pill';
    const visualizerTheme =
      raw.visualizerTheme === 'neon' ||
      raw.visualizerTheme === 'aurora' ||
      raw.visualizerTheme === 'waveform'
        ? raw.visualizerTheme
        : 'equalizer';
    const islandSkin =
      raw.islandSkin === 'misty' ||
      raw.islandSkin === 'cyber' ||
      raw.islandSkin === 'sakura' ||
      raw.islandSkin === 'forest' ||
      raw.islandSkin === 'custom'
        ? raw.islandSkin
        : 'none';
    const petType =
      raw.petType === 'none' ||
      raw.petType === 'bear' ||
      raw.petType === 'mochi' ||
      raw.petType === 'soot' ||
      raw.petType === 'fox' ||
      raw.petType === 'axolotl'
        ? raw.petType
        : 'puff';

    return {
      language: sanitizeLanguage(raw.language),
      theme,
      appearanceMode,
      displayStyle,
      visualizerTheme,
      islandSkin,
      customSkinDataUrl:
        typeof raw.customSkinDataUrl === 'string' &&
        raw.customSkinDataUrl.startsWith('data:image/') &&
        raw.customSkinDataUrl.length < 3_500_000
          ? raw.customSkinDataUrl
          : '',
      hideFromCapture: Boolean(raw.hideFromCapture),
      petType,
      clipboardSkipSecrets: raw.clipboardSkipSecrets !== false,
      position,
      scale,
      glassOpacity,
      soundEffects: Boolean(raw.soundEffects),
      hoverToPeek: Boolean(raw.hoverToPeek),
      autoHideFullscreen: Boolean(raw.autoHideFullscreen),
      showWeatherInIdle: Boolean(raw.showWeatherInIdle),
      showLyricsInCompact: Boolean(raw.showLyricsInCompact),
      weatherCity: String(raw.weatherCity ?? 'Ho Chi Minh City').trim().slice(0, 80),
      calendarIcsUrl: String(raw.calendarIcsUrl ?? '').trim().slice(0, 600),
      toggleShortcut:
        String(raw.toggleShortcut || DEFAULT_SETTINGS.toggleShortcut).trim().slice(0, 60),
      aiMonitorEnabled: raw.aiMonitorEnabled !== false,
      aiBellEnabled: raw.aiBellEnabled !== false,
      aiFlashEnabled: raw.aiFlashEnabled !== false,
    };
  }

  private emit(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
