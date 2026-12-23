import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, ID, rng, clamp } from '../kit.js';
import { PLACES, height, roadDistance, roadLines, pondDistance } from './terrain.js';
import { curvedRoof } from './shrines.js';

const C = {
  timberDark: '#4a3527',
  timberWarm: '#6b4a33',
  paper: '#ffcf8a',
  stone: '#8b8a84',
  stoneDark: '#73726c',
  straw: '#9a7b45',
  plaster: '#d9d0bc',
  lattice: '#35312e',
  roofDark: '#333940',
  bronze: '#6f7d5e',
  iron: '#3f444a',
  nobori: '#d8c49a',
  tatami: '#8a915d',
  tatamiEdge: '#3e382e',
  earth: '#5c4b39',
  scroll: '#e5decb',
  cushion: '#586b5c',
  bamboo: '#8b9058',
  rope: '#c4ab72',
  ember: '#ff9d36',
  water: '#293c42',
  crate: '#7b593a',
};

function localToWorld(place, lx, ly, lz) {
  const c = Math.cos(place.rot);
  const s = Math.sin(place.rot);
  return {
    x: place.x + lx * c + lz * s,
    y: place.y + ly,
    z: place.z - lx * s + lz * c,
  };
}

function addPostBetween(kit, p0, p1, w, opts) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  if (len < 1e-4) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const mid = v0.add(v1).multiplyScalar(0.5);
  kit.add(new THREE.BoxGeometry(w, len, w), {
    ...opts,
    pos: [mid.x, mid.y, mid.z],
    rot: [e.x, e.y, e.z],
  });
}

// Closed triangular prism along Z with outward normals on every face.
function createGablePrism(width, heightVal, depth) {
  const hw = width * 0.5;
  const hz = depth * 0.5;
  const p = [
    -hw, 0, hz, hw, 0, hz, 0, heightVal, hz, // front
    -hw, 0, -hz, 0, heightVal, -hz, hw, 0, -hz, // back
    -hw, 0, -hz, -hw, 0, hz, 0, heightVal, hz, -hw, 0, -hz, 0, heightVal, hz, 0, heightVal, -hz, // left slope
    hw, 0, hz, hw, 0, -hz, 0, heightVal, -hz, hw, 0, hz, 0, heightVal, -hz, 0, heightVal, hz, // right slope
    -hw, 0, -hz, hw, 0, -hz, hw, 0, hz, -hw, 0, -hz, hw, 0, hz, -hw, 0, hz, // bottom
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.computeVertexNormals();
  return geo;
}

function addGableRoofSlabs(kit, spanX, riseY, lengthZ, peakY, thickness, color, id) {
  const theta = Math.atan2(riseY, spanX);
  const slopeLen = Math.hypot(spanX, riseY) + 0.08;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  for (const side of [-1, 1]) {
    const cx = side * (spanX * 0.5) - side * (thickness * 0.5) * sinT;
    const cy = peakY - riseY * 0.5 - (thickness * 0.5) * cosT;
    kit.add(new THREE.BoxGeometry(slopeLen, thickness, lengthZ), {
      color, id, pos: [cx, cy, 0], rot: [0, 0, -side * theta],
    });
  }
}

function addBarrel(kit, pos, rot, r = 0.30, h = 0.76, strawWrap = false) {
  const bodyColor = strawWrap ? C.nobori : C.timberWarm;
  const bandColor = strawWrap ? C.lattice : C.timberDark;
  const g = new THREE.Group();
  const baseRot = rot ?? [0, 0, 0];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...baseRot));
  const addPart = (geo, localPos, color) => {
    const wp = new THREE.Vector3(...localPos).applyQuaternion(q).add(new THREE.Vector3(...pos));
    kit.add(geo, { color, id: ID.WOOD, pos: [wp.x, wp.y, wp.z], rot: baseRot });
  };
  addPart(new THREE.CylinderGeometry(r * 0.92, r * 0.92, h, 10), [0, 0, 0], bodyColor);
  for (const dy of [-h * 0.32, 0, h * 0.32]) {
    addPart(new THREE.CylinderGeometry(r, r, 0.11, 10), [0, dy, 0], bandColor);
  }
  void g;
}

function addLanternBox(kit, pos, size = 0.34, emissive = 0.72) {
  const [x, y, z] = pos;
  kit.add(new THREE.CylinderGeometry(0.055, 0.055, 0.65, 6), {
    color: C.timberDark, id: ID.WOOD, pos: [x, y + 0.42, z], solid: false,
  });
  kit.add(new THREE.BoxGeometry(size, size * 1.25, size), {
    color: C.paper, id: ID.LIGHT, emissive, pos: [x, y, z], solid: false,
  });
  for (const dy of [-size * 0.66, size * 0.66]) {
    kit.add(new THREE.BoxGeometry(size * 1.15, 0.11, size * 1.15), {
      color: C.timberDark, id: ID.WOOD, pos: [x, y + dy, z], solid: false,
    });
  }
}

function addShojiWallSegment(kit, cx, z, w, yBase, wallH, sillH, topBeamH, solid = true) {
  const midH = wallH - sillH - topBeamH;
  kit.add(new THREE.BoxGeometry(w, sillH, 0.18), {
    color: C.timberWarm, id: ID.WOOD, pos: [cx, yBase + sillH * 0.5, z], solid,
  });
  kit.add(new THREE.BoxGeometry(w, topBeamH, 0.20), {
    color: C.timberDark, id: ID.WOOD, pos: [cx, yBase + wallH - topBeamH * 0.5, z], solid,
  });
  const winY = yBase + sillH + midH * 0.5;
  kit.add(new THREE.BoxGeometry(w - 0.12, midH, 0.12), {
    color: C.paper, id: ID.LIGHT, emissive: 0.58, pos: [cx, winY, z], solid: false,
  });
  for (const dx of [-w * 0.46, 0, w * 0.46]) {
    kit.add(new THREE.BoxGeometry(0.14, midH + 0.1, 0.18), {
      color: C.timberDark, id: ID.WOOD, pos: [cx + dx, winY, z], solid,
    });
  }
  kit.add(new THREE.BoxGeometry(w, 0.12, 0.18), {
    color: C.timberDark, id: ID.WOOD, pos: [cx, winY, z], solid: false,
  });
}

