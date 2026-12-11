import {
  Bell,
  Check,
  CheckSquare,
  Copy,
  Download,
  FolderOpen,
  ImagePlus,
  Mic,
  Pin,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IslandBridgeApi } from '../../preload';
import type { NotebookEntry, VoiceMemoEntry } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';

interface NotebookPanelProps {
  bridge: IslandBridgeApi;
  notes: NotebookEntry[];
  voiceMemos: VoiceMemoEntry[];
  onPlayClick: () => void;
}

export function NotebookPanel({ bridge, notes, voiceMemos, onPlayClick }: NotebookPanelProps) {
  const { locale, t } = useI18n();
  const [mode, setMode] = useState<'notes' | 'voice'>('notes');
  const [selectedId, setSelectedId] = useState<string>(() => notes[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [copied, setCopied] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ id: string; title: string; content: string } | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [memoTitle, setMemoTitle] = useState('');
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const [playingMemoId, setPlayingMemoId] = useState<string | null>(null);
  const [recError, setRecError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (pending) {
      pendingSaveRef.current = null;
      void bridge.updateNote(pending);
    }
  }, [bridge]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q),
    );
  }, [notes, query]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? notes[0] ?? null,
    [notes, selectedId],
  );

  useEffect(() => {
    if (activeNote && activeNote.id !== selectedId) {
      setSelectedId(activeNote.id);
    }
  }, [activeNote, selectedId]);

  useEffect(() => {
    if (activeNote) {
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
    } else {
      setDraftTitle('');
      setDraftContent('');
    }
  }, [activeNote?.id]);

  useEffect(() => {
    return () => {
      flushPendingSave();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [flushPendingSave]);

  const scheduleSave = (id: string, nextTitle: string, nextContent: string) => {
    pendingSaveRef.current = { id, title: nextTitle, content: nextContent };
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      flushPendingSave();
    }, 320);
  };

  const handleCreate = async () => {
    onPlayClick();
    flushPendingSave();
    const created = await bridge.createNote({ title: t('Ghi chú mới', 'New Note'), content: '' });
    setSelectedId(created.id);
    setDraftTitle(created.title);
    setDraftContent(created.content);
  };

  const handleToggleChecklistLine = (lineIdx: number) => {
    if (!activeNote) return;
    onPlayClick();
    const lines = draftContent.split('\n');
    const line = lines[lineIdx] ?? '';
    if (/^\s*-\s*\[ \]\s*/.test(line)) {
      lines[lineIdx] = line.replace(/^(\s*-\s*)\[ \]/, '$1[x]');
    } else if (/^\s*-\s*\[x\]\s*/i.test(line)) {
      lines[lineIdx] = line.replace(/^(\s*-\s*)\[x\]/i, '$1[ ]');
    }
    const updated = lines.join('\n');
    setDraftContent(updated);
    pendingSaveRef.current = null;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void bridge.updateNote({ id: activeNote.id, title: draftTitle, content: updated });
  };

  const startRecording = async () => {
    onPlayClick();
    setRecError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError(t('Thiết bị không hỗ trợ ghi âm trực tiếp.', 'Direct audio recording is not supported.'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recStartRef.current = Date.now();
      setRecordSecs(0);

      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) chunksRef.current.push(evt.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((trTrack) => trTrack.stop());
        if (recTimerRef.current) {
          window.clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        const durationSec = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: preferredMime || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (dataUrl) {
            void bridge.saveVoiceMemo({
              title: memoTitle.trim() || t(`Ghi âm (${durationSec}s)`, `Voice Memo (${durationSec}s)`),
              base64Audio: dataUrl,
              durationSec,
            });
            setMemoTitle('');
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecordSecs((s) => s + 1);
      }, 1000);
    } catch (err) {
      setRecError(
        err instanceof Error
          ? t(`Không mở được micro: ${err.message}`, `Microphone error: ${err.message}`)
          : t('Không tìm thấy micro hoặc chưa cấp quyền', 'Microphone not found or permission denied'),
      );
    }
  };

  const stopRecording = () => {
    onPlayClick();
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const checklistLines = useMemo(() => {
    return draftContent
      .split('\n')
      .map((text, idx) => ({ text, idx }))
      .filter((entry) => /^\s*-\s*\[[ xX]\]\s+/.test(entry.text));
  }, [draftContent]);

  const wordCount = draftContent.trim() ? draftContent.trim().split(/\s+/).length : 0;

  return (
    <div className="tools-panel">
      <div className="subtab-strip">
        <button
          type="button"
          className={`subtab-btn ${mode === 'notes' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            setMode('notes');
          }}
        >
          {t('Sổ ghi chú', 'Notebook')} ({notes.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${mode === 'voice' ? 'is-active' : ''}`}
          onClick={() => {
            onPlayClick();
            flushPendingSave();
            setMode('voice');
          }}
        >
          <Mic size={11} /> {t('Ghi âm nhanh', 'Voice Memos')} ({voiceMemos.length})
        </button>
      </div>

      {mode === 'notes' ? (
        <section className="notebook-panel">
          <aside className="notebook-sidebar">
            <div className="note-search-row">
              <div className="note-search-box">
                <Search size={11} className="muted-icon" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('Tìm ghi chú...', 'Search notes...')}
                  spellCheck={false}
                  className="note-search-input"
                />
              </div>
              <button
                type="button"
                className="icon-chip accent-chip"
                title={t('Tạo ghi chú mới', 'Create new note')}
                onClick={() => void handleCreate()}
              >
                <Plus size={12} />
              </button>
            </div>

            <div className="note-list">
              {filteredNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  className={`note-list-item ${activeNote?.id === note.id ? 'is-selected' : ''}`}
                  onClick={() => {
                    onPlayClick();
                    flushPendingSave();
                    setSelectedId(note.id);
                  }}
                >
                  <div className="note-item-top">
                    <span className="note-item-title">{note.title || t('Chưa có tiêu đề', 'Untitled')}</span>
                    {note.pinned && <Pin size={10} className="accent-theme" />}
                  </div>
                  <span className="note-item-preview">
                    {note.content.replace(/\s+/g, ' ').slice(0, 42) || t('Ghi chú trống...', 'Empty note...')}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          <div className="notebook-editor-col">
            {activeNote ? (
              <>
                <div className="note-editor-head">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftTitle(val);
                      scheduleSave(activeNote.id, val, draftContent);
                    }}
                    onBlur={flushPendingSave}
                    placeholder={t('Tiêu đề ghi chú...', 'Note title...')}
                    spellCheck={false}
                    className="note-title-input"
                  />
                  <div className="note-head-actions">
                    <button
                      type="button"
                      className={`icon-chip ${activeNote.pinned ? 'is-pinned' : ''}`}
                      title={t('Ghim ghi chú lên đầu', 'Pin note to top')}
                      onClick={() => {
                        onPlayClick();
                        flushPendingSave();
                        void bridge.toggleNotePin(activeNote.id);
                      }}
                    >
                      <Pin size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Chèn dòng việc cần làm', 'Insert checklist item')}
                      onClick={() => {
                        onPlayClick();
                        const next = `${draftContent}${draftContent.endsWith('\n') || !draftContent ? '' : '\n'}- [ ] `;
                        setDraftContent(next);
                        scheduleSave(activeNote.id, draftTitle, next);
                      }}
                    >
                      <CheckSquare size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Đính kèm ảnh vào ghi chú', 'Attach image to note')}
                      onClick={async () => {
                        onPlayClick();
                        flushPendingSave();
                        const picked = await bridge.pickLifePhoto();
                        if (picked?.dataUrl) {
                          const nextImgs = [...(activeNote.images ?? []), picked.dataUrl].slice(0, 6);
                          await bridge.updateNote({ id: activeNote.id, images: nextImgs });
                        }
                      }}
                    >
                      <ImagePlus size={11} />
                    </button>
                    <button
                      type="button"
                      className={`icon-chip ${activeNote.dailyReminderTime ? 'is-pinned' : ''}`}
                      title={
                        activeNote.dailyReminderTime
                          ? t(
                              `Nhắc hằng ngày lúc ${activeNote.dailyReminderTime} (Nhấn để tắt)`,
                              `Daily reminder at ${activeNote.dailyReminderTime} (Click to clear)`,
                            )
                          : t('Đặt nhắc nhở hằng ngày (09:00)', 'Set daily reminder (09:00)')
                      }
                      onClick={() => {
                        onPlayClick();
                        flushPendingSave();
                        void bridge.updateNote({
                          id: activeNote.id,
                          dailyReminderTime: activeNote.dailyReminderTime ? null : '09:00',
                        });
                      }}
                    >
                      <Bell size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Sao chép toàn bộ', 'Copy note')}
                      onClick={async () => {
                        onPlayClick();
                        await bridge.copyToClipboard(`# ${draftTitle}\n\n${draftContent}`);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1400);
                      }}
                    >
                      {copied ? <Check size={11} className="accent-green" /> : <Copy size={11} />}
                    </button>
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Xuất thành tệp .md', 'Export as .md')}
                      onClick={() => {
                        onPlayClick();
                        flushPendingSave();
                        void bridge.exportNoteMarkdown({
                          ...activeNote,
                          title: draftTitle,
                          content: draftContent,
                        });
                      }}
                    >
                      <Download size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-chip danger-chip"
                      title={t('Xóa ghi chú', 'Delete note')}
                      onClick={() => {
                        onPlayClick();
                        pendingSaveRef.current = null;
                        if (saveTimerRef.current) {
                          window.clearTimeout(saveTimerRef.current);
                          saveTimerRef.current = null;
                        }
                        void bridge.deleteNote(activeNote.id);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {activeNote.dailyReminderTime && (
                  <div className="note-reminder-bar">
                    <Bell size={11} className="accent-amber" />
                    <span>{t('Nhắc hằng ngày lúc', 'Daily reminder at')}</span>
                    <input
                      type="time"
                      value={activeNote.dailyReminderTime}
                      onMouseDown={() => bridge.setBlurSuppressed(true)}
                      onFocus={() => bridge.setBlurSuppressed(true)}
                      onBlur={() => window.setTimeout(() => bridge.setBlurSuppressed(false), 180)}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^\d{2}:\d{2}$/.test(v)) {
                          void bridge.updateNote({ id: activeNote.id, dailyReminderTime: v });
                        }
                      }}
                      className="note-time-in"
                    />
                    <button
                      type="button"
                      className="icon-chip"
                      title={t('Tắt nhắc nhở', 'Clear reminder')}
                      onClick={() =>
                        void bridge.updateNote({ id: activeNote.id, dailyReminderTime: null })
                      }
                    >
                      <X size={10} />
                    </button>
                  </div>
                )}

                {activeNote.images && activeNote.images.length > 0 && (
                  <div className="note-attach-strip">
                    {activeNote.images.map((imgUrl, idx) => (
                      <div key={idx} className="note-attach-thumb">
                        <img
                          src={imgUrl}
                          alt=""
                          onClick={() =>
                            void bridge.pinImageOnDesktop({
                              dataUrl: imgUrl,
                              title: activeNote.title || 'Note Image',
                            })
                          }
                          title={t('Nhấn để ghim ảnh nổi lên desktop', 'Click to pin floating on desktop')}
                        />
                        <button
                          type="button"
                          className="note-attach-del"
                          onClick={() => {
                            const next = (activeNote.images ?? []).filter((_, i) => i !== idx);
                            void bridge.updateNote({ id: activeNote.id, images: next });
                          }}
                        >
                          <X size={9} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {checklistLines.length > 0 && (
                  <div className="note-checklist-strip">
                    {checklistLines.map(({ text, idx }) => {
                      const checked = /^\s*-\s*\[x\]/i.test(text);
                      const label = text.replace(/^\s*-\s*\[[ xX]\]\s+/, '');
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`check-pill ${checked ? 'is-done' : ''}`}
                          onClick={() => handleToggleChecklistLine(idx)}
                        >
                          {checked ? <CheckSquare size={11} /> : <Square size={11} />}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <textarea
                  value={draftContent}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftContent(val);
                    scheduleSave(activeNote.id, draftTitle, val);
                  }}
                  onBlur={flushPendingSave}
                  placeholder={t(
                    'Viết nhanh nội dung... Gõ `- [ ] việc cần làm` để tạo nút đánh dấu bên trên.',
                    'Type your note... Use `- [ ] task` to add clickable checklists above.',
                  )}
                  spellCheck={false}
                  className="note-textarea"
                />

                <div className="note-footer">
                  <span>
                    {wordCount} {t('từ', 'words')} • {draftContent.length} {t('ký tự', 'chars')}
                  </span>
                  <span>{t('Tự động lưu trên máy', 'Auto-saved locally')}</span>
                </div>
              </>
            ) : (
              <div className="shelf-empty">
                <p>
                  {t(
                    'Tạo ghi chú đầu tiên để giữ việc cần làm và ý tưởng ngay đỉnh màn hình.',
                    'Create your first note to keep tasks and ideas right at the top of your screen.',
                  )}
                </p>
                <button type="button" className="mini-btn accent" onClick={() => void handleCreate()}>
                  <Plus size={12} /> {t('Tạo ghi chú mới', 'New Note')}
                </button>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="subpanel-body">
          <div className="voice-rec-bar">
            <input
              type="text"
              value={memoTitle}
              onChange={(e) => setMemoTitle(e.target.value)}
              placeholder={t('Tên bản ghi âm (tùy chọn)...', 'Memo title (optional)...')}
              spellCheck={false}
              className="compact-input"
            />
            <button
              type="button"
              className={`mini-btn ${recording ? 'danger' : 'accent'}`}
              onClick={() => (recording ? stopRecording() : void startRecording())}
            >
              {recording ? <Square size={11} /> : <Mic size={11} />}
              {recording ? `${t('Dừng', 'Stop')} (${recordSecs}s)` : t('Ghi âm 1 chạm', '1-Tap Record')}
            </button>
          </div>
          {recError && (
            <span className="accent-rose" style={{ fontSize: 11 }}>
              {recError}
            </span>
          )}
          {playingAudioUrl && (
            <audio
              controls
              autoPlay
              src={playingAudioUrl}
              className="voice-player"
              onEnded={() => setPlayingMemoId(null)}
            />
          )}
          {voiceMemos.length === 0 ? (
            <div className="shelf-empty">
              <Mic size={22} className="accent-theme" />
              <p>
                {t(
                  'Nhấn Ghi âm 1 chạm để lưu nhanh ý tưởng bằng giọng nói rồi nghe lại ngay tại đây.',
                  'Click 1-Tap Record to capture voice thoughts and play them back anytime.',
                )}
              </p>
            </div>
          ) : (
            <div className="shelf-list">
              {voiceMemos.map((memo) => (
                <div key={memo.id} className="shelf-item">
                  <div className="shelf-ext">{memo.durationSec}s</div>
                  <div className="shelf-file-info">
                    <span className="shelf-name">{memo.title}</span>
                    <span className="shelf-size">
                      {new Date(memo.createdAt).toLocaleString(locale)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`icon-chip ${playingMemoId === memo.id ? 'is-pinned' : ''}`}
                    title={t('Nghe lại', 'Play')}
                    onClick={async () => {
                      onPlayClick();
                      const url = await bridge.readVoiceMemo(memo.id);
                      if (url) {
                        setPlayingAudioUrl(url);
                        setPlayingMemoId(memo.id);
                      }
                    }}
                  >
                    <Play size={11} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Mở thư mục chứa tệp', 'Show in folder')}
                    onClick={() => void bridge.revealVoiceMemo(memo.filePath)}
                  >
                    <FolderOpen size={11} />
                  </button>
                  <button
                    type="button"
                    className="icon-chip danger-chip"
                    title={t('Xóa bản ghi', 'Delete memo')}
                    onClick={() => {
                      if (playingMemoId === memo.id) {
                        setPlayingAudioUrl(null);
                        setPlayingMemoId(null);
                      }
                      void bridge.deleteVoiceMemo(memo.id);
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
