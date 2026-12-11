import type { LyricLine, LyricsPayload, LyricsVariant, MediaTrackInfo } from '../../shared/types';

const CREDIT_LINE_RE =
  /^(?:tiêu đề|ca sĩ|sáng tác|hòa âm|phối khí|produced by|written by|composer|lyricist|arranger|作词|作曲|编曲|制作人)\s*[:：]/i;

function parseLrc(lrc: string): LyricLine[] {
  const rawLines: LyricLine[] = [];
  const lineRegex = /((?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\])+)\s*(.*)/;
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(lineRegex);
    if (!match) continue;
    const text = match[2].trim();
    if (text && CREDIT_LINE_RE.test(text)) continue;
    tagRegex.lastIndex = 0;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRegex.exec(match[1])) !== null) {
      const min = Number.parseInt(tagMatch[1], 10);
      const sec = Number.parseInt(tagMatch[2], 10);
      const msStr = (tagMatch[3] ?? '0').padEnd(3, '0').slice(0, 3);
      const timeSec = min * 60 + sec + Number.parseInt(msStr, 10) / 1000;
      rawLines.push({ timeSec, text });
    }
  }
  rawLines.sort((a, b) => a.timeSec - b.timeSec);

  // Drop leading empty lines before the first vocal, and collapse consecutive empty break markers
  const cleaned: LyricLine[] = [];
  for (const ln of rawLines) {
    if (!ln.text) {
      if (cleaned.length === 0 || cleaned[cleaned.length - 1].text === '') continue;
    }
    cleaned.push(ln);
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1].text === '') {
    cleaned.pop();
  }
  return cleaned;
}

const GENERIC_ARTIST_NAMES =
  /^(youtube|youtube music|chrome|google chrome|edge|microsoft edge|firefox|brave|opera|vlc|coccoc|unknown|)$/i;

const CHANNEL_SUFFIX_RE =
  /\s*(?:[-–—]\s*topic|official(?:\s+(?:channel|music|audio|video))?|vevo|music\s+channel|channel|entertainment|records)\s*$/gi;

const ALT_VERSION_WORDS = [
  'live',
  'remix',
  'acoustic',
  'cover',
  'karaoke',
  'instrumental',
  'sped up',
  'slowed',
  'nightcore',
  'lofi',
  'lo-fi',
];