// 1. PLACES.tea: Tea house (~7 x 5.5 m) with L-veranda, open shoji front, tatami, hearth, alcove, lantern
function buildTeaHouse(lights) {
  const place = PLACES.tea;
  const kit = new Kit();

  // Raised wooden veranda + main floor at y = 0.40 m (main room: X -2.8..2.8, Z -2.6..1.6; veranda: +Z to 2.8, +X to 4.0)
  kit.add(new THREE.BoxGeometry(5.6, 0.20, 4.2), {
    color: C.tatami, id: ID.WOOD, pos: [0, 0.30, -0.5],
  });
  // Flush tatami grid accent bands (no raised lip)
  for (const tx of [-1.4, 0, 1.4]) {
    kit.add(new THREE.BoxGeometry(0.12, 0.202, 4.1), {
      color: C.tatamiEdge, id: ID.WOOD, pos: [tx, 0.299, -0.5], solid: false,
    });
  }
  // Front veranda deck (Z: 1.6..2.8, X: -2.8..4.0) + Side veranda deck (X: 2.8..4.0, Z: -2.6..1.6)
  kit.add(new THREE.BoxGeometry(6.8, 0.20, 1.2), {
    color: C.timberWarm, id: ID.WOOD, pos: [0.6, 0.30, 2.2],
  });
  kit.add(new THREE.BoxGeometry(1.2, 0.20, 4.2), {
    color: C.timberWarm, id: ID.WOOD, pos: [3.4, 0.30, -0.5],
  });
  // Under-veranda foundation stilts
  for (const sx of [-2.65, -0.9, 0.9, 2.7, 3.85]) {
    for (const sz of [-2.45, 0.2, 2.65]) {
      if (sx < 2.7 && sz > -2.4 && sz < 2.6) continue;
      kit.add(new THREE.BoxGeometry(0.18, 0.50, 0.18), {
        color: C.timberDark, id: ID.WOOD, pos: [sx, 0.0, sz],
      });
    }
  }

  // Front step (0.20 m high, 0.50 m deep, centered on wide opening)
  kit.add(new THREE.BoxGeometry(3.2, 0.40, 0.50), {
    color: C.stone, id: ID.STONE, pos: [0, 0.0, 3.05],
  });
  // Side stepping stone (0.20 m high, 0.45 m deep)
  kit.add(new THREE.BoxGeometry(0.45, 0.40, 1.4), {
    color: C.stone, id: ID.STONE, pos: [4.225, 0.0, 0.0],
  });

  // Back wall (Z = -2.51, thickness 0.18 m, ceiling y = 3.15 -> 2.75 m headroom)
  kit.add(new THREE.BoxGeometry(5.6, 2.75, 0.18), {
    color: C.plaster, id: ID.WOOD, pos: [0, 1.775, -2.51],
  });
  for (const px of [-2.71, -0.65, 2.71]) {
    kit.add(new THREE.BoxGeometry(0.20, 2.78, 0.24), {
      color: C.timberDark, id: ID.WOOD, pos: [px, 1.78, -2.48],
    });
  }

  // Alcove (tokonoma) on back-left (X: -2.6..-0.75, Z: -2.42..-1.92)
  kit.add(new THREE.BoxGeometry(1.85, 0.14, 0.52), {
    color: C.timberDark, id: ID.WOOD, pos: [-1.68, 0.37, -2.18], // top at 0.44 (0.04 m <= 0.05 m)
  });
  // Hanging scroll + rollers (solid: false)
  kit.add(new THREE.BoxGeometry(0.68, 1.35, 0.11), {
    color: C.scroll, id: ID.WOOD, pos: [-1.85, 1.72, -2.35], solid: false,
  });
  for (const dy of [-0.68, 0.68]) {
    kit.add(new THREE.BoxGeometry(0.80, 0.11, 0.12), {
      color: C.timberDark, id: ID.WOOD, pos: [-1.85, 1.72 + dy, -2.33], solid: false,
    });
  }
  // Vase + branch (solid: false)
  kit.add(new THREE.CylinderGeometry(0.11, 0.14, 0.38, 10), {
    color: C.bronze, id: ID.WOOD, pos: [-1.15, 0.63, -2.18], solid: false,
  });
  kit.add(new THREE.BoxGeometry(0.11, 0.55, 0.11), {
    color: C.timberDark, id: ID.WOOD, pos: [-1.10, 0.98, -2.16], rot: [0.15, 0, -0.35], solid: false,
  });

  // Left wall (X = -2.71, Z = -2.6..1.6): timber & shoji window
  kit.add(new THREE.BoxGeometry(0.18, 0.80, 4.2), {
    color: C.timberWarm, id: ID.WOOD, pos: [-2.71, 0.80, -0.5],
  });
  kit.add(new THREE.BoxGeometry(0.18, 0.55, 4.2), {
    color: C.timberDark, id: ID.WOOD, pos: [-2.71, 2.88, -0.5],
  });
  kit.add(new THREE.BoxGeometry(0.12, 1.45, 3.8), {
    color: C.paper, id: ID.LIGHT, emissive: 0.55, pos: [-2.71, 1.92, -0.5], solid: false,
  });
  for (const wz of [-2.4, -0.5, 1.5]) {
    kit.add(new THREE.BoxGeometry(0.20, 2.75, 0.18), {
      color: C.timberDark, id: ID.WOOD, pos: [-2.71, 1.775, wz],
    });
  }

  // Right wall overlooking side veranda (X = +2.71, Z = -2.6..1.6): open shoji windows
  kit.add(new THREE.BoxGeometry(0.18, 0.55, 4.2), {
    color: C.timberWarm, id: ID.WOOD, pos: [2.71, 0.675, -0.5],
  });
  kit.add(new THREE.BoxGeometry(0.18, 0.50, 4.2), {
    color: C.timberDark, id: ID.WOOD, pos: [2.71, 2.90, -0.5],
  });
  kit.add(new THREE.BoxGeometry(0.12, 1.75, 3.8), {
    color: C.paper, id: ID.LIGHT, emissive: 0.6, pos: [2.71, 1.80, -0.5], solid: false,
  });
  for (const wz of [-2.5, -0.5, 1.5]) {
    kit.add(new THREE.BoxGeometry(0.20, 2.75, 0.20), {
      color: C.timberDark, id: ID.WOOD, pos: [2.71, 1.775, wz],
    });
  }

  // Front wall (Z = 1.55): opening X = -1.5..1.5 (3.0 m wide), height y = 0.40..2.95 (2.55 m high)
  kit.add(new THREE.BoxGeometry(5.6, 0.28, 0.22), {
    color: C.timberDark, id: ID.WOOD, pos: [0, 3.09, 1.55],
  });
  // Pushed-aside sliding paper screens on left and right (outside [-1.5, +1.5])
  for (const sx of [-2.12, 2.12]) {
    addShojiWallSegment(kit, sx, 1.55, 1.18, 0.40, 2.55, 0.35, 0.14, true);
  }

  // Veranda perimeter pillars & tie beams (clear front span X = -1.75..1.75)
  for (const px of [-2.68, -1.75, 1.75, 3.88]) {
    kit.add(new THREE.BoxGeometry(0.18, 2.82, 0.18), {
      color: C.timberDark, id: ID.WOOD, pos: [px, 1.81, 2.68],
    });
  }
  for (const pz of [-2.48, -0.75, 0.95]) {
    kit.add(new THREE.BoxGeometry(0.18, 2.82, 0.18), {
      color: C.timberDark, id: ID.WOOD, pos: [3.88, 1.81, pz],
    });
  }
  kit.add(new THREE.BoxGeometry(6.75, 0.22, 0.22), {
    color: C.timberDark, id: ID.WOOD, pos: [0.6, 3.16, 2.68],
  });
  kit.add(new THREE.BoxGeometry(0.22, 0.22, 5.35), {
    color: C.timberDark, id: ID.WOOD, pos: [3.88, 3.16, 0.1],
  });

  // Gently curved hipped roof
  kit.add(curvedRoof(8.8, 7.4, 1.75, 0.38, 10), {
    color: C.roofDark, id: ID.ROOF, pos: [0.6, 3.24, 0.1],
  });
  kit.add(new THREE.BoxGeometry(2.0, 0.24, 0.24), {
    color: C.timberDark, id: ID.ROOF, pos: [0.6, 4.98, 0.1],
  });

  // Interior: sunken hearth with glowing embers + iron kettle
  kit.add(new THREE.BoxGeometry(0.98, 0.14, 0.98), {
    color: C.stoneDark, id: ID.STONE, pos: [-0.55, 0.35, -0.35], // top at 0.42
  });
  kit.add(new THREE.BoxGeometry(0.56, 0.12, 0.56), {
    color: C.ember, id: ID.LIGHT, emissive: 0.78, pos: [-0.55, 0.42, -0.35], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.20, 0.22, 0.28, 10), {
    color: C.iron, id: ID.STEEL, pos: [-0.55, 0.70, -0.35],
  });
  kit.add(new THREE.CylinderGeometry(0.055, 0.055, 2.35, 6), {
    color: C.iron, id: ID.WOOD, pos: [-0.55, 1.98, -0.35], solid: false,
  });

  // Low table + cushions + teapot (solid: false on cushions & small clutter)
  kit.add(new THREE.BoxGeometry(1.10, 0.12, 0.78), {
    color: C.timberWarm, id: ID.WOOD, pos: [1.45, 0.68, -0.35],
  });
  for (const lx of [-0.42, 0.42]) {
    for (const lz of [-0.28, 0.28]) {
      kit.add(new THREE.BoxGeometry(0.12, 0.26, 0.12), {
        color: C.timberDark, id: ID.WOOD, pos: [1.45 + lx, 0.53, -0.35 + lz],
      });
    }
  }
  for (const cz of [-1.02, 0.32]) {
    kit.add(new THREE.BoxGeometry(0.52, 0.11, 0.52), {
      color: C.cushion, id: ID.WOOD, pos: [1.45, 0.455, cz], solid: false,
    });
  }
  kit.add(new THREE.CylinderGeometry(0.10, 0.11, 0.16, 8), {
    color: C.iron, id: ID.STEEL, pos: [1.45, 0.82, -0.35], solid: false,
  });

  // Hanging paper lantern
  addLanternBox(kit, [0.35, 2.52, 0.75], 0.36, 0.76);

  const lLantern = localToWorld(place, 0.35, 2.52, 0.75);
  lights.push({ ...lLantern, strength: 1.0 });
  const lHearth = localToWorld(place, -0.55, 0.65, -0.35);
  lights.push({ ...lHearth, strength: 0.75 });

  return kit.settle(place);
}

