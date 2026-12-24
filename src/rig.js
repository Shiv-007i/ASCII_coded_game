import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { aim, ID, smooth } from './kit.js';
import { HAND, handBones, handSkin } from './story/body.js';

// A real skeleton with one skin over all of it. Its hands are the villagers' (body.js), so everybody can open and close them. Cloth-like body parts bend softly between two bones,
// plates and hands follow a single one. samurai.js works out where each joint is; here the bones are only placed.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NAMES = ['hips', 'chest', 'head', 'upper0', 'upper1', 'fore0', 'fore1', 'thigh0', 'thigh1', 'shin0', 'shin1', 'foot0', 'foot1', ...HAND.flatMap((name) => [`${name}0`, `${name}1`])];
const HIP = 0.965, SHOULDER = [0.215, 1.455], LIMB = { upper: 0.29, fore: 0.31, thigh: 0.45, shin: 0.45 };

// How he stands while the skin is sewn on: upright, arms and legs hanging.
function rest() {
  const at = {}, bone = new THREE.Object3D(), hang = (name, p, length) => { aim(bone, p, V(p.x, p.y - length, p.z), V(0, 0, 1)); bone.updateMatrix(); at[name] = bone.matrix.clone(); };
  at.hips = new THREE.Matrix4().makeTranslation(0, HIP, 0); at.chest = new THREE.Matrix4().makeTranslation(0, HIP + 0.15, 0); at.head = new THREE.Matrix4().makeTranslation(0, HIP + 0.65, 0.012);
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    hang(`upper${i}`, V(s * SHOULDER[0], SHOULDER[1], 0), LIMB.upper); hang(`fore${i}`, V(s * SHOULDER[0], SHOULDER[1] - LIMB.upper, 0), LIMB.fore);
    hang(`thigh${i}`, V(s * 0.085, HIP - 0.03, 0), LIMB.thigh); hang(`shin${i}`, V(s * 0.085, HIP - 0.03 - LIMB.thigh, 0), LIMB.shin); at[`foot${i}`] = new THREE.Matrix4().makeTranslation(s * 0.085, 0.085, 0);
  }
  return at;
}

// A soft tube. rings: [{ at, rx, rz, bones: [[index, weight], ...], color(angle) }] from one end to the other, all upright.
function skinTube(rings, sides, id) {
  const pos = [], col = [], mat = [], si = [], sw = [], index = [], c = new THREE.Color();
  rings.forEach((r, j) => {
    for (let i = 0; i < sides; i++) {
      const q = (i / sides) * Math.PI * 2; pos.push(r.at.x + Math.sin(q) * r.rx, r.at.y, r.at.z + Math.cos(q) * r.rz);
      c.set(typeof r.color === 'function' ? r.color(Math.sin(q) * r.rx, Math.cos(q)) : r.color); col.push(c.r, c.g, c.b); mat.push(id, 0, 0);
      const bones = typeof r.bones === 'function' ? r.bones(Math.sin(q)) : r.bones;
      for (let k = 0; k < 4; k++) { si.push(bones[k]?.[0] ?? 0); sw.push(bones[k]?.[1] ?? 0); }
      if (j) { const a = (j - 1) * sides + i, b = (j - 1) * sides + ((i + 1) % sides); index.push(a, a + sides, b, b, a + sides, b + sides); }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', pos, 3], ['color', col, 3], ['aMat', mat, 3], ['skinWeight', sw, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(index);
  const p = V(), q = V(); p.fromArray(pos, 0); q.fromArray(pos, pos.length - 3); if (p.y > q.y) index.reverse(), g.setIndex(index); // the outside faces out
  g.computeVertexNormals(); return g.toNonIndexed();
}
const along = (points, n, f) => Array.from({ length: n + 1 }, (_, i) => { // reads a profile of [y, radius] smoothly
  const y = points[0][0] + (points.at(-1)[0] - points[0][0]) * (i / n); let k = 0; while (k < points.length - 2 && Math.abs(y - points[0][0]) > Math.abs(points[k + 1][0] - points[0][0])) k++;
  const [a, b] = [points[k], points[k + 1]], u = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))), e = u * u * (3 - 2 * u); return f(y, a[1] + (b[1] - a[1]) * e);
});

