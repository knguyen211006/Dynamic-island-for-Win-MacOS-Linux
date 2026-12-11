import {
  Cpu,
  Download,
  EyeOff,
  FolderOpen,
  Globe,
  ImagePlus,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import { resolveLanguage } from '../../shared/i18n';
import type {
  AccentTheme,
  AppLanguage,
  CompanionStatus,
  IslandPosition,
  IslandSettings,
  IslandSkinPreset,
  VirtualPetType,
  VisualizerTheme,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { IslandPet } from './IslandPet';

interface SettingsPanelProps {
  bridge: IslandBridgeApi;
  settings: IslandSettings;
  autoLaunch: boolean;
  onToggleAutoLaunch: () => void;
  onPlayClick: () => void;
}

export function SettingsPanel({
  bridge,
  settings,
  autoLaunch,
  onToggleAutoLaunch,
  onPlayClick,
}: SettingsPanelProps) {
  const { systemLocale, t } = useI18n();
  const [cityDraft, setCityDraft] = useState(settings.weatherCity);
  const [icsDraft, setIcsDraft] = useState(settings.calendarIcsUrl);
  const [shortcutDraft, setShortcutDraft] = useState(settings.toggleShortcut);
  const [statusNote, setStatusNote] = useState('');
  const [companion, setCompanion] = useState<CompanionStatus | null>(null);
  const [installingTools, setInstallingTools] = useState(false);

  const reloadCompanion = () => {
    void bridge.getCompanionStatus().then(setCompanion);
  };

  useEffect(() => {
    reloadCompanion();
  }, [bridge]);

  useEffect(() => {
    setCityDraft(settings.weatherCity);
  }, [settings.weatherCity]);

  useEffect(() => {
    setIcsDraft(settings.calendarIcsUrl);
  }, [settings.calendarIcsUrl]);

  useEffect(() => {
    setShortcutDraft(settings.toggleShortcut);
  }, [settings.toggleShortcut]);

  const patch = (next: Partial<IslandSettings>) => {
    onPlayClick();
    void bridge.updateSettings(next);
  };

  const flashStatus = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote(''), 2200);
  };

  const saveCity = async () => {
    await bridge.updateSettings({ weatherCity: cityDraft });
    await bridge.refreshWeather();
    flashStatus(t('Đã cập nhật thời tiết', 'Weather updated'));
  };

  const saveIcs = async () => {
    await bridge.updateSettings({ calendarIcsUrl: icsDraft });
    await bridge.refreshCalendar();
    flashStatus(t('Đã đồng bộ lịch .ics', '.ics calendar synced'));
  };

  const saveShortcut = async () => {
    await bridge.updateSettings({ toggleShortcut: shortcutDraft });
    flashStatus(t('Đã lưu phím tắt', 'Shortcut saved'));
  };

  const positionLabels: Record<IslandPosition, string> = {
    left: t('Trái', 'Left'),
    center: t('Giữa', 'Center'),
    right: t('Phải', 'Right'),
  };

  const autoResolvedTag = resolveLanguage('system', systemLocale).toUpperCase();
  const languageOptions: Array<{ id: AppLanguage; label: string }> = [
    { id: 'system', label: t(`Theo máy (${autoResolvedTag})`, `System (${autoResolvedTag})`) },
    { id: 'vi', label: 'Tiếng Việt' },
    { id: 'en', label: 'English' },
  ];

  const onText = t('BẬT', 'ON');
  const offText = t('TẮT', 'OFF');

  return (
    <section className="settings-panel">
      <div className="settings-grid">
        <div className="setting-card setting-card-full">
          <span className="setting-label setting-label-row">
            <Globe size={12} className="accent-theme" />
            {t('Ngôn ngữ hệ thống', 'System Language')}
          </span>
          <div className="segmented-row lang-segmented">
            {languageOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-lang-option={opt.id}
                className={`seg-btn ${settings.language === opt.id ? 'is-active' : ''}`}
                onClick={() => patch({ language: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-card">
          <span className="setting-label">{t('Giao diện & Kiểu đảo', 'Appearance & Style')}</span>
          <div className="settings-inline-pair">
            <div className="segmented-row two-col">
              <button
                type="button"
                className={`seg-btn ${settings.appearanceMode === 'dark' ? 'is-active' : ''}`}
                onClick={() => patch({ appearanceMode: 'dark' })}
              >
                {t('Tối', 'Dark')}
              </button>
              <button
                type="button"
                className={`seg-btn ${settings.appearanceMode === 'light' ? 'is-active' : ''}`}
                onClick={() => patch({ appearanceMode: 'light' })}
              >
                {t('Sáng', 'Light')}
              </button>
            </div>
            <div className="segmented-row two-col">
              <button
                type="button"
                className={`seg-btn ${settings.displayStyle === 'pill' ? 'is-active' : ''}`}
                onClick={() => patch({ displayStyle: 'pill' })}
              >
                Pill
              </button>
              <button
                type="button"
                className={`seg-btn ${settings.displayStyle === 'notch' ? 'is-active' : ''}`}
                onClick={() => patch({ displayStyle: 'notch' })}
              >
                Notch
              </button>
            </div>
          </div>
        </div>

        <div className="setting-card">
          <span className="setting-label setting-label-row">
            <Sparkles size={11} className="accent-theme" />
            {t('Theme sóng nhạc', 'Music Visualizer')}
          </span>
          <div className="segmented-row four-col">
            {(
              [
                { id: 'equalizer', label: 'EQ' },
                { id: 'neon', label: 'Neon' },
                { id: 'aurora', label: 'Aurora' },
                { id: 'waveform', label: 'Wave' },
              ] as Array<{ id: VisualizerTheme; label: string }>
            ).map((vt) => (
              <button
                key={vt.id}
                type="button"
                className={`seg-btn ${settings.visualizerTheme === vt.id ? 'is-active' : ''}`}
                onClick={() => patch({ visualizerTheme: vt.id })}
              >
                {vt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-card setting-card-full">
          <div className="setting-head-inline">
            <span className="setting-label setting-label-row">
              <Cpu size={11} className="accent-theme" />
              {t('Công cụ hệ điều hành & Tiện ích đồng bộ', 'OS Companion & Live Sync')}
              {companion && (
                <span className="os-detect-pill">
                  {companion.platform === 'darwin'
                    ? 'macOS'
                    : companion.platform === 'linux'
                      ? 'Linux'
                      : 'Windows'}
                </span>
              )}
            </span>
            <button
              type="button"
              className="icon-chip"
              title={t('Kiểm tra lại trạng thái hệ thống', 'Recheck OS capabilities')}
              onClick={() => {
                onPlayClick();
                reloadCompanion();
              }}
            >
              <RefreshCw size={10} />
            </button>
          </div>

          {companion && (
            <div className="companion-card-body">
              <div className="companion-tools-grid">
                {companion.tools.map((tool) => (
                  <div key={tool.id} className={`companion-tool-chip mode-${tool.mode}`}>
                    <span className={`live-dot ${tool.available ? 'severity-success' : 'severity-warning'}`} />
                    <div className="companion-tool-text">
                      <strong>{tool.name}</strong>
                      <span>{tool.detail}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="companion-actions-row">
                <button
                  type="button"
                  data-settings-open-ext-btn="1"
                  className="mini-btn accent"
                  onClick={async () => {
                    onPlayClick();
                    const res = await bridge.openBundledExtension();
                    flashStatus(res.message);
                  }}
                >
                  <FolderOpen size={10} />{' '}
                  {companion.extensionConnected
                    ? t('Extension YT & AI: ĐÃ NỐI', 'YT & AI Ext: CONNECTED')
                    : t('Cài Extension YT & Web AI', 'Setup YT & Web AI Ext')}
                </button>

                {companion.platform === 'darwin' && (
                  <>
                    <button
                      type="button"
                      className="mini-btn amber-on"
                      disabled={installingTools}
                      onClick={async () => {
                        onPlayClick();
                        setInstallingTools(true);
                        try {
                          const res = await bridge.installOsCompanionTools();
                          flashStatus(res.message);
                          reloadCompanion();
                        } finally {
                          setInstallingTools(false);
                        }
                      }}
                    >
                      <Wrench size={10} />{' '}
                      {installingTools
                        ? t('Đang cài Homebrew...', 'Installing...')
                        : t('Cài tối ưu macOS (Loa & Sáng)', 'Install macOS Tools')}
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        onPlayClick();
                        void bridge.openAudioCaptureSettings();
                      }}
                    >
                      <ShieldCheck size={10} /> {t('Quyền âm thanh macOS', 'macOS Audio Perm')}
                    </button>
                  </>
                )}

                {companion.platform === 'linux' && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={async () => {
                      onPlayClick();
                      const res = await bridge.installOsCompanionTools();
                      flashStatus(res.message);
                    }}
                  >
                    <Wrench size={10} /> {t('Chép lệnh cài gói Linux', 'Copy Linux Install Cmd')}
                  </button>
                )}
              </div>

              {companion.installHint && (
                <p className="companion-hint-text">{companion.installHint}</p>
              )}
            </div>
          )}
        </div>

        <div className="setting-card setting-card-full">
          <span className="setting-label setting-label-row">
            <Palette size={11} className="accent-violet" />
            {t('Skin nền đảo', 'Island Skin')}
          </span>
          <div className="skin-picker-row">
            {(
              [
                { id: 'none', label: t('Mặc định', 'Default') },
                { id: 'misty', label: 'Misty' },
                { id: 'cyber', label: 'Cyber' },
                { id: 'sakura', label: 'Sakura' },
                { id: 'forest', label: 'Forest' },
              ] as Array<{ id: IslandSkinPreset; label: string }>
            ).map((sk) => (
              <button
                key={sk.id}
                type="button"
                className={`seg-btn skin-btn ${settings.islandSkin === sk.id ? 'is-active' : ''}`}
                onClick={() => patch({ islandSkin: sk.id })}
              >
                {sk.label}
              </button>
            ))}
            <button
              type="button"
              className={`seg-btn skin-btn ${settings.islandSkin === 'custom' ? 'is-active' : ''}`}
              onClick={async () => {
                onPlayClick();
                const url = await bridge.pickCustomSkinImage();
                if (url) flashStatus(t('Đã áp dụng ảnh nền đảo!', 'Custom skin applied!'));
              }}
            >
              <ImagePlus size={10} /> {t('Ảnh riêng', 'Custom')}
            </button>
          </div>
        </div>

        <div className="setting-card setting-card-full">
          <span className="setting-label setting-label-row">
            {t('Thú ảo trên đảo', 'Virtual Pet')}
          </span>
          <div className="pet-picker-row">
            {(
              [
                { id: 'none', label: t('Tắt', 'Off') },
                { id: 'puff', label: 'Puff' },
                { id: 'bear', label: 'Bear' },
                { id: 'mochi', label: 'Mochi' },
                { id: 'soot', label: 'Soot' },
                { id: 'fox', label: 'Fox' },
                { id: 'axolotl', label: 'Axolotl' },
              ] as Array<{ id: VirtualPetType; label: string }>
            ).map((pet) => (
              <button
                key={pet.id}
                type="button"
                className={`seg-btn pet-btn ${settings.petType === pet.id ? 'is-active' : ''}`}
                onClick={() => patch({ petType: pet.id })}
              >
                {pet.id !== 'none' && (
                  <IslandPet type={pet.id} mood="idle" size={16} interactive={false} />
                )}
                <span>{pet.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="setting-card">
          <span className="setting-label">{t('Vị trí thanh Island', 'Island Position')}</span>
          <div className="segmented-row">
            {(['left', 'center', 'right'] as IslandPosition[]).map((pos) => (
              <button
                key={pos}
                type="button"
                className={`seg-btn ${settings.position === pos ? 'is-active' : ''}`}
                onClick={() => patch({ position: pos })}
              >
                {positionLabels[pos]}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-card">
          <span className="setting-label">{t('Màu chủ đạo', 'Accent Theme')}</span>
          <div className="theme-swatches wide-swatches">
            {(['cyan', 'emerald', 'amber', 'rose'] as AccentTheme[]).map((th) => (
              <button
                key={th}
                type="button"
                aria-label={t(`Chủ đề ${th}`, `${th} theme`)}
                className={`swatch swatch-${th} ${settings.theme === th ? 'is-selected' : ''}`}
                onClick={() => patch({ theme: th })}
              />
            ))}
          </div>
        </div>

        <div className="setting-card">
          <div className="setting-head-inline">
            <span className="setting-label">{t('Tỉ lệ hiển thị', 'Display Scale')}</span>
            <span className="setting-val">{Math.round(settings.scale * 100)}%</span>
          </div>
          <input
            type="range"
            min={85}
            max={112}
            value={Math.min(112, Math.round(settings.scale * 100))}
            onChange={(e) => patch({ scale: Number(e.target.value) / 100 })}
            className="volume-slider"
          />
        </div>

        <div className="setting-card">
          <div className="setting-head-inline">
            <span className="setting-label">{t('Độ đậm kính mờ', 'Glass Opacity')}</span>
            <span className="setting-val">{Math.round(settings.glassOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={65}
            max={98}
            value={Math.round(settings.glassOpacity * 100)}
            onChange={(e) => patch({ glassOpacity: Number(e.target.value) / 100 })}
            className="volume-slider"
          />
        </div>
      </div>

      <div className="toggles-grid">
        <button
          type="button"
          className={`toggle-chip ${settings.hoverToPeek ? 'is-on' : ''}`}
          onClick={() => patch({ hoverToPeek: !settings.hoverToPeek })}
        >
          {t('Chạm mép tự hé', 'Hover to Peek')}: {settings.hoverToPeek ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.autoHideFullscreen ? 'is-on' : ''}`}
          onClick={() => patch({ autoHideFullscreen: !settings.autoHideFullscreen })}
        >
          {t('Ẩn toàn màn hình', 'Hide Fullscreen')}: {settings.autoHideFullscreen ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.showWeatherInIdle ? 'is-on' : ''}`}
          onClick={() => patch({ showWeatherInIdle: !settings.showWeatherInIdle })}
        >
          {t('Thời tiết lúc chờ', 'Idle Weather')}: {settings.showWeatherInIdle ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.showLyricsInCompact ? 'is-on' : ''}`}
          onClick={() => patch({ showLyricsInCompact: !settings.showLyricsInCompact })}
        >
          {t('Lời nhạc thu gọn', 'Compact Lyrics')}: {settings.showLyricsInCompact ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.soundEffects ? 'is-on' : ''}`}
          onClick={() => patch({ soundEffects: !settings.soundEffects })}
        >
          {t('Âm thanh bấm', 'Click Sounds')}: {settings.soundEffects ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.aiMonitorEnabled ? 'is-on' : ''}`}
          onClick={() => patch({ aiMonitorEnabled: !settings.aiMonitorEnabled })}
        >
          {t('Giám sát AI', 'AI Monitor')}: {settings.aiMonitorEnabled ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.aiBellEnabled ? 'is-on' : ''}`}
          onClick={() => patch({ aiBellEnabled: !settings.aiBellEnabled })}
        >
          {t('Chuông AI', 'AI Bell')}: {settings.aiBellEnabled ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.aiFlashEnabled ? 'is-on' : ''}`}
          onClick={() => patch({ aiFlashEnabled: !settings.aiFlashEnabled })}
        >
          {t('Nháy sáng AI', 'AI Flash')}: {settings.aiFlashEnabled ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.hideFromCapture ? 'is-on' : ''}`}
          title={t('Ẩn Dynamic Island khi chụp ảnh, quay video hoặc chia sẻ màn hình', 'Exclude Dynamic Island from screenshots, recordings & screen sharing')}
          onClick={() => patch({ hideFromCapture: !settings.hideFromCapture })}
        >
          <EyeOff size={10} /> {t('Ẩn khi chụp/quay', 'Hide Capture')}:{' '}
          {settings.hideFromCapture ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.clipboardSkipSecrets ? 'is-on' : ''}`}
          onClick={() => patch({ clipboardSkipSecrets: !settings.clipboardSkipSecrets })}
        >
          {t('Lọc mật khẩu Clip', 'Skip Secrets')}:{' '}
          {settings.clipboardSkipSecrets ? onText : offText}
        </button>
        <button
          type="button"
          className={`toggle-chip ${autoLaunch ? 'is-on' : ''}`}
          onClick={onToggleAutoLaunch}
        >
          {t('Chạy cùng máy', 'Launch at Login')}: {autoLaunch ? onText : offText}
        </button>
      </div>

      <div className="settings-inputs-row">
        <div className="input-inline-group">
          <input
            type="text"
            value={cityDraft}
            onChange={(e) => setCityDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveCity();
            }}
            placeholder={t('Thành phố thời tiết...', 'Weather city...')}
            spellCheck={false}
            className="compact-input"
          />
          <button type="button" className="mini-btn" onClick={() => void saveCity()}>
            <RefreshCw size={10} /> {t('Lưu', 'Save')}
          </button>
        </div>

        <div className="input-inline-group">
          <input
            type="text"
            value={icsDraft}
            onChange={(e) => setIcsDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveIcs();
            }}
            placeholder={t('Đường dẫn lịch .ics...', 'Calendar .ics URL...')}
            spellCheck={false}
            className="compact-input"
          />
          <button type="button" className="mini-btn" onClick={() => void saveIcs()}>
            {t('Đồng bộ .ics', 'Sync .ics')}
          </button>
        </div>
      </div>

      <div className="settings-footer-row">
        <div className="input-inline-group">
          <input
            type="text"
            value={shortcutDraft}
            onChange={(e) => setShortcutDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveShortcut();
            }}
            placeholder={t('Phím tắt mở nhanh...', 'Toggle shortcut...')}
            spellCheck={false}
            className="compact-input shortcut-in"
          />
          <button type="button" className="mini-btn" onClick={() => void saveShortcut()}>
            {t('Gán phím', 'Apply')}
          </button>
        </div>

        <div className="shelf-toolbar-actions">
          {statusNote && <span className="status-flash">{statusNote}</span>}
          <button
            type="button"
            className="mini-btn"
            onClick={async () => {
              const ok = await bridge.exportSettingsJson();
              if (ok) flashStatus(t('Đã xuất bản sao lưu', 'Backup exported'));
            }}
          >
            <Download size={11} /> {t('Xuất JSON', 'Export JSON')}
          </button>
          <button
            type="button"
            className="mini-btn accent"
            onClick={async () => {
              const ok = await bridge.importSettingsJson();
              if (ok) flashStatus(t('Đã nhập bản sao lưu', 'Backup imported'));
            }}
          >
            <Upload size={11} /> {t('Nhập JSON', 'Import JSON')}
          </button>
        </div>
      </div>
    </section>
  );
}
