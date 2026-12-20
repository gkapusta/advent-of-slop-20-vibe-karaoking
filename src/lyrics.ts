// Lyrics with timings from LRCLIB (https://lrclib.net), fetched when a song is requested.
import { parse } from 'yaml';

/** A piece of a line that is wiped in one go, from `t` to `end` (seconds). */
export interface Word {
  text: string;
  t: number;
  end: number;
}

export interface Line {
  text: string;
  t: number;
  end: number;
  words: Word[];
}

export interface Hit {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  wordSync: boolean;
  file: string;
}

export interface Song {
  hit: Hit;
  lines: Line[];
}

interface Record {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  hasWordSync: boolean;
  syncedLyrics: string | null;
  lyricsfile: string;
}

interface FileLine {
  text?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
  words?: { text?: unknown; start_ms?: unknown; end_ms?: unknown }[];
}

const CLIENT = 'advent-of-slop-20-vibe-karaoking (https://github.com/gkapusta/advent-of-slop-20-vibe-karaoking)';

/** Records with timed lyrics that match the words in `q`. */
export async function search(q: string): Promise<Hit[]> {
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { headers: { 'Lrclib-Client': CLIENT } });
  if (!res.ok) throw new Error(`LRCLIB answered ${res.status}`);
  const list = (await res.json()) as Record[];
  return list
    .filter((r) => r.syncedLyrics && !r.instrumental)
    .map((r) => ({ id: r.id, title: r.trackName, artist: r.artistName, album: r.albumName, duration: r.duration, wordSync: r.hasWordSync, file: r.lyricsfile }));
}

const BRACKETS = /[[(（【「『〈《][^\])）】」』〉》]*[\])）】」』〉》]/g;
const NOISE = /official|video|audio|lyric|\bm\/?v\b|\bhd\b|\bhq\b|\b4k\b|remaster|visuali[sz]er|\bver\b|version|ver\.|字幕|公式|歌詞/i;

/** What to ask LRCLIB for, from most to least specific, given a video title and its channel, or a file name. */
export function queries(title: string, author = ''): string[] {
  const tidy = (s: string): string => s.replace(/[-–—|~〜:：/_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const base = title.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/^\d{1,2}[\s.\-_]+(?=\D)/, '');
  const light = base.replace(BRACKETS, (m) => (NOISE.test(m) ? ' ' : m));
  const bare = base.replace(BRACKETS, ' ');
  const who = author.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/official.*$/i, '').trim();
  const named = /\s[-–—|]\s/.test(light) || who === '';
  const out = [named ? light : `${light} ${who}`, named ? bare : `${bare} ${who}`, bare].map(tidy);
  return [...new Set(out)].filter((s) => s.length > 1);
}

/**
 * The best record for a recording that is `duration` seconds long: the one of equal length, with word timings if
 * there is a choice. When no record is near that length, the first one, which is the database's best match by name.
 */
export function pick(hits: Hit[], duration: number): Hit | undefined {
  const off = (h: Hit): number => Math.abs(h.duration - duration);
  const near = hits.filter((h) => off(h) <= 8);
  const cost = (h: Hit): number => off(h) - (h.wordSync ? 1.2 : 0);
  return near.sort((a, b) => cost(a) - cost(b))[0] ?? hits[0];
}

const CJK = /[぀-ヿ㐀-鿿가-힯ｦ-ﾟ]/;
const KANJI = /[㐀-鿿]/;

/** How long a piece of text takes to sing, in rough units. A Latin letter is 1. */
function weight(text: string): number {
  let w = 0;
  for (const c of text) w += /\s/.test(c) ? 0 : KANJI.test(c) ? 4.5 : CJK.test(c) ? 2.5 : 1;
  return Math.max(w, 1);
}

/** Splits a line with no word timings: words for scripts with spaces, single characters for Japanese, Chinese, Korean. */
function pieces(text: string): string[] {
  const out: string[] = [];
  for (const tok of text.match(/\S+\s*/g) ?? []) {
    if (!CJK.test(tok)) {
      out.push(tok);
      continue;
    }
    let latin = '';
    for (const c of tok) {
      if (CJK.test(c)) {
        if (latin) out.push(latin);
        latin = '';
        out.push(c);
      } else if (/\s/.test(c) && !latin && out.length) out[out.length - 1] += c;
      else latin += c;
    }
    if (latin) out.push(latin);
  }
  return out;
}

/** A line with no word timings: the wipe is spread over `dur` seconds by the length of its parts. */
export function spread(text: string, t: number, dur: number): Line {
  const parts = pieces(text);
  const units = parts.map(weight);
  const total = units.reduce((a, b) => a + b, 0);
  let at = t;
  const words = parts.map((p, k) => {
    const d = (dur * units[k]!) / total;
    const w = { text: p, t: at, end: at + d };
    at += d;
    return w;
  });
  return { text, t, end: t + dur, words };
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v / 1000 : undefined);

export function toSong(hit: Hit): Song {
  const doc = parse(hit.file) as { lines?: FileLine[] } | null;
  const raw = (doc?.lines ?? []).filter((l) => num(l.start_ms) !== undefined);
  const lines: Line[] = [];
  raw.forEach((l, i) => {
    const text = String(l.text ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const t = num(l.start_ms)!;
    const next = num(raw[i + 1]?.start_ms) ?? t + 6;
    const timed = (l.words ?? []).filter((w) => num(w.start_ms) !== undefined && String(w.text ?? '') !== '');
    if (timed.length) {
      const end = Math.max(num(l.end_ms) ?? next, t + 0.3);
      const words = timed.map((w, k) => {
        const wt = num(w.start_ms)!;
        const until = num(w.end_ms) ?? num(timed[k + 1]?.start_ms) ?? end;
        return { text: String(w.text), t: wt, end: Math.max(until, wt + 0.05) };
      });
      lines.push({ text, t, end, words });
      return;
    }
    // Line timings only. Without word timings the end of a line is the start of the next one,
    // so a long gap means a pause, not a long note.
    const gap = Math.max((num(l.end_ms) ?? next) - t, 0.3);
    const natural = Math.max(weight(text) * 0.085, 0.8);
    lines.push(spread(text, t, gap <= natural * 2.2 ? gap * 0.97 : natural * 1.6));
  });
  return { hit, lines };
}
