import * as THREE from 'three';

// Blades that burn, and blades that freeze: dark at the hilt, bright at the tip.
const emberSteel = (q) => (q < 0.55 ? new THREE.Color('#2a1a20').lerp(new THREE.Color('#d8300f'), q / 0.55) : new THREE.Color('#d8300f').lerp(new THREE.Color('#ffc24a'), (q - 0.55) / 0.45));
const frostSteel = (q) => (q < 0.5 ? new THREE.Color('#22365e').lerp(new THREE.Color('#3f8fe0'), q / 0.5) : new THREE.Color('#3f8fe0').lerp(new THREE.Color('#e8f8ff'), (q - 0.5) / 0.5));

// The two fighters. Same moves, same strength: only the body, the blade and the aura differ.
// aura: the colour of everything that belongs to a fighter, on the screen and on the phone. glow: his eyes. trim, wrap: the grip of his sword.
export const LOOKS = [
  { name: 'Kage', kanji: '影', title: 'The ember blade', aura: '#ff4d1f', element: 'ember', model: '/engine/kage.glb', glow: '#ff7a1c', steel: emberSteel, trim: '#d3341a', wrap: '#141116' },
  { name: 'Yuki', kanji: '雪', title: 'The frost blade', aura: '#2f9bff', element: 'frost', model: '/engine/yuki.glb', glow: '#7fd4ff', steel: frostSteel, trim: '#5b93d6', wrap: '#1b2340' },
];
