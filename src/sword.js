import * as THREE from 'three';
import { ID, Kit, clamp, lerp } from './kit.js';
import { surface, U } from './surface.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BLADE = 0.8, SAYA = 0.84; // metres; the scabbard is a little longer than the blade
const GUARD = 0.06;                    // from the middle of the right hand to the guard
const bow = (s) => (0.25 - (0.5 - s) ** 2) * 0.16; // curve shared by blade and scabbard, so one fits the other

// ---- the motions ----
// Body mechanics from iaido, timing from anime: a long coil, a strike of two or three frames, then stillness.
// Keys: t seconds, hand / dir in body space (x to his left, y up, z forward), or `saya`: how far the blade is out.
// yaw, pitch: chest. drop: knees. two: left hand on the grip. pull: scabbard drawn back.
// spin, flip: the whole body turning around or over. hop: height. lunge, slide: speed forwards and to his left.
// The edge always turns into the cut by itself. `events` tell the effects when something lands.
const k = (t, hand, dir, body = {}) => ({ t, hand, dir, ...body });
const s = (t, saya, body = {}) => ({ t, saya, ...body });
const TURN = Math.PI * 2;
// Three turns through a crowd that is not there yet. d: 1 to his left, -1 to his right.
function storm(d) {
  const at = (t, turns, y, tilt, hop, drop) => k(t, [-0.44, y, 0.36], [-0.84, tilt, 0.52], { yaw: -0.35, drop, pitch: 0.12, spin: d * turns * TURN, hop });
  return { lead: -1, slide: [0.1, 0.78, 7 * d], free: 0.95, end: 1.3, events: [[0.2, 'cut'], [0.36, 'cut'], [0.52, 'cut'], [0.68, 'cut'], [0.8, 'ring']], keys: [
    k(0.12, d > 0 ? [-0.5, 1.1, 0.0] : [0.26, 1.1, 0.2], d > 0 ? [-0.8, -0.2, -0.55] : [0.8, -0.2, 0.4], { yaw: -0.85 * d, drop: 0.36, pitch: 0.3 }),
    at(0.26, 0.6, 1.02, -0.22, 0.1, 0.24), at(0.42, 1.4, 1.22, 0.06, 0.32, 0.1), at(0.58, 2.2, 1.4, 0.26, 0.4, 0.06), at(0.72, 2.85, 1.24, 0.05, 0.14, 0.2),
    k(0.8, [-0.52, 1.14, 0.18], [-0.92, 0, 0.0], { yaw: -0.8, drop: 0.44, pitch: 0.3, spin: d * 3 * TURN }), k(1.3, [-0.52, 1.16, 0.04], [-0.86, 0.06, -0.45], { yaw: -0.84, drop: 0.32, pitch: 0.24, spin: d * 3 * TURN })] };
}
// Five dashes from point to point of a star, back to the middle, then stillness until the lines catch fire.
const STAR = (() => {
  const R = 4.6, points = [[0, 0], ...Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 2 + i * TURN * 0.4; return [-Math.cos(a) * R, Math.sin(a) * R]; }), [0, 0]];
  const from = 0.34, each = 0.115, keys = [k(0.3, [-0.3, 1.02, -0.1], [-0.3, -0.2, -0.93], { yaw: -0.6, drop: 0.5, pitch: 0.46 })], events = []; let spin = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i], [x1, z1] = points[i + 1], t = from + i * each, want = Math.atan2(x1 - x0, z1 - z0);
    spin += Math.atan2(Math.sin(want - spin), Math.cos(want - spin)); // the short way round
    const right = i % 2 === 0;
    keys.push(k(t + 0.02, right ? [0.2, 1.2, 0.34] : [-0.5, 1.28, 0.2], right ? [0.85, 0.05, 0.4] : [-0.9, 0.1, 0.3], { yaw: right ? 0.6 : -0.6, drop: 0.34, pitch: 0.4, spin }));
    keys.push(k(t + 0.09, right ? [-0.5, 1.28, 0.2] : [0.2, 1.2, 0.34], right ? [-0.9, 0.1, 0.3] : [0.85, 0.05, 0.4], { yaw: right ? -0.6 : 0.6, drop: 0.36, pitch: 0.4, spin }));
    events.push([t + 0.06, 'cut'], [t + each - 0.01, 'mark']);
  }
  const end = from + (points.length - 1) * each, home = Math.round(spin / TURN) * TURN, pose = { yaw: -0.8, drop: 0.46, pitch: 0.42, spin: home };
  keys.push(k(end + 0.12, [-0.54, 1.12, 0.0], [-0.8, 0.02, -0.6], pose), k(end + 1.25, [-0.54, 1.14, -0.02], [-0.78, 0.06, -0.62], pose));
  return { lead: 1, free: end + 0.8, end: end + 1.25, events: [...events, [end + 0.42, 'star']], keys, path(t) {
    const q = clamp((t - from) / each, 0, points.length - 1.0001), i = Math.floor(q), f = q - i, e = f * f * (3 - 2 * f);
    return [lerp(points[i][0], points[i + 1][0], e), lerp(points[i][1], points[i + 1][1], e)];
  } };
})();
export const MOVES = {
  phantom: STAR,
  draw: { lead: -1, lunge: [0.17, 0.33, 7], free: 0.38, end: 0.78, reach: [0, 0.08], events: [[0.24, 'cut']], keys: [
    s(0.09, 0, { yaw: 0.5, drop: 0.17, pitch: 0.24 }),
    s(0.18, 0.1, { yaw: 0.66, drop: 0.23, pitch: 0.3, pull: 0.7 }),
    k(0.215, [0.04, 1.2, 0.44], [0.88, 0, 0.45], { yaw: 0.3, drop: 0.22, pitch: 0.22, pull: 1 }),
    k(0.24, [-0.2, 1.27, 0.52], [-0.05, 0.08, 1], { yaw: -0.2, drop: 0.24, pitch: 0.18, pull: 1 }),
    k(0.27, [-0.53, 1.33, 0.26], [-0.94, 0.16, 0.22], { yaw: -0.68, drop: 0.26, pitch: 0.14, pull: 1 }),
    k(0.36, [-0.52, 1.36, 0.02], [-0.72, 0.3, -0.62], { yaw: -0.84, drop: 0.25, pitch: 0.12, pull: 0.7 }),
    k(0.78, [-0.52, 1.34, 0.04], [-0.76, 0.26, -0.58], { yaw: -0.78, drop: 0.23, pitch: 0.12, pull: 0.4 })] },
  slant: { lead: -1, lunge: [0.13, 0.28, 6], free: 0.34, end: 0.74, events: [[0.21, 'cut']], keys: [
    k(0.14, [-0.24, 1.68, -0.06], [-0.35, 0.55, -0.76], { yaw: -0.8, drop: 0.08, pitch: -0.12, two: 1 }),
    k(0.18, [-0.06, 1.62, 0.36], [-0.2, 0.9, 0.38], { yaw: -0.3, drop: 0.12, pitch: 0.06, two: 1 }),
    k(0.205, [0.08, 1.32, 0.5], [0.3, 0.05, 0.95], { yaw: 0.2, drop: 0.18, pitch: 0.2, two: 1 }),
    k(0.24, [0.24, 1.0, 0.34], [0.74, -0.6, 0.3], { yaw: 0.72, drop: 0.27, pitch: 0.32, two: 1 }),
    k(0.32, [0.27, 1.0, 0.16], [0.72, -0.5, -0.48], { yaw: 0.86, drop: 0.28, pitch: 0.32, two: 1 }),
    k(0.74, [0.27, 1.0, 0.18], [0.74, -0.5, -0.42], { yaw: 0.8, drop: 0.25, pitch: 0.28, two: 1 })] },
  whirl: { lead: -1, lunge: [0.1, 0.36, 5.5], free: 0.48, end: 0.84, events: [[0.2, 'cut'], [0.32, 'cut']], keys: [
    k(0.12, [0.26, 1.12, 0.26], [0.86, -0.05, 0.4], { yaw: 0.9, drop: 0.3, pitch: 0.26 }),
    k(0.18, [-0.3, 1.18, 0.46], [-0.6, 0.02, 0.8], { yaw: 0, drop: 0.24, pitch: 0.16, spin: -1.5, hop: 0.1 }),
    k(0.25, [-0.44, 1.22, 0.36], [-0.85, 0.05, 0.5], { yaw: -0.3, drop: 0.16, pitch: 0.1, spin: -3.6, hop: 0.2 }),
    k(0.33, [-0.48, 1.26, 0.3], [-0.92, 0.1, 0.36], { yaw: -0.5, drop: 0.18, pitch: 0.1, spin: -5.6, hop: 0.1 }),
    k(0.4, [-0.52, 1.3, 0.16], [-0.9, 0.2, -0.2], { yaw: -0.74, drop: 0.28, pitch: 0.14, spin: -TURN }),
    k(0.84, [-0.52, 1.3, 0.12], [-0.86, 0.22, -0.34], { yaw: -0.74, drop: 0.25, pitch: 0.14, spin: -TURN })] },
  heaven: { lead: 1, lunge: [0.16, 0.66, 4.5], free: 0.9, end: 1.35, events: [[0.24, 'cut'], [0.44, 'float'], [0.66, 'slam']], keys: [
    k(0.15, [0.28, 0.98, 0.14], [0.55, -0.6, -0.55], { yaw: 0.86, drop: 0.38, pitch: 0.36, two: 1 }),
    k(0.2, [0.12, 1.1, 0.48], [0.4, -0.45, 0.8], { yaw: 0.35, drop: 0.24, pitch: 0.16, two: 1, hop: 0.1 }),
    k(0.235, [-0.12, 1.42, 0.48], [-0.2, 0.5, 0.84], { yaw: -0.15, drop: 0.08, pitch: 0, two: 1, hop: 0.5 }),
    k(0.29, [-0.32, 1.74, 0.16], [-0.55, 0.82, -0.15], { yaw: -0.6, drop: 0, pitch: -0.16, two: 1, hop: 1.05 }),
    k(0.44, [-0.06, 1.82, -0.04], [0, 0.35, -0.94], { yaw: -0.15, drop: 0.06, pitch: -0.24, two: 1, hop: 1.5 }),
    k(0.56, [-0.05, 1.82, 0.02], [0, 0.45, -0.89], { yaw: -0.05, drop: 0.06, pitch: -0.18, two: 1, hop: 1.25 }),
    k(0.62, [-0.05, 1.6, 0.42], [0, 0.72, 0.69], { yaw: 0, drop: 0.12, pitch: 0.14, two: 1, hop: 0.55 }),
    k(0.66, [-0.04, 0.98, 0.44], [0, -0.42, 0.9], { yaw: 0.04, drop: 0.42, pitch: 0.46, two: 1 }),
    k(0.78, [-0.03, 0.94, 0.38], [0.05, -0.5, 0.86], { yaw: 0.06, drop: 0.45, pitch: 0.48, two: 1 }),
    k(1.35, [-0.03, 0.98, 0.38], [0.05, -0.42, 0.9], { yaw: 0.05, drop: 0.36, pitch: 0.4, two: 1 })] },
  cross: { lead: -1, lunge: [0.1, 0.4, 5], free: 0.5, end: 1.0, events: [[0.15, 'cut'], [0.32, 'cut']], keys: [
    k(0.1, [-0.26, 1.66, 0.0], [-0.4, 0.6, -0.7], { yaw: -0.72, drop: 0.1, pitch: -0.06, two: 1 }),
    k(0.145, [0.06, 1.34, 0.5], [0.28, 0.1, 0.95], { yaw: 0.15, drop: 0.16, pitch: 0.18, two: 1 }),
    k(0.18, [0.26, 1.02, 0.3], [0.78, -0.5, 0.2], { yaw: 0.66, drop: 0.24, pitch: 0.24, two: 1 }),
    k(0.26, [0.2, 1.62, 0.06], [0.4, 0.6, -0.7], { yaw: 0.8, drop: 0.12, pitch: 0, two: 1 }),
    k(0.305, [-0.06, 1.36, 0.5], [-0.2, 0.12, 0.97], { yaw: -0.05, drop: 0.2, pitch: 0.2 }),
    k(0.34, [-0.5, 1.06, 0.22], [-0.8, -0.44, 0.2], { yaw: -0.74, drop: 0.32, pitch: 0.28 }),
    k(0.44, [-0.52, 1.08, 0.0], [-0.72, -0.3, -0.62], { yaw: -0.9, drop: 0.34, pitch: 0.28 }),
    k(1.0, [-0.52, 1.1, 0.02], [-0.76, -0.26, -0.58], { yaw: -0.84, drop: 0.3, pitch: 0.25 })] },
  // ---- moves you call with a direction ----
  thrust: { lead: 1, lunge: [0.15, 0.3, 17], free: 0.44, end: 0.78, events: [[0.2, 'cut'], [0.21, 'pierce']], keys: [
    k(0.14, [-0.3, 1.36, -0.04], [0.12, 0.02, 0.99], { yaw: -0.85, drop: 0.24, pitch: 0.06, two: 1 }),
    k(0.2, [-0.08, 1.38, 0.55], [0.02, 0, 1], { yaw: 0.5, drop: 0.32, pitch: 0.32, two: 0.3 }),
    k(0.3, [-0.06, 1.38, 0.57], [0, 0.02, 1], { yaw: 0.6, drop: 0.34, pitch: 0.34 }),
    k(0.78, [-0.07, 1.36, 0.54], [0, 0, 1], { yaw: 0.52, drop: 0.3, pitch: 0.28 })] },
  gustLeft: { lead: 1, slide: [0.05, 0.26, 13], free: 0.4, end: 0.74, events: [[0.17, 'cut']], keys: [
    k(0.1, [-0.38, 1.12, 0.02], [-0.7, -0.2, -0.65], { yaw: -0.8, drop: 0.32, pitch: 0.2, two: 0.6 }),
    k(0.15, [-0.18, 1.18, 0.5], [-0.5, 0, 0.86], { yaw: -0.2, drop: 0.3, pitch: 0.16, hop: 0.12 }),
    k(0.18, [0.1, 1.25, 0.5], [0.4, 0.08, 0.9], { yaw: 0.3, drop: 0.28, pitch: 0.14, hop: 0.08 }),
    k(0.23, [0.26, 1.34, 0.24], [0.92, 0.25, 0.1], { yaw: 0.8, drop: 0.32, pitch: 0.12 }),
    k(0.74, [0.26, 1.36, 0.16], [0.86, 0.3, -0.35], { yaw: 0.86, drop: 0.28, pitch: 0.12 })] },
  gustRight: { lead: -1, slide: [0.05, 0.26, -13], free: 0.4, end: 0.74, events: [[0.17, 'cut']], keys: [
    k(0.1, [0.27, 1.12, 0.14], [0.72, -0.2, -0.6], { yaw: 0.85, drop: 0.32, pitch: 0.2 }),
    k(0.15, [0.08, 1.18, 0.48], [0.5, 0, 0.86], { yaw: 0.2, drop: 0.3, pitch: 0.16, hop: 0.12 }),
    k(0.18, [-0.22, 1.25, 0.5], [-0.4, 0.08, 0.9], { yaw: -0.25, drop: 0.28, pitch: 0.14, hop: 0.08 }),
    k(0.23, [-0.54, 1.33, 0.2], [-0.94, 0.25, 0.1], { yaw: -0.75, drop: 0.32, pitch: 0.12 }),
    k(0.74, [-0.52, 1.36, 0.04], [-0.84, 0.3, -0.4], { yaw: -0.86, drop: 0.28, pitch: 0.12 })] },
  retreat: { lead: -1, lunge: [0.08, 0.36, -10], free: 0.5, end: 0.84, events: [[0.2, 'cut']], keys: [
    k(0.11, [-0.36, 0.98, 0.12], [-0.5, -0.7, -0.4], { yaw: -0.7, drop: 0.32, pitch: 0.34 }),
    k(0.17, [-0.16, 1.16, 0.5], [-0.1, -0.35, 0.93], { yaw: -0.2, drop: 0.14, pitch: 0.12, hop: 0.2 }),
    k(0.21, [0.06, 1.55, 0.44], [0.3, 0.7, 0.62], { yaw: 0.35, drop: 0.04, pitch: -0.08, hop: 0.42 }),
    k(0.32, [0.14, 1.72, 0.12], [0.45, 0.82, -0.3], { yaw: 0.6, drop: 0.04, pitch: -0.14, hop: 0.34 }),
    k(0.42, [0.0, 1.5, 0.26], [0.2, 0.9, 0.2], { yaw: 0.2, drop: 0.3, pitch: 0.2 }),
    k(0.84, [-0.14, 1.26, 0.36], [0.1, 0.55, 0.8], { yaw: -0.1, drop: 0.2, pitch: 0.12, two: 1 })] },
  sweep: { lead: 1, lunge: [0, 0.46, 7.5], free: 0.5, end: 0.86, events: [[0.24, 'cut']], keys: [
    k(0.13, [0.27, 0.9, 0.16], [0.8, -0.3, -0.5], { yaw: 0.9, drop: 0.46, pitch: 0.42 }),
    k(0.21, [0.04, 0.84, 0.5], [0.45, -0.16, 0.88], { yaw: 0.2, drop: 0.5, pitch: 0.4 }),
    k(0.25, [-0.3, 0.86, 0.46], [-0.5, -0.12, 0.85], { yaw: -0.35, drop: 0.5, pitch: 0.36 }),
    k(0.31, [-0.54, 0.98, 0.14], [-0.95, 0.05, -0.1], { yaw: -0.85, drop: 0.48, pitch: 0.3 }),
    k(0.86, [-0.5, 1.12, 0.0], [-0.8, 0.2, -0.55], { yaw: -0.85, drop: 0.3, pitch: 0.2 })] },
  rise: { lead: 1, lunge: [0.09, 0.24, 5.5], free: 0.32, end: 0.72, events: [[0.18, 'cut']], keys: [
    k(0.12, [0.28, 1.0, 0.14], [0.64, -0.6, -0.5], { yaw: 0.84, drop: 0.3, pitch: 0.28, two: 1 }),
    k(0.165, [0.12, 1.1, 0.5], [0.4, -0.4, 0.82], { yaw: 0.3, drop: 0.2, pitch: 0.12, two: 1 }),
    k(0.195, [-0.12, 1.4, 0.48], [-0.24, 0.5, 0.83], { yaw: -0.15, drop: 0.1, pitch: 0, two: 1 }),
    k(0.24, [-0.34, 1.68, 0.16], [-0.6, 0.78, -0.14], { yaw: -0.66, drop: 0.03, pitch: -0.12, two: 1 }),
    k(0.72, [-0.34, 1.68, 0.1], [-0.58, 0.76, -0.28], { yaw: -0.64, drop: 0.06, pitch: -0.1, two: 1 })] },
  cleave: { lead: -1, lunge: [0.19, 0.36, 7], free: 0.46, end: 0.95, events: [[0.29, 'cut'], [0.32, 'chop']], keys: [
    k(0.2, [-0.05, 1.82, -0.05], [0, 0.26, -0.96], { yaw: -0.12, drop: -0.02, pitch: -0.3, two: 1 }),
    k(0.265, [-0.05, 1.72, 0.36], [0, 0.9, 0.43], { yaw: -0.05, drop: 0.08, pitch: 0.02, two: 1 }),
    k(0.29, [-0.04, 1.32, 0.5], [0, 0.05, 1], { yaw: 0, drop: 0.24, pitch: 0.26, two: 1 }),
    k(0.33, [-0.03, 0.96, 0.4], [0.02, -0.52, 0.85], { yaw: 0.04, drop: 0.42, pitch: 0.46, two: 1 }),
    k(0.95, [-0.03, 0.99, 0.39], [0.03, -0.45, 0.89], { yaw: 0.04, drop: 0.36, pitch: 0.4, two: 1 })] },
  needle: (() => { // six thrusts, faster than the eye
    const keys = [k(0.1, [-0.3, 1.32, 0.02], [0.1, 0, 0.99], { yaw: -0.75, drop: 0.28, pitch: 0.12 })], events = [];
    for (let i = 0; i < 6; i++) {
      const t = 0.15 + i * 0.085, y = [0.06, -0.12, 0.16, -0.04, 0.1, -0.02][i], x = [0, 0.09, -0.07, -0.1, 0.07, 0][i];
      keys.push(k(t, [-0.08 + x * 0.6, 1.36 + y * 0.7, 0.56], [x, y, 0.98], { yaw: 0.45, drop: 0.3, pitch: 0.26 })); events.push([t - 0.005, i % 2 ? 'pierce' : 'cut'], [t, 'pierce']);
      if (i < 5) keys.push(k(t + 0.045, [-0.22, 1.33, 0.22], [x * 0.5, y * 0.5, 0.99], { yaw: -0.2, drop: 0.3, pitch: 0.2 }));
    }
    keys.push(k(1.0, [-0.07, 1.36, 0.54], [0, 0, 1], { yaw: 0.5, drop: 0.3, pitch: 0.28 }));
    return { lead: 1, lunge: [0.1, 0.62, 4], free: 0.68, end: 1.0, events, keys };
  })(),
  hornet: { lead: 1, lunge: [0.17, 0.37, 24], free: 0.56, end: 0.95, events: [[0.2, 'cut'], [0.21, 'pierce'], [0.34, 'ring']], keys: [
    k(0.16, [-0.32, 1.22, -0.1], [0.14, 0.04, 0.99], { yaw: -0.95, drop: 0.42, pitch: 0.34, two: 0.6 }),
    k(0.21, [-0.08, 1.3, 0.55], [0.02, 0.02, 1], { yaw: 0.55, drop: 0.34, pitch: 0.42, hop: 0.12 }),
    k(0.36, [-0.06, 1.3, 0.58], [0, 0, 1], { yaw: 0.66, drop: 0.38, pitch: 0.42 }),
    k(0.95, [-0.07, 1.3, 0.54], [0, 0, 1], { yaw: 0.55, drop: 0.34, pitch: 0.34 })] },
  petal: { lead: -1, lunge: [0.1, 0.6, 3.6], free: 0.74, end: 1.1, events: [[0.18, 'cut'], [0.32, 'cut'], [0.5, 'cut']], keys: [
    k(0.12, [0.26, 0.98, 0.2], [0.84, -0.3, 0.36], { yaw: 0.86, drop: 0.42, pitch: 0.32 }),
    k(0.24, [-0.42, 0.94, 0.38], [-0.84, -0.24, 0.5], { yaw: -0.3, drop: 0.4, pitch: 0.24, spin: -3.6 }),
    k(0.36, [-0.46, 1.16, 0.34], [-0.88, 0.02, 0.46], { yaw: -0.35, drop: 0.14, pitch: 0.08, spin: -7.4, hop: 0.3 }),
    k(0.5, [-0.4, 1.5, 0.32], [-0.76, 0.42, 0.5], { yaw: -0.3, pitch: -0.05, spin: -10.8, hop: 0.5 }),
    k(0.64, [-0.5, 1.34, 0.14], [-0.92, 0.2, -0.1], { yaw: -0.72, drop: 0.34, pitch: 0.18, spin: -2 * TURN }),
    k(1.1, [-0.52, 1.34, 0.04], [-0.84, 0.28, -0.46], { yaw: -0.8, drop: 0.28, pitch: 0.14, spin: -2 * TURN })] },
  // Laid out flat on the wind, turning.
  butterfly: { lead: 1, lunge: [0.14, 0.72, 6.5], free: 0.86, end: 1.25, events: [[0.18, 'leap'], [0.28, 'cut'], [0.42, 'cut'], [0.56, 'cut'], [0.78, 'ring']], keys: [
    k(0.14, [0.26, 1.0, 0.16], [0.8, -0.4, -0.3], { yaw: 0.9, drop: 0.46, pitch: 0.4 }),
    k(0.26, [-0.4, 1.3, 0.4], [-0.8, 0.1, 0.6], { yaw: -0.2, pitch: 0.05, spin: -2.6, flip: 0.75, hop: 0.95 }),
    k(0.42, [-0.46, 1.34, 0.36], [-0.86, 0.1, 0.5], { yaw: -0.3, pitch: 0, spin: -7.2, flip: 1.2, hop: 1.45 }),
    k(0.58, [-0.44, 1.36, 0.34], [-0.84, 0.14, 0.5], { yaw: -0.3, pitch: 0, spin: -11.2, flip: 0.7, hop: 1.05 }),
    k(0.74, [-0.5, 1.2, 0.18], [-0.92, 0, 0.1], { yaw: -0.7, drop: 0.3, pitch: 0.24, spin: -2 * TURN, hop: 0.1 }),
    k(0.8, [-0.52, 1.14, 0.1], [-0.92, 0, -0.2], { yaw: -0.8, drop: 0.46, pitch: 0.34, spin: -2 * TURN }),
    k(1.25, [-0.52, 1.18, 0.04], [-0.86, 0.1, -0.45], { yaw: -0.8, drop: 0.3, pitch: 0.24, spin: -2 * TURN })] },
  // ---- the opening ----
  plunge: { lead: 1, free: Infinity, end: Infinity, keys: [ // arched back in the air, blade behind his head
    k(0.18, [-0.06, 1.82, -0.06], [0.1, 0.2, -0.97], { yaw: -0.35, pitch: -0.36, two: 1 }), k(9, [-0.06, 1.82, -0.04], [0.1, 0.28, -0.95], { yaw: -0.3, pitch: -0.32, two: 1 })] },
  sunder: { lead: 1, free: Infinity, end: Infinity, events: [[0.2, 'cut']], keys: [
    k(0.1, [-0.3, 1.8, -0.02], [-0.4, 0.75, -0.5], { yaw: -0.8, pitch: -0.3, two: 1 }), k(0.16, [-0.06, 1.62, 0.44], [-0.3, 0.7, 0.65], { yaw: -0.2, pitch: 0.1, two: 1 }),
    k(0.2, [0.14, 1.25, 0.5], [0.6, -0.1, 0.78], { yaw: 0.45, pitch: 0.35, two: 1 }), k(0.26, [0.28, 0.98, 0.2], [0.72, -0.62, -0.3], { yaw: 0.95, pitch: 0.5, two: 1 }), k(9, [0.28, 1.0, 0.08], [0.6, -0.5, -0.62], { yaw: 1.0, pitch: 0.46 })] },
  // One knee, one fist, blade swept out behind: the pose every hero earns once.
  landing: { lead: 1, free: 0.8, end: 1.6, events: [[0.2, 'quake']], keys: [
    k(0.1, [-0.42, 1.62, 0.02], [-0.5, 0.75, -0.42], { yaw: -0.25, pitch: 0.05 }), k(0.2, [-0.52, 0.86, -0.16], [-0.78, 0.2, -0.6], { yaw: -0.3, pitch: 0.75, kneel: 0.85 }),
    k(0.3, [-0.55, 0.84, -0.26], [-0.74, 0.34, -0.58], { yaw: -0.36, pitch: 0.98, kneel: 1 }), k(0.9, [-0.55, 0.86, -0.25], [-0.74, 0.32, -0.58], { yaw: -0.34, pitch: 0.92, kneel: 1 }),
    k(1.25, [-0.54, 1.0, -0.06], [-0.8, 0.12, -0.58], { yaw: -0.5, drop: 0.2, pitch: 0.4, kneel: 0.3 }), k(1.6, [-0.5, 1.12, 0.06], [-0.7, 0.1, -0.5], { yaw: -0.4, drop: 0.22, pitch: 0.2 })] },
  // ---- the entrance: slowly, the way it is done when somebody is watching ----
  unsheathe: { lead: -1, free: 1.5, end: 1.5, reach: [0.05, 0.35], events: [[0.62, 'draw']], keys: [
    s(0.36, 0, { yaw: 0.4, drop: 0.12, pitch: 0.12, pull: 0.25 }), s(0.6, 0.16, { yaw: 0.46, drop: 0.14, pitch: 0.12, pull: 0.7 }), s(0.72, 0.5, { yaw: 0.2, drop: 0.14, pitch: 0.06, pull: 1 }),
    k(0.86, [-0.3, 1.5, 0.42], [-0.3, 0.85, 0.42], { yaw: -0.2, drop: 0.12, pitch: 0 }), k(1.05, [-0.46, 1.36, 0.3], [-0.5, 0.5, 0.7], { yaw: -0.36, drop: 0.16, pitch: 0.04 }),
    k(1.5, [-0.18, 1.36, 0.38], [0.8, 0.54, 0.24], { yaw: 0.14, drop: 0.18, pitch: 0.06, two: 0.4 })] },
  // ---- being hit ----
  flinchA: { lead: 1, free: 0.42, end: 0.42, lunge: [0, 0.16, -2.2], keys: [
    k(0.05, [-0.5, 1.2, 0.2], [-0.55, 0.62, 0.36], { yaw: 0.62, drop: 0.1, pitch: -0.34 }), k(0.18, [-0.46, 1.16, 0.24], [-0.4, 0.7, 0.4], { yaw: 0.5, drop: 0.22, pitch: -0.12 }), k(0.42, [-0.24, 1.32, 0.36], [0.6, 0.66, 0.26], { yaw: 0.18, drop: 0.18, pitch: 0.06 })] },
  flinchB: { lead: -1, free: 0.42, end: 0.42, lunge: [0, 0.16, -2.2], keys: [
    k(0.05, [-0.34, 1.02, 0.3], [-0.2, 0.5, 0.8], { yaw: -0.55, drop: 0.24, pitch: 0.56 }), k(0.18, [-0.36, 1.06, 0.3], [-0.1, 0.6, 0.72], { yaw: -0.42, drop: 0.28, pitch: 0.42 }), k(0.42, [-0.22, 1.32, 0.36], [0.6, 0.66, 0.26], { yaw: 0.14, drop: 0.18, pitch: 0.08 })] },
  reel: { lead: 1, free: 0.8, end: 0.8, lunge: [0, 0.4, -4.6], keys: [ // his guard is thrown wide open
    k(0.07, [-0.62, 1.5, -0.06], [-0.7, 0.6, -0.4], { yaw: -0.9, pitch: -0.42 }), k(0.3, [-0.62, 1.34, -0.1], [-0.8, 0.3, -0.5], { yaw: -0.7, drop: 0.3, pitch: -0.16 }), k(0.8, [-0.22, 1.32, 0.36], [0.6, 0.66, 0.26], { yaw: 0.14, drop: 0.2, pitch: 0.06 })] },
  fall: { lead: 1, free: 1.6, end: 1.6, lunge: [0, 0.5, -7], keys: [ // off his feet, onto his back, and up over one knee
    k(0.07, [-0.5, 1.4, 0.1], [-0.6, 0.6, 0.3], { yaw: 0.3, drop: 0.06, pitch: -0.45 }), k(0.24, [-0.66, 1.3, 0], [-0.86, 0.3, 0.2], { pitch: -0.2, hop: 0.3, flip: -0.8 }),
    k(0.44, [-0.66, 1.1, 0.02], [-0.95, 0.1, 0.1], { pitch: 0.05, hop: -0.8, flip: -1.5 }), k(0.95, [-0.66, 1.1, 0.02], [-0.95, 0.1, 0.1], { pitch: 0.05, hop: -0.8, flip: -1.5 }),
    k(1.25, [-0.5, 1.0, 0.1], [-0.8, 0.1, 0.4], { pitch: 0.7, hop: -0.1, flip: -0.2, kneel: 0.8 }), k(1.6, [-0.22, 1.32, 0.36], [0.6, 0.66, 0.26], { yaw: 0.14, drop: 0.2, pitch: 0.08 })] },
  defeat: { lead: 1, free: Infinity, end: Infinity, lunge: [0, 0.6, -6], keys: [
    k(0.1, [-0.5, 1.4, 0.1], [-0.6, 0.6, 0.3], { yaw: 0.4, pitch: -0.5 }), k(0.36, [-0.66, 1.3, 0], [-0.86, 0.3, 0.2], { pitch: -0.2, hop: 0.45, flip: -0.8 }),
    k(0.66, [-0.7, 1.08, 0.02], [-0.95, 0.1, 0.1], { pitch: 0.08, hop: -0.8, flip: -1.5 }), k(9, [-0.7, 1.08, 0.02], [-0.95, 0.1, 0.1], { pitch: 0.08, hop: -0.8, flip: -1.5 })] },
  // Blade up to the sky for the winner.
  triumph: { lead: 1, free: Infinity, end: Infinity, keys: [
    k(0.35, [-0.4, 1.1, 0.3], [-0.5, -0.4, 0.7], { yaw: -0.3, drop: 0.1, pitch: 0.1 }), k(0.75, [-0.3, 1.86, 0.1], [-0.12, 0.98, 0.05], { yaw: -0.1, pitch: -0.12 }), k(9, [-0.3, 1.86, 0.1], [-0.1, 0.99, 0.03], { yaw: -0.1, pitch: -0.1 })] },
  // ---- defence ----
  // High guard: blade across the face. Low guard: point to the ground. Both last as long as the button is held.
  guard: { lead: -1, free: Infinity, end: Infinity, events: [[0.05, 'guard']], keys: [
    k(0.09, [-0.2, 1.42, 0.38], [0.84, 0.5, 0.2], { yaw: 0.16, drop: 0.17, pitch: 0.06, two: 0.4 }), k(9, [-0.2, 1.4, 0.37], [0.84, 0.5, 0.18], { yaw: 0.16, drop: 0.17, pitch: 0.06, two: 0.4 })] },
  guardLow: { lead: -1, free: Infinity, end: Infinity, events: [[0.05, 'guard']], keys: [
    k(0.1, [-0.24, 1.1, 0.36], [0.62, -0.74, 0.26], { yaw: 0.2, drop: 0.4, pitch: 0.2, two: 0.3 }), k(9, [-0.24, 1.09, 0.35], [0.62, -0.74, 0.24], { yaw: 0.2, drop: 0.4, pitch: 0.2, two: 0.3 })] },
  // A tap instead of a hold: knocks the other blade away at the last moment.
  parry: { lead: 1, free: 0.2, end: 0.55, events: [[0.075, 'parry']], keys: [
    k(0.04, [0.04, 1.3, 0.4], [0.7, 0.6, 0.38], { yaw: 0.35, drop: 0.14, pitch: 0.06 }),
    k(0.09, [-0.36, 1.5, 0.4], [-0.1, 0.94, 0.34], { yaw: -0.42, drop: 0.16, pitch: 0.02 }),
    k(0.18, [-0.46, 1.52, 0.26], [-0.42, 0.88, 0.2], { yaw: -0.56, drop: 0.16, pitch: 0 }),
    k(0.55, [-0.42, 1.46, 0.28], [-0.3, 0.9, 0.3], { yaw: -0.44, drop: 0.14, pitch: 0.02 })] },
  riposte: { lead: -1, lunge: [0.12, 0.26, 9], free: 0.4, end: 0.82, events: [[0.05, 'parry'], [0.19, 'cut']], keys: [
    k(0.07, [0.22, 1.42, 0.34], [0.5, 0.82, 0.2], { yaw: 0.6, drop: 0.2, pitch: 0.06 }),
    k(0.13, [0.24, 1.26, 0.14], [0.8, 0.1, -0.55], { yaw: 0.85, drop: 0.24, pitch: 0.16 }),
    k(0.18, [-0.06, 1.26, 0.52], [0.1, 0.04, 1], { yaw: 0.1, drop: 0.28, pitch: 0.18 }),
    k(0.22, [-0.52, 1.3, 0.24], [-0.95, 0.14, 0.2], { yaw: -0.76, drop: 0.32, pitch: 0.14 }),
    k(0.82, [-0.52, 1.34, 0.04], [-0.8, 0.26, -0.5], { yaw: -0.84, drop: 0.26, pitch: 0.12 })] },
  // After the last cut he stays on guard for a breath, all by himself.
  wary: { lead: -1, free: 0, end: 0.85, keys: [
    k(0.24, [-0.18, 1.38, 0.38], [0.8, 0.54, 0.24], { yaw: 0.14, drop: 0.18, pitch: 0.06, two: 0.4 }), k(0.85, [-0.18, 1.37, 0.37], [0.8, 0.54, 0.22], { yaw: 0.14, drop: 0.15, pitch: 0.05, two: 0.4 })] },
  // Blade tucked behind the arm while he rolls.
  tuck: { lead: -1, free: 0.42, end: 0.62, keys: [
    k(0.1, [-0.3, 1.04, 0.16], [-0.1, -0.35, -0.93], { yaw: -0.1 }), k(0.45, [-0.3, 1.04, 0.16], [-0.1, -0.35, -0.93], { yaw: -0.1 }), k(0.62, [-0.3, 1.1, 0.24], [0, 0.3, 0.95], { drop: 0.2, pitch: 0.1 })] },
  // Up, over, and down like a falling star.
  skyfall: { lead: 1, lunge: [0.2, 0.84, 7.5], free: 1.15, end: 1.7, events: [[0.22, 'leap'], [0.5, 'float'], [0.86, 'quake']], keys: [
    k(0.15, [-0.34, 1.0, -0.06], [-0.35, -0.35, -0.87], { yaw: -0.4, drop: 0.5, pitch: 0.5, two: 0.5 }),
    k(0.25, [-0.12, 1.66, 0.2], [-0.1, 0.85, -0.4], { yaw: -0.15, drop: 0, pitch: -0.2, two: 1, hop: 0.9 }),
    k(0.38, [-0.05, 1.7, 0.1], [0, 0.5, -0.86], { yaw: 0, drop: 0.16, pitch: 0.2, two: 1, hop: 2.1, flip: 1.6 }),
    k(0.54, [-0.05, 1.72, 0.04], [0, 0.35, -0.94], { yaw: 0, drop: 0.16, pitch: 0.2, two: 1, hop: 2.7, flip: 4.6 }),
    k(0.66, [-0.05, 1.82, -0.02], [0, 0.3, -0.95], { yaw: 0, drop: 0.02, pitch: -0.26, two: 1, hop: 2.5, flip: TURN }),
    k(0.77, [-0.05, 1.8, 0.1], [0, 0.6, -0.8], { yaw: 0, drop: 0.04, pitch: -0.14, two: 1, hop: 1.5, flip: TURN }),
    k(0.82, [-0.05, 1.56, 0.44], [0, 0.6, 0.8], { yaw: 0, drop: 0.16, pitch: 0.2, two: 1, hop: 0.6, flip: TURN }),
    k(0.86, [-0.04, 0.94, 0.42], [0, -0.45, 0.89], { yaw: 0.02, drop: 0.48, pitch: 0.52, two: 1, flip: TURN }),
    k(1.0, [-0.03, 0.9, 0.38], [0.04, -0.52, 0.85], { yaw: 0.04, drop: 0.5, pitch: 0.54, two: 1, flip: TURN }),
    k(1.7, [-0.03, 0.98, 0.38], [0.05, -0.42, 0.9], { yaw: 0.05, drop: 0.38, pitch: 0.42, two: 1, flip: TURN })] },
  // A climbing spiral, then the whole sky comes down with it.
  dragon: { lead: 1, lunge: [0.16, 0.9, 4], free: 1.2, end: 1.75, events: [[0.22, 'cut'], [0.34, 'cut'], [0.46, 'cut'], [0.6, 'float'], [0.92, 'quake']], keys: [
    k(0.14, [0.27, 0.96, 0.18], [0.75, -0.5, -0.4], { yaw: 0.9, drop: 0.46, pitch: 0.4 }),
    k(0.22, [-0.34, 1.16, 0.44], [-0.75, -0.2, 0.62], { yaw: -0.1, drop: 0.1, pitch: 0.1, spin: -2.4, hop: 0.5 }),
    k(0.36, [-0.46, 1.34, 0.34], [-0.86, 0.15, 0.48], { yaw: -0.3, pitch: 0, spin: -6.6, hop: 1.5 }),
    k(0.5, [-0.42, 1.56, 0.26], [-0.76, 0.5, 0.4], { yaw: -0.3, pitch: -0.08, spin: -10.8, hop: 2.4 }),
    k(0.64, [-0.05, 1.82, 0.0], [0, 0.36, -0.93], { yaw: -0.05, drop: 0.04, pitch: -0.26, two: 1, spin: -2 * TURN, hop: 2.75 }),
    k(0.8, [-0.05, 1.82, 0.04], [0, 0.5, -0.86], { yaw: 0, drop: 0.04, pitch: -0.2, two: 1, spin: -2 * TURN, hop: 1.9 }),
    k(0.88, [-0.05, 1.56, 0.44], [0, 0.6, 0.8], { yaw: 0, drop: 0.16, pitch: 0.2, two: 1, spin: -2 * TURN, hop: 0.6 }),
    k(0.92, [-0.04, 0.94, 0.42], [0, -0.45, 0.89], { yaw: 0.02, drop: 0.48, pitch: 0.52, two: 1, spin: -2 * TURN }),
    k(1.08, [-0.03, 0.9, 0.38], [0.04, -0.52, 0.85], { yaw: 0.04, drop: 0.5, pitch: 0.54, two: 1, spin: -2 * TURN }),
    k(1.75, [-0.03, 0.98, 0.38], [0.05, -0.42, 0.9], { yaw: 0.05, drop: 0.38, pitch: 0.42, two: 1, spin: -2 * TURN })] },
  // Backwards over his own shadow, throwing a crescent moon on the way.
  moonflip: { lead: -1, lunge: [0.14, 0.7, -6.5], free: 0.9, end: 1.25, events: [[0.2, 'cut'], [0.24, 'moon'], [0.44, 'float']], keys: [
    k(0.13, [-0.34, 0.94, 0.14], [-0.35, -0.75, -0.2], { yaw: -0.4, drop: 0.46, pitch: 0.44 }),
    k(0.19, [-0.14, 1.2, 0.52], [-0.05, -0.1, 1], { yaw: -0.1, drop: 0.12, pitch: 0, hop: 0.35, flip: -0.25 }),
    k(0.25, [-0.08, 1.72, 0.3], [0.02, 0.98, 0.1], { yaw: 0.05, pitch: -0.2, hop: 1.1, flip: -1.1 }),
    k(0.4, [-0.3, 1.5, 0.2], [-0.5, 0.6, -0.5], { yaw: -0.1, drop: 0.14, pitch: 0.16, hop: 1.95, flip: -3.4 }),
    k(0.54, [-0.42, 1.3, 0.14], [-0.75, 0.3, -0.5], { yaw: -0.3, drop: 0.14, pitch: 0.16, hop: 1.6, flip: -5.4 }),
    k(0.68, [-0.48, 1.24, 0.06], [-0.85, 0.15, -0.45], { yaw: -0.5, drop: 0.1, pitch: 0.14, hop: 0.55, flip: -TURN }),
    k(0.76, [-0.5, 1.2, 0.02], [-0.85, 0.1, -0.5], { yaw: -0.65, drop: 0.46, pitch: 0.4, flip: -TURN }),
    k(1.25, [-0.5, 1.22, 0.02], [-0.85, 0.14, -0.5], { yaw: -0.7, drop: 0.32, pitch: 0.26, flip: -TURN })] },
  stormLeft: storm(1), stormRight: storm(-1),
  // From the air: he hangs for a heartbeat, then drops. The ground decides when it ends.
  comet: { lead: 1, free: Infinity, end: Infinity, events: [[0.02, 'float']], keys: [
    k(0.12, [-0.05, 1.82, -0.02], [0, 0.3, -0.95], { drop: 0.02, pitch: -0.3, two: 1 }), k(9, [-0.05, 1.82, 0.0], [0, 0.36, -0.93], { drop: 0.02, pitch: -0.24, two: 1 })] },
  impact: { lead: 1, free: 0.45, end: 0.95, events: [[0.03, 'quake']], keys: [
    k(0.035, [-0.04, 0.94, 0.42], [0, -0.45, 0.89], { drop: 0.48, pitch: 0.52, two: 1 }), k(0.15, [-0.03, 0.9, 0.38], [0.04, -0.52, 0.85], { drop: 0.5, pitch: 0.54, two: 1 }),
    k(0.95, [-0.03, 0.98, 0.38], [0.05, -0.42, 0.9], { drop: 0.36, pitch: 0.4, two: 1 })] },
  // Hold: he sinks, thumb on the guard, and waits. Release: gone. The cuts appear when the blade clicks home.
  coil: { lead: -1, free: Infinity, end: Infinity, reach: [0, 0.12], keys: [
    s(0.22, 0, { yaw: 0.7, drop: 0.36, pitch: 0.42 }), s(0.5, 0.03, { yaw: 0.82, drop: 0.4, pitch: 0.48, pull: 0.3 }), s(9, 0.03, { yaw: 0.82, drop: 0.4, pitch: 0.48, pull: 0.3 })] },
  flash: { lead: -1, lunge: [0, 0.11, 118], free: 0.6, end: 0.95, events: [[0.02, 'dash'], [0.05, 'cut']], keys: [
    k(0.03, [0.0, 1.2, 0.48], [0.7, 0, 0.7], { yaw: 0.3, drop: 0.34, pitch: 0.4, pull: 1 }),
    k(0.055, [-0.3, 1.26, 0.46], [-0.5, 0.05, 0.86], { yaw: -0.4, drop: 0.36, pitch: 0.36, pull: 1 }),
    k(0.09, [-0.55, 1.3, 0.1], [-0.92, 0.12, -0.3], { yaw: -0.85, drop: 0.38, pitch: 0.32, pull: 1 }),
    k(0.2, [-0.54, 1.3, 0.0], [-0.8, 0.12, -0.58], { yaw: -0.95, drop: 0.38, pitch: 0.32, pull: 0.8 }),
    k(0.95, [-0.54, 1.27, 0.02], [-0.82, 0.08, -0.55], { yaw: -0.88, drop: 0.32, pitch: 0.26, pull: 0.4 })] },
  flick: { lead: -1, free: 0, end: 0.8, keys: [
    k(0.24, [-0.12, 1.44, 0.38], [0.1, 0.84, 0.5], { yaw: 0.1, drop: 0.06 }),
    k(0.31, [-0.42, 1.2, 0.34], [-0.45, 0.0, 0.88], { yaw: -0.2, drop: 0.1 }),
    k(0.35, [-0.5, 1.02, 0.2], [-0.55, -0.66, 0.5], { yaw: -0.3, drop: 0.11 }),
    k(0.8, [-0.5, 1.03, 0.18], [-0.52, -0.68, 0.48], { yaw: -0.26, drop: 0.07 })] },
  sheathe: { lead: -1, free: 0, end: 1.95, reach: [1.95, 1.75], events: [[1.66, 'click']], keys: [
    k(0.3, [-0.16, 1.24, 0.42], [0.45, 0.4, 0.78], { yaw: 0.1, drop: 0.05 }),
    k(0.5, [-0.06, 1.2, 0.5], [0.86, -0.1, 0.1], { yaw: 0.24, drop: 0.05, pull: 0.8 }),
    s(0.7, 0.44, { yaw: 0.32, drop: 0.05, pull: 1 }),
    s(1.35, 0.1, { yaw: 0.34, drop: 0.07, pull: 0.45 }),
    s(1.58, 0.07, { yaw: 0.32, drop: 0.07, pull: 0.3 }),
    s(1.66, 0, { yaw: 0.24, drop: 0.03 }),
    s(1.95, 0, { yaw: 0.02, drop: 0 })] },
};
const CALM = new Set(['flick', 'sheathe', 'wary', 'tuck']);
const HURT = new Set(['flinchA', 'flinchB', 'reel', 'fall', 'defeat']);
const NUMBERS = ['yaw', 'pitch', 'drop', 'two', 'pull', 'spin', 'hop', 'flip', 'kneel'];

