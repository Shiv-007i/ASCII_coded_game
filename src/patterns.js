import * as THREE from 'three';

// Character cloth patterns for Kage (ember) and Yuki (frost), painted with flat calligraphic curves.
const TAU = Math.PI * 2;
const EMBER = ['#5a0f0a', '#a3180f', '#e23a12', '#ff8a1e', '#ffd06a'];
const FROST = ['#3f6fb0', '#6fa3dc', '#a9d0f5', '#e6f6ff'];

function paint(size, draw) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

// Sharp calligraphic S-curved flame or wave tongue from base (x0,y0) to tip (x1,y1).
function tonguePath(g, x0, y0, x1, y1, w, bend, curl) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const tx = dx / L, ty = dy / L, nx = -ty, ny = tx;
  const q = (u, v) => [x0 + tx * L * u + nx * (v * w + (Math.sin(u * Math.PI) * bend + u * u * curl) * L),
                       y0 + ty * L * u + ny * (v * w + (Math.sin(u * Math.PI) * bend + u * u * curl) * L)];
  const [lx0, ly0] = q(0, -0.5), [rx0, ry0] = q(0, 0.5);
  const [c1x, c1y] = q(0.32, -0.68), [c2x, c2y] = q(0.7, -0.16);
  const [c3x, c3y] = q(0.68, 0.24), [c4x, c4y] = q(0.28, 0.62);
  const [ex, ey] = q(1, 0);
  g.beginPath();
  g.moveTo(lx0, ly0);
  g.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey);
  g.bezierCurveTo(c3x, c3y, c4x, c4y, rx0, ry0);
  g.closePath();
}

// Layered flat-color tongue (outermost to inner highlight).
function layeredTongue(g, pal, x0, y0, x1, y1, w, bend, curl, core = true) {
  const layers = pal.length === 5
    ? [[1, 1, 0], [0.76, 0.87, 0.04], [0.54, 0.72, 0.08], [0.33, 0.55, 0.11], ...(core ? [[0.15, 0.34, 0.12]] : [])]
    : [[1, 1, 0], [0.74, 0.88, 0.05], [0.5, 0.74, 0.1], [0.28, 0.58, 0.14]];
  layers.forEach(([ws, ls, bias], i) => {
    const bx = x0 + (x1 - x0) * 0.03 * i, by = y0 + (y1 - y0) * 0.03 * i;
    const tx = bx + (x1 - x0) * ls, ty = by + (y1 - y0) * ls;
    g.fillStyle = pal[i];
    tonguePath(g, bx, by, tx, ty, w * ws, bend + bias * (bend < 0 ? -0.05 : 0.05), curl * 0.96);
    g.fill();
  });
}

// Long sweeping diagonal ribbon painted in nested flat colors with razor tip.
function layeredSweep(g, pal, x0, y0, x1, y1, w, bend, curl, core = true) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, layers = pal.length === 5 ? 5 : 4;
  for (let i = 0; i < layers; i++) {
    if (i === 4 && !core) break;
    const t = i / (layers - 1), shrink = 1 - t * 0.78, len = 1 - t * (pal.length === 5 ? 0.52 : 0.34);
    const sx = x0 + nx * (i * w * 0.03), sy = y0 + ny * (i * w * 0.03);
    const ex = sx + dx * len, ey = sy + dy * len;
    g.fillStyle = pal[i];
    tonguePath(g, sx, sy, ex, ey, w * shrink, bend * (1 - t * 0.12), curl * (1 - t * 0.08));
    g.fill();
  }
}

// Flat curved base bank along the bottom hem (gives flames/waves a continuous root).
function hemBank(g, S, height, amp, lobes, color, seed) {
  const r = rng(seed), step = S / lobes;
  g.fillStyle = color;
  g.beginPath(); g.moveTo(-2, S + 2); g.lineTo(-2, S - height);
  for (let i = 0; i < lobes; i++) {
    const x0 = i * step, x1 = x0 + step;
    const p1 = S - height - amp * (0.25 + r() * 0.9);
    const p2 = S - height + amp * (0.15 + r() * 0.45);
    g.bezierCurveTo(x0 + step * 0.35, p1, x0 + step * 0.65, p2, x1, S - height * (0.88 + r() * 0.24));
  }
  g.lineTo(S + 2, S + 2); g.closePath(); g.fill();
}

