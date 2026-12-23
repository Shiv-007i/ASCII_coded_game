import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng } from '../kit.js';
import { PLACES, height } from './terrain.js';

const C = {
  roof: '#2e3a44',
  torii: '#a8553a',
  wall: '#5b4030',
  pillar: '#7a4a34',
  trim: '#422c21',
  deck: '#6a4430',
  stone: '#8b8a84',
  stoneDark: '#74736d',
  light: '#ffb45e',
  rope: '#c4ab72',
  shide: '#ede8dc',
  bronze: '#484d52',
};

function placeMatrix(place) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(place.x, place.y, place.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), place.rot),
    new THREE.Vector3(1, 1, 1),
  );
}

function localToWorld(place, lx, lz) {
  const c = Math.cos(place.rot);
  const s = Math.sin(place.rot);
  return { x: place.x + lx * c + lz * s, z: place.z - lx * s + lz * c };
}

function groundOffset(place, lx, lz) {
  const w = localToWorld(place, lx, lz);
  return height(w.x, w.z) - place.y;
}

function addCircleRow(colliders, place, x0, z0, x1, z1, r, step) {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const count = Math.max(1, Math.round(dist / step));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const w = localToWorld(place, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    colliders.push({ x: w.x, z: w.z, r });
  }
}

// Concave hip roof grid with upturned corner eaves and 0.25 m rim thickness.
export function curvedRoof(width, depth, height, lift, segments = 12) {
  const segs = Math.max(2, Math.round(segments));
  const thickness = 0.25;
  const hx = width * 0.5;
  const hz = depth * 0.5;
  const ridgeX = hx >= hz ? hx - hz : 0;
  const ridgeZ = hz > hx ? hz - hx : 0;
  const span = Math.min(hx, hz);

  const evalY = (x, z) => {
    const dx = Math.max(0, Math.abs(x) - ridgeX);
    const dz = Math.max(0, Math.abs(z) - ridgeZ);
    const s = Math.min(1, Math.max(dx, dz) / span);
    const u = x / hx;
    const v = z / hz;
    const slope = height * Math.pow(Math.max(0, 1 - s), 1.85);
    const corner = lift * (u * u) * (v * v);
    return slope + corner;
  };

  const positions = [];
  const indices = [];
  const pushV = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  const row = segs + 1;
  const topBase = 0;
  for (let iz = 0; iz <= segs; iz++) {
    const vz = iz / segs - 0.5;
    const z = vz * depth;
    for (let ix = 0; ix <= segs; ix++) {
      const ux = ix / segs - 0.5;
      const x = ux * width;
      pushV(x, evalY(x, z), z);
    }
  }

  const botBase = positions.length / 3;
  for (let i = 0; i < row * row; i++) {
    positions.push(positions[i * 3], positions[i * 3 + 1] - thickness, positions[i * 3 + 2]);
  }

  // Split quad diagonals symmetrically across all 4 quadrants so hip ridges stay crisp.
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      const sameSign = (ix + 0.5 < segs * 0.5) === (iz + 0.5 < segs * 0.5);
      if (sameSign) {
        indices.push(topBase + a, topBase + c, topBase + d, topBase + a, topBase + d, topBase + b);
        indices.push(botBase + a, botBase + d, botBase + c, botBase + a, botBase + b, botBase + d);
      } else {
        indices.push(topBase + a, topBase + c, topBase + b, topBase + b, topBase + c, topBase + d);
        indices.push(botBase + a, botBase + b, botBase + c, botBase + b, botBase + d, botBase + c);
      }
    }
  }

  const addRim = (coords, flip) => {
    const base = positions.length / 3;
    for (const [x, y, z] of coords) pushV(x, y, z);
    for (const [x, y, z] of coords) pushV(x, y - thickness, z);
    const n = coords.length;
    for (let i = 0; i < n - 1; i++) {
      const t0 = base + i;
      const t1 = base + i + 1;
      const b0 = base + n + i;
      const b1 = base + n + i + 1;
      if (flip) indices.push(t0, t1, b0, t1, b1, b0);
      else indices.push(t0, b0, t1, t1, b0, b1);
    }
  };

  const front = [], back = [], right = [], left = [];
  for (let i = 0; i <= segs; i++) {
    const x = (i / segs - 0.5) * width;
    const z = (i / segs - 0.5) * depth;
    front.push([x, evalY(x, hz), hz]);
    back.push([x, evalY(x, -hz), -hz]);
    right.push([hx, evalY(hx, z), z]);
    left.push([-hx, evalY(-hx, z), z]);
  }
  addRim(front, false);
  addRim(back, true);
  addRim(right, true);
  addRim(left, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Upward-curving trapezoidal beam along X for torii kasagi/shimaki and ridge beams.
function curvedBeam(len, wBottom, wTop, beamH, curveLift, segments = 12, endFlare = 0) {
  const segs = Math.max(2, Math.round(segments));
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const u = (i / segs) * 2 - 1;
    const xB = u * (len * 0.5);
    const xT = xB + u * endFlare;
    const yB = curveLift * Math.pow(Math.abs(u), 2.2);
    const yT = yB + beamH;
    pts.push({ xB, xT, yB, yT });
  }

  const positions = [];
  const indices = [];
  const pushV = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  const addStrip = (row0, row1, flip) => {
    const base = positions.length / 3;
    for (const p of row0) pushV(p[0], p[1], p[2]);
    for (const p of row1) pushV(p[0], p[1], p[2]);
    const n = row0.length;
    for (let i = 0; i < n - 1; i++) {
      const a0 = base + i, a1 = base + i + 1;
      const b0 = base + n + i, b1 = base + n + i + 1;
      if (flip) indices.push(a0, a1, b0, a1, b1, b0);
      else indices.push(a0, b0, a1, a1, b0, b1);
    }
  };

  const hb = wBottom * 0.5;
  const ht = wTop * 0.5;
  const flT = pts.map((p) => [p.xT, p.yT, ht]);
  const blT = pts.map((p) => [p.xT, p.yT, -ht]);
  const flB = pts.map((p) => [p.xB, p.yB, hb]);
  const blB = pts.map((p) => [p.xB, p.yB, -hb]);

  addStrip(blT, flT, false);
  addStrip(blB, flB, true);
  addStrip(flT, flB, false);
  addStrip(blT, blB, true);

  const addCap = (p, flip) => {
    const bt = pushV(p.xT, p.yT, -ht);
    const ft = pushV(p.xT, p.yT, ht);
    const fb = pushV(p.xB, p.yB, hb);
    const bb = pushV(p.xB, p.yB, -hb);
    if (flip) indices.push(bt, bb, ft, ft, bb, fb);
    else indices.push(bt, ft, bb, ft, fb, bb);
  };
  addCap(pts[0], true);
  addCap(pts[segs], false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Myojin torii: inward-leaning posts, curved kasagi + cap, shimaki, nuki, centre plaque.
export function torii(width, height) {
  const kit = new Kit();
  const halfSpan = width * 0.34;
  const postR = Math.max(0.16, height * 0.048);
  const postH = height * 0.94;
  const lean = 0.065;
  const baseH = Math.max(0.32, height * 0.085);

  const postGeo = new THREE.CylinderGeometry(postR * 0.86, postR, postH, 12);
  const baseGeo = new THREE.CylinderGeometry(postR * 1.25, postR * 1.48, baseH + 0.16, 10);

  for (const side of [-1, 1]) {
    const xBase = side * halfSpan;
    const xMid = xBase - side * Math.sin(lean) * (postH * 0.5);
    kit.add(baseGeo, { color: C.stone, id: ID.STONE, pos: [xBase, (baseH - 0.16) * 0.5, 0] });
    kit.add(postGeo, {
      color: C.torii, id: ID.WOOD,
      pos: [xMid, postH * 0.5, 0],
      rot: [0, 0, side * lean],
    });
  }

  // Lower tie beam (nuki) + wedges
  const nukiY = height * 0.72;
  const nukiH = Math.max(0.26, height * 0.062);
  const nukiD = Math.max(0.18, height * 0.042);
  const nukiW = width * 0.84;
  kit.add(new THREE.BoxGeometry(nukiW, nukiH, nukiD), {
    color: C.torii, id: ID.WOOD, pos: [0, nukiY, 0],
  });
  for (const side of [-1, 1]) {
    const xPost = side * (halfSpan - Math.sin(lean) * nukiY);
    kit.add(new THREE.BoxGeometry(postR * 3.1, nukiH * 1.32, nukiD * 1.25), {
      color: C.trim, id: ID.WOOD, pos: [xPost, nukiY + 0.02, 0],
    });
  }

  // Second beam (shimaki) and curved top beam (kasagi) with dark roof cap
  const shimakiY = height * 0.875;
  const shimakiH = Math.max(0.20, height * 0.048);
  const shimakiD = Math.max(0.24, height * 0.056);
  const curveLift = height * 0.068;
  kit.add(curvedBeam(width * 0.92, shimakiD, shimakiD * 1.06, shimakiH, curveLift * 0.75, 12, shimakiH * 0.3), {
    color: C.torii, id: ID.WOOD, pos: [0, shimakiY, 0],
  });

  const kasagiY = shimakiY + shimakiH * 0.92;
  const kasagiH = Math.max(0.24, height * 0.062);
  const kasagiD = Math.max(0.32, height * 0.075);
  kit.add(curvedBeam(width, kasagiD, kasagiD * 1.22, kasagiH, curveLift, 14, kasagiH * 0.6), {
    color: C.torii, id: ID.WOOD, pos: [0, kasagiY, 0],
  });
  kit.add(curvedBeam(width * 1.02, kasagiD * 1.24, kasagiD * 0.95, Math.max(0.14, height * 0.024), curveLift, 14, kasagiH * 0.25), {
    color: C.roof, id: ID.ROOF, pos: [0, kasagiY + kasagiH * 0.95, 0],
  });

  // Centre strut (gakuzuka) and plaque (gaku)
  const plaqueY = (nukiY + shimakiY) * 0.5;
  const strutH = shimakiY - nukiY + 0.1;
  kit.add(new THREE.BoxGeometry(Math.max(0.22, width * 0.04), strutH, Math.max(0.20, height * 0.045)), {
    color: C.torii, id: ID.WOOD, pos: [0, plaqueY, 0],
  });
  const plaqueW = Math.max(0.55, width * 0.105);
  const plaqueH = Math.max(0.75, (shimakiY - nukiY) * 0.86);
  const plaqueD = Math.max(0.24, height * 0.055);
  kit.add(new THREE.BoxGeometry(plaqueW, plaqueH, plaqueD), {
    color: C.torii, id: ID.WOOD, pos: [0, plaqueY, 0],
  });
  kit.add(new THREE.BoxGeometry(plaqueW * 0.72, plaqueH * 0.78, plaqueD + 0.12), {
    color: C.trim, id: ID.WOOD, pos: [0, plaqueY, 0],
  });

  return kit.build();
}

function addLantern(kit, place, lx, lz, lights, colliders, strength = 1.1) {
  const dy = groundOffset(place, lx, lz);
  const stone = C.stone;
  kit.add(new THREE.CylinderGeometry(0.42, 0.52, 0.36, 8), {
    color: C.stoneDark, id: ID.STONE, pos: [lx, dy + 0.06, lz],
  });
  kit.add(new THREE.CylinderGeometry(0.17, 0.21, 0.96, 8), {
    color: stone, id: ID.STONE, pos: [lx, dy + 0.70, lz],
  });
  kit.add(new THREE.CylinderGeometry(0.40, 0.26, 0.24, 8), {
    color: stone, id: ID.STONE, pos: [lx, dy + 1.28, lz],
  });

  // Firebox pillars + glowing flame
  const pillarGeo = new THREE.BoxGeometry(0.13, 0.38, 0.13);
  for (const sx of [-0.17, 0.17]) {
    for (const sz of [-0.17, 0.17]) {
      kit.add(pillarGeo, { color: stone, id: ID.STONE, pos: [lx + sx, dy + 1.56, lz + sz] });
    }
  }
  kit.add(new THREE.BoxGeometry(0.20, 0.26, 0.20), {
    color: C.light, id: ID.LIGHT, emissive: 1.0, pos: [lx, dy + 1.56, lz],
  });

  // Curved stone cap + finial
  kit.add(curvedRoof(1.18, 1.18, 0.36, 0.10, 4), {
    color: stone, id: ID.STONE, pos: [lx, dy + 1.90, lz],
  });
  kit.add(new THREE.CylinderGeometry(0.12, 0.16, 0.24, 8), {
    color: C.stoneDark, id: ID.STONE, pos: [lx, dy + 2.34, lz],
  });

  const w = localToWorld(place, lx, lz);
  lights.push({ x: w.x, y: place.y + dy + 1.56, z: w.z, strength });
  colliders.push({ x: w.x, z: w.z, r: 0.56 });
}

function addShimenawa(kit, cx, cy, cz, span) {
  const segs = 8;
  const sag = 0.26;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const tm = (t0 + t1) * 0.5;
    const x0 = (t0 - 0.5) * span;
    const x1 = (t1 - 0.5) * span;
    const y0 = cy - sag * Math.sin(t0 * Math.PI);
    const y1 = cy - sag * Math.sin(t1 * Math.PI);
    const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.06;
    const thick = 0.12 + 0.11 * Math.sin(tm * Math.PI);
    kit.add(new THREE.CylinderGeometry(thick, thick, segLen, 8), {
      color: C.rope, id: ID.WOOD,
      pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, cz],
      rot: [0, 0, Math.PI * 0.5 + Math.atan2(y1 - y0, x1 - x0)],
    });
  }

  // 3 white zigzag paper strips (shide), every bar >= 0.12 m thick
  for (const offset of [-0.26, 0, 0.26]) {
    const sx = cx + offset * span;
    const sy = cy - sag * Math.sin((0.5 + offset) * Math.PI);
    for (let k = 0; k < 4; k++) {
      const dir = k % 2 === 0 ? 1 : -1;
      kit.add(new THREE.BoxGeometry(0.18, 0.24, 0.12), {
        color: C.shide, id: ID.WOOD,
        pos: [sx + dir * 0.06, sy - 0.18 - k * 0.17, cz + 0.08],
        rot: [0, 0, dir * 0.35],
      });
    }
  }
}

