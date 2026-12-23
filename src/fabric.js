import * as THREE from 'three';

// Patterns for his clothes, painted in code: a dragon for the back of the cloak, waves for the trousers, clouds for the sleeves.
const GOLD = '#e8ad3c', LIGHT = '#ffe3a1', DEEP = '#8f4f17', RED = '#e0301c', TEAL = '#3fb5a8';

function paint(size, draw) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
const TAU = Math.PI * 2;

function cloud(g, x, y, s, color) { // the curling cloud of old scrolls
  g.strokeStyle = color; g.lineWidth = s * 0.16; g.lineCap = 'round';
  for (const [dx, r, dir] of [[-0.9, 0.55, 1], [0, 0.8, -1], [0.95, 0.5, -1]]) {
    g.beginPath();
    for (let i = 0; i <= 26; i++) { const a = (i / 26) * 4.6 + 0.4, q = r * s * (1 - i / 34); const px = x + dx * s + Math.cos(a) * q * dir, py = y - Math.sin(a) * q; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.stroke();
  }
  g.beginPath(); g.moveTo(x - s * 1.7, y + s * 0.35); g.quadraticCurveTo(x, y + s * 0.6, x + s * 1.9, y + s * 0.25); g.stroke();
}

export const dragonCloth = () => paint(1024, (g) => {
  // A moon behind him, drifting clouds, then the dragon climbing across it.
  g.fillStyle = 'rgba(214,64,38,.92)'; g.beginPath(); g.arc(512, 400, 215, 0, TAU); g.fill();
  for (const [x, y, s] of [[250, 250, 44], [800, 560, 50], [300, 800, 46], [730, 880, 40], [780, 170, 34]]) cloud(g, x, y, s, 'rgba(150,170,205,.75)');

  // The spine: a long S that coils once.
  const spine = [], N = 220;
  for (let i = 0; i <= N; i++) { const t = i / N; spine.push([512 + Math.sin(t * 8.6 + 0.35) * (120 + 135 * Math.sin(t * 2.7 + 0.25)), 262 + t * 640 + Math.cos(t * 8.6) * 46]); }
  const at = (i) => spine[Math.min(N, Math.max(0, i))], wide = (t) => 41 * Math.sin(Math.min(1, t * 5 + 0.45) * 1.571) * (1 - t) ** 0.62 + 3;
  const side = (i) => { const a = at(i - 1), b = at(i + 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L, (b[0] - a[0]) / L, (b[1] - a[1]) / L]; };

  const leg = (i, dir) => { // bent leg, three hooked claws
    const [x, y] = at(i), [nx, ny] = side(i), kx = x + nx * dir * 78, ky = y + ny * dir * 60 + 26, fx = kx + dir * nx * 44 - 12, fy = ky + 52;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [c, w] of [[DEEP, 34], [GOLD, 25]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineWidth = w * 0.8; g.lineTo(fx, fy); g.stroke(); }
    for (const a of [-0.9, 0, 0.9, 2.8]) { g.strokeStyle = LIGHT; g.lineWidth = 9; g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + Math.sin(a) * 34, fy + Math.cos(a) * 14, fx + Math.sin(a) * 40, fy + Math.cos(a) * 42); g.stroke(); }
    g.fillStyle = RED; for (let q = 0; q < 3; q++) { g.beginPath(); g.moveTo(kx - 8, ky - 12 + q * 12); g.quadraticCurveTo(kx + nx * dir * 40, ky - 26 + q * 12, kx + nx * dir * 58, ky - 40 + q * 16); g.quadraticCurveTo(kx + nx * dir * 30, ky - 6 + q * 12, kx + 6, ky + q * 12); g.fill(); }
  };
  leg(62, 1); leg(66, -1); leg(146, 1); leg(150, -1);

  // Fins along the back, dark outline, body, belly plates, scales.
  for (let i = 8; i < N; i += 5) { const [x, y] = at(i), [nx, ny, tx, ty] = side(i), w = wide(i / N); g.fillStyle = i % 10 ? RED : '#ff7a3a'; g.beginPath(); g.moveTo(x - nx * w * 0.8 - tx * 12, y - ny * w * 0.8 - ty * 12); g.lineTo(x - nx * w * 1.75 + tx * 16, y - ny * w * 1.75 + ty * 16); g.lineTo(x - nx * w * 0.8 + tx * 12, y - ny * w * 0.8 + ty * 12); g.fill(); }
  for (const [color, grow] of [[DEEP, 6], [GOLD, 0]]) { g.fillStyle = color; for (let i = N; i >= 0; i--) { const [x, y] = at(i); g.beginPath(); g.arc(x, y, wide(i / N) + grow, 0, TAU); g.fill(); } }
  for (let i = N - 2; i > 4; i -= 3) {
    const [x, y] = at(i), [nx, ny, tx, ty] = side(i), w = wide(i / N), a = Math.atan2(ty, tx);
    g.strokeStyle = LIGHT; g.lineWidth = Math.max(2, w * 0.2); g.beginPath(); g.moveTo(x + nx * w * 0.42, y + ny * w * 0.42); g.lineTo(x + nx * w * 0.96, y + ny * w * 0.96); g.stroke();
    g.strokeStyle = DEEP; g.lineWidth = 2.4;
    for (const q of [-0.62, -0.18, 0.22]) { const shift = i % 2 ? 0 : 0.2; g.beginPath(); g.arc(x + nx * w * (q + shift), y + ny * w * (q + shift), w * 0.25, a - 1.3, a + 1.3); g.stroke(); }
  }

  // Head, turned back over the coil.
  const [hx, hy] = at(0);
  g.save(); g.translate(hx + 6, hy - 14); g.rotate(-0.28); g.scale(1.28, 1.28);
  for (let i = 0; i < 13; i++) { const a = -2.7 + i * 0.27, L = 74 + (i % 3) * 22; g.fillStyle = i % 2 ? RED : TEAL; g.beginPath(); g.moveTo(-6 + Math.cos(a) * 16, 4 + Math.sin(a) * 12); g.quadraticCurveTo(-10 + Math.cos(a - 0.3) * L * 0.7, Math.sin(a - 0.3) * L * 0.7, -10 + Math.cos(a) * L, Math.sin(a) * L); g.quadraticCurveTo(Math.cos(a + 0.24) * L * 0.6, Math.sin(a + 0.24) * L * 0.6, 4 + Math.cos(a + 0.4) * 18, 6 + Math.sin(a + 0.4) * 14); g.fill(); }
  g.strokeStyle = LIGHT; g.lineWidth = 10; g.lineCap = 'round'; // antlers
  for (const d of [0, 26]) { g.beginPath(); g.moveTo(-18 + d, -26); g.quadraticCurveTo(-46 + d, -70, -26 + d, -112); g.moveTo(-36 + d, -66); g.quadraticCurveTo(-62 + d, -78, -66 + d, -98); g.stroke(); }
  const shape = (color, pts) => { g.fillStyle = color; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i += 2) g.quadraticCurveTo(...pts[i], ...pts[i + 1]); g.closePath(); g.fill(); };
  shape(DEEP, [[-34, 12], [-10, 62], [44, 58], [84, 58], [92, 34], [50, 36], [16, 18]]);   // lower jaw
  shape('#a5160f', [[4, 16], [40, 40], [86, 34], [70, 18], [40, 14]]);
  shape(DEEP, [[-40, 10], [-44, -40], [2, -42], [40, -36], [58, -18], [84, -34], [106, -12], [108, 10], [86, 14], [44, 20], [10, 24]]);
  shape(GOLD, [[-34, 8], [-38, -34], [2, -36], [38, -30], [58, -11], [84, -27], [100, -10], [100, 6], [84, 8], [44, 14], [10, 18]]);
  g.fillStyle = '#fff6df'; for (const [x, y, d] of [[84, 8, 1], [66, 10, 1], [48, 13, 1], [80, 40, -1], [60, 44, -1]]) { g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x, y + 18 * d); g.lineTo(x + 6, y); g.fill(); }
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(22, -16, 13, 9, -0.2, 0, TAU); g.fill(); g.fillStyle = '#120806'; g.beginPath(); g.arc(25, -15, 5.5, 0, TAU); g.fill();
  g.strokeStyle = RED; g.lineWidth = 9; g.beginPath(); g.moveTo(0, -26); g.quadraticCurveTo(20, -42, 44, -26); g.stroke();
  g.fillStyle = DEEP; g.beginPath(); g.arc(92, -8, 5, 0, TAU); g.fill();
  g.strokeStyle = LIGHT; g.lineWidth = 5; // whiskers
  g.beginPath(); g.moveTo(96, 2); g.bezierCurveTo(150, -40, 140, -92, 196, -84); g.moveTo(92, 8); g.bezierCurveTo(150, 30, 160, 82, 214, 62); g.stroke();
  g.restore();
  // The pearl he is chasing.
  for (const [r, c] of [[44, 'rgba(255,190,80,.35)'], [30, LIGHT], [20, '#fff']]) { g.fillStyle = c; g.beginPath(); g.arc(790, 330, r, 0, TAU); g.fill(); }
  // Gold hem.
  g.fillStyle = GOLD; g.fillRect(0, 984, 1024, 14); g.fillRect(0, 1010, 1024, 5);
});

