import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createCloth } from './engine/cloth.js';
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

class Hero {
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
    root.add(scene); root.updateMatrixWorld(true); this.cloth = createCloth(scene, { gravity: 7, breeze: 1.5 }); // measured as she was built, before anything moves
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
    const inv = this.bind.Head.clone().invert(), p = V(0.001, 1.695, 0.118).applyMatrix4(inv); this.eyes.position.copy(p); this.eyes.quaternion.setFromRotationMatrix(M().extractRotation(inv));
    this.order = []; scene.traverse((o) => { if (o.isBone) this.order.push(o); });
    this.pose(); scene.updateWorldMatrix(true, true); this.cloth.settle();
  }
  // A finger joint, and the axis it closes around, in its own space.
  #joint(name, axis, sign) { const b = this.bones[name]; if (!b) return null; const up = Q().setFromRotationMatrix(M().extractRotation(this.bind[b.parent.name.replace(/^mixamorig:?/, '')])).invert(); return { b, rest: b.quaternion.clone(), axis: axis.clone().applyQuaternion(up).multiplyScalar(sign) }; }

  // Puts every bone where the old body has it.
  pose() {
    const { old, undo, bind } = this, want = {}, turn = (n) => old[n].quaternion.clone().multiply(Q().setFromRotationMatrix(undo[n]));
    const moved = (n) => M().compose(old[n].position, old[n].quaternion, ONE).multiply(undo[n]), hips = moved('hips'), chest = moved('chest'), head = moved('head');
    const mix = (a, b, t) => { const p = V(), q = Q(), s = V(), p2 = V(), q2 = Q(); a.decompose(p, q, s); b.decompose(p2, q2, s); return M().compose(p.lerp(p2, t), q.slerp(q2, t), ONE); };
    const set = (n, m) => { want[n] = m.clone().multiply(bind[n]); };
    set('Hips', hips); set('Spine', mix(hips, chest, 0.4)); set('Spine1', mix(hips, chest, 0.75)); for (const n of ['Spine2', 'LeftShoulder', 'RightShoulder']) set(n, chest); set('Neck', mix(chest, head, 0.45)); set('Head', head);
    for (const [n, from, q] of this.limbs) want[n] = M().compose(old[from].position, turn(from).multiply(q), ONE);
    for (const [i, side] of ['Left', 'Right'].entries()) {
      want[`${side}Foot`] = M().compose(old[`foot${i}`].position.clone().add(V(0, 0.012, 0)), old[`foot${i}`].quaternion.clone().multiply(Q().setFromRotationMatrix(M().extractRotation(bind[`${side}Foot`]))), ONE);
      // The hand closes around what it holds: x of the old forearm is the line of the grip.
      const h = this.hands[i], fore = old[`fore${i}`], x = V(1, 0, 0).applyQuaternion(fore.quaternion), y = V(0, 1, 0).applyQuaternion(fore.quaternion), full = Q().setFromRotationMatrix(M().makeBasis(x, y, V().crossVectors(x, y))).multiply(h.basis);
      const goal = i ? this.samurai.hands?.[1] : this.samurai.hands?.[0], wrist = (goal ?? fore.position.clone().addScaledVector(y, 0.31)).clone().sub(h.grip.clone().applyQuaternion(full)); want[`${side}Hand`] = M().compose(wrist, full.clone().multiply(h.turn), ONE);
      const way = wrist.clone().sub(fore.position).normalize(), now = h.foreWay.clone().applyQuaternion(full); want[`${side}ForeArm`] = M().compose(fore.position, Q().setFromUnitVectors(now, way).multiply(full).multiply(h.fore), ONE);
      const shut = this.samurai.fists?.[i] ?? 1; for (const c of h.curls) if (c) c.b.quaternion.copy(c.rest).premultiply(Q().setFromAxisAngle(c.axis, 0.18 + shut * 0.62)); h.thumb.forEach((c, j) => { if (c) c.b.quaternion.copy(c.rest).premultiply(Q().setFromAxisAngle(c.axis, shut * (j ? 0.35 : 0.12))); });
    }
    const done = new Map(), space = (o) => { if (done.has(o)) return done.get(o); const n = o.name.replace(/^mixamorig:?/, ''); let m; if (o === this.scene) m = M(); else if (want[n]) m = want[n]; else { o.updateMatrix(); m = space(o.parent).clone().multiply(o.matrix); } done.set(o, m); return m; };
    for (const o of this.order) { const n = o.name.replace(/^mixamorig:?/, ''); if (want[n]) space(o.parent).clone().invert().multiply(want[n]).decompose(o.position, o.quaternion, o.scale); }
  }
  update(dt) { this.pose(); if (this.jumped) { this.jumped = false; this.scene.updateWorldMatrix(true, true); this.cloth.carry(); } this.cloth.update(dt); }
}