export class Sword {
  move = null; t = 0; reach = 0; lunge = 0; lead = -1; out = 0;
  body = { yaw: 0, pitch: 0, drop: 0, two: 0, pull: 0, spin: 0, hop: 0, flip: 0, kneel: 0 }; hips = 0; events = []; slide = 0; turning = false;
  hand = V(); dir = V(0, -1, 0); edge = V(0, 0, 1);
  sayaMatrix = new THREE.Matrix4();
  ready = false; // ready: in a duel the blade never goes home
  #from = null; #queued = false;

  // scabbard: the mesh worn on the hip. The sword always exists; when put away it simply sits inside.
  constructor(scabbard, root, skin = surface, look = {}) {
    Object.assign(this, { scabbard, root });
    const kit = new Kit(), steel = { color: '#f3f4f6', id: ID.STEEL, solid: false };
    kit.add(bladeGeometry(), look.steel ? { ...steel, color: (x, y) => look.steel(clamp((y - GUARD) / BLADE)), emissive: 1.1 } : steel); // burning, or frozen
    kit.add(new THREE.CylinderGeometry(0.043, 0.043, 0.012, 20), { color: '#6b5334', id: ID.STEEL, pos: [0, GUARD, 0] });
    kit.add(new THREE.CylinderGeometry(0.018, 0.016, 0.03, 10), { color: '#c79a4a', id: ID.STEEL, pos: [0, GUARD + 0.02, 0] });
    for (let i = 0; i < 9; i++) kit.add(new THREE.CylinderGeometry(0.0175, 0.0175, 0.027, 8), { color: look.steel ? (i % 2 ? look.trim : look.wrap) : i % 2 ? '#d9d2c0' : '#2a2a33', id: ID.BODY, pos: [0, GUARD - 0.022 - i * 0.027, 0], scale: [0.85, 1, 1.15] });
    kit.add(new THREE.SphereGeometry(0.02, 8, 6), { color: '#8a6a3a', id: ID.STEEL, pos: [0, GUARD - 0.25, 0] });
    this.mesh = new THREE.Mesh(kit.build(), skin);
    this.mesh.frustumCulled = false; this.mesh.layers.enable(2);
    this.trail = new Trail();
  }