function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function extractTrackSearchQuery(
  rawTitle: string,
  rawArtist: string,
): { trackName: string; artistName: string } {
  const artistLookedLikeChannel = CHANNEL_SUFFIX_RE.test(rawArtist);
  CHANNEL_SUFFIX_RE.lastIndex = 0;

  let cleanTitle = rawTitle
    .replace(
      /\s*\([^)]*(?:official|lyric|audio|video|hd|4k|m\/v|mv|live|remix|visualizer|full|prod\.?|feat\.?|ft\.?|ost|teaser|ver\.?|version)[^)]*\)/gi,
      '',
    )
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
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export class LyricsService {
  private current: LyricsPayload | null = null;
  private lastTrackKey = '';
  private externalTrackKey = '';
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

  public setExternalSyncedLyrics(
    trackKey: string,
    rawLines: LyricLine[],
    durationSec?: number,
  ): void {
    const cleaned = rawLines
      .filter((l) => typeof l.timeSec === 'number' && Number.isFinite(l.timeSec) && l.timeSec >= 0)
      .map((l) => ({ timeSec: l.timeSec, text: String(l.text ?? '').trim() }))
      .sort((a, b) => a.timeSec - b.timeSec);
    if (cleaned.filter((l) => l.text.length > 0).length < 2) return;

    this.externalTrackKey = trackKey;
    this.lastTrackKey = trackKey;
    this.fetchSeq++;

    const payload: LyricsPayload = {
      trackKey,
      status: 'found',
      synced: true,
      source: 'youtube',
      durationDeltaSec: 0,
      lines: cleaned,
      variants: [
        {
          id: 'yt-exact',
          label: 'YouTube',
          synced: true,
          durationSec,
          lines: cleaned,
        },
      ],
      activeVariantIndex: 0,
      fetchedAt: Date.now(),
    };
    this.current = payload;
    this.emit();
  }

  public setExternalLiveCaption(trackKey: string, positionSec: number, captionText: string): void {
    // Do not downgrade full YouTube timed captions to single-line DOM captions
    if (
      this.externalTrackKey === trackKey &&
      this.current?.source === 'youtube' &&
      this.current.lines.length >= 4
    ) {
      return;
    }
    const clean = captionText.replace(/\s+/g, ' ').trim();
    this.externalTrackKey = trackKey;
    this.lastTrackKey = trackKey;
    this.fetchSeq++;
    const lines: LyricLine[] = clean
      ? [{ timeSec: Math.max(0, positionSec - 0.1), text: clean }]
      : [{ timeSec: Math.max(0, positionSec + 9999), text: ' ' }];
    this.current = {
      trackKey,
      status: 'found',
      synced: true,
      source: 'youtube',
      durationDeltaSec: 0,
      lines,
      fetchedAt: Date.now(),
    };
    this.emit();
  }

  public clearExternalOverride(): void {
    this.externalTrackKey = '';
  }

  public async refresh(media: MediaTrackInfo): Promise<LyricsPayload | null> {
    if (!media.title || media.state === 'unavailable') return null;
    this.externalTrackKey = '';
    const key = this.buildCacheKey(media);
    this.cache.delete(key);
    this.lastTrackKey = '';
    return this.syncForTrack(media);
  }

  private buildCacheKey(media: MediaTrackInfo): string {
    const { trackName, artistName } = extractTrackSearchQuery(media.title, media.artist);
    const durBucket =
      typeof media.durationSec === 'number' && media.durationSec > 10
        ? Math.round(media.durationSec / 5) * 5
        : 0;
    return `${trackName.toLowerCase()}|${artistName.toLowerCase()}|${durBucket}`;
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
        headers: { 'User-Agent': 'AxiomIsland/1.2' },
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
    const key = this.buildCacheKey(media);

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

    const headers = {
      'User-Agent':
        'AxiomIsland/1.2 (https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux)',
    };

    const fetchItems = async (params: URLSearchParams): Promise<LrcLibItem[]> => {
      const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
        headers,
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const parsed = (await res.json()) as unknown;
      return Array.isArray(parsed) ? (parsed as LrcLibItem[]) : [];
    };

    try {
      const collected: LrcLibItem[] = [];
      const seenIds = new Set<string>();
      const addItems = (items: LrcLibItem[]) => {
        for (const it of items) {
          if (!it || (!it.syncedLyrics && !it.plainLyrics)) continue;
          const uid = it.id != null ? String(it.id) : `${it.trackName}|${it.artistName}|${it.duration}`;
          if (seenIds.has(uid)) continue;
          seenIds.add(uid);
          collected.push(it);
        }
      };

      const targetDur =
        typeof media.durationSec === 'number' && media.durationSec > 10 ? media.durationSec : null;

      if (cleanArtist && targetDur !== null) {
        try {
          const exactParams = new URLSearchParams({
            track_name: cleanTitle,
            artist_name: cleanArtist,
            duration: String(Math.round(targetDur)),
          });
          const res = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
            headers,
            signal: AbortSignal.timeout(4000),
          });
          if (res.ok) {
            addItems([(await res.json()) as LrcLibItem]);
          }
        } catch {
          // Continue with search waterfall
        }
      }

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
        addItems(items);
        const syncedCount = collected.filter((c) => Boolean(c.syncedLyrics)).length;
        if (syncedCount >= 6) break;
      }

      if (seq !== this.fetchSeq) return this.current;

      const fRawTitle = foldText(media.title);
      const fTrack = foldText(cleanTitle);
      const fArtist = foldText(cleanArtist);

      const scoredSynced: Array<{
        item: LrcLibItem;
        lines: LyricLine[];
        baseScore: number;
        firstSec: number;
      }> = [];

      let bestPlain: { item: LrcLibItem; score: number } | null = null;

      for (const item of collected) {
        const itTrack = foldText(item.trackName ?? '');
        const itArtist = foldText(item.artistName ?? '');
        let score = 0;
        if (itTrack === fTrack) score += 60;
        else if (itTrack.includes(fTrack) || fTrack.includes(itTrack)) score += 32;
        else continue;

        // Heavily penalize Live / Remix / Acoustic / Cover mismatch when user is NOT playing that version
        for (const word of ALT_VERSION_WORDS) {
          const candHas = itTrack.includes(word);
          const srcHas = fRawTitle.includes(word);
          if (candHas && !srcHas) score -= 85;
          else if (!candHas && srcHas) score -= 30;
        }

        if (fArtist) {
          if (itArtist === fArtist) score += 35;
          else if (itArtist.includes(fArtist) || fArtist.includes(itArtist)) score += 25;
        }

        if (targetDur !== null && typeof item.duration === 'number' && item.duration > 10) {
          const diff = Math.abs(item.duration - targetDur);
          if (diff <= 3) score += 60;
          else if (diff <= 8) score += 35;
          else if (diff <= 20) score += 15;
          else if (diff > 45) score -= 25;
        }

        if (item.syncedLyrics) {
          const parsed = parseLrc(item.syncedLyrics);
          const vocalLines = parsed.filter((l) => l.text.length > 0);
          if (vocalLines.length >= 3) {
            scoredSynced.push({
              item,
              lines: parsed,
              baseScore: score + 40,
              firstSec: vocalLines[0].timeSec,
            });
          }
        } else if (item.plainLyrics && (!bestPlain || score > bestPlain.score)) {
          bestPlain = { item, score };
        }
      }

      if (scoredSynced.length > 0) {
        // Group by 3-second start-time bucket and count consensus votes among non-penalized matches
        const bucketMap = new Map<
          number,
          { best: (typeof scoredSynced)[number]; votes: number }
        >();
        for (const cand of scoredSynced) {
          const bucket = Math.round(cand.firstSec / 3);
          const entry = bucketMap.get(bucket);
          const voteWeight = cand.baseScore >= 60 ? 1 : 0;
          if (!entry) {
            bucketMap.set(bucket, { best: cand, votes: voteWeight });
          } else {
            entry.votes += voteWeight;
            if (
              cand.baseScore > entry.best.baseScore ||
              (cand.baseScore === entry.best.baseScore && cand.lines.length > entry.best.lines.length)
            ) {
              entry.best = cand;
            }
          }
        }

        const ranked = Array.from(bucketMap.values())
          .map(({ best, votes }) => ({
            ...best,
            finalScore: best.baseScore + Math.min(60, votes * 12),
          }))
          .sort((a, b) => b.finalScore - a.finalScore)
          .slice(0, 5);

        const variants: LyricsVariant[] = ranked.map((r, i) => ({
          id: String(r.item.id ?? `v-${i}`),
          label: `${formatMmSs(r.firstSec)}`,
          synced: true,
          durationSec: r.item.duration,
          lines: r.lines,
        }));

        const durDelta =
          targetDur !== null && typeof variants[0].durationSec === 'number' && variants[0].durationSec > 10
            ? Math.round(targetDur - variants[0].durationSec)
            : undefined;

        const payload: LyricsPayload = {
          trackKey: key,
          status: 'found',
          synced: true,
          source: 'lrclib',
          durationDeltaSec: durDelta,
          lines: variants[0].lines,
          variants,
          activeVariantIndex: 0,
          fetchedAt: Date.now(),
        };
        this.cache.set(key, payload);
        this.current = payload;
        this.emit();
        return payload;
      }

      if (bestPlain?.item.plainLyrics) {
        // Never assign fake timestamps to unsynced plain lyrics; keep them as static readable text
        const plainLines = bestPlain.item.plainLyrics
          .split(/\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text) => ({ timeSec: -1, text }));
        const payload: LyricsPayload = {
          trackKey: key,
          status: plainLines.length > 0 ? 'found' : 'not_found',
          synced: false,
          lines: plainLines,
          fetchedAt: Date.now(),
        };
        this.cache.set(key, payload);
        this.current = payload;
        this.emit();
        return payload;
      }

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
