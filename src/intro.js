import '@fontsource/m-plus-1-code/700.css';

// The front page: letters fall like rain and gather into the kanji 影 (shadow) while the world loads.
// As it loads a red sun rises behind the word. What happens after the button is in opening.js.
const root = document.getElementById('intro'), canvas = document.getElementById('title'), g = canvas.getContext('2d');
const line = document.getElementById('intro-line'), begin = document.getElementById('begin');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '"M PLUS 1 Code", "Yu Gothic", "MS Gothic", monospace', LETTERS = 'アカサタナハマヤラワイキシチニヒミリ影風火花月刀侍夢+=-/\\|<>*#%&KAGE0123456789';
const INK = ['#fff3d8', '#ffd38a', '#f0a03c', '#c4551f', '#0a0609']; // the last one is for letters standing in front of the sun
const TAU = Math.PI * 2;

let W = 0, H = 0, D = 1, cell = 12, seats = [], drops = [], petals = [], stamps = [];
let progress = 0, shown = 0, ready = null, gone = false, start = performance.now(), last = start;

// Every letter in every colour, drawn once: stamping pictures is far cheaper than setting text each frame.
function carve() {
  const s = Math.ceil(cell * D * 1.25);
  stamps = INK.map((color) => [...LETTERS].map((ch) => {
    const c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'); x.font = `700 ${cell * D}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.fillText(ch, s / 2, s / 2);
    return c;
  }));
}

const middle = () => W / 2;

function layout() {
  D = Math.min(devicePixelRatio, 2); W = innerWidth; H = innerHeight;
  canvas.width = W * D; canvas.height = H * D;
  const size = Math.min(W * 0.8, H * 0.6), mid = middle();
  cell = Math.max(8, Math.round(size / 46));
  // Where does the kanji have ink? Those spots become seats for letters.
  const probe = document.createElement('canvas'), n = Math.round(size / cell); probe.width = probe.height = n * 6;
  const p = probe.getContext('2d', { willReadFrequently: true }); p.font = `700 ${n * 5.7}px ${FONT}`; p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillText('影', n * 3, n * 3.15);
  const data = p.getImageData(0, 0, n * 6, n * 6).data, x0 = mid - size / 2, y0 = H * 0.37 - size / 2;
  seats = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let ink = 0; for (let b = 0; b < 6; b++) for (let a = 0; a < 6; a++) ink += data[((j * 6 + b) * n * 6 + i * 6 + a) * 4 + 3] > 120;
    if (ink > 13) seats.push({ x: x0 + (i + 0.5) * cell, y: y0 + (j + 0.5) * cell, order: 0.75 * (1 - j / n) + 0.25 * Math.random(), ch: Math.random() * LETTERS.length | 0, fall: 0.5 + Math.random() * 0.7, seed: Math.random(), born: 0 });
  }
  // They fill from the bottom, like rain in a bowl.
  seats.sort((a, b) => a.order - b.order).forEach((s, i) => { s.at = i / seats.length; });
  drops = Array.from({ length: calm ? 0 : Math.round(W / cell / 1.6) }, () => ({ x: Math.round(Math.random() * W / cell) * cell, y: Math.random() * H * 1.4 - H * 0.4, v: 90 + Math.random() * 260, n: 4 + Math.random() * 12 | 0, seed: Math.random() * 99 }));
  petals = Array.from({ length: calm ? 0 : 46 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 3 + Math.random() * 6, a: Math.random() * TAU, v: 22 + Math.random() * 40 }));
  carve();
}

