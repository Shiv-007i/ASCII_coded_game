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
  steel: '#9aa0a6',
  gold: '#cfa244',
  tatami: '#b4ae86',
  tatamiEdge: '#363b33',
  bannerRed: '#8b3228',
  bannerIndigo: '#2f4558',
};

function localToWorld(place, lx, lz) {
  const c = Math.cos(place.rot);
  const s = Math.sin(place.rot);
  return { x: place.x + lx * c + lz * s, z: place.z - lx * s + lz * c };
}

function groundOffset(place, lx, lz) {
  const w = localToWorld(place, lx, lz);
  return height(w.x, w.z) - place.y;
}

function addLight(lights, place, lx, ly, lz, strength) {
  const w = localToWorld(place, lx, lz);
  lights.push({ x: w.x, y: place.y + ly, z: w.z, strength });
}

// Concave hip roof grid with upturned corner eaves and 0.25 m rim thickness.
export function curvedRoof(width, depth, roofH, lift, segments = 12) {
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
    const slope = roofH * Math.pow(Math.max(0, 1 - s), 1.85);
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
    const z = (iz / segs - 0.5) * depth;
    for (let ix = 0; ix <= segs; ix++) {
      const x = (ix / segs - 0.5) * width;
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

function addTorii(kit, width, toriiH, ty = 0, tz = 0) {
  const halfSpan = width * 0.34;
  const postR = Math.max(0.16, toriiH * 0.048);
  const postH = toriiH * 0.94;
  const lean = 0.065;
  const baseH = Math.max(0.32, toriiH * 0.085);

  const postGeo = new THREE.CylinderGeometry(postR * 0.86, postR, postH, 12);
  const baseGeo = new THREE.CylinderGeometry(postR * 1.25, postR * 1.48, baseH + 0.16, 10);

  for (const side of [-1, 1]) {
    const xBase = side * halfSpan;
    const xMid = xBase - side * Math.sin(lean) * (postH * 0.5);
    kit.add(baseGeo, { color: C.stone, id: ID.STONE, pos: [xBase, ty + (baseH - 0.16) * 0.5, tz] });
    kit.add(postGeo, {
      color: C.torii, id: ID.WOOD,
      pos: [xMid, ty + postH * 0.5, tz],
      rot: [0, 0, side * lean],
    });
  }

  // Lower tie beam (nuki) + wedges
  const nukiY = toriiH * 0.72;
  const nukiH = Math.max(0.26, toriiH * 0.062);
  const nukiD = Math.max(0.18, toriiH * 0.042);
  const nukiW = width * 0.84;
  kit.add(new THREE.BoxGeometry(nukiW, nukiH, nukiD), {
    color: C.torii, id: ID.WOOD, pos: [0, ty + nukiY, tz],
  });
  for (const side of [-1, 1]) {
    const xPost = side * (halfSpan - Math.sin(lean) * nukiY);
    kit.add(new THREE.BoxGeometry(postR * 3.1, nukiH * 1.32, nukiD * 1.25), {
      color: C.trim, id: ID.WOOD, pos: [xPost, ty + nukiY + 0.02, tz],
    });
  }

  // Second beam (shimaki) and curved top beam (kasagi) with dark roof cap
  const shimakiY = toriiH * 0.875;
  const shimakiH = Math.max(0.20, toriiH * 0.048);
  const shimakiD = Math.max(0.24, toriiH * 0.056);
  const curveLift = toriiH * 0.068;
  kit.add(curvedBeam(width * 0.92, shimakiD, shimakiD * 1.06, shimakiH, curveLift * 0.75, 12, shimakiH * 0.3), {
    color: C.torii, id: ID.WOOD, pos: [0, ty + shimakiY, tz],
  });

  const kasagiY = shimakiY + shimakiH * 0.92;
  const kasagiH = Math.max(0.24, toriiH * 0.062);
  const kasagiD = Math.max(0.32, toriiH * 0.075);
  kit.add(curvedBeam(width, kasagiD, kasagiD * 1.22, kasagiH, curveLift, 14, kasagiH * 0.6), {
    color: C.torii, id: ID.WOOD, pos: [0, ty + kasagiY, tz],
  });
  kit.add(curvedBeam(width * 1.02, kasagiD * 1.24, kasagiD * 0.95, Math.max(0.14, toriiH * 0.024), curveLift, 14, kasagiH * 0.25), {
    color: C.roof, id: ID.ROOF, pos: [0, ty + kasagiY + kasagiH * 0.95, tz],
  });

  // Centre strut (gakuzuka) and plaque (gaku)
  const plaqueY = (nukiY + shimakiY) * 0.5;
  const strutH = shimakiY - nukiY + 0.1;
  kit.add(new THREE.BoxGeometry(Math.max(0.22, width * 0.04), strutH, Math.max(0.20, toriiH * 0.045)), {
    color: C.torii, id: ID.WOOD, pos: [0, ty + plaqueY, tz],
  });
  const plaqueW = Math.max(0.55, width * 0.105);
  const plaqueH = Math.max(0.75, (shimakiY - nukiY) * 0.86);
  const plaqueD = Math.max(0.24, toriiH * 0.055);
  kit.add(new THREE.BoxGeometry(plaqueW, plaqueH, plaqueD), {
    color: C.torii, id: ID.WOOD, pos: [0, ty + plaqueY, tz],
  });
  kit.add(new THREE.BoxGeometry(plaqueW * 0.72, plaqueH * 0.78, plaqueD + 0.12), {
    color: C.trim, id: ID.WOOD, pos: [0, ty + plaqueY, tz],
  });
}

// Myojin torii: inward-leaning posts, curved kasagi + cap, shimaki, nuki, centre plaque.
export function torii(width, toriiH) {
  const kit = new Kit();
  addTorii(kit, width, toriiH);
  return kit.build();
}

function addLantern(kit, place, lx, lz, lights, strength = 1.1) {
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
    color: C.light, id: ID.LIGHT, emissive: 1.0, pos: [lx, dy + 1.56, lz], solid: false,
  });

  // Curved stone cap + finial
  kit.add(curvedRoof(1.18, 1.18, 0.36, 0.10, 4), {
    color: stone, id: ID.STONE, pos: [lx, dy + 1.90, lz],
  });
  kit.add(new THREE.CylinderGeometry(0.12, 0.16, 0.24, 8), {
    color: C.stoneDark, id: ID.STONE, pos: [lx, dy + 2.34, lz], solid: false,
  });

  addLight(lights, place, lx, dy + 1.56, lz, strength);
}