function addChigiAndKatsuogi(kit, xSpan, ridgeY, scale = 1) {
  const chigiLen = 2.1 * scale;
  const chigiThick = Math.max(0.14, 0.20 * scale);
  const chigiGeo = new THREE.BoxGeometry(chigiThick, chigiLen, chigiThick);
  for (const sx of [-xSpan, xSpan]) {
    for (const dir of [-1, 1]) {
      kit.add(chigiGeo, {
        color: C.pillar, id: ID.WOOD,
        pos: [sx, ridgeY + 0.35 * scale, dir * 0.12 * scale],
        rot: [dir * 0.66, 0, 0],
      });
    }
  }
  const katsGeo = new THREE.CylinderGeometry(Math.max(0.12, 0.17 * scale), Math.max(0.12, 0.17 * scale), 1.05 * scale, 8);
  for (const kx of [-xSpan * 0.5, 0, xSpan * 0.5]) {
    kit.add(katsGeo, {
      color: C.pillar, id: ID.WOOD,
      pos: [kx, ridgeY + 0.22 * scale, 0],
      rot: [Math.PI * 0.5, 0, 0],
    });
  }
}

function addWindow(kit, x, y, z, w, h, rotY = 0) {
  const frameD = 0.16;
  kit.add(new THREE.BoxGeometry(w, h, frameD), {
    color: C.light, id: ID.LIGHT, emissive: 0.7, pos: [x, y, z], rot: [0, rotY, 0],
  });
  const bar = 0.13;
  const trimD = frameD + 0.06;
  const s = Math.sin(rotY);
  const c = Math.cos(rotY);
  for (const dy of [-h * 0.5, 0, h * 0.5]) {
    kit.add(new THREE.BoxGeometry(w + 0.16, bar, trimD), {
      color: C.trim, id: ID.WOOD, pos: [x, y + dy, z], rot: [0, rotY, 0],
    });
  }
  for (const dx of [-w * 0.5, 0, w * 0.5]) {
    kit.add(new THREE.BoxGeometry(bar, h + 0.14, trimD), {
      color: C.trim, id: ID.WOOD, pos: [x + dx * c, y, z - dx * s], rot: [0, rotY, 0],
    });
  }
}