// 2. PLACES.farm: Gassho farmhouse (~9 x 7 m, ~8 m steep thatched roof, 2 m x 2.45 m door, interior + exterior props)
function buildFarmHouse(lights) {
  const place = PLACES.farm;
  const kit = new Kit();

  // Earth floor (top at y = 0.02, flush entry apron)
  kit.add(new THREE.BoxGeometry(7.0, 0.24, 9.0), {
    color: C.earth, id: ID.GROUND, pos: [0, -0.10, 0],
  });
  kit.add(new THREE.BoxGeometry(2.6, 0.20, 0.90), {
    color: C.earth, id: ID.GROUND, pos: [0, -0.08, 4.95],
  });

  // Ground walls (X: -3.5..3.5, Z: -4.5..4.5, y: 0..2.85 m, thickness 0.22 m)
  kit.add(new THREE.BoxGeometry(7.0, 2.85, 0.22), {
    color: C.plaster, id: ID.WOOD, pos: [0, 1.425, -4.39],
  });
  // Left wall with glowing shoji window
  kit.add(new THREE.BoxGeometry(0.22, 2.85, 3.6), {
    color: C.plaster, id: ID.WOOD, pos: [-3.39, 1.425, -2.7],
  });
  kit.add(new THREE.BoxGeometry(0.22, 2.85, 3.8), {
    color: C.plaster, id: ID.WOOD, pos: [-3.39, 1.425, 2.6],
  });
  kit.add(new THREE.BoxGeometry(0.22, 1.15, 1.6), {
    color: C.timberWarm, id: ID.WOOD, pos: [-3.39, 0.575, -0.1],
  });
  kit.add(new THREE.BoxGeometry(0.22, 0.55, 1.6), {
    color: C.timberDark, id: ID.WOOD, pos: [-3.39, 2.575, -0.1],
  });
  kit.add(new THREE.BoxGeometry(0.14, 1.15, 1.45), {
    color: C.paper, id: ID.LIGHT, emissive: 0.55, pos: [-3.39, 1.725, -0.1], solid: false,
  });

  // Right wall
  kit.add(new THREE.BoxGeometry(0.22, 2.85, 9.0), {
    color: C.plaster, id: ID.WOOD, pos: [3.39, 1.425, 0],
  });

  // Front wall (Z = 4.39): doorway X = -1.0..1.0 (2.0 m wide), height 2.45 m
  kit.add(new THREE.BoxGeometry(2.5, 2.85, 0.22), {
    color: C.plaster, id: ID.WOOD, pos: [-2.25, 1.425, 4.39],
  });
  kit.add(new THREE.BoxGeometry(2.5, 2.85, 0.22), {
    color: C.plaster, id: ID.WOOD, pos: [2.25, 1.425, 4.39],
  });
  kit.add(new THREE.BoxGeometry(2.0, 0.42, 0.24), {
    color: C.timberDark, id: ID.WOOD, pos: [0, 2.66, 4.39],
  });
  // Pushed-aside wooden sliding door
  kit.add(new THREE.BoxGeometry(1.75, 2.40, 0.14), {
    color: C.timberWarm, id: ID.WOOD, pos: [-2.05, 1.22, 4.58],
  });

  // Timber framing posts around exterior (outside the 2.0 m doorway [-1.0, 1.0])
  for (const px of [-3.42, -1.14, 1.14, 3.42]) {
    kit.add(new THREE.BoxGeometry(0.24, 2.90, 0.26), {
      color: C.timberDark, id: ID.WOOD, pos: [px, 1.45, 4.40],
    });
  }
  for (const px of [-3.42, 0, 3.42]) {
    kit.add(new THREE.BoxGeometry(0.24, 2.90, 0.26), {
      color: C.timberDark, id: ID.WOOD, pos: [px, 1.45, -4.40],
    });
  }
  for (const pz of [-2.2, 0, 2.2]) {
    for (const px of [-3.42, 3.42]) {
      kit.add(new THREE.BoxGeometry(0.26, 2.90, 0.24), {
        color: C.timberDark, id: ID.WOOD, pos: [px, 1.45, pz],
      });
    }
  }

  // Front & back triangular gables (y: 2.85 -> 7.95)
  const gableGeo = createGablePrism(7.0, 5.1, 0.22);
  for (const gz of [-4.39, 4.39]) {
    kit.add(gableGeo, { color: C.timberWarm, id: ID.WOOD, pos: [0, 2.85, gz] });
    kit.add(new THREE.BoxGeometry(4.4, 0.22, 0.28), {
      color: C.timberDark, id: ID.WOOD, pos: [0, 4.65, gz],
    });
    kit.add(new THREE.BoxGeometry(0.85, 0.90, 0.26), {
      color: C.paper, id: ID.LIGHT, emissive: 0.55, pos: [0, 5.35, gz], solid: false,
    });
  }

  // Steep thick gassho thatched roof (total height ~8 m)
  addGableRoofSlabs(kit, 4.65, 5.95, 10.8, 8.0, 0.58, C.straw, ID.ROOF);
  // Thick lower thatch eaves skirt for unmistakable gassho silhouette
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(0.65, 0.72, 10.9), {
      color: C.straw, id: ID.ROOF, pos: [side * 4.45, 2.15, 0], rot: [0, 0, side * 0.25],
    });
  }
  // Ridge beam + crossed thatch-binding poles
  kit.add(new THREE.BoxGeometry(0.46, 0.44, 11.1), {
    color: C.timberDark, id: ID.ROOF, pos: [0, 8.02, 0],
  });
  for (const rz of [-4.5, -2.7, -0.9, 0.9, 2.7, 4.5]) {
    for (const dir of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.14, 1.35, 0.14), {
        color: C.timberWarm, id: ID.WOOD, pos: [dir * 0.18, 8.05, rz], rot: [0, 0, -dir * 0.68],
      });
    }
  }

  // Interior loft beams (underside at y = 2.80 m -> 2.78 m clear height >= 2.5 m) & partial rear loft deck
  for (const bz of [-3.0, -1.0, 1.0, 2.8]) {
    kit.add(new THREE.BoxGeometry(6.7, 0.28, 0.28), {
      color: C.timberDark, id: ID.WOOD, pos: [0, 2.94, bz],
    });
  }
  kit.add(new THREE.BoxGeometry(6.6, 0.16, 2.2), {
    color: C.timberWarm, id: ID.WOOD, pos: [0, 3.10, -3.2],
  });
  // Ladder up to loft (tucked by left wall)
  for (const lx of [-2.95, -2.40]) {
    addPostBetween(kit, [lx, 0.0, -1.3], [lx, 3.15, -2.2], 0.12, { color: C.timberDark, id: ID.WOOD });
  }
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    kit.add(new THREE.BoxGeometry(0.62, 0.11, 0.12), {
      color: C.timberWarm, id: ID.WOOD, pos: [-2.675, t * 3.15, -1.3 - t * 0.9],
    });
  }

  // Interior: open fire with hanging pot
  kit.add(new THREE.BoxGeometry(1.18, 0.14, 1.18), {
    color: C.stoneDark, id: ID.STONE, pos: [-0.6, -0.02, 0.4], // top at 0.05
  });
  kit.add(new THREE.BoxGeometry(0.62, 0.18, 0.62), {
    color: C.ember, id: ID.LIGHT, emissive: 0.80, pos: [-0.6, 0.10, 0.4], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 10), {
    color: C.iron, id: ID.STEEL, pos: [-0.6, 0.66, 0.4],
  });
  kit.add(new THREE.CylinderGeometry(0.055, 0.055, 2.15, 6), {
    color: C.timberDark, id: ID.WOOD, pos: [-0.6, 1.85, 0.4], solid: false,
  });

  // Interior: shelves with jars (right wall)
  for (const sz of [-0.65, 1.25]) {
    kit.add(new THREE.BoxGeometry(0.62, 2.10, 0.14), {
      color: C.timberDark, id: ID.WOOD, pos: [2.92, 1.07, sz],
    });
  }
  for (const sy of [0.68, 1.42]) {
    kit.add(new THREE.BoxGeometry(0.62, 0.12, 1.98), {
      color: C.timberWarm, id: ID.WOOD, pos: [2.92, sy, 0.30],
    });
  }
  const jarPositions = [
    [2.92, 0.92, -0.25, 0.16, 0.36],
    [2.92, 0.95, 0.30, 0.18, 0.42],
    [2.92, 0.90, 0.85, 0.15, 0.32],
    [2.92, 1.66, -0.15, 0.15, 0.36],
    [2.92, 1.68, 0.60, 0.17, 0.40],
  ];
  for (const [jx, jy, jz, jr, jh] of jarPositions) {
    kit.add(new THREE.CylinderGeometry(jr * 0.72, jr, jh, 8), {
      color: C.crate, id: ID.WOOD, pos: [jx, jy, jz], solid: false,
    });
  }

  // Interior: bed mat (back-right, solid: false)
  kit.add(new THREE.BoxGeometry(1.15, 0.14, 2.05), {
    color: C.nobori, id: ID.WOOD, pos: [2.05, 0.09, -3.15], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.12, 0.12, 0.70, 8), {
    color: C.cushion, id: ID.WOOD, pos: [2.05, 0.22, -3.92], rot: [0, 0, Math.PI * 0.5], solid: false,
  });

  // Interior: barrels (back-left)
  addBarrel(kit, [-2.55, 0.40, -3.75], [0, 0, 0], 0.32, 0.78);
  addBarrel(kit, [-1.80, 0.40, -3.75], [0, 0, 0], 0.32, 0.78);
  addBarrel(kit, [-2.55, 0.40, -3.00], [0, 0, 0], 0.30, 0.74);

  // Outside: firewood stack (front-left)
  kit.add(new THREE.BoxGeometry(1.45, 0.12, 0.72), {
    color: C.timberDark, id: ID.WOOD, pos: [-4.25, 0.06, 2.65],
  });
  for (const lx of [-4.90, -3.60]) {
    kit.add(new THREE.BoxGeometry(0.14, 1.05, 0.68), {
      color: C.timberDark, id: ID.WOOD, pos: [lx, 0.52, 2.65],
    });
  }
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      kit.add(new THREE.CylinderGeometry(0.08, 0.08, 0.66, 6), {
        color: (row + col) % 2 ? C.timberWarm : C.crate, id: ID.WOOD,
        pos: [-4.68 + col * 0.28, 0.22 + row * 0.20, 2.65],
        rot: [Math.PI * 0.5, 0, 0],
      });
    }
  }

  // Outside: two straw bundles (front-right)
  for (const [bx, bz] of [[4.35, 2.75], [4.55, 1.35]]) {
    kit.add(new THREE.CylinderGeometry(0.32, 0.52, 1.18, 10), {
      color: C.straw, id: ID.ROOF, pos: [bx, 0.58, bz],
    });
    kit.add(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 10), {
      color: C.rope, id: ID.WOOD, pos: [bx, 0.62, bz], solid: false,
    });
  }

  // Outside: drying rack (right side)
  for (const rz of [-2.35, -0.35]) {
    addPostBetween(kit, [4.25, 0, rz], [4.55, 1.85, rz], 0.13, { color: C.timberDark, id: ID.WOOD });
    addPostBetween(kit, [4.95, 0, rz], [4.55, 1.85, rz], 0.13, { color: C.timberDark, id: ID.WOOD });
  }
  kit.add(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 8), {
    color: C.bamboo, id: ID.WOOD, pos: [4.55, 1.78, -1.35], rot: [Math.PI * 0.5, 0, 0],
  });
  for (const dz of [-2.0, -1.55, -1.1, -0.65]) {
    kit.add(new THREE.BoxGeometry(0.18, 1.05, 0.30), {
      color: C.nobori, id: ID.WOOD, pos: [4.55, 1.25, dz], solid: false,
    });
  }

  const lFire = localToWorld(place, -0.6, 0.50, 0.4);
  lights.push({ ...lFire, strength: 1.15 });

  return kit.settle(place);
}

