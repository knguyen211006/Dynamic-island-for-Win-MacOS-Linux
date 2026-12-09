import { Calendar, ExternalLink, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { CalendarMeeting } from '../../shared/types';
import type { AmbientChannel } from '../audio/ambientSynth';
import { useI18n } from '../i18n/I18nContext';
import { formatTimer } from '../utils/formatters';

interface FocusPanelProps {
  bridge: IslandBridgeApi;
  timerDuration: number;
  timerRemaining: number;
  timerRunning: boolean;
  onSelectPreset: (seconds: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  ambientLevels: Record<AmbientChannel, number>;
  onAmbientChange: (channel: AmbientChannel, value: number) => void;
  onStopAllAmbient: () => void;
  meetings: CalendarMeeting[];
  nowMs: number;
  onPlayClick: () => void;
}

export function FocusPanel({
  bridge,
  timerDuration,
  timerRemaining,
  timerRunning,
  onSelectPreset,
  onToggleTimer,
  onResetTimer,
  ambientLevels,
  onAmbientChange,
  onStopAllAmbient,
  meetings,
  nowMs,
  onPlayClick,
}: FocusPanelProps) {
  const { t } = useI18n();
  const [newMeetTitle, setNewMeetTitle] = useState('');
  const [newMeetMins, setNewMeetMins] = useState('15');
  const [newMeetUrl, setNewMeetUrl] = useState('');

  const timerRatio = timerDuration > 0 ? (timerDuration - timerRemaining) / timerDuration : 0;
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - timerRatio);

  const handleAddMeeting = async () => {
    if (!newMeetTitle.trim()) return;
    onPlayClick();
    await bridge.addMeeting({
      title: newMeetTitle.trim(),
      minutesFromNow: Number(newMeetMins) || 15,
      joinUrl: newMeetUrl.trim() || undefined,
    });
    setNewMeetTitle('');
    setNewMeetUrl('');
  };

  return (
    <section className="focus-grid">
      <div className="focus-left">
        <div className="timer-ring-compact">
          <svg viewBox="0 0 104 104" className="timer-svg">
            <circle cx="52" cy="52" r="44" className="timer-track" />
            <circle
              cx="52"
              cy="52"
              r="44"
              className="timer-progress"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
            />
          </svg>
          <div className="timer-readout">
            <strong>{formatTimer(timerRemaining)}</strong>
            <span data-focus-running={timerRunning ? '1' : '0'}>
              {timerRunning ? t('ĐANG CHẠY', 'RUNNING') : t('TẬP TRUNG', 'FOCUS')}
            </span>
          </div>
        </div>

        <div className="preset-row">
          {[5, 15, 25, 45].map((min) => (
            <button
              key={min}
              type="button"
              className={`preset-btn ${timerDuration === min * 60 ? 'is-selected' : ''}`}
              onClick={() => {
                onPlayClick();
                onSelectPreset(min * 60);
              }}
            >
              {min}
              {t('p', 'm')}
            </button>
          ))}
        </div>

        <div className="timer-action-row">
          <button type="button" className="action-primary" onClick={onToggleTimer}>
            {timerRunning ? <Pause size={13} /> : <Play size={13} />}
            <span>{timerRunning ? t('Tạm dừng', 'Pause') : t('Bắt đầu', 'Start')}</span>
          </button>
          <button type="button" className="action-ghost" title={t('Đặt lại đồng hồ', 'Reset timer')} onClick={onResetTimer}>
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <div className="focus-right">
        <div className="soundboard-card">
          <div className="subcard-head">
            <span>{t('Âm thanh nền thư giãn (Ngoại tuyến)', 'Ambient Soundscape (Offline)')}</span>
            {Object.values(ambientLevels).some((v) => v > 0) && (
              <button type="button" className="tiny-link" onClick={onStopAllAmbient}>
                {t('Tắt hết', 'Stop all')}
              </button>
            )}
          </div>
          <div className="sound-sliders-grid">
            {(
              [
                { id: 'rain', label: t('Mưa', 'Rain') },
                { id: 'fire', label: t('Lửa', 'Fire') },
                { id: 'brown', label: t('Nhiễu', 'Brown') },
                { id: 'cafe', label: t('Cà phê', 'Cafe') },
              ] as const
            ).map((ch) => (
              <label key={ch.id} className="sound-slider-item">
                <span>{ch.label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ambientLevels[ch.id]}
                  onChange={(e) => onAmbientChange(ch.id, Number(e.target.value))}
                  className="volume-slider"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="meetings-card">
          <div className="subcard-head">
            <span>
              <Calendar size={11} /> {t('Lịch họp sắp tới', 'Upcoming Meetings')}
            </span>
          </div>
          <div className="meet-add-row">
            <input
              type="text"
              value={newMeetTitle}
              spellCheck={false}
              onChange={(e) => setNewMeetTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddMeeting();
              }}
              placeholder={t('Tên cuộc họp...', 'Meeting title...')}
              className="compact-input"
            />
            <input
              type="number"
              min={1}
              max={480}
              value={newMeetMins}
              onChange={(e) => setNewMeetMins(e.target.value)}
              className="compact-input mins-in"
              title={t('Sau bao nhiêu phút', 'Minutes from now')}
            />
            <input
              type="text"
              value={newMeetUrl}
              spellCheck={false}
              onChange={(e) => setNewMeetUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddMeeting();
              }}
              placeholder={t('Link Meet/Zoom...', 'Meet/Zoom URL...')}
              className="compact-input"
            />
            <button
              type="button"
              className="icon-chip accent-chip"
              title={t('Thêm lịch họp', 'Add meeting')}
              onClick={() => void handleAddMeeting()}
            >
              <Plus size={11} />
            </button>
          </div>
          <div className="meet-list">
            {meetings.length === 0 ? (
              <span className="dev-empty">
                {t(
                  'Chưa có lịch họp — thêm ở trên hoặc đồng bộ .ics trong Cài đặt',
                  'No meetings yet — add above or sync .ics in Settings',
                )}
              </span>
            ) : (
              meetings.slice(0, 3).map((m) => {
                const minsLeft = Math.ceil((m.startAt - nowMs) / 60_000);
                return (
                  <div key={m.id} className="meet-row">
                    <span className="meet-badge">
                      {minsLeft <= 0 ? t('NGAY', 'NOW') : `${minsLeft}${t('p', 'm')}`}
                    </span>
                    <span className="shelf-name">{m.title}</span>
                    {m.joinUrl && (
                      <button
                        type="button"
                        className="mini-btn accent"
                        onClick={() => void bridge.openExternalUrl(m.joinUrl!)}
                      >
                        <ExternalLink size={10} /> {t('Vào họp', 'Join')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa cuộc họp', 'Remove meeting')}
                      onClick={() => void bridge.removeMeeting(m.id)}
                    >
                      <X size={10} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