// Seigaiha: rows of overlapping waves, rising from the hem.
export const waveCloth = () => paint(512, (g, S) => {
  const r = 32;
  for (let row = 0; row < 9; row++) for (let i = -1; i <= S / (r * 2) + 1; i++) {
    const x = i * r * 2 + (row % 2) * r, y = S * 0.62 + row * r * 0.62; g.globalAlpha = Math.min(1, 0.25 + row * 0.12);
    for (const [k, c] of [[1, '#20284a'], [0.92, '#d9e4ee'], [0.78, '#2f4f8f'], [0.56, '#d9e4ee'], [0.42, '#2a7f94'], [0.2, GOLD]]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * k, Math.PI, TAU); g.fill(); }
  }
  g.globalAlpha = 1; g.fillStyle = GOLD; g.fillRect(0, S - 12, S, 12);
});

export const cloudCloth = () => paint(512, (g, S) => {
  cloud(g, 130, 330, 30, GOLD); cloud(g, 380, 250, 26, GOLD); cloud(g, 330, 420, 22, 'rgba(160,185,220,.9)');
  g.fillStyle = RED; g.fillRect(0, S - 46, S, 46); g.fillStyle = GOLD; g.fillRect(0, S - 54, S, 8); g.fillRect(0, S - 12, S, 6);
});

