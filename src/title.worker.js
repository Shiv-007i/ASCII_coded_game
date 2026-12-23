// Draws the title page on its own thread. Building the world keeps the main thread busy for a second at a time,
// and an animation living there would freeze with it. It gets everything as finished pictures, so it needs no fonts.
const STAND = 1500, TAU = Math.PI * 2; // STAND: how long the finished title stays, in milliseconds
const middle = () => W / 2;
let canvas, g, W = 0, H = 0, D = 1, cell = 12, seats = [], drops = [], petals = [], sheet, name, stamp = 1, letters = 1, calm = false;
let progress = 0, shown = 0, ready = null, full = 0, gone = false, start = performance.now(), last = start;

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
  const put = (tone, ch, px, py, a = 1, scale = 1) => { if (a <= 0.01) return; const w = (stamp / D) * scale; x.globalAlpha = Math.min(1, a); x.drawImage(sheet, ch * stamp, tone * stamp, stamp, stamp, px - w / 2, py - w / 2, w, w); };
  // Rain of letters, thinning out once the word stands.
  const rain = ready ? Math.max(0, 1 - (t - ready) / 1500) : 1;
  for (const d of drops) {
    d.y += d.v * dt; if (d.y > H + 200) { d.y = -Math.random() * 300; d.x = Math.round(Math.random() * W / cell) * cell; }
    for (let i = 0; i < d.n; i++) put(inSun(d.x, d.y - i * cell) ? 4 : i ? 3 : 1, (d.seed * 7 + i * 3 + (t / 160 | 0)) % letters | 0, d.x, d.y - i * cell, (1 - i / d.n) * 0.4 * rain);
  }
  // Each letter drops into its seat and flares. In front of the sun the word turns black.
  const filled = Math.min(1, shown / 0.45);
  for (const s of bare ? [] : seats) {
    if (s.at > filled) break;
    s.born ||= t;
    const q = calm ? 1 : Math.min(1, (t - s.born) / (380 * s.fall)), y = s.y - (1 - q * q) * H * 0.5 * s.fall, wave = Math.sin(s.x * 0.012 + s.y * 0.006 - t * 0.0021), flare = Math.max(0, 1 - (t - s.born - 380 * s.fall) / 450);
    if (!calm && Math.random() < 0.002) s.ch = Math.random() * letters | 0;
    if (inSun(s.x, y)) { x.globalAlpha = 1; x.fillStyle = '#0a0609'; if (q === 1) x.fillRect(s.x - cell * 0.52, y - cell * 0.52, cell * 1.04, cell * 1.04); put(q === 1 ? (wave > 0.55 ? 2 : 3) : 4, s.ch, s.x, y, q === 1 ? 0.35 + 0.35 * Math.max(0, wave) : 1); }
    else put(flare > 0.4 || wave > 0.72 ? 0 : s.seed > 0.45 ? 1 : 2, s.ch, s.x, y, q < 1 ? 0.35 + q * 0.5 : 0.8 + 0.2 * wave, 1 + flare * 0.5);
  }
  x.globalAlpha = 1;
  // KAGE, drawn like four strokes of a blade: each letter wipes in from a slanted edge.
  const big = Math.min(W * 0.15, H * 0.145), by = H * 0.8;
  for (let i = 0; i < 4; i++) {
    const q = calm ? 1 : Math.min(1, Math.max(0, (t - start - 250 - i * 130) / 380)), e = 1 - (1 - q) ** 4, lx = cx + (i - 1.5) * big * 0.98; if (!q) continue;
    x.save(); x.beginPath(); x.moveTo(lx - big, by - big); x.lineTo(lx - big + big * 2.4 * e, by - big); x.lineTo(lx - big * 1.5 + big * 2.4 * e, by + big); x.lineTo(lx - big, by + big); x.clip();
    const tall = big * 1.4; x.drawImage(name, i * tall * D, 0, tall * D, tall * D, lx - tall / 2, by - tall / 2 + (1 - e) * big * 0.3, tall, tall); x.restore();
  }
  for (const p of petals) {
    p.x += (p.v + 20) * dt; p.y += p.v * 0.55 * dt; p.a += dt * 1.8; if (p.x > W + 20 || p.y > H + 20) { p.x = -20 - Math.random() * W * 0.5; p.y = Math.random() * H * 0.8; }
    x.save(); x.globalAlpha = up; x.translate(p.x + Math.sin(p.a) * 12, p.y); x.rotate(p.a); x.scale(1, 0.45 + 0.4 * Math.sin(p.a * 1.7)); x.fillStyle = 'rgba(255,196,208,.9)'; x.beginPath(); x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, TAU); x.fill(); x.restore();
  }
  if (!ready) { x.fillStyle = 'rgba(243,230,207,.18)'; x.fillRect(cx - 120, H * 0.955, 240, 2); x.fillStyle = '#ffd38a'; x.fillRect(cx - 120, H * 0.955, 240 * shown, 2); }
}


function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (gone) return;
  shown += Math.min((progress - shown) * (1 - Math.exp(-dt * 5)), dt * 0.42); // even on a fast computer the sun takes its time
  if (progress === 1 && shown > 0.995) shown = 1;
  if (ready && shown === 1) { full ||= t; if (t - full > STAND) return finish(); }
  paint(t, dt);
  requestAnimationFrame(frame);
}

// Hands the finished page over, once with and once without its kanji. The opening goes on from exactly here.
async function finish() {
  if (gone) return; gone = true; shown = 1;
  const t = performance.now(), keep = () => createImageBitmap(canvas, { imageOrientation: 'flipY' });
  paint(t, 0, true); const bare = keep(); paint(t, 0); const poster = keep();
  const both = await Promise.all([poster, bare]); postMessage(both, both);
}

onmessage = ({ data }) => {
  if (data.canvas) { canvas = data.canvas; g = canvas.getContext('2d'); }
  if (data.page) { // a new size
    const born = new Map(seats.map((s, i) => [i, s.born]));
    ({ W, H, D, cell, seats, drops, petals, sheet, name, stamp, letters, calm } = data.page); canvas.width = W * D; canvas.height = H * D;
    seats.forEach((s, i) => { s.born = born.get(i) ?? 0; });
    if (!born.size) { start = last = performance.now(); requestAnimationFrame(frame); }
  }
  if (data.progress) progress = Math.max(progress, data.progress);
  if (data.ready) { progress = 1; ready = performance.now(); }
  if (data.finish) finish();
};
