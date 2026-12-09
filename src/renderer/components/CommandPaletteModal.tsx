import { CornerDownLeft, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { evaluateCommandInput, type CommandPreview } from '../utils/commandEngine';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onExecute: (preview: CommandPreview) => void;
}

export function CommandPaletteModal({ open, onClose, onExecute }: CommandPaletteModalProps) {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const preview = useMemo(() => evaluateCommandInput(query, lang), [query, lang]);

  if (!open) return null;

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <Search size={14} className="accent-theme" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              } else if (e.key === 'Enter' && preview.kind !== 'empty') {
                e.preventDefault();
                onExecute(preview);
                onClose();
              }
            }}
            placeholder={t(
              'Tính (250000*1.08), đổi đơn vị (50 usd to vnd), >note, >zen, >ocr, >color...',
              'Calculate (250000*1.08), convert (50 usd to vnd), >note, >zen, >ocr, >color...',
            )}
            spellCheck={false}
            className="cmd-input"
          />
          <button type="button" className="icon-chip" title={t('Đóng', 'Close')} onClick={onClose}>
            <X size={11} />
          </button>
        </div>

        <button
          type="button"
          className="cmd-result-card"
          disabled={preview.kind === 'empty'}
          onClick={() => {
            if (preview.kind !== 'empty') {
              onExecute(preview);
              onClose();
            }
          }}
        >
          <div className="cmd-result-text">
            <strong>{preview.title}</strong>
            <span>{preview.subtitle}</span>
          </div>
          {preview.kind !== 'empty' && <CornerDownLeft size={13} className="accent-theme" />}
        </button>

        <div className="cmd-hints">
          <span>100 usd to vnd</span>
          <span>32 c to f</span>
          <span>{t('>note Mua sữa', '>note Buy milk')}</span>
          <span>&gt;zen</span>
          <span>&gt;ocr</span>
          <span>&gt;color</span>
        </div>
      </div>
    </div>
  );
}
