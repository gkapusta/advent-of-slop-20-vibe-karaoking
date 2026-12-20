import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/dela-gothic-one/400.css';
import './style.css';
import { fileDeck, openMic, type FileDeck, type Mic } from './audio';
import type { Deck } from './deck';
import { pick, queries, search, spread, toSong, type Hit, type Song } from './lyrics';
import { backdrop, mirrorBall, skyline } from './scene';
import { lyricsView } from './screen';
import { about, videoId, youtube } from './youtube';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

interface Entry {
  no: string;
  v: string;
  title: string;
  artist: string;
  /** What to ask the lyrics database for. */
  q: string;
}

/** The songbook: videos on YouTube whose length matches a timed lyrics record. */
const BOOK: Entry[] = [
  { no: '1982-01', v: 'OSvQGCbJcns', title: 'More Than This', artist: 'Roxy Music', q: 'More Than This Roxy Music' },
  { no: '1979-02', v: '0H6re3PCP3E', title: 'Brass in Pocket', artist: 'Pretenders', q: 'Brass in Pocket Pretenders' },
  { no: '1978-03', v: 'YZwHiLSB2d0', title: 'Peace, Love and Understanding', artist: 'Elvis Costello', q: 'Peace, Love and Understanding Elvis Costello' },
  { no: '1984-04', v: 'T_lC2O1oIew', title: 'プラスティック・ラブ', artist: '竹内まりや', q: 'Plastic Love Mariya Takeuchi' },
  { no: '1979-05', v: '6xh82wErjQw', title: '真夜中のドア〜stay with me', artist: '松原みき', q: '真夜中のドア stay with me' },
];

const key = (cls: string, jp: string, en: string): string => `<button type="button" class="${cls}"><b>${jp}</b><i>${en}</i></button>`;

app.innerHTML = `
<div class="room" data-mode="idle">
  <div class="view"><canvas class="city"></canvas><div class="lights"></div></div>
  <div class="floor"></div>
  <canvas class="ball"></canvas>
  <section class="tv">
    <div class="screen">
      <canvas class="film"></canvas>
      <div class="video"></div>
      <div class="attract"><b>真夜中カラオケ</b><i>MIDNIGHT KARAOKE · ROOM 20</i></div>
      <div class="band"><div class="lyr"></div><p class="osd"></p><div class="prog"></div></div>
      <div class="result"><i>採点結果</i><p><b>0</b><u>点</u></p><em></em></div>
    </div>
    <footer><span class="led"></span><b>MAYONAKA</b><span class="no"></span></footer>
  </section>
  <aside class="remote">
    <form class="req">
      <input name="link" type="text" inputmode="url" placeholder="YouTube link" autocomplete="off" spellcheck="false" aria-label="YouTube link" />
      <button class="go"><b>予約</b><i>REQUEST</i></button>
    </form>
    <ol class="book">${BOOK.map((e, i) => `<li><button type="button" data-i="${i}"><code>${e.no}</code><b>${e.title}</b><i>${e.artist}</i></button></li>`).join('')}</ol>
    <label class="pickfile"><input type="file" accept="audio/*,video/*" hidden /><b>ファイル</b><i>YOUR OWN AUDIO FILE</i></label>
    <form class="fix" hidden>
      <input name="q" type="text" placeholder="artist, title" autocomplete="off" spellcheck="false" aria-label="Lyrics: artist and title" />
      <button><b>歌詞</b><i>LYRICS</i></button>
    </form>
    <div class="keys">
      ${key('pause', '一時停止', 'PAUSE')}${key('stop', '演奏中止', 'STOP')}${key('mic', 'マイク', 'MIC + ECHO')}
      ${key('early', '歌詞 ◀', 'EARLIER')}${key('late', '歌詞 ▶', 'LATER')}
      <label class="guide"><b>ガイドボーカル</b><i>GUIDE VOCAL</i><input type="range" min="0" max="100" value="0" disabled aria-label="Guide vocal" /></label>
    </div>
  </aside>
</div>`;

