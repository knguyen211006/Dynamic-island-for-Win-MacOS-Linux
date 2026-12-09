import {
  ExternalLink,
  Headphones,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type {
  AudioOutputDevice,
  LyricsPayload,
  MediaTrackInfo,
  SystemTelemetry,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { AudioSpectrumCanvas } from './AudioSpectrumCanvas';

interface MediaPanelProps {
  bridge: IslandBridgeApi;
  media: MediaTrackInfo;
  livePositionSec: number | null;
  lyrics: LyricsPayload | null;
  activeLyricText: string;
  nextLyricText: string;
  isIntroWait: boolean;
  lyricOffsetSec: number;
  onAdjustLyricOffset: (delta: number) => void;
  onResetLyricOffset: () => void;
  realFft: boolean;
  onToggleRealFft: () => void;
  onFocusSource: () => void;
  accentPrimary: string;
  telemetry: SystemTelemetry | null;
  audioOutputs: AudioOutputDevice[];
  onPlayClick: () => void;
}

function formatSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MediaPanel({
  bridge,
  media,
  livePositionSec,
  lyrics,
  activeLyricText,
  nextLyricText,
  isIntroWait,
  lyricOffsetSec,
  onAdjustLyricOffset,
  onResetLyricOffset,
  realFft,
  onToggleRealFft,
  onFocusSource,
  accentPrimary,
  telemetry,
  audioOutputs,
  onPlayClick,
}: MediaPanelProps) {
  const { t } = useI18n();
  const [lyricsRefreshing, setLyricsRefreshing] = useState(false);

  const hasTrack = Boolean(media.title && media.state !== 'unavailable');
  const hasTimeline =
    typeof media.durationSec === 'number' &&
    media.durationSec > 1 &&
    livePositionSec !== null;
  const progressPct = hasTimeline
    ? Math.max(0, Math.min(100, (livePositionSec / (media.durationSec ?? 1)) * 100))
    : 0;

  const handleRefreshLyrics = async () => {
    if (!hasTrack || lyricsRefreshing) return;
    onPlayClick();
    setLyricsRefreshing(true);
    try {
      await bridge.refreshLyrics();
    } finally {
      window.setTimeout(() => setLyricsRefreshing(false), 400);
    }
  };

  const lyricStatusText = () => {
    if (!hasTrack) {
      return t(
        'Lời bài hát sẽ tự động hiện khi bạn phát nhạc',
        'Synced lyrics appear automatically during playback',
      );
    }
    if (lyrics?.status === 'loading' || lyricsRefreshing) {
      return t('Đang tìm lời bài hát đồng bộ...', 'Searching synced lyrics...');
    }
    if (lyrics?.status === 'not_found') {
      return t(
        'Chưa có lời đồng bộ cho bài này — bấm làm mới để thử lại',
        'No lyrics found for this track — click refresh to retry',
      );
    }
    return t('Đang tải lời bài hát...', 'Loading lyrics...');
  };

  return (
    <section className="media-panel">
      <div className="media-hero">
        {media.artworkUrl && (
          <div
            className="media-ambient-glow"
            style={{ backgroundImage: `url(${media.artworkUrl})` }}
            aria-hidden="true"
          />
        )}

        <button
          type="button"
          className={`media-art-btn ${hasTrack ? 'is-clickable' : ''}`}
          disabled={!hasTrack}
          title={
            hasTrack
              ? t(
                  `Nhấn để quay lại ${media.sourceApp || 'nơi đang phát nhạc'}`,
                  `Click to jump to ${media.sourceApp || 'playing app'}`,
                )
              : undefined
          }
          onClick={() => {
            if (hasTrack) onFocusSource();
          }}
        >
          {media.artworkUrl ? (
            <img
              src={media.artworkUrl}
              alt=""
              className={`media-cover-img ${media.state === 'playing' ? 'is-playing-art' : ''}`}
            />
          ) : (
            <div className={`media-orb ${media.state === 'playing' ? 'spinning' : ''}`}>
              <Music size={24} />
            </div>
          )}
          {hasTrack && (
            <span className="media-art-open-badge" aria-hidden="true">
              <ExternalLink size={11} />
            </span>
          )}
        </button>

        <div className="media-meta-col">
          <div
            className={`media-meta-click ${hasTrack ? 'is-clickable' : ''}`}
            role={hasTrack ? 'button' : undefined}
            tabIndex={hasTrack ? 0 : undefined}
            title={
              hasTrack
                ? t(
                    `Nhấn để quay lại ${media.sourceApp || 'nơi đang phát nhạc'}`,
                    `Click to jump to ${media.sourceApp || 'active player'}`,
                  )
                : undefined
            }
            onClick={() => {
              if (hasTrack) onFocusSource();
            }}
            onKeyDown={(e) => {
              if (hasTrack && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onFocusSource();
              }
            }}
          >
            <div className="media-source-row">
              <span className={`media-live-dot ${media.state === 'playing' ? 'is-playing' : ''}`} />
              <span className="media-source">
                {media.sourceApp || t('Trình phát hệ thống', 'System Media')}
              </span>
              {hasTrack && (
                <span className="media-jump-hint">
                  <ExternalLink size={10} /> {t('Mở nơi phát', 'Open player')}
                </span>
              )}
            </div>
            <h2 className="media-title" title={media.title || undefined}>
              {media.title || t('Chưa có bài nhạc đang phát', 'Nothing Playing')}
            </h2>
            <p className="media-artist" title={media.artist || undefined}>
              {media.artist ||
                t(
                  'Mở YouTube, Spotify, Apple Music hoặc trình duyệt để tự đồng bộ',
                  'Play YouTube, Spotify, Apple Music, or browser media to sync',
                )}
            </p>
          </div>

          {hasTimeline && (
            <div className="media-timeline">
              <span className="media-time-label">{formatSec(livePositionSec)}</span>
              <div className="media-progress-track">
                <div className="media-progress-fill" style={{ width: `${progressPct.toFixed(2)}%` }} />
              </div>
              <span className="media-time-label">{formatSec(media.durationSec ?? 0)}</span>
            </div>
          )}
        </div>

        <div className="media-spectrum-wrap">
          <AudioSpectrumCanvas
            active={media.state === 'playing'}
            realFft={realFft}
            bars={14}
            width={92}
            height={36}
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

      <div className={`lyrics-card ${activeLyricText || isIntroWait ? 'has-lyrics' : ''}`}>
        <div className="lyrics-card-head">
          <span className="lyrics-tag">{t('LỜI NHẠC', 'LYRICS')}</span>
          <div className="lyrics-lines-wrap">
            {isIntroWait ? (
              <>
                <span className="lyrics-line is-intro">♪ {t('Nhạc dạo...', 'Instrumental...')}</span>
                {nextLyricText && <span className="lyrics-line is-next">{nextLyricText}</span>}
              </>
            ) : activeLyricText ? (
              <>
                <span key={activeLyricText} className="lyrics-line is-current">
                  {activeLyricText}
                </span>
                {nextLyricText && <span className="lyrics-line is-next">{nextLyricText}</span>}
              </>
            ) : (
              <span className="lyrics-line is-empty">{lyricStatusText()}</span>
            )}
          </div>

          {hasTrack && (
            <div className="lyrics-actions">
              {lyrics?.status === 'found' && lyrics.synced && (
                <div
                  className="lyrics-offset-group"
                  title={t(
                    'Chỉnh khớp lời sớm/trễ nếu MV có đoạn dạo khác bản gốc',
                    'Nudge lyrics earlier/later to match MV intros',
                  )}
                >
                  <button
                    type="button"
                    className="lyrics-nudge-btn"
                    title={t('Lùi lời 0.5 giây', 'Delay lyrics by 0.5s')}
                    onClick={() => {
                      onPlayClick();
                      onAdjustLyricOffset(-0.5);
                    }}
                  >
                    <Minus size={10} />
                  </button>
                  {lyricOffsetSec !== 0 && (
                    <button
                      type="button"
                      className="lyrics-offset-val"
                      title={t('Nhấn để đặt lại 0s', 'Click to reset to 0s')}
                      onClick={() => {
                        onPlayClick();
                        onResetLyricOffset();
                      }}
                    >
                      {lyricOffsetSec > 0 ? `+${lyricOffsetSec.toFixed(1)}s` : `${lyricOffsetSec.toFixed(1)}s`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="lyrics-nudge-btn"
                    title={t('Đẩy lời sớm 0.5 giây', 'Advance lyrics by 0.5s')}
                    onClick={() => {
                      onPlayClick();
                      onAdjustLyricOffset(0.5);
                    }}
                  >
                    <Plus size={10} />
                  </button>
                </div>
              )}
              <button
                type="button"
                className={`icon-chip lyrics-refresh-btn ${lyricsRefreshing ? 'is-spinning' : ''}`}
                title={t('Tìm lại lời bài hát', 'Retry lyrics search')}
                onClick={() => void handleRefreshLyrics()}
              >
                <RotateCw size={11} />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="media-controls-row">
        <div className="transport-group">
          <button
            type="button"
            className="transport-btn"
            title={t('Bài trước', 'Previous')}
            onClick={() => {
              onPlayClick();
              void bridge.sendMediaCommand('previous');
            }}
          >
            <SkipBack size={16} />
          </button>
          <button
            type="button"
            className="transport-btn primary-play"
            title={media.state === 'playing' ? t('Tạm dừng', 'Pause') : t('Phát', 'Play')}
            onClick={() => {
              onPlayClick();
              void bridge.sendMediaCommand('play-pause');
            }}
          >
            {media.state === 'playing' ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button
            type="button"
            className="transport-btn"
            title={t('Bài tiếp theo', 'Next')}
            onClick={() => {
              onPlayClick();
              void bridge.sendMediaCommand('next');
            }}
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