function buildHall(lights, colliders) {
  const place = PLACES.hall;
  const kit = new Kit();
  const rand = rng(101);
  const stoneShade = () => (rand() > 0.5 ? C.stone : C.stoneDark);

  // Stone platform (13.2 x 10.2 m, 0.9 m high)
  kit.add(new THREE.BoxGeometry(13.2, 1.05, 10.2), {
    color: C.stone, id: ID.STONE, pos: [0, 0.375, 0],
  });
  kit.add(new THREE.BoxGeometry(13.7, 0.40, 10.7), {
    color: C.stoneDark, id: ID.STONE, pos: [0, 0.05, 0],
  });

  // 5 wide front steps
  const stairW = 4.8;
  for (let i = 0; i < 5; i++) {
    const stepH = (i + 1) * 0.18;
    const stepZ = 7.3 - i * 0.46;
    kit.add(new THREE.BoxGeometry(stairW, stepH + 0.15, 0.54), {
      color: stoneShade(), id: ID.STONE, pos: [0, (stepH - 0.15) * 0.5, stepZ],
    });
  }
  for (const sx of [-2.62, 2.62]) {
    kit.add(new THREE.BoxGeometry(0.42, 1.05, 2.55), {
      color: C.stoneDark, id: ID.STONE, pos: [sx, 0.42, 6.25],
    });
  }

  // Wooden veranda deck + railings
  kit.add(new THREE.BoxGeometry(12.2, 0.24, 9.2), {
    color: C.deck, id: ID.WOOD, pos: [0, 1.02, 0],
  });
  const railH = 0.55;
  for (const sx of [-5.85, 5.85]) {
    kit.add(new THREE.BoxGeometry(0.16, 0.14, 9.0), { color: C.pillar, id: ID.WOOD, pos: [sx, 1.14 + railH, 0] });
    for (const sz of [-4.4, -2.2, 0, 2.2, 4.4]) {
      kit.add(new THREE.BoxGeometry(0.18, railH, 0.18), { color: C.pillar, id: ID.WOOD, pos: [sx, 1.14 + railH * 0.5, sz] });
    }
  }
  for (const sx of [-4.15, 4.15]) {
    kit.add(new THREE.BoxGeometry(3.4, 0.14, 0.16), { color: C.pillar, id: ID.WOOD, pos: [sx, 1.14 + railH, 4.45] });
  }
  kit.add(new THREE.BoxGeometry(11.8, 0.14, 0.16), { color: C.pillar, id: ID.WOOD, pos: [0, 1.14 + railH, -4.45] });

  // 6 front pillars + side/rear veranda pillars
  const pillarGeo = new THREE.CylinderGeometry(0.19, 0.22, 3.65, 10);
  const plinthGeo = new THREE.BoxGeometry(0.56, 0.22, 0.56);
  const frontXs = [-5.4, -3.24, -1.08, 1.08, 3.24, 5.4];
  for (const px of frontXs) {
    kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.0, 4.1] });
    kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 2.82, 4.1] });
    const w = localToWorld(place, px, 4.1);
    colliders.push({ x: w.x, z: w.z, r: 0.36 });
  }
  for (const px of [-5.4, 5.4]) {
    for (const pz of [1.35, -1.4, -4.1]) {
      kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.0, pz] });
      kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 2.82, pz] });
      const w = localToWorld(place, px, pz);
      colliders.push({ x: w.x, z: w.z, r: 0.36 });
    }
  }
  for (const px of [-3.24, -1.08, 1.08, 3.24]) {
    kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.0, -4.1] });
    kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 2.82, -4.1] });
  }

  // Dark wood inner walls + beam collars
  kit.add(new THREE.BoxGeometry(9.6, 3.6, 6.6), {
    color: C.wall, id: ID.WOOD, pos: [0, 2.8, -0.5],
  });
  for (const by of [1.3, 4.25]) {
    kit.add(new THREE.BoxGeometry(11.3, 0.28, 8.6), {
      color: C.trim, id: ID.WOOD, pos: [0, by, 0],
    });
  }

  // Glowing paper windows (front, sides, back)
  for (const wx of [-3.0, 0, 3.0]) addWindow(kit, wx, 2.65, 2.82, 1.75, 2.05, 0);
  for (const sx of [-4.82, 4.82]) {
    for (const wz of [-1.85, 0.85]) addWindow(kit, sx, 2.7, wz, 1.65, 1.9, Math.PI * 0.5);
  }
  for (const wx of [-2.5, 2.5]) addWindow(kit, wx, 2.7, -3.82, 1.7, 1.8, 0);

  // Shimenawa + 3 shide across front
  addShimenawa(kit, 0, 3.75, 4.32, 4.4);

  // Two-layer sweeping hip-and-gable roof + front entrance porch canopy
  kit.add(new THREE.BoxGeometry(11.6, 0.52, 8.8), {
    color: C.pillar, id: ID.WOOD, pos: [0, 4.58, 0],
  });
  kit.add(curvedRoof(16.4, 12.6, 2.1, 0.85, 14), {
    color: C.roof, id: ID.ROOF, pos: [0, 4.72, 0],
  });
  // Front entrance gable porch over the stairs
  kit.add(curvedRoof(6.2, 3.8, 1.35, 0.35, 8), {
    color: C.roof, id: ID.ROOF, pos: [0, 4.35, 4.65],
  });

  // Clerestory neck & upper hip-and-gable roof (total height ~9 m)
  kit.add(new THREE.BoxGeometry(8.8, 1.0, 5.4), {
    color: C.wall, id: ID.WOOD, pos: [0, 6.25, 0],
  });
  kit.add(curvedRoof(13.6, 9.2, 2.35, 0.75, 12), {
    color: C.roof, id: ID.ROOF, pos: [0, 6.45, 0],
  });

  // Gable walls (hafu) + heavy ridge beam + chigi + katsuogi
  for (const sx of [-3.3, 3.3]) {
    kit.add(new THREE.BoxGeometry(0.45, 1.35, 2.8), {
      color: C.wall, id: ID.WOOD, pos: [sx, 7.65, 0],
    });
  }
  kit.add(curvedBeam(7.2, 0.38, 0.42, 0.42, 0.22, 10, 0.2), {
    color: C.roof, id: ID.ROOF, pos: [0, 8.65, 0],
  });
  addChigiAndKatsuogi(kit, 3.05, 8.92, 1.0);

  // Two stone lanterns in front + large torii 11 m in front (6 m tall, 6.5 m wide)
  addLantern(kit, place, -3.8, 8.0, lights, colliders, 1.15);
  addLantern(kit, place, 3.8, 8.0, lights, colliders, 1.15);

  const toriiZ = 11.0;
  const toriiDy = groundOffset(place, 0, toriiZ);
  const toriiGeo = torii(6.5, 6.0);
  toriiGeo.translate(0, toriiDy, toriiZ);
  for (const side of [-1, 1]) {
    const w = localToWorld(place, side * 6.5 * 0.34, toriiZ);
    colliders.push({ x: w.x, z: w.z, r: 0.45 });
  }

  // Colliders for inner walls and side/back platform edges (front steps remain open)
  addCircleRow(colliders, place, -4.6, 2.6, 4.6, 2.6, 0.65, 1.1);
  addCircleRow(colliders, place, -4.6, -3.6, 4.6, -3.6, 0.65, 1.1);
  addCircleRow(colliders, place, -4.6, -3.6, -4.6, 2.6, 0.65, 1.1);
  addCircleRow(colliders, place, 4.6, -3.6, 4.6, 2.6, 0.65, 1.1);
  addCircleRow(colliders, place, -6.2, -4.7, -6.2, 4.7, 0.60, 1.2);
  addCircleRow(colliders, place, 6.2, -4.7, 6.2, 4.7, 0.60, 1.2);
  addCircleRow(colliders, place, -6.2, -4.7, 6.2, -4.7, 0.60, 1.2);

  const hallGeo = mergeGeometries([kit.build(), toriiGeo]);
  hallGeo.applyMatrix4(placeMatrix(place));
  return hallGeo;
}