// Sharp calligraphic spark / ice diamond fleck.
function spark(g, x, y, len, w, angle, color) {
  g.save(); g.translate(x, y); g.rotate(angle); g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -len);
  g.bezierCurveTo(w, -len * 0.25, w * 0.8, len * 0.3, 0, len * 0.65);
  g.bezierCurveTo(-w * 0.8, len * 0.3, -w, -len * 0.25, 0, -len);
  g.closePath(); g.fill();
  g.restore();
}

// Crisp six-armed snow crystal (outer dark stroke for contrast on white cloth, bright inner arms).
function crystal(g, x, y, r, rot = 0, outer = FROST[0], mid = FROST[2], inner = FROST[3]) {
  const drawArms = (color, lw, scale) => {
    const R = r * scale;
    g.save(); g.translate(x, y); g.rotate(rot);
    g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -R);
      g.moveTo(0, -R * 0.36); g.lineTo(-R * 0.28, -R * 0.6);
      g.moveTo(0, -R * 0.36); g.lineTo(R * 0.28, -R * 0.6);
      g.moveTo(0, -R * 0.64); g.lineTo(-R * 0.19, -R * 0.8);
      g.moveTo(0, -R * 0.64); g.lineTo(R * 0.19, -R * 0.8);
      g.stroke();
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, -R * 1.03); g.lineTo(R * 0.085, -R * 0.84); g.lineTo(0, -R * 0.72); g.lineTo(-R * 0.085, -R * 0.84);
      g.closePath(); g.fill();
    }
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2, h = R * 0.25;
      if (i) g.lineTo(Math.cos(a) * h, Math.sin(a) * h); else g.moveTo(Math.cos(a) * h, Math.sin(a) * h);
    }
    g.closePath(); g.stroke();
    g.restore();
  };
  drawArms(outer, Math.max(2.5, r * 0.11), 1);
  drawArms(mid, Math.max(1.8, r * 0.068), 0.98);
  drawArms(inner, Math.max(1.1, r * 0.036), 0.94);
}

// Helper for hat radial lines, rim ring (radius 0.44..0.5 of S), and inward tongues.
function hatBase(g, S, rayColor, ringColor, lipColor) {
  const M = S / 2;
  g.strokeStyle = rayColor; g.lineWidth = 2.4; g.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    g.beginPath();
    g.moveTo(M + Math.cos(a) * M * 0.08, M + Math.sin(a) * M * 0.08);
    g.lineTo(M + Math.cos(a) * M * 0.89, M + Math.sin(a) * M * 0.89);
    g.stroke();
  }
  g.strokeStyle = ringColor; g.lineWidth = S * 0.06;
  g.beginPath(); g.arc(M, M, S * 0.47, 0, TAU); g.stroke();
  g.strokeStyle = lipColor; g.lineWidth = 3.5;
  g.beginPath(); g.arc(M, M, S * 0.442, 0, TAU); g.stroke();
}

// ---------------- KAGE: EMBER ----------------

export const emberCloak = () => paint(1024, (g, S) => {
  hemBank(g, S, 118, 62, 6, EMBER[0], 11);
  hemBank(g, S, 76, 48, 6, EMBER[1], 17);
  hemBank(g, S, 42, 34, 7, EMBER[2], 23);

  // Diagonal sweep rising from lower left to upper right.
  layeredSweep(g, EMBER, -30, S + 20, S * 0.96, S * 0.14, 215, -0.14, 0.11, true);
  layeredTongue(g, EMBER, 165, S * 0.84, 520, S * 0.34, 112, -0.16, 0.1, true);

  // Large sharp flames licking up from the hem across the lower third to half.
  const flames = [
    [95, S + 14, 55, S * 0.56, 150, 0.11, -0.06, true],
    [255, S + 16, 305, S * 0.52, 165, -0.12, 0.08, true],
    [455, S + 18, 410, S * 0.59, 145, 0.13, -0.07, false],
    [615, S + 16, 675, S * 0.49, 172, -0.11, 0.08, true],
    [790, S + 18, 750, S * 0.58, 138, 0.12, -0.05, false],
    [925, S + 16, 975, S * 0.5, 162, -0.13, 0.09, true],
  ];
  for (const f of flames) layeredTongue(g, EMBER, ...f);

  // Thin bright edge line along both sides.
  g.fillStyle = EMBER[3]; g.fillRect(0, 0, 5, S); g.fillRect(S - 5, 0, 5, S);
  g.fillStyle = EMBER[4]; g.fillRect(0, S * 0.55, 2.5, S * 0.45); g.fillRect(S - 2.5, S * 0.3, 2.5, S * 0.7);

  // Drifting sparks in the mostly clear upper half.
  const r = rng(107);
  for (let i = 0; i < 14; i++) {
    const x = 110 + r() * 820, y = 90 + r() * 390;
    const len = 10 + r() * 20, w = 3 + r() * 5.5;
    spark(g, x, y, len, w, -0.35 + r() * 0.7, i % 3 === 0 ? EMBER[4] : i % 2 === 0 ? EMBER[3] : EMBER[2]);
  }
});

