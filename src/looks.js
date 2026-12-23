import * as THREE from 'three';
import { cloudCloth, craneCloth, dragonCloth, hatPaper, snowCloth, starCloth, waveCloth } from './fabric.js';
import { ID, Kit } from './kit.js';

// The two fighters. Same body, same moves, same strength: only the clothes, the mask and the aura differ.
// aura: the colour of everything that belongs to a fighter, on the screen and on the phone.
export const LOOKS = [
  { name: 'Kage', kanji: '影', title: 'The ember blade', aura: '#ff4d1f', mask: oniMask, hat: true,
    robe: '#46548a', under: '#8f8a80', hakama: '#5b5672', skin: '#c08a68', red: '#e0170f', deep: '#b8120c', wrap: '#2c2a30', sock: '#d8d2c4', cloak: '#2c3660', straw: '#c79d5c', saya: '#4a1614',
    back: dragonCloth, legs: waveCloth, sleeves: cloudCloth, paper: hatPaper },
  { name: 'Yuki', kanji: '雪', title: 'The frost blade', aura: '#2f9bff', mask: foxMask, hat: false,
    robe: '#a9b8d8', under: '#4a5674', hakama: '#c0cce4', skin: '#d9b39a', red: '#1c62e8', deep: '#1246b0', wrap: '#39466a', sock: '#c9d1e0', cloak: '#d5def0', straw: '#6f7c96', saya: '#1b2c5a', hair: '#eef3fb',
    back: craneCloth, legs: starCloth, sleeves: snowCloth },
];

// An oni of black lacquer and gold: heavy brows, burning eyes, fangs. Black, so it stands out from the scarf.
function oniMask() {
  const kit = new Kit(), id = ID.BODY, red = '#1c1f2e', gold = '#f0b23e', dark = '#a3150e', bone = '#fff2d2';
  const add = (g, color, pos, rot = [0, 0, 0], scale = 1, emissive = 0) => kit.add(g, { color, id, pos, rot, scale, emissive });
  add(new THREE.SphereGeometry(0.112, 24, 18, 0.25, Math.PI - 0.5, 0.75, 1.75), red, [0, 0.09, 0.012], [0, 0, 0], [0.95, 1.14, 1.1]);
  add(new THREE.SphereGeometry(0.05, 14, 10), red, [0, 0.012, 0.066], [0, 0, 0], [1.05, 0.8, 1]); // chin
  add(new THREE.ConeGeometry(0.02, 0.06, 5), '#2b3047', [0, 0.092, 0.132], [-0.5, 0.6, 0]);
  add(new THREE.SphereGeometry(0.013, 8, 6), '#2b3047', [0, 0.07, 0.14], [0, 0, 0], [1.7, 0.8, 1]);
  add(new THREE.BoxGeometry(0.086, 0.034, 0.02), dark, [0, 0.035, 0.112], [0.12, 0, 0]); // open mouth
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.0095, 0.011, 0.008), gold, [(i - 2.5) * 0.0118, 0.044, 0.1225]);
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.0125, 0.05, 4, 8), gold, [s * 0.038, 0.142, 0.112], [0, s * 0.35, s * 1.18]);  // brow
    add(new THREE.CapsuleGeometry(0.006, 0.044, 3, 6), '#e0301c', [s * 0.04, 0.153, 0.114], [0, s * 0.35, s * 1.15]);
    add(new THREE.SphereGeometry(0.02, 10, 8), '#050507', [s * 0.036, 0.117, 0.107], [0, 0, s * 0.3], [1.15, 0.62, 0.6]);
    add(new THREE.SphereGeometry(0.0095, 8, 6), '#ff9a1f', [s * 0.035, 0.117, 0.1185], [0, 0, s * 0.3], [1.45, 0.7, 0.7], 2.4);  // eyes
    add(new THREE.SphereGeometry(0.024, 12, 8), '#2b3047', [s * 0.052, 0.073, 0.098], [0, 0, 0], [1, 0.85, 0.8]);
    add(new THREE.ConeGeometry(0.0065, 0.036, 6), bone, [s * 0.031, 0.056, 0.124], [0.15, 0, s * 0.18]);                 // lower fangs, pointing up
    add(new THREE.ConeGeometry(0.005, 0.024, 6), bone, [s * 0.019, 0.031, 0.126], [Math.PI, 0, 0]);
    add(new THREE.ConeGeometry(0.013, 0.075, 8), gold, [s * 0.062, 0.178, 0.088], [0.75, 0, s * -0.35]);                 // small horns
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.0055, 0.062, 5), '#f4efe4', [s * (0.05 + i * 0.01), 0.026 - i * 0.012, 0.103 - i * 0.008], [0.4, 0, s * (2.0 + i * 0.25)]);
  }
  return kit;
}