function buildPagoda(lights, colliders) {
  const place = PLACES.pagoda;
  const kit = new Kit();

  // Stone podium + front steps
  kit.add(new THREE.BoxGeometry(6.8, 0.96, 6.8), {
    color: C.stone, id: ID.STONE, pos: [0, 0.32, 0],
  });
  kit.add(new THREE.BoxGeometry(7.3, 0.36, 7.3), {
    color: C.stoneDark, id: ID.STONE, pos: [0, 0.04, 0],
  });
  for (let i = 0; i < 3; i++) {
    const h = (i + 1) * 0.26;
    kit.add(new THREE.BoxGeometry(2.4, h + 0.14, 0.45), {
      color: C.stone, id: ID.STONE, pos: [0, (h - 0.14) * 0.5, 4.15 - i * 0.38],
    });
  }

  // Five shrinking storeys + curved roofs
  const storeys = [
    { wallW: 4.4, wallH: 2.3, yBase: 0.80, roofW: 7.4, roofH: 1.35, lift: 0.56 },
    { wallW: 3.85, wallH: 1.9, yBase: 3.60, roofW: 6.5, roofH: 1.25, lift: 0.50 },
    { wallW: 3.35, wallH: 1.7, yBase: 5.90, roofW: 5.7, roofH: 1.15, lift: 0.45 },
    { wallW: 2.85, wallH: 1.5, yBase: 7.90, roofW: 4.9, roofH: 1.05, lift: 0.40 },
    { wallW: 2.40, wallH: 1.35, yBase: 9.65, roofW: 4.2, roofH: 1.15, lift: 0.36 },
  ];

  storeys.forEach((s, idx) => {
    const wallY = s.yBase + s.wallH * 0.5;
    kit.add(new THREE.BoxGeometry(s.wallW, s.wallH, s.wallW), {
      color: C.wall, id: ID.WOOD, pos: [0, wallY, 0],
    });
    // Corner and midpoint pillars + top collar
    const pSize = Math.max(0.16, 0.24 - idx * 0.015);
    const half = s.wallW * 0.5;
    for (const px of [-half, 0, half]) {
      for (const pz of [-half, 0, half]) {
        if (px === 0 && pz === 0) continue;
        kit.add(new THREE.BoxGeometry(pSize, s.wallH + 0.04, pSize), {
          color: C.pillar, id: ID.WOOD, pos: [px, wallY, pz],
        });
      }
    }
    kit.add(new THREE.BoxGeometry(s.wallW + 0.42, 0.24, s.wallW + 0.42), {
      color: C.trim, id: ID.WOOD, pos: [0, s.yBase + s.wallH - 0.1, 0],
    });

    if (idx === 0) {
      addWindow(kit, 0, s.yBase + 1.1, half + 0.02, 1.25, 1.45, 0);
      addWindow(kit, 0, s.yBase + 1.1, -half - 0.02, 1.1, 1.2, 0);
    } else if (idx <= 2) {
      addWindow(kit, 0, wallY, half + 0.02, 0.85, 0.85, 0);
    }

    const roofY = s.yBase + s.wallH - 0.15;
    kit.add(curvedRoof(s.roofW, s.roofW, s.roofH, s.lift, 10), {
      color: C.roof, id: ID.ROOF, pos: [0, roofY, 0],
    });
  });

  // Tall spire with rings (sorin), peaking around 17 m
  const sorinBase = 11.75;
  kit.add(new THREE.BoxGeometry(0.95, 0.44, 0.95), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 0.22, 0],
  });
  kit.add(new THREE.CylinderGeometry(0.30, 0.40, 0.26, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 0.54, 0],
  });
  kit.add(new THREE.CylinderGeometry(0.08, 0.11, 4.75, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 2.9, 0],
  });
  for (let r = 0; r < 9; r++) {
    const rad = 0.34 - r * 0.015;
    kit.add(new THREE.CylinderGeometry(rad, rad, 0.13, 12), {
      color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 0.95 + r * 0.35, 0],
    });
  }
  // Water flame (suien) fins + jewel finial (hoju)
  kit.add(new THREE.BoxGeometry(0.68, 0.65, 0.13), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 4.35, 0],
  });
  kit.add(new THREE.BoxGeometry(0.13, 0.65, 0.68), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 4.35, 0],
  });
  kit.add(new THREE.CylinderGeometry(0.07, 0.19, 0.55, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 4.98, 0],
  });

  addLantern(kit, place, 2.4, 6.2, lights, colliders, 1.0);

  // Pagoda podium/wall perimeter colliders
  addCircleRow(colliders, place, -3.1, 3.1, 3.1, 3.1, 0.75, 1.1);
  addCircleRow(colliders, place, -3.1, -3.1, 3.1, -3.1, 0.75, 1.1);
  addCircleRow(colliders, place, -3.1, -3.1, -3.1, 3.1, 0.75, 1.1);
  addCircleRow(colliders, place, 3.1, -3.1, 3.1, 3.1, 0.75, 1.1);

  const pagodaGeo = kit.build();
  pagodaGeo.applyMatrix4(placeMatrix(place));
  return pagodaGeo;
}

