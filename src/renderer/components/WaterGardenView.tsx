import { Bell, BellOff, Droplets, Minus, Plus, Sprout } from 'lucide-react';
import type { IslandBridgeApi } from '../../preload';
import type { LifeDataState, WaterPlantType } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';

interface WaterGardenViewProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  onPlayClick: () => void;
  onCelebrate?: () => void;
}

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function WaterGardenView({
  bridge,
  life,
  onPlayClick,
  onCelebrate,
}: WaterGardenViewProps) {
  const { t } = useI18n();
  const wg = life.waterGarden;
  const key = todayIso();
  const todayMl = wg.logsByDate[key] ?? 0;
  const pct = Math.min(100, Math.round((todayMl / Math.max(250, wg.goalMl)) * 100));
  const stage = pct >= 100 ? 4 : pct >= 70 ? 3 : pct >= 40 ? 2 : pct >= 15 ? 1 : 0;

  const updateGarden = (patch: Partial<typeof wg>) => {
    void bridge.updateLife({ waterGarden: { ...wg, ...patch } });
  };

  const addWater = (deltaMl: number) => {
    onPlayClick();
    const nextMl = Math.max(0, Math.min(8000, todayMl + deltaMl));
    updateGarden({
      logsByDate: { ...wg.logsByDate, [key]: nextMl },
      lastDrinkAt: deltaMl > 0 ? Date.now() : wg.lastDrinkAt,
    });
    if (deltaMl > 0 && nextMl >= wg.goalMl && todayMl < wg.goalMl) {
      onCelebrate?.();
    }
  };

  const plantOptions: Array<{ id: WaterPlantType; label: string; bloom: string }> = [
    { id: 'sprout', label: t('Cây vườn', 'Sprout'), bloom: '#34d399' },
    { id: 'pine', label: t('Thông Noel', 'Pine'), bloom: '#22c55e' },
    { id: 'rose', label: t('Hoa hồng', 'Rose'), bloom: '#fb7185' },
    { id: 'blossom', label: t('Cây đào', 'Blossom'), bloom: '#f472b6' },
  ];

  const activePlant = plantOptions.find((p) => p.id === wg.plantType) ?? plantOptions[0];

  const stageLabel =
    stage === 4
      ? t('Đã nở hoa rực rỡ! 🎉', 'Full bloom! 🎉')
      : stage === 3
        ? t('Sắp nở hoa rồi!', 'Almost blooming!')
        : stage === 2
          ? t('Cây đang lớn khỏe', 'Growing steadily')
          : stage === 1
            ? t('Vừa nảy mầm xanh', 'Freshly sprouted')
            : t('Uống ngụm nước đầu tiên để tưới cây nhé', 'Drink your first glass to water the seed');

  return (
    <div className="water-garden-grid">
      <div className="water-pot-card">
        <svg viewBox="0 0 140 130" width="128" height="118" className="water-plant-svg">
          {/* Soft ground glow */}
          <ellipse cx="70" cy="115" rx="46" ry="8" fill="rgba(56,189,248,0.14)" />
          {/* Clay pot */}
          <path d="M44 86 L96 86 L89 114 L51 114 Z" fill="#b45309" />
          <rect x="40" y="79" width="60" height="9" rx="4" fill="#d97706" />
          {/* Soil */}
          <ellipse cx="70" cy="84" rx="24" ry="4" fill="#451a03" />

          {/* Plant stages */}
          {stage >= 1 && (
            <path
              d={
                stage >= 3
                  ? 'M70 83 Q67 60 70 36'
                  : stage === 2
                    ? 'M70 83 Q68 68 70 52'
                    : 'M70 83 Q69 75 70 67'
              }
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
          )}
          {stage >= 1 && (
            <>
              <ellipse cx="61" cy="70" rx="9" ry="4.5" transform="rotate(-24 61 70)" fill="#4ade80" />
              <ellipse cx="79" cy="68" rx="9" ry="4.5" transform="rotate(24 79 68)" fill="#22c55e" />
            </>
          )}
          {stage >= 2 && (
            <>
              <ellipse cx="58" cy="56" rx="11" ry="5" transform="rotate(-28 58 56)" fill="#34d399" />
              <ellipse cx="82" cy="54" rx="11" ry="5" transform="rotate(28 82 54)" fill="#10b981" />
            </>
          )}
          {stage >= 3 && wg.plantType === 'pine' && (
            <>
              <polygon points="70,18 46,54 94,54" fill="#16a34a" />
              <polygon points="70,32 42,68 98,68" fill="#15803d" />
              {stage === 4 && <circle cx="70" cy="18" r="5" fill="#fbbf24" />}
            </>
          )}
          {stage >= 3 && wg.plantType !== 'pine' && (
            <>
              <circle cx="70" cy="34" r={stage === 4 ? 12 : 7} fill={activePlant.bloom} opacity="0.92" />
              {stage === 4 && (
                <>
                  <circle cx="58" cy="36" r="7" fill={activePlant.bloom} opacity="0.85" />
                  <circle cx="82" cy="36" r="7" fill={activePlant.bloom} opacity="0.85" />
                  <circle cx="70" cy="24" r="7" fill={activePlant.bloom} opacity="0.85" />
                  <circle cx="70" cy="34" r="5" fill="#fef08a" />
                </>
              )}
            </>
          )}
          {stage === 0 && <circle cx="70" cy="81" r="4" fill="#a16207" />}
        </svg>

        <strong className="water-ml-big">
          {todayMl} / {wg.goalMl} ml
        </strong>
        <span className="water-stage-sub">{stageLabel}</span>
        <div className="activity-bar-track" style={{ marginTop: 4 }}>
          <div className="activity-bar-fill severity-bg-info" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="life-form-col">
        <div className="water-btn-row">
          <button type="button" className="action-primary" onClick={() => addWater(wg.cupMl)}>
            <Droplets size={13} /> +{wg.cupMl} ml ({t('1 ly', '1 cup')})
          </button>
          <button type="button" className="mini-btn accent" onClick={() => addWater(500)}>
            <Plus size={11} /> 500 ml
          </button>
          <button type="button" className="icon-chip" title="-250 ml" onClick={() => addWater(-250)}>
            <Minus size={11} />
          </button>
        </div>

        <div className="setting-card">
          <span className="setting-label setting-label-row">
            <Sprout size={11} className="accent-green" /> {t('Chọn loại cây trồng', 'Choose Plant')}
          </span>
          <div className="cat-pill-row">
            {plantOptions.map((pl) => (
              <button
                key={pl.id}
                type="button"
                className={`seg-btn ${wg.plantType === pl.id ? 'is-active' : ''}`}
                style={{ padding: '4px 8px' }}
                onClick={() => {
                  onPlayClick();
                  updateGarden({ plantType: pl.id });
                }}
              >
                {pl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-card">
          <div className="setting-head-inline">
            <span className="setting-label">{t('Mục tiêu mỗi ngày', 'Daily Goal')}</span>
            <span className="setting-val">{wg.goalMl} ml</span>
          </div>
          <input
            type="range"
            min={1000}
            max={3500}
            step={250}
            value={wg.goalMl}
            onChange={(e) => updateGarden({ goalMl: Number(e.target.value) })}
            className="volume-slider"
          />
        </div>

        <div className="shelf-toolbar-actions">
          <button
            type="button"
            className={`toggle-chip ${wg.remindEnabled ? 'is-on' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              onPlayClick();
              updateGarden({ remindEnabled: !wg.remindEnabled });
            }}
          >
            {wg.remindEnabled ? <Bell size={11} /> : <BellOff size={11} />}{' '}
            {t('Nhắc uống nước mỗi 60p', 'Hydration nudge every 60m')}:{' '}
            {wg.remindEnabled ? t('BẬT', 'ON') : t('TẮT', 'OFF')}
          </button>
        </div>
      </div>
    </div>
  );
}
