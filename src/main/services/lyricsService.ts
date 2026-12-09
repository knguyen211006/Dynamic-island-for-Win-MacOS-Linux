import type { LyricLine, LyricsPayload, MediaTrackInfo } from '../../shared/types';

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(regex);
    if (!match) continue;
    const min = Number.parseInt(match[1], 10);
    const sec = Number.parseInt(match[2], 10);
    const msStr = (match[3] ?? '0').padEnd(3, '0').slice(0, 3);
    const timeSec = min * 60 + sec + Number.parseInt(msStr, 10) / 1000;
    const text = match[4].trim();
    if (text) {
      lines.push({ timeSec, text });
    }
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

const GENERIC_ARTIST_NAMES = /^(youtube|youtube music|chrome|google chrome|edge|microsoft edge|firefox|brave|opera|vlc|unknown|)$/i;

export function extractTrackSearchQuery(
  rawTitle: string,
  rawArtist: string,
): { trackName: string; artistName: string } {
  let cleanTitle = rawTitle
    .replace(/\s*\((?:Official|Lyric|Audio|Video|HD|4K|MV|Live|Remix|Visualizer|Full).*?\)/gi, '')
    .replace(/\s*\[.*?\]/g, '')
    .replace(/\s*\|\s*.*$/, '')
    .trim();
  let cleanArtist = rawArtist.replace(/\s*-\s*Topic$/i, '').trim();

  if (GENERIC_ARTIST_NAMES.test(cleanArtist) && /\s+[-–—]\s+/.test(cleanTitle)) {
    const [left, ...rest] = cleanTitle.split(/\s+[-–—]\s+/);
    const right = rest.join(' - ').trim();
    if (left.trim() && right) {
      cleanArtist = left.trim();
      cleanTitle = right;
    }
  }

  return { trackName: cleanTitle, artistName: GENERIC_ARTIST_NAMES.test(cleanArtist) ? '' : cleanArtist };
}

export class LyricsService {
  private current: LyricsPayload | null = null;
  private lastTrackKey = '';
  private readonly cache = new Map<string, LyricsPayload | null>();
  private readonly listeners = new Set<(payload: LyricsPayload | null) => void>();

  public subscribe(listener: (payload: LyricsPayload | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(): LyricsPayload | null {
    return this.current;
  }

  public async syncForTrack(media: MediaTrackInfo): Promise<LyricsPayload | null> {
    if (!media.title || media.state === 'unavailable') {
      if (this.current !== null) {
        this.current = null;
        this.lastTrackKey = '';
        this.emit();
      }
      return null;
    }

    const { trackName: cleanTitle, artistName: cleanArtist } = extractTrackSearchQuery(
      media.title,
      media.artist,
    );
    const key = `${cleanTitle.toLowerCase()}|${cleanArtist.toLowerCase()}`;

    if (key === this.lastTrackKey) {
      return this.current;
    }
    this.lastTrackKey = key;

    if (this.cache.has(key)) {
      this.current = this.cache.get(key) ?? null;
      this.emit();
      return this.current;
    }

    try {
      const fetchItems = async (params: URLSearchParams) => {
        const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
          headers: { 'User-Agent': 'AxiomIsland/4.1' },
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return [] as Array<{ syncedLyrics?: string; plainLyrics?: string }>;
        return (await res.json()) as Array<{ syncedLyrics?: string; plainLyrics?: string }>;
      };

      const q = new URLSearchParams({ track_name: cleanTitle });
      if (cleanArtist) q.set('artist_name', cleanArtist);
      let items = await fetchItems(q);

      if (items.length === 0) {
        const fallbackQuery = new URLSearchParams({
          q: cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle,
        });
        items = await fetchItems(fallbackQuery);
      }

      const best = items.find((item) => item.syncedLyrics) ?? items.find((item) => item.plainLyrics);
      if (!best) {
        this.cache.set(key, null);
        this.current = null;
        this.emit();
        return null;
      }

      let payload: LyricsPayload;
      if (best.syncedLyrics) {
        payload = {
          trackKey: key,
          synced: true,
          lines: parseLrc(best.syncedLyrics),
          fetchedAt: Date.now(),
        };
      } else {
        const plainLines = (best.plainLyrics ?? '')
          .split(/\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text, idx) => ({ timeSec: idx * 3.8, text }));
        payload = {
          trackKey: key,
          synced: false,
          lines: plainLines,
          fetchedAt: Date.now(),
        };
      }

      this.cache.set(key, payload.lines.length > 0 ? payload : null);
      this.current = payload.lines.length > 0 ? payload : null;
      this.emit();
      return this.current;
    } catch {
      this.current = null;
      this.emit();
      return null;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.current);
    }
  }
}
