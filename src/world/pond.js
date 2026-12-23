import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp, lerp, smooth } from '../kit.js';
import { surface, U, COMMON, LIGHTING } from '../surface.js';
import { POND, pondDistance, height } from './terrain.js';

const TAU = Math.PI * 2;
const BRIDGE_HALF_LEN = 10.5;
const BRIDGE_HALF_W = 1.1;
const RAIL_COLOR = '#a8553a';
const DECK_COLOR = '#4e3324';
const DECK_DARK = '#3f281c';
const PLANK_COLORS = ['#5c3b2a', '#523424', '#63402d'];
const STONE_COLORS = ['#7c7a73', '#6e6c65', '#87847c'];

function buildWaterDisc(rx, rz, rings = 24, segs = 72) {
  const positions = [];
  const normals = [];
  const indices = [];

  positions.push(POND.x, POND.level, POND.z);
  normals.push(0, 1, 0);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    // Slightly denser spacing near the middle/shore without wasting rings
    const rad = Math.pow(frac, 0.92);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * TAU;
      positions.push(
        POND.x + Math.cos(a) * rad * rx,
        POND.level,
        POND.z + Math.sin(a) * rad * rz,
      );
      normals.push(0, 1, 0);
    }
  }

  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }

  for (let r = 1; r < rings; r++) {
    const row0 = 1 + (r - 1) * segs;
    const row1 = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      const a = row0 + s;
      const b = row0 + next;
      const c = row1 + s;
      const d = row1 + next;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createWaterMaterial(ripples) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uRipple: { value: ripples },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      uniform vec3 uZenith;
      uniform vec4 uRipple[10];
      varying vec3 vP;

      float waveHeight(vec2 p) {
        vec2 wind = vec2(0.83, 0.55);
        float w1 = vnoise(p * 0.72 - wind * uTime * 0.24);
        float w2 = vnoise(p * 1.65 - wind * uTime * 0.38 + vec2(5.3, 11.7));
        float w3 = vnoise(p * 3.10 - wind * uTime * 0.52 + vec2(19.1, 3.4));
        return w1 * 0.56 + w2 * 0.30 + w3 * 0.14;
      }

      void main() {
        vec3 V = normalize(uEye - vP);
        float eps = 0.08;
        float h0 = waveHeight(vP.xz);
        float hx = waveHeight(vP.xz + vec2(eps, 0.0));
        float hz = waveHeight(vP.xz + vec2(0.0, eps));
        float amp = mix(0.22, 0.34, clamp(uWind, 0.0, 1.0));
        vec3 N = normalize(vec3((h0 - hx) / eps * amp * 0.16, 1.0, (h0 - hz) / eps * amp * 0.16));

        vec3 R = reflect(-V, N);
        R.y = max(R.y, 0.0);
        vec3 skyRefl = mix(uFog, uZenith, smoothstep(0.0, 0.62, R.y));

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.06 + 0.94 * pow(1.0 - ndv, 3.6);

        float skyLum = dot(uSky, vec3(0.3, 0.59, 0.11));
        vec3 deepTint = vec3(0.024, 0.078, 0.082) * (0.28 + skyLum * 1.85);
        vec3 col = mix(deepTint, skyRefl * 0.88, clamp(fresnel * 0.88 + 0.10, 0.0, 1.0));

        // Long broken glitter path towards uSunDir made of horizontal dashes
        vec3 sunD = normalize(uSunDir);
        vec2 sunXZ = normalize(sunD.xz + vec2(1e-5, 0.0));
        vec2 sideXZ = vec2(-sunXZ.y, sunXZ.x);
        vec2 viewXZ = normalize(vP.xz - uEye.xz + vec2(1e-5, 0.0));

        float align = dot(viewXZ, sunXZ);
        float lat = dot(viewXZ, sideXZ);
        float corridor = exp(-lat * lat * 42.0) * smoothstep(0.25, 0.92, align);

        float along = dot(vP.xz, sunXZ);
        float across = dot(vP.xz, sideXZ);
        float nDashA = vnoise(vec2(across * 1.1 + uTime * 0.15, along * 5.6 - uTime * 0.62));
        float nDashB = vnoise(vec2(across * 2.3 - uTime * 0.10, along * 9.2 + uTime * 0.42));
        float dashes = smoothstep(0.55, 0.72, nDashA * 0.65 + nDashB * 0.35);

        vec3 stretchedR = normalize(vec3(R.x, mix(R.y, sunD.y, 0.58), R.z));
        float spec = smoothstep(0.42, 0.96, dot(stretchedR, sunD));
        float sh = shadowAt(vP, vec3(0.0, 1.0, 0.0));
        float glitter = corridor * dashes * (0.35 + 0.65 * spec) * sh;
        col += uSun * glitter * 1.45;

        // Expanding ring ripples
        float rippleBright = 0.0;
        for (int i = 0; i < 10; i++) {
          vec4 rp = uRipple[i];
          if (rp.w > 0.001 && rp.z >= 0.0 && rp.z < 2.8) {
            float d = length(vP.xz - rp.xy);
            float rad = 0.22 + rp.z * 1.4;
            float fade = (1.0 - smoothstep(0.0, 2.8, rp.z)) * rp.w;
            float ring1 = exp(-pow(d - rad, 2.0) / (0.036 + rp.z * 0.012));
            float ring2 = exp(-pow(d - max(rad - 0.38, 0.0), 2.0) / 0.028) * 0.42 * step(0.4, rad);
            rippleBright += (ring1 + ring2) * fade;
          }
        }
        vec3 rippleCol = mix(vec3(0.82, 0.90, 0.95), uSun + uSky + vec3(0.25), 0.45);
        col += rippleCol * min(rippleBright, 1.4) * 0.92;

        col = atmosphere(col, vP);
        gl_FragColor = vec4(col, 16.0);
      }
    `,
  });
}

// Extrudes a box-section curve along X between x0 and x1.
function archedBeam(x0, x1, segs, zMin, zMax, yBotFn, yTopFn) {
  const positions = [];
  const indices = [];
  const ring = (x, yb, yt) => {
    const base = positions.length / 3;
    positions.push(
      x, yt, zMin, // 0 TL
      x, yt, zMax, // 1 TR
      x, yb, zMin, // 2 BL
      x, yb, zMax, // 3 BR
    );
    return base;
  };

  const rings = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    rings.push(ring(lerp(x0, x1, u), yBotFn(u), yTopFn(u)));
  }

  for (let i = 0; i < segs; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    // Top (+Y)
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    // Bottom (-Y)
    indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
    // Front (+Z)
    indices.push(a + 3, b + 3, b + 1, a + 3, b + 1, a + 1);
    // Back (-Z)
    indices.push(a + 2, b + 0, b + 2, a + 2, a + 0, b + 0);
  }

  const s = rings[0];
  const e = rings[segs];
  indices.push(s + 2, s + 3, s + 1, s + 2, s + 1, s + 0);
  indices.push(e + 2, e + 1, e + 3, e + 2, e + 0, e + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBridge(kit, rand) {
  const x0 = POND.x - BRIDGE_HALF_LEN;
  const x1 = POND.x + BRIDGE_HALF_LEN;
  const bz = POND.bridgeZ;

  // Match the lowest ground point across the end width so ends never protrude > 0.04 m above height()
  const endY = (x) => Math.min(height(x, bz), height(x, bz - 0.9), height(x, bz + 0.9)) - 0.005;
  const yL = endY(x0);
  const yR = endY(x1);

  const archCurve = (u) => {
    const uc = clamp(u, 0, 1);
    return lerp(yL, yR, uc) + 1.5 * (0.72 * Math.sin(uc * Math.PI) + 0.28 * 0.5 * (1 - Math.cos(uc * TAU)));
  };

  // Continuous solid deck underneath (extended slightly into the shore bank at both ends for a seamless ramp)
  const ext = 0.25;
  const span = x1 - x0;
  const deckGeo = archedBeam(
    x0 - ext,
    x1 + ext,
    28,
    bz - BRIDGE_HALF_W,
    bz + BRIDGE_HALF_W,
    (u) => {
      const x = lerp(x0 - ext, x1 + ext, u);
      const t = (x - x0) / span;
      const dip = t < 0 ? -0.08 * (-t / (ext / span)) : t > 1 ? -0.08 * ((t - 1) / (ext / span)) : 0;
      return archCurve(t) - 0.22 + dip;
    },
    (u) => {
      const x = lerp(x0 - ext, x1 + ext, u);
      const t = (x - x0) / span;
      const dip = t < 0 ? -0.07 * (-t / (ext / span)) : t > 1 ? -0.07 * ((t - 1) / (ext / span)) : 0;
      return archCurve(t) + dip;
    },
  );
  kit.add(deckGeo, { id: ID.WOOD, color: DECK_COLOR, solid: true });

  // Outer arched stringer beams framing the deck sides
  for (const side of [-1, 1]) {
    const zMin = bz + side * (BRIDGE_HALF_W + 0.06) - 0.07;
    const zMax = bz + side * (BRIDGE_HALF_W + 0.06) + 0.07;
    const stringer = archedBeam(
      x0,
      x1,
      24,
      zMin,
      zMax,
      (u) => archCurve(u) - 0.28,
      (u) => archCurve(u) + 0.04,
    );
    kit.add(stringer, { id: ID.WOOD, color: DECK_DARK, solid: true });
  }

  // Thin plank details on top (solid: false so player glides smoothly on the deck)
  const plankCount = 46;
  const plankGeo = new THREE.BoxGeometry(0.36, 0.025, BRIDGE_HALF_W * 2.02);
  for (let i = 0; i < plankCount; i++) {
    const u = (i + 0.5) / plankCount;
    const x = lerp(x0 + 0.12, x1 - 0.12, u);
    const y = archCurve(u);
    const du = 0.005;
    const dy = archCurve(u + du) - archCurve(u - du);
    const dx = 2 * du * span;
    const tilt = Math.atan2(dy, dx);
    kit.add(plankGeo, {
      id: ID.WOOD,
      color: PLANK_COLORS[i % PLANK_COLORS.length],
      pos: [x, y + 0.006, bz],
      rot: [0, 0, tilt],
      solid: false,
    });
  }

  // Posts and thick curved vermilion handrails (0.95 m high)
  const postCount = 9;
  const postGeo = new THREE.BoxGeometry(0.13, 1.0, 0.13);
  const capGeo = new THREE.CylinderGeometry(0.055, 0.08, 0.12, 8);

  for (const side of [-1, 1]) {
    const rz = bz + side * (BRIDGE_HALF_W + 0.07);

    // Top handrail (0.95 m above deck)
    kit.add(
      archedBeam(x0 - 0.08, x1 + 0.08, 24, rz - 0.075, rz + 0.075, (u) => archCurve(u) + 0.85, (u) => archCurve(u) + 0.96),
      { id: ID.WOOD, color: RAIL_COLOR, solid: true },
    );
    // Mid rail
    kit.add(
      archedBeam(x0, x1, 24, rz - 0.05, rz + 0.05, (u) => archCurve(u) + 0.43, (u) => archCurve(u) + 0.51),
      { id: ID.WOOD, color: RAIL_COLOR, solid: true },
    );

    for (let i = 0; i < postCount; i++) {
      const u = i / (postCount - 1);
      const x = lerp(x0, x1, u);
      const y = archCurve(u);
      const isEnd = i === 0 || i === postCount - 1;
      const h = isEnd ? 1.04 : 0.94;
      kit.add(postGeo, {
        id: ID.WOOD,
        color: RAIL_COLOR,
        pos: [x, y + h * 0.5 - 0.06, rz],
        scale: [isEnd ? 1.15 : 1, h + 0.12, isEnd ? 1.15 : 1],
        solid: true,
      });
      if (isEnd) {
        kit.add(capGeo, {
          id: ID.WOOD,
          color: '#3c3e42',
          pos: [x, y + h + 0.05, rz],
          solid: false,
        });
      }
    }
  }

  // Timber pilings beneath the bridge into the pond bed
  const bedY = POND.level - POND.depth - 0.25;
  const pilingGeo = new THREE.CylinderGeometry(0.11, 0.13, 1, 8);
  for (const u of [0.24, 0.5, 0.76]) {
    const x = lerp(x0, x1, u);
    const topY = archCurve(u) - 0.14;
    const h = Math.max(0.4, topY - bedY);
    for (const side of [-0.95, 0.95]) {
      kit.add(pilingGeo, {
        id: ID.WOOD,
        color: DECK_DARK,
        pos: [x, bedY + h * 0.5, bz + side],
        scale: [1, h, 1],
        solid: false,
      });
    }
  }
}

// Finds a point at angle `theta` around the pond whose pondDistance is near `targetD`.
function samplePondPoint(theta, targetD) {
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  let lo = 0.2;
  let hi = 1.45;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) * 0.5;
    const x = POND.x + ct * mid * POND.rx;
    const z = POND.z + st * mid * POND.rz;
    if (pondDistance(x, z) < targetD) lo = mid;
    else hi = mid;
  }
  const s = (lo + hi) * 0.5;
  return { x: POND.x + ct * s * POND.rx, z: POND.z + st * s * POND.rz };
}

function makeStoneGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const d = 0.84 + 0.14 * Math.sin(x * 3.3 + y * 2.1 - z * 2.5) + 0.08 * Math.cos(y * 4.5 + z * 3.1 + x * 1.7);
    const flatY = y < 0 ? y * 0.68 : y * 0.92;
    p.setXYZ(i, x * d, flatY * d, z * d);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildShoreStones(kit, rand) {
  const stoneGeo = makeStoneGeometry();
  const xEndL = POND.x - BRIDGE_HALF_LEN;
  const xEndR = POND.x + BRIDGE_HALF_LEN;
  const bz = POND.bridgeZ;

  const targetCount = 30; // within 26 to 34
  const placed = [];
  let tries = 0;

  while (placed.length < targetCount && tries < 600) {
    tries++;
    const theta = ((placed.length + tries * 0.17) / targetCount) * TAU + (rand() - 0.5) * 0.45;
    const targetD = 0.88 + rand() * 0.13;
    const { x, z } = samplePondPoint(theta, targetD);

    // Not within 2.5 m of either bridge end (use 2.65 m margin)
    if (Math.hypot(x - xEndL, z - bz) < 2.65) continue;
    if (Math.hypot(x - xEndR, z - bz) < 2.65) continue;

    // Avoid crowding other stones
    const s = placed.length % 3 === 0 ? 0.82 + rand() * 0.62 : 0.36 + rand() * 0.48;
    let overlap = false;
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(x - placed[i].x, z - placed[i].z) < (s + placed[i].s) * 0.72) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;

    const sx = s * (0.85 + rand() * 0.35);
    const sy = s * (0.55 + rand() * 0.35);
    const sz = s * (0.85 + rand() * 0.35);
    const baseHex = STONE_COLORS[Math.floor(rand() * STONE_COLORS.length)];
    const baseCol = new THREE.Color(baseHex);
    const yCenter = height(x, z) - sy * 0.32;

    kit.add(stoneGeo, {
      id: ID.STONE,
      color: (vx, vy) => {
        const k = vy < POND.level + 0.06 ? 0.76 : 0.92 + 0.14 * smooth(yCenter - sy * 0.4, yCenter + sy * 0.6, vy);
        return baseCol.clone().multiplyScalar(k);
      },
      pos: [x, yCenter, z],
      rot: [(rand() - 0.5) * 0.35, rand() * TAU, (rand() - 0.5) * 0.35],
      scale: [sx, sy, sz],
      solid: s >= 0.78,
    });
    placed.push({ x, z, s });
  }
}

function makeBladeGeometry(h, w, lean) {
  const segs = 3;
  const positions = [];
  const indices = [];
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const hw = w * 0.5 * (1 - t * 0.75);
    const y = t * h;
    const z = t * t * lean;
    positions.push(-hw, y, z, hw, y, z);
  }
  positions.push(0, h, lean);
  for (let i = 0; i < segs - 1; i++) {
    const r = i * 2;
    indices.push(r, r + 1, r + 3, r, r + 3, r + 2);
  }
  const last = (segs - 1) * 2;
  indices.push(last, last + 1, last + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildReedsAndLilies(kit, rand) {
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.028, 1, 5);
  const headGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.24, 6);

  // 10 clusters of tall reeds with cattails on the far ends of the oval (north & south)
  const clusterCount = 10;
  for (let c = 0; c < clusterCount; c++) {
    const isNorth = c < 5;
    const baseAngle = isNorth ? -Math.PI * 0.5 : Math.PI * 0.5;
    const spread = ((c % 5) - 2) * 0.24 + (rand() - 0.5) * 0.14;
    const theta = baseAngle + spread;
    const targetD = 0.80 + rand() * 0.14;
    const { x, z } = samplePondPoint(theta, targetD);
    const groundY = Math.min(height(x, z), POND.level - 0.08);
    const rootY = groundY - 0.05;

    const bladeCount = 7 + Math.floor(rand() * 3);
    for (let b = 0; b < bladeCount; b++) {
      const a = rand() * TAU;
      const r = rand() * 0.34;
      const bx = x + Math.cos(a) * r;
      const bz = z + Math.sin(a) * r;
      const h = 1.05 + rand() * 0.72;
      const bladeGeo = makeBladeGeometry(h, 0.075, 0.16 + rand() * 0.22);
      const green = rand() > 0.35 ? '#48602c' : '#5f7132';
      kit.add(bladeGeo, {
        id: ID.GRASS,
        color: green,
        sway: (vx, vy) => clamp((vy - rootY) / h, 0, 1) * 0.4,
        pos: [bx, rootY, bz],
        rot: [0, rand() * TAU, 0],
        solid: false,
      });
    }

    const cattailCount = 2 + (c % 2);
    for (let k = 0; k < cattailCount; k++) {
      const a = rand() * TAU;
      const r = 0.06 + rand() * 0.26;
      const cx = x + Math.cos(a) * r;
      const cz = z + Math.sin(a) * r;
      const h = 1.25 + rand() * 0.48;
      const tiltX = (rand() - 0.5) * 0.14;
      const tiltZ = (rand() - 0.5) * 0.14;
      kit.add(stemGeo, {
        id: ID.GRASS,
        color: '#4e632f',
        sway: (vx, vy) => clamp((vy - rootY) / h, 0, 1) * 0.4,
        pos: [cx, rootY + h * 0.5, cz],
        rot: [tiltX, 0, tiltZ],
        scale: [1, h, 1],
        solid: false,
      });
      kit.add(headGeo, {
        id: ID.GRASS,
        color: '#4b2f1c',
        sway: 0.4,
        pos: [cx - Math.sin(tiltZ) * h * 0.34, rootY + h * 0.84, cz + Math.sin(tiltX) * h * 0.34],
        rot: [tiltX, 0, tiltZ],
        solid: false,
      });
    }
  }

  // 19 lily pads with a V-notch and 5 pale pink lotus flowers
  const padGeo = new THREE.CylinderGeometry(1, 0.96, 0.016, 14, 1, false, 0.26, TAU - 0.52);
  const padPositions = [];
  const padTarget = 19;
  const clusterCenters = [
    { x: POND.x - 2.6, z: POND.z - 5.2 },
    { x: POND.x + 2.8, z: POND.z - 3.6 },
    { x: POND.x + 1.8, z: POND.z + 5.6 },
    { x: POND.x - 3.2, z: POND.z + 4.4 },
  ];

  let padTries = 0;
  while (padPositions.length < padTarget && padTries < 300) {
    padTries++;
    const grp = clusterCenters[padPositions.length % clusterCenters.length];
    const a = rand() * TAU;
    const d = Math.sqrt(rand()) * 2.7;
    const x = grp.x + Math.cos(a) * d;
    const z = grp.z + Math.sin(a) * d;

    if (pondDistance(x, z) > 0.76) continue;
    if (Math.abs(z - POND.bridgeZ) < 1.85) continue;

    const r = 0.24 + rand() * 0.17;
    let close = false;
    for (let i = 0; i < padPositions.length; i++) {
      if (Math.hypot(x - padPositions[i].x, z - padPositions[i].z) < r + padPositions[i].r + 0.08) {
        close = true;
        break;
      }
    }
    if (close) continue;

    const padColor = rand() > 0.4 ? '#356831' : '#467a3a';
    kit.add(padGeo, {
      id: ID.LEAF,
      color: padColor,
      pos: [x, POND.level + 0.014, z],
      rot: [0, rand() * TAU, 0],
      scale: [r, 1, r * (0.9 + rand() * 0.18)],
      solid: false,
    });
    padPositions.push({ x, z, r });
  }

  // Pale pink lotus flowers on 5 of the lily pads
  const petalGeo = new THREE.SphereGeometry(0.055, 5, 4);
  petalGeo.scale(0.65, 0.25, 1.5);
  const centerGeo = new THREE.SphereGeometry(0.036, 6, 4);
  const lotusIndices = [0, 3, 7, 11, 15];

  for (const idx of lotusIndices) {
    const pad = padPositions[idx];
    if (!pad) continue;
    const fx = pad.x + (rand() - 0.5) * 0.06;
    const fz = pad.z + (rand() - 0.5) * 0.06;
    const fy = POND.level + 0.032;

    kit.add(centerGeo, {
      id: ID.LEAF,
      color: '#f2c94c',
      pos: [fx, fy + 0.015, fz],
      solid: false,
    });

    for (let ring = 0; ring < 2; ring++) {
      const petals = ring === 0 ? 6 : 5;
      const tilt = ring === 0 ? 0.32 : 0.72;
      const rad = ring === 0 ? 0.085 : 0.058;
      const col = ring === 0 ? '#f4b6c8' : '#fde2ea';
      for (let p = 0; p < petals; p++) {
        const a = (p / petals) * TAU + ring * 0.4;
        kit.add(petalGeo, {
          id: ID.LEAF,
          color: col,
          pos: [fx + Math.sin(a) * rad, fy + ring * 0.018, fz + Math.cos(a) * rad],
          rot: [-tilt, a, 0],
          solid: false,
        });
      }
    }
  }
}

// Smooth tapered koi body (nose at +Z, peduncle at -Z) + dorsal & side fins; separate tail mesh.
function buildKoiGeometries(variant, fishIndex) {
  const kit = new Kit();
  const lenRings = 11;
  const radSegs = 10;
  const zNose = 0.40;
  const zTail = -0.35;

  const positions = [];
  const indices = [];

  positions.push(0, 0, zNose);
  for (let i = 1; i < lenRings; i++) {
    const t = i / lenRings;
    const z = lerp(zNose, zTail, t);
    const shape = Math.sin(Math.pow(t, 0.62) * Math.PI);
    const rx = (0.125 * shape * (1 - 0.42 * t) + 0.016) * (t > 0.85 ? lerp(1, 0.65, (t - 0.85) / 0.15) : 1);
    const ry = (0.148 * shape * (1 - 0.30 * t) + 0.024) * (t > 0.85 ? lerp(1, 0.75, (t - 0.85) / 0.15) : 1);
    const cy = 0.016 * Math.sin(t * Math.PI);

    for (let j = 0; j < radSegs; j++) {
      const a = (j / radSegs) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dorsalSharp = sa > 0 ? 1 + 0.12 * sa : 0.92;
      positions.push(ca * rx, cy + sa * ry * dorsalSharp, z);
    }
  }
  const endPole = positions.length / 3;
  positions.push(0, 0, zTail);

  for (let j = 0; j < radSegs; j++) {
    const next = (j + 1) % radSegs;
    indices.push(0, 1 + j, 1 + next);
  }
  for (let i = 0; i < lenRings - 2; i++) {
    const row0 = 1 + i * radSegs;
    const row1 = 1 + (i + 1) * radSegs;
    for (let j = 0; j < radSegs; j++) {
      const next = (j + 1) % radSegs;
      indices.push(row0 + j, row1 + next, row0 + next, row0 + j, row1 + j, row1 + next);
    }
  }
  const lastRow = 1 + (lenRings - 2) * radSegs;
  for (let j = 0; j < radSegs; j++) {
    const next = (j + 1) % radSegs;
    indices.push(lastRow + j, endPole, lastRow + next);
  }

  const bodyTube = new THREE.BufferGeometry();
  bodyTube.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bodyTube.setIndex(indices);
  bodyTube.computeVertexNormals();

  // Dorsal fin
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      -0.01, 0.12, 0.10,
      0.01, 0.12, 0.10,
      0.0, 0.22, -0.04,
      0.0, 0.18, -0.19,
      -0.008, 0.08, -0.16,
      0.008, 0.08, -0.16,
    ], 3),
  );
  dorsal.setIndex([
    0, 2, 4, 2, 3, 4,
    1, 5, 2, 2, 5, 3,
    0, 1, 2, 4, 3, 5,
  ]);
  dorsal.computeVertexNormals();

  // Pectoral side fins
  const makeSideFin = (sign) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([
        sign * 0.09, -0.02, 0.13,
        sign * 0.08, -0.04, 0.03,
        sign * 0.23, -0.08, -0.02,
        sign * 0.19, -0.08, -0.11,
      ], 3),
    );
    if (sign > 0) g.setIndex([0, 2, 1, 1, 2, 3, 0, 1, 2, 1, 3, 2]);
    else g.setIndex([0, 1, 2, 1, 3, 2, 0, 2, 1, 1, 2, 3]);
    g.computeVertexNormals();
    return g;
  };

  const cOrange = new THREE.Color('#ff7a2a');
  const cWhite = new THREE.Color('#fff0dc');
  const cGold = new THREE.Color('#ffc23d');

  const bodyColorFn = (x, y, z) => {
    const belly = smooth(-0.12, 0.06, y);
    if (variant === 0) return cOrange.clone().multiplyScalar(0.84 + 0.22 * belly);
    if (variant === 1) return cWhite.clone().multiplyScalar(0.86 + 0.16 * belly);
    if (variant === 2) return cGold.clone().multiplyScalar(0.84 + 0.22 * belly);
    // White with orange patches (Kohaku)
    const p = Math.sin(z * 11.5 + fishIndex * 2.1) + 0.65 * Math.cos(x * 16.0 - z * 6.5 + fishIndex * 1.3);
    const patch = smooth(0.05, 0.32, p);
    return cWhite.clone().lerp(cOrange, patch).multiplyScalar(0.86 + 0.16 * belly);
  };

  const finColor = variant === 0 ? '#ffa15c' : variant === 2 ? '#ffe082' : '#fff5e6';

  kit.add(bodyTube, { id: ID.FISH, emissive: 0.25, color: bodyColorFn, solid: false });
  kit.add(dorsal, { id: ID.FISH, emissive: 0.25, color: finColor, solid: false });
  kit.add(makeSideFin(1), { id: ID.FISH, emissive: 0.25, color: finColor, solid: false });
  kit.add(makeSideFin(-1), { id: ID.FISH, emissive: 0.25, color: finColor, solid: false });

  const bodyGeo = kit.build();

  // Separate forked tail fin centered at pivot (0, 0, 0) extending to z = -0.26
  const tailRaw = new THREE.BufferGeometry();
  tailRaw.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      -0.012, 0.032, 0.01,   // 0 root top left
      0.012, 0.032, 0.01,    // 1 root top right
      -0.012, -0.032, 0.01,  // 2 root bot left
      0.012, -0.032, 0.01,   // 3 root bot right
      0.0, 0.135, -0.25,     // 4 upper tip
      0.0, 0.0, -0.15,       // 5 fork notch
      0.0, -0.125, -0.24,    // 6 lower tip
    ], 3),
  );
  tailRaw.setIndex([
    0, 4, 5, 0, 5, 2,
    1, 5, 4, 1, 3, 5,
    2, 5, 6, 3, 6, 5,
    0, 1, 4, 2, 6, 3,
  ]);
  tailRaw.computeVertexNormals();

  const tailKit = new Kit();
  tailKit.add(tailRaw, { id: ID.FISH, emissive: 0.25, color: finColor, solid: false });
  const tailGeo = tailKit.build();

  return { bodyGeo, tailGeo };
}

function createSplashSystem() {
  const count = 160;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) positions[i * 3 + 1] = -999;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */ `
      void main() {
        if (position.y < -100.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }
        vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
        float d = max(length(mv.xyz), 0.1);
        gl_PointSize = clamp(26.0 / d, 2.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uSky;
      void main() {
        if (length(gl_PointCoord - 0.5) > 0.5) discard;
        float light = clamp(dot(uSky + uSun * 0.45, vec3(0.3, 0.59, 0.11)), 0.22, 1.25);
        vec3 col = vec3(0.96, 0.90, 0.78) * light + uSun * 0.18;
        gl_FragColor = vec4(col, 16.0);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const vz = new Float32Array(count);
  const active = new Uint8Array(count);
  let cursor = 0;

  function spawn(x, y, z, num, speedH, speedV, rand) {
    for (let i = 0; i < num; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % count;
      const a = rand() * TAU;
      const r = (0.35 + rand() * 0.65) * speedH;
      positions[idx * 3] = x + (rand() - 0.5) * 0.18;
      positions[idx * 3 + 1] = y + rand() * 0.08;
      positions[idx * 3 + 2] = z + (rand() - 0.5) * 0.18;
      vx[idx] = Math.cos(a) * r;
      vy[idx] = speedV * (0.65 + rand() * 0.55);
      vz[idx] = Math.sin(a) * r;
      active[idx] = 1;
    }
    geo.attributes.position.needsUpdate = true;
  }

  function update(dt) {
    let dirty = false;
    for (let i = 0; i < count; i++) {
      if (!active[i]) continue;
      dirty = true;
      vy[i] -= 9.8 * dt;
      positions[i * 3] += vx[i] * dt;
      positions[i * 3 + 1] += vy[i] * dt;
      positions[i * 3 + 2] += vz[i] * dt;
      if (positions[i * 3 + 1] < POND.level - 0.05 && vy[i] < 0) {
        active[i] = 0;
        positions[i * 3 + 1] = -999;
      }
    }
    if (dirty) geo.attributes.position.needsUpdate = true;
  }

  return { points, spawn, update };
}

export function createPond() {
  const rand = rng(42817);
  const group = new THREE.Group();
  group.name = 'pond';

  // 1. Water surface + ripple ring buffer
  const ripples = Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 99, 0));
  let rippleCursor = 0;
  function addRipple(x, z, strength = 1.0) {
    ripples[rippleCursor].set(x, z, 0, strength);
    rippleCursor = (rippleCursor + 1) % ripples.length;
  }

  const waterGeo = buildWaterDisc(POND.rx * 1.18, POND.rz * 1.18, 24, 72);
  const waterMat = createWaterMaterial(ripples);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'pondWater';
  group.add(waterMesh);

  // 2. Bridge & shore stones (both cast shadows via layer 1)
  const structureKit = new Kit();
  buildBridge(structureKit, rand);
  buildShoreStones(structureKit, rand);

  const structureMesh = new THREE.Mesh(structureKit.build(), surface);
  structureMesh.layers.enable(1);
  structureMesh.name = 'pondStructure';
  group.add(structureMesh);

  const solid = mergeGeometries(structureKit.solids);
  solid.computeBoundingBox();
  solid.computeBoundingSphere();

  // 3. Reeds, cattails, lily pads & lotus flowers (non-solid, no shadow casting)
  const foliageKit = new Kit();
  buildReedsAndLilies(foliageKit, rand);
  const foliageMesh = new THREE.Mesh(foliageKit.build(), surface);
  foliageMesh.name = 'pondFoliage';
  group.add(foliageMesh);

  // 4. Splash droplets pool
  const splash = createSplashSystem();
  group.add(splash.points);

  // 5. 12 Koi fish
  const fishes = [];
  const fishGroup = new THREE.Group();
  fishGroup.name = 'pondKoi';
  group.add(fishGroup);

  for (let i = 0; i < 12; i++) {
    const variant = i % 4;
    const { bodyGeo, tailGeo } = buildKoiGeometries(variant, i);
    const restPos = new Float32Array(bodyGeo.attributes.position.array);

    const bodyMesh = new THREE.Mesh(bodyGeo, surface);
    bodyMesh.frustumCulled = false;
    bodyMesh.layers.enable(1);

    const tailMesh = new THREE.Mesh(tailGeo, surface);
    tailMesh.frustumCulled = false;
    tailMesh.layers.enable(1);
    tailMesh.position.set(0, 0, -0.34);
    bodyMesh.add(tailMesh);

    const scale = 0.75 + rand() * 0.25;
    bodyMesh.scale.setScalar(scale);

    // Spawn well inside pondDistance < 0.72 and away from bridge ends
    let fx = POND.x;
    let fz = POND.z;
    for (let t = 0; t < 40; t++) {
      const a = rand() * TAU;
      const r = Math.sqrt(rand()) * 0.65;
      const tx = POND.x + Math.cos(a) * r * POND.rx;
      const tz = POND.z + Math.sin(a) * r * POND.rz;
      if (pondDistance(tx, tz) < 0.72) {
        fx = tx;
        fz = tz;
        break;
      }
    }

    const yaw = rand() * TAU;
    const baseSpeed = 0.65 + rand() * 0.42;
    const fish = {
      x: fx,
      y: POND.level - 0.085 * scale,
      z: fz,
      yaw,
      speed: baseSpeed,
      baseSpeed,
      turnSign: rand() < 0.5 ? 1 : -1,
      turnPhase: rand() * TAU,
      phase: rand() * TAU,
      scale,
      bodyMesh,
      tailMesh,
      bodyGeo,
      restPos,
      jumping: false,
      jumpT: 0,
      jumpDur: 1,
      jumpH: 1.3,
      startX: 0,
      startZ: 0,
      endX: 0,
      endZ: 0,
      curlDir: 1,
    };

    bodyMesh.position.set(fish.x, fish.y, fish.z);
    bodyMesh.rotation.set(0, fish.yaw, 0, 'YXZ');
    fishGroup.add(bodyMesh);
    fishes.push(fish);
  }

  let jumpTimer = 1.2 + rand() * 2.0;
  let heroStillTime = 0;
  let hasPrevHero = false;
  let wasInWater = false;
  const prevHero = new THREE.Vector3();
  const lastSplashPos = new THREE.Vector3();

  function restoreFishMesh(fish) {
    const pos = fish.bodyGeo.attributes.position;
    pos.array.set(fish.restPos);
    pos.needsUpdate = true;
    fish.bodyGeo.computeVertexNormals();
  }

  function curlFishMesh(fish, u) {
    const pos = fish.bodyGeo.attributes.position;
    const arr = pos.array;
    const rest = fish.restPos;
    const bendAmp = Math.sin(u * Math.PI);
    const latWave = Math.sin(u * Math.PI * 2.2) * fish.curlDir;
    for (let i = 0; i < arr.length; i += 3) {
      const rx = rest[i];
      const ry = rest[i + 1];
      const rz = rest[i + 2];
      const s = clamp((0.40 - rz) / 0.75, 0, 1);
      const offset = s - 0.38;
      const arch = -0.22 * bendAmp * offset * offset;
      const curlX = 0.16 * latWave * offset * offset;
      arr[i] = rx + curlX;
      arr[i + 1] = ry + arch;
      arr[i + 2] = rz;
    }
    pos.needsUpdate = true;
    fish.bodyGeo.computeVertexNormals();
  }

  function tryLaunchJump(hero) {
    const hx = hero ? hero.x : POND.x;
    const hz = hero ? hero.z : POND.z;

    // Sort indices by distance to hero so we prefer the half nearest to the hero
    let bestFish = null;
    let bestDirX = 1;
    let bestDirZ = 0;
    let bestLen = 2.0;
    let bestScore = Infinity;

    // Find median hero distance among non-jumping fish
    let dSum = 0;
    let avail = 0;
    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i];
      if (f.jumping) continue;
      avail++;
      dSum += Math.hypot(f.x - hx, f.z - hz);
    }
    if (!avail) return;
    const avgDist = dSum / avail;

    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i];
      if (f.jumping) continue;
      if (pondDistance(f.x, f.z) > 0.76) continue;
      if (Math.abs(f.z - POND.bridgeZ) < 1.7) continue;

      const dHero = Math.hypot(f.x - hx, f.z - hz);
      // Vector from hero to fish; perpendiculars give sideways leaps as seen from the hero
      const invD = 1 / Math.max(dHero, 0.01);
      const toX = (f.x - hx) * invD;
      const toZ = (f.z - hz) * invD;

      const sideSign = rand() < 0.5 ? 1 : -1;
      for (let attempt = 0; attempt < 4; attempt++) {
        const sgn = attempt % 2 === 0 ? sideSign : -sideSign;
        const jitter = (attempt >= 2 ? 0.55 : 0.22) * (rand() - 0.5);
        const px = -toZ * sgn;
        const pz = toX * sgn;
        const ca = Math.cos(jitter);
        const sa = Math.sin(jitter);
        const dx = px * ca - pz * sa;
        const dz = px * sa + pz * ca;

        const len = 1.6 + rand() * 1.0;
        const ex = f.x + dx * len;
        const ez = f.z + dz * len;
        const mx = f.x + dx * len * 0.5;
        const mz = f.z + dz * len * 0.5;

        if (pondDistance(ex, ez) > 0.76) continue;
        if (Math.abs(ez - POND.bridgeZ) < 1.75 || Math.abs(mz - POND.bridgeZ) < 1.45) continue;

        // Strong preference for the half nearest to the hero
        const halfPenalty = dHero <= avgDist ? 0 : 12;
        const score = dHero + halfPenalty + rand() * 2.5;
        if (score < bestScore) {
          bestScore = score;
          bestFish = f;
          bestDirX = dx;
          bestDirZ = dz;
          bestLen = len;
        }
        break;
      }
    }

    if (!bestFish) return;

    const H = 1.0 + rand() * 0.7;
    const dur = 2 * Math.sqrt((2 * H) / 9.8);
    bestFish.jumping = true;
    bestFish.jumpT = 0;
    bestFish.jumpDur = dur;
    bestFish.jumpH = H;
    bestFish.startX = bestFish.x;
    bestFish.startZ = bestFish.z;
    bestFish.endX = bestFish.x + bestDirX * bestLen;
    bestFish.endZ = bestFish.z + bestDirZ * bestLen;
    bestFish.yaw = Math.atan2(bestDirX, bestDirZ);
    bestFish.curlDir = rand() < 0.5 ? 1 : -1;

    addRipple(bestFish.startX, bestFish.startZ, 1.0);
    splash.spawn(bestFish.startX, POND.level + 0.04, bestFish.startZ, 28, 1.4, 3.0, rand);
  }

  function update(dt, time, hero) {
    const stepDt = Math.min(dt, 0.05);

    // Age ripples
    for (let i = 0; i < ripples.length; i++) {
      if (ripples[i].w > 0) {
        ripples[i].z += stepDt;
        if (ripples[i].z >= 2.8) ripples[i].w = 0;
      }
    }

    // Hero water interaction & bridge standing detection
    let heroInWater = false;
    let heroOnBridge = false;
    if (hero) {
      if (!hasPrevHero) {
        prevHero.copy(hero);
        lastSplashPos.copy(hero);
        hasPrevHero = true;
      }
      const moved = Math.hypot(hero.x - prevHero.x, hero.z - prevHero.z);
      const heroSpeed = stepDt > 1e-4 ? moved / stepDt : 0;
      prevHero.copy(hero);

      const groundY = height(hero.x, hero.z);
      heroInWater = pondDistance(hero.x, hero.z) < 1.1 && groundY < POND.level - 0.1 && hero.y < POND.level;
      heroOnBridge =
        Math.abs(hero.z - POND.bridgeZ) < 1.45 &&
        hero.x >= POND.x - BRIDGE_HALF_LEN &&
        hero.x <= POND.x + BRIDGE_HALF_LEN &&
        hero.y > POND.level + 0.05;

      if (heroOnBridge && heroSpeed < 0.25) heroStillTime += stepDt;
      else heroStillTime = Math.max(0, heroStillTime - stepDt * 2.5);

      if (heroInWater) {
        if (!wasInWater) {
          addRipple(hero.x, hero.z, 0.9);
          splash.spawn(hero.x, POND.level + 0.04, hero.z, 12, 1.1, 2.0, rand);
          lastSplashPos.copy(hero);
        } else {
          const walked = Math.hypot(hero.x - lastSplashPos.x, hero.z - lastSplashPos.z);
          if (walked >= 0.35) {
            addRipple(hero.x, hero.z, 0.85);
            splash.spawn(hero.x, POND.level + 0.04, hero.z, 10, 0.95, 1.85, rand);
            lastSplashPos.copy(hero);
          }
        }
      }
      wasInWater = heroInWater;
    }

    const gatherActive = heroOnBridge && heroStillTime > 0.6;

    // Periodic koi jump
    jumpTimer -= stepDt;
    if (jumpTimer <= 0) {
      tryLaunchJump(hero);
      jumpTimer = 1.2 + rand() * 2.0;
    }

    // Update all 12 koi
    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i];
      if (f.jumping) {
        f.jumpT += stepDt;
        const u = clamp(f.jumpT / f.jumpDur, 0, 1);
        f.x = lerp(f.startX, f.endX, u);
        f.z = lerp(f.startZ, f.endZ, u);
        f.y = POND.level - 0.06 + 4 * f.jumpH * u * (1 - u);

        const vh = Math.hypot(f.endX - f.startX, f.endZ - f.startZ) / f.jumpDur;
        const vy = (4 * f.jumpH * (1 - 2 * u)) / f.jumpDur;
        const pitch = Math.atan2(vy, Math.max(vh, 0.01));

        f.bodyMesh.position.set(f.x, f.y, f.z);
        f.bodyMesh.rotation.set(-pitch, f.yaw, f.curlDir * 0.22 * Math.sin(u * Math.PI), 'YXZ');
        f.tailMesh.rotation.y = Math.sin(u * Math.PI * 3.0) * 0.55;
        curlFishMesh(f, u);

        if (u >= 1) {
          f.jumping = false;
          f.y = POND.level - 0.085 * f.scale;
          f.bodyMesh.position.set(f.x, f.y, f.z);
          f.bodyMesh.rotation.set(0, f.yaw, 0, 'YXZ');
          restoreFishMesh(f);
          addRipple(f.endX, f.endZ, 1.15);
          splash.spawn(f.endX, POND.level + 0.04, f.endZ, 34, 1.65, 3.2, rand);
        }
        continue;
      }

      // Swimming steering: gentle loops + shore avoidance + hero scatter / bridge gather
      let desiredYaw = f.yaw + f.turnSign * (0.28 + 0.18 * Math.sin(time * 0.45 + f.turnPhase)) * stepDt;
      let targetSpeed = f.baseSpeed;
      let turnRate = 1.6;

      // Scatter when hero is in water (within 4.5 m) or within 2 m of the fish
      let scattering = false;
      if (hero) {
        const dx = f.x - hero.x;
        const dz = f.z - hero.z;
        const dXZ = Math.hypot(dx, dz);
        const d3 = Math.hypot(dx, f.y - hero.y, dz);
        if ((heroInWater && dXZ < 4.5) || (!heroOnBridge && dXZ < 2.0) || d3 < 2.0) {
          desiredYaw = Math.atan2(dx, dz);
          targetSpeed = 2.45;
          turnRate = 5.5;
          scattering = true;
        }
      }

      // Gather loosely near the bridge when hero stands still on it
      if (!scattering && gatherActive && hero) {
        const side = f.z >= POND.bridgeZ ? 1 : -1;
        const gx = clamp(hero.x, POND.x - 4.8, POND.x + 4.8) + Math.sin(i * 2.1 + time * 0.25) * 1.6;
        const gz = POND.bridgeZ + side * (2.0 + (i % 3) * 0.85);
        const toGx = gx - f.x;
        const toGz = gz - f.z;
        if (Math.hypot(toGx, toGz) > 1.3) {
          const gYaw = Math.atan2(toGx, toGz);
          const diffG = Math.atan2(Math.sin(gYaw - desiredYaw), Math.cos(gYaw - desiredYaw));
          desiredYaw += diffG * 0.65;
          targetSpeed = 0.88;
        } else {
          targetSpeed = 0.45;
        }
      }

      // Avoid shore using pondDistance < 0.8
      const lookAhead = 0.9;
      const ax = f.x + Math.sin(f.yaw) * lookAhead;
      const az = f.z + Math.cos(f.yaw) * lookAhead;
      const dNow = pondDistance(f.x, f.z);
      const dAhead = pondDistance(ax, az);
      if (dNow >= 0.76 || dAhead >= 0.8) {
        const inYaw = Math.atan2(POND.x - f.x, POND.z - f.z);
        desiredYaw = inYaw + f.turnSign * 0.35;
        turnRate = Math.max(turnRate, 4.2);
      }

      const diff = Math.atan2(Math.sin(desiredYaw - f.yaw), Math.cos(desiredYaw - f.yaw));
      f.yaw += clamp(diff, -turnRate * stepDt, turnRate * stepDt);
      f.speed = lerp(f.speed, targetSpeed, 1 - Math.exp(-3.5 * stepDt));

      const nx = f.x + Math.sin(f.yaw) * f.speed * stepDt;
      const nz = f.z + Math.cos(f.yaw) * f.speed * stepDt;
      if (pondDistance(nx, nz) < 0.8 || pondDistance(nx, nz) < dNow) {
        f.x = nx;
        f.z = nz;
      } else {
        f.yaw += f.turnSign * 2.2 * stepDt;
      }

      f.phase += (3.8 + f.speed * 4.6) * stepDt;
      f.y = POND.level - 0.085 * f.scale + Math.sin(f.phase * 0.5) * 0.008;

      f.bodyMesh.position.set(f.x, f.y, f.z);
      f.bodyMesh.rotation.set(0, f.yaw + Math.sin(f.phase) * 0.055, 0, 'YXZ');
      f.tailMesh.rotation.y = Math.sin(f.phase) * (scattering ? 0.52 : 0.34);
    }

    splash.update(stepDt);
  }

  return { group, solid, update };
}
