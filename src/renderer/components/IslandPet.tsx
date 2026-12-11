import { useState } from 'react';
import type { VirtualPetType } from '../../shared/types';

export type PetMood = 'sleeping' | 'idle' | 'working' | 'celebrate';

interface IslandPetProps {
  type: VirtualPetType;
  mood: PetMood;
  size?: number;
  interactive?: boolean;
  title?: string;
}

const PET_PALETTES: Record<
  Exclude<VirtualPetType, 'none'>,
  { body: string; cheek: string; ear: string; accent: string }
> = {
  puff: { body: '#f8fafc', cheek: '#fda4af', ear: '#e2e8f0', accent: '#38bdf8' },
  bear: { body: '#d6a46d', cheek: '#fca5a5', ear: '#b07b47', accent: '#fde68a' },
  mochi: { body: '#fef3c7', cheek: '#f9a8d4', ear: '#f59e0b', accent: '#fb7185' },
  soot: { body: '#1e293b', cheek: '#c084fc', ear: '#0f172a', accent: '#a78bfa' },
  fox: { body: '#fb923c', cheek: '#fde047', ear: '#ea580c', accent: '#ffffff' },
  axolotl: { body: '#f9a8d4', cheek: '#f43f5e', ear: '#ec4899', accent: '#fbcfe8' },
};

export function IslandPet({
  type,
  mood,
  size = 22,
  interactive = true,
  title,
}: IslandPetProps) {
  const [petted, setPetted] = useState(false);

  if (type === 'none') return null;

  const effectiveMood: PetMood = petted ? 'celebrate' : mood;
  const pal = PET_PALETTES[type];
  const eyeColor = type === 'soot' ? '#f8fafc' : '#0f172a';

  return (
    <span
      className={`island-pet mood-${effectiveMood} pet-${type}`}
      style={{ width: size, height: size }}
      title={title}
      onClick={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        setPetted(true);
        window.setTimeout(() => setPetted(false), 2400);
      }}
    >
      <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
        {/* Ears / Frills per pet species */}
        {type === 'bear' && (
          <>
            <circle cx="9.5" cy="10.5" r="4.8" fill={pal.ear} />
            <circle cx="26.5" cy="10.5" r="4.8" fill={pal.ear} />
            <circle cx="9.5" cy="10.5" r="2.2" fill={pal.cheek} opacity="0.7" />
            <circle cx="26.5" cy="10.5" r="2.2" fill={pal.cheek} opacity="0.7" />
          </>
        )}
        {(type === 'mochi' || type === 'fox') && (
          <>
            <polygon points="7,17 9.5,5.5 16,12" fill={pal.ear} />
            <polygon points="29,17 26.5,5.5 20,12" fill={pal.ear} />
            <polygon points="9.2,14.5 10.4,8.2 14,12.2" fill={pal.cheek} opacity="0.75" />
            <polygon points="26.8,14.5 25.6,8.2 22,12.2" fill={pal.cheek} opacity="0.75" />
          </>
        )}
        {type === 'axolotl' && (
          <>
            <path d="M7 15 L2 11 M6 19 L1.5 19 M7 23 L2.5 26" stroke={pal.ear} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M29 15 L34 11 M30 19 L34.5 19 M29 23 L33.5 26" stroke={pal.ear} strokeWidth="2.4" strokeLinecap="round" />
          </>
        )}
        {type === 'soot' && (
          <g stroke={pal.body} strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="4" x2="18" y2="8" />
            <line x1="8" y1="8" x2="11" y2="11" />
            <line x1="28" y1="8" x2="25" y2="11" />
            <line x1="4" y1="19" x2="8" y2="19" />
            <line x1="32" y1="19" x2="28" y2="19" />
          </g>
        )}

        {/* Main plush body */}
        <ellipse cx="18" cy="20.5" rx="12.5" ry="11.2" fill={pal.body} />
        {type === 'puff' && (
          <ellipse cx="18" cy="11.5" rx="5.5" ry="3.2" fill={pal.body} />
        )}
        {type === 'fox' && (
          <ellipse cx="18" cy="24.5" rx="8.5" ry="5.5" fill="#fff7ed" opacity="0.92" />
        )}

        {/* Rosy cheeks */}
        <ellipse cx="11.2" cy="22.8" rx="2.4" ry="1.4" fill={pal.cheek} opacity="0.78" />
        <ellipse cx="24.8" cy="22.8" rx="2.4" ry="1.4" fill={pal.cheek} opacity="0.78" />

        {/* Eyes & mouth by mood */}
        {effectiveMood === 'sleeping' ? (
          <>
            <path d="M11.5 19.5 Q13.5 21.5 15.5 19.5" fill="none" stroke={eyeColor} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M20.5 19.5 Q22.5 21.5 24.5 19.5" fill="none" stroke={eyeColor} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="18" cy="23.4" r="1.2" fill={eyeColor} opacity="0.65" />
          </>
        ) : effectiveMood === 'celebrate' ? (
          <>
            <path d="M11.2 20.5 Q13.5 17.2 15.8 20.5" fill="none" stroke={eyeColor} strokeWidth="1.9" strokeLinecap="round" />
            <path d="M20.2 20.5 Q22.5 17.2 24.8 20.5" fill="none" stroke={eyeColor} strokeWidth="1.9" strokeLinecap="round" />
            <path d="M15.8 23.2 Q18 25.8 20.2 23.2" fill="none" stroke={eyeColor} strokeWidth="1.7" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="13.5" cy="19.5" r={type === 'soot' ? 2.6 : 1.9} fill={eyeColor} />
            <circle cx="22.5" cy="19.5" r={type === 'soot' ? 2.6 : 1.9} fill={eyeColor} />
            {type === 'soot' && (
              <>
                <circle cx="13.5" cy="19.5" r="1.2" fill="#0f172a" />
                <circle cx="22.5" cy="19.5" r="1.2" fill="#0f172a" />
              </>
            )}
            <circle cx="14.2" cy="18.7" r="0.6" fill="#ffffff" />
            <circle cx="23.2" cy="18.7" r="0.6" fill="#ffffff" />
            <path d="M16.4 23 Q18 24.4 19.6 23" fill="none" stroke={eyeColor} strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
      </svg>

      {effectiveMood === 'sleeping' && <span className="pet-zzz">z</span>}
      {effectiveMood === 'celebrate' && <span className="pet-heart">♥</span>}
    </span>
  );
}