// 3. PLACES.store: White plaster storehouse (kura, ~5 x 4.5 m, 5 m tall, 1.5 m x 2.4 m open door)
function buildStorehouse(lights) {
  const place = PLACES.store;
  const kit = new Kit();

  // Floor at y = 0.16 + front entry step (0.16 m rise, 0.65 m depth -> 0 threshold)
  kit.add(new THREE.BoxGeometry(5.0, 0.36, 4.5), {
    color: C.stoneDark, id: ID.STONE, pos: [0, -0.02, 0],
  });
  kit.add(new THREE.BoxGeometry(2.2, 0.36, 0.65), {
    color: C.stone, id: ID.STONE, pos: [0, -0.02, 2.575],
  });

  // Thick plaster walls (0.30 m thick, y = 0.16..3.66 -> ceiling height 3.39 m >= 2.5 m)
  kit.add(new THREE.BoxGeometry(5.0, 3.50, 0.30), {
    color: C.plaster, id: ID.WOOD, pos: [0, 1.91, -2.10],
  });
  kit.add(new THREE.BoxGeometry(0.30, 3.50, 4.5), {
    color: C.plaster, id: ID.WOOD, pos: [-2.35, 1.91, 0],
  });
  kit.add(new THREE.BoxGeometry(0.30, 3.50, 4.5), {
    color: C.plaster, id: ID.WOOD, pos: [2.35, 1.91, 0],
  });
  // Front wall with 1.5 m wide x 2.4 m high door opening (X: -0.75..0.75, y: 0.16..2.56)
  kit.add(new THREE.BoxGeometry(1.75, 3.50, 0.30), {
    color: C.plaster, id: ID.WOOD, pos: [-1.625, 1.91, 2.10],
  });
  kit.add(new THREE.BoxGeometry(1.75, 3.50, 0.30), {
    color: C.plaster, id: ID.WOOD, pos: [1.625, 1.91, 2.10],
  });
  kit.add(new THREE.BoxGeometry(1.50, 1.10, 0.30), {
    color: C.plaster, id: ID.WOOD, pos: [0, 3.11, 2.10],
  });

  // Dark lattice band (namako-kabe) around lower exterior (y: 0.16..1.46), leaving doorway clear
  kit.add(new THREE.BoxGeometry(5.26, 0.14, 0.14), {
    color: C.lattice, id: ID.WOOD, pos: [0, 1.48, -2.31],
  });
  for (const sx of [-2.56, 2.56]) {
    kit.add(new THREE.BoxGeometry(0.14, 0.14, 4.76), {
      color: C.lattice, id: ID.WOOD, pos: [sx, 1.48, 0],
    });
  }
  for (const fx of [-1.69, 1.69]) {
    kit.add(new THREE.BoxGeometry(1.88, 0.14, 0.14), {
      color: C.lattice, id: ID.WOOD, pos: [fx, 1.48, 2.31],
    });
  }
  // Back & side lattice strips
  for (const bx of [-2.0, -1.0, 0, 1.0, 2.0]) {
    kit.add(new THREE.BoxGeometry(0.14, 1.30, 0.12), {
      color: C.lattice, id: ID.WOOD, pos: [bx, 0.81, -2.26],
    });
  }
  for (const bz of [-1.7, -0.55, 0.55, 1.7]) {
    for (const bx of [-2.51, 2.51]) {
      kit.add(new THREE.BoxGeometry(0.12, 1.30, 0.14), {
        color: C.lattice, id: ID.WOOD, pos: [bx, 0.81, bz],
      });
    }
  }
  for (const fx of [-2.1, -1.35, 1.35, 2.1]) {
    kit.add(new THREE.BoxGeometry(0.14, 1.30, 0.12), {
      color: C.lattice, id: ID.WOOD, pos: [fx, 0.81, 2.26],
    });
  }

  // Heavy open vault door swung outward to the left, completely clear of [-0.75, 0.75]
  kit.add(new THREE.BoxGeometry(1.42, 2.34, 0.26), {
    color: C.lattice, id: ID.WOOD, pos: [-1.18, 1.35, 2.95], rot: [0, -1.82, 0],
  });

  // Plaster cornice + gable end triangles + small tiled roof (~5 m tall)
  kit.add(new THREE.BoxGeometry(5.32, 0.26, 4.82), {
    color: C.plaster, id: ID.WOOD, pos: [0, 3.66, 0],
  });
  const kuraGable = createGablePrism(5.0, 1.25, 0.30);
  for (const gz of [-2.10, 2.10]) {
    kit.add(kuraGable, { color: C.plaster, id: ID.WOOD, pos: [0, 3.66, gz] });
  }
  addGableRoofSlabs(kit, 2.95, 1.48, 5.25, 5.02, 0.22, C.roofDark, ID.ROOF);
  kit.add(new THREE.BoxGeometry(0.36, 0.36, 5.42), {
    color: C.roofDark, id: ID.ROOF, pos: [0, 5.08, 0],
  });

  // Inside: crates (back-left)
  kit.add(new THREE.BoxGeometry(0.76, 0.62, 0.76), {
    color: C.crate, id: ID.WOOD, pos: [-1.45, 0.47, -1.25],
  });
  kit.add(new THREE.BoxGeometry(0.72, 0.58, 0.72), {
    color: C.timberWarm, id: ID.WOOD, pos: [-1.45, 1.07, -1.25], rot: [0, 0.18, 0],
  });
  kit.add(new THREE.BoxGeometry(0.70, 0.54, 0.70), {
    color: C.crate, id: ID.WOOD, pos: [-0.68, 0.43, -1.40],
  });

  // Inside: sake barrels in a 3-2-1 pyramid (right side, stacked along Z)
  const pyX = 1.45;
  const rB = 0.22;
  const dxStep = rB * 2.02;
  const dyStep = rB * 1.75;
  const pyramid = [
    [-dxStep, 0], [0, 0], [dxStep, 0],
    [-dxStep * 0.5, dyStep], [dxStep * 0.5, dyStep],
    [0, dyStep * 2],
  ];
  for (const [dz, dy] of pyramid) {
    addBarrel(kit, [pyX, 0.16 + rB + dy, -0.75 + dz], [0, 0, Math.PI * 0.5], rB, 0.52, true);
  }

  // Inside: sword stand + 2 blades (back-center)
  for (const sx of [-0.34, 0.34]) {
    kit.add(new THREE.BoxGeometry(0.12, 0.64, 0.26), {
      color: C.timberDark, id: ID.WOOD, pos: [sx, 0.48, -1.48],
    });
  }
  kit.add(new THREE.BoxGeometry(0.84, 0.12, 0.14), {
    color: C.timberDark, id: ID.WOOD, pos: [0, 0.24, -1.48],
  });
  for (const sy of [0.58, 0.76]) {
    kit.add(new THREE.BoxGeometry(0.98, 0.11, 0.11), {
      color: C.iron, id: ID.STEEL, pos: [0, sy, -1.48], solid: false,
    });
  }

  // Inside: one hanging paper lantern
  addLanternBox(kit, [0.85, 2.85, 0.90], 0.34, 0.72);
  const lStore = localToWorld(place, 0.85, 2.85, 0.90);
  lights.push({ ...lStore, strength: 0.9 });

  return kit.settle(place);
}

