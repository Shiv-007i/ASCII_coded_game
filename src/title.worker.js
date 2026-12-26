// Draws the title page on its own thread. Building the world keeps the main thread busy for a second at a time,
// and an animation living there would freeze with it. It gets everything as finished pictures, so it needs no fonts.
const STAND = 1900, TAU = Math.PI * 2; // STAND: how long the finished title stays, in milliseconds
const middle = () => W / 2;
let canvas, g, W = 0, H = 0, D = 1, cell = 12, seats = [], drops = [], petals = [], sheet, name, stamp = 1, letters = 1, calm = false;
let progress = 0, shown = 0, ready = null, full = 0, gone = false, struck = 0, start = performance.now(), last = start;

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
    const q = calm ? 1 : !struck ? 0 : Math.min(1, Math.max(0, (t - struck - 60 - i * 70) / 260)), e = 1 - (1 - q) ** 4, lx = cx + (i - 1.5) * big * 0.98; if (!q) continue;
    x.save(); x.beginPath(); x.moveTo(lx - big, by - big); x.lineTo(lx - big + big * 2.4 * e, by - big); x.lineTo(lx - big * 1.5 + big * 2.4 * e, by + big); x.lineTo(lx - big, by + big); x.clip();
    const tall = big * 1.4; x.drawImage(name, i * tall * D, 0, tall * D, tall * D, lx - tall / 2, by - tall / 2 + (1 - e) * big * 0.3, tall, tall); x.restore();
  }
  for (const p of petals) {
    p.x += (p.v + 20) * dt; p.y += p.v * 0.55 * dt; p.a += dt * 1.8; if (p.x > W + 20 || p.y > H + 20) { p.x = -20 - Math.random() * W * 0.5; p.y = Math.random() * H * 0.8; }
    x.save(); x.globalAlpha = up; x.translate(p.x + Math.sin(p.a) * 12, p.y); x.rotate(p.a); x.scale(1, 0.45 + 0.4 * Math.sin(p.a * 1.7)); x.fillStyle = 'rgba(255,196,208,.9)'; x.beginPath(); x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, TAU); x.fill(); x.restore();
  }
  if (!ready) { x.fillStyle = 'rgba(243,230,207,.18)'; x.fillRect(cx - 120, H * 0.955, 240, 2); x.fillStyle = '#ffd38a'; x.fillRect(cx - 120, H * 0.955, 240 * shown, 2); }
}