export class Rig {
  // plates: { hips: Kit, chest: Kit, head: Kit, upper: [Kit, Kit], ... } in the space of each bone. look: colours.
  constructor(plates, look, skin) {
    const at = rest(), n = Object.fromEntries(NAMES.map((name, i) => [name, i])), parts = [], B = ID.BODY;
    this.bones = NAMES.map((name) => { const b = new THREE.Bone(); b.name = name; return b; });
    for (const name of ['hips', 'chest', 'head']) this[name] = this.bones[n[name]];
    for (const name of ['upper', 'fore', 'thigh', 'shin', 'foot', ...HAND]) this[name] = [0, 1].map((i) => this.bones[n[name + i]]);

    // The body itself: a robe that folds at the waist, crossed at the chest, and four limbs that bend.
    const open = (y) => (look.closed ? 0 : Math.max(0, (y - 1.3) * 0.42)); // closed: the collar is sewn on by folk.js
    parts.push(skinTube(along([[0.79, 0.185], [0.93, 0.186], [1.07, 0.155], [1.2, 0.168], [1.37, 0.196], [1.47, 0.18], [1.53, 0.105], [1.57, 0.062], [1.66, 0.054]], 30, (y, r) => {
      const w = smooth(1.02, 1.22, y); return { at: V(0, y, y > 1.5 ? 0.008 : 0), rx: r * (y > 1.52 ? 1 : 1.07 * (look.slim ?? 1)), rz: r * (y > 1.52 ? 1 : 0.8 * (look.slim ?? 1)), // slim: closer to the body, so the plates lie on top
        bones: [[n.hips, 1 - w], [n.chest, w]],
        color: (x, z) => (y > 1.53 ? look.skin : y < 1.04 ? look.hakama : z > 0 && Math.abs(x) < open(y) ? (Math.abs(x) < open(y) - 0.022 ? look.skin : look.under) : look.robe) };
    }), 40, B));
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, sx = s * SHOULDER[0], sy = SHOULDER[1], lx = s * 0.085, ly = HIP - 0.03;
      parts.push(skinTube(along([[sy + 0.05, 0.02], [sy + 0.03, 0.058], [sy - 0.05, 0.062], [sy - 0.27, 0.05], [sy - 0.36, 0.046], [sy - 0.55, 0.033]], 20, (y, r) => {
        const f = smooth(sy - 0.22, sy - 0.36, y), c = smooth(sy - 0.06, sy + 0.05, y) * 0.5; return { at: V(sx, y, 0), rx: r, rz: r, bones: [[n[`upper${i}`], (1 - f) * (1 - c)], [n[`fore${i}`], f], [n.chest, c]], color: y > sy - 0.4 ? look.robe : look.wrap };
      }), 16, B));
      parts.push(skinTube(along([[ly + 0.06, 0.085], [ly - 0.1, 0.088], [ly - 0.4, 0.062], [ly - 0.5, 0.058], [ly - 0.62, 0.06], [ly - 0.86, 0.04]], 20, (y, r) => {
        const f = smooth(ly - 0.36, ly - 0.54, y), c = smooth(ly - 0.12, ly + 0.05, y) * 0.6; return { at: V(lx, y, 0), rx: r, rz: r, bones: [[n[`thigh${i}`], (1 - f) * (1 - c)], [n[`shin${i}`], f], [n.hips, c]], color: y > ly - 0.62 ? look.hakama : look.sock };
      }), 16, B));
    }
    // A kimono down to the ankles: each side goes with its own leg, the middle with both, so it opens and closes with every step.
    if (look.skirt) parts.push(skinTube(along([[1.07, 0.158], [0.95, 0.192], [0.7, 0.2], [0.4, 0.205], [look.hem ?? 0.13, 0.222]], 22, (y, r) => {
      const hang = smooth(0.98, 0.6, y), low = smooth(0.62, 0.36, y);
      return { at: V(0, y, 0), rx: r * 1.02, rz: r * 0.86, color: y > 0.98 ? look.belt : y < (look.hem ?? 0.13) + 0.07 ? look.under : look.skirt,
        bones: (side) => { const left = smooth(-0.55, 0.55, side), legs = [[left, 0], [1 - left, 1]].map(([w, i]) => [n[`${low > 0.5 ? 'shin' : 'thigh'}${i}`], w * hang * 0.86]); return [[n.hips, 1 - hang * 0.86], ...legs]; } };
    }), 36, B));
    const { gloves: [skin_, glove], ...hard } = plates, by = Object.fromEntries(NAMES.map((name, i) => [name, this.bones[i]]));
    for (const i of [0, 1]) { parts.push(handSkin(i, { skin: skin_, nail: skin_, glove }, at, n)); handBones(by, at, i, true); }
    // Plates and shoes: stiff, each on its own bone.
    const wear = (kit, name) => {
      if (!kit?.parts.length) return;
      const own = kit.build(); if (name.startsWith('upper')) own.rotateY(Math.PI); // on a hanging arm, outwards is the other way
      const g = own.applyMatrix4(at[name]), count = g.attributes.position.count, si = new Uint16Array(count * 4), sw = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { si[i * 4] = n[name]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); parts.push(g);
    };
    for (const [name, kit] of Object.entries(hard)) if (Array.isArray(kit)) kit.forEach((k, i) => wear(k, name + i)); else wear(kit, name);

    this.mesh = new THREE.SkinnedMesh(mergeGeometries(parts), skin); this.mesh.frustumCulled = false; this.mesh.layers.enable(2);
    this.mesh.add(...this.bones.filter((b) => !b.parent)); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones, NAMES.map((name) => at[name].clone().invert())), new THREE.Matrix4());
  }
}