// 4. PLACES.bell: Open bell tower (shoro) with 0.6 m stone base, steps, 4 inward posts, curved roof, bronze bell, log
function buildBellTower() {
  const place = PLACES.bell;
  const kit = new Kit();

  // Stone base 0.60 m high (4.6 x 4.6 m) + 3-rise front steps (0.20 m rise, 0.40 m tread)
  kit.add(new THREE.BoxGeometry(4.6, 0.80, 4.6), {
    color: C.stone, id: ID.STONE, pos: [0, 0.20, 0], // top at 0.60
  });
  kit.add(new THREE.BoxGeometry(2.4, 0.55, 0.42), {
    color: C.stoneDark, id: ID.STONE, pos: [0, 0.125, 2.50], // top at 0.40
  });
  kit.add(new THREE.BoxGeometry(2.4, 0.35, 0.42), {
    color: C.stone, id: ID.STONE, pos: [0, 0.025, 2.90], // top at 0.20
  });

  // 4 thick inward-leaning posts (bottom +-1.75 at y=0.60 -> top +-1.42 at y=3.80)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      kit.add(new THREE.BoxGeometry(0.42, 0.14, 0.42), {
        color: C.stoneDark, id: ID.STONE, pos: [sx * 1.75, 0.56, sz * 1.75],
      });
      addPostBetween(kit, [sx * 1.75, 0.58, sz * 1.75], [sx * 1.42, 3.82, sz * 1.42], 0.28, {
        color: C.timberDark, id: ID.WOOD,
      });
    }
  }

  // Top tie beams (bottom y = 3.38 -> 2.78 m above 0.60 m platform >= 2.5 m) & bell beam
  for (const sz of [-1.45, 1.45]) {
    kit.add(new THREE.BoxGeometry(3.3, 0.28, 0.26), {
      color: C.timberWarm, id: ID.WOOD, pos: [0, 3.54, sz],
    });
  }
  for (const sx of [-1.45, 1.45]) {
    kit.add(new THREE.BoxGeometry(0.26, 0.28, 3.3), {
      color: C.timberWarm, id: ID.WOOD, pos: [sx, 3.54, 0],
    });
  }
  kit.add(new THREE.BoxGeometry(0.32, 0.30, 3.2), {
    color: C.timberDark, id: ID.WOOD, pos: [0, 4.18, 0],
  });

  // Curved hipped roof + finial
  kit.add(curvedRoof(5.9, 5.9, 1.65, 0.55, 10), {
    color: C.roofDark, id: ID.ROOF, pos: [0, 3.82, 0],
  });
  kit.add(new THREE.CylinderGeometry(0.14, 0.22, 0.38, 8), {
    color: C.bronze, id: ID.STEEL, pos: [0, 5.42, 0],
  });

  // Bronze bell (~1.3 m tall, rim 2.1 m above 0.60 m platform = y 2.70 m -> crown at y = 4.00 m)
  const bellProfile = [
    new THREE.Vector2(0.14, 1.18),
    new THREE.Vector2(0.42, 1.12),
    new THREE.Vector2(0.44, 0.65),
    new THREE.Vector2(0.48, 0.25),
    new THREE.Vector2(0.56, 0.04),
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.43, 0.0),
    new THREE.Vector2(0.37, 0.35),
    new THREE.Vector2(0.33, 0.95),
    new THREE.Vector2(0.14, 1.02),
  ];
  const bellGeo = new THREE.LatheGeometry(bellProfile, 14);
  bellGeo.computeVertexNormals();
  kit.add(bellGeo, {
    color: C.bronze, id: ID.STEEL, pos: [0, 2.70, 0],
  });
  // Top crown + hanging loop (ryuzu)
  kit.add(new THREE.CylinderGeometry(0.30, 0.42, 0.16, 10), {
    color: C.bronze, id: ID.STEEL, pos: [0, 3.92, 0],
  });
  kit.add(new THREE.BoxGeometry(0.20, 0.28, 0.24), {
    color: C.bronze, id: ID.STEEL, pos: [0, 4.08, 0],
  });

  // Horizontal striking log (shumoku) on ropes
  kit.add(new THREE.CylinderGeometry(0.11, 0.12, 1.65, 10), {
    color: C.timberWarm, id: ID.WOOD, pos: [-1.38, 2.95, 0], rot: [0, 0, Math.PI * 0.5],
  });
  for (const rx of [-0.95, -1.85]) {
    kit.add(new THREE.CylinderGeometry(0.055, 0.055, 0.92, 6), {
      color: C.rope, id: ID.WOOD, pos: [rx, 3.40, 0], solid: false,
    });
  }

  return kit.settle(place);
}