function addShimenawa(kit, cx, cy, cz, span) {
  const segs = 8;
  const sag = 0.26;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const tm = (t0 + t1) * 0.5;
    const x0 = cx + (t0 - 0.5) * span;
    const x1 = cx + (t1 - 0.5) * span;
    const y0 = cy - sag * Math.sin(t0 * Math.PI);
    const y1 = cy - sag * Math.sin(t1 * Math.PI);
    const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.06;
    const thick = 0.12 + 0.11 * Math.sin(tm * Math.PI);
    kit.add(new THREE.CylinderGeometry(thick, thick, segLen, 8), {
      color: C.rope, id: ID.WOOD,
      pos: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, cz],
      rot: [0, 0, Math.PI * 0.5 + Math.atan2(y1 - y0, x1 - x0)],
      solid: false,
    });
  }

  // 3 white zigzag paper strips (shide)
  for (const offset of [-0.26, 0, 0.26]) {
    const sx = cx + offset * span;
    const sy = cy - sag * Math.sin((0.5 + offset) * Math.PI);
    for (let k = 0; k < 4; k++) {
      const dir = k % 2 === 0 ? 1 : -1;
      kit.add(new THREE.BoxGeometry(0.18, 0.24, 0.12), {
        color: C.shide, id: ID.WOOD,
        pos: [sx + dir * 0.06, sy - 0.18 - k * 0.17, cz + 0.08],
        rot: [0, 0, dir * 0.35],
        solid: false,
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
        solid: false,
      });
    }
  }
  const katsGeo = new THREE.CylinderGeometry(Math.max(0.12, 0.17 * scale), Math.max(0.12, 0.17 * scale), 1.05 * scale, 8);
  for (const kx of [-xSpan * 0.5, 0, xSpan * 0.5]) {
    kit.add(katsGeo, {
      color: C.pillar, id: ID.WOOD,
      pos: [kx, ridgeY + 0.22 * scale, 0],
      rot: [Math.PI * 0.5, 0, 0],
      solid: false,
    });
  }
}

// Mounted against a solid wall; paper glow and lattice trim are non-solid.
function addWindow(kit, x, y, z, w, h, rotY = 0) {
  const frameD = 0.08;
  kit.add(new THREE.BoxGeometry(w, h, frameD), {
    color: C.light, id: ID.LIGHT, emissive: 0.7, pos: [x, y, z], rot: [0, rotY, 0], solid: false,
  });
  const bar = 0.11;
  const trimD = frameD + 0.04;
  const s = Math.sin(rotY);
  const c = Math.cos(rotY);
  for (const dy of [-h * 0.5, 0, h * 0.5]) {
    kit.add(new THREE.BoxGeometry(w + 0.14, bar, trimD), {
      color: C.trim, id: ID.WOOD, pos: [x, y + dy, z], rot: [0, rotY, 0], solid: false,
    });
  }
  for (const dx of [-w * 0.5, 0, w * 0.5]) {
    kit.add(new THREE.BoxGeometry(bar, h + 0.12, trimD), {
      color: C.trim, id: ID.WOOD, pos: [x + dx * c, y, z - dx * s], rot: [0, rotY, 0], solid: false,
    });
  }
}

function addFoldedDoor(kit, hingeX, yBottom, zFront, doorW, doorH, side) {
  const leafW = doorW * 0.5;
  const thick = 0.07;
  // Two accordion-folded leaves resting outside the doorway opening
  for (let i = 0; i < 2; i++) {
    const angle = i === 0 ? side * 0.12 : -side * 0.16;
    const cx = hingeX + side * (leafW * 0.5 + 0.04);
    const cz = zFront + 0.06 + i * 0.11;
    kit.add(new THREE.BoxGeometry(leafW, doorH, thick), {
      color: C.pillar, id: ID.WOOD,
      pos: [cx, yBottom + doorH * 0.5, cz],
      rot: [0, angle, 0],
    });
    kit.add(new THREE.BoxGeometry(leafW * 0.82, doorH * 0.88, thick + 0.03), {
      color: C.trim, id: ID.WOOD,
      pos: [cx, yBottom + doorH * 0.5, cz],
      rot: [0, angle, 0],
      solid: false,
    });
  }
}

