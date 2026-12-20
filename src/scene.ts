// What is drawn: the city behind the window, the mirror ball's light, and the film the machine plays behind the lyrics.

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ctx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const c = canvas.getContext('2d');
  if (!c) throw new Error('No 2D canvas');
  return c;
}

const SIGNS = ['カラオケ', 'ホテル', 'ビール', '喫茶', 'サウナ', '酒場', 'カメラ', 'ラーメン'];
const NEON = ['#ff4fa3', '#4fe3ff', '#ffd84f', '#ff6a4f', '#9d7bff'];

/**
 * The city at night, drawn once per size. Returns the things that move, as HTML to lay over it:
 * red lights on the tall roofs, and neon signs. Positions are in percent of the canvas.
 */
export function skyline(canvas: HTMLCanvasElement): string {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const c = ctx2d(canvas);
  c.scale(dpr, dpr);
  const r = rng(20);
  let extra = '';

  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070818');
  sky.addColorStop(0.55, '#1a1440');
  sky.addColorStop(0.85, '#5a2a5e');
  sky.addColorStop(1, '#a8506a');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);

  // Three rows of buildings, far to near. Sizes are in parts of the height, so the city keeps its shape on any screen.
  const rows = [
    { top: 0.5, vary: 0.22, w: 0.07, wall: '#231d4d', lit: 0.3, win: 0.006 },
    { top: 0.38, vary: 0.3, w: 0.1, wall: '#161336', lit: 0.36, win: 0.008 },
    { top: 0.52, vary: 0.34, w: 0.15, wall: '#0b0a1f', lit: 0.42, win: 0.011 },
  ];
  rows.forEach((row, depth) => {
    let x = -r() * row.w * H;
    while (x < W) {
      const bw = (0.55 + r() * 0.9) * row.w * H;
      const top = (row.top + r() * row.vary) * H;
      c.fillStyle = row.wall;
      c.fillRect(x, top, bw + 1, H - top);
      const s = row.win * H;
      const warm = r() < 0.7;
      const floorLit = row.lit * (0.5 + r());
      for (let y = top + s * 1.6; y < H - s; y += s * 2.3) {
        // Whole floors go dark together, as offices do.
        if (r() > floorLit + 0.35) continue;
        for (let wx = x + s * 1.2; wx < x + bw - s * 1.6; wx += s * 1.9) {
          if (r() > row.lit + 0.25) continue;
          const a = 0.35 + r() * 0.65;
          c.fillStyle = warm ? `rgba(255, ${200 + Math.floor(r() * 40)}, 150, ${a})` : `rgba(170, 225, 255, ${a})`;
          c.fillRect(wx, y, s, s * 1.15);
        }
      }
      const px = ((x + bw / 2) / W) * 100;
      if (top < H * (depth === 2 ? 0.62 : 0.5) && px > 1 && px < 99) {
        extra += `<i class="beacon" style="left:${px.toFixed(2)}%;top:${((top / H) * 100).toFixed(2)}%;animation-delay:${(-r() * 3).toFixed(2)}s"></i>`;
      }
      if (depth > 0 && bw > row.w * H * 0.8 && r() < 0.45 && px > 3 && px < 97) {
        const word = SIGNS[Math.floor(r() * SIGNS.length)]!;
        const colour = NEON[Math.floor(r() * NEON.length)]!;
        const size = depth === 2 ? 2.6 : 1.7;
        extra += `<b class="sign" style="left:${px.toFixed(2)}%;top:${((top / H) * 100 + 3).toFixed(2)}%;--c:${colour};font-size:${size}vh;animation-delay:${(-r() * 9).toFixed(2)}s">${word}</b>`;
      }
      x += bw + (r() < 0.3 ? r() * 0.03 * H : 0);
    }
  });

  // Haze over the street, and the glow that the city throws up.
  const haze = c.createLinearGradient(0, H * 0.7, 0, H);
  haze.addColorStop(0, 'rgba(255, 110, 160, 0)');
  haze.addColorStop(1, 'rgba(255, 110, 160, 0.28)');
  c.fillStyle = haze;
  c.fillRect(0, H * 0.7, W, H * 0.3);
  return extra;
}

const SPOT = ['255, 90, 170', '90, 225, 255', '255, 255, 255', '255, 215, 100', '170, 130, 255'];

