import './guide.css';

const MAP_CSS_SIZE = 168;
const MAP_CENTER = MAP_CSS_SIZE * 0.5;
// Leave room inside the 168px square so the double ring and 'N' badge never clip.
const MAP_RADIUS = 72;
const VIEW_RADIUS_M = 34;
const MAP_PPM = MAP_RADIUS / VIEW_RADIUS_M;

// Offscreen region baked once at 5 px/m so each frame only transforms a bitmap.
const REGION_X_MIN = -80;
const REGION_X_MAX = 90;
const REGION_Z_MIN = -70;
const REGION_Z_MAX = 150;
const OFF_PPM = 5;
const OFF_W = (REGION_X_MAX - REGION_X_MIN) * OFF_PPM;
const OFF_H = (REGION_Z_MAX - REGION_Z_MIN) * OFF_PPM;

const MAX_MARKERS = 5;
const REDRAW_MS = 1000 / 30;
const PULSE_DURATION = 0.65;

const COL_GROUND_OUTSIDE = '#181e1c';
const COL_GROUND = '#232a27';
const COL_WATER = '#25485d';
const COL_WATER_DEEP = '#1d394a';
const COL_WATER_RIM = 'rgba(205, 218, 212, 0.45)';
const COL_ROAD_EDGE = 'rgba(20, 22, 20, 0.45)';
const COL_ROAD = '#9e9784';
const COL_CREAM = '#f3e6cf';
const COL_VERMILION = '#ff4d1f';
const COL_GOLD = '#f0b23e';
const COL_INK = 'rgba(8, 7, 12, 0.88)';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bakeLand(land) {
  const off = document.createElement('canvas');
  off.width = OFF_W;
  off.height = OFF_H;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const toX = (x) => (x - REGION_X_MIN) * OFF_PPM;
  const toZ = (z) => (z - REGION_Z_MIN) * OFF_PPM;

  // Base dark green-grey paper ground
  ctx.fillStyle = COL_GROUND;
  ctx.fillRect(0, 0, OFF_W, OFF_H);

  // Soft deterministic ink/moss mottling so open fields feel alive
  const rand = seededNoise(40917);
  for (let i = 0; i < 420; i++) {
    const x = rand() * OFF_W;
    const y = rand() * OFF_H;
    const r = 10 + rand() * 44;
    ctx.fillStyle = rand() > 0.48
      ? `rgba(48, 59, 51, ${0.08 + rand() * 0.1})`
      : `rgba(16, 20, 19, ${0.09 + rand() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1600; i++) {
    const x = rand() * OFF_W;
    const y = rand() * OFF_H;
    const r = 0.9 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5
      ? 'rgba(243, 230, 207, 0.032)'
      : 'rgba(10, 12, 11, 0.09)';
    ctx.fillRect(x, y, r, r);
  }

  // Water basins with a pale rim
  const waterList = Array.isArray(land.water) ? land.water : [];
  for (let i = 0; i < waterList.length; i++) {
    const w = waterList[i];
    if (!w) continue;
    const wx = toX(w.x);
    const wz = toZ(w.z);
    const rx = Math.max(1, (w.rx || 1) * OFF_PPM);
    const rz = Math.max(1, (w.rz || 1) * OFF_PPM);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(wx, wz, rx, rz, 0, 0, Math.PI * 2);
    ctx.fillStyle = COL_WATER;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(wx, wz, rx * 0.78, rz * 0.78, 0, 0, Math.PI * 2);
    ctx.fillStyle = COL_WATER_DEEP;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(wx, wz, rx, rz, 0, 0, Math.PI * 2);
    ctx.strokeStyle = COL_WATER_RIM;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Roads: 3.4 m wide rounded strokes with a subtle dark border for ink contrast
  const roads = Array.isArray(land.roads) ? land.roads : [];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strokeRoad = (color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (let i = 0; i < roads.length; i++) {
      const pts = roads[i];
      if (!Array.isArray(pts) || pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(toX(pts[0][0]), toZ(pts[0][1]));
      for (let j = 1; j < pts.length; j++) {
        ctx.lineTo(toX(pts[j][0]), toZ(pts[j][1]));
      }
      ctx.stroke();
    }
  };
  strokeRoad(COL_ROAD_EDGE, 3.4 * OFF_PPM + 3);
  strokeRoad(COL_ROAD, 3.4 * OFF_PPM);

  // Trees: small soft layered canopy dots
  const trees = Array.isArray(land.trees) ? land.trees : [];
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t) continue;
    const tx = toX(t[0]);
    const tz = toZ(t[1]);
    ctx.fillStyle = 'rgba(10, 14, 12, 0.35)';
    ctx.beginPath();
    ctx.arc(tx + 1.5, tz + 1.5, 4.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(54, 76, 60, 0.85)';
    ctx.beginPath();
    ctx.arc(tx, tz, 4.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(84, 109, 82, 0.45)';
    ctx.beginPath();
    ctx.arc(tx - 1.1, tz - 1.1, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Houses: angled roof planes, lighter ridge line, and thin cream-ink outline
  const houses = Array.isArray(land.houses) ? land.houses : [];
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    if (!h) continue;
    const [hx, hz, hw, hd, rot = 0] = h;
    const w = Math.max(2, (hw || 1) * OFF_PPM);
    const d = Math.max(2, (hd || 1) * OFF_PPM);

    ctx.save();
    ctx.translate(toX(hx), toZ(hz));
    // Three.js Y-up rotation is opposite canvas 2D clockwise rotation
    ctx.rotate(-rot);

    // Subtle ground drop shadow
    ctx.fillStyle = 'rgba(8, 10, 9, 0.48)';
    ctx.fillRect(-w * 0.5 + 2.5, -d * 0.5 + 2.5, w, d);

    // Two-tone roof slopes divided along the longer axis
    const wide = w >= d;
    if (wide) {
      ctx.fillStyle = '#574e46';
      ctx.fillRect(-w * 0.5, -d * 0.5, w, d * 0.5);
      ctx.fillStyle = '#3f3832';
      ctx.fillRect(-w * 0.5, 0, w, d * 0.5);

      ctx.strokeStyle = 'rgba(204, 190, 166, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5 + 2, 0);
      ctx.lineTo(w * 0.5 - 2, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#574e46';
      ctx.fillRect(-w * 0.5, -d * 0.5, w * 0.5, d);
      ctx.fillStyle = '#3f3832';
      ctx.fillRect(0, -d * 0.5, w * 0.5, d);

      ctx.strokeStyle = 'rgba(204, 190, 166, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -d * 0.5 + 2);
      ctx.lineTo(0, d * 0.5 - 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(243, 230, 207, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-w * 0.5, -d * 0.5, w, d);
    ctx.restore();
  }

  return off;
}

function drawDiamond(ctx, x, y, r, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function createGuide(root, { land } = {}) {
  let disposed = false;
  let visible = true;
  let animTime = 0;
  let pulseStart = -10;
  let pulseTimer = null;
  let lastDrawMs = -Infinity;

  const reducedMq = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const isReduced = () => Boolean(reducedMq && reducedMq.matches);

  // Wrapper inside root so show(false) fades everything and dispose() cleans up neatly
  const wrap = el('div', 'guide-root');

  const mapCanvas = el('canvas', 'guide-map');
  mapCanvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  mapCanvas.width = Math.round(MAP_CSS_SIZE * dpr);
  mapCanvas.height = Math.round(MAP_CSS_SIZE * dpr);
  const ctx = mapCanvas.getContext('2d');

  const offCanvas = bakeLand(land || {});

  const questEl = el('div', 'guide-quest');
  questEl.setAttribute('aria-live', 'polite');
  questEl.setAttribute('aria-atomic', 'true');
  const questTitleEl = el('div', 'guide-quest-title');
  const questLineEl = el('div', 'guide-quest-line');
  const questStepEl = el('div', 'guide-quest-step');
  const questHintEl = el('div', 'guide-quest-hint');
  questEl.append(questTitleEl, questLineEl, questStepEl, questHintEl);

  const markersLayer = el('div', 'guide-markers');
  markersLayer.setAttribute('aria-hidden', 'true');

  // Pre-allocate the 5 marker nodes so per-frame updates never create DOM elements
  const markerPool = [];
  for (let i = 0; i < MAX_MARKERS; i++) {
    const node = el('div', 'guide-marker');
    const badge = el('div', 'guide-marker-badge');
    const flash = el('div', 'guide-marker-flash');
    const diamond = el('div', 'guide-marker-diamond');
    const core = el('div', 'guide-marker-core');
    const arrow = el('div', 'guide-marker-arrow');
    const dist = el('div', 'guide-marker-dist');
    const label = el('div', 'guide-marker-label');
    badge.append(flash, diamond, core);
    node.append(badge, arrow, label, dist);
    markersLayer.append(node);
    markerPool.push({
      node,
      arrow,
      dist,
      label,
      shown: false,
      lastDist: -1,
      lastLabel: '',
      lastMain: false,
      lastClamped: false,
      lastLabeled: false,
    });
  }

  wrap.append(mapCanvas, questEl, markersLayer);
  root.append(wrap);

  let questSig = '';
  let targetList = [];
  let peopleList = [];
  let lastState = { x: 0, z: 0, yaw: 0, body: 0 };

  function quest({ title = '', step = '', hint = '' } = {}) {
    if (disposed) return;
    const t = title == null ? '' : String(title);
    const s = step == null ? '' : String(step);
    const h = hint == null ? '' : String(hint);
    const sig = `${t}\n${s}\n${h}`;
    if (sig === questSig) return;
    questSig = sig;

    if (!t && !s && !h) {
      questEl.classList.remove('is-showing', 'is-anim');
      return;
    }

    questTitleEl.textContent = t;
    questTitleEl.hidden = !t;
    questStepEl.textContent = s;
    questStepEl.hidden = !s;
    questHintEl.textContent = h;
    questHintEl.hidden = !h;

    questEl.classList.add('is-showing');
    if (!isReduced()) {
      questEl.classList.remove('is-anim');
      void questEl.offsetWidth;
      questEl.classList.add('is-anim');
    } else {
      questEl.classList.remove('is-anim');
    }
  }

  function targets(list) {
    if (disposed) return;
    targetList = Array.isArray(list) ? list.slice(0, MAX_MARKERS) : [];
  }

  function people(list) {
    if (disposed) return;
    peopleList = Array.isArray(list) ? list : [];
  }

  function pulse() {
    if (disposed) return;
    pulseStart = animTime;
    if (pulseTimer !== null) clearTimeout(pulseTimer);
    for (let i = 0; i < markerPool.length; i++) {
      const m = markerPool[i];
      if (!m.shown) continue;
      m.node.classList.remove('is-pulse');
      void m.node.offsetWidth;
      m.node.classList.add('is-pulse');
    }
    // Remove class after flash so reduced-motion brightness highlight resets cleanly
    pulseTimer = setTimeout(() => {
      pulseTimer = null;
      for (let i = 0; i < markerPool.length; i++) {
        markerPool[i].node.classList.remove('is-pulse');
      }
    }, 580);
  }

  function show(on) {
    if (disposed) return;
    visible = Boolean(on);
    wrap.classList.toggle('is-hidden', !visible);
  }

  // World offset (dx, dz) -> map coordinates relative to center; camera forward (sin yaw, cos yaw) is up
  function projectToMap(wx, wz, px, pz, cosY, sinY) {
    const dx = wx - px;
    const dz = wz - pz;
    return {
      x: (-dx * cosY + dz * sinY) * MAP_PPM,
      y: (-dx * sinY - dz * cosY) * MAP_PPM,
    };
  }

  function drawMap(px, pz, yaw, bodyYaw) {
    if (!ctx) return;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const reduced = isReduced();
    const pulseAge = animTime - pulseStart;
    const pulseU = pulseAge >= 0 && pulseAge < PULSE_DURATION ? pulseAge / PULSE_DURATION : -1;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MAP_CSS_SIZE, MAP_CSS_SIZE);

    // Circular map mask
    ctx.save();
    ctx.beginPath();
    ctx.arc(MAP_CENTER, MAP_CENTER, MAP_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = COL_GROUND_OUTSIDE;
    ctx.fillRect(0, 0, MAP_CSS_SIZE, MAP_CSS_SIZE);

    // Transform baked region bitmap once so camera look direction stays up
    ctx.save();
    ctx.translate(MAP_CENTER, MAP_CENTER);
    ctx.rotate(yaw - Math.PI);
    const s = MAP_PPM / OFF_PPM;
    ctx.scale(s, s);
    ctx.translate(-(px - REGION_X_MIN) * OFF_PPM, -(pz - REGION_Z_MIN) * OFF_PPM);
    ctx.drawImage(offCanvas, 0, 0);
    ctx.restore();

    // Subtle dark edge vignette inside the glass circle
    const vig = ctx.createRadialGradient(
      MAP_CENTER, MAP_CENTER, MAP_RADIUS * 0.52,
      MAP_CENTER, MAP_CENTER, MAP_RADIUS
    );
    vig.addColorStop(0, 'rgba(8, 7, 12, 0)');
    vig.addColorStop(1, 'rgba(8, 7, 12, 0.54)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, MAP_CSS_SIZE, MAP_CSS_SIZE);

    // People dots
    for (let i = 0; i < peopleList.length; i++) {
      const p = peopleList[i];
      if (!p) continue;
      const pt = projectToMap(p.x, p.z, px, pz, cosY, sinY);
      if (pt.x * pt.x + pt.y * pt.y > (MAP_RADIUS + 4) * (MAP_RADIUS + 4)) continue;
      const sx = MAP_CENTER + pt.x;
      const sy = MAP_CENTER + pt.y;

      if (p.talk) {
        // Gold dot with a tiny speech tail
        ctx.fillStyle = COL_INK;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = COL_GOLD;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.moveTo(sx - 2.6, sy + 1.4);
        ctx.lineTo(sx - 3.6, sy + 4.8);
        ctx.lineTo(sx - 0.1, sy + 2.8);
        ctx.closePath();
        ctx.fill();
      } else {
        const r = p.important ? 3.2 : 2.3;
        ctx.fillStyle = COL_INK;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 1.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = p.important ? '#ffe8b8' : COL_CREAM;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Inside-map targets (outside ones are drawn as arrowheads on the rim after unclipping)
    const rimTargets = [];
    for (let i = 0; i < targetList.length; i++) {
      const t = targetList[i];
      if (!t) continue;
      const pt = projectToMap(t.x, t.z, px, pz, cosY, sinY);
      const distPx = Math.hypot(pt.x, pt.y);
      if (distPx > MAP_RADIUS - 5) {
        rimTargets.push({ t, angle: Math.atan2(pt.y, pt.x) });
        continue;
      }
      const sx = MAP_CENTER + pt.x;
      const sy = MAP_CENTER + pt.y;
      const isMain = Boolean(t.main);
      const color = isMain ? COL_VERMILION : COL_GOLD;

      if (isMain && !reduced) {
        const slow = (animTime * 0.52) % 1;
        ctx.strokeStyle = `rgba(255, 77, 31, ${(1 - slow) * 0.65})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, 5 + slow * 11, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (pulseU >= 0) {
        ctx.strokeStyle = `rgba(243, 230, 207, ${(1 - pulseU) * 0.9})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, reduced ? 8 : 5 + pulseU * 14, 0, Math.PI * 2);
        ctx.stroke();
      }

      const r = isMain ? 5.6 : 4.1;
      drawDiamond(ctx, sx, sy, r, color, COL_INK, 1.4);
      if (isMain) drawDiamond(ctx, sx, sy, 2, COL_CREAM, null);
    }

    // Player heading arrow in the middle
    ctx.save();
    ctx.translate(MAP_CENTER, MAP_CENTER);
    ctx.rotate(yaw - bodyYaw);
    ctx.beginPath();
    ctx.moveTo(0, -7.2);
    ctx.lineTo(5.2, 5.4);
    ctx.lineTo(0, 2.7);
    ctx.lineTo(-5.2, 5.4);
    ctx.closePath();
    ctx.fillStyle = COL_CREAM;
    ctx.strokeStyle = COL_INK;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();

    ctx.restore(); // end circle clip

    // Thin double ring frame
    ctx.strokeStyle = 'rgba(8, 7, 12, 0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(MAP_CENTER, MAP_CENTER, MAP_RADIUS + 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(243, 230, 207, 0.62)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(MAP_CENTER, MAP_CENTER, MAP_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(243, 230, 207, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(MAP_CENTER, MAP_CENTER, MAP_RADIUS + 4.2, 0, Math.PI * 2);
    ctx.stroke();

    // Outside-map targets ride the inner rim as arrowheads pointing outward
    for (let i = 0; i < rimTargets.length; i++) {
      const { t, angle } = rimTargets[i];
      const isMain = Boolean(t.main);
      const rRim = MAP_RADIUS - 1;
      const rx = MAP_CENTER + Math.cos(angle) * rRim;
      const ry = MAP_CENTER + Math.sin(angle) * rRim;

      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(angle);
      if (pulseU >= 0) {
        ctx.strokeStyle = `rgba(243, 230, 207, ${(1 - pulseU) * 0.9})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, reduced ? 7 : 4 + pulseU * 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(6.2, 0);
      ctx.lineTo(-4.2, -4.4);
      ctx.lineTo(-2.1, 0);
      ctx.lineTo(-4.2, 4.4);
      ctx.closePath();
      ctx.fillStyle = isMain ? COL_VERMILION : COL_GOLD;
      ctx.strokeStyle = COL_INK;
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }

    // Small 'N' riding on the outer ring (north world = (0, -1))
    const nX = MAP_CENTER - sinY * (MAP_RADIUS + 2.2);
    const nY = MAP_CENTER + cosY * (MAP_RADIUS + 2.2);
    ctx.fillStyle = 'rgba(8, 7, 12, 0.92)';
    ctx.beginPath();
    ctx.arc(nX, nY, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243, 230, 207, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COL_GOLD;
    ctx.font = '700 9.5px "M PLUS 1 Code", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nX, nY + 0.5);
  }

  function updateMarkers(px, pz, camera, width, height) {
    const canProject = Boolean(
      camera
      && camera.projectionMatrix && camera.projectionMatrix.elements
      && camera.matrixWorldInverse && camera.matrixWorldInverse.elements
    );

    const hw = width * 0.5;
    const hh = height * 0.5;
    // Ellipse 8% inside each edge: semi-axes are 0.42 of full width and height
    const rx = width * 0.42;
    const ry = height * 0.42;
    const mv = canProject ? camera.matrixWorldInverse.elements : null;
    const pm = canProject ? camera.projectionMatrix.elements : null;

    for (let i = 0; i < MAX_MARKERS; i++) {
      const m = markerPool[i];
      const t = i < targetList.length ? targetList[i] : null;
      if (!t || !canProject) {
        if (m.shown) {
          m.shown = false;
          m.node.style.opacity = '0';
        }
        continue;
      }

      const tx = t.x || 0;
      const ty = t.y || 0;
      const tz = t.z || 0;

      // Hand-multiply column-major matrixWorldInverse then projectionMatrix
      const vx = mv[0] * tx + mv[4] * ty + mv[8] * tz + mv[12];
      const vy = mv[1] * tx + mv[5] * ty + mv[9] * tz + mv[13];
      const vz = mv[2] * tx + mv[6] * ty + mv[10] * tz + mv[14];
      const vw = mv[3] * tx + mv[7] * ty + mv[11] * tz + mv[15];

      const cx = pm[0] * vx + pm[4] * vy + pm[8] * vz + pm[12] * vw;
      const cy = pm[1] * vx + pm[5] * vy + pm[9] * vz + pm[13] * vw;
      const cw = pm[3] * vx + pm[7] * vy + pm[11] * vz + pm[15] * vw;

      let sx;
      let sy;
      let clamped = false;
      let arrowAngle = 0;

      if (cw > 1e-4) {
        const ndcX = cx / cw;
        const ndcY = cy / cw;
        const rawX = (ndcX * 0.5 + 0.5) * width;
        const rawY = (-ndcY * 0.5 + 0.5) * height;
        const dx = rawX - hw;
        const dy = rawY - hh;
        const er = Math.hypot(dx / rx, dy / ry);
        if (er > 1) {
          sx = hw + dx / er;
          sy = hh + dy / er;
          clamped = true;
          arrowAngle = Math.atan2(dy, dx);
        } else {
          sx = rawX;
          sy = rawY;
        }
      } else {
        // Behind the camera: bias vertically to the bottom rim so turning left/right glides smoothly
        let dx = cx;
        let dy = Math.abs(cy);
        if (Math.hypot(dx, dy) < 1e-4) {
          dx = 0;
          dy = 1;
        }
        const er = Math.hypot(dx / rx, dy / ry);
        sx = hw + dx / er;
        sy = hh + dy / er;
        clamped = true;
        arrowAngle = Math.atan2(dy, dx);
      }

      const distM = Math.hypot(tx - px, tz - pz);
      const roundedDist = Math.round(distM);
      const nearFade = distM < 3.5;
      const isMain = Boolean(t.main);
      const labelText = t.label ? String(t.label) : '';
      const showLabel = isMain && !nearFade && distM < 25 && Boolean(labelText);

      m.shown = !nearFade;
      m.node.style.opacity = nearFade ? '0' : '1';
      m.node.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;

      if (isMain !== m.lastMain) {
        m.lastMain = isMain;
        m.node.classList.toggle('is-main', isMain);
      }
      if (clamped !== m.lastClamped) {
        m.lastClamped = clamped;
        m.node.classList.toggle('is-clamped', clamped);
      }
      if (clamped) {
        m.arrow.style.transform = `translate(-50%, -50%) rotate(${arrowAngle.toFixed(3)}rad) translateX(13px)`;
      }
      if (roundedDist !== m.lastDist) {
        m.lastDist = roundedDist;
        m.dist.textContent = `${roundedDist} m`;
      }
      if (labelText !== m.lastLabel) {
        m.lastLabel = labelText;
        m.label.textContent = labelText;
      }
      if (showLabel !== m.lastLabeled) {
        m.lastLabeled = showLabel;
        m.node.classList.toggle('is-labeled', showLabel);
      }
    }
  }

  function update(dt, state = {}) {
    if (disposed) return;
    const width = Number(state.width) || 0;
    const height = Number(state.height) || 0;
    if (width <= 0 || height <= 0) return;

    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    animTime += delta;

    const px = Number.isFinite(state.x) ? state.x : lastState.x;
    const pz = Number.isFinite(state.z) ? state.z : lastState.z;
    const yaw = Number.isFinite(state.yaw) ? state.yaw : lastState.yaw;
    const bodyYaw = Number.isFinite(state.body) ? state.body : yaw;
    lastState = { x: px, z: pz, yaw, body: bodyYaw };

    updateMarkers(px, pz, state.camera, width, height);

    const now = performance.now();
    if (now - lastDrawMs >= REDRAW_MS) {
      lastDrawMs = now;
      drawMap(px, pz, yaw, bodyYaw);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (pulseTimer !== null) {
      clearTimeout(pulseTimer);
      pulseTimer = null;
    }
    wrap.remove();
    targetList = [];
    peopleList = [];
  }

  // Paint initial frame so the mini map is ready before the first update tick
  drawMap(0, 0, 0, 0);

  return { quest, targets, people, update, pulse, show, dispose };
}