// bare: without the kanji, for the moment it scatters.
function paint(t, dt, bare = false) {
  const x = g; x.setTransform(D, 0, 0, D, 0, 0); x.globalAlpha = 1; x.fillStyle = '#060509'; x.fillRect(0, 0, W, H);
  const cx = middle(), cy = H * 0.37, size = Math.min(W * 0.8, H * 0.6), sun = Math.max(0, (shown - 0.18) / 0.82), up = 1 - (1 - sun) ** 3;
  // The sun waits below the edge and climbs with the progress, until it stands behind the whole word.
  const R = Math.min(W * 0.62, H * 0.47), sy = H * 0.47 + (1 - up) * (H * 0.62 + R);
  if (up > 0) {
    const halo = x.createRadialGradient(cx, sy, R * 0.8, cx, sy, R * 2); halo.addColorStop(0, 'rgba(230,50,20,.5)'); halo.addColorStop(1, 'rgba(230,50,20,0)'); x.fillStyle = halo; x.fillRect(0, 0, W, H);
    x.fillStyle = '#e2301a'; x.beginPath(); // a brushed edge, not a perfect circle
    for (let i = 0; i <= 360; i++) { const a = (i / 360) * TAU, q = R * (1 + 0.0022 * Math.sin(a * 13 + t * 0.0012) + 0.0012 * Math.sin(a * 41 - t * 0.002)); x.lineTo(cx + Math.cos(a) * q, sy + Math.sin(a) * q); }
    x.fill();
    x.save(); x.clip(); x.fillStyle = 'rgba(120,8,8,.35)'; // dark bands of mist across the lower half
    for (let i = 0; i < 9; i++) { const y = sy + R * (0.28 + i * 0.085), h = R * (0.008 + i * 0.0052); x.fillRect(cx - R, y + Math.sin(t * 0.0006 + i) * 3, R * 2, h); }
    x.restore();
    // Thin rings with ticks turn slowly around it, like the workings of a clock.
    x.strokeStyle = 'rgba(243,230,207,.5)'; x.lineWidth = 1;
    for (const [k, n, v] of [[1.09, 120, 0.00006], [1.17, 36, -0.0001]]) { x.globalAlpha = up * 0.7; x.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * v, l = i % 6 ? 5 : 13; x.moveTo(cx + Math.cos(a) * R * k, sy + Math.sin(a) * R * k); x.lineTo(cx + Math.cos(a) * (R * k + l), sy + Math.sin(a) * (R * k + l)); } x.stroke(); }
    x.globalAlpha = 1;
  }
  const inSun = (px, py) => up > 0 && (px - cx) ** 2 + (py - sy) ** 2 < R * R;
  const put = (tone, ch, px, py, a = 1, scale = 1) => { if (a <= 0.01) return; const s = stamps[tone][ch], w = (s.width / D) * scale; x.globalAlpha = Math.min(1, a); x.drawImage(s, px - w / 2, py - w / 2, w, w); };
  // Rain of letters, thinning out once the word stands.
  const rain = ready ? Math.max(0, 1 - (t - ready) / 1500) : 1;
  for (const d of drops) {
    d.y += d.v * dt; if (d.y > H + 200) { d.y = -Math.random() * 300; d.x = Math.round(Math.random() * W / cell) * cell; }
    for (let i = 0; i < d.n; i++) put(inSun(d.x, d.y - i * cell) ? 4 : i ? 3 : 1, (d.seed * 7 + i * 3 + (t / 160 | 0)) % LETTERS.length | 0, d.x, d.y - i * cell, (1 - i / d.n) * 0.4 * rain);
  }
  // Each letter drops into its seat and flares. In front of the sun the word turns black.
  const filled = Math.min(1, shown / 0.45);
  for (const s of bare ? [] : seats) {
    if (s.at > filled) break;
    s.born ||= t;
    const q = calm ? 1 : Math.min(1, (t - s.born) / (380 * s.fall)), y = s.y - (1 - q * q) * H * 0.5 * s.fall, wave = Math.sin(s.x * 0.012 + s.y * 0.006 - t * 0.0021), flare = Math.max(0, 1 - (t - s.born - 380 * s.fall) / 450);
    if (!calm && Math.random() < 0.002) s.ch = Math.random() * LETTERS.length | 0;
    if (inSun(s.x, y)) { x.globalAlpha = 1; x.fillStyle = '#0a0609'; if (q === 1) x.fillRect(s.x - cell * 0.52, y - cell * 0.52, cell * 1.04, cell * 1.04); put(q === 1 ? (wave > 0.55 ? 2 : 3) : 4, s.ch, s.x, y, q === 1 ? 0.35 + 0.35 * Math.max(0, wave) : 1); }
    else put(flare > 0.4 || wave > 0.72 ? 0 : s.seed > 0.45 ? 1 : 2, s.ch, s.x, y, q < 1 ? 0.35 + q * 0.5 : 0.8 + 0.2 * wave, 1 + flare * 0.5);
  }
  x.globalAlpha = 1;
  // KAGE, drawn like four strokes of a blade: each letter wipes in from a slanted edge.
  const big = Math.min(W * 0.15, H * 0.145), by = H * 0.8; x.font = `700 ${big}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  [...'KAGE'].forEach((ch, i) => {
    const q = calm ? 1 : Math.min(1, Math.max(0, (t - start - 250 - i * 130) / 380)), e = 1 - (1 - q) ** 4, lx = cx + (i - 1.5) * big * 0.98; if (!q) return;
    x.save(); x.beginPath(); x.moveTo(lx - big, by - big); x.lineTo(lx - big + big * 2.4 * e, by - big); x.lineTo(lx - big * 1.5 + big * 2.4 * e, by + big); x.lineTo(lx - big, by + big); x.clip();
    x.fillStyle = '#fbeed6'; x.fillText(ch, lx, by + (1 - e) * big * 0.3); x.restore();
  });
  for (const p of petals) {
    p.x += (p.v + 20) * dt; p.y += p.v * 0.55 * dt; p.a += dt * 1.8; if (p.x > W + 20 || p.y > H + 20) { p.x = -20 - Math.random() * W * 0.5; p.y = Math.random() * H * 0.8; }
    x.save(); x.globalAlpha = up; x.translate(p.x + Math.sin(p.a) * 12, p.y); x.rotate(p.a); x.scale(1, 0.45 + 0.4 * Math.sin(p.a * 1.7)); x.fillStyle = 'rgba(255,196,208,.9)'; x.beginPath(); x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, TAU); x.fill(); x.restore();
  }
  if (!ready) { x.fillStyle = 'rgba(243,230,207,.18)'; x.fillRect(cx - 120, H * 0.955, 240, 2); x.fillStyle = '#ffd38a'; x.fillRect(cx - 120, H * 0.955, 240 * shown, 2); }
}

function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (gone) return;
  if (ready && shown === 1 && begin.hidden) { line.hidden = true; begin.hidden = false; begin.focus({ preventScroll: true }); }
  shown += Math.min((progress - shown) * (1 - Math.exp(-dt * 5)), dt * 0.42); // even on a fast computer the sun takes its time
  if (progress === 1 && shown > 0.995) shown = 1;
  paint(t, dt);
  requestAnimationFrame(frame);
}

addEventListener('kage-loading', (e) => { progress = Math.max(progress, e.detail.done); if (e.detail.what) line.textContent = e.detail.what; });
await Promise.allSettled([document.fonts.load(`700 40px ${FONT}`, LETTERS)]);
layout(); addEventListener('resize', layout);
requestAnimationFrame(frame);

try {
  const { game } = await import('./main.js');
  progress = 1; ready = performance.now();
  game.phone.then((links) => { if (links) { const box = document.getElementById('intro-phone'); box.innerHTML = links[0].qr; box.append('Scan to use your phone as the controller'); box.hidden = false; } });
  const enter = () => {
    if (gone) return; gone = true;
    removeEventListener('keydown', key); removeEventListener('resize', layout);
    shown = 1; paint(performance.now(), 0, true);
    const bare = document.createElement('canvas'); bare.width = canvas.width; bare.height = canvas.height; bare.getContext('2d').drawImage(canvas, 0, 0);
    paint(performance.now(), 0);
    game.begin(canvas, bare);  // draws the same picture in 3D before this page is taken away
    root.remove();
    setTimeout(() => document.body.classList.remove('intro-on'), 3700); // the panels wait until he has landed
  };
  const key = (e) => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); enter(); } };
  addEventListener('keydown', key); root.addEventListener('click', enter);
  game.onButton = enter; // phone or gamepad
} catch (error) {
  console.error(error);
  line.textContent = 'KAGE could not start. Please try a recent Chrome, Edge, Firefox or Safari.';
}
