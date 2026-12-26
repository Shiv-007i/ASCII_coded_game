import { emberSteel, frostSteel, halfMask } from './dress.js';
import { emberCloak, emberCoat, emberHat, emberLegs, emberSleeve, frostCloak, frostCoat, frostHat, frostLegs, frostSleeve } from './patterns.js';

// The two fighters. Same body, same moves, same strength: only the clothes, the blade and the aura differ. dress.js sews what is named here.
// aura: the colour of everything that belongs to a fighter, on the screen and on the phone.
export const LOOKS = [
  { name: 'Kage', kanji: '影', title: 'The ember blade', aura: '#ff4d1f', seed: 17, model: '/engine/kage.glb', hat: true, cut: true, element: 'ember',
    robe: '#1d1920', under: '#0c0a0e', hakama: '#17141b', skin: '#3a2420', neck: '#0f0c10', hair: '#0b090d', hairLight: '#2a2028', maskColor: '#0d0b10', glow: '#ff7a1c',
    red: '#c4170d', deep: '#8a0f0a', trim: '#d3341a', sash: '#c21f10', sashDark: '#7c100b', plate: '#23191c', metal: '#b9632a', wrap: '#141116', wrapLight: '#3a2a2c', sock: '#120f14', sandal: '#4a241a', glove: '#17131a',
    cloak: '#1a151b', straw: '#1f191d', hatUnder: '#120d10', knob: '#d8351a', saya: '#1b1013',
    back: emberCloak, legs: emberLegs, sleeves: emberSleeve, coats: emberCoat, tail: emberCoat, paper: emberHat, steel: emberSteel, mask: () => halfMask(LOOKS[0]) },
  { name: 'Yuki', kanji: '雪', title: 'The frost blade', aura: '#2f9bff', seed: 41, model: '/engine/yuki.glb', hat: true, cut: true, element: 'frost',
    robe: '#9fb0d0', under: '#1a2340', hakama: '#1c2547', skin: '#d9c4c0', neck: '#141b33', hair: '#bcc9e4', hairLight: '#b9c8e4', maskColor: '#151a30', glow: '#7fd4ff',
    red: '#4f86c9', deep: '#335f9f', trim: '#5b93d6', sash: '#4d80c2', sashDark: '#2c5390', plate: '#8fa6cc', metal: '#c3d2f0', wrap: '#1b2340', wrapLight: '#93a6cc', sock: '#1a2140', sandal: '#2a3558', glove: '#d9c4c0',
    cloak: '#a3b4d6', straw: '#b4c3e0', hatUnder: '#33456e', knob: '#4d86cf', saya: '#1d2a52', mane: '#b9c6e2',
    back: frostCloak, legs: frostLegs, sleeves: frostSleeve, coats: frostCoat, tail: frostCoat, paper: frostHat, steel: frostSteel, mask: () => halfMask(LOOKS[1]) },
];
