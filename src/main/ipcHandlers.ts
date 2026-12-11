import { exec } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import { resolveLanguage, tr } from '../shared/i18n';
import { IPC_CHANNELS } from '../shared/ipc';
import type {
  ActivityPayloadInput,
  AudioOutputDevice,
  BookmarkFolder,
  ClipboardCategory,
  IslandRect,
  IslandSettings,
  IslandStateSnapshot,
  LifeDataState,
  MediaControlCommand,
  MediaTrackInfo,
  NotebookEntry,
  QuickSystemAction,
  SmartHomeTile,
  SystemTelemetry,
} from '../shared/types';
import type { PlatformAdapter, VolumeState } from './platform';
import type { ActivityQueueService } from './services/activityQueue';
import type { AiMonitorService } from './services/aiMonitorService';
import type { BookmarksService } from './services/bookmarksService';
import type { CalendarService } from './services/calendarService';
import type { ClipboardHistoryService } from './services/clipboardHistory';
import type { CompanionService } from './services/companionService';
import type { DevToolsService } from './services/devToolsService';
import type { FileShelfService } from './services/fileShelf';
import type { LanShareService } from './services/lanShareService';
import type { LifeActionsService } from './services/lifeActionsService';
import type { LifeStoreService } from './services/lifeStore';
import type { LyricsService } from './services/lyricsService';
import type { NotebookService } from './services/notebookService';
import type { PdfOfficeService } from './services/pdfOfficeService';
import type { PinWindowManager } from './services/pinWindowManager';
import type { PluginLoaderService } from './services/pluginLoader';
import type { ScreenCaptureService } from './services/screenCaptureService';
import type { SettingsStore } from './services/settingsStore';
import type { SmartDropService } from './services/smartDropService';
import type { VoiceMemoService } from './services/voiceMemoService';
import type { WeatherService } from './services/weatherService';
import { TRAY_ICON_SVG } from './trayManager';
import type { IslandWindowManager } from './windowManager';

export interface MainRuntimeState {
  telemetry: SystemTelemetry;
  volume: VolumeState;
  micMuted: boolean | null;
  brightness: number | null;
  outputs: AudioOutputDevice[];
}

export interface IpcHandlerContext {
  adapter: PlatformAdapter;
  windowManager: IslandWindowManager;
  settingsStore: SettingsStore;
  activityQueue: ActivityQueueService;
  aiMonitor: AiMonitorService;
  fileShelf: FileShelfService;
  clipboardHistory: ClipboardHistoryService;
  companionService: CompanionService;
  bookmarksService: BookmarksService;
  pdfOfficeService: PdfOfficeService;
  pinWindowManager: PinWindowManager;
  screenCaptureService: ScreenCaptureService;
  notebookService: NotebookService;
  voiceMemoService: VoiceMemoService;
  lifeStore: LifeStoreService;
  lifeActions: LifeActionsService;
  weatherService: WeatherService;
  lyricsService: LyricsService;
  calendarService: CalendarService;
  devToolsService: DevToolsService;
  lanShareService: LanShareService;
  smartDropService: SmartDropService;
  pluginLoader: PluginLoaderService;
  runtime: MainRuntimeState;
  getLatestMedia: () => MediaTrackInfo;
  getInitialSnapshot: () => IslandStateSnapshot;
  sendToRenderer: (channel: string, payload: unknown) => void;
  pollMedia: () => Promise<void>;
  refreshTray: () => void;
  applySettingsSideEffects: (settings: IslandSettings) => void;
  setAutoLaunchEnabled: (enabled: boolean) => boolean;
  toggleCaffeine: () => boolean;
  setCaffeine: (enable: boolean) => boolean;
}

