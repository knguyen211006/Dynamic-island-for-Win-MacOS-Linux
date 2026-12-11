import { AlarmClock, Droplets, Languages, Sparkles, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { LifeDataState, LifeSubTab } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { LifeDailySection } from './life/LifeDailySection';
import { LifeFinanceSection } from './life/LifeFinanceSection';
import { LifeFunSection } from './life/LifeFunSection';
import { LifeQuickSection } from './life/LifeQuickSection';
import { WaterGardenView } from './WaterGardenView';

export interface MultiTimerItem {
  id: string;
  label: string;
  totalSec: number;
  remainingSec: number;
  running: boolean;
}

export interface SoftboxState {
  active: boolean;
  tone: 'warm' | 'neutral' | 'cool';
  brightness: number;
}

interface LifePanelProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  subTab: LifeSubTab;
  onSubTabChange: (tab: LifeSubTab) => void;
  multiTimers: MultiTimerItem[];
  onAddMultiTimer: (label: string, mins: number) => void;
  onToggleMultiTimer: (id: string) => void;
  onDeleteMultiTimer: (id: string) => void;
  breathingActive: boolean;
  onStartBreathing: () => void;
  softbox: SoftboxState;
  onSoftboxChange: (next: SoftboxState) => void;
  onPlayClick: () => void;
  onCelebrate?: () => void;
}

export function LifePanel({
  bridge,
  life,
  subTab,
  onSubTabChange,
  multiTimers,
  onAddMultiTimer,
  onToggleMultiTimer,
  onDeleteMultiTimer,
  breathingActive,
  onStartBreathing,
  softbox,
  onSoftboxChange,
  onPlayClick,
  onCelebrate,
}: LifePanelProps) {
  const { t } = useI18n();
  const [nowTick, setNowTick] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 10_000);
    return () => {
      window.clearInterval(id);
      bridge.setBlurSuppressed(false);
    };
  }, [bridge]);

  const holdPopup = () => bridge.setBlurSuppressed(true);
  const releasePopup = () => window.setTimeout(() => bridge.setBlurSuppressed(false), 180);

  return (
    <section className="tools-panel">
      <div className="subtab-strip">
        {(
          [
            { id: 'finance', label: t('Tài chính & QR', 'Finance & QR'), icon: Wallet },
            { id: 'daily', label: t('Dịch • Âm lịch • Thói quen', 'Translate • Lunar • Habits'), icon: Languages },
            { id: 'quick', label: t('Báo thức • Wi-Fi • Chữ', 'Alarms • Wi-Fi • Text'), icon: AlarmClock },
            { id: 'garden', label: t('Vườn nước', 'Water Garden'), icon: Droplets },
            { id: 'fun', label: t('Thư giãn • Ăn gì • Nhà', 'Relax • Spinner • Home'), icon: Sparkles },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`subtab-btn ${subTab === tab.id ? 'is-active' : ''}`}
              onClick={() => {
                onPlayClick();
                onSubTabChange(tab.id);
              }}
            >
              <Icon size={11} /> {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'finance' && (
        <LifeFinanceSection
          bridge={bridge}
          life={life}
          nowTick={nowTick}
          holdPopup={holdPopup}
          releasePopup={releasePopup}
          onPlayClick={onPlayClick}
        />
      )}

      {subTab === 'daily' && (
        <LifeDailySection
          bridge={bridge}
          life={life}
          nowTick={nowTick}
          holdPopup={holdPopup}
          releasePopup={releasePopup}
          onPlayClick={onPlayClick}
        />
      )}

      {subTab === 'quick' && (
        <LifeQuickSection
          bridge={bridge}
          life={life}
          multiTimers={multiTimers}
          onAddMultiTimer={onAddMultiTimer}
          onToggleMultiTimer={onToggleMultiTimer}
          onDeleteMultiTimer={onDeleteMultiTimer}
          holdPopup={holdPopup}
          releasePopup={releasePopup}
          onPlayClick={onPlayClick}
        />
      )}

      {subTab === 'garden' && (
        <WaterGardenView
          bridge={bridge}
          life={life}
          onPlayClick={onPlayClick}
          onCelebrate={onCelebrate}
        />
      )}

      {subTab === 'fun' && (
        <LifeFunSection
          bridge={bridge}
          life={life}
          breathingActive={breathingActive}
          onStartBreathing={onStartBreathing}
          softbox={softbox}
          onSoftboxChange={onSoftboxChange}
          holdPopup={holdPopup}
          releasePopup={releasePopup}
          onPlayClick={onPlayClick}
        />
      )}
    </section>
  );
}