const el = <T extends HTMLElement = HTMLElement>(sel: string): T => app.querySelector<T>(sel)!;
const room = el('.room');
const videoBox = el('.video');
const osdEl = el('.osd');
const prog = el('.prog');
const noEl = el('.tv .no');
const result = el('.result');
const reqForm = el<HTMLFormElement>('.req');
const linkInput = el<HTMLInputElement>('.req input');
const fixForm = el<HTMLFormElement>('.fix');
const fixInput = el<HTMLInputElement>('.fix input');
const fileInput = el<HTMLInputElement>('.pickfile input');
const guide = el<HTMLInputElement>('.guide input');
const micKey = el<HTMLButtonElement>('.keys .mic');
const songKeys = ['.pause', '.stop', '.early', '.late'].map((s) => el<HTMLButtonElement>(`.keys ${s}`));

const view = lyricsView(el('.lyr'));
const film = backdrop(el<HTMLCanvasElement>('.film'));
const ball = mirrorBall(el<HTMLCanvasElement>('.ball'));

/** What the screen shows while it waits for a request. */
const DEMO: Song = {
  hit: { id: 0, title: '', artist: '', album: '', duration: 13, wordSync: false, file: '' },
  lines: [spread('♪ Paste a YouTube link,', 4.2, 2.6), spread('take the microphone ♪', 7.1, 2.8)],
};

type Mode = 'idle' | 'video' | 'sound' | 'score';
let deck: Deck | null = null;
let file: FileDeck | null = null;
let song: Song | null = null;
let mic: Mic | null = null;
/** Seconds the lyrics run ahead of the recording, set with the two timing keys. */
let offset = 0;
/** Goes up whenever the song changes, so that answers which arrive late are dropped. */
let ticket = 0;
let idleAt = performance.now() / 1000;
let pin: number | null = null;
let score: number | null = null;
// Seconds inside a sung line while the microphone was on, and how many of them had a voice in it.
let sung = 0;
let heard = 0;
let floor = 0.01;
let measured = false;
let osdTimer = 0;

const mode = (): Mode => room.dataset.mode as Mode;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function setMode(m: Mode): void {
  room.dataset.mode = m;
  for (const k of songKeys) k.disabled = m === 'idle' || m === 'score';
}

function osd(text: string, stay = false): void {
  clearTimeout(osdTimer);
  osdEl.textContent = text;
  if (text && !stay) osdTimer = window.setTimeout(() => (osdEl.textContent = ''), 4500);
}

function clear(): void {
  ticket++;
  deck?.stop();
  deck = file = song = null;
  offset = sung = heard = 0;
  measured = false;
  fixForm.hidden = true;
  guide.disabled = true;
  noEl.textContent = '';
  prog.style.transform = 'scaleX(0)';
  osd('');
}

function idle(note = ''): void {
  clear();
  setMode('idle');
  view.load(DEMO, '', '');
  idleAt = performance.now() / 1000;
  osd(note);
}

function finish(): void {
  if (!mic || sung < 10) {
    idle();
    return;
  }
  // Full marks for a voice through four fifths of the sung time: nobody sings through every breath.
  const points = Math.round(100 * Math.min(1, heard / sung / 0.8));
  clear();
  const my = ticket;
  score = points;
  setMode('score');
  const digits = result.querySelector('b')!;
  const verdict = result.querySelector('em')!;
  verdict.textContent = '';
  const from = performance.now();
  const roll = (now: number): void => {
    if (my !== ticket) return;
    const p = Math.min(1, (now - from) / 2600);
    digits.textContent = String(p < 1 ? Math.floor(Math.random() * 100) : points).padStart(2, '0');
    if (p < 1) requestAnimationFrame(roll);
    else verdict.textContent = points >= 90 ? 'お見事！ SUPERB' : points >= 70 ? 'いい感じ！ NICE' : points >= 40 ? 'もう一曲！ ONE MORE SONG' : 'マイクは入っていますか？ IS THE MIC ON?';
  };
  requestAnimationFrame(roll);
  void sleep(10000).then(() => my === ticket && idle());
}

