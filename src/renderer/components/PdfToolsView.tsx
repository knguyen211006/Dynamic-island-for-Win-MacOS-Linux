import {
  FileImage,
  FileOutput,
  FileStack,
  FileText,
  Minimize2,
  RotateCw,
  Scissors,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { PdfToolResult } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';

interface PdfToolsViewProps {
  bridge: IslandBridgeApi;
  onPlayClick: () => void;
  onSuccessCelebrate?: () => void;
}

export function PdfToolsView({ bridge, onPlayClick, onSuccessCelebrate }: PdfToolsViewProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [rangeExpr, setRangeExpr] = useState('1-3');
  const [orderExpr, setOrderExpr] = useState('all');
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(90);
  const [result, setResult] = useState<PdfToolResult | null>(null);

  const runTool = async (fn: () => Promise<PdfToolResult | null>) => {
    onPlayClick();
    setBusy(true);
    try {
      const res = await fn();
      if (res) {
        setResult(res);
        if (res.ok) onSuccessCelebrate?.();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="subpanel-body pdf-studio">
      <div className="shelf-toolbar">
        <span className="shelf-caption">
          <Sparkles size={11} className="accent-theme" />{' '}
          {t(
            'Xử lý 100% offline trên máy — tạo tệp mới cạnh tệp gốc, không ghi đè',
            '100% offline local processing — saves new files beside originals',
          )}
        </span>
        {busy && <span className="status-flash">{t('Đang xử lý...', 'Processing...')}</span>}
      </div>

      {result && (
        <div className={`pdf-result-banner ${result.ok ? 'is-ok' : 'is-err'}`}>
          <span>{result.message}</span>
        </div>
      )}

      <div className="pdf-tools-grid">
        <button
          type="button"
          className="pdf-tool-card"
          disabled={busy}
          onClick={() =>
            void runTool(async () => {
              const files = await bridge.pickPdfToolFiles('images');
              if (files.length === 0) return null;
              return bridge.imagesToPdf(files);
            })
          }
        >
          <FileImage size={18} className="accent-theme" />
          <strong>{t('Ảnh → PDF', 'Images → PDF')}</strong>
          <span>{t('Gộp 1 hoặc nhiều ảnh PNG/JPG/WebP thành PDF', 'Combine PNG/JPG/WebP images into one PDF')}</span>
        </button>

        <button
          type="button"
          className="pdf-tool-card"
          disabled={busy}
          onClick={() =>
            void runTool(async () => {
              const files = await bridge.pickPdfToolFiles('pdfs');
              if (files.length === 0) return null;
              return bridge.mergePdfs(files);
            })
          }
        >
          <FileStack size={18} className="accent-green" />
          <strong>{t('Gộp nhiều PDF', 'Merge PDFs')}</strong>
          <span>{t('Chọn 2+ tệp PDF để nối thành một tệp duy nhất', 'Combine 2+ PDF files into a single document')}</span>
        </button>

        <button
          type="button"
          className="pdf-tool-card"
          disabled={busy}
          onClick={() =>
            void runTool(async () => {
              const files = await bridge.pickPdfToolFiles('pdf');
              if (files.length === 0) return null;
              return bridge.optimizePdf(files[0]);
            })
          }
        >
          <Minimize2 size={18} className="accent-amber" />
          <strong>{t('Nén / Tối ưu PDF', 'Optimize PDF')}</strong>
          <span>{t('Xóa metadata thừa & nén luồng đối tượng PDF', 'Strip metadata & compress PDF object streams')}</span>
        </button>

        <button
          type="button"
          className="pdf-tool-card"
          disabled={busy}
          onClick={() =>
            void runTool(async () => {
              const files = await bridge.pickPdfToolFiles('office');
              if (files.length === 0) return null;
              return bridge.officeToPdf(files[0]);
            })
          }
        >
          <FileOutput size={18} className="accent-violet" />
          <strong>{t('Word / Excel / PPT → PDF', 'Office → PDF')}</strong>
          <span>{t('Chuyển đổi offline qua LibreOffice hoặc MS Office', 'Offline convert via LibreOffice or MS Office')}</span>
        </button>
      </div>

      <div className="pdf-param-row">
        <div className="pdf-param-card">
          <div className="pdf-param-head">
            <Scissors size={12} className="accent-rose" />
            <strong>{t('Tách trang PDF', 'Split PDF')}</strong>
          </div>
          <div className="input-inline-group">
            <input
              type="text"
              value={rangeExpr}
              onChange={(e) => setRangeExpr(e.target.value)}
              placeholder={t('VD: 1-3, 5 hoặc để trống tách từng trang', 'e.g. 1-3, 5 or blank = each page')}
              spellCheck={false}
              className="compact-input"
            />
            <button
              type="button"
              className="mini-btn accent"
              disabled={busy}
              onClick={() =>
                void runTool(async () => {
                  const files = await bridge.pickPdfToolFiles('pdf');
                  if (files.length === 0) return null;
                  return bridge.splitPdf(files[0], rangeExpr);
                })
              }
            >
              {t('Chọn PDF', 'Pick PDF')}
            </button>
          </div>
        </div>

        <div className="pdf-param-card">
          <div className="pdf-param-head">
            <RotateCw size={12} className="accent-theme" />
            <strong>{t('Sắp xếp / Xoay trang', 'Reorder / Rotate')}</strong>
          </div>
          <div className="input-inline-group">
            <input
              type="text"
              value={orderExpr}
              onChange={(e) => setOrderExpr(e.target.value)}
              placeholder="all / 3,1,2"
              spellCheck={false}
              className="compact-input"
            />
            <select
              className="audio-out-select method-sel"
              value={rotateDeg}
              onMouseDown={() => bridge.setBlurSuppressed(true)}
              onBlur={() => window.setTimeout(() => bridge.setBlurSuppressed(false), 180)}
              onChange={(e) => {
                window.setTimeout(() => bridge.setBlurSuppressed(false), 180);
                setRotateDeg(Number(e.target.value) as 0 | 90 | 180 | 270);
              }}
            >
              <option value={0}>0°</option>
              <option value={90}>90°</option>
              <option value={180}>180°</option>
              <option value={270}>270°</option>
            </select>
            <button
              type="button"
              className="mini-btn accent"
              disabled={busy}
              onClick={() =>
                void runTool(async () => {
                  const files = await bridge.pickPdfToolFiles('pdf');
                  if (files.length === 0) return null;
                  return bridge.reorderRotatePdf(files[0], orderExpr, rotateDeg);
                })
              }
            >
              <FileText size={10} /> {t('Áp dụng', 'Apply')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
