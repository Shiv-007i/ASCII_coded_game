import * as THREE from 'three';
import { cloudCloth, craneCloth, dragonCloth, hatPaper, snowCloth, starCloth, waveCloth } from './fabric.js';
import { warFace, warHelm } from './frost.js';
import { ID, Kit } from './kit.js';

// The two fighters. Same body, same moves, same strength: only the clothes, the mask and the aura differ.
// aura: the colour of everything that belongs to a fighter, on the screen and on the phone.
export const LOOKS = [
  { name: 'Kage', kanji: '影', title: 'The ember blade', aura: '#ff4d1f', mask: oniMask, hat: true,
    robe: '#46548a', under: '#8f8a80', hakama: '#5b5672', skin: '#c08a68', red: '#e0170f', deep: '#b8120c', wrap: '#2c2a30', sock: '#d8d2c4', cloak: '#2c3660', straw: '#c79d5c', saya: '#4a1614',
    back: dragonCloth, legs: waveCloth, sleeves: cloudCloth, paper: hatPaper },
  { name: 'Yuki', kanji: '雪', title: 'The frost blade', aura: '#2f9bff', mask: warFace, hat: false, helm: warHelm,
    robe: '#1c2750', under: '#0d1326', hakama: '#222d5a', skin: '#141c36', red: '#2a8cff', deep: '#1560d8', wrap: '#141c36', sock: '#1a2446', cloak: '#141d40', straw: '#6f7c96', saya: '#101a38', hair: '#8b9ac6', slim: 0.84, armoured: true, // plates instead of wide sleeves, coat tails and wound scarf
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
