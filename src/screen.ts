// The lyrics on the television: two rows, the line being sung and the one after it, wiped as the song goes.
import type { Line, Song } from './lyrics';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** Scripts whose letters join up: these are wiped a word at a time. */
const JOINED = /[֐-ࣿऀ-෿฀-࿿]/;
/** A silence this long between two lines clears the screen and counts the singer back in. */
const PAUSE = 7;
const LEAD = 4;

interface Ch {
  over: HTMLElement;
  under: HTMLElement;
  t: number;
  end: number;
  p: number;
}

interface Built {
  el: HTMLElement;
  chars: Ch[];
}

interface Slot {
  row: 0 | 1;
  show: number;
  hide: number;
  /** First line after a pause. */
  lead: boolean;
}

function tag(name: string, cls: string, text = ''): HTMLElement {
  const el = document.createElement(name);
  el.className = cls;
  el.textContent = text;
  return el;
}

function build(line: Line): Built {
  const el = tag('div', 'ln');
  const under = tag('span', 'under');
  const over = tag('span', 'over');
  under.ariaHidden = 'true';
  const chars: Ch[] = [];
  for (const w of line.words) {
    const units = JOINED.test(w.text) ? [w.text] : [...graphemes.segment(w.text)].map((s) => s.segment);
    const solid = units.filter((u) => u.trim()).length || 1;
    const d = (w.end - w.t) / solid;
    let k = 0;
    for (const u of units) {
      const o = tag('span', 'c', u);
      const un = tag('span', 'c', u);
      over.append(o);
      under.append(un);
      if (!u.trim()) continue;
      chars.push({ over: o, under: un, t: w.t + k * d, end: w.t + (k + 1) * d, p: -1 });
      k++;
    }
  }
  el.append(under, over);
  return { el, chars };
}

function plan(lines: Line[]): Slot[] {
  const out: Slot[] = [];
  const last: [number, number] = [-1, -1];
  lines.forEach((l, k) => {
    const prev = lines[k - 1];
    const before = out[k - 1];
    const next = lines[k + 1];
    const lead = !prev || !before || l.t - prev.end > PAUSE;
    const row: 0 | 1 = lead || before.row === 1 ? 0 : 1;
    const hide = !next || next.t - l.end > PAUSE ? l.end + 1.5 : next.t + 0.3;
    let show = lead ? l.t - LEAD : before.lead ? before.show : prev.t + 0.3;
    const same = out[last[row]];
    if (same) show = Math.max(show, same.hide);
    out.push({ row, show, hide, lead });
    last[row] = k;
  });
  return out;
}

export interface LyricsView {
  /** A new song, or none. The card with title and artist shows while nothing is being sung. */
  load(song: Song | null, title: string, artist: string): void;
  frame(t: number): void;
  /** Call after the screen changes size. */
  refit(): void;
}

export function lyricsView(band: HTMLElement): LyricsView {
  band.innerHTML = `<div class="card"><b></b><i></i></div><div class="dots"><s></s><s></s><s></s><s></s></div><div class="row r0"></div><div class="row r1"></div>`;
  const card = band.querySelector<HTMLElement>('.card')!;
  const cardTitle = card.querySelector('b')!;
  const cardArtist = card.querySelector('i')!;
  const dots = band.querySelector<HTMLElement>('.dots')!;
  const rows = [band.querySelector<HTMLElement>('.r0')!, band.querySelector<HTMLElement>('.r1')!] as const;
  let lines: Line[] = [];
  let slots: Slot[] = [];
  let built: (Built | undefined)[] = [];
  let title = '';
  let artist = '';
  const mounted: [number, number] = [-1, -1];

  function fit(row: HTMLElement, el: HTMLElement): void {
    el.style.fontSize = '';
    el.style.transform = '';
    const avail = row.clientWidth;
    const w = el.offsetWidth;
    if (w <= avail || avail === 0) return;
    const s = Math.max(avail / w, 0.62);
    el.style.fontSize = `${s}em`;
    // Longer than that: squeezed sideways, as the machines do.
    const q = avail / (w * s);
    if (q < 1) el.style.transform = `scaleX(${q})`;
  }

  function mount(r: 0 | 1, k: number): void {
    mounted[r] = k;
    const row = rows[r];
    if (k < 0) {
      row.replaceChildren();
      return;
    }
    const b = (built[k] ??= build(lines[k]!));
    for (const c of b.chars) c.p = -1;
    row.replaceChildren(b.el);
    fit(row, b.el);
  }

  function paint(b: Built, t: number): void {
    for (const c of b.chars) {
      const p = Math.round(Math.min(1, Math.max(0, (t - c.t) / (c.end - c.t))) * 50) / 50;
      if (p === c.p) continue;
      c.p = p;
      c.over.style.setProperty('--p', `${p * 100}%`);
      c.under.classList.toggle('on', p >= 0.5);
    }
  }

  function setCard(a: string, b: string, kind: string): void {
    if (cardTitle.textContent !== a) cardTitle.textContent = a;
    if (cardArtist.textContent !== b) cardArtist.textContent = b;
    card.dataset.kind = kind;
  }

  return {
    load(song, t, a) {
      lines = song?.lines ?? [];
      slots = plan(lines);
      built = [];
      title = t;
      artist = a;
      mount(0, -1);
      mount(1, -1);
    },
    frame(t) {
      const want: [number, number] = [-1, -1];
      let count = 0;
      for (let k = 0; k < slots.length; k++) {
        const s = slots[k]!;
        if (t < s.show || t >= s.hide) continue;
        if (want[s.row] < 0) want[s.row] = k;
        const start = lines[k]!.t;
        if (s.lead && t < start && start >= 2) count = Math.ceil(Math.min(start - t, LEAD));
      }
      for (const r of [0, 1] as const) {
        if (want[r] !== mounted[r]) mount(r, want[r]);
        const b = built[mounted[r]];
        if (b) paint(b, t);
      }
      dots.dataset.n = String(count);
      const first = lines[0];
      const last = lines[lines.length - 1];
      if (want[0] >= 0 || want[1] >= 0) card.dataset.kind = '';
      else if (!first || t < first.t) setCard(title, artist, title ? 'title' : '');
      else if (last && t < last.t) setCard('間奏', '', 'break');
      else card.dataset.kind = '';
    },
    refit() {
      for (const r of [0, 1] as const) {
        const el = rows[r].firstElementChild;
        if (el instanceof HTMLElement) fit(rows[r], el);
      }
    },
  };
}
