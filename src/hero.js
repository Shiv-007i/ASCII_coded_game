import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createCloth } from './engine/cloth.js';
import { U } from './surface.js';
import { gust } from './wind.js';
import { ID, Kit, smooth } from './kit.js';
import { makeSurface } from './surface.js';

// Kage and Yuki as sculpted people (made by the 3D engine: body, clothes, 330 bones), moved by the old hand-written movements.
// samurai.js still decides where every joint is; here each bone of the sculpture is put where the old bone would be.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4(), ONE = V(1, 1, 1), DOWN = V(0, -1, 0);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];

export async function wear(samurai) {
  const { outfit } = samurai; if (!outfit.model) return;
  const { scene } = await loader.loadAsync(outfit.model); samurai.hero = new Hero(scene, samurai);
}

// The same wind that carries the petals. x, y: where it blows to, w: how fast it travels.
const BREEZE = { gust, uniforms: { uBreeze: { value: new THREE.Vector4(0.83, 0.55, 1.35, 7) } } };
// Heavy silk: it hangs first, then follows. Long slow waves, no flutter; a turn of the body arrives at the ends a beat late.
const SILK = {
  cape: { air: 8, wave: 2.6, follow: 0.34, hold: [0.1, 0.0006] }, coatL: { air: 6, wave: 1.8, follow: 0.42 }, coatR: { air: 6, wave: 1.8, follow: 0.42 },
  tailA: { air: 7.5, wave: 2.4, follow: 0.34, hold: [0.05, 0.0006], weight: 0.85, fastest: 5 }, tailB: { air: 7, wave: 2.1, follow: 0.38, hold: [0.05, 0.0006], weight: 0.9, fastest: 5 },
  sashA: { air: 5, wave: 1.5, follow: 0.44 }, sashB: { air: 5, wave: 1.5, follow: 0.44 },
};
class Hero {
  #ways = new Map(); // where elbows and knees pointed a moment ago
  constructor(scene, samurai) {
    this.samurai = samurai; this.scene = scene; const C = samurai.outfit, root = samurai.root;
    scene.updateMatrixWorld(true);
    const bones = this.bones = {}; scene.traverse((o) => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
    this.bind = Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, b.matrixWorld.clone()]));
    // The skin: its picture, the painted shade between the layers, and what the curtain must know.
    scene.traverse((o) => {
      if (!o.isMesh) return; const g = o.geometry, own = g.attributes.color, n = g.attributes.position.count, col = new Float32Array(n * 3), mat = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = own ? 0.5 + 0.5 * smooth(0.1, 0.75, own.getX(i)) : 1; col.fill(k, i * 3, i * 3 + 3); mat[i * 3] = ID.BODY; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
      const map = o.material.map; map.anisotropy = 8; o.material = makeSurface(map, samurai.own, false, false, true); o.frustumCulled = false; o.layers.enable(2);
    });
    // The old body goes, its bones stay. The old blade stays too: it burns.
    samurai.rig.mesh.material = new THREE.MeshBasicMaterial({ visible: false }); samurai.hat.visible = samurai.mask.visible = samurai.saya.visible = samurai.short.visible = false;
    for (const c of samurai.cloths) c.mesh.removeFromParent(); samurai.cloths = []; bones.sword?.scale.setScalar(1e-4);
    root.add(scene); root.updateMatrixWorld(true); this.cloth = createCloth(scene, { gravity: 8.2, breeze: 1.1, wind: BREEZE, kinds: SILK }); // measured as she was built, before anything moves
    const rest = samurai.rig.mesh.skeleton.boneInverses, names = samurai.rig.bones.map((b) => b.name); this.undo = Object.fromEntries(names.map((n, i) => [n, rest[i]])); this.old = Object.fromEntries(samurai.rig.bones.map((b) => [b.name, b]));
    const at = (n) => V().setFromMatrixPosition(this.bind[n]);
    this.limbs = []; // [bone, the old bone, how the sculpture's limb turns into the hanging one]
    for (const [i, side] of ['Left', 'Right'].entries()) {
      for (const [n, next, old] of [['UpLeg', 'Leg', 'thigh'], ['Leg', 'Foot', 'shin'], ['Arm', 'ForeArm', 'upper']]) this.limbs.push([side + n, old + i, Q().setFromUnitVectors(at(side + next).sub(at(side + n)).normalize(), DOWN).multiply(Q().setFromRotationMatrix(M().extractRotation(this.bind[side + n])))]);
    }
    this.hands = ['Left', 'Right'].map((side) => {
      const wrist = at(`${side}Hand`), mid = at(`${side}HandMiddle1`), f = mid.clone().sub(wrist).normalize(), k = at(`${side}HandIndex1`).sub(at(`${side}HandPinky1`)); k.addScaledVector(f, -k.dot(f)).normalize();
      const sign = side === 'Right' ? 1 : -1, palm = V().crossVectors(k, f).multiplyScalar(sign), basis = Q().setFromRotationMatrix(M().makeBasis(k, f, V().crossVectors(k, f))).invert();
      const curls = FINGERS.flatMap((n) => [1, 2, 3].map((j) => this.#joint(`${side}Hand${n}${j}`, k, sign))), thumb = [1, 2, 3].map((j) => this.#joint(`${side}HandThumb${j}`, k, sign));
      return { side, basis, curls, thumb, turn: Q().setFromRotationMatrix(M().extractRotation(this.bind[`${side}Hand`])), fore: Q().setFromRotationMatrix(M().extractRotation(this.bind[`${side}ForeArm`])), foreWay: wrist.clone().sub(at(`${side}ForeArm`)).normalize(), grip: mid.sub(wrist).multiplyScalar(0.82).addScaledVector(palm, 0.028) };
    });
    // Two eyes that burn in the shade of the hat.
    const eyes = new Kit(); for (const s of [-1, 1]) eyes.add(new THREE.ConeGeometry(0.0125, 0.058, 4), { color: C.glow, id: ID.BODY, emissive: 4, pos: [s * 0.037, 0, 0], rot: [0, s * 0.25, s * 1.82], scale: [0.8, 1, 0.5] });
    this.eyes = new THREE.Mesh(eyes.build(), makeSurface(null, samurai.own)); this.eyes.layers.enable(2); this.eyes.frustumCulled = false; bones.Head.add(this.eyes); this.eyes.matrixAutoUpdate = true;
    const inv = this.bind.Head.clone().invert(), p = V(0.001, 1.7, 0.158).applyMatrix4(inv); this.eyes.position.copy(p); this.eyes.quaternion.setFromRotationMatrix(M().extractRotation(inv));
    this.#hatOnSpring(scene);
    this.shut = [1, 1]; this.wrist = [Q(), Q()]; this.order = []; scene.traverse((o) => { if (o.isBone) this.order.push(o); });
    this.pose(); scene.updateWorldMatrix(true, true); this.cloth.settle();
  }
  // A finger joint, and the axis it closes around, in its own space.
  #joint(name, axis, sign) { const b = this.bones[name]; if (!b) return null; const up = Q().setFromRotationMatrix(M().extractRotation(this.bind[b.parent.name.replace(/^mixamorig:?/, '')])).invert(); return { b, rest: b.quaternion.clone(), axis: axis.clone().applyQuaternion(up).multiplyScalar(sign) }; }

  // The hat is part of the skin. Its points get a bone of their own, so that it can lag, nod and swing.
  #hatOnSpring(scene) {
    const hat = this.hat = new THREE.Bone(); hat.name = 'hat'; const at = M().makeTranslation(0, 1.77, 0.01), v = V(); this.bones.Head.add(hat); this.bind.Head.clone().invert().multiply(at).decompose(hat.position, hat.quaternion, hat.scale); this.hatRest = hat.quaternion.clone(); this.hatUp = Q().setFromRotationMatrix(M().extractRotation(this.bind.Head)).invert();
    scene.traverse((o) => { if (!o.isSkinnedMesh) return; const s = o.skeleton, n = s.bones.length, head = s.bones.indexOf(this.bones.Head), g = o.geometry, p = g.attributes.position, j = g.attributes.skinIndex, w = g.attributes.skinWeight, si = new Uint16Array(j.count * 4), sw = new Float32Array(j.count * 4), built = this.bind.Head.clone().multiply(s.boneInverses[head]); // from the skin's own space to where she was built
      for (let i = 0; i < j.count; i++) { let mine = 0; for (let k = 0; k < 4; k++) { si[i * 4 + k] = j.getComponent(i, k); sw[i * 4 + k] = w.getComponent(i, k); if (si[i * 4 + k] === head) mine += sw[i * 4 + k]; } v.fromBufferAttribute(p, i).applyMatrix4(built); const r = Math.hypot(v.x, v.z - 0.01); if (mine > 0.6 && (v.y > 1.8 || (r > 0.155 && v.y > 1.66))) { si.set([n, 0, 0, 0], i * 4); sw.set([1, 0, 0, 0], i * 4); } }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); o.bind(new THREE.Skeleton([...s.bones, hat], [...s.boneInverses, at.clone().invert().multiply(built)]), o.bindMatrix); });
  }

  // Puts every bone where the old body has it.
  pose() {
    const { old, undo, bind } = this, want = {}, turn = (n) => old[n].quaternion.clone().multiply(Q().setFromRotationMatrix(undo[n]));
    const moved = (n) => M().compose(old[n].position, old[n].quaternion, ONE).multiply(undo[n]), hips = moved('hips'), chest = moved('chest'), head = moved('head');
    const mix = (a, b, t) => { const p = V(), q = Q(), s = V(), p2 = V(), q2 = Q(); a.decompose(p, q, s); b.decompose(p2, q2, s); return M().compose(p.lerp(p2, t), q.slerp(q2, t), ONE); };
    const set = (n, m) => { want[n] = m.clone().multiply(bind[n]); };
    set('Hips', hips); set('Spine', mix(hips, chest, 0.4)); set('Spine1', mix(hips, chest, 0.75)); for (const n of ['Spine2', 'LeftShoulder', 'RightShoulder']) set(n, chest); set('Neck', mix(chest, head, 0.45)); set('Head', head);
    const joints = [0, 1].map((i) => this.#glide(`knee${i}`, old[`thigh${i}`].position, old[`shin${i}`].position, old[`foot${i}`].position, 13)), ends = {};
    for (const [i, side] of ['Left', 'Right'].entries()) Object.assign(ends, { [`${side}UpLeg`]: [old[`thigh${i}`].position, joints[i]], [`${side}Leg`]: [joints[i], old[`foot${i}`].position] });
    for (const [i, side] of ['Left', 'Right'].entries()) {
      want[`${side}Foot`] = M().compose(old[`foot${i}`].position.clone().add(V(0, 0.012, 0)), old[`foot${i}`].quaternion.clone().multiply(Q().setFromRotationMatrix(M().extractRotation(bind[`${side}Foot`]))), ONE);
      // The hand closes around what it holds: x of the old forearm is the line of the grip.
      const h = this.hands[i], fore = old[`fore${i}`], x = V(1, 0, 0).applyQuaternion(fore.quaternion), y = V(0, 1, 0).applyQuaternion(fore.quaternion), raw = Q().setFromRotationMatrix(M().makeBasis(x, y, V().crossVectors(x, y))).multiply(h.basis);
      // The sword hand never leaves the line of the grip, only its twist is soft. The other one is as free as it is open.
      const free = this.#ways.get(`free${i}`)?.slerp(raw, this.jumped ? 1 : 1 - Math.exp(-(this.dt ?? 0) * 16)) ?? raw.clone(); this.#ways.set(`free${i}`, free);
      const full = this.#aim(`grip${i}`, raw.clone(), V(1, 0, 0).applyQuaternion(h.basis.clone().invert()), x); if (i) full.slerp(free, 1 - (this.samurai.fists?.[1] ?? 1));
      const goal = i ? this.samurai.hands?.[1] : this.samurai.hands?.[0], wrist = (goal ?? fore.position.clone().addScaledVector(y, 0.31)).clone().sub(h.grip.clone().applyQuaternion(full)); want[`${side}Hand`] = M().compose(wrist, full.clone().multiply(h.turn), ONE);
      const elbow = this.#glide(`elbow${i}`, old[`upper${i}`].position, fore.position, wrist, 15); ends[`${side}Arm`] = [old[`upper${i}`].position, elbow];
      const way = wrist.clone().sub(elbow).normalize(), now = h.foreWay.clone().applyQuaternion(full); want[`${side}ForeArm`] = M().compose(elbow, this.#aim(`${side}ForeArm`, Q().setFromUnitVectors(now, way).multiply(full).multiply(h.fore), h.foreWay.clone().applyQuaternion(h.fore.clone().invert()), way), ONE);
      const ease = 1 - Math.exp(-(this.dt ?? 0.016) * 14), shut = this.shut[i] += ((this.samurai.fists?.[i] ?? 1) - this.shut[i]) * ease; // fingers take their time
      h.curls.forEach((c, j) => { if (!c) return; const finger = Math.floor(j / 3), late = shut * (1 + finger * 0.05) + (1 - shut) * 0.07 * Math.sin((this.time ?? 0) * 1.9 + finger * 0.8 + i * 2); c.b.quaternion.copy(c.rest).premultiply(Q().setFromAxisAngle(c.axis, 0.14 + finger * 0.03 * (1 - shut) + late * 0.63)); }); // one after the other, never like a claw
      h.thumb.forEach((c, j) => { if (c) c.b.quaternion.copy(c.rest).premultiply(Q().setFromAxisAngle(c.axis, shut * (j ? 0.35 : 0.12))); });
    }
    for (const [n, from, q] of this.limbs) { const [a, b] = ends[n], way = b.clone().sub(a).normalize(); want[n] = M().compose(a, this.#aim(n, turn(from).multiply(q), DOWN.clone().applyQuaternion(q.clone().invert()), way), ONE); }
    const done = new Map(), space = (o) => { if (done.has(o)) return done.get(o); const n = o.name.replace(/^mixamorig:?/, ''); let m; if (o === this.scene) m = M(); else if (want[n]) m = want[n]; else { o.updateMatrix(); m = space(o.parent).clone().multiply(o.matrix); } done.set(o, m); return m; };
    for (const o of this.order) { const n = o.name.replace(/^mixamorig:?/, ''); if (want[n]) space(o.parent).clone().invert().multiply(want[n]).decompose(o.position, o.quaternion, o.scale); }
  }
  // An elbow or a knee between two ends that must stay where they are. Which way it points may only change gradually: the old movements let it
  // jump to the other side from one picture to the next. rate: how fast it follows, per second.
  #glide(key, a, mid, b, rate) {
    const axis = b.clone().sub(a).normalize(), out = mid.clone().sub(a), along = out.dot(axis), side = out.addScaledVector(axis, -along), far = side.length(), was = this.#ways.get(key);
    if (!was || this.jumped) { this.#ways.set(key, side.clone()); return mid.clone(); }
    was.lerp(side, 1 - Math.exp(-(this.dt ?? 0) * rate)); const way = was.clone().addScaledVector(axis, -was.dot(axis)); if (way.lengthSq() < 1e-6) return mid.clone();
    return a.clone().addScaledVector(axis, along).addScaledVector(way.normalize(), far);
  }
  // Turns a bone so that it points exactly along `way`, while its twist around itself follows softly. bone: the direction it has in its own space.
  #aim(key, q, bone, way) {
    const was = this.#ways.get(key); if (was && !this.jumped) q = was.slerp(q, 1 - Math.exp(-(this.dt ?? 0) * 18)).clone();
    q.premultiply(Q().setFromUnitVectors(bone.applyQuaternion(q).normalize(), way)); this.#ways.set(key, q.clone()); return q;
  }
  update(dt) {
    this.dt = dt; this.time = (this.time ?? 0) + dt; // It is tied under the chin: it nods a few degrees after him and never wobbles.
    const h = this.samurai.hat.rotation, k = 1 - Math.exp(-dt * 9), tied = (v) => 0.075 * Math.tanh(v * 2.2); this.nod = (this.nod ?? 0) + (tied(h.x) - (this.nod ?? 0)) * k; this.tip = (this.tip ?? 0) + (tied(h.z) - (this.tip ?? 0)) * k; this.hat.quaternion.copy(this.hatRest).premultiply(this.hatUp.clone().multiply(Q().setFromEuler(new THREE.Euler(this.nod, 0, this.tip))).multiply(this.hatUp.clone().invert()));
    this.pose(); if (this.jumped) { this.jumped = false; this.scene.updateWorldMatrix(true, true); this.cloth.carry(); } this.cloth.update(dt); }
}