export const emberCoat = () => paint(512, (g, S) => {
  hemBank(g, S, 48, 28, 5, EMBER[0], 31);
  hemBank(g, S, 28, 20, 5, EMBER[1], 37);
  const flames = [
    [68, S + 8, 42, S * 0.62, 118, 0.12, -0.06, true],
    [186, S + 8, 212, S * 0.54, 132, -0.12, 0.07, true],
    [322, S + 8, 294, S * 0.58, 124, 0.11, -0.06, true],
    [442, S + 8, 470, S * 0.6, 116, -0.12, 0.06, true],
  ];
  for (const f of flames) layeredTongue(g, EMBER, ...f);

  // Bold 14 px bright edge line along hem and sides.
  g.fillStyle = EMBER[3];
  g.fillRect(0, S - 14, S, 14); g.fillRect(0, 0, 14, S); g.fillRect(S - 14, 0, 14, S);
  g.fillStyle = EMBER[4];
  g.fillRect(0, S - 4, S, 4); g.fillRect(0, 0, 4, S); g.fillRect(S - 4, 0, 4, S);
});

export const emberSleeve = () => paint(512, (g, S) => {
  layeredTongue(g, EMBER, 110, S - 22, 82, S * 0.54, 96, 0.14, -0.08, true);
  layeredTongue(g, EMBER, 268, S - 22, 304, S * 0.44, 112, -0.15, 0.09, true);
  layeredTongue(g, EMBER, 420, S - 22, 396, S * 0.62, 82, 0.12, -0.05, false);
  // 26 px red band at the bottom hem.
  g.fillStyle = EMBER[1]; g.fillRect(0, S - 26, S, 26);
  g.fillStyle = EMBER[3]; g.fillRect(0, S - 26, S, 4);
});

export const emberLegs = () => paint(512, (g, S) => {
  layeredTongue(g, EMBER, 152, S - 10, 178, S * 0.36, 40, -0.1, 0.05, false);
  layeredTongue(g, EMBER, 368, S - 10, 336, S * 0.48, 34, 0.11, -0.06, false);
  g.fillStyle = EMBER[0]; g.fillRect(0, S - 28, S, 28);
  g.fillStyle = EMBER[1]; g.fillRect(0, S - 8, S, 8);
});

export const emberHat = () => paint(512, (g, S) => {
  const M = S / 2;
  hatBase(g, S, EMBER[0], EMBER[1], EMBER[3]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, big = i % 2 === 0;
    const r0 = S * 0.452, r1 = S * (big ? 0.205 : 0.295);
    const x0 = M + Math.cos(a) * r0, y0 = M + Math.sin(a) * r0;
    const x1 = M + Math.cos(a + (big ? 0.24 : 0.16)) * r1, y1 = M + Math.sin(a + (big ? 0.24 : 0.16)) * r1;
    layeredTongue(g, EMBER, x0, y0, x1, y1, big ? 58 : 42, 0.18, 0.1, big);
  }
});

// ---------------- YUKI: FROST ----------------

export const frostCloak = () => paint(1024, (g, S) => {
  hemBank(g, S, 110, 56, 6, FROST[0], 51);
  hemBank(g, S, 70, 44, 6, FROST[1], 57);
  hemBank(g, S, 36, 30, 7, FROST[2], 63);

  // Diagonal wind/wave sweep rising from lower right to upper left.
  layeredSweep(g, FROST, S + 30, S + 20, S * 0.04, S * 0.14, 220, 0.15, -0.11, false);
  layeredTongue(g, FROST, S - 170, S * 0.84, S * 0.46, S * 0.34, 118, 0.16, -0.1, false);

  // Sweeping ice wave strokes along the hem.
  const waves = [
    [92, S + 16, 48, S * 0.54, 152, -0.13, 0.08],
    [258, S + 16, 206, S * 0.58, 144, 0.12, -0.07],
    [435, S + 18, 378, S * 0.5, 162, 0.13, -0.08],
    [625, S + 16, 568, S * 0.56, 150, 0.14, -0.09],
    [795, S + 18, 742, S * 0.48, 168, 0.12, -0.07],
    [938, S + 16, 892, S * 0.55, 156, 0.11, -0.08],
  ];
  for (const w of waves) layeredTongue(g, FROST, ...w, false);

  // One large crisp six-armed snow crystal (radius 150 px) in the lower half.
  crystal(g, S * 0.44, S * 0.69, 150, Math.PI / 12, FROST[0], FROST[1], FROST[3]);

  // Thin pale edge line along sides.
  g.fillStyle = FROST[1]; g.fillRect(0, 0, 5, S); g.fillRect(S - 5, 0, 5, S);
  g.fillStyle = FROST[3]; g.fillRect(1, 0, 2.5, S); g.fillRect(S - 3.5, 0, 2.5, S);

  // A few crisp drifting ice flecks and tiny crystals in the open upper part.
  const r = rng(211);
  for (let i = 0; i < 12; i++) {
    const x = 100 + r() * 820, y = 90 + r() * 360;
    if (i % 4 === 0) crystal(g, x, y, 22 + r() * 14, r() * TAU);
    else spark(g, x, y, 11 + r() * 18, 3.5 + r() * 5, -0.45 + r() * 0.9, i % 2 ? FROST[2] : FROST[1]);
  }
});

