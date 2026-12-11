import {
  Archive,
  FileImage,
  FileStack,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Plus,
  QrCode,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { IslandBridgeApi } from '../../preload';
import type { LanShareSession, ShelfFileItem } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatBytes } from '../utils/formatters';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif']);

interface ShelfPanelProps {
  bridge: IslandBridgeApi;
  shelf: ShelfFileItem[];
  lanShare: LanShareSession | null;
  dragOver: boolean;
  onSmartConvertImage: (file: ShelfFileItem, format: 'webp' | 'jpg') => void;
  onPlayClick: () => void;
}

export function ShelfPanel({
  bridge,
  shelf,
  lanShare,
  dragOver,
  onSmartConvertImage,
  onPlayClick,
}: ShelfPanelProps) {
  const { lang, t } = useI18n();
  const shelfImages = shelf.filter((f) => IMAGE_EXTS.has(f.extension.toLowerCase()));
  const shelfPdfs = shelf.filter((f) => f.extension.toLowerCase() === 'pdf');

  return (
    <section className="shelf-panel">
      <div className="shelf-toolbar">
        <span className="shelf-caption">
          {dragOver
            ? t('Thả tệp vào Kệ tệp thông minh Axiom', 'Drop files onto Axiom Smart Shelf')
            : t(
                'Kéo thả tệp • Đổi WebP / Nén ZIP / OCR • Gửi sang điện thoại qua QR LAN',
                'Drag & drop files • WebP / ZIP / OCR • Share to phone via LAN QR',
              )}
        </span>
        <div className="shelf-toolbar-actions">
          <button type="button" className="mini-btn" onClick={() => void bridge.pickShelfFiles()}>
            <Plus size={11} /> {t('Thêm tệp', 'Add Files')}
          </button>
          {shelfImages.length > 0 && (
            <button
              type="button"
              className="mini-btn"
              title={t('Chuyển các ảnh trên kệ thành 1 tệp PDF offline', 'Convert shelf images to a single offline PDF')}
              onClick={() => {
                onPlayClick();
                void bridge.imagesToPdf(shelfImages.map((s) => s.path));
              }}
            >
              <FileImage size={11} /> {t('Ảnh→PDF', 'Img→PDF')}
            </button>
          )}
          {shelfPdfs.length >= 2 && (
            <button
              type="button"
              className="mini-btn"
              title={t('Gộp các tệp PDF trên kệ thành 1 tệp', 'Merge shelf PDFs into one file')}
              onClick={() => {
                onPlayClick();
                void bridge.mergePdfs(shelfPdfs.map((s) => s.path));
              }}
            >
              <FileStack size={11} /> {t('Gộp PDF', 'Merge PDF')}
            </button>
          )}
          {shelf.length > 0 && (
            <button
              type="button"
              className="mini-btn accent"
              onClick={() => {
                onPlayClick();
                void bridge.zipShelfFiles(shelf.map((s) => s.path));
              }}
            >
              <Archive size={11} /> {t('Nén ZIP', 'Zip All')}
            </button>
          )}
          {shelf.length > 0 && (
            <button type="button" className="mini-btn danger" onClick={() => void bridge.clearShelf()}>
              <Trash2 size={11} /> {t('Xóa hết', 'Clear')}
            </button>
          )}
        </div>
      </div>

      {lanShare?.active && (
        <div className="lan-qr-card">
          <img src={lanShare.qrDataUrl} alt={t('Mã QR Truyền LAN', 'LAN Drop QR')} className="lan-qr-img" />
          <div className="lan-qr-meta">
            <strong>
              {t('Truyền file LAN đang bật — Quét bằng điện thoại', 'LAN Drop Active — Scan with Phone')}
            </strong>
            <span>{lanShare.fileName}</span>
            <code>{lanShare.url}</code>
            <div className="shelf-toolbar-actions">
              <button type="button" className="mini-btn" onClick={() => void bridge.copyToClipboard(lanShare.url)}>
                {t('Chép đường dẫn', 'Copy URL')}
              </button>
              <button type="button" className="mini-btn danger" onClick={() => void bridge.stopLanShare()}>
                {t('Dừng chia sẻ', 'Stop')}
              </button>
            </div>
          </div>
        </div>
      )}

      {shelf.length === 0 ? (
        <div className="shelf-empty">
          <Upload size={22} className="accent-theme" />
          <p>
            {t(
              'Kéo thả tệp vào thanh Island để ghim, đổi ảnh sang WebP (xóa EXIF), quét chữ OCR, nén ZIP hoặc truyền sang điện thoại qua mã QR Wi-Fi nội bộ.',
              'Drop files onto the Island to pin, convert images to WebP (EXIF stripped), run OCR, ZIP to Desktop, or send to your phone over local Wi-Fi QR.',
            )}
          </p>
        </div>
      ) : (
        <div className="shelf-list">
          {shelf.map((file) => {
            const isImg = IMAGE_EXTS.has(file.extension.toLowerCase());
            return (
              <div
                key={file.id}
                className="shelf-item"
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  bridge.startNativeDrag(file.path);
                }}
              >
                <div className="shelf-ext">{file.extension.slice(0, 4).toUpperCase()}</div>
                <div className="shelf-file-info">
                  <span className="shelf-name" title={file.path}>
                    {file.name}
                  </span>
                  <span className="shelf-size">{formatBytes(file.sizeBytes, lang)}</span>
                </div>
                <div className="shelf-item-actions">
                  {isImg && (
                    <>
                      <button
                        type="button"
                        className="mini-btn"
                        title={t('Chuyển sang WebP & xóa dữ liệu EXIF', 'Convert to WebP & strip EXIF')}
                        onClick={() => onSmartConvertImage(file, 'webp')}
                      >
                        <ImageIcon size={10} /> WebP
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        title={t('Quét chữ từ ảnh này', 'Extract text from image')}
                        onClick={() => void bridge.runOcrFile(file.path)}
                      >
                        <FileText size={10} /> OCR
                      </button>
                    </>
                  )}
                  {!file.isDirectory && (
                    <button
                      type="button"
                      className="icon-chip accent-chip"
                      title={t('Tạo mã QR truyền sang điện thoại (LAN)', 'Generate LAN QR to phone')}
                      onClick={() => {
                        onPlayClick();
                        void bridge.startLanShare(file.path);
                      }}
                    >
                      <QrCode size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Mở tệp', 'Open file')}
                    onClick={() => void bridge.openShelfFile(file.path)}
                  >
                    <Play size={11} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Hiển thị trong thư mục', 'Show in folder')}
                    onClick={() => void bridge.revealShelfFile(file.path)}
                  >
                    <FolderOpen size={11} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Gỡ khỏi kệ', 'Remove from shelf')}
                    onClick={() => void bridge.removeShelfFile(file.id)}
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
