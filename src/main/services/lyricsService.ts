import type { LyricLine, LyricsPayload, MediaTrackInfo } from '../../shared/types';

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const lineRegex = /((?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\])+)\s*(.*)/;
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(lineRegex);
    if (!match) continue;
    const text = match[2].trim();
    if (!text) continue;
    tagRegex.lastIndex = 0;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRegex.exec(match[1])) !== null) {
      const min = Number.parseInt(tagMatch[1], 10);
      const sec = Number.parseInt(tagMatch[2], 10);
      const msStr = (tagMatch[3] ?? '0').padEnd(3, '0').slice(0, 3);
      const timeSec = min * 60 + sec + Number.parseInt(msStr, 10) / 1000;
      lines.push({ timeSec, text });
    }
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

const GENERIC_ARTIST_NAMES =
  /^(youtube|youtube music|chrome|google chrome|edge|microsoft edge|firefox|brave|opera|vlc|coccoc|unknown|)$/i;

const CHANNEL_SUFFIX_RE =
  /\s*(?:[-–—]\s*topic|official(?:\s+(?:channel|music|audio|video))?|vevo|music\s+channel|channel|entertainment|records)\s*$/gi;

function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

export function extractTrackSearchQuery(
  rawTitle: string,
  rawArtist: string,
): { trackName: string; artistName: string } {
  const artistLookedLikeChannel = CHANNEL_SUFFIX_RE.test(rawArtist);
  CHANNEL_SUFFIX_RE.lastIndex = 0;

  let cleanTitle = rawTitle
    .replace(/\s*\([^)]*(?:official|lyric|audio|video|hd|4k|m\/v|mv|live|remix|visualizer|full|prod\.?|feat\.?|ft\.?|ost|teaser|ver\.?|version)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*【[^】]*】/g, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+#\S+/g, '')
    .replace(/\s+(?:ft\.?|feat\.?|featuring)\s+[^-–—|]+$/gi, '')
    .trim();

  let cleanArtist = rawArtist
    .replace(CHANNEL_SUFFIX_RE, '')
    .replace(/\s*[-–—]\s*topic$/i, '')
    .trim();

  if (/\s+[-–—]\s+/.test(cleanTitle)) {
    const parts = cleanTitle.split(/\s+[-–—]\s+/);
    const left = parts[0]?.trim() ?? '';
    const right = parts.slice(1).join(' - ').trim();
    if (left && right) {
      const fLeft = foldText(left);
      const fArtist = foldText(cleanArtist);
      const leftFirstWord = fLeft.split(/\s+/)[0] ?? '';
      const overlapsArtist =
        fArtist.length > 0 &&
        (fArtist.includes(fLeft) ||
          fLeft.includes(fArtist) ||
          (leftFirstWord.length >= 2 && fArtist.startsWith(leftFirstWord)));

      if (GENERIC_ARTIST_NAMES.test(cleanArtist) || artistLookedLikeChannel || overlapsArtist) {
        cleanArtist = left.replace(/\s+(?:ft\.?|feat\.?|x|&)\s+.*$/i, '').trim();
        cleanTitle = right.replace(/\s+(?:ft\.?|feat\.?|featuring)\s+.*$/gi, '').trim();
      }
    }
  }

  cleanTitle = cleanTitle.replace(/\s{2,}/g, ' ').trim();
  cleanArtist = cleanArtist.replace(/\s{2,}/g, ' ').trim();

  return {
    trackName: cleanTitle || rawTitle.trim(),
    artistName: GENERIC_ARTIST_NAMES.test(cleanArtist) ? '' : cleanArtist,
  };
}

interface LrcLibItem {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export class LyricsService {
  private current: LyricsPayload | null = null;
  private lastTrackKey = '';
  private fetchSeq = 0;
  private readonly cache = new Map<string, LyricsPayload>();
  private readonly artCache = new Map<string, string | null>();
  private readonly listeners = new Set<(payload: LyricsPayload | null) => void>();

  public subscribe(listener: (payload: LyricsPayload | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(): LyricsPayload | null {
    return this.current;
  }

  public async refresh(media: MediaTrackInfo): Promise<LyricsPayload | null> {
    if (!media.title || media.state === 'unavailable') return null;
    const { trackName, artistName } = extractTrackSearchQuery(media.title, media.artist);
    const key = `${trackName.toLowerCase()}|${artistName.toLowerCase()}`;
    this.cache.delete(key);
    this.lastTrackKey = '';
    return this.syncForTrack(media);
  }

  public async fetchFallbackArtwork(media: MediaTrackInfo): Promise<string | undefined> {
    if (!media.title || media.state === 'unavailable') return undefined;
    const { trackName, artistName } = extractTrackSearchQuery(media.title, media.artist);
    const key = `${trackName.toLowerCase()}|${artistName.toLowerCase()}`;
    if (this.artCache.has(key)) {
      return this.artCache.get(key) ?? undefined;
    }

    const query = artistName ? `${artistName} ${trackName}` : trackName;
    try {
      const params = new URLSearchParams({
        term: query,
        media: 'music',
        entity: 'song',
        limit: '1',
      });
      const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
        headers: { 'User-Agent': 'AxiomIsland/4.3' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) {
        this.artCache.set(key, null);
        return undefined;
      }
      const data = (await res.json()) as {
        results?: Array<{ artworkUrl100?: string; artworkUrl60?: string }>;
      };
      const rawUrl = data.results?.[0]?.artworkUrl100 ?? data.results?.[0]?.artworkUrl60;
      const hiRes = rawUrl ? rawUrl.replace(/100x100bb/i, '600x600bb') : null;
      this.artCache.set(key, hiRes);
      return hiRes ?? undefined;
    } catch {
      this.artCache.set(key, null);
      return undefined;
    }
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

    const cached = this.cache.get(key);
    if (cached) {
      this.current = cached;
      this.emit();
      return this.current;
    }

    const seq = ++this.fetchSeq;
    this.current = {
      trackKey: key,
      status: 'loading',
      synced: false,
      lines: [],
      fetchedAt: Date.now(),
    };
    this.emit();

    const fetchItems = async (params: URLSearchParams): Promise<LrcLibItem[]> => {
      const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
        headers: { 'User-Agent': 'AxiomIsland/4.3 (https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux)' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const parsed = (await res.json()) as unknown;
      return Array.isArray(parsed) ? (parsed as LrcLibItem[]) : [];
    };

    const pickBest = (items: LrcLibItem[]): LrcLibItem | undefined => {
      if (items.length === 0) return undefined;
      const fTrack = foldText(cleanTitle);
      const fArtist = foldText(cleanArtist);
      const targetDur =
        typeof media.durationSec === 'number' && media.durationSec > 10 ? media.durationSec : null;

      const scored = items
        .filter((it) => Boolean(it.syncedLyrics || it.plainLyrics))
        .map((it) => {
          let score = it.syncedLyrics ? 45 : 10;
          const itTrack = foldText(it.trackName ?? '');
          const itArtist = foldText(it.artistName ?? '');
          if (itTrack === fTrack) score += 50;
          else if (itTrack.includes(fTrack) || fTrack.includes(itTrack)) score += 25;
          if (
            fArtist &&
            (itArtist === fArtist || itArtist.includes(fArtist) || fArtist.includes(itArtist))
          ) {
            score += 30;
          }
          if (targetDur !== null && typeof it.duration === 'number' && it.duration > 10) {
            const diff = Math.abs(it.duration - targetDur);
            if (diff <= 3) score += 75;
            else if (diff <= 8) score += 45;
            else if (diff <= 15) score += 18;
            else if (diff > 35) score -= 25;
          }
          return { it, score };
        })
        .sort((a, b) => b.score - a.score);
      return scored[0]?.it;
    };

    try {
      let best: LrcLibItem | undefined;

      // Pass 0: Try LRCLIB's exact duration-matched /api/get when duration is known
      if (cleanArtist && typeof media.durationSec === 'number' && media.durationSec > 10) {
        try {
          const exactParams = new URLSearchParams({
            track_name: cleanTitle,
            artist_name: cleanArtist,
            duration: String(Math.round(media.durationSec)),
          });
          const res = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
            headers: {
              'User-Agent':
                'AxiomIsland/4.4 (https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux)',
            },
            signal: AbortSignal.timeout(4500),
          });
          if (res.ok) {
            const exact = (await res.json()) as LrcLibItem;
            if (exact?.syncedLyrics) {
              best = exact;
            }
          }
        } catch {
          // Fall through to search waterfall
        }
      }

      if (!best) {
        const attempts: URLSearchParams[] = [];
        if (cleanArtist) {
          attempts.push(new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist }));
          attempts.push(new URLSearchParams({ q: `${cleanArtist} ${cleanTitle}` }));
        }
        attempts.push(new URLSearchParams({ track_name: cleanTitle }));
        attempts.push(new URLSearchParams({ q: cleanTitle }));

        for (const params of attempts) {
          if (seq !== this.fetchSeq) return this.current;
          const items = await fetchItems(params);
          const candidate = pickBest(items);
          if (candidate?.syncedLyrics) {
            best = candidate;
            break;
          }
          if (candidate && !best) {
            best = candidate;
          }
        }
      }

      if (seq !== this.fetchSeq) return this.current;

      if (!best) {
        const notFound: LyricsPayload = {
          trackKey: key,
          status: 'not_found',
          synced: false,
          lines: [],
          fetchedAt: Date.now(),
        };
        this.cache.set(key, notFound);
        this.current = notFound;
        this.emit();
        return notFound;
      }

      let payload: LyricsPayload;
      if (best.syncedLyrics) {
        const parsed = parseLrc(best.syncedLyrics);
        payload = {
          trackKey: key,
          status: parsed.length > 0 ? 'found' : 'not_found',
          synced: true,
          lines: parsed,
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
          status: plainLines.length > 0 ? 'found' : 'not_found',
          synced: false,
          lines: plainLines,
          fetchedAt: Date.now(),
        };
      }

      this.cache.set(key, payload);
      this.current = payload;
      this.emit();
      return payload;
    } catch {
      if (seq !== this.fetchSeq) return this.current;
      const errState: LyricsPayload = {
        trackKey: key,
        status: 'not_found',
        synced: false,
        lines: [],
        fetchedAt: Date.now(),
      };
      this.current = errState;
      this.emit();
      return errState;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.current);
    }
  }
}