function addRoadLantern(kit, x, z, lights, addPointLight) {
  const y0 = height(x, z);
  kit.add(new THREE.CylinderGeometry(0.34, 0.42, 0.30, 8), {
    color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 0.05, z],
  });
  kit.add(new THREE.CylinderGeometry(0.15, 0.18, 0.85, 8), {
    color: C.stone, id: ID.STONE, pos: [x, y0 + 0.60, z],
  });
  kit.add(new THREE.CylinderGeometry(0.34, 0.22, 0.20, 8), {
    color: C.stone, id: ID.STONE, pos: [x, y0 + 1.10, z],
  });
  for (const sx of [-0.14, 0.14]) {
    for (const sz of [-0.14, 0.14]) {
      kit.add(new THREE.BoxGeometry(0.11, 0.34, 0.11), {
        color: C.stone, id: ID.STONE, pos: [x + sx, y0 + 1.36, z + sz],
      });
    }
  }
  kit.add(new THREE.BoxGeometry(0.18, 0.24, 0.18), {
    color: C.paper, id: ID.LIGHT, emissive: 0.78, pos: [x, y0 + 1.36, z], solid: false,
  });
  kit.add(curvedRoof(0.95, 0.95, 0.32, 0.08, 4), {
    color: C.stone, id: ID.STONE, pos: [x, y0 + 1.65, z],
  });
  kit.add(new THREE.CylinderGeometry(0.10, 0.14, 0.18, 8), {
    color: C.stoneDark, id: ID.STONE, pos: [x, y0 + 2.02, z],
  });
  if (addPointLight) {
    lights.push({ x, y: y0 + 1.36, z, strength: 1.0 });
  }
}

