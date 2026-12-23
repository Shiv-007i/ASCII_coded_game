import '@fontsource/m-plus-1-code/700.css';

// The front page: letters fall like rain and gather into the kanji 影 (shadow) while the world loads.
// When everything is ready the real game breathes behind it, and one sword cut opens the way in.
const root = document.getElementById('intro'), canvas = document.getElementById('title'), g = canvas.getContext('2d');
const line = document.getElementById('intro-line'), begin = document.getElementById('begin');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '"M PLUS 1 Code", "Yu Gothic", "MS Gothic", monospace', LETTERS = 'アカサタナハマヤラワイキシチニヒミリ影風火花月刀侍夢+=-/\\|<>*#%&KAGE0123456789';
const INK = ['#fff3d8', '#ffd38a', '#f0a03c', '#c4551f'];
const TAU = Math.PI * 2;

let W = 0, H = 0, D = 1, cell = 12, seats = [], drops = [], petals = [], stamps = [];
let progress = 0, shown = 0, ready = null, cut = 0, start = performance.now(), last = start;

// Every letter in every colour, drawn once: stamping pictures is far cheaper than setting text each frame.
function carve() {
  const s = Math.ceil(cell * D * 1.25);
  stamps = INK.map((color) => [...LETTERS].map((ch) => {
    const c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'); x.font = `700 ${cell * D}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.fillText(ch, s / 2, s / 2);
    return c;
  }));
}

// On wide screens the title stands on the left, and the samurai kneels on the right.
const middle = () => W * (W > 900 ? 0.31 : 0.5);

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

function paint(t, dt) {
  const x = g; x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H);
  const cx = middle(), cy = H * 0.37, size = Math.min(W * 0.8, H * 0.6);
  // The sun climbs with the progress and stands behind the kanji.
  const R = size * 0.46, sy = cy + (1 - shown) * size * 0.55, veil = ready ? 0.62 : 1;
  const halo = x.createRadialGradient(cx, sy, R * 0.6, cx, sy, R * 2.3); halo.addColorStop(0, `rgba(214,62,26,${0.42 * shown * veil})`); halo.addColorStop(1, 'rgba(214,62,26,0)');
  x.fillStyle = halo; x.fillRect(0, 0, W, H);
  x.globalAlpha = (0.25 + 0.75 * shown) * veil; const disc = x.createLinearGradient(0, sy - R, 0, sy + R); disc.addColorStop(0, '#e2451f'); disc.addColorStop(1, '#7d1712'); x.fillStyle = disc; x.beginPath(); x.arc(cx, sy, R, 0, TAU); x.fill(); x.globalAlpha = 1;

  const put = (tone, ch, px, py, a = 1, scale = 1) => { if (a <= 0.01) return; const s = stamps[tone][ch], w = (s.width / D) * scale; x.globalAlpha = Math.min(1, a); x.drawImage(s, px - w / 2, py - w / 2, w, w); };
  // Rain of letters, thinning out once the word stands.
  const rain = ready ? Math.max(0, 1 - (t - ready) / 1500) : 1;
  for (const d of drops) {
    d.y += d.v * dt; if (d.y > H + 200) { d.y = -Math.random() * 300; d.x = Math.round(Math.random() * W / cell) * cell; }
    for (let i = 0; i < d.n; i++) put(i ? 3 : 1, (d.seed * 7 + i * 3 + (t / 160 | 0)) % LETTERS.length | 0, d.x, d.y - i * cell, (1 - i / d.n) * 0.5 * rain);
  }
  // Each letter drops into its seat, flares, then glows quietly. Wind runs through them in waves.
  for (const s of seats) {
    if (s.at > shown) break;
    s.born ||= t;
    const q = calm ? 1 : Math.min(1, (t - s.born) / (420 * s.fall)), e = q * q, y = s.y - (1 - e) * H * 0.5 * s.fall, wave = Math.sin(s.x * 0.012 + s.y * 0.006 - t * 0.0021), flare = Math.max(0, 1 - (t - s.born - 420 * s.fall) / 500);
    if (!calm && Math.random() < 0.002) s.ch = Math.random() * LETTERS.length | 0;
    put(flare > 0.4 || wave > 0.72 ? 0 : s.seed > 0.45 ? 1 : 2, s.ch, s.x + (q === 1 && !calm ? Math.max(0, wave - 0.6) * 3 : 0), y, q < 1 ? 0.35 + q * 0.5 : 0.8 + 0.2 * wave, 1 + flare * 0.5);
  }
  x.globalAlpha = 1;
  for (const p of petals) {
    p.x += (p.v + 20) * dt; p.y += p.v * 0.55 * dt; p.a += dt * 1.8; if (p.x > W + 20 || p.y > H + 20) { p.x = -20 - Math.random() * W * 0.5; p.y = Math.random() * H * 0.8; }
    x.save(); x.translate(p.x + Math.sin(p.a) * 12, p.y); x.rotate(p.a); x.scale(1, 0.45 + 0.4 * Math.sin(p.a * 1.7)); x.fillStyle = 'rgba(255,178,196,.85)'; x.beginPath(); x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, TAU); x.fill(); x.restore();
  }
  // Progress: one thin line of light.
  if (!ready) { x.fillStyle = 'rgba(243,230,207,.18)'; x.fillRect(cx - 120, H * 0.88, 240, 2); x.fillStyle = '#ffd38a'; x.fillRect(cx - 120, H * 0.88, 240 * shown, 2); }
}

