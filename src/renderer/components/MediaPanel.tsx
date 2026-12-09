import {
  Headphones,
  Music,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { IslandBridgeApi } from '../../preload';
import type { AudioOutputDevice, MediaTrackInfo, SystemTelemetry } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { AudioSpectrumCanvas } from './AudioSpectrumCanvas';

interface MediaPanelProps {
  bridge: IslandBridgeApi;
  media: MediaTrackInfo;
  mediaActive: boolean;
  activeLyricText: string;
  realFft: boolean;
  onToggleRealFft: () => void;
  accentPrimary: string;
  telemetry: SystemTelemetry | null;
  audioOutputs: AudioOutputDevice[];
  onPlayClick: () => void;
}

export function MediaPanel({
  bridge,
  media,
  mediaActive,
  activeLyricText,
  realFft,
  onToggleRealFft,
  accentPrimary,
  telemetry,
  audioOutputs,
  onPlayClick,
}: MediaPanelProps) {
  const { t } = useI18n();

  return (
    <section className="media-panel">
      <div className="media-top">
        {media.artworkUrl && (
          <div
            className="media-ambient-glow"
            style={{ backgroundImage: `url(${media.artworkUrl})` }}
            aria-hidden="true"
          />
        )}
        <div className="media-art">
          {media.artworkUrl ? (
            <img src={media.artworkUrl} alt="" className="media-cover-img" />
          ) : (
            <div className={`media-orb ${media.state === 'playing' ? 'spinning' : ''}`}>
              <Music size={22} />
            </div>
          )}
        </div>
        <div className="media-meta">
          <span className="media-source">{media.sourceApp || t('Trình phát hệ thống', 'System Media')}</span>
          <h2 className="media-title">{media.title || t('Chưa có bài nhạc đang phát', 'Nothing Playing')}</h2>
          <p className="media-artist">
            {media.artist ||
              t(
                'Mở Spotify, YouTube, Apple Music hoặc trình duyệt để tự đồng bộ',
                'Play Spotify, YouTube, Apple Music, or browser media to sync automatically',
              )}
          </p>
        </div>
        <div className="media-spectrum-wrap">
          <AudioSpectrumCanvas
            active={media.state === 'playing'}
            realFft={realFft}
            bars={14}
            width={96}
            height={34}
            accent={accentPrimary}
          />
          <button
            type="button"
            className={`fft-pill ${realFft ? 'is-on' : ''}`}
            title={t('Bật sóng âm thực tế từ micro', 'Toggle live microphone FFT spectrum')}
            onClick={() => {
              onPlayClick();
              onToggleRealFft();
            }}
          >
            <Radio size={9} /> {realFft ? t('SÓNG THỰC', 'LIVE FFT') : t('SÓNG ÂM', 'SPECTRUM')}
          </button>
        </div>
      </div>

      <div className="lyrics-bar">
        <span className="lyrics-tag">{t('LỜI NHẠC', 'LYRICS')}</span>
        <span className="lyrics-line">
          {activeLyricText ||
            (mediaActive
              ? t('Đang tìm lời bài hát đồng bộ qua LRCLIB...', 'Searching synced lyrics via LRCLIB...')
              : t('Lời bài hát sẽ tự động hiện khi bạn phát nhạc', 'Synced lyrics appear automatically during playback'))}
        </span>
      </div>

      <div className="media-controls-row">
        <div className="transport-group">
          <button
            type="button"
            className="transport-btn"
            title={t('Bài trước', 'Previous')}
            onClick={() => void bridge.sendMediaCommand('previous')}
          >
            <SkipBack size={16} />
          </button>
          <button
            type="button"
            className="transport-btn primary-play"
            title={media.state === 'playing' ? t('Tạm dừng', 'Pause') : t('Phát', 'Play')}
            onClick={() => void bridge.sendMediaCommand('play-pause')}
          >
            {media.state === 'playing' ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button
            type="button"
            className="transport-btn"
            title={t('Bài tiếp theo', 'Next')}
            onClick={() => void bridge.sendMediaCommand('next')}
          >
            <SkipForward size={16} />
          </button>
        </div>

        <div className="volume-deck">
          <button
            type="button"
            className="icon-chip"
            title={telemetry?.muted ? t('Bật lại tiếng', 'Unmute') : t('Tắt tiếng', 'Mute')}
            onClick={() => void bridge.toggleMute()}
          >
            {telemetry?.muted || telemetry?.volumePercent === 0 ? (
              <VolumeX size={14} className="accent-rose" />
            ) : (
              <Volume2 size={14} className="accent-theme" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={telemetry?.volumePercent ?? 50}
            onChange={(e) => void bridge.setVolume(Number(e.target.value))}
            className="volume-slider"
          />
          <span className="volume-readout">
            {telemetry?.volumePercent !== null && telemetry?.volumePercent !== undefined
              ? `${telemetry.volumePercent}%`
              : '--'}
          </span>
        </div>
      </div>

      <div className="audio-out-row">
        <Headphones size={12} className="accent-theme" />
        <span className="audio-out-label">{t('Đầu ra', 'Output')}</span>
        <select
          className="audio-out-select"
          value={audioOutputs.find((d) => d.isDefault)?.id ?? ''}
          onMouseDown={() => bridge.setBlurSuppressed(true)}
          onFocus={() => bridge.setBlurSuppressed(true)}
          onBlur={() => window.setTimeout(() => bridge.setBlurSuppressed(false), 180)}
          onChange={(e) => {
            window.setTimeout(() => bridge.setBlurSuppressed(false), 180);
            onPlayClick();
            void bridge.setAudioOutput(e.target.value);
          }}
        >
          {audioOutputs.length === 0 ? (
            <option value="">{t('Loa mặc định hệ thống', 'Default System Speakers')}</option>
          ) : (
            audioOutputs.map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.name}
              </option>
            ))
          )}
        </select>
      </div>
    </section>
  );
}