async function findLyrics(my: number, qs: string[], shown?: Entry): Promise<void> {
  fixForm.hidden = false;
  fixInput.value = qs[0] ?? '';
  let hits: Hit[] = [];
  try {
    for (const q of qs) {
      hits = await search(q);
      if (my !== ticket) return;
      if (hits.length) break;
    }
  } catch {
    if (my === ticket) osd('歌詞サーバーに接続できません  LYRICS SERVER UNREACHABLE', true);
    return;
  }
  if (!hits.length) {
    osd('歌詞が見つかりません  NO LYRICS FOUND', true);
    return;
  }
  // The length of the recording says which version of the song it is.
  for (let i = 0; i < 80 && my === ticket && !(deck && deck.duration() > 0); i++) await sleep(100);
  if (my !== ticket) return;
  const hit = pick(hits, deck?.duration() ?? 0)!;
  song = toSong(hit);
  view.load(song, shown?.title ?? hit.title, shown?.artist ?? hit.artist);
  osd('');
}

function playVideo(id: string, known?: Entry): void {
  clear();
  const my = ticket;
  setMode('video');
  view.load(null, known?.title ?? '', known?.artist ?? '');
  noEl.textContent = known?.no ?? '';
  osd('読み込み中  LOADING', true);
  const unplayable = (): void => {
    if (my === ticket) idle('この動画は再生できません  THIS VIDEO CANNOT BE PLAYED HERE');
  };
  youtube(videoBox, id, { end: () => my === ticket && finish(), error: unplayable }).then((d) => {
    if (my !== ticket) d.stop();
    else deck = d;
  }, unplayable);
  if (known) {
    void findLyrics(my, [known.q], known);
    return;
  }
  void about(id)
    .catch(() => null)
    .then((a) => {
      if (my !== ticket) return;
      if (a) view.load(null, a.title, a.author);
      void findLyrics(my, a ? queries(a.title, a.author) : []);
    });
}

function playFile(f: File): void {
  clear();
  const my = ticket;
  setMode('sound');
  view.load(null, f.name.replace(/\.[^.]+$/, ''), '');
  osd('読み込み中  LOADING', true);
  deck = file = fileDeck(videoBox, f, {
    end: () => my === ticket && finish(),
    error: () => my === ticket && idle('このファイルは再生できません  THIS FILE CANNOT BE PLAYED'),
  });
  file.guide(Number(guide.value) / 100);
  guide.disabled = false;
  void findLyrics(my, queries(f.name));
}

function request(text: string): void {
  const id = videoId(text);
  if (id) playVideo(id);
  else osd('YouTubeのリンクを貼ってください  PASTE A YOUTUBE LINK');
}

reqForm.addEventListener('submit', (e) => {
  e.preventDefault();
  request(linkInput.value);
  linkInput.value = '';
  linkInput.blur();
});
fixForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = fixInput.value.trim();
  if (!deck || !q) return;
  osd('歌詞を検索中  SEARCHING', true);
  fixInput.blur();
  void findLyrics(ticket, [q]);
});
el('.book').addEventListener('click', (e) => {
  const entry = BOOK[Number((e.target as Element).closest<HTMLElement>('button')?.dataset.i ?? -1)];
  if (entry) playVideo(entry.v, entry);
});
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (f) playFile(f);
  fileInput.value = '';
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f) playFile(f);
  else request(e.dataTransfer?.getData('text') ?? '');
});
addEventListener('paste', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  request(e.clipboardData?.getData('text') ?? '');
});