function addCandle(kit, x, y, z, scale = 1) {
  kit.add(new THREE.CylinderGeometry(0.06 * scale, 0.085 * scale, 0.12 * scale, 8), {
    color: C.gold, id: ID.WOOD, pos: [x, y + 0.06 * scale, z], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.032 * scale, 0.038 * scale, 0.22 * scale, 8), {
    color: C.shide, id: ID.WOOD, pos: [x, y + 0.22 * scale, z], solid: false,
  });
  kit.add(new THREE.OctahedronGeometry(0.055 * scale, 0), {
    color: C.light, id: ID.LIGHT, emissive: 1.0, pos: [x, y + 0.37 * scale, z], solid: false,
  });
}

function addTatami(kit, x, y, z, w, d) {
  kit.add(new THREE.BoxGeometry(w, 0.03, d), {
    color: C.tatami, id: ID.WOOD, pos: [x, y + 0.015, z], solid: false,
  });
  for (const dz of [-d * 0.5 + 0.03, d * 0.5 - 0.03]) {
    kit.add(new THREE.BoxGeometry(w, 0.034, 0.06), {
      color: C.tatamiEdge, id: ID.WOOD, pos: [x, y + 0.017, z + dz], solid: false,
    });
  }
}

function addHangingLantern(kit, x, ceilingY, z) {
  const drop = 0.62;
  const bodyH = 0.44;
  const bodyY = ceilingY - drop - bodyH * 0.5;
  kit.add(new THREE.BoxGeometry(0.03, drop, 0.03), {
    color: C.trim, id: ID.WOOD, pos: [x, ceilingY - drop * 0.5, z], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10), {
    color: C.trim, id: ID.WOOD, pos: [x, bodyY + bodyH * 0.5 + 0.02, z], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.24, 0.21, bodyH, 10), {
    color: C.light, id: ID.LIGHT, emissive: 0.85, pos: [x, bodyY, z], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10), {
    color: C.trim, id: ID.WOOD, pos: [x, bodyY - bodyH * 0.5 - 0.02, z], solid: false,
  });
}

function addFloorLanternStand(kit, x, floorY, z) {
  kit.add(new THREE.BoxGeometry(0.46, 0.12, 0.46), {
    color: C.trim, id: ID.WOOD, pos: [x, floorY + 0.06, z],
  });
  kit.add(new THREE.BoxGeometry(0.13, 1.38, 0.13), {
    color: C.pillar, id: ID.WOOD, pos: [x, floorY + 0.81, z],
  });
  const boxY = floorY + 1.72;
  kit.add(new THREE.BoxGeometry(0.42, 0.07, 0.42), {
    color: C.trim, id: ID.WOOD, pos: [x, boxY - 0.22, z], solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.42, 0.07, 0.42), {
    color: C.trim, id: ID.WOOD, pos: [x, boxY + 0.22, z], solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.32, 0.38, 0.32), {
    color: C.light, id: ID.LIGHT, emissive: 0.9, pos: [x, boxY, z], solid: false,
  });
}

function addWallBanner(kit, x, yTop, z, color, faceDir) {
  const h = 2.35;
  const w = 0.54;
  kit.add(new THREE.BoxGeometry(0.05, 0.05, w + 0.14), {
    color: C.gold, id: ID.WOOD, pos: [x, yTop, z], solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.03, h, w), {
    color, id: ID.WOOD, pos: [x + faceDir * 0.01, yTop - h * 0.5 - 0.02, z], solid: false,
  });
  for (const dy of [-0.14, -h + 0.10]) {
    kit.add(new THREE.BoxGeometry(0.04, 0.12, w), {
      color: C.gold, id: ID.WOOD, pos: [x + faceDir * 0.015, yTop + dy, z], solid: false,
    });
  }
}

