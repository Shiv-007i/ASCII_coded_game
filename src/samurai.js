import * as THREE from 'three';
import { aim, clamp, lerp, smooth } from './kit.js';
import { LOOKS } from './looks.js';
import { Rig } from './rig.js';
import { makeSurface } from './surface.js';
import { Sword } from './sword.js';
import { gust, WIND } from './wind.js';
import { height } from './world/terrain.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

// Swings back, in fixed small steps, so it behaves the same at any frame rate.
const H = 1 / 90;
class Spring {
  constructor(stiffness, damping, limit) { Object.assign(this, { stiffness, damping, limit, x: 0, v: 0 }); }
  update(dt, push, goal = 0) {
    for (let left = Math.min(dt, 0.07); left > 0; left -= H) {
      const h = Math.min(left, H);
      this.v += ((goal - this.x) * this.stiffness - this.v * this.damping + push) * h;
      this.x += this.v * h;
      if (Math.abs(this.x) > this.limit) { this.x = Math.sign(this.x) * this.limit; this.v *= -0.3; }
    }
    return this.x;
  }
}

// Two bones from a to target: returns the joint between them, bent towards `pole`. Pulls target into reach.
export function joint(a, target, l1, l2, pole, out) {
  const d = V().subVectors(target, a);
  const L = clamp(d.length(), 0.05, (l1 + l2) * 0.999);
  d.normalize(); target.copy(a).addScaledVector(d, L);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, x).addScaledVector(side, y);
}

// Pushes a point out of the face.
function clear(p, face, r) { const d = V().subVectors(p, face), l = d.length(); if (l < r) p.copy(face).addScaledVector(l > 1e-3 ? d.divideScalar(l) : V(0, 0, 1), r); return p; }
// A whole arm for anybody: like joint(), but hand and forearm go around the face, in front of it. Moves the hand if it must.
export function arm(shoulder, hand, l1, l2, pole, face, r = 0.2) {
  clear(hand, face, r + 0.04); let elbow = joint(shoulder, hand, l1, l2, pole, V());
  for (let n = 0; n < 8; n++) {
    const d = V().subVectors(hand, elbow), t = clamp(V().subVectors(face, elbow).dot(d) / d.lengthSq()), near = V().copy(elbow).addScaledVector(d, t).sub(face), gap = r - near.length(); if (gap < 0.004) break;
    hand.addScaledVector(near.normalize().multiplyScalar(0.6).add(V(0, -0.3, 1)).normalize(), Math.min(0.2, gap / Math.max(t, 0.35))); elbow = joint(shoulder, hand, l1, l2, pole, V());
  }
  return elbow;
}

// Smooth curve through [q, value] pairs.
function track(keys, q) {
  let i = 0; while (i < keys.length - 2 && q > keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]], pre = keys[i - 1] ?? a, post = keys[i + 2] ?? b, h = b[0] - a[0], u = clamp((q - a[0]) / h);
  const m0 = ((b[1] - pre[1]) / (b[0] - pre[0])) * h, m1 = ((post[1] - a[1]) / (post[0] - a[0])) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * m1;
}
// The free leg while running: heel snaps up behind, knee drives through, foot reaches and drops.
const RUN = { z: [[0, -1], [0.22, -1.12], [0.52, 0.05], [0.82, 1.2], [1, 1]], y: [[0, 0.1], [0.24, 0.46], [0.52, 0.36], [0.82, 0.17], [1, 0]], pitch: [[0, 0.95], [0.24, 1.45], [0.55, 0.5], [0.85, -0.3], [1, -0.12]] };
const WALK = { z: [[0, -1], [0.3, -0.62], [0.7, 0.72], [1, 1]], y: [[0, 0.06], [0.3, 0.11], [0.65, 0.05], [0.85, 0.06], [1, 0]], pitch: [[0, 0.6], [0.3, 0.42], [0.7, -0.15], [1, -0.28]] };

const ROLL = 0.6; // seconds for one roll