  get busy() { return !!this.move && !CALM.has(this.move); }
  get guarding() { return this.move === 'guard' || this.move === 'guardLow'; }
  get hurt() { return HURT.has(this.move); }
  get drawn() { return this.move !== null; }

  guard(on, low) {
    const want = low ? 'guardLow' : 'guard';
    if (on) { if (this.move !== want && (this.guarding || !this.busy)) this.#start(want); }
    else if (this.guarding) this.#start('wary');
  }
  // Struck: whatever he was doing ends here.
  suffer(name) { this.#start(name); }
  parry() { if (this.guarding || !this.busy) this.#start('parry'); }
  // Rolling ends any cut. A sword in its scabbard stays there.
  tuck() { this.#queued = false; if (this.move) this.#start('tuck'); }
  touchdown() { if (this.move === 'comet') this.#start('impact'); }
  coil() { if (!this.busy) this.#start('coil'); }
  release() { if (this.move === 'coil') this.#start(this.t > 0.3 ? 'flash' : 'draw'); } // a short press is just a fast draw

  // name: the move combos.js asked for. urgent: may replace a cut that has only just begun.
  attack(name, urgent) {
    if (name === 'coil') return void (this.#start('coil'));
    if (!this.busy || this.guarding || (urgent && (this.t < 0.34 || MOVES[this.move].free === Infinity))) this.#start(name); // a held pose never ends by itself
    else if (this.t > 0.1) this.#queued = name; // pressed during a cut: flows on from it
  }

  #start(name) {
    // The new move starts with the speed the old one had, not from a standstill. That is what makes them flow.
    const v = this.speed, from = { t: 0, hand: this.hand.clone(), dir: this.dir.clone(), ...this.body, spin: 0, flip: 0, v: v && { ...v, hand: v.hand.clone(), dir: v.dir.clone(), spin: 0, flip: 0 } }; // a full turn ends where it began
    // The hand is already on the grip when a draw interrupts sheathing.
    this.reachFrom = this.reach;
    this.#from = this.move ? from : null;
    this.move = name; this.t = 0; this.#queued = false; this.lead = MOVES[name].lead;
    this.said = 0; this.wasSpin = 0; this.events.push('start');
  }

  // Turns a key into real vectors. Scabbard keys follow the hip wherever it is right now.
  #solve(key) {
    if (key.saya === undefined) return { hand: V(...key.hand), dir: V(...key.dir).normalize(), home: 0 };
    const m = this.sayaMatrix, out = V(0, 0, 1).transformDirection(m);
    return { hand: V(0, 0, SAYA / 2 + GUARD + key.saya).applyMatrix4(m), dir: out.negate(), home: 1 };
  }

  // Smooth curve through the keys, with real timing: slow in, whip through, settle.
  #sample(t) {
    const keys = this.keys, n = keys.length;
    let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h), pre = keys[i - 1], post = keys[i + 2];
    const u2 = u * u, u3 = u2 * u, w = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
    const slope = (p, q, r, f) => (p && r ? (f(r) - f(p)) / (r.t - p.t) : 0) * h;
    const mix = (f) => w[0] * f(a) + w[1] * (a.v && !pre ? f(a.v) * Math.min(h, 0.09) : slope(pre, a, b, f)) + w[2] * f(b) + w[3] * slope(a, b, post, f);
    const vec = (name) => V(mix((q) => q[name].x), mix((q) => q[name].y), mix((q) => q[name].z));
    const out = { hand: vec('hand'), dir: vec('dir').normalize(), home: mix((q) => q.home ?? 0) };
    for (const name of NUMBERS) out[name] = mix((q) => q[name] ?? 0);
    return out;
  }

  // Call after the hips are placed. sink: how much lower the hips are than when standing.
  update(dt, resting) {
    this.lunge = this.slide = 0; this.turning = false;
    this.sayaMatrix.copy(this.root.matrixWorld).invert().multiply(this.scabbard.matrixWorld);
    if (!this.move && this.ready) this.#start('wary');
    if (!this.move) {
      Object.assign(this, this.#solve({ saya: 0 }));
      this.edge.set(0, 1, 0).transformDirection(this.sayaMatrix);
      this.reach = 0; this.hips = lerp(this.hips, 0, 1 - Math.exp(-dt * 10));
      for (const name of NUMBERS) this.body[name] = lerp(this.body[name], 0, 1 - Math.exp(-dt * 10));
      return;
    }
    this.t += dt;
    let m = MOVES[this.move];
    if (this.#queued && this.t >= m.free) { this.#start(this.#queued); m = MOVES[this.move]; }
    else if (this.t >= m.end) {
      if (this.busy) this.#start(this.#queued || 'wary');
      else if (this.move === 'wary' && this.ready) this.t = m.end;
      else if (this.move === 'wary' || this.move === 'tuck') this.#start('flick');
      else if (this.move === 'flick') this.#start('sheathe');
      else { this.move = null; return this.update(0, resting); }
      m = MOVES[this.move];
    }
    this.keys = [this.#from ?? { t: 0, saya: 0 }, ...m.keys].map((key) => (key.hand?.isVector3 ? key : { ...key, ...this.#solve(key) }));
    const now = this.#sample(this.t);
    // The edge leads: it faces wherever the blade is travelling, and turns up again near the scabbard.
    const turn = V().subVectors(now.dir, this.dir), speed0 = (now.spin - this.wasSpin) || 0;
    turn.x += speed0 * now.dir.z; turn.z -= speed0 * now.dir.x; this.wasSpin = now.spin; this.turning = Math.abs(speed0) > dt * 2 || Math.abs(now.flip) % TURN > 0.05; // the whole body may be turning too
    const speed = turn.length() / Math.max(dt, 1e-3);
    if (speed > 3 && now.home < 0.5) this.edge.lerp(turn.normalize(), Math.min(1, dt * 45));
    else if (now.home > 0.02) this.edge.lerp(turn.set(0, 1, 0).transformDirection(this.sayaMatrix), Math.min(1, dt * 30 * now.home));
    if (dt > 1e-4) { const k = 1 / dt, cap = (x, m) => clamp(x, -m, m); this.speed = { hand: V().subVectors(now.hand, this.hand).multiplyScalar(k).clampLength(0, 9), dir: V().subVectors(now.dir, this.dir).multiplyScalar(k).clampLength(0, 16) }; for (const name of NUMBERS) this.speed[name] = cap((now[name] - this.body[name]) * k, 9); }
    this.hand.copy(now.hand); this.dir.copy(now.dir);
    for (const [at, what] of m.events ?? []) if (this.t >= at && this.said < at) { this.said = at; this.events.push(what); }
    for (const name of NUMBERS) this.body[name] = now[name];
    this.hips = this.#sample(Math.min(this.t + 0.055, m.end)).yaw; // hips arrive first, the blade last
    this.reach = 1;
    if (!m.reach && !this.#from) this.reach = clamp(this.t / 0.08); // straight out of the scabbard
    if (m.reach) {
      const [a, b] = m.reach, r = clamp((this.t - a) / (b - a));
      this.reach = Math.max(r * r * (3 - 2 * r), this.move === 'draw' && this.#from ? this.reachFrom : 0);
    }
    const surge = ([a, b, v] = [0, 0, 0]) => (this.t > a && this.t < b ? Math.sin(Math.PI * (this.t - a) / (b - a)) * v : 0);
    this.lunge = surge(m.lunge); this.slide = surge(m.slide);
    if (m.path && dt > 0) { const [x0, z0] = m.path(this.t - dt), [x1, z1] = m.path(this.t); this.slide = (x1 - x0) / dt; this.lunge = (z1 - z0) / dt; }
  }

  // Puts the steel where the hand really ended up (arms have a limited reach).
  place(hand) {
    const y = this.dir, z = this.edge.addScaledVector(y, -this.edge.dot(y)), x = V().crossVectors(y, z);
    if (z.lengthSq() < 1e-6) z.set(y.y, -y.x, 0).addScaledVector(y, 0); // blade straight along its own edge: pick any side
    z.normalize(); x.crossVectors(y, z);
    this.mesh.position.copy(this.reach >= 1 ? hand : this.hand);
    this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
}

// A real katana section: thick spine, flat sides, one sharp edge, slanted point.
function bladeGeometry() {
  const N = 18, ring = [];
  for (let i = 0; i <= N; i++) {
    const q = i / N, y = GUARD + 0.012 + q * BLADE, tip = clamp((q - 0.93) / 0.07), c = bow(q);
    const w = lerp(0.034, 0.025, q), back = c - w * 0.45 + tip * w * 0.15, front = c + w * 0.55 - tip * tip * w * 0.7, th = lerp(0.0055, 0.004, q) * (1 - tip * 0.8);
    ring.push([[-th, y, back], [-th * 1.15, y, lerp(back, front, 0.35)], [0, y, front], [th * 1.15, y, lerp(back, front, 0.35)], [th, y, back]]);
  }
  const pos = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) {
    const a = ring[i][j], b = ring[i][(j + 1) % 5], c = ring[i + 1][j], d = ring[i + 1][(j + 1) % 5];
    pos.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// The scabbard, built along z with its mouth at +SAYA / 2.
export function scabbardGeometry(kit, length = SAYA, color = '#4a1614') {
  const N = 14;
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N, y0 = bow(a), y1 = bow(b);
    kit.add(new THREE.CylinderGeometry(0.021, 0.021, (length / N) * 1.04, 10), { color: i === N - 1 ? '#1b1512' : color, id: ID.BODY,
      pos: [0, (y0 + y1) / 2, ((a + b) / 2 - 0.5) * length], rot: [Math.PI / 2 - Math.atan2(y1 - y0, length / N), 0, 0], scale: [0.8, 1, 1.25] });
  }
  return kit;
}

// The light a fast blade leaves behind. Drawn over the text, as pure light.
class Trail {
  tint = { value: new THREE.Color(1, 0.42, 0.12) };
  #past = []; #life = 0.2;
  constructor() {
    const max = 160, g = new THREE.BufferGeometry(), index = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 6), 3); this.fade = new THREE.BufferAttribute(new Float32Array(max * 4), 2);
    for (let i = 0; i < max - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', this.pos); g.setAttribute('aFade', this.fade); g.setIndex(index);
    this.max = max;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uDepth: U.uDepth, uScreen: U.uScreen, uTime: U.uTime, uTint: this.tint }, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 aFade; varying vec2 vFade; void main(){ vFade = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uDepth; uniform vec2 uScreen; uniform float uTime; uniform vec3 uTint; varying vec2 vFade;
        float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
        void main(){
          if (texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z - .00002) discard;
          // A drawn crescent: white-hot at the edge, gold behind it, torn into brush streaks as it dies.
          float a = vFade.x, across = vFade.y, inner = 1. - a * .85;
          float lane = floor(across * 22.), streak = mix(1., step(1. - a * 1.5, h(lane)), smoothstep(.75, .2, a));
          float body = smoothstep(inner, 1., across), core = smoothstep(.8, .95, across) * smoothstep(1., .985, across);
          vec3 c = mix(uTint, mix(uTint, vec3(1.), .55), body) * body * .75 + vec3(1.) * core * 1.3;
          gl_FragColor = vec4(c * streak * smoothstep(0., .25, a), 1.);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  update(dt, mesh, cutting) {
    const past = this.#past, tip = mesh.localToWorld(V(0, GUARD + BLADE, 0)), base = mesh.localToWorld(V(0, GUARD + BLADE * 0.1, 0));
    for (const p of past) p.age += dt;
    while (past.length && past.at(-1).age > this.#life) past.pop();
    const speed = this.was ? tip.distanceTo(this.was) / Math.max(dt, 1e-3) : 0; this.was = tip;
    if (cutting && speed > 5) past.unshift({ tip, base, age: 0 });
    this.mesh.visible = past.length > 1;
    if (!this.mesh.visible) return;
    // Few frames pass during a cut, so the arc between them is rounded in. Centripetal: no corners, however uneven the steps are.
    const round = (k) => new THREE.CatmullRomCurve3(past.map((p) => p[k]), false, 'centripetal'), tips = round('tip'), bases = round('base'), long = BLADE * 0.9;
    let n = 0; const steps = 8, at = (i) => past[clamp(i, 0, past.length - 1)];
    for (let i = 0; i < past.length - 1; i++) for (let j = 0; j < steps && n < this.max; j++, n++) {
      const u = j / steps, f = 1 - lerp(at(i).age, at(i + 1).age, u) / this.#life;
      const w = (i + u) / (past.length - 1), b = bases.getPoint(w), a = tips.getPoint(w).sub(b).setLength(long).add(b); // a blade never gets shorter
      this.pos.setXYZ(n * 2, a.x, a.y, a.z); this.pos.setXYZ(n * 2 + 1, b.x, b.y, b.z);
      this.fade.setXY(n * 2, Math.max(f, 0), 1); this.fade.setXY(n * 2 + 1, Math.max(f, 0), 0);
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.pos.needsUpdate = this.fade.needsUpdate = true;
  }
}