function addSignPost(kit, x, z, angle) {
  const y0 = height(x, z);
  kit.add(new THREE.BoxGeometry(0.16, 1.85, 0.16), {
    color: C.timberDark, id: ID.WOOD, pos: [x, y0 + 0.85, z], rot: [0, angle, 0],
  });
  kit.add(new THREE.BoxGeometry(0.82, 0.44, 0.12), {
    color: C.nobori, id: ID.WOOD, pos: [x, y0 + 1.48, z], rot: [0, angle, 0],
  });
  kit.add(new THREE.BoxGeometry(0.94, 0.14, 0.28), {
    color: C.timberDark, id: ID.WOOD, pos: [x, y0 + 1.78, z], rot: [0, angle, 0],
  });
}

function addBambooFence(kit, x, z, angle) {
  const y0 = height(x, z);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (const d of [-0.72, 0, 0.72]) {
    const px = x + d * c;
    const pz = z - d * s;
    const py = height(px, pz);
    kit.add(new THREE.CylinderGeometry(0.06, 0.065, 1.25, 8), {
      color: C.bamboo, id: ID.WOOD, pos: [px, py + 0.52, pz],
    });
  }
  for (const ry of [0.38, 0.86]) {
    kit.add(new THREE.CylinderGeometry(0.055, 0.055, 1.75, 8), {
      color: C.bamboo, id: ID.WOOD, pos: [x, y0 + ry, z], rot: [0, angle, Math.PI * 0.5],
    });
  }
}

function addNoboriBanner(kit, poleX, poleZ, dirSign) {
  const y0 = height(poleX, poleZ);
  // Tall wooden pole + top horizontal bar
  kit.add(new THREE.CylinderGeometry(0.055, 0.065, 4.75, 8), {
    color: C.timberDark, id: ID.WOOD, pos: [poleX, y0 + 2.30, poleZ],
  });
  const armLen = 0.84;
  kit.add(new THREE.CylinderGeometry(0.055, 0.055, armLen, 6), {
    color: C.timberDark, id: ID.WOOD, pos: [poleX + dirSign * armLen * 0.5, y0 + 4.55, poleZ],
    rot: [0, 0, Math.PI * 0.5],
  });

  // Vertical cloth banner (0.72 m wide x 3.15 m tall x 0.11 m thick, segmented for smooth sway)
  const clothW = 0.72;
  const clothH = 3.15;
  const cx = poleX + dirSign * (0.04 + clothW * 0.5);
  const cy = y0 + 4.50 - clothH * 0.5;
  const clothGeo = new THREE.BoxGeometry(clothW, clothH, 0.11, 4, 6, 1);
  kit.add(clothGeo, {
    color: C.nobori,
    id: ID.WOOD,
    pos: [cx, cy, poleZ],
    solid: false,
    sway: (px) => 0.5 * clamp((Math.abs(px - poleX) - 0.04) / clothW),
  });
}