function buildHall(lights) {
  const place = PLACES.hall;
  const kit = new Kit();
  const rand = rng(101);
  const stoneShade = () => (rand() > 0.5 ? C.stone : C.stoneDark);

  // Stone platform (13.2 x 10.2 m, top y = 0.90)
  kit.add(new THREE.BoxGeometry(13.2, 1.05, 10.2), {
    color: C.stone, id: ID.STONE, pos: [0, 0.375, 0],
  });
  kit.add(new THREE.BoxGeometry(13.7, 0.40, 10.7), {
    color: C.stoneDark, id: ID.STONE, pos: [0, 0.05, 0],
  });

  // Wooden veranda deck + interior floor level at y = 1.14
  const floorY = 1.14;
  kit.add(new THREE.BoxGeometry(12.2, 0.24, 9.2), {
    color: C.deck, id: ID.WOOD, pos: [0, 1.02, 0],
  });

  // 6 real steps (each 0.19 m high, 0.42 m exposed tread, 4.8 m wide, flush at y = 1.14)
  const stairW = 4.8;
  for (let i = 0; i < 6; i++) {
    const stepTop = (i + 1) * 0.19;
    const frontZ = 7.12 - i * 0.42;
    const stepDepth = 0.52;
    const centerZ = frontZ - stepDepth * 0.5;
    kit.add(new THREE.BoxGeometry(stairW, stepTop + 0.15, stepDepth), {
      color: stoneShade(), id: ID.STONE, pos: [0, (stepTop - 0.15) * 0.5, centerZ],
    });
  }
  for (const sx of [-2.62, 2.62]) {
    kit.add(new THREE.BoxGeometry(0.42, 1.29, 2.55), {
      color: C.stoneDark, id: ID.STONE, pos: [sx, 0.495, 5.86],
    });
  }

  // Veranda railings (gap [-2.45, +2.45] at front steps)
  const railH = 0.55;
  for (const sx of [-5.85, 5.85]) {
    kit.add(new THREE.BoxGeometry(0.16, 0.14, 9.0), { color: C.pillar, id: ID.WOOD, pos: [sx, floorY + railH, 0] });
    for (const sz of [-4.4, -2.2, 0, 2.2, 4.4]) {
      kit.add(new THREE.BoxGeometry(0.18, railH, 0.18), { color: C.pillar, id: ID.WOOD, pos: [sx, floorY + railH * 0.5, sz] });
    }
  }
  for (const sx of [-4.15, 4.15]) {
    kit.add(new THREE.BoxGeometry(3.4, 0.14, 0.16), { color: C.pillar, id: ID.WOOD, pos: [sx, floorY + railH, 4.45] });
  }
  kit.add(new THREE.BoxGeometry(11.8, 0.14, 0.16), { color: C.pillar, id: ID.WOOD, pos: [0, floorY + railH, -4.45] });

  // Outer veranda pillars (front center bay widened to 3.7 m so doorway stays completely free)
  const pillarGeo = new THREE.CylinderGeometry(0.19, 0.22, 4.02, 10);
  const plinthGeo = new THREE.BoxGeometry(0.54, 0.20, 0.54);
  const frontXs = [-5.4, -3.65, -1.85, 1.85, 3.65, 5.4];
  for (const px of frontXs) {
    kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.24, 4.1] });
    kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 3.15, 4.1] });
  }
  for (const px of [-5.4, 5.4]) {
    for (const pz of [1.35, -1.4, -4.1]) {
      kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.24, pz] });
      kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 3.15, pz] });
    }
  }
  for (const px of [-3.65, -1.85, 1.85, 3.65]) {
    kit.add(plinthGeo, { color: C.stone, id: ID.STONE, pos: [px, 1.24, -4.1] });
    kit.add(pillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, 3.15, -4.1] });
  }

  // Hollow main hall walls (outer 9.6 x 6.6 m, 0.22 m thick -> inner 9.16 x 6.16 m, height 4.06 m to ceiling)
  const wallT = 0.22;
  const wallTop = 5.20;
  const wallH = wallTop - floorY;
  const wallMidY = floorY + wallH * 0.5;
  const doorHalfW = 1.50;
  const doorH = 2.82;

  kit.add(new THREE.BoxGeometry(wallT, wallH, 6.6), {
    color: C.wall, id: ID.WOOD, pos: [-4.69, wallMidY, -0.5],
  });
  kit.add(new THREE.BoxGeometry(wallT, wallH, 6.6), {
    color: C.wall, id: ID.WOOD, pos: [4.69, wallMidY, -0.5],
  });
  kit.add(new THREE.BoxGeometry(9.16, wallH, wallT), {
    color: C.wall, id: ID.WOOD, pos: [0, wallMidY, -3.69],
  });
  // Front wall with open 3.0 m x 2.82 m central doorway
  const frontSideW = 4.58 - doorHalfW;
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(frontSideW, wallH, wallT), {
      color: C.wall, id: ID.WOOD, pos: [side * (doorHalfW + frontSideW * 0.5), wallMidY, 2.69],
    });
  }
  const lintelH = wallTop - (floorY + doorH);
  kit.add(new THREE.BoxGeometry(doorHalfW * 2, lintelH, wallT), {
    color: C.wall, id: ID.WOOD, pos: [0, floorY + doorH + lintelH * 0.5, 2.69],
  });

  // Doorway frame and folded-open door panels outside [-1.5, 1.5]
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(0.12, doorH + 0.08, 0.30), {
      color: C.trim, id: ID.WOOD, pos: [side * (doorHalfW + 0.06), floorY + doorH * 0.5, 2.69],
    });
    addFoldedDoor(kit, side * (doorHalfW + 0.08), floorY, 2.80, 1.28, doorH - 0.06, side);
  }
  kit.add(new THREE.BoxGeometry(3.30, 0.16, 0.32), {
    color: C.trim, id: ID.WOOD, pos: [0, floorY + doorH + 0.08, 2.69],
  });

  // Exterior perimeter trim collars (keep doorway opening clear)
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(4.0, 0.24, 0.28), { color: C.trim, id: ID.WOOD, pos: [side * 3.65, 1.32, 4.1] });
  }
  kit.add(new THREE.BoxGeometry(11.3, 0.26, 0.28), { color: C.trim, id: ID.WOOD, pos: [0, 4.86, 4.1] });
  kit.add(new THREE.BoxGeometry(11.3, 0.26, 0.28), { color: C.trim, id: ID.WOOD, pos: [0, 4.86, -4.1] });
  for (const sx of [-5.5, 5.5]) {
    kit.add(new THREE.BoxGeometry(0.28, 0.26, 8.4), { color: C.trim, id: ID.WOOD, pos: [sx, 4.86, 0] });
  }

  // Glowing paper windows on outside and inside of solid walls
  for (const wx of [-3.55, 3.55]) {
    addWindow(kit, wx, 2.75, 2.82, 1.45, 1.95, 0);
    addWindow(kit, wx, 2.75, 2.56, 1.45, 1.95, 0);
  }
  for (const sx of [-4.82, 4.82]) {
    for (const wz of [-1.85, 0.85]) addWindow(kit, sx, 2.8, wz, 1.65, 1.9, Math.PI * 0.5);
  }
  for (const sx of [-4.56, 4.56]) {
    for (const wz of [-1.85, 0.85]) addWindow(kit, sx, 2.8, wz, 1.65, 1.9, Math.PI * 0.5);
  }
  for (const wx of [-2.5, 2.5]) {
    addWindow(kit, wx, 2.8, -3.82, 1.7, 1.8, 0);
    addWindow(kit, wx, 2.8, -3.56, 1.7, 1.8, 0);
  }

  // Shimenawa + 3 shide high across front porch
  addShimenawa(kit, 0, 4.45, 4.32, 4.4);

  // Ceiling slab + exposed timber roof beams inside
  kit.add(new THREE.BoxGeometry(9.4, 0.14, 6.4), {
    color: C.trim, id: ID.WOOD, pos: [0, 5.27, -0.5],
  });
  for (const bz of [-2.6, -1.1, 0.6, 2.0]) {
    kit.add(new THREE.BoxGeometry(9.16, 0.24, 0.24), {
      color: C.pillar, id: ID.WOOD, pos: [0, 5.08, bz],
    });
  }
  for (const bx of [-3.2, -1.8, 0, 1.8, 3.2]) {
    kit.add(new THREE.BoxGeometry(0.18, 0.18, 6.16), {
      color: C.trim, id: ID.WOOD, pos: [bx, 5.13, -0.5],
    });
  }

  // Two rows of 2 round interior pillars leaving > 3 m central aisle
  const intPillarGeo = new THREE.CylinderGeometry(0.19, 0.21, 3.88, 12);
  const intPlinthGeo = new THREE.BoxGeometry(0.48, 0.14, 0.48);
  for (const px of [-1.80, 1.80]) {
    for (const pz of [-1.1, 0.6]) {
      kit.add(intPlinthGeo, { color: C.stone, id: ID.STONE, pos: [px, floorY + 0.07, pz] });
      kit.add(intPillarGeo, { color: C.pillar, id: ID.WOOD, pos: [px, floorY + 1.94, pz] });
    }
  }

  // Raised altar at back (walkable all the way around)
  kit.add(new THREE.BoxGeometry(2.90, 0.24, 1.04), {
    color: C.trim, id: ID.WOOD, pos: [0, floorY + 0.12, -2.10],
  });
  kit.add(new THREE.BoxGeometry(2.40, 0.42, 0.78), {
    color: C.pillar, id: ID.WOOD, pos: [0, floorY + 0.45, -2.10],
  });
  kit.add(new THREE.BoxGeometry(1.40, 0.34, 0.04), {
    color: C.bannerRed, id: ID.WOOD, pos: [0, floorY + 0.48, -1.70], solid: false,
  });

  // Large round bronze mirror (ID.METAL, radius 0.70) framed by a gilded stand
  const altarTopY = floorY + 0.66;
  kit.add(new THREE.BoxGeometry(1.10, 0.16, 0.32), {
    color: C.gold, id: ID.WOOD, pos: [0, altarTopY + 0.08, -2.18], solid: false,
  });
  for (const sx of [-0.78, 0.78]) {
    kit.add(new THREE.BoxGeometry(0.12, 1.50, 0.14), {
      color: C.gold, id: ID.WOOD, pos: [sx, altarTopY + 0.86, -2.18], solid: false,
    });
  }
  kit.add(new THREE.BoxGeometry(1.82, 0.14, 0.18), {
    color: C.gold, id: ID.WOOD, pos: [0, altarTopY + 1.65, -2.18], solid: false,
  });
  kit.add(new THREE.BoxGeometry(1.40, 0.10, 0.14), {
    color: C.gold, id: ID.WOOD, pos: [0, altarTopY + 1.77, -2.18], solid: false,
  });
  kit.add(new THREE.TorusGeometry(0.73, 0.055, 8, 24), {
    color: C.gold, id: ID.WOOD, pos: [0, altarTopY + 0.86, -2.15], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.70, 0.70, 0.07, 24), {
    color: C.steel, id: ID.METAL, pos: [0, altarTopY + 0.86, -2.15], rot: [Math.PI * 0.5, 0, 0], solid: false,
  });

  // Altar candles
  for (const cx of [-0.98, -0.58, 0.58, 0.98]) {
    addCandle(kit, cx, altarTopY, -1.84, 1.0);
  }

  // Offering box
  kit.add(new THREE.BoxGeometry(1.24, 0.64, 0.62), {
    color: C.pillar, id: ID.WOOD, pos: [0, floorY + 0.32, -0.35],
  });
  for (let i = -2; i <= 2; i++) {
    kit.add(new THREE.BoxGeometry(1.16, 0.05, 0.06), {
      color: C.trim, id: ID.WOOD, pos: [0, floorY + 0.66, -0.35 + i * 0.11], solid: false,
    });
  }

  // Two tall floor lantern stands
  addFloorLanternStand(kit, -2.55, floorY, -1.65);
  addFloorLanternStand(kit, 2.55, floorY, -1.65);

  // Hanging paper lanterns from ceiling beams (above 2.5 m)
  for (const lx of [-1.35, 1.35]) {
    for (const lz of [-1.1, 0.6]) addHangingLantern(kit, lx, 4.96, lz);
  }

  // Long hanging banners on side walls
  const bannerColors = [C.bannerRed, C.bannerIndigo, C.bannerRed];
  const bannerZs = [-2.1, -0.5, 1.1];
  for (let i = 0; i < 3; i++) {
    addWallBanner(kit, -4.53, 4.72, bannerZs[i], bannerColors[i], 1);
    addWallBanner(kit, 4.53, 4.72, bannerZs[i], bannerColors[i], -1);
  }

  // Paler tatami mats
  for (const tz of [-1.7, -0.5, 0.7]) {
    addTatami(kit, -3.15, floorY, tz, 1.85, 0.92);
    addTatami(kit, 3.15, floorY, tz, 1.85, 0.92);
  }
  addTatami(kit, 0, floorY, -1.05, 2.20, 0.92);

  // 4 interior lights
  addLight(lights, place, -1.6, 3.6, 0.8, 1.3);
  addLight(lights, place, 1.6, 3.6, 0.8, 1.3);
  addLight(lights, place, -2.0, 2.9, -1.6, 1.4);
  addLight(lights, place, 2.0, 2.9, -1.6, 1.4);

  // Perimeter eave frieze + two-layer sweeping roofs + porch canopy
  kit.add(new THREE.BoxGeometry(11.6, 0.30, 0.45), { color: C.pillar, id: ID.WOOD, pos: [0, 5.14, 4.18] });
  kit.add(new THREE.BoxGeometry(11.6, 0.30, 0.45), { color: C.pillar, id: ID.WOOD, pos: [0, 5.14, -4.18] });
  for (const sx of [-5.58, 5.58]) {
    kit.add(new THREE.BoxGeometry(0.45, 0.30, 8.8), { color: C.pillar, id: ID.WOOD, pos: [sx, 5.14, 0] });
  }
  kit.add(curvedRoof(16.4, 12.6, 2.1, 0.85, 14), {
    color: C.roof, id: ID.ROOF, pos: [0, 5.20, 0],
  });
  kit.add(curvedRoof(6.2, 3.8, 1.35, 0.35, 8), {
    color: C.roof, id: ID.ROOF, pos: [0, 4.82, 4.65],
  });

  // Clerestory neck & upper hip-and-gable roof
  kit.add(new THREE.BoxGeometry(8.8, 1.0, 5.4), {
    color: C.wall, id: ID.WOOD, pos: [0, 6.72, 0],
  });
  kit.add(curvedRoof(13.6, 9.2, 2.35, 0.75, 12), {
    color: C.roof, id: ID.ROOF, pos: [0, 6.92, 0],
  });

  // Gable walls (hafu) + heavy ridge beam + chigi + katsuogi
  for (const sx of [-3.3, 3.3]) {
    kit.add(new THREE.BoxGeometry(0.45, 1.35, 2.8), {
      color: C.wall, id: ID.WOOD, pos: [sx, 8.12, 0],
    });
  }
  kit.add(curvedBeam(7.2, 0.38, 0.42, 0.42, 0.22, 10, 0.2), {
    color: C.roof, id: ID.ROOF, pos: [0, 9.12, 0],
  });
  addChigiAndKatsuogi(kit, 3.05, 9.39, 1.0);

  // Two stone lanterns in front + large torii 11 m in front
  addLantern(kit, place, -3.8, 8.0, lights, 1.15);
  addLantern(kit, place, 3.8, 8.0, lights, 1.15);

  const toriiZ = 11.0;
  addTorii(kit, 6.5, 6.0, groundOffset(place, 0, toriiZ), toriiZ);

  return kit.settle(place);
}