// A white fox: long snout, tall ears, blue brush marks, narrow cold eyes.
function foxMask() {
  const kit = new Kit(), id = ID.BODY, white = '#f6f8fc', blue = '#1c62e8', pale = '#bcd2f5', dark = '#101626';
  const add = (g, color, pos, rot = [0, 0, 0], scale = 1, emissive = 0) => kit.add(g, { color, id, pos, rot, scale, emissive });
  add(new THREE.SphereGeometry(0.113, 24, 18, 0.25, Math.PI - 0.5, 0.6, 1.9), white, [0, 0.092, 0.012], [0, 0, 0], [0.95, 1.12, 1.1]);
  add(new THREE.ConeGeometry(0.05, 0.13, 18), white, [0, 0.058, 0.15], [Math.PI / 2 + 0.12, 0, 0], [1, 1, 0.8]); // snout
  add(new THREE.SphereGeometry(0.015, 10, 8), dark, [0, 0.053, 0.214]);
  add(new THREE.BoxGeometry(0.003, 0.02, 0.05), blue, [0, 0.03, 0.18]);
  add(new THREE.OctahedronGeometry(0.017), blue, [0, 0.176, 0.112], [0.2, 0, 0], [0.7, 1.5, 0.5], 1.2); // mark on the forehead
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.036, 0.135, 4), white, [s * 0.068, 0.238, 0.035], [-0.12, s * 0.5, s * -0.24], [1, 1, 0.5]); // ears
    add(new THREE.ConeGeometry(0.02, 0.09, 4), blue, [s * 0.068, 0.23, 0.05], [-0.12, s * 0.5, s * -0.24], [1, 1, 0.5]);
    add(new THREE.CapsuleGeometry(0.0085, 0.044, 3, 8), dark, [s * 0.044, 0.122, 0.112], [0, s * 0.4, s * 1.95], [1, 1, 0.7]);
    add(new THREE.CapsuleGeometry(0.0045, 0.028, 3, 6), '#7fe0ff', [s * 0.043, 0.122, 0.1185], [0, s * 0.4, s * 1.95], 1, 3); // eyes
    add(new THREE.CapsuleGeometry(0.0055, 0.04, 3, 6), blue, [s * 0.05, 0.152, 0.102], [0, s * 0.4, s * 2.05]);
    for (let i = 0; i < 3; i++) add(new THREE.CapsuleGeometry(0.0035, 0.034 - i * 0.006, 3, 6), blue, [s * (0.066 + i * 0.004), 0.082 - i * 0.017, 0.1 - i * 0.004], [0, s * 0.7, s * (1.35 - i * 0.14)]);
    add(new THREE.CapsuleGeometry(0.006, 0.1, 3, 6), pale, [s * 0.1, -0.02, 0.04], [0, 0, s * 0.12]); // cords
  }
  return kit;
}

// In place of a hat: a dark helm with a great silver crescent, and white hair falling from under it.
export function moonHelm() {
  const kit = new Kit(), id = ID.BODY, dark = '#1a2442', silver = '#dfe9fa', add = (g, color, pos, rot = [0, 0, 0], scale = 1, emissive = 0) => kit.add(g, { color, id, pos, rot, scale, emissive });
  add(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark, [0, 0.0, -0.012], [0, 0, 0], [1, 0.95, 1.08]);
  for (let i = 0; i < 10; i++) add(new THREE.TorusGeometry(0.129, 0.0028, 4, 16, Math.PI), silver, [0, 0, -0.012], [0, (i / 10) * Math.PI, 0], [1, 0.96, 1.05]);
  add(new THREE.TorusGeometry(0.133, 0.009, 6, 28), silver, [0, 0.002, -0.012], [Math.PI / 2, 0, 0], [1, 1.08, 1]);
  for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.137 + i * 0.017, 0.152 + i * 0.019, 0.03, 26, 1, true, 0.85, Math.PI * 2 - 1.7), i % 2 ? '#27386a' : dark, [0, -0.02 - i * 0.026, -0.016]); // neck guard, open at the face
  const moon = new THREE.Shape(); moon.absarc(0, 0, 0.23, Math.PI * 1.06, Math.PI * 1.94, false); moon.absarc(0, 0.062, 0.215, Math.PI * 1.9, Math.PI * 1.1, true);
  add(new THREE.ExtrudeGeometry(moon, { depth: 0.008, bevelEnabled: false, curveSegments: 26 }), silver, [0, 0.27, 0.118], [-0.16, 0, 0], 1, 0.9);
  add(new THREE.SphereGeometry(0.02, 10, 8), '#2f9bff', [0, 0.052, 0.13], [0, 0, 0], 1, 2);
  for (let i = 0; i < 9; i++) { const a = Math.PI + (i - 4) * 0.3; add(new THREE.CapsuleGeometry(0.02, 0.3 + (i % 3) * 0.05, 3, 7), i % 2 ? '#f4f7fd' : '#d3def2', [Math.sin(a) * 0.115, -0.22, Math.cos(a) * 0.115 - 0.02], [0.14 * Math.cos(a) * -1, 0, Math.sin(a) * -0.16]); }
  return kit;
}