// 5. World-space dressing: village well near (14, 6), 12 roadside props (2.6..3.6 m from center), 6 nobori banners
function buildDressing(lights) {
  const kit = new Kit();
  const rand = rng(707);

  // Village well near (14, 6)
  const wx = 14;
  const wz = 6;
  const wy = height(wx, wz);
  kit.add(new THREE.CylinderGeometry(1.38, 1.45, 0.24, 12), {
    color: C.stoneDark, id: ID.STONE, pos: [wx, wy - 0.06, wz],
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    kit.add(new THREE.BoxGeometry(0.62, 0.85, 0.26), {
      color: i % 2 ? C.stone : C.stoneDark, id: ID.STONE,
      pos: [wx + Math.sin(a) * 0.72, wy + 0.42, wz + Math.cos(a) * 0.72],
      rot: [0, a, 0],
    });
  }
  kit.add(new THREE.CylinderGeometry(0.60, 0.60, 0.14, 10), {
    color: C.water, id: ID.WATER, pos: [wx, wy + 0.28, wz], solid: false,
  });
  for (const sx of [-0.90, 0.90]) {
    kit.add(new THREE.BoxGeometry(0.18, 2.35, 0.18), {
      color: C.timberDark, id: ID.WOOD, pos: [wx + sx, wy + 1.15, wz],
    });
  }
  kit.add(new THREE.BoxGeometry(2.1, 0.18, 0.18), {
    color: C.timberWarm, id: ID.WOOD, pos: [wx, wy + 2.22, wz],
  });
  kit.add(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 10), {
    color: C.timberWarm, id: ID.WOOD, pos: [wx, wy + 2.02, wz], rot: [Math.PI * 0.5, 0, 0],
  });
  kit.add(new THREE.CylinderGeometry(0.055, 0.055, 1.15, 6), {
    color: C.rope, id: ID.WOOD, pos: [wx, wy + 1.42, wz], solid: false,
  });
  kit.add(new THREE.CylinderGeometry(0.16, 0.13, 0.28, 8), {
    color: C.timberWarm, id: ID.WOOD, pos: [wx, wy + 0.98, wz],
  });
  // Small pitched well roof
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(2.25, 0.16, 1.05), {
      color: C.roofDark, id: ID.ROOF,
      pos: [wx, wy + 2.62, wz + side * 0.36], rot: [side * 0.52, 0, 0],
    });
  }
  kit.add(new THREE.BoxGeometry(2.35, 0.18, 0.22), {
    color: C.timberDark, id: ID.ROOF, pos: [wx, wy + 2.88, wz],
  });

  // 12 roadside props strictly 2.6..3.6 m from road center lines, clear of pond, nobori, and buildings
  const noboriSpots = [-33, -27.5, -22].flatMap((bz) => [[-4, bz], [4, bz]]);
  const candidates = [
    { r: 0, idx: 44, side: -1, kind: 'lantern', light: true },
    { r: 3, idx: 11, side: 1, kind: 'lantern', light: true },
    { r: 6, idx: 8, side: 1, kind: 'lantern', light: true },
    { r: 5, idx: 12, side: -1, kind: 'lantern', light: false },
    { r: 0, idx: 33, side: 1, kind: 'sign' },
    { r: 1, idx: 14, side: -1, kind: 'sign' },
    { r: 6, idx: 13, side: -1, kind: 'sign' },
    { r: 0, idx: 38, side: -1, kind: 'fence' },
    { r: 0, idx: 49, side: 1, kind: 'fence' },
    { r: 2, idx: 15, side: 1, kind: 'fence' },
    { r: 4, idx: 10, side: -1, kind: 'fence' },
    { r: 1, idx: 22, side: 1, kind: 'fence' },
    { r: 0, idx: 26, side: -1, kind: 'fence' },
    { r: 3, idx: 34, side: -1, kind: 'sign' },
  ];

  const placed = [];
  for (const item of candidates) {
    if (placed.length >= 12) break;
    const line = roadLines[item.r];
    if (!line || item.idx >= line.length - 1) continue;
    const [ax, az] = line[item.idx];
    const [bx, bz] = line[item.idx + 1];
    const segLen = Math.hypot(bx - ax, bz - az) || 1;
    const tx = (bx - ax) / segLen;
    const tz = (bz - az) / segLen;
    const nx = -tz * item.side;
    const nz = tx * item.side;

    let chosen = null;
    for (let dist = 2.8; dist <= 3.5; dist += 0.15) {
      const px = ax + nx * dist;
      const pz = az + nz * dist;
      const rd = roadDistance(px, pz);
      if (rd < 2.6 || rd > 3.6) continue;
      if (pondDistance(px, pz) < 1.25) continue;
      if (Math.hypot(px - wx, pz - wz) < 2.8) continue;
      if (noboriSpots.some(([bx0, bz0]) => Math.hypot(px - bx0, pz - bz0) < 2.4)) continue;
      if (Object.values(PLACES).some((p) => Math.hypot(px - p.x, pz - p.z) < p.flat - 0.5)) continue;
      if (placed.some((q) => Math.hypot(px - q.x, pz - q.z) < 3.0)) continue;
      if (item.kind === 'fence') {
        const d0 = roadDistance(px - tx * 0.85, pz - tz * 0.85);
        const d1 = roadDistance(px + tx * 0.85, pz + tz * 0.85);
        if (d0 < 2.6 || d0 > 3.6 || d1 < 2.6 || d1 > 3.6) continue;
      }
      chosen = { x: px, z: pz, angle: Math.atan2(-tz, tx) + (rand() - 0.5) * 0.15, tangentAngle: Math.atan2(-tz, tx) };
      break;
    }
    if (!chosen) continue;
    placed.push(chosen);
    if (item.kind === 'lantern') addRoadLantern(kit, chosen.x, chosen.z, lights, item.light && lights.length < 7);
    else if (item.kind === 'sign') addSignPost(kit, chosen.x, chosen.z, chosen.angle);
    else addBambooFence(kit, chosen.x, chosen.z, chosen.tangentAngle);
  }

  // 6 tall narrow vertical cloth banners (nobori) near the hall approach (x = -4 and 4, z from -34 to -22)
  for (const bz of [-33, -27.5, -22]) {
    addNoboriBanner(kit, -4, bz, -1);
    addNoboriBanner(kit, 4, bz, 1);
  }

  return {
    geometry: kit.build(),
    solid: mergeGeometries(kit.solids),
  };
}

export function createVillage() {
  const lights = [];
  const pieces = [
    buildTeaHouse(lights),
    buildFarmHouse(lights),
    buildStorehouse(lights),
    buildBellTower(),
    buildDressing(lights),
  ];

  return {
    geometry: mergeGeometries(pieces.map((p) => p.geometry)),
    solid: mergeGeometries(pieces.map((p) => p.solid)),
    lights: lights.slice(0, 7),
  };
}