// The cut: a line of light, a held breath, and the two halves slide apart along it.
let still = null;
function slice(t) {
  const u = (t - cut) / 1000, x = g; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height);
  const w = canvas.width, h = canvas.height, y0 = h * 0.72, y1 = h * 0.16, L = Math.hypot(w, y1 - y0), dx = w / L, dy = (y1 - y0) / L;
  const apart = Math.max(0, u - 0.24), slide = calm ? 0 : apart * apart * h * 1.9, fade = Math.max(0, 1 - apart / 0.75);
  for (const s of [-1, 1]) {
    x.save(); x.globalAlpha = fade; x.translate(dx * slide * s + dy * slide * 0.35 * -s, dy * slide * s + dx * slide * 0.35 * s);
    x.beginPath(); x.moveTo(-w, y0 - (y1 - y0)); x.lineTo(w * 2, y1 + (y1 - y0)); x.lineTo(w * 2, s > 0 ? h * 3 : -h * 2); x.lineTo(-w, s > 0 ? h * 3 : -h * 2); x.clip();
    x.drawImage(still, 0, 0); x.restore();
  }
  const run = Math.min(1, u / 0.09), glow = Math.max(0, 1 - Math.max(0, u - 0.12) / 0.45);
  if (glow > 0) { // tapering stroke of white light
    const ex = w * run, ey = y0 + (y1 - y0) * run;
    for (const [k, c] of [[26, 'rgba(255,130,60,.25)'], [11, 'rgba(255,210,150,.6)'], [4, '#fff']]) { const T = k * D * glow; x.fillStyle = c; x.beginPath(); x.moveTo(0, y0); x.lineTo(ex * 0.5 - dy * T * 0.5, ey * 0.5 + y0 * 0.5 + dx * T * 0.5); x.lineTo(ex, ey); x.lineTo(ex * 0.5 + dy * T * 0.5, ey * 0.5 + y0 * 0.5 - dx * T * 0.5); x.fill(); }
  }
  return apart < 0.78;
}

function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (cut) { if (slice(t)) requestAnimationFrame(frame); else root.remove(); return; }
  shown += (progress - shown) * (1 - Math.exp(-dt * 5)); if (progress === 1 && shown > 0.995) shown = 1;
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
  root.classList.add('is-ready'); line.hidden = true; begin.hidden = false; begin.focus({ preventScroll: true });
  game.phone.then((links) => { if (links) { const box = document.getElementById('intro-phone'); box.innerHTML = links[0].qr; box.append('Scan to use your phone as the controller'); box.hidden = false; } });
  let gone = false;
  const enter = () => {
    if (gone) return; gone = true;
    removeEventListener('keydown', key); shown = 1; paint(performance.now(), 0);
    still = document.createElement('canvas'); still.width = canvas.width; still.height = canvas.height; still.getContext('2d').drawImage(canvas, 0, 0);
    removeEventListener('resize', layout);
    cut = performance.now(); root.classList.add('is-cut'); setTimeout(() => document.body.classList.remove('intro-on'), 1100); // panels wait for the cut to finish
    game.begin();
  };
  const key = (e) => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); enter(); } };
  addEventListener('keydown', key); root.addEventListener('click', enter);
  game.onButton = enter; // phone or gamepad
} catch (error) {
  console.error(error);
  line.textContent = 'KAGE could not start. Please try a recent Chrome, Edge, Firefox or Safari.';
}