function buildPagoda(lights) {
  const place = PLACES.pagoda;
  const kit = new Kit();

  // Stone podium (top y = 0.80) + lower stone plinth + 5 real low steps (0.16 m high, 0.38 m tread)
  kit.add(new THREE.BoxGeometry(7.6, 0.96, 7.6), {
    color: C.stone, id: ID.STONE, pos: [0, 0.32, 0],
  });
  kit.add(new THREE.BoxGeometry(8.1, 0.36, 8.1), {
    color: C.stoneDark, id: ID.STONE, pos: [0, 0.04, 0],
  });
  for (let i = 0; i < 5; i++) {
    const stepTop = (i + 1) * 0.16;
    const frontZ = 5.32 - i * 0.38;
    const depth = 0.48;
    kit.add(new THREE.BoxGeometry(2.6, stepTop + 0.14, depth), {
      color: i % 2 === 0 ? C.stone : C.stoneDark,
      id: ID.STONE,
      pos: [0, (stepTop - 0.14) * 0.5, frontZ - depth * 0.5],
    });
  }
  for (const sx of [-1.43, 1.43]) {
    kit.add(new THREE.BoxGeometry(0.26, 0.94, 1.62), {
      color: C.stoneDark, id: ID.STONE, pos: [sx, 0.33, 4.56],
    });
  }

  // Ground floor wooden floor flush at y = 0.80 (zero threshold)
  const floorY = 0.80;
  kit.add(new THREE.BoxGeometry(4.70, 0.16, 4.70), {
    color: C.deck, id: ID.WOOD, pos: [0, floorY - 0.08, 0],
  });

  // Five proportionally scaled storeys
  const storeys = [
    { wallW: 5.10, wallH: 3.20, yBase: 0.80, roofW: 8.40, roofH: 1.50, lift: 0.62 },
    { wallW: 4.40, wallH: 2.15, yBase: 4.20, roofW: 7.40, roofH: 1.40, lift: 0.56 },
    { wallW: 3.80, wallH: 1.90, yBase: 6.50, roofW: 6.45, roofH: 1.30, lift: 0.50 },
    { wallW: 3.25, wallH: 1.70, yBase: 8.55, roofW: 5.55, roofH: 1.18, lift: 0.45 },
    { wallW: 2.75, wallH: 1.55, yBase: 10.40, roofW: 4.75, roofH: 1.30, lift: 0.40 },
  ];

  storeys.forEach((s, idx) => {
    const wallY = s.yBase + s.wallH * 0.5;
    const half = s.wallW * 0.5;

    if (idx === 0) {
      // Enterable ground floor: 4.70 m square inside, 3.08 m ceiling, 1.80 x 2.50 m front doorway
      const wallT = 0.20;
      const innerW = s.wallW - wallT * 2;
      const doorHalfW = 0.90;
      const doorH = 2.50;

      kit.add(new THREE.BoxGeometry(wallT, s.wallH, s.wallW), {
        color: C.wall, id: ID.WOOD, pos: [-half + wallT * 0.5, wallY, 0],
      });
      kit.add(new THREE.BoxGeometry(wallT, s.wallH, s.wallW), {
        color: C.wall, id: ID.WOOD, pos: [half - wallT * 0.5, wallY, 0],
      });
      kit.add(new THREE.BoxGeometry(innerW, s.wallH, wallT), {
        color: C.wall, id: ID.WOOD, pos: [0, wallY, -half + wallT * 0.5],
      });

      const sideW = innerW * 0.5 - doorHalfW;
      for (const side of [-1, 1]) {
        kit.add(new THREE.BoxGeometry(sideW, s.wallH, wallT), {
          color: C.wall, id: ID.WOOD, pos: [side * (doorHalfW + sideW * 0.5), wallY, half - wallT * 0.5],
        });
        kit.add(new THREE.BoxGeometry(0.10, doorH + 0.06, 0.26), {
          color: C.trim, id: ID.WOOD, pos: [side * (doorHalfW + 0.05), floorY + doorH * 0.5, half - wallT * 0.5],
        });
        addFoldedDoor(kit, side * (doorHalfW + 0.06), floorY, half + 0.02, 0.86, doorH - 0.06, side);
      }
      const lintelH = s.wallH - doorH;
      kit.add(new THREE.BoxGeometry(doorHalfW * 2, lintelH, wallT), {
        color: C.wall, id: ID.WOOD, pos: [0, floorY + doorH + lintelH * 0.5, half - wallT * 0.5],
      });
      kit.add(new THREE.BoxGeometry(2.04, 0.14, 0.28), {
        color: C.trim, id: ID.WOOD, pos: [0, floorY + doorH + 0.07, half - wallT * 0.5],
      });

      // Interior ceiling + exposed crossbeams (>= 2.9 m above floor)
      kit.add(new THREE.BoxGeometry(innerW, 0.12, innerW), {
        color: C.trim, id: ID.WOOD, pos: [0, floorY + 3.14, 0],
      });
      for (const bz of [-1.1, 1.1]) {
        kit.add(new THREE.BoxGeometry(innerW, 0.16, 0.18), {
          color: C.pillar, id: ID.WOOD, pos: [0, floorY + 3.00, bz],
        });
      }
      for (const bx of [-1.1, 1.1]) {
        kit.add(new THREE.BoxGeometry(0.18, 0.16, innerW), {
          color: C.pillar, id: ID.WOOD, pos: [bx, floorY + 3.00, 0],
        });
      }

      // Thick central pillar (radius 0.30)
      kit.add(new THREE.CylinderGeometry(0.30, 0.30, 3.12, 12), {
        color: C.pillar, id: ID.WOOD, pos: [0, floorY + 1.56, 0],
      });
      kit.add(new THREE.CylinderGeometry(0.36, 0.38, 0.10, 12), {
        color: C.stone, id: ID.STONE, pos: [0, floorY + 0.05, 0],
      });

      // Small altar + candles against the back wall
      kit.add(new THREE.BoxGeometry(1.60, 0.64, 0.58), {
        color: C.pillar, id: ID.WOOD, pos: [0, floorY + 0.32, -2.06],
      });
      kit.add(new THREE.BoxGeometry(0.95, 0.26, 0.04), {
        color: C.bannerRed, id: ID.WOOD, pos: [0, floorY + 0.48, -1.76], solid: false,
      });
      kit.add(new THREE.TorusGeometry(0.28, 0.035, 8, 18), {
        color: C.gold, id: ID.WOOD, pos: [0, floorY + 1.02, -2.12], solid: false,
      });
      kit.add(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 18), {
        color: C.steel, id: ID.METAL, pos: [0, floorY + 1.02, -2.12], rot: [Math.PI * 0.5, 0, 0], solid: false,
      });
      addCandle(kit, -0.56, floorY + 0.64, -1.92, 0.9);
      addCandle(kit, 0.56, floorY + 0.64, -1.92, 0.9);

      // Paler side tatami mats
      addTatami(kit, -1.45, floorY, -0.25, 1.45, 0.82);
      addTatami(kit, 1.45, floorY, -0.25, 1.45, 0.82);

      // Back window (solid back wall behind it)
      addWindow(kit, 0, s.yBase + 1.65, -half - 0.02, 1.15, 1.25, 0);
      addWindow(kit, 0, s.yBase + 1.65, -half + wallT + 0.02, 1.15, 1.25, 0);

      // 2 lights inside pagoda
      addLight(lights, place, 0, floorY + 1.45, -1.45, 1.15);
      addLight(lights, place, 0, floorY + 2.25, 0.95, 1.05);
    } else {
      kit.add(new THREE.BoxGeometry(s.wallW, s.wallH, s.wallW), {
        color: C.wall, id: ID.WOOD, pos: [0, wallY, 0],
      });
    }

    // Corner and midpoint pillars + top collar (skip front midpoint on ground floor doorway)
    const pSize = Math.max(0.16, 0.24 - idx * 0.015);
    for (const px of [-half, 0, half]) {
      for (const pz of [-half, 0, half]) {
        if (px === 0 && pz === 0) continue;
        if (idx === 0 && px === 0 && pz === half) continue;
        kit.add(new THREE.BoxGeometry(pSize, s.wallH + 0.04, pSize), {
          color: C.pillar, id: ID.WOOD, pos: [px, wallY, pz],
        });
      }
    }
    if (idx === 0) {
      for (const sx of [-half - 0.10, half + 0.10]) {
        kit.add(new THREE.BoxGeometry(0.24, 0.24, s.wallW + 0.42), {
          color: C.trim, id: ID.WOOD, pos: [sx, s.yBase + s.wallH - 0.1, 0],
        });
      }
      for (const sz of [-half - 0.10, half + 0.10]) {
        kit.add(new THREE.BoxGeometry(s.wallW + 0.42, 0.24, 0.24), {
          color: C.trim, id: ID.WOOD, pos: [0, s.yBase + s.wallH - 0.1, sz],
        });
      }
    } else {
      kit.add(new THREE.BoxGeometry(s.wallW + 0.42, 0.24, s.wallW + 0.42), {
        color: C.trim, id: ID.WOOD, pos: [0, s.yBase + s.wallH - 0.1, 0],
      });
      if (idx <= 2) {
        addWindow(kit, 0, wallY, half + 0.02, 0.90, 0.90, 0);
      }
    }

    const roofY = s.yBase + s.wallH - 0.15;
    kit.add(curvedRoof(s.roofW, s.roofW, s.roofH, s.lift, 10), {
      color: C.roof, id: ID.ROOF, pos: [0, roofY, 0],
    });
  });

  // Tall spire with rings (sorin) - roof ornament
  const sorinBase = 12.90;
  kit.add(new THREE.BoxGeometry(1.05, 0.46, 1.05), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 0.23, 0], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.32, 0.42, 0.28, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 0.56, 0], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.08, 0.12, 5.10, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 3.1, 0], solid: false,
  });
  for (let r = 0; r < 9; r++) {
    const rad = 0.36 - r * 0.016;
    kit.add(new THREE.CylinderGeometry(rad, rad, 0.13, 12), {
      color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 1.0 + r * 0.37, 0], solid: false,
    });
  }
  kit.add(new THREE.BoxGeometry(0.72, 0.68, 0.13), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 4.6, 0], solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.13, 0.68, 0.72), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 4.6, 0], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.07, 0.20, 0.58, 10), {
    color: C.bronze, id: ID.ROOF, pos: [0, sorinBase + 5.25, 0], solid: false,
  });

  addLantern(kit, place, 2.6, 6.4, lights, 1.0);

  return kit.settle(place);
}

function buildGate(lights) {
  const place = PLACES.gate;
  const kit = new Kit();

  // Big lone torii (8 m tall, 8.5 m wide)
  addTorii(kit, 8.5, 8.0, groundOffset(place, 0, 0), 0);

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
    color: C.roof, id: ID.ROOF, pos: [0, hDy + 1.92, hz], solid: false,
  });
  for (const sx of [-0.30, 0.30]) {
    for (const dir of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.12, 0.46, 0.12), {
        color: C.pillar, id: ID.WOOD, pos: [sx, hDy + 1.96, hz + dir * 0.04], rot: [dir * 0.62, 0, 0], solid: false,
      });
    }
  }

  // Two stone lanterns
  addLantern(kit, place, -3.6, 3.2, lights, 1.1);
  addLantern(kit, place, 3.6, 3.2, lights, 1.1);

  return kit.settle(place);
}

export function createShrines() {
  const lights = [];

  const hall = buildHall(lights);
  const pagoda = buildPagoda(lights);
  const gate = buildGate(lights);

  const geometry = mergeGeometries([hall.geometry, pagoda.geometry, gate.geometry]);
  const solid = mergeGeometries([hall.solid, pagoda.solid, gate.solid]);
  return { geometry, solid, lights };
}