export function registerIpcHandlers(ctx: IpcHandlerContext): void {
  const {
    adapter,
    windowManager,
    settingsStore,
    activityQueue,
    aiMonitor,
    fileShelf,
    clipboardHistory,
    companionService,
    bookmarksService,
    pdfOfficeService,
    pinWindowManager,
    screenCaptureService,
    notebookService,
    voiceMemoService,
    lifeStore,
    lifeActions,
    weatherService,
    lyricsService,
    calendarService,
    devToolsService,
    lanShareService,
    smartDropService,
    pluginLoader,
    runtime,
    getLatestMedia,
    sendToRenderer,
  } = ctx;

  const lang = () => resolveLanguage(settingsStore.get().language, app.getLocale());

  const openDialog = (opts: Electron.OpenDialogOptions) => {
    const win = windowManager.browserWindow;
    return win && !win.isDestroyed() ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts);
  };

  const saveDialog = (opts: Electron.SaveDialogOptions) => {
    const win = windowManager.browserWindow;
    return win && !win.isDestroyed() ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts);
  };

  const loadCompressedImageDataUrl = async (
    filePath: string,
    maxWidth: number,
    quality: number,
  ): Promise<string | null> => {
    const ext = path.extname(filePath).toLowerCase();
    // Preserve animated GIFs as-is if small enough
    if (ext === '.gif') {
      return smartDropService.readImageAsDataUrl(filePath);
    }
    try {
      const img = nativeImage.createFromPath(filePath);
      if (!img.isEmpty()) {
        const size = img.getSize();
        const resized =
          size.width > maxWidth ? img.resize({ width: maxWidth, quality: 'good' }) : img;
        const jpegBuf = resized.toJPEG(quality);
        if (jpegBuf.length > 0) {
          return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;
        }
      }
    } catch {
      // Fallback to raw data URL reader below
    }
    return smartDropService.readImageAsDataUrl(filePath);
  };

  const notifyPdfResult = (res: { ok: boolean; message: string }) => {
    const l = lang();
    activityQueue.push({
      id: `pdf-tool-${Date.now()}`,
      title: res.ok ? tr(l, 'Hoàn tất xử lý PDF', 'PDF Tool Complete') : tr(l, 'Xử lý PDF thất bại', 'PDF Tool Failed'),
      subtitle: res.message,
      source: 'PDF',
      severity: res.ok ? 'success' : 'warning',
      priority: 82,
      ttlMs: 5500,
    });
  };

  // --- Initial State & Media / Audio / Power ---
  ipcMain.handle(IPC_CHANNELS.GET_INITIAL_STATE, () => ctx.getInitialSnapshot());

  ipcMain.handle(IPC_CHANNELS.MEDIA_COMMAND, async (_evt, command: MediaControlCommand) => {
    if (command !== 'play-pause' && command !== 'next' && command !== 'previous') return false;
    const ok = await adapter.sendMediaCommand(command);
    setTimeout(() => void ctx.pollMedia(), 220);
    return ok;
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_FOCUS_SOURCE, async () => {
    const media = getLatestMedia();
    if (!adapter.focusMediaSource || (!media.sourceApp && !media.title)) return false;
    return adapter.focusMediaSource(media.sourceApp, media.title);
  });

  ipcMain.handle(IPC_CHANNELS.LYRICS_REFRESH, async () => {
    const media = getLatestMedia();
    return lyricsService.refresh(media);
  });

  ipcMain.handle(IPC_CHANNELS.SET_VOLUME, async (_evt, percent: number) => {
    if (typeof percent !== 'number' || !Number.isFinite(percent)) return runtime.volume;
    runtime.volume = await adapter.setVolume(percent);
    runtime.telemetry = {
      ...runtime.telemetry,
      volumePercent: runtime.volume.percent,
      muted: runtime.volume.muted,
    };
    sendToRenderer(IPC_CHANNELS.TELEMETRY_UPDATE, runtime.telemetry);
    return runtime.volume;
  });

  ipcMain.handle(IPC_CHANNELS.TOGGLE_MUTE, async () => {
    runtime.volume = await adapter.toggleMute();
    runtime.telemetry = {
      ...runtime.telemetry,
      volumePercent: runtime.volume.percent,
      muted: runtime.volume.muted,
    };
    sendToRenderer(IPC_CHANNELS.TELEMETRY_UPDATE, runtime.telemetry);
    return runtime.volume;
  });

  ipcMain.handle(IPC_CHANNELS.TOGGLE_MIC_MUTE, async () => {
    runtime.micMuted = await adapter.toggleMicMute();
    runtime.telemetry = { ...runtime.telemetry, micMuted: runtime.micMuted };
    sendToRenderer(IPC_CHANNELS.TELEMETRY_UPDATE, runtime.telemetry);
    return runtime.micMuted;
  });

  ipcMain.handle(IPC_CHANNELS.LIST_AUDIO_OUTPUTS, async () => {
    runtime.outputs = await adapter.listAudioOutputs();
    sendToRenderer(IPC_CHANNELS.AUDIO_OUTPUTS_UPDATE, runtime.outputs);
    return runtime.outputs;
  });

  ipcMain.handle(IPC_CHANNELS.SET_AUDIO_OUTPUT, async (_evt, deviceId: string) => {
    runtime.outputs = await adapter.setAudioOutput(String(deviceId));
    sendToRenderer(IPC_CHANNELS.AUDIO_OUTPUTS_UPDATE, runtime.outputs);
    return runtime.outputs;
  });

  ipcMain.handle(IPC_CHANNELS.SET_BRIGHTNESS, async (_evt, percent: number) => {
    if (typeof percent !== 'number' || !Number.isFinite(percent)) return runtime.brightness;
    runtime.brightness = await adapter.setBrightness(percent);
    runtime.telemetry = { ...runtime.telemetry, brightnessPercent: runtime.brightness };
    sendToRenderer(IPC_CHANNELS.TELEMETRY_UPDATE, runtime.telemetry);
    return runtime.brightness;
  });

  ipcMain.handle(IPC_CHANNELS.RUN_QUICK_ACTION, async (_evt, action: QuickSystemAction) => {
    if (action !== 'screenshot' && action !== 'lock') return false;
    return adapter.runQuickAction(action);
  });

  ipcMain.handle(IPC_CHANNELS.SET_AUTO_LAUNCH, (_evt, enabled: boolean) => {
    const next = ctx.setAutoLaunchEnabled(Boolean(enabled));
    ctx.refreshTray();
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.TOGGLE_CAFFEINE, () => ctx.toggleCaffeine());
  ipcMain.handle(IPC_CHANNELS.SET_CAFFEINE, (_evt, enable: boolean) =>
    ctx.setCaffeine(Boolean(enable)),
  );
  ipcMain.handle(IPC_CHANNELS.READ_CLIPBOARD_TEXT, () => clipboard.readText() || '');

  // --- OCR & External Links ---
  ipcMain.handle(IPC_CHANNELS.RUN_OCR_CLIPBOARD, async () => {
    const l = lang();
    const img = clipboard.readImage();
    if (img.isEmpty()) {
      activityQueue.push({
        id: 'ocr-empty',
        title: tr(l, 'Chưa có ảnh trong bộ nhớ tạm', 'No image in clipboard'),
        subtitle: tr(
          l,
          'Hãy chụp màn hình trước, sau đó bấm Quét chữ OCR',
          'Take a screenshot first, then click OCR',
        ),
        source: 'OCR',
        severity: 'warning',
        priority: 75,
        ttlMs: 4500,
      });
      return '';
    }
    const tmpFile = path.join(os.tmpdir(), `axiom-ocr-${Date.now()}.png`);
    try {
      await fs.writeFile(tmpFile, img.toPNG());
      const text = await adapter.runOcrOnImageFile(tmpFile);
      if (text) {
        clipboard.writeText(text);
        activityQueue.push({
          id: 'ocr-ok',
          title: tr(l, 'Đã chép chữ OCR vào bộ nhớ tạm', 'OCR text copied to clipboard'),
          subtitle: text.replace(/\s+/g, ' ').slice(0, 90),
          source: 'OCR',
          severity: 'success',
          priority: 85,
          ttlMs: 5500,
        });
      } else {
        activityQueue.push({
          id: 'ocr-none',
          title: tr(l, 'Không nhận diện được chữ trong ảnh', 'No text recognized in image'),
          subtitle: tr(
            l,
            'Thử chụp vùng chữ rõ nét hơn rồi bấm OCR lại',
            'Capture a clearer text region and retry OCR',
          ),
          source: 'OCR',
          severity: 'warning',
          priority: 75,
          ttlMs: 4500,
        });
      }
      return text;
    } finally {
      await fs.unlink(tmpFile).catch(() => undefined);
    }
  });

  ipcMain.handle(IPC_CHANNELS.RUN_OCR_FILE, async (_evt, filePath: string) => {
    const l = lang();
    const text = await adapter.runOcrOnImageFile(String(filePath));
    if (text) {
      clipboard.writeText(text);
      activityQueue.push({
        id: 'ocr-file-ok',
        title: tr(l, 'Đã chép chữ OCR từ ảnh', 'OCR text copied from image'),
        subtitle: text.replace(/\s+/g, ' ').slice(0, 90),
        source: 'OCR',
        severity: 'success',
        priority: 85,
        ttlMs: 5500,
      });
    } else {
      activityQueue.push({
        id: 'ocr-file-none',
        title: tr(l, 'Không đọc được chữ từ tệp ảnh này', 'Could not read text from this image'),
        subtitle: path.basename(String(filePath)),
        source: 'OCR',
        severity: 'warning',
        priority: 75,
        ttlMs: 4500,
      });
    }
    return text;
  });

  ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL_URL, async (_evt, rawUrl: string) => {
    if (typeof rawUrl !== 'string' || !/^https?:\/\//i.test(rawUrl)) return false;
    await shell.openExternal(rawUrl);
    return true;
  });

  // --- Shelf, Smart Drop & LAN Share ---
  ipcMain.handle(IPC_CHANNELS.SHELF_ADD_PATHS, async (_evt, rawPaths: string[]) => {
    if (!Array.isArray(rawPaths)) return fileShelf.list();
    return fileShelf.addPaths(
      rawPaths.filter((p): p is string => typeof p === 'string' && p.length > 0),
    );
  });

  ipcMain.handle(IPC_CHANNELS.SHELF_PICK_FILES, async () => {
    return windowManager.withBlurSuppressed(async () => {
      const win = windowManager.browserWindow;
      const result = win
        ? await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] })
        : await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
      if (result.canceled || result.filePaths.length === 0) return fileShelf.list();
      return fileShelf.addPaths(result.filePaths);
    });
  });

  ipcMain.handle(IPC_CHANNELS.SHELF_OPEN_FILE, async (_evt, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath) return false;
    return (await shell.openPath(targetPath)) === '';
  });

  ipcMain.handle(IPC_CHANNELS.SHELF_REVEAL_FILE, (_evt, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath) return false;
    shell.showItemInFolder(targetPath);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SHELF_REMOVE_FILE, (_evt, id: string) =>
    fileShelf.remove(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.SHELF_CLEAR, () => fileShelf.clear());

  ipcMain.handle(IPC_CHANNELS.SHELF_ZIP_FILES, async (_evt, paths: string[]) => {
    const l = lang();
    const outZip = await smartDropService.zipFilesToDesktop(Array.isArray(paths) ? paths : []);
    if (outZip) {
      shell.showItemInFolder(outZip);
      activityQueue.push({
        id: 'smart-zip',
        title: tr(l, 'Đã nén tệp ZIP ra Desktop', 'ZIP archive saved to Desktop'),
        subtitle: path.basename(outZip),
        source: tr(l, 'Kệ tệp', 'Shelf'),
        severity: 'success',
        priority: 80,
        ttlMs: 5000,
      });
    }
    return outZip;
  });

  ipcMain.handle(IPC_CHANNELS.SHELF_READ_IMAGE_DATA_URL, (_evt, filePath: string) =>
    smartDropService.readImageAsDataUrl(String(filePath)),
  );

  ipcMain.handle(
    IPC_CHANNELS.SHELF_SAVE_PROCESSED_IMAGE,
    async (
      _evt,
      payload: { originalPath: string; dataUrl: string; suffix: string; ext: 'webp' | 'jpg' },
    ) => {
      const l = lang();
      const saved = await smartDropService.saveProcessedImage(
        payload.originalPath,
        payload.dataUrl,
        payload.suffix,
        payload.ext,
      );
      if (saved) {
        await fileShelf.addPaths([saved]);
        activityQueue.push({
          id: 'smart-img',
          title: tr(
            l,
            `Đã lưu ${payload.ext.toUpperCase()} (xóa EXIF)`,
            `Saved ${payload.ext.toUpperCase()} (EXIF stripped)`,
          ),
          subtitle: path.basename(saved),
          source: tr(l, 'Kệ tệp', 'Shelf'),
          severity: 'success',
          priority: 80,
          ttlMs: 5000,
        });
      }
      return saved;
    },
  );

  ipcMain.handle(IPC_CHANNELS.LAN_SHARE_START, (_evt, filePath: string) =>
    lanShareService.startShare(String(filePath), lang()),
  );
  ipcMain.handle(IPC_CHANNELS.LAN_SHARE_STOP, async () => {
    await lanShareService.stop();
    return true;
  });

  // --- Notebook & Voice Memos ---
  ipcMain.handle(
    IPC_CHANNELS.NOTES_CREATE,
    (_evt, payload?: { title?: string; content?: string }) =>
      notebookService.create(payload?.title, payload?.content),
  );
  ipcMain.handle(
    IPC_CHANNELS.NOTES_UPDATE,
    (
      _evt,
      payload: {
        id: string;
        title?: string;
        content?: string;
        images?: string[];
        reminderAt?: number | null;
        dailyReminderTime?: string | null;
        lastReminderFiredDate?: string;
      },
    ) => notebookService.update(payload.id, payload),
  );
  ipcMain.handle(IPC_CHANNELS.NOTES_TOGGLE_PIN, (_evt, id: string) =>
    notebookService.togglePin(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.NOTES_DELETE, (_evt, id: string) =>
    notebookService.remove(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.NOTES_EXPORT_MD, async (_evt, note: NotebookEntry) => {
    return windowManager.withBlurSuppressed(async () => {
      const safeName = (note.title || 'axiom-note').replace(/[<>:"/\\|?*]/g, '_');
      const res = await saveDialog({
        defaultPath: path.join(app.getPath('desktop'), `${safeName}.md`),
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (res.canceled || !res.filePath) return false;
      await fs.writeFile(res.filePath, `# ${note.title}\n\n${note.content}\n`, 'utf8');
      return true;
    });
  });

  ipcMain.handle(
    IPC_CHANNELS.VOICE_MEMO_SAVE,
    (_evt, payload: { title: string; base64Audio: string; durationSec: number }) =>
      voiceMemoService.saveMemo(payload),
  );
  ipcMain.handle(IPC_CHANNELS.VOICE_MEMO_READ, (_evt, id: string) =>
    voiceMemoService.readAudioDataUrl(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.VOICE_MEMO_DELETE, (_evt, id: string) =>
    voiceMemoService.remove(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.VOICE_MEMO_REVEAL, (_evt, filePath: string) => {
    if (typeof filePath === 'string' && filePath) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  // --- Life Hub ---
  ipcMain.handle(IPC_CHANNELS.LIFE_UPDATE, (_evt, patch: Partial<LifeDataState>) =>
    lifeStore.update(patch),
  );
  ipcMain.handle(IPC_CHANNELS.LIFE_GENERATE_QR, (_evt, text: string) =>
    lifeActions.generateQrDataUrl(String(text ?? '')),
  );
  ipcMain.handle(
    IPC_CHANNELS.LIFE_TRANSLATE,
    (_evt, payload: { text: string; from: string; to: string }) =>
      lifeActions.translateText(payload.text, payload.from, payload.to),
  );
  ipcMain.handle(IPC_CHANNELS.LIFE_TRIGGER_SMART_HOME, async (_evt, tile: SmartHomeTile) => {
    const l = lang();
    const res = await lifeActions.triggerSmartHome(tile);
    activityQueue.push({
      id: `smarthome-${tile.id}`,
      title: res.ok
        ? tr(l, `${tile.name}: Thành công`, `${tile.name}: Triggered`)
        : tr(l, `${tile.name}: Thất bại`, `${tile.name}: Failed`),
      subtitle: res.ok
        ? `HTTP ${res.status}`
        : tr(l, 'Kiểm tra lại địa chỉ Webhook / mạng nội bộ', 'Check Webhook URL / local network'),
      source: tr(l, 'Nhà thông minh', 'Smart Home'),
      severity: res.ok ? 'success' : 'warning',
      priority: 75,
      ttlMs: 4000,
    });
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.LIFE_PICK_PHOTO, async () => {
    const l = lang();
    return windowManager.withBlurSuppressed(async () => {
      const res = await openDialog({
        properties: ['openFile'],
        filters: [{ name: tr(l, 'Hình ảnh', 'Images'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      const chosen = res.filePaths[0];
      const dataUrl = await loadCompressedImageDataUrl(chosen, 1200, 85);
      if (!dataUrl) return null;
      return { label: path.basename(chosen), dataUrl };
    });
  });

  // --- Clipboard, Bookmarks, PDF/Office, Screen Studio, Calendar & Weather ---
  ipcMain.handle(IPC_CHANNELS.CLIP_COPY_ITEM, (_evt, id: string) =>
    clipboardHistory.copyItem(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.CLIP_TOGGLE_PIN, (_evt, id: string) =>
    clipboardHistory.togglePin(String(id)),
  );
  ipcMain.handle(
    IPC_CHANNELS.CLIP_SET_CATEGORY,
    (_evt, payload: { id: string; category: Exclude<ClipboardCategory, 'all'> }) =>
      clipboardHistory.setCategory(String(payload.id), payload.category),
  );
  ipcMain.handle(IPC_CHANNELS.CLIP_REMOVE_ITEM, (_evt, id: string) =>
    clipboardHistory.remove(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.CLIP_CLEAR, () => clipboardHistory.clearUnpinned());

  ipcMain.handle(
    IPC_CHANNELS.BOOKMARKS_PICK_ADD,
    async (_evt, payload: { type: 'file' | 'folder'; folder: BookmarkFolder }) => {
      return windowManager.withBlurSuppressed(async () => {
        const res = await openDialog({
          properties:
            payload?.type === 'folder'
              ? ['openDirectory', 'multiSelections']
              : ['openFile', 'multiSelections'],
        });
        if (res.canceled || res.filePaths.length === 0) return bookmarksService.list();
        return bookmarksService.addPaths(res.filePaths, payload?.folder ?? 'general');
      });
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.BOOKMARKS_ADD_PATHS,
    (_evt, payload: { paths: string[]; folder?: BookmarkFolder }) =>
      bookmarksService.addPaths(Array.isArray(payload?.paths) ? payload.paths : [], payload?.folder ?? 'general'),
  );
  ipcMain.handle(
    IPC_CHANNELS.BOOKMARKS_SET_FOLDER,
    (_evt, payload: { id: string; folder: BookmarkFolder }) =>
      bookmarksService.setFolder(String(payload.id), payload.folder),
  );
  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_REMOVE, (_evt, id: string) =>
    bookmarksService.remove(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_OPEN, (_evt, targetPath: string) =>
    bookmarksService.open(String(targetPath)),
  );
  ipcMain.handle(IPC_CHANNELS.BOOKMARKS_REVEAL, (_evt, targetPath: string) =>
    bookmarksService.reveal(String(targetPath)),
  );

  // Offline PDF & Office Tools
  ipcMain.handle(
    IPC_CHANNELS.PDF_PICK_FILES,
    async (_evt, kind: 'images' | 'pdf' | 'pdfs' | 'office') => {
      const l = lang();
      return windowManager.withBlurSuppressed(async () => {
        const filters =
          kind === 'images'
            ? [{ name: tr(l, 'Hình ảnh', 'Images'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }]
            : kind === 'office'
              ? [{ name: 'Office', extensions: ['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'rtf'] }]
              : [{ name: 'PDF', extensions: ['pdf'] }];
        const multi = kind === 'images' || kind === 'pdfs';
        const res = await openDialog({
          properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
          filters,
        });
        return res.canceled ? [] : res.filePaths;
      });
    },
  );
  ipcMain.handle(IPC_CHANNELS.PDF_IMAGES_TO_PDF, async (_evt, paths: string[]) => {
    const res = await pdfOfficeService.imagesToPdf(paths, lang());
    if (res.ok && res.outputPaths?.length) {
      await fileShelf.addPaths(res.outputPaths);
      shell.showItemInFolder(res.outputPaths[0]);
    }
    notifyPdfResult(res);
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PDF_MERGE, async (_evt, paths: string[]) => {
    const res = await pdfOfficeService.mergePdfs(paths, lang());
    if (res.ok && res.outputPaths?.length) {
      await fileShelf.addPaths(res.outputPaths);
      shell.showItemInFolder(res.outputPaths[0]);
    }
    notifyPdfResult(res);
    return res;
  });
  ipcMain.handle(
    IPC_CHANNELS.PDF_SPLIT,
    async (_evt, payload: { pdfPath: string; rangeExpr: string }) => {
      const res = await pdfOfficeService.splitPdf(payload.pdfPath, payload.rangeExpr ?? '', lang());
      if (res.ok && res.outputPaths?.length) {
        await fileShelf.addPaths(res.outputPaths.slice(0, 6));
        shell.showItemInFolder(res.outputPaths[0]);
      }
      notifyPdfResult(res);
      return res;
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.PDF_REORDER_ROTATE,
    async (_evt, payload: { pdfPath: string; pageOrderExpr: string; rotateDeg: number }) => {
      const res = await pdfOfficeService.reorderRotatePdf(
        payload.pdfPath,
        payload.pageOrderExpr ?? 'all',
        Number(payload.rotateDeg) || 0,
        lang(),
      );
      if (res.ok && res.outputPaths?.length) {
        await fileShelf.addPaths(res.outputPaths);
        shell.showItemInFolder(res.outputPaths[0]);
      }
      notifyPdfResult(res);
      return res;
    },
  );
  ipcMain.handle(IPC_CHANNELS.PDF_OPTIMIZE, async (_evt, pdfPath: string) => {
    const res = await pdfOfficeService.optimizePdf(String(pdfPath), lang());
    if (res.ok && res.outputPaths?.length) {
      await fileShelf.addPaths(res.outputPaths);
      shell.showItemInFolder(res.outputPaths[0]);
    }
    notifyPdfResult(res);
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PDF_OFFICE_TO_PDF, async (_evt, officePath: string) => {
    const res = await pdfOfficeService.officeToPdf(String(officePath), lang());
    if (res.ok && res.outputPaths?.length) {
      await fileShelf.addPaths(res.outputPaths);
      shell.showItemInFolder(res.outputPaths[0]);
    }
    notifyPdfResult(res);
    return res;
  });

  // Screen Capture, Annotate, Floating Pin & Recording
  ipcMain.handle(IPC_CHANNELS.SCREEN_CAPTURE_DESKTOP, async () => {
    return windowManager.withBlurSuppressed(async () => {
      const win = windowManager.browserWindow;
      const wasVisible = Boolean(win && !win.isDestroyed() && win.isVisible());
      if (wasVisible && win) {
        win.hide();
        await new Promise((r) => setTimeout(r, 150));
      }
      try {
        return await screenCaptureService.capturePrimaryDesktop();
      } finally {
        if (wasVisible && win && !win.isDestroyed()) {
          win.show();
          win.focus();
        }
      }
    });
  });
  ipcMain.handle(IPC_CHANNELS.SCREEN_LIST_SOURCES, () =>
    screenCaptureService.listScreenSources(),
  );
  ipcMain.handle(
    IPC_CHANNELS.SCREEN_PREPARE_RECORDING,
    (_evt, payload: { sourceId: string; withSystemAudio: boolean }) =>
      screenCaptureService.prepareRecordingSource(
        String(payload?.sourceId ?? ''),
        Boolean(payload?.withSystemAudio),
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.SCREEN_SAVE_ANNOTATED,
    async (_evt, payload: { dataUrl: string; copyToClipboard?: boolean; saveToDesktop?: boolean }) => {
      const res = await screenCaptureService.saveAnnotatedImage(payload.dataUrl, payload);
      if (res.savedPath) {
        await fileShelf.addPaths([res.savedPath]);
        shell.showItemInFolder(res.savedPath);
      }
      return res;
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.SCREEN_PIN_IMAGE,
    (_evt, payload: { dataUrl: string; title?: string }) =>
      pinWindowManager.pinImage(
        payload.dataUrl,
        payload.title || 'Axiom Pin',
        settingsStore.get().hideFromCapture,
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.SCREEN_SAVE_RECORDING,
    async (_evt, payload: { base64Video: string; ext?: 'mp4' | 'webm' }) => {
      const saved = await screenCaptureService.saveRecording(payload.base64Video, payload.ext);
      if (saved) {
        await fileShelf.addPaths([saved]);
        shell.showItemInFolder(saved);
      }
      return saved;
    },
  );
  ipcMain.handle(IPC_CHANNELS.SKIN_PICK_CUSTOM_IMAGE, async () => {
    const l = lang();
    return windowManager.withBlurSuppressed(async () => {
      const res = await openDialog({
        properties: ['openFile'],
        filters: [{ name: tr(l, 'Ảnh nền đảo', 'Island Skin Image'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      const dataUrl = await loadCompressedImageDataUrl(res.filePaths[0], 960, 82);
      if (!dataUrl) return null;
      await settingsStore.update({ islandSkin: 'custom', customSkinDataUrl: dataUrl });
      return dataUrl;
    });
  });

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_ADD_MEETING,
    (_evt, payload: { title: string; minutesFromNow: number; joinUrl?: string }) =>
      calendarService.addLocalMeeting(payload),
  );
  ipcMain.handle(IPC_CHANNELS.CALENDAR_REMOVE_MEETING, (_evt, id: string) =>
    calendarService.removeMeeting(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.CALENDAR_REFRESH, () =>
    calendarService.syncIcs(settingsStore.get().calendarIcsUrl),
  );
  ipcMain.handle(IPC_CHANNELS.WEATHER_REFRESH, () =>
    weatherService.refresh(settingsStore.get().weatherCity, lang()),
  );

  // --- Dev Tools & Plugins ---
  ipcMain.handle(IPC_CHANNELS.DEV_LIST_PORTS, () => devToolsService.listListeningPorts());
  ipcMain.handle(IPC_CHANNELS.DEV_KILL_PID, (_evt, pid: number) =>
    devToolsService.killPid(Number(pid)),
  );
  ipcMain.handle(IPC_CHANNELS.DEV_LIST_DOCKER, () => devToolsService.listDockerContainers());
  ipcMain.handle(
    IPC_CHANNELS.DEV_DOCKER_ACTION,
    (_evt, payload: { id: string; action: 'start' | 'stop' | 'restart' }) =>
      devToolsService.dockerAction(payload.id, payload.action),
  );

  ipcMain.handle(IPC_CHANNELS.PLUGINS_RELOAD, () => pluginLoader.reload());
  ipcMain.handle(IPC_CHANNELS.PLUGINS_OPEN_FOLDER, () => {
    void shell.openPath(pluginLoader.pluginsDir);
    return true;
  });
  ipcMain.handle(IPC_CHANNELS.PLUGINS_RUN, async (_evt, pluginId: string) => {
    const found = pluginLoader.list().find((p) => p.id === pluginId);
    if (!found) return false;
    if (found.actionType === 'url' && /^https?:\/\//i.test(found.target)) {
      await shell.openExternal(found.target);
      return true;
    }
    if (found.actionType === 'activity') {
      activityQueue.push({
        title: found.name,
        subtitle: found.target,
        source: tr(lang(), 'Tiện ích', 'Plugin'),
        severity: 'success',
        priority: 80,
        ttlMs: 6000,
      });
      return true;
    }
    if (found.actionType === 'command') {
      exec(found.target, { windowsHide: true }, () => undefined);
      return true;
    }
    return false;
  });

  // --- Settings & Backup ---
  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_evt, patch: Partial<IslandSettings>) => {
    const prev = settingsStore.get();
    const next = await settingsStore.update(patch);
    ctx.applySettingsSideEffects(next);
    if (next.weatherCity !== prev.weatherCity || next.language !== prev.language) {
      void weatherService.refresh(
        next.weatherCity,
        resolveLanguage(next.language, app.getLocale()),
      );
    }
    if (next.calendarIcsUrl !== prev.calendarIcsUrl) {
      void calendarService.syncIcs(next.calendarIcsUrl);
    }
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_EXPORT_JSON, async () => {
    return windowManager.withBlurSuppressed(async () => {
      const res = await saveDialog({
        defaultPath: path.join(app.getPath('desktop'), 'axiom-island-backup.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (res.canceled || !res.filePath) return false;
      const bundle = {
        version: app.getVersion(),
        exportedAt: new Date().toISOString(),
        settings: settingsStore.get(),
        notes: notebookService.list(),
        life: lifeStore.get(),
      };
      await fs.writeFile(res.filePath, JSON.stringify(bundle, null, 2), 'utf8');
      return true;
    });
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_IMPORT_JSON, async () => {
    return windowManager.withBlurSuppressed(async () => {
      const res = await openDialog({
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (res.canceled || res.filePaths.length === 0) return false;
      try {
        const raw = await fs.readFile(res.filePaths[0], 'utf8');
        const parsed = JSON.parse(raw) as {
          settings?: Partial<IslandSettings>;
          notes?: NotebookEntry[];
          life?: Partial<LifeDataState>;
        };
        if (parsed.settings) {
          const updated = await settingsStore.replaceAll(parsed.settings);
          ctx.applySettingsSideEffects(updated);
          void weatherService.refresh(
            updated.weatherCity,
            resolveLanguage(updated.language, app.getLocale()),
          );
          void calendarService.syncIcs(updated.calendarIcsUrl);
        }
        if (Array.isArray(parsed.notes)) {
          await notebookService.replaceAll(parsed.notes);
        }
        if (parsed.life) {
          await lifeStore.update(parsed.life);
        }
        return true;
      } catch {
        return false;
      }
    });
  });

  // --- AI Monitor & Alert Bell ---
  ipcMain.handle(IPC_CHANNELS.AI_REFRESH, () => aiMonitor.scanNow());
  ipcMain.handle(IPC_CHANNELS.AI_TEST_REQUEST, () => aiMonitor.triggerTestRequest());
  ipcMain.handle(
    IPC_CHANNELS.AI_RESPOND_ALERT,
    async (
      _evt,
      payload: { alertId: string; decision: 'approved' | 'denied' | 'replied'; replyText?: string },
    ) => {
      const cleanText = payload.replyText?.trim();
      if (cleanText) {
        clipboard.writeText(cleanText);
      }
      const res = aiMonitor.respondToAlert(
        String(payload.alertId),
        payload.decision,
        payload.replyText,
      );
      let finalDelivery: 'webhook' | 'web-ai' | 'clipboard-focused' | 'clipboard' = res.delivery;
      if (res.delivery === 'clipboard' && res.targetAlert) {
        const targetApp = res.targetAlert.appTarget || res.targetAlert.agentName;
        const focused = adapter.focusMediaSource
          ? await adapter.focusMediaSource(targetApp, res.targetAlert.agentName, res.targetAlert.pid)
          : false;
        if (focused) {
          finalDelivery = 'clipboard-focused';
        }
      }
      return { snapshot: res.snapshot, delivery: finalDelivery };
    },
  );
  ipcMain.handle(IPC_CHANNELS.AI_DISMISS_ALERT, (_evt, id: string) =>
    aiMonitor.dismissAlert(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.AI_DISMISS_ACTIVE_ALERT, () => aiMonitor.dismissActiveAlert());
  ipcMain.handle(IPC_CHANNELS.AI_NEXT_ALERT, () => aiMonitor.advanceActiveAlert());
  ipcMain.handle(
    IPC_CHANNELS.AI_FOCUS_AGENT,
    async (_evt, payload: { appTarget?: string; tabUrl?: string; pid?: number }) => {
      const target = String(payload?.appTarget || '').trim();
      const pid = typeof payload?.pid === 'number' && payload.pid > 0 ? payload.pid : undefined;
      if ((target || pid) && adapter.focusMediaSource) {
        const focused = await adapter.focusMediaSource(target, target, pid);
        if (focused) return true;
      }
      if (payload?.tabUrl && /^https?:\/\//i.test(payload.tabUrl)) {
        await shell.openExternal(payload.tabUrl);
        return true;
      }
      return false;
    },
  );
  ipcMain.handle(IPC_CHANNELS.AI_CLEAR_ALERTS, () => aiMonitor.clearAlerts());
  ipcMain.handle(IPC_CHANNELS.AI_MARK_ALL_READ, () => aiMonitor.markAllRead());
  ipcMain.handle(IPC_CHANNELS.AI_REMOVE_AGENT, (_evt, id: string) =>
    aiMonitor.removeWebhookAgent(String(id)),
  );

  // --- Companion Extension, OS Helpers & CLI Hooks ---
  ipcMain.handle(IPC_CHANNELS.COMPANION_GET_STATUS, () => companionService.getStatus());
  ipcMain.handle(IPC_CHANNELS.COMPANION_OPEN_EXTENSION, () =>
    companionService.extractAndOpenExtensionFolder(),
  );
  ipcMain.handle(IPC_CHANNELS.COMPANION_INSTALL_OS_TOOLS, () =>
    companionService.installRecommendedOsTools(),
  );
  ipcMain.handle(IPC_CHANNELS.COMPANION_OPEN_AUDIO_SETTINGS, () =>
    companionService.openAudioCaptureSettings(),
  );
  ipcMain.handle(IPC_CHANNELS.COMPANION_INSTALL_AI_HOOKS, () =>
    companionService.installAiCliHooks(),
  );

  // --- Activities, Displays & Window Shape / Pointer ---
  ipcMain.handle(IPC_CHANNELS.ACTIVITY_PUSH, (_evt, input: ActivityPayloadInput) =>
    activityQueue.push(input),
  );
  ipcMain.handle(IPC_CHANNELS.ACTIVITY_DISMISS, (_evt, id: string) =>
    activityQueue.dismiss(String(id)),
  );
  ipcMain.handle(IPC_CHANNELS.SELECT_DISPLAY, (_evt, displayId: number) => {
    const displays = windowManager.selectDisplay(Number(displayId));
    ctx.refreshTray();
    return displays;
  });

  ipcMain.on(IPC_CHANNELS.SET_POINTER_PASSTHROUGH, (_evt, passthrough: boolean) => {
    windowManager.setPointerPassthrough(Boolean(passthrough));
  });

  ipcMain.on(
    IPC_CHANNELS.SET_EXPANDED_STATE,
    (_evt, payload: { expanded: boolean; pinned: boolean }) => {
      windowManager.setExpandedState(Boolean(payload?.expanded), Boolean(payload?.pinned));
    },
  );

  ipcMain.on(IPC_CHANNELS.SET_SUPPRESS_BLUR, (_evt, suppressed: boolean) => {
    windowManager.setBlurSuppressed(Boolean(suppressed));
  });

  ipcMain.on(IPC_CHANNELS.REPORT_ISLAND_BOUNDS, (_evt, rect: IslandRect) => {
    windowManager.setIslandBounds(rect);
  });

  ipcMain.handle(IPC_CHANNELS.COPY_TO_CLIPBOARD, (_evt, text: string) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });

  ipcMain.on(IPC_CHANNELS.START_NATIVE_DRAG, (evt, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath) return;
    const dragIcon = nativeImage.createFromDataURL(
      `data:image/svg+xml;base64,${Buffer.from(TRAY_ICON_SVG).toString('base64')}`,
    );
    evt.sender.startDrag({
      file: filePath,
      icon: dragIcon.resize({ width: 28, height: 28 }),
    });
  });
}
