import {
  ArrowLeftRight,
  CalendarDays,
  Check,
  Copy,
  Flame,
  Globe,
  Languages,
  Plus,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { IslandBridgeApi } from '../../../preload';
import {
  calculateHabitStreak,
  solarToVietnameseLunar,
  todayIsoDate,
} from '../../../shared/lifeUtils';
import type { LifeDataState } from '../../../shared/types';
import { useI18n } from '../../i18n/I18nContext';

const WORLD_PRESETS = [
  { label: 'Tokyo', timeZone: 'Asia/Tokyo' },
  { label: 'Seoul', timeZone: 'Asia/Seoul' },
  { label: 'Singapore', timeZone: 'Asia/Singapore' },
  { label: 'Sydney', timeZone: 'Australia/Sydney' },
  { label: 'London', timeZone: 'Europe/London' },
  { label: 'Paris', timeZone: 'Europe/Paris' },
  { label: 'New York', timeZone: 'America/New_York' },
  { label: 'Los Angeles', timeZone: 'America/Los_Angeles' },
];

const TTS_LANG_MAP: Record<string, string> = {
  vi: 'vi-VN',
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  'zh-CN': 'zh-CN',
};

interface LifeDailySectionProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  nowTick: Date;
  holdPopup: () => void;
  releasePopup: () => void;
  onPlayClick: () => void;
}

