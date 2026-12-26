import * as THREE from 'three';
import { aim } from './kit.js';

// The joints the movements are written for. Nobody sees them: samurai.js works out where each one is, hero.js lays the sculpted fighter over them.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HIP = 0.965, SHOULDER = [0.215, 1.455], LIMB = { upper: 0.29, fore: 0.31, thigh: 0.45, shin: 0.45 };

export class Rig {
  joints = {}; undo = {}; // undo: takes away how he stands at rest, upright with hanging arms and legs
  constructor(root) {
    const put = (name, place) => { const o = new THREE.Object3D(); o.name = name; place(o); o.updateMatrix(); this.undo[name] = o.matrix.clone().invert(); this.joints[name] = o; root.add(o); return o; };
    const at = (x, y, z) => (o) => o.position.set(x, y, z), hang = (x, y, length) => (o) => aim(o, V(x, y, 0), V(x, y - length, 0), V(0, 0, 1)), both = (name, how) => [1, -1].map((s, i) => put(name + i, how(s)));
    this.hips = put('hips', at(0, HIP, 0)); this.chest = put('chest', at(0, HIP + 0.15, 0)); this.head = put('head', at(0, HIP + 0.65, 0.012));
    this.upper = both('upper', (s) => hang(s * SHOULDER[0], SHOULDER[1], LIMB.upper)); this.fore = both('fore', (s) => hang(s * SHOULDER[0], SHOULDER[1] - LIMB.upper, LIMB.fore));
    this.thigh = both('thigh', (s) => hang(s * 0.085, HIP - 0.03, LIMB.thigh)); this.shin = both('shin', (s) => hang(s * 0.085, HIP - 0.03 - LIMB.thigh, LIMB.shin)); this.foot = both('foot', (s) => at(s * 0.085, 0.085, 0));
  }
}
