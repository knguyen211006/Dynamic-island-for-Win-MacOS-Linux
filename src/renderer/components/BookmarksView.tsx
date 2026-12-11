import { Bookmark, FilePlus2, Folder, FolderOpen, FolderPlus, Play, X } from 'lucide-react';
import { useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { BookmarkFolder, BookmarkItem } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';

interface BookmarksViewProps {
  bridge: IslandBridgeApi;
  bookmarks: BookmarkItem[];
  onPlayClick: () => void;
}

export function BookmarksView({ bridge, bookmarks, onPlayClick }: BookmarksViewProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<'all' | BookmarkFolder>('all');

  const folderLabels: Record<BookmarkFolder, string> = {
    general: t('Chung', 'General'),
    work: t('Công việc', 'Work'),
    projects: t('Dự án', 'Projects'),
    media: 'Media',
  };

  const targetFolder: BookmarkFolder = filter === 'all' ? 'general' : filter;
  const visible =
    filter === 'all' ? bookmarks : bookmarks.filter((b) => b.folder === filter);

  return (
    <div className="subpanel-body">
      <div className="shelf-toolbar">
        <div className="cat-pill-row">
          {(['all', 'general', 'work', 'projects', 'media'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`cat-pill cat-${f} ${filter === f ? 'is-active' : ''}`}
              onClick={() => {
                onPlayClick();
                setFilter(f);
              }}
            >
              {f === 'all' ? t('Tất cả', 'All') : folderLabels[f]}
            </button>
          ))}
        </div>
        <div className="shelf-toolbar-actions">
          <button
            type="button"
            className="mini-btn"
            onClick={() => {
              onPlayClick();
              void bridge.pickAndAddBookmarks('file', targetFolder);
            }}
          >
            <FilePlus2 size={11} /> {t('Ghim tệp', 'Pin File')}
          </button>
          <button
            type="button"
            className="mini-btn accent"
            onClick={() => {
              onPlayClick();
              void bridge.pickAndAddBookmarks('folder', targetFolder);
            }}
          >
            <FolderPlus size={11} /> {t('Ghim thư mục', 'Pin Folder')}
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="shelf-empty">
          <Bookmark size={20} className="accent-theme" />
          <p>
            {t(
              'Ghim các tệp và thư mục hay dùng (tài liệu, mã nguồn, dự án) để mở tức thì chỉ với 1 chạm.',
              'Bookmark frequently used files and folders to open them in 1 click.',
            )}
          </p>
        </div>
      ) : (
        <div className="shelf-list">
          {visible.map((bm) => (
            <div
              key={bm.id}
              className="clip-item"
              onClick={() => {
                onPlayClick();
                void bridge.openBookmark(bm.path);
              }}
            >
              <div className="shelf-ext">
                {bm.isDirectory ? <Folder size={13} /> : <Bookmark size={12} />}
              </div>
              <div className="shelf-file-info">
                <span className="shelf-name" title={bm.path}>
                  {bm.label}
                </span>
                <span className="shelf-size">
                  {folderLabels[bm.folder]} • {bm.path}
                </span>
              </div>
              <div className="shelf-item-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="icon-chip"
                  title={t('Mở ngay', 'Open')}
                  onClick={() => void bridge.openBookmark(bm.path)}
                >
                  <Play size={10} />
                </button>
                <button
                  type="button"
                  className="icon-chip"
                  title={t('Mở vị trí lưu', 'Show in folder')}
                  onClick={() => void bridge.revealBookmark(bm.path)}
                >
                  <FolderOpen size={10} />
                </button>
                <button
                  type="button"
                  className="icon-chip danger-chip"
                  title={t('Gỡ bookmark', 'Remove bookmark')}
                  onClick={() => void bridge.removeBookmark(bm.id)}
                >
                  <X size={10} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