// The hat from above: gold cap, a blue sea of waves, a gold band, and a red rim with white blossoms.
export const hatPaper = () => paint(1024, (g, S) => {
  const M = S / 2, disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(M, M, r * M, 0, TAU); g.fill(); };
  disc(1, GOLD); disc(0.965, '#c9200f');
  for (let i = 0; i < 14; i++) { // blossoms, five notched petals each
    const a = (i / 14) * TAU, r = i % 2 ? 0.075 : 0.092;
    g.save(); g.translate(M + Math.cos(a) * M * 0.845, M + Math.sin(a) * M * 0.845); g.rotate(a + i);
    for (let p = 0; p < 5; p++) { g.rotate(TAU / 5); g.fillStyle = i % 2 ? '#ffc4d2' : '#fff4f2'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * M * 0.62, -r * M * 0.5, -r * M * 0.42, -r * M * 1.05, 0, -r * M * 0.86); g.bezierCurveTo(r * M * 0.42, -r * M * 1.05, r * M * 0.62, -r * M * 0.5, 0, 0); g.fill(); }
    g.fillStyle = GOLD; g.beginPath(); g.arc(0, 0, r * M * 0.2, 0, TAU); g.fill(); g.restore();
  }
  disc(0.735, GOLD); disc(0.705, '#12204a');
  for (let row = 6; row >= 0; row--) { // waves, each row overlapping the one outside it
    const r = 0.13 + row * 0.092, n = Math.max(6, Math.round(r * 40));
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) / 2) / n) * TAU, x = M + Math.cos(a) * r * M, y = M + Math.sin(a) * r * M, R = M * 0.105;
      for (const [k, c] of [[1, '#eaf4f6'], [0.86, '#1f4796'], [0.62, '#eaf4f6'], [0.5, TEAL], [0.24, GOLD]]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, R * k, a - Math.PI / 2, a + Math.PI / 2); g.fill(); }
    }
  }
  disc(0.15, '#15131c'); disc(0.125, GOLD);
});