export function LifeDailySection({
  bridge,
  life,
  nowTick,
  holdPopup,
  releasePopup,
  onPlayClick,
}: LifeDailySectionProps) {
  const { locale, t } = useI18n();
  const [dailyView, setDailyView] = useState<'translate' | 'lunar' | 'habits' | 'world'>('translate');
  const [trInput, setTrInput] = useState('');
  const [trOutput, setTrOutput] = useState('');
  const [trFrom, setTrFrom] = useState('auto');
  const [trTo, setTrTo] = useState('vi');
  const [trLoading, setTrLoading] = useState(false);
  const [ttsRate, setTtsRate] = useState(1.0);
  const [cdTitle, setCdTitle] = useState('');
  const [cdDate, setCdDate] = useState('');
  const [habitName, setHabitName] = useState('');

  const lunarToday = useMemo(() => solarToVietnameseLunar(nowTick), [nowTick]);
  const todayStr = todayIsoDate(nowTick);

  const speakText = (text: string, langHint = 'vi-VN') => {
    if (!text.trim() || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langHint;
    utter.rate = ttsRate;
    window.speechSynthesis.speak(utter);
  };

  const handleTranslate = async () => {
    if (!trInput.trim() || trLoading) return;
    onPlayClick();
    setTrLoading(true);
    try {
      const res = await bridge.translateText({ text: trInput, from: trFrom, to: trTo });
      setTrOutput(res.translated);
    } finally {
      setTrLoading(false);
    }
  };

  const handleAddCountdown = () => {
    if (!cdTitle.trim() || !cdDate) return;
    onPlayClick();
    void bridge.updateLife({
      countdowns: [
        ...life.countdowns,
        { id: crypto.randomUUID(), title: cdTitle.trim(), targetDateIso: cdDate },
      ],
    });
    setCdTitle('');
  };

  const handleAddHabit = () => {
    if (!habitName.trim()) return;
    onPlayClick();
    void bridge.updateLife({
      habits: [
        ...life.habits,
        { id: crypto.randomUUID(), name: habitName.trim(), completedDates: [] },
      ],
    });
    setHabitName('');
  };

  return (
    <div className="subpanel-body">
      <div className="pill-subnav">
        <button type="button" className={`mini-btn ${dailyView === 'translate' ? 'accent' : ''}`} onClick={() => setDailyView('translate')}>
          <Languages size={10} /> {t('Dịch & Đọc giọng nói', 'Translate & Speak')}
        </button>
        <button type="button" className={`mini-btn ${dailyView === 'lunar' ? 'accent' : ''}`} onClick={() => setDailyView('lunar')}>
          <CalendarDays size={10} /> {t('Âm lịch & Đếm ngược', 'Lunar & Countdowns')}
        </button>
        <button type="button" className={`mini-btn ${dailyView === 'habits' ? 'accent' : ''}`} onClick={() => setDailyView('habits')}>
          <Flame size={10} /> {t('Chuỗi thói quen', 'Habit Streaks')}
        </button>
        <button type="button" className={`mini-btn ${dailyView === 'world' ? 'accent' : ''}`} onClick={() => setDailyView('world')}>
          <Globe size={10} /> {t('Giờ thế giới', 'World Clocks')}
        </button>
      </div>

      {dailyView === 'translate' && (
        <div className="subpanel-body">
          <div className="shelf-toolbar">
            <div className="shelf-toolbar-actions">
              <select
                value={trFrom}
                onMouseDown={holdPopup}
                onFocus={holdPopup}
                onBlur={releasePopup}
                onChange={(e) => {
                  releasePopup();
                  setTrFrom(e.target.value);
                }}
                className="audio-out-select"
              >
                <option value="auto">{t('Tự động', 'Auto')}</option>
                <option value="en">{t('Tiếng Anh', 'English')}</option>
                <option value="vi">{t('Tiếng Việt', 'Vietnamese')}</option>
                <option value="ja">{t('Tiếng Nhật', 'Japanese')}</option>
                <option value="ko">{t('Tiếng Hàn', 'Korean')}</option>
                <option value="zh-CN">{t('Tiếng Trung', 'Chinese')}</option>
              </select>
              <button
                type="button"
                className="icon-chip"
                title={t('Đảo chiều ngôn ngữ', 'Swap languages')}
                onClick={() => {
                  const prevF = trFrom === 'auto' ? 'en' : trFrom;
                  setTrFrom(trTo);
                  setTrTo(prevF);
                }}
              >
                <ArrowLeftRight size={10} />
              </button>
              <select
                value={trTo}
                onMouseDown={holdPopup}
                onFocus={holdPopup}
                onBlur={releasePopup}
                onChange={(e) => {
                  releasePopup();
                  setTrTo(e.target.value);
                }}
                className="audio-out-select"
              >
                <option value="vi">{t('Tiếng Việt', 'Vietnamese')}</option>
                <option value="en">{t('Tiếng Anh', 'English')}</option>
                <option value="ja">{t('Tiếng Nhật', 'Japanese')}</option>
                <option value="ko">{t('Tiếng Hàn', 'Korean')}</option>
                <option value="zh-CN">{t('Tiếng Trung', 'Chinese')}</option>
              </select>
            </div>
            <div className="shelf-toolbar-actions">
              <button
                type="button"
                className="mini-btn"
                onClick={async () => {
                  const clip = await bridge.readClipboardText();
                  if (clip) setTrInput(clip);
                }}
              >
                {t('Dán nhanh', 'Paste')}
              </button>
              <button type="button" className="mini-btn accent" disabled={trLoading} onClick={() => void handleTranslate()}>
                {trLoading ? t('Đang dịch...', 'Translating...') : t('Dịch ngay', 'Translate')}
              </button>
            </div>
          </div>

          <div className="dev-split-grid">
            <textarea
              value={trInput}
              spellCheck={false}
              onChange={(e) => setTrInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleTranslate();
                }
              }}
              placeholder={t(
                'Gõ hoặc dán đoạn cần dịch (nhấn Ctrl+Enter để dịch nhanh)...',
                'Type or paste text to translate (Ctrl+Enter to translate)...',
              )}
              className="note-textarea"
            />
            <div className="dev-col">
              <div className="dev-col-title">
                <span>
                  {t('Kết quả & Đọc giọng nói', 'Translation & Speech')} ({ttsRate.toFixed(1)}x)
                </span>
              </div>
              <div className="tr-result-box">
                {trOutput || t('Bản dịch sẽ hiện tại đây...', 'Translation will appear here...')}
              </div>
              <div className="shelf-toolbar-actions">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => speakText(trOutput || trInput, TTS_LANG_MAP[trTo] ?? 'vi-VN')}
                >
                  <Volume2 size={10} /> {t('Đọc to', 'Speak')}
                </button>
                <button type="button" className="mini-btn" onClick={() => window.speechSynthesis?.cancel()}>
                  <Square size={9} /> {t('Dừng', 'Stop')}
                </button>
                <input
                  type="range"
                  min={0.8}
                  max={1.8}
                  step={0.1}
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                  className="volume-slider"
                />
                {trOutput && (
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Sao chép bản dịch', 'Copy translation')}
                    onClick={() => void bridge.copyToClipboard(trOutput)}
                  >
                    <Copy size={10} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {dailyView === 'lunar' && (
        <div className="subpanel-body">
          <div className="webhook-bar">
            <strong className="accent-amber">
              {t('Âm lịch hôm nay', 'Vietnamese Lunar Today')}: {lunarToday.label}
            </strong>
            <span className="shelf-size">
              {t('Dương lịch', 'Solar')}: {nowTick.toLocaleDateString(locale)}
            </span>
          </div>
          <div className="input-inline-group">
            <input
              type="text"
              value={cdTitle}
              spellCheck={false}
              onChange={(e) => setCdTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCountdown();
              }}
              placeholder={t('Tên sự kiện (Sinh nhật, Đi chơi, Đóng tiền nhà...)', 'Event name (Birthday, Trip, Rent...)')}
              className="compact-input"
            />
            <input
              type="date"
              value={cdDate}
              onMouseDown={holdPopup}
              onFocus={holdPopup}
              onBlur={releasePopup}
              onChange={(e) => {
                releasePopup();
                setCdDate(e.target.value);
              }}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={handleAddCountdown}>
              <Plus size={11} /> {t('Ghim', 'Pin')}
            </button>
          </div>
          <div className="shelf-list">
            {life.countdowns.map((c) => {
              const diffDays = Math.ceil(
                (new Date(`${c.targetDateIso}T00:00:00`).getTime() - nowTick.getTime()) / (24 * 3600 * 1000),
              );
              return (
                <div key={c.id} className="dev-row">
                  <span className="meet-badge">
                    {diffDays > 0
                      ? t(`Còn ${diffDays} ngày`, `${diffDays}d left`)
                      : diffDays === 0
                        ? t('HÔM NAY!', 'TODAY!')
                        : t('Đã qua', 'Passed')}
                  </span>
                  <span className="shelf-name" style={{ flex: 1 }}>
                    {c.title} ({c.targetDateIso})
                  </span>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Xóa sự kiện', 'Delete countdown')}
                    onClick={() =>
                      void bridge.updateLife({ countdowns: life.countdowns.filter((x) => x.id !== c.id) })
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {dailyView === 'habits' && (
        <div className="subpanel-body">
          <div className="input-inline-group">
            <input
              type="text"
              value={habitName}
              spellCheck={false}
              onChange={(e) => setHabitName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddHabit();
              }}
              placeholder={t('Thêm thói quen hằng ngày rồi nhấn Enter...', 'Add a daily habit and press Enter...')}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={handleAddHabit}>
              <Plus size={11} /> {t('Thêm', 'Add')}
            </button>
          </div>
          <div className="shelf-list">
            {life.habits.map((h) => {
              const doneToday = h.completedDates.includes(todayStr);
              const streak = calculateHabitStreak(h.completedDates, nowTick);
              return (
                <div key={h.id} className="dev-row">
                  <button
                    type="button"
                    className={`mini-btn ${doneToday ? 'accent' : ''}`}
                    onClick={() => {
                      onPlayClick();
                      const nextDates = doneToday
                        ? h.completedDates.filter((d) => d !== todayStr)
                        : [...h.completedDates, todayStr];
                      void bridge.updateLife({
                        habits: life.habits.map((x) =>
                          x.id === h.id ? { ...x, completedDates: nextDates } : x,
                        ),
                      });
                    }}
                  >
                    <Check size={10} /> {doneToday ? t('Đã xong', 'Done') : t('Đánh dấu', 'Check')}
                  </button>
                  <span className="shelf-name" style={{ flex: 1 }}>
                    {h.name}
                  </span>
                  <span className="meet-badge">🔥 {t(`${streak} ngày`, `${streak}d`)}</span>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Xóa thói quen', 'Delete habit')}
                    onClick={() =>
                      void bridge.updateLife({ habits: life.habits.filter((x) => x.id !== h.id) })
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {dailyView === 'world' && (
        <div className="subpanel-body">
          <div className="pill-subnav">
            {WORLD_PRESETS.filter((p) => !life.worldClocks.some((c) => c.timeZone === p.timeZone))
              .slice(0, 5)
              .map((p) => (
                <button
                  key={p.timeZone}
                  type="button"
                  className="mini-btn"
                  onClick={() =>
                    void bridge.updateLife({
                      worldClocks: [
                        ...life.worldClocks,
                        { id: crypto.randomUUID(), label: p.label, timeZone: p.timeZone },
                      ],
                    })
                  }
                >
                  + {p.label}
                </button>
              ))}
          </div>
          <div className="world-grid">
            {life.worldClocks.map((wc) => {
              let formatted = '--:--';
              try {
                formatted = new Intl.DateTimeFormat(locale, {
                  timeZone: wc.timeZone,
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                }).format(nowTick);
              } catch {
                formatted = '--:--';
              }
              return (
                <div key={wc.id} className="metric-card">
                  <div className="metric-head">
                    <span className="metric-label">{wc.label}</span>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xóa múi giờ', 'Remove clock')}
                      onClick={() =>
                        void bridge.updateLife({
                          worldClocks: life.worldClocks.filter((x) => x.id !== wc.id),
                        })
                      }
                    >
                      <X size={10} />
                    </button>
                  </div>
                  <strong style={{ fontSize: 20 }}>{formatted}</strong>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