function buildGate(lights, colliders) {
  const place = PLACES.gate;
  const kit = new Kit();

  // Big lone torii (8 m tall, 8.5 m wide)
  const toriiGeo = torii(8.5, 8.0);
  toriiGeo.translate(0, groundOffset(place, 0, 0), 0);
  for (const side of [-1, 1]) {
    const w = localToWorld(place, side * 8.5 * 0.34, 0);
    colliders.push({ x: w.x, z: w.z, r: 0.56 });
  }

  // Small altar shrine (hokora) ~2 m tall, 4 m behind the torii
  const hz = -4.0;
  const hDy = groundOffset(place, 0, hz);
  kit.add(new THREE.BoxGeometry(1.85, 0.48, 1.85), {
    color: C.stone, id: ID.STONE, pos: [0, hDy + 0.12, hz],
  });
  kit.add(new THREE.BoxGeometry(1.18, 0.88, 1.08), {
    color: C.wall, id: ID.WOOD, pos: [0, hDy + 0.80, hz],
  });
  for (const px of [-0.54, 0.54]) {
    for (const pz of [-0.48, 0.48]) {
      kit.add(new THREE.BoxGeometry(0.14, 0.92, 0.14), {
        color: C.pillar, id: ID.WOOD, pos: [px, hDy + 0.81, hz + pz],
      });
    }
  }
  addWindow(kit, 0, hDy + 0.80, hz + 0.52, 0.58, 0.62, 0);
  kit.add(new THREE.BoxGeometry(0.95, 0.14, 0.38), {
    color: C.deck, id: ID.WOOD, pos: [0, hDy + 0.43, hz + 0.72],
  });
  kit.add(curvedRoof(2.25, 2.05, 0.72, 0.22, 8), {
    color: C.roof, id: ID.ROOF, pos: [0, hDy + 1.22, hz],
  });
  kit.add(new THREE.BoxGeometry(0.85, 0.16, 0.18), {
    color: C.roof, id: ID.ROOF, pos: [0, hDy + 1.92, hz],
  });
  for (const sx of [-0.30, 0.30]) {
    for (const dir of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.12, 0.46, 0.12), {
        color: C.pillar, id: ID.WOOD, pos: [sx, hDy + 1.96, hz + dir * 0.04], rot: [dir * 0.62, 0, 0],
      });
    }
  }

  const hw = localToWorld(place, 0, hz);
  colliders.push({ x: hw.x, z: hw.z, r: 1.15 });

  // Two stone lanterns
  addLantern(kit, place, -3.6, 3.2, lights, colliders, 1.1);
  addLantern(kit, place, 3.6, 3.2, lights, colliders, 1.1);

  const gateGeo = mergeGeometries([kit.build(), toriiGeo]);
  gateGeo.applyMatrix4(placeMatrix(place));
  return gateGeo;
}

export function createShrines() {
  const lights = [];
  const colliders = [];

  const hallGeo = buildHall(lights, colliders);
  const pagodaGeo = buildPagoda(lights, colliders);
  const gateGeo = buildGate(lights, colliders);

  const geometry = mergeGeometries([hallGeo, pagodaGeo, gateGeo]);
  return { geometry, lights, colliders };
}