const togglePause = (): void => {
  if (deck?.playing()) deck.pause();
  else deck?.play();
};
const nudge = (by: number): void => {
  offset = Math.round((offset + by) * 4) / 4;
  osd(`歌詞  LYRICS ${offset > 0 ? '+' : ''}${offset.toFixed(2)} s`);
};
el('.keys .pause').addEventListener('click', togglePause);
el('.keys .stop').addEventListener('click', () => idle());
el('.keys .early').addEventListener('click', () => nudge(0.25));
el('.keys .late').addEventListener('click', () => nudge(-0.25));
guide.addEventListener('input', () => file?.guide(Number(guide.value) / 100));
micKey.addEventListener('click', () => {
  if (mic) {
    mic.stop();
    mic = null;
    micKey.classList.remove('on');
    return;
  }
  openMic().then(
    (m) => {
      mic = m;
      micKey.classList.add('on');
    },
    () => osd('マイクが使えません  NO MICROPHONE'),
  );
});
addEventListener('keydown', (e) => {
  if (e.key !== ' ' || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  togglePause();
});

const city = el<HTMLCanvasElement>('.city');
function layout(): void {
  el('.lights').innerHTML = skyline(city);
  view.refit();
}
addEventListener('resize', layout);
layout();
void document.fonts.ready.then(() => view.refit());

let last = 0;
let turn = 0;
function frame(ms: number): void {
  const now = ms / 1000;
  const dt = Math.min(0.1, now - last);
  last = now;
  const playing = deck?.playing() ?? false;
  let push = 0;
  if (deck) {
    const t = pin ?? deck.time() + offset;
    view.frame(t);
    const d = deck.duration();
    prog.style.transform = `scaleX(${d ? Math.min(1, deck.time() / d) : 0})`;
    if (file) {
      push = Math.min(1, file.level() * 3);
      const m = file.picture() ? 'video' : 'sound';
      if (mode() !== m) setMode(m);
      // A recording with the same sound left and right has nothing to cut: it would go silent.
      if (playing && !measured) {
        const w = file.width();
        if (file.time() > 4) {
          measured = true;
          if (w < 0.04) {
            file.guide(1);
            guide.value = '100';
            guide.disabled = true;
            osd('モノラル音源  MONO RECORDING, THE VOICE STAYS');
          }
        }
      }
    }
    if (mic && playing && song?.lines.some((l) => t >= l.t && t < l.end)) {
      sung += dt;
      if (mic.level() > Math.max(0.015, floor * 2.5)) heard += dt;
    }
  } else if (mode() === 'idle') view.frame(pin ?? (now - idleAt) % 13);
  if (mic) {
    const lv = mic.level();
    floor += (lv - floor) * (lv < floor ? 0.2 : 0.0005);
    micKey.style.setProperty('--lv', String(Math.min(1, lv * 8)));
  }
  if (mode() !== 'video') film(now);
  turn += dt * (playing ? 0.45 : 0.1);
  ball(turn, push);
  requestAnimationFrame(frame);
}
idle();
requestAnimationFrame(frame);

// For testing from the console.
Object.assign(window, {
  __k: {
    video: (link: string) => request(link),
    file: playFile,
    /** Holds the lyrics at one moment of the song, or lets them run again. */
    pin: (t: number | null) => (pin = t),
    state: () => ({
      mode: mode(),
      deck: deck?.kind,
      playing: deck?.playing(),
      t: deck?.time(),
      duration: deck?.duration(),
      offset,
      record: song?.hit.id,
      title: song?.hit.title,
      wordSync: song?.hit.wordSync,
      lines: song?.lines.length,
      rows: [...app.querySelectorAll('.row')].map((r) => r.querySelector('.over')?.textContent ?? ''),
      card: el('.card').dataset.kind,
      osd: osdEl.textContent,
      level: file?.level(),
      mic: mic !== null,
      sung,
      heard,
      score,
    }),
  },
});