// ---- the fight in front of the sun ----
// Kage and Yuki are shadows here. With every piece of the world that is ready one of them dashes through and cuts the picture;
// when all is ready both charge, and where they meet the name bursts out.
const HUES = ['255,84,40', '110,176,255'], BEATS = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9], ANGLES = [-0.42, 0.3, -0.16, 0.62, -0.7, 0.12];
let dashes = [], cuts = [], sparks = [], beat = 0, wave = 0;
// One shadow, a man high, in a deep lunge to the right. t: for the cloth. Everything is measured in his height.
function shadow(x, px, py, size, way, who, t, alpha, ghost) {
  const rgb = HUES[who], sway = (a, k) => Math.sin(t * 0.016 + a) * k; x.save(); x.translate(px, py); x.scale(size * way, size); x.globalAlpha = alpha; x.lineJoin = x.lineCap = 'round';
  // Every part goes into one outline: first all edges, then all insides, so that only the rim of the whole shadow glows.
  const parts = [], soft = (points) => { const p = new Path2D(), n = points.length, half = (i) => [(points[i % n][0] + points[(i + 1) % n][0]) / 2, (points[i % n][1] + points[(i + 1) % n][1]) / 2]; p.moveTo(...half(0)); for (let i = 1; i <= n; i++) p.quadraticCurveTo(...points[i % n], ...half(i)); parts.push(p); };
  for (const [y, long, k] of [[-0.86, 1.15, 0], [-0.82, 0.92, 1.7]]) { // the ends of the scarf stream behind him
    x.fillStyle = `rgba(${rgb},${ghost ? 0.5 : 0.92})`; x.beginPath(); x.moveTo(0.16, y - 0.03); x.bezierCurveTo(-long * 0.3, y - 0.1 + sway(k, 0.05), -long * 0.6, y + 0.06 + sway(k + 1.3, 0.08), -long, y - 0.05 + sway(k + 2.4, 0.12)); x.bezierCurveTo(-long * 0.6, y + 0.14 + sway(k + 1.3, 0.08), -long * 0.3, y + 0.01 + sway(k, 0.05), 0.14, y + 0.05); x.fill();
  }
  const hem = (i) => [-0.74 + i * 0.045 + (i % 2) * 0.1, -0.66 + i * 0.055 + sway(2.2 + i * 0.25, 0.07)], cape = new Path2D(); // torn at the end
  cape.moveTo(0.2, -0.88); cape.bezierCurveTo(-0.15, -0.92 + sway(0.5, 0.03), -0.42, -0.76 + sway(1.4, 0.06), ...hem(0)); for (let i = 1; i < 7; i++) cape.lineTo(...hem(i)); cape.quadraticCurveTo(-0.22, -0.44, 0.04, -0.46); cape.closePath(); parts.push(cape);
  soft([[-0.16, -0.56], [0.12, -0.56], [0.36, -0.44], [0.46, -0.3], [0.4, -0.15], [0.3, -0.13], [0.24, -0.24], [0.04, -0.27], [-0.16, -0.16], [-0.36, -0.06], [-0.46, -0.14], [-0.4, -0.3], [-0.28, -0.46]]); // wide trousers
  soft([[0.3, -0.2], [0.42, -0.2], [0.41, -0.05], [0.54, -0.03], [0.52, 0.01], [0.28, 0.01]]); soft([[-0.36, -0.14], [-0.46, -0.2], [-0.62, -0.06], [-0.66, 0], [-0.56, 0.03], [-0.42, -0.04]]); // shins and feet
  soft([[-0.14, -0.48], [0.12, -0.46], [0.26, -0.62], [0.36, -0.8], [0.26, -0.95], [0.02, -0.92], [-0.1, -0.72]]); // chest
  soft([[0.16, -0.88], [0.32, -0.84], [0.42, -0.72], [0.5, -0.69], [0.49, -0.62], [0.36, -0.62], [0.16, -0.7]]); soft([[0.16, -0.99], [0.34, -0.99], [0.35, -0.87], [0.25, -0.82], [0.15, -0.86]]); // arm, head
  const hat = new Path2D(); hat.moveTo(-0.07, -0.88); hat.quadraticCurveTo(0.18, -1.02, 0.27, -1.12); hat.quadraticCurveTo(0.36, -1, 0.53, -0.86); hat.quadraticCurveTo(0.26, -0.93, -0.07, -0.88); hat.closePath(); parts.push(hat);
  x.fillStyle = ghost ? `rgba(${rgb},.5)` : '#070509'; if (!ghost) { x.strokeStyle = `rgba(${rgb},.28)`; x.lineWidth = 0.05; for (const p of parts) x.stroke(p); x.strokeStyle = `rgb(${rgb})`; x.lineWidth = 0.018; for (const p of parts) x.stroke(p); } for (const p of parts) x.fill(p);
  x.strokeStyle = ghost ? `rgba(${rgb},.5)` : '#fff6e4'; x.lineWidth = 0.016; x.beginPath(); x.moveTo(0.47, -0.66); x.quadraticCurveTo(0.82, -0.69, 1.14, -0.84); x.stroke(); // blade
  if (!ghost) { x.fillStyle = `rgb(${who ? '225,242,255' : '255,214,120'})`; x.beginPath(); x.moveTo(0.27, -0.925); x.lineTo(0.335, -0.905); x.lineTo(0.28, -0.905); x.fill(); } // eyes
  x.restore();
}
function cut(t, cx, cy, angle, who, strong = 1) {
  cuts.push({ t, cx, cy, angle, who, strong }); for (let i = 0; i < 26 * strong; i++) { const a = angle + (Math.random() - 0.5) * 0.9 + (Math.random() < 0.5 ? Math.PI : 0), v = (0.25 + Math.random() ** 2 * 1.5) * H; sparks.push({ x: cx, y: cy, u: Math.cos(a) * v, v: Math.sin(a) * v - H * 0.12, t, life: 350 + Math.random() * 650, who }); }
}
function fight(t, dt) {
  if (calm) return; const x = g, size = H * 0.36, ground = H * 0.7, cx = middle(), mid = ground - size * 0.62;
  while (beat < BEATS.length && shown > BEATS[beat]) { dashes.push({ t, who: beat % 2, way: beat % 2 ? -1 : 1, angle: ANGLES[beat], long: 620, y: ground + (beat % 3 - 1) * H * 0.045, size: size * (1 + (beat % 3) * 0.12) }); beat++; }
  if (full && !wave) { wave = t; dashes.push({ t, who: 0, way: 1, last: true, long: 420, y: ground, size: size * 1.1 }, { t, who: 1, way: -1, last: true, long: 420, y: ground, size: size * 1.1 }); }
  x.setTransform(D, 0, 0, D, 0, 0);
  for (const d of dashes) {
    // He rushes in, almost hangs in front of the sun, and is gone. In the last charge both stop where the blades meet.
    const where = (time) => { const p = (time - d.t) / d.long; if (d.last) return cx - d.way * (W * 0.75 * (1 - Math.min(1, p) ** 0.55) + d.size * 0.62); const u = p * 2 - 1; return cx + d.way * Math.sign(u) * Math.abs(u) ** 2.1 * W * 0.85; };
    const age = t - d.t, fast = Math.abs(where(t) - where(t - 16)) / W; if (!d.last && age > d.long + 200) { d.done = true; continue; }
    const fade = d.last ? 1 - Math.min(1, Math.max(0, age - d.long - 420) / 260) : 1; if (fade <= 0) { d.done = true; continue; }
    x.strokeStyle = `rgba(${HUES[d.who]},.5)`; for (let i = 0; i < 14; i++) { const y = d.y - d.size * (0.05 + i * 0.075), l = fast * W * (2 + (i * 7) % 5), tail = where(t) - d.way * d.size * (0.3 + (i * 3 % 4) * 0.16); x.globalAlpha = Math.min(0.7, fast * 9) * fade; x.lineWidth = 0.6 + (i % 3) * 0.7; x.beginPath(); x.moveTo(tail, y); x.lineTo(tail - d.way * l, y); x.stroke(); }
    for (let i = 5; i > 0; i--) shadow(x, where(t - i * 26), d.y, d.size, d.way, d.who, t - i * 26, (0.34 - i * 0.05) * Math.min(1, fast * 14) * fade, true);
    shadow(x, where(t), d.y, d.size, d.way, d.who, t, fade, false);
    if (!d.hit && age > d.long * (d.last ? 0.92 : 0.5)) { d.hit = true; if (!d.last) cut(t, cx + (Math.random() - 0.5) * W * 0.12, mid, d.angle * d.way, d.who); else if (!d.who) { cut(t, cx, mid, -0.62, 0, 2); cut(t + 60, cx, mid, 0.62, 1, 2); struck = t; } }
  }
  dashes = dashes.filter((d) => !d.done);
  // The picture itself is cut: one half slips along the stroke and snaps back.
  for (const c of cuts) {
    const age = t - c.t, slip = age < 0 ? 0 : Math.max(0, 1 - age / 260) ** 2 * H * 0.05 * c.strong; if (slip < 0.5) continue; const far = W + H, ux = Math.cos(c.angle), uy = Math.sin(c.angle);
    x.save(); x.globalAlpha = 1; x.beginPath(); x.moveTo(c.cx - ux * far, c.cy - uy * far); x.lineTo(c.cx + ux * far, c.cy + uy * far); x.lineTo(c.cx + ux * far - uy * far, c.cy + uy * far + ux * far); x.lineTo(c.cx - ux * far - uy * far, c.cy - uy * far + ux * far); x.closePath(); x.clip(); x.drawImage(canvas, 0, 0, canvas.width, canvas.height, ux * slip, uy * slip, W, H); x.restore();
  }
  x.globalCompositeOperation = 'lighter';
  for (const c of cuts) {
    const age = t - c.t; if (age < 0) continue; const run = Math.min(1, age / 80), go = Math.max(0, (age - 110) / 420), far = W * 0.62, thick = H * 0.03 * c.strong * (1 - go) ** 2; x.save(); x.translate(c.cx, c.cy); x.rotate(c.angle);
    const a = -far + far * 2 * go * 0.9, b = -far + far * 2 * run, blade = (k) => { x.beginPath(); x.moveTo(a, 0); x.quadraticCurveTo((a + b) / 2, -H * 0.05 - thick * k, b, 0); x.quadraticCurveTo((a + b) / 2, -H * 0.05 + thick * k, a, 0); x.fill(); };
    if (go < 1) { x.globalAlpha = 0.55; x.fillStyle = `rgb(${HUES[c.who]})`; blade(2.6); x.globalAlpha = 1; x.fillStyle = '#fffaf0'; blade(1); }
    const scar = Math.max(0, 1 - age / 1500); x.globalAlpha = scar * 0.8; x.strokeStyle = `rgb(${HUES[c.who]})`; x.lineWidth = 1 + scar * 1.6; x.beginPath(); x.moveTo(-far * 1.2, 0); x.quadraticCurveTo(0, -H * 0.05, far * 1.2 * run, 0); x.stroke(); x.restore(); // a burning scar stays for a while
  }
  cuts = cuts.filter((c) => t - c.t < 1500);
  for (const s of sparks) { const k = 1 - (t - s.t) / s.life; if (k <= 0) continue; s.v += H * 1.5 * dt; s.x += s.u * dt; s.y += s.v * dt; x.globalAlpha = k; x.strokeStyle = `rgb(${HUES[s.who]})`; x.lineWidth = 0.8 + k * 1.6; x.beginPath(); x.moveTo(s.x, s.y); x.lineTo(s.x - s.u * 0.028, s.y - s.v * 0.028); x.stroke(); }
  sparks = sparks.filter((s) => t - s.t < s.life);
  if (struck) { const age = t - struck, q = Math.min(1, age / 620), r = (1 - (1 - q) ** 3) * W * 0.75; if (q < 1) { x.globalAlpha = (1 - q) * 0.9; x.strokeStyle = '#ffe9c8'; x.lineWidth = 2 + (1 - q) * H * 0.03; x.beginPath(); x.ellipse(cx, mid, r, r, 0, 0, TAU); x.stroke(); } const flash = Math.max(0, 1 - age / 170); if (flash) { x.globalAlpha = flash * 0.6; x.fillStyle = '#fff3e0'; x.fillRect(0, 0, W, H); } } // one soft flash, not a flicker
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
}

function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (gone) return;
  shown += Math.min((progress - shown) * (1 - Math.exp(-dt * 5)), dt * 0.42); // even on a fast computer the sun takes its time
  if (progress === 1 && shown > 0.995) shown = 1;
  if (ready && shown === 1) { full ||= t; if (t - full > STAND) return finish(); }
  paint(t, dt); fight(t, dt);
  requestAnimationFrame(frame);
}

// Hands the finished page over, once with and once without its kanji. The opening goes on from exactly here.
async function finish() {
  if (gone) return; gone = true; shown = 1; struck = -1e9;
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
