// A YouTube video on the screen, through the IFrame Player API.
import type { Deck } from './deck';

interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
}

interface YTApi {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      width: string;
      height: string;
      videoId: string;
      playerVars: { [k: string]: string | number };
      events: { onReady?: () => void; onStateChange?: (e: { data: number }) => void; onError?: (e: { data: number }) => void };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<YTApi> | undefined;
function load(): Promise<YTApi> {
  api ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => reject(new Error('The YouTube player did not load'));
    document.head.append(s);
  });
  return api;
}

/** The video id in a YouTube link. */
export function videoId(text: string): string | undefined {
  const s = text.trim();
  try {
    const u = new URL(/^https?:/i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12);
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return undefined;
    const v = u.searchParams.get('v') ?? /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname)?.[1];
    return v && /^[\w-]{11}$/.test(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Title and channel of a video, from YouTube's oEmbed endpoint. */
export async function about(id: string): Promise<{ title: string; author: string }> {
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
  if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
  const d = (await res.json()) as { title?: string; author_name?: string };
  return { title: d.title ?? '', author: d.author_name ?? '' };
}

export async function youtube(box: HTMLElement, id: string, on: { end(): void; error(code: number): void }): Promise<Deck> {
  const YT = await load();
  const el = document.createElement('div');
  box.replaceChildren(el);
  let state = -1;
  // The player reports its position a few times a second. Between reports the clock runs on.
  let base = 0;
  let baseAt = 0;
  let lastRaw = -1;
  const p = await new Promise<YTPlayer>((resolve) => {
    const made = new YT.Player(el, {
      host: 'https://www.youtube-nocookie.com',
      width: '100%',
      height: '100%',
      videoId: id,
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, iv_load_policy: 3, cc_load_policy: 0, origin: location.origin },
      events: {
        onReady: () => resolve(made),
        onStateChange: (e) => {
          state = e.data;
          lastRaw = -1;
          if (e.data === 0) on.end();
        },
        onError: (e) => on.error(e.data),
      },
    });
  });
  return {
    kind: 'youtube',
    time() {
      // Before the song and during an advertisement the player is neither playing nor paused,
      // and its clock is not the song's.
      if (state !== 1 && state !== 2) return base;
      const raw = p.getCurrentTime() || 0;
      const now = performance.now();
      if (state === 2) {
        base = raw;
        baseAt = now;
        return raw;
      }
      const running = base + (now - baseAt) / 1000;
      if (raw !== lastRaw) {
        lastRaw = raw;
        if (Math.abs(running - raw) > 0.3) {
          base = raw;
          baseAt = now;
          return raw;
        }
        base = running + (raw - running) * 0.15;
        baseAt = now;
        return base;
      }
      return running;
    },
    duration: () => p.getDuration() || 0,
    playing: () => state === 1,
    play: () => p.playVideo(),
    pause: () => p.pauseVideo(),
    stop() {
      p.destroy();
      box.replaceChildren();
    },
  };
}