// ---- the frost blade ----
const ICE = '#8fd0ff', NAVY = '#1d3a86', SNOW = '#ffffff';
function flake(g, x, y, r, color, w = 0.09) {
  g.save(); g.translate(x, y); g.strokeStyle = color; g.lineWidth = r * w; g.lineCap = 'round';
  for (let i = 0; i < 6; i++) { g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); for (const q of [0.42, 0.68]) { g.moveTo(0, -r * q); g.lineTo(r * 0.24, -r * (q + 0.2)); g.moveTo(0, -r * q); g.lineTo(-r * 0.24, -r * (q + 0.2)); } g.stroke(); }
  g.restore();
}
function crane(g, x, y, s, turn) { // one bird of the old family crests, wings up
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(s, s); g.lineCap = 'round';
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) { // long feathers, dark at the tips
    const a = side * (0.42 + i * 0.17), L = 190 - i * 11;
    for (const [c, w, from] of [[NAVY, 24, 0], [SNOW, 17, 0], [i < 6 ? NAVY : ICE, 17, 0.72]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(Math.sin(a) * L * from, -Math.cos(a) * L * from); g.lineTo(Math.sin(a) * L, -Math.cos(a) * L); g.stroke(); }
  }
  for (const [c, w] of [[NAVY, 62], [SNOW, 50]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(0, -30); g.lineTo(0, 70); g.stroke(); }
  for (const [c, w] of [[NAVY, 24], [SNOW, 15]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(0, -30); g.bezierCurveTo(-34, -90, 44, -110, 14, -168); g.stroke(); }
  g.fillStyle = '#e23a2c'; g.beginPath(); g.arc(14, -174, 12, 0, TAU); g.fill();
  g.fillStyle = NAVY; g.beginPath(); g.moveTo(8, -182); g.lineTo(26, -226); g.lineTo(24, -176); g.fill();
  for (const d of [-14, 0, 14]) { g.fillStyle = NAVY; g.beginPath(); g.moveTo(d - 9, 70); g.lineTo(d * 2.4, 140); g.lineTo(d + 9, 70); g.fill(); }
  g.restore();
}
export const craneCloth = () => paint(1024, (g) => {
  g.fillStyle = '#2458c9'; g.beginPath(); g.arc(512, 420, 250, 0, TAU); g.fill();
  g.strokeStyle = ICE; g.lineWidth = 10; g.beginPath(); g.arc(512, 420, 272, 0, TAU); g.stroke();
  for (const [x, y, s] of [[230, 230, 40], [820, 640, 46], [250, 780, 48], [790, 190, 34]]) cloud(g, x, y, s, 'rgba(90,140,220,.75)');
  crane(g, 512, 480, 1.35, 0); crane(g, 262, 610, 0.62, -0.5); crane(g, 780, 420, 0.55, 0.55);
  for (const [x, y, r] of [[150, 420, 34], [880, 830, 44], [520, 850, 52], [690, 760, 26], [380, 170, 26], [140, 900, 40]]) flake(g, x, y, r, '#4b86e6');
  g.fillStyle = '#2a8cff'; g.fillRect(0, 976, 1024, 24); g.fillStyle = ICE; g.fillRect(0, 1006, 1024, 8);
});
// Asanoha, the hemp leaf: six-pointed stars, denser towards the hem.
export const starCloth = () => paint(512, (g, S) => {
  const a = 32, h = a * Math.sqrt(3) / 2;
  for (let row = 0; row < 12; row++) for (let i = -1; i < 18; i++) {
    const y = S - row * h - 14, x = i * a + (row % 2) * a / 2; g.globalAlpha = Math.max(0, 1 - row / 11); g.strokeStyle = row % 3 ? '#3d78d8' : ICE; g.lineWidth = 2.6;
    for (const f of [1, -1]) { const c = [x + a / 2, y - f * h / 3]; for (const p of [[x, y], [x + a, y], [x + a / 2, y - f * h]]) { g.beginPath(); g.moveTo(...c); g.lineTo(...p); g.stroke(); } }
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + a, y); g.lineTo(x + a / 2, y - h); g.closePath(); g.stroke();
  }
  g.globalAlpha = 1; g.fillStyle = '#2a8cff'; g.fillRect(0, S - 14, S, 14); g.fillStyle = ICE; g.fillRect(0, S - 20, S, 5);
});
export const snowCloth = () => paint(512, (g, S) => {
  for (const [x, y, r] of [[110, 310, 38], [330, 240, 30], [420, 380, 42], [230, 400, 24]]) flake(g, x, y, r, ICE);
  g.fillStyle = '#1b55b8'; g.fillRect(0, S - 46, S, 46); g.fillStyle = ICE; g.fillRect(0, S - 54, S, 8); g.fillRect(0, S - 12, S, 6);
});
