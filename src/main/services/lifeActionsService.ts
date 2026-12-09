import QRCode from 'qrcode';
import type { SmartHomeTile } from '../../shared/types';

export class LifeActionsService {
  public async generateQrDataUrl(text: string): Promise<string> {
    const trimmed = text.trim();
    if (!trimmed) return '';
    return QRCode.toDataURL(trimmed, {
      margin: 1,
      width: 196,
      color: { dark: '#f8fafc', light: '#090b10' },
    });
  }

  public async translateText(
    text: string,
    from: string,
    to: string,
  ): Promise<{ translated: string; detectedSource: string }> {
    const trimmed = text.trim();
    if (!trimmed) return { translated: '', detectedSource: from };

    const queryGoogle = async (sl: string, tl: string) => {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const data = (await res.json()) as [Array<[string, string]>, unknown, string];
      const translated = (data[0] ?? []).map((seg) => seg[0] ?? '').join('');
      const detectedSource = typeof data[2] === 'string' ? data[2] : sl;
      return translated ? { translated, detectedSource } : null;
    };

    // Fast public keyless Google Translate endpoint with auto-flip & MyMemory fallback
    try {
      const first = await queryGoogle(from, to);
      if (first) {
        // If auto-detect identifies the same language as target (e.g. Vietnamese -> vi), auto-flip to English
        if (from === 'auto' && first.detectedSource.toLowerCase() === to.toLowerCase()) {
          const flippedTarget = to.toLowerCase() === 'vi' ? 'en' : 'vi';
          const second = await queryGoogle(first.detectedSource, flippedTarget);
          if (second) return second;
        }
        return first;
      }
    } catch {
      // Fall through to MyMemory
    }

    try {
      const pair = `${from === 'auto' ? 'en' : from}|${to}`;
      const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${encodeURIComponent(pair)}`;
      const res = await fetch(mmUrl, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = (await res.json()) as { responseData?: { translatedText?: string } };
        const translated = data.responseData?.translatedText ?? '';
        if (translated) return { translated, detectedSource: from };
      }
    } catch {
      // Offline
    }

    return { translated: 'Không thể dịch lúc này (kiểm tra kết nối mạng)', detectedSource: from };
  }

  public async triggerSmartHome(tile: SmartHomeTile): Promise<{ ok: boolean; status: number }> {
    if (!/^https?:\/\//i.test(tile.url)) {
      return { ok: false, status: 0 };
    }
    try {
      const headers: Record<string, string> = {};
      if (tile.method === 'POST' && tile.body) {
        headers['Content-Type'] = 'application/json';
      }
      if (tile.authHeader?.trim()) {
        headers.Authorization = tile.authHeader.trim();
      }
      const res = await fetch(tile.url, {
        method: tile.method,
        headers,
        body: tile.method === 'POST' && tile.body ? tile.body : undefined,
        signal: AbortSignal.timeout(4500),
      });
      return { ok: res.ok, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  }
}