/** Spots of light from a mirror ball, crossing the room. `speed` is turns of the ball, `push` makes them swell. */
export function mirrorBall(canvas: HTMLCanvasElement): (turn: number, push: number) => void {
  const c = ctx2d(canvas);
  const r = rng(7);
  const spots = Array.from({ length: 46 }, () => ({ a: r() * Math.PI * 2, y: r(), size: 0.012 + r() * 0.02, colour: SPOT[Math.floor(r() * SPOT.length)]! }));
  return (turn, push) => {
    const W = Math.max(1, Math.round(canvas.clientWidth / 2));
    const H = Math.max(1, Math.round(canvas.clientHeight / 2));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (const s of spots) {
      const a = s.a + turn;
      const depth = Math.cos(a);
      if (depth < 0.05) continue;
      const x = (0.5 + Math.sin(a) * 0.62) * W;
      const y = (s.y + Math.sin(a * 2 + s.y * 9) * 0.03) * H;
      const rad = s.size * (1 + push * 0.8) * Math.max(W, H) * (0.6 + depth * 0.6);
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(${s.colour}, ${0.55 * depth})`);
      g.addColorStop(0.5, `rgba(${s.colour}, ${0.22 * depth})`);
      g.addColorStop(1, `rgba(${s.colour}, 0)`);
      c.fillStyle = g;
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  };
}

/** The film behind the lyrics when the song has no picture: a sun going down over the sea, slowly, for ever. */
export function backdrop(canvas: HTMLCanvasElement): (time: number) => void {
  const W = (canvas.width = 480);
  const H = (canvas.height = 372);
  const c = ctx2d(canvas);
  const r = rng(3);
  const horizon = H * 0.56;
  const isles = Array.from({ length: 5 }, (_, i) => ({ x: r() * 1.4 - 0.2, w: 0.12 + r() * 0.2, h: 0.02 + r() * 0.05, far: i % 2 }));
  const glints = Array.from({ length: 90 }, () => ({ y: r(), x: r() - 0.5, w: 0.3 + r(), ph: r() * 6.28, sp: 0.6 + r() * 1.6 }));
  const birds = Array.from({ length: 3 }, (_, i) => ({ y: 0.14 + i * 0.07 + r() * 0.04, sp: 0.012 + r() * 0.01, ph: r() }));
  return (time) => {
    const pan = Math.sin(time * 0.05) * 0.06;
    const sunX = W * (0.5 + pan * 0.5);
    const sunY = horizon - H * (0.03 + 0.03 * Math.sin(time * 0.03));
    const sky = c.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#2a1650');
    sky.addColorStop(0.5, '#a23c78');
    sky.addColorStop(0.85, '#f0764a');
    sky.addColorStop(1, '#ffc468');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, horizon);
    const glow = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.5);
    glow.addColorStop(0, 'rgba(255, 236, 170, 0.9)');
    glow.addColorStop(0.16, 'rgba(255, 200, 120, 0.55)');
    glow.addColorStop(1, 'rgba(255, 150, 90, 0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, W, horizon);
    c.fillStyle = '#fff3c4';
    c.beginPath();
    c.arc(sunX, sunY, H * 0.075, 0, Math.PI * 2);
    c.fill();
    // Clouds: long flat streaks that drift.
    for (let i = 0; i < 6; i++) {
      const y = horizon * (0.18 + i * 0.11);
      const x = ((i * 0.37 + time * 0.004 * (1 + i * 0.3)) % 1.6) - 0.3;
      c.fillStyle = `rgba(60, 20, 70, ${0.2 + i * 0.03})`;
      c.beginPath();
      c.ellipse(x * W, y, W * (0.16 + (i % 3) * 0.05), H * 0.012, 0, 0, Math.PI * 2);
      c.fill();
    }
    for (const b of birds) {
      const x = ((b.ph + time * b.sp) % 1.2) * W - W * 0.1;
      const flap = Math.sin(time * 5 + b.ph * 9) * 3;
      c.strokeStyle = 'rgba(40, 14, 50, 0.8)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x - 7, b.y * H - flap);
      c.quadraticCurveTo(x - 3, b.y * H - 2, x, b.y * H);
      c.quadraticCurveTo(x + 3, b.y * H - 2, x + 7, b.y * H - flap);
      c.stroke();
    }
    const sea = c.createLinearGradient(0, horizon, 0, H);
    sea.addColorStop(0, '#b04a5e');
    sea.addColorStop(0.25, '#5a2a66');
    sea.addColorStop(1, '#170f38');
    c.fillStyle = sea;
    c.fillRect(0, horizon, W, H - horizon);
    for (const isle of isles) {
      const x = (isle.x + pan * (isle.far ? 0.5 : 1.2)) * W;
      c.fillStyle = isle.far ? '#6a3160' : '#2c1640';
      c.beginPath();
      c.ellipse(x, horizon + 1, isle.w * W, isle.h * H, 0, Math.PI, 0);
      c.fill();
    }
    // The sun on the water: short bright strokes, wider towards the shore.
    for (const g of glints) {
      const y = horizon + g.y * g.y * (H - horizon);
      const spread = (0.02 + g.y * 0.22) * W;
      const a = (0.5 + 0.5 * Math.sin(time * g.sp + g.ph)) * (0.85 - g.y * 0.5);
      c.fillStyle = `rgba(255, 214, 150, ${a})`;
      c.fillRect(sunX + g.x * spread * 2 - (g.w * spread) / 4, y, (g.w * spread) / 2, 1 + g.y * 2.2);
    }
  };
}