export class Samurai {
  group = new THREE.Group();
  yaw = Math.PI; speed = 0; turn = 0; phase = 0; vy = 0; grounded = true; floor = 0; resting = false;
  #idle = 0; #dip = 0; #impact = 0; #rest = 0; #air = 0; #fight = 0; #skid = 0; #roll = 1; #tuck = 0; #later = null;
  // Where each foot stands in the world when he is not walking. It stays there until it has to step.
  #feet = [0, 1].map(() => ({ at: V(), from: V(), yaw: 0, t: 1 }));
  drift = V(); #glide = V(); bow = 0; gaze = null; #gazed = 0; // drift: how he moves without turning, in his own directions. gaze: whom he watches
  #was = V(); #vel = V(); #hatSide = new Spring(130, 9, 0.24); #hatNod = new Spring(130, 9, 0.24); #sayaLift = new Spring(150, 10, 0.2); #sayaSway = new Spring(120, 8, 0.2); #whipSide = new Spring(170, 12, 0.5); #whipBow = new Spring(150, 12, 0.35);
  get attacking() { return this.sword.busy; }
  get hurt() { return this.sword.hurt; }
  get lunge() { return this.sword.lunge; }

  // How much of an afterimage he leaves, 0 to 1.
  get blur() { const w = this.sword; return clamp((Math.abs(w.lunge) + Math.abs(w.slide)) / 10 + (w.turning ? 0.75 : 0) + (this.rolling ? 0.6 : 0) + (w.busy && w.move !== 'coil' && !w.guarding ? 0.25 : 0)); }
  get slide() { return this.sword.slide; }
  attack(name, urgent) {
    if (this.hurt) return;
    if (this.rolling && !urgent) { this.#later = name; return; } // finishes the roll, then strikes out of it
    this.#roll = 1;
    if (this.grounded || name === 'comet') { this.resting = false; this.sword.attack(name, urgent); }
  }
  coil() { if (this.grounded && !this.hurt) { this.resting = false; this.sword.coil(); } }
  release() { this.sword.release(); }
  get rolling() { return this.#roll < 1; }
  get guarding() { return this.sword.guarding; }
  // One roll over the shoulder. Ends any cut.
  roll() { if (!this.grounded || this.rolling || this.hurt) return false; this.#roll = 0; this.resting = false; this.sword.tuck(); return true; }
  guard(on, low) { if (this.grounded && !this.rolling) { if (on) this.resting = false; this.sword.guard(on, low); } }
  parry() { if (this.grounded && !this.rolling) this.sword.parry(); }
  toggleRest() { if (this.grounded && !this.attacking) this.resting = !this.resting; }
  land(force) { this.sword.touchdown(); this.#impact = Math.max(this.#impact, 0.25 + force); }
  suffer(name) { this.#roll = 1; this.#later = null; this.resting = false; this.sword.suffer(name); }
  // Shows whose he is. 0: no aura.
  glow(power) { const c = new THREE.Color(this.outfit.aura); this.own.uAura.value.set(c.r, c.g, c.b, power); if (power) this.sword.trail.tint.value.copy(c); else this.sword.trail.tint.value.setRGB(1, 0.42, 0.12); }
  // After a teleport the cloth has to start again.
  settle() { if (this.hero) this.hero.jumped = true; this.#was.copy(this.position); }

  // look: one of looks.js. own: what the shader knows about this fighter alone.
  own = { uAura: { value: new THREE.Vector4() }, uHit: { value: 0 } };
  hat = { x: 0, z: 0 }; // how his hat is being thrown about: nodding, tipping
  constructor(x, z, look = LOOKS[0]) {
    this.outfit = look; this.root = new THREE.Group(); this.group.add(this.root);
    this.position = V(x, height(x, z), z); this.#was.copy(this.position); this.root.position.copy(this.position);
    this.rig = new Rig(this.root); for (const name of ['hips', 'chest', 'head', 'upper', 'fore', 'thigh', 'shin', 'foot']) this[name] = this.rig[name];
    // Where the scabbard hangs. The sculpted fighter wears the one that is seen.
    this.saya = new THREE.Object3D(); this.hips.add(this.saya);
    this.sword = new Sword(this.saya, this.root, makeSurface(null, this.own), look); this.arc = this.sword.trail.mesh; this.root.add(this.sword.mesh);
  }

  // speed: metres per second along yaw. turn: radians per second. floorAt(x, z, from): height to stand on.
  update(dt, time, floorAt) {
    const real = dt; dt *= this.haste ?? 1; // in a finale he is faster than the world, or stands still in it
    const soft = (rate) => 1 - Math.exp(-dt * rate);
    const blade = this.sword.body, still = this.sword.busy || this.sword.move === 'sheathe' && this.speed < 0.3;
    const air = (this.#air = lerp(this.#air, this.grounded ? 0 : 1, soft(this.grounded ? 16 : 11)));
    const leap = Math.max(air, smooth(0.12, 0.5, blade.hop)); // high sword leaps use the jumping legs
    const rest = (this.#rest = lerp(this.#rest, this.resting ? 1 : 0, soft(4.5)));
    const fight = (this.#fight = lerp(this.#fight, this.sword.busy ? 1 : 0, soft(this.sword.busy ? 26 : 7)));
    const glide = this.#glide.lerp(this.drift, soft(13)), sway_ = Math.hypot(glide.x, glide.z), sliding = this.speed < 0.4 && sway_ > 0.15;
    const v = this.gait = sliding ? sway_ : this.speed, way = sliding ? Math.atan2(glide.x, glide.z) : 0, ahead_ = Math.cos(way), across_ = Math.sin(way); // steps go wherever the body goes: forward, back, sideways
    if (this.rolling) this.#roll = Math.min(1, this.#roll + dt / ROLL);
    if (this.#later && this.#roll > 0.8) { const name = this.#later; this.#later = null; this.attack(name, true); }
    const q = this.#roll, tuck = (this.#tuck = q < 1 ? smooth(0, 0.2, q) * (1 - smooth(0.7, 1, q)) : 0), over = q < 1 ? smooth(0.02, 0.86, q) * TAU : 0;
    const move = (1 - tuck) * smooth(0.05, 1.3, v) * (1 - air) * (1 - fight), run = smooth(2.6, 5.2, v), go = run * move;
    this.pace = lerp(this.pace ?? 0, v, soft(6));
    const push = clamp((v - this.pace) * 0.1, -0.24, 0.26);          // digs in at the start, leans back to stop
    this.#skid = lerp(this.#skid, smooth(0.8, 2.2, this.pace - v), soft(12));
    this.bank = lerp(this.bank ?? 0, clamp(this.turn * v * 0.026, -0.36, 0.36), soft(7));
    const stride = lerp(lerp(1.0, 1.45, smooth(0.4, 2, v)), 3.3, run) * (1 - 0.3 * Math.abs(across_)), duty = lerp(0.62, 0.31, run);
    if (this.grounded) this.phase = (this.phase + (v / stride) * dt) % 1;
    this.#impact *= Math.exp(-dt * 7.5); this.#dip = lerp(this.#dip, this.#impact, soft(24));

    // Standing still: he breathes, shifts his weight, looks around.
    this.#idle = v < 0.1 && this.grounded && !this.sword.drawn && !this.resting ? this.#idle + dt : 0;
    const calm = smooth(0.4, 1.6, this.#idle), tired = 1 + smooth(3, 6, this.pace) * 1.5, breath = Math.sin(time * 1.5 * tired) * (1 - move) * tired;
    const shift = Math.sin(time * 0.42) * 0.035 * calm;
    const glance = calm * (Math.sin(time * 0.53) * 0.5 * smooth(0.2, 0.8, Math.abs(Math.sin(time * 0.21))));

    // w = 0 when the left foot lands in front. `mid` peaks whenever a foot is right under him.
    const w = this.phase * TAU, mid = Math.cos((w - Math.PI * duty) * 2), side = Math.cos(w - Math.PI * duty), rising = smooth(-3, 4, this.vy);
    this.root.position.copy(this.position); this.root.position.y += blade.hop; this.root.rotation.set(blade.flip + over, this.yaw + blade.spin + tuck * 0.35, tuck * 0.3, 'YXZ');
    const belt = over ? 0.5 : 1;
    if (blade.flip || over) this.root.position.add(V(0, belt, 0).sub(V(0, belt, 0).applyEuler(this.root.rotation))); // somersaults turn around the belt, not the feet
    this.root.updateMatrixWorld();
    // The spine follows the blade a beat late and swings past it, like a whip.
    const heat = this.sword.busy && !this.sword.guarding ? 1 : 0, bend = this.#whipSide.update(dt, 0, -this.sword.dir.x * 0.34 * heat), bow = this.#whipBow.update(dt, 0, -this.sword.dir.y * 0.2 * heat);
    const alive = this.sword.ready && !this.sword.busy ? (1 - move) * (1 - air) : 0, bounce = Math.sin(time * 3.4) * alive, rock = Math.sin(time * 1.7) * alive; // on his toes, never quite still
    const lean = 0.05 * move * ahead_ + go * ahead_ * (0.33 - 0.045 * mid) + push * (1 - fight) + this.#dip * 0.4 + rest * 0.04 + air * lerp(0.24, 0.05, rising) - this.#skid * 0.18 + tuck * 0.5;
    // Walking rises over the standing leg. Running sinks onto it and flies between steps.
    const bob = move * lerp(0.018, -0.052, run) * mid - lerp(0.02, 0.055, run) * move + breath * 0.004 + bounce * 0.014 - alive * 0.03 - this.#dip * 0.42 - blade.drop - this.#skid * 0.1;
    const hip = V(side * 0.026 * move * (1 - run * 0.4) - this.bank * 0.12 + shift + rock * 0.022, lerp(0.965 + bob, 0.34 + breath * 0.003, rest), -go * 0.05 - rest * 0.06 - blade.drop * 0.16 - this.bow * 0.13);
    hip.lerp(V(0, 0.56, -0.08), tuck).lerp(V(0, 0.4, -0.08), blade.kneel);
    const twist = -Math.cos(w) * move * lerp(0.12, 0.3, run) * ahead_ + clamp(Math.abs(way) > 1.8 ? Math.sin(way) * 0.2 : way * 0.4, -0.5, 0.5) * move + rock * 0.05 + this.sword.hips * 0.6;
    this.hips.position.copy(hip); this.hips.rotation.set(lean * 0.45 + blade.pitch * 0.35 + this.bow * 0.42, twist, this.bank * 0.5 - side * 0.05 * move + shift * 0.8 - bend * 0.35, 'YXZ');

    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, p = (this.phase + i * 0.5) % 1, A = (stride * duty) / 2 * smooth(0, 0.9, v);
      const target = V(s * lerp(0.115, 0.055, run), 0, 0); let pitch;
      if (p < duty) { // planted: moves back exactly as fast as the body moves forward
        const q = p / duty; target.z = lerp(A, -A, q);
        pitch = lerp(lerp(-0.28, -0.12, run), 0, smooth(0, 0.2, q)) + smooth(0.55, 1, q) * lerp(0.6, 0.95, run);
        target.y = smooth(0.6, 1, q) * lerp(0.06, 0.1, run);
      } else {
        const q = (p - duty) / (1 - duty);
        target.z = A * lerp(track(WALK.z, q), track(RUN.z, q), run); target.y = lerp(track(WALK.y, q), track(RUN.y, q), run); pitch = lerp(track(WALK.pitch, q), track(RUN.pitch, q), run);
      }
      target.x += target.z * across_ + Math.abs(across_) * s * 0.05; target.z *= ahead_; pitch *= lerp(0.45, 1, Math.abs(ahead_)) * (ahead_ < 0 ? 0.6 : 1); // the stride points along the way
      target.z -= go * 0.09 * ahead_;
      // Standing or fighting: feet stay planted in the world and step when the body has moved on.
      const ready = Math.max(fight, this.sword.drawn ? 0.55 : 0), wide = 1 + blade.drop * 1.5, front = s === this.sword.lead ? 1 : -1, f = this.#feet[i], other = this.#feet[1 - i];
      const wish = this.root.localToWorld(V(s * lerp(0.115, 0.15 * wide, ready), 0, lerp(s * 0.05, (front > 0 ? 0.32 : -0.34) * wide, ready)));
      if (move > 0.6 || leap > 0.3 || this.sword.turning || f.at.distanceTo(wish) > 1.2) { f.at.copy(this.root.localToWorld(target.clone())).lerp(wish, 1 - Math.min(move, 1)); f.yaw = this.root.rotation.y; f.t = 1; }
      else if (f.t >= 1 && other.t > 0.55 && Math.hypot(f.at.x - wish.x, f.at.z - wish.z) + Math.abs(Math.sin(f.yaw - this.yaw)) * 0.2 > 0.13) { f.from.copy(f.at); f.t = 0; }
      if (f.t < 1) { f.t = Math.min(1, f.t + dt / lerp(0.26, 0.11, fight)); const q = f.t * f.t * (3 - 2 * f.t); f.at.lerpVectors(f.from, wish, q); f.yaw = this.yaw; }
      const stand = this.root.worldToLocal(f.at.clone()); stand.y = (f.t < 1 ? Math.sin(Math.PI * f.t) * 0.07 : 0) - blade.hop * (1 - leap);
      target.lerp(stand, 1 - move); pitch = pitch * move + (1 - move) * (f.t < 1 ? 0.25 * Math.sin(Math.PI * f.t) : front < 0 ? ready * 0.35 : 0);
      const turnOut = clamp(Math.atan2(Math.sin(f.yaw - this.yaw - blade.spin), Math.cos(f.yaw - this.yaw - blade.spin)), -0.7, 0.7) * (1 - move) + s * lerp(0.12, front > 0 ? 0.05 : 0.55, ready * (1 - move));
      if (rest > 0.01) { target.lerp(V(s * 0.1, 0.0, -0.3), rest); pitch = lerp(pitch, 1.15, rest); }
      if (blade.kneel) { target.lerp(i ? V(-0.13, 0.03, -0.42) : V(0.19, 0, 0.26), blade.kneel); pitch = lerp(pitch, i ? 1.1 : 0, blade.kneel); } // one knee down
      if (leap < 0.98) {
        const world = this.root.localToWorld(target.clone());
        target.y += clamp(floorAt(world.x, world.z, this.position.y + 0.4) - this.position.y, -0.3, 0.38) * (1 - leap);
      }
      target.y += 0.085;
      // In the air: lead knee up while rising, both feet reaching for the ground while falling.
      const lead = blade.hop > 0.1 || this.sword.move === 'comet' ? front : (this.phase < 0.5) === (i === 0) ? 1 : -1, up = blade.hop > 0.1 ? 1 : rising;
      if (leap > 0.01) {
        target.lerp(lead > 0 ? V(s * 0.1, lerp(0.16, 0.52, up), lerp(0.2, 0.3, up)) : V(s * 0.1, lerp(0.1, 0.36, up), lerp(-0.12, -0.46, up)), leap);
        pitch = lerp(pitch, lead > 0 ? 0.1 : lerp(0.5, 1.2, up), leap);
      }
      if (tuck) { target.lerp(V(s * 0.1, 0.4, 0.24), tuck); pitch = lerp(pitch, 0.5, tuck); } // curled up, knees to the chest
      const top = V(s * 0.085, -0.03, 0).applyEuler(this.hips.rotation).add(hip);
      const knee = joint(top, target, 0.45, 0.45, V(s * lerp(0.16, 0.4, Math.max(rest, ready * 0.6)), rest * -0.35 - i * blade.kneel, 1), V());
      const toes = V(turnOut * 0.6, 0, 1); aim(this.thigh[i], top, knee, toes); aim(this.shin[i], knee, target, toes);
      this.foot[i].position.copy(target); this.foot[i].rotation.set(pitch, turnOut, 0, 'YXZ');
    }

    const chest = V(0, 0.15, 0).applyEuler(this.hips.rotation).add(hip);
    this.chest.position.copy(chest);
    this.chest.rotation.set(lean + breath * 0.012 + bounce * 0.012 + this.bow * 0.95 + blade.pitch + tuck * 0.75 + bow, Math.cos(w) * move * lerp(0.1, 0.24, run) + blade.yaw - rock * 0.04, this.bank * 0.9 - shift * 1.1 + side * 0.03 * move + bend, 'YXZ');
    const neck = V(0, 0.5, 0.012).applyEuler(this.chest.rotation).add(chest);
    this.head.position.copy(neck);
    this.look = lerp(this.look ?? 0, clamp(this.turn * 0.14, -0.6, 0.6) + glance, soft(5));
    if (this.gaze) { const g = this.gaze, to = Math.atan2(g.x - this.position.x, g.z - this.position.z) - this.root.rotation.y; this.#gazed = lerp(this.#gazed, clamp(Math.atan2(Math.sin(to), Math.cos(to)), -0.9, 0.9) * (this.sword.turning || tuck ? 0 : 1), soft(12)); } else this.#gazed = lerp(this.#gazed, 0, soft(5));
    this.head.rotation.set(this.bow * 0.8 + 0.06 + lean * 0.15 + blade.pitch * 0.25 + breath * 0.01 + rest * 0.12 - air * 0.1 + tuck * 0.55 - blade.kneel * 0.2, this.look + this.#gazed, this.bank * 0.3 - bend * 0.4, 'YXZ');

    // How he is being thrown about, seen from his own body. Loose things answer to this.
    const moved = V().subVectors(this.position, this.#was); this.#was.copy(this.position);
    if (moved.length() > 0.35 && this.hero) this.hero.jumped = true;
    const vel = V().subVectors(hip, V(0, 0.965, 0)); vel.y += blade.hop * 0.15; // vertical shake of the hips
    const jolt = (vel.y - this.#vel.y) / Math.max(dt, 1e-3); this.#vel.copy(vel);
    const breeze = gust(this.position.x, this.position.z) * (1 - (this.shelter ?? 0)), sin = Math.sin(this.root.rotation.y), cos = Math.cos(this.root.rotation.y);
    const wx = WIND.x * cos - WIND.z * sin, wz = WIND.x * sin + WIND.z * cos; // wind in his own directions
    this.hat.x = this.#hatNod.update(dt, clamp(jolt, -4, 4) * -5 - (v - this.pace) * 7 + wz * breeze * (5 + 4 * Math.sin(time * 6.3))) - tuck * 1.25;
    this.hat.z = this.#hatSide.update(dt, this.turn * 2.2 - wx * breeze * (5 + 4 * Math.sin(time * 5.7 + 1)) - blade.yaw * 4);
    const lift = this.#sayaLift.update(dt, clamp(jolt, -5, 5) * 7 + push * 14), sway = this.#sayaSway.update(dt, -this.turn * 1.8 - Math.cos(w) * go * 7);
    // Saya-biki: the left hand draws the scabbard back and turns it as the blade leaves or returns.
    this.saya.position.set(0.2 + blade.pull * 0.03, 0.1 + blade.pull * 0.02, -0.13 - blade.pull * 0.17); this.saya.rotation.set(-0.36 + blade.pull * 0.22 + lift * 0.6 - go * 0.12, -0.3 - blade.pull * 0.2 + sway, 0);
    this.root.updateMatrixWorld(true);
    this.sword.update(dt);

    const inRoot = (m, x, y, z) => this.root.worldToLocal(m.localToWorld(V(x, y, z)));
    const reach = this.sword.reach, face = V(0, 0.12, 0.02).applyQuaternion(this.head.quaternion).add(neck);
    clear(this.sword.hand, face, 0.24);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, swing = Math.cos(w) * move; // the right arm goes forward with the left foot
      const shoulder = V(s * 0.215, 0.34, 0).applyEuler(this.chest.rotation).add(chest);
      let hand;
      if (i === 0) { // the left hand holds the scabbard, or joins the right on the grip
        hand = inRoot(this.saya, 0.02, 0.0, 0.36);
        hand.lerp(this.sword.hand.clone().addScaledVector(this.sword.dir, -0.15), clamp(blade.two));
        hand.lerp(V(0.15, 0.42, 0.2), rest);
      } else {
        hand = V(-0.29, 0.86 + Math.abs(swing) * 0.02, 0.04 + swing * 0.2);
        hand.lerp(V(-0.27 + swing * 0.09, 1.08 + swing * 0.13, 0.04 + swing * 0.34), run).add(V(0, bob, lean * 0.35));
        hand.lerp(V(-0.56, lerp(1.15, 1.32, rising), -0.08), air).lerp(V(-0.15, 0.42, 0.2), rest);
        hand.lerp(this.sword.hand, reach);
      }
      if (!i) hand.lerp(V(0.3, 0.07, 0.42), blade.kneel); // the fist meets the ground
      if (tuck) hand.lerp(V(s * 0.2, 0.74, 0.34), tuck * (i ? 1 - reach : 1));
      // With raised hands the elbows open to the sides.
      const high = smooth(shoulder.y + 0.02, shoulder.y + 0.3, hand.y); 
      const elbow = arm(shoulder, hand, 0.29, 0.31, V(s * lerp(lerp(0.75, 0.4, go), 1.3, high), lerp(-0.2, 0.35, high), lerp(-1, -0.15, high)), face);
      // The fist closes around whatever it holds: the grip, or the scabbard.
      const hold = i ? this.sword.reach > 0.5 : blade.two > 0.35, grip = hold ? this.sword.dir : V(0, -0.35, 1).applyEuler(this.hips.rotation), reachOut = V().subVectors(hand, elbow).normalize();
      aim(this.upper[i], shoulder, elbow, V(s, 0.2, 0.55)); aim(this.fore[i], elbow, hand, V().crossVectors(grip, reachOut));
      const fist = i ? reach : clamp(1 - rest * 1.2), curl = lerp(lerp(lerp(0.5, 0.95, run), 0.15, air), 1.42, fist);
      if (i === 1) this.sword.place(hand);
      (this.hands ??= [])[i] = hand; (this.fists ??= [])[i] = curl / 1.42;
    }

    this.root.updateMatrixWorld(true);
    this.sword.trail.update(dt, this.sword.mesh, this.sword.busy || this.sword.move === 'flick');

    this.hero?.update(this.flow ? Math.max(dt, real * this.flow) : dt); // the sculpted body, with its clothes. flow: in a film they go on waving while he hardly moves
  }
}