export const frostCoat = () => paint(512, (g, S) => {
  hemBank(g, S, 46, 26, 5, FROST[0], 71);
  hemBank(g, S, 26, 18, 5, FROST[1], 77);
  const waves = [
    [68, S + 8, 38, S * 0.6, 118, 0.12, -0.07],
    [192, S + 8, 156, S * 0.54, 132, 0.14, -0.08],
    [328, S + 8, 286, S * 0.57, 126, 0.12, -0.07],
    [448, S + 8, 412, S * 0.61, 116, 0.13, -0.06],
  ];
  for (const w of waves) layeredTongue(g, FROST, ...w, false);
  crystal(g, S * 0.72, S * 0.73, 40, 0.2);

  // Bold 14 px pale edge line along hem and sides (backed with crisp outer blue edge).
  g.fillStyle = FROST[2];
  g.fillRect(0, S - 14, S, 14); g.fillRect(0, 0, 14, S); g.fillRect(S - 14, 0, 14, S);
  g.fillStyle = FROST[3];
  g.fillRect(0, S - 6, S, 6); g.fillRect(0, 0, 6, S); g.fillRect(S - 6, 0, 6, S);
  g.fillStyle = FROST[0];
  g.fillRect(0, S - 14, S, 2); g.fillRect(12, 0, 2, S - 12); g.fillRect(S - 14, 0, 2, S - 12);
});

export const frostSleeve = () => paint(512, (g, S) => {
  layeredTongue(g, FROST, 126, S - 22, 84, S * 0.52, 98, 0.15, -0.09, false);
  layeredTongue(g, FROST, 290, S - 22, 246, S * 0.44, 114, 0.16, -0.1, false);
  layeredTongue(g, FROST, 434, S - 22, 402, S * 0.62, 84, 0.13, -0.06, false);
  crystal(g, 390, S * 0.7, 30, 0.15);
  // 26 px ice blue band at the bottom hem.
  g.fillStyle = FROST[0]; g.fillRect(0, S - 26, S, 26);
  g.fillStyle = FROST[2]; g.fillRect(0, S - 26, S, 4);
});

export const frostLegs = () => paint(512, (g, S) => {
  layeredTongue(g, FROST, 166, S - 10, 138, S * 0.36, 40, 0.11, -0.06, false);
  layeredTongue(g, FROST, 362, S - 10, 392, S * 0.48, 34, -0.11, 0.06, false);
  g.fillStyle = FROST[0]; g.fillRect(0, S - 28, S, 28);
  g.fillStyle = FROST[2]; g.fillRect(0, S - 8, S, 8);
});

export const frostHat = () => paint(512, (g, S) => {
  const M = S / 2;
  hatBase(g, S, FROST[0], FROST[0], FROST[3]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, big = i % 2 === 0;
    const r0 = S * 0.452, r1 = S * (big ? 0.21 : 0.3);
    const x0 = M + Math.cos(a) * r0, y0 = M + Math.sin(a) * r0;
    const x1 = M + Math.cos(a - (big ? 0.25 : 0.16)) * r1, y1 = M + Math.sin(a - (big ? 0.25 : 0.16)) * r1;
    layeredTongue(g, FROST, x0, y0, x1, y1, big ? 58 : 42, -0.18, -0.1, false);
    if (!big) {
      const ca = a + Math.PI / 12, cr = S * 0.305;
      crystal(g, M + Math.cos(ca) * cr, M + Math.sin(ca) * cr, 20, ca);
    }
  }
});
