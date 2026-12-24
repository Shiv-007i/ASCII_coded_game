import * as THREE from 'three';
import { ID, Kit, rng } from '../kit.js';
import { LOOKS } from '../looks.js';
import { FOLK } from './folk.js';

// Part one: the road, three crows, the street, supper, the Frost, and again.
// Every scene can be started on its own, because the game may be continued there.
const PI = Math.PI;
const VILLAGE = [[1, 90, 1, 28, 7.4], [8, 40, 19, 40, 6.4], [0, 30, 0, 8, 6], [0, -9, 0, -9, 17.5]], TO_BELL = [[0, -22, -1, -34, 5], [-1, -34, -11, -38, 5], [-11, -38, -17, -41, 8]];
const HOME = ['I can\'t leave the village. Not by myself. Not yet.', 'Behind the bamboo there is only mist.', 'Not that way. They would notice I am gone.'];

function ladder() { const k = new Kit(), o = { color: '#8a6238', id: ID.WOOD }; for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.06, 3.1, 0.06), { ...o, pos: [s * 0.24, 1.5, 0], rot: [0.16, 0, 0] }); for (let i = 0; i < 8; i++) k.add(new THREE.BoxGeometry(0.5, 0.045, 0.06), { ...o, pos: [0, 0.3 + i * 0.36, -0.2 + i * 0.058] }); return k; }
function lanterns(n) { const k = new Kit(); k.add(new THREE.CylinderGeometry(0.012, 0.012, 3.4, 5), { color: '#c4ab72', id: ID.WOOD, pos: [0, 2.75, 0.42], rot: [0, 0, PI / 2] }); for (let i = 0; i < n; i++) { const x = -1.35 + i * 0.54; k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 10), { color: i === n - 1 ? '#efe6d6' : '#ffcf8a', id: ID.LIGHT, emissive: i === n - 1 ? 0.12 : 0.7, pos: [x, 2.5, 0.42] }); for (const y of [2.31, 2.69]) k.add(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 10), { color: '#2a1d18', id: ID.WOOD, pos: [x, y, 0.42] }); } return k; }
function bundle() { const k = new Kit(); k.add(new THREE.BoxGeometry(0.62, 0.34, 0.36), { color: '#6b5a46', id: ID.WOOD, pos: [0, 0.18, 0] }); for (const x of [-0.18, 0.18]) k.add(new THREE.BoxGeometry(0.04, 0.37, 0.39), { color: '#b8321f', id: ID.WOOD, pos: [x, 0.18, 0] }); k.add(new THREE.SphereGeometry(0.07, 8, 6), { color: '#b8321f', id: ID.WOOD, pos: [0, 0.38, 0] }); return k; }
// The mountain that has been falling for ten years.
export function mountain() {
  const g = new THREE.IcosahedronGeometry(1, 13), p = g.attributes.position, v = new THREE.Vector3(), n = (a, b, c) => Math.sin(a * 3.1 + b * 1.7) * Math.cos(c * 2.9 - a) + 0.5 * Math.sin(b * 7.3 + c * 5.1) + 0.3 * Math.sin(a * 15 + c * 13) * Math.cos(b * 11) + 0.16 * Math.sin(a * 31 + b * 27) + 0.1 * Math.sin(c * 47 - a * 39);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const r = 1 + 0.16 * n(v.x, v.y, v.z); p.setXYZ(i, v.x * r * 95, v.y * r * 46 * (v.y < 0 ? 0.75 : 1), v.z * r * 62); }
  g.computeVertexNormals(); return new Kit().add(g, { id: ID.BODY, emissive: -1, color: (x, y) => new THREE.Color('#7d7690').lerp(new THREE.Color('#4a4460'), Math.min(1, Math.max(0, 0.5 - y / 60))).multiplyScalar(0.75 + 0.5 * Math.abs(Math.sin(x * 0.21 + y * 0.5))) });
}

async function road(s) {
  s.dropProps(); s.clearPeople(); s.brawl.clear(); s.mist = 0; s.weather(1); s.zones = [[3, 119, 0, 100, 5.5], [0, 100, 1, 80, 5.5], [-4, 107, -1, 104, 6]]; s.edges = ['Nothing but snow that way.', 'The road only goes on.']; s.music('road');
  s.hero(3, 118, PI + 0.1); s.hold(); s.prop(bundle(), 0.6, s.solid.floor(0.6, 104.8, 3, true), 104.8, 0.4);
  s.cut({ eye: [-3.3, 1.55, 100.9], look: [0.4, 2.0, 108], fov: 40, drift: [0.06, 0.02, 0.05] });
  await s.talk.clear(2.4); await s.note('Winter. A pass in the mountains.'); s.cut({ eye: [5.2, 1.75, 113.2], look: [2.6, 2.1, 118], fov: 40, drift: [-0.1, 0, -0.05] }); await s.wait(1.2);
  await s.use(-0.7, 104.1, 'Put down the cup', { r: 2.3, goal: 'Walk to the grave' });
  s.hero(0.2, 104.3, Math.atan2(-1.8, -0.8)); s.samurai.resting = true; s.cut({ eye: [-1.7, 2.05, 107.6], look: [-0.7, 1.75, 104], fov: 40, drift: [0.07, -0.01, -0.03] }); await s.wait(1.6);
  await s.say('Kage', 'You said that on still evenings you could hear them laugh.', { still: true });
  await s.say('Kage', 'I told you that you were old, and that it was the wind.', { still: true });
  s.talk.murmur('...'); await s.wait(2.6); s.sound()?.laugh(); await s.wait(2.4);
  s.cut({ eye: [-1.5, 1.7, 102.9], look: [0.2, 1.85, 104.3], fov: 34 }); await s.say('Kage', '...I\'ll go and see.', { still: true });
  s.samurai.resting = false; s.dropProps(); s.melting = true;
  let looked = false; const hut = { x: -5.4, z: 107, r: 2.2, label: 'Look around', done: async () => { if (looked) return; looked = true; s.near.splice(s.near.indexOf(hut), 1); await s.note('One bed. A cold stove. Two cups on the table. One of them has never been used.'); await s.note('The wall is covered in small scratches, in groups of five. There are thousands.'); s.go('Walk into the mist'); } }; s.near.push(hut);
  await s.reach(1, 91, 5, 'Walk into the mist'); if (!looked) s.near.splice(s.near.indexOf(hut), 1); s.music('street'); s.talk.goal('');
  await s.until(() => s.samurai.position.z < 86.5); s.hold(); s.melting = false; s.mist = 0; s.weather(0);
  s.show.petals = 0.35; s.music('street'); await s.fly([[1, 3.2, 90], [1, 9, 82], [3, 19, 70], [6, 23, 52]], [[1, 3.2, 70], [1, 4, 60], [0, 4, 30], [0, 6, -30]], 9.5, { fov: 46, to: 58 }); await s.wait(0.4); s.show.petals = 0.08;
  await s.talk.card('影', 'Kage', 'The first circle: Three crows');
}

const crowSpots = [[-5.2, 80.6, PI], [-3.7, 80.2, PI + 0.5], [-6.8, 80.3, PI - 0.4]];
function crowScene(s) {
  s.dropProps(); s.clearPeople(); s.brawl.clear(); s.brawl.heal(); s.weather(0); s.zones = [[1, 88, 1, 79, 9]]; s.edges = ['Not while they are holding him.']; s.music('street');
  const ren = s.person('Ren', -5.3, 78.9, 0, 'sad'), crows = crowSpots.map(([x, z, yaw], i) => s.brawl.add({ x, z, yaw, name: ['First crow', 'Second crow', 'Third crow'][i], health: [40, 46, 52][i], skill: [0.2, 0.42, 0.6][i], wall: [0.1, 0.35, 0.45][i] })); s.prop(bundle(), -30, -9, 0);
  s.hero(1.2, 86, PI); s.hold(); return { ren, crows };
}
async function fight(s, crows) {
  const spots = crows.map((f) => [f.body.position.x, f.body.position.z]);
  for (;;) {
    s.go('Cut with □ (J) or △ (I)'); s.brawl.wake(crows[0]); s.player.combos.reset(); s.brawl.parried = s.brawl.blocked = 0;
    await s.until(() => crows[0].health <= 0 || s.brawl.hero.down);
    if (!s.brawl.hero.down) { s.talk.goal('Hold ○ (L) to guard. Tap it at the last moment to parry'); await s.wait(0.8); s.brawl.wake(crows[1]); await s.until(() => crows[1].health <= 0 || s.brawl.hero.down); }
    if (!s.brawl.hero.down) { s.talk.goal('✕ (K) with a direction rolls out of the way'); await s.wait(0.6); s.brawl.wake(crows[2]); await s.until(() => crows[2].health <= 0 || s.brawl.hero.down); }
    if (!s.brawl.hero.down) return;
    await s.wait(1.6); await s.talk.fade('#000', 0.8); s.brawl.heal(); s.hero(1.2, 84.5, PI);
    crows.forEach((f, i) => { f.health = f.most; f.awake = false; f.player.frozen = true; f.player.reset(); f.body.sword.ready = false; f.body.suffer('wary'); f.body.position.x = spots[i][0]; f.body.position.z = spots[i][1]; f.body.settle(); }); await s.talk.clear(0.6); s.talk.murmur('Again. Slower.');
  }
}

async function crows(s) {
  const { ren, crows: c } = crowScene(s); s.cut({ eye: [-1.4, 2.1, 83.6], look: [-5.3, 1.9, 79.2], fov: 40, drift: [-0.16, 0, -0.12] }); await s.talk.clear(0.8); await s.wait(1.8);
  await s.say('Ren', 'Let GO! That\'s my bell! It isn\'t even worth anything!', { still: true });
  s.cut({ eye: [-2.6, 1.8, 83.3], look: [-3.9, 2.45, 80.2], fov: 40, drift: [0.05, 0, 0] }); for (const f of c) { f.body.yaw = Math.atan2(1.2 - f.body.position.x, 86 - f.body.position.z); }
  await s.say('Crow', 'Walk on, straw hat. This is business.', { still: true, as: 'First crow' });
  await s.say('Ren', 'It is NOT business! It\'s three against one!');
  s.cut({ eye: [-2.6, 1.8, 83.3], look: [-3.9, 2.45, 80.2], fov: 34 }); await s.say('Crow', '...Now it\'s three against two.', { still: true, as: 'First crow' });
  s.cut({ eye: [2.4, 1.6, 83.4], look: [1.2, 2.35, 86], fov: 32, drift: [-0.04, 0, 0.03] }); await s.say('Kage', 'No.', { still: true });
  s.prop(bundle(), 0.4, s.solid.floor(0.4, 86.6, 3, true), 86.6, 0.3); await s.note('He puts the bundle down. Carefully, like something asleep.'); await s.say('Kage', 'One.', { still: true });
  await fight(s, c); ren.pose = 'cheer'; await s.wait(1.6);
  ren.pose = 'stand'; const p = s.samurai.position; s.hold(); await ren.walk([[p.x + (ren.position.x < p.x ? -1.5 : 1.5), p.z - 0.4]], 2.6); ren.face_(Math.atan2(p.x - ren.position.x, p.z - ren.position.z)); s.samurai.yaw = Math.atan2(ren.position.x - p.x, ren.position.z - p.z); s.partner = 'Ren'; await s.wait(0.5);
  await s.say('Ren', 'You didn\'t even take your hat off.'); await s.say('Kage', 'It wasn\'t a long fight.'); await s.say('Ren', 'I\'m Ren. What\'s your name?'); await s.wait(1.2);
  const a = await s.choose(['I don\'t use one.', 'What would you pick?']); await s.say('Kage', a ? 'What would you pick?' : 'I don\'t use one.');
  await s.say('Ren', 'Then I\'ll give you one. You always stand where the light isn\'t. Kage. Shadow.'); await s.say('Ren', 'It\'s good. I\'m good at names.'); await s.say('Ren', 'What\'s in the bundle?'); await s.say('Kage', 'Firewood.');
  await s.say('Ren', 'You look at it a lot, for firewood. (He is already walking.) Come on! It\'s Lantern Night!');
}

// The people of the street, each at their work.
function street(s) {
  s.dropProps(); s.brawl.clear(); s.weather(0); s.zones = VILLAGE.slice(0, 3); s.edges = HOME; s.music('street');
  s.person('Iwao', 4.3, 74.6, 0, 'guard'); s.person('Nami', -2.5, 65.8, PI / 2, 'hold'); s.person('O-Kiku', 5.0, 53.2, -PI / 2, 'pour'); s.person('Tetsu', -5.6, 50.9, PI / 2 + 0.6, 'hammer'); s.person('Daigo', 4.1, 45.4, -PI / 2, 'sweep');
  const setsu = s.person('Setsu', -2.62, 40.42, PI, 'write'); setsu.free = true; setsu.position.y = 2.22; s.prop(ladder(), -2.6, 1.0, 40.3, 0); s.prop(lanterns(6), -2.6, 1.0, 39.2, 0);
  s.person('Genzo', 13.2, 40, -PI / 2);
}
async function walk(s) {
  street(s); if (!s.folk.has('Ren')) s.person('Ren', 0.6, 80, PI); if (s.samurai.position.z > 90 || s.samurai.position.z < 77) s.hero(1.4, 82.5, PI); await s.talk.clear(0.6); const ren = s.folk.get('Ren'); s.go('Follow Ren');
  const meet = async (name, x, z, lines) => { await s.until(() => Math.hypot(s.samurai.position.x - x, s.samurai.position.z - z) < 4.6); s.partner = name; const f = s.folk.get(name), yaw = f.yaw; await lines(f); f.face_(yaw); s.go('Follow Ren'); };
  let way = s.lead('Ren', [[1.2, 78], [2.2, 74.8]], 2.4);
  await meet('Iwao', 2.2, 75.5, async () => { await s.say('Iwao', 'Halt. Coming in is allowed. Going out is... hm. (He thinks about it.) Coming in is allowed.'); await s.say('Ren', 'He used to be a soldier. Now he guards the gate. He\'s very good at it.'); });
  await way; way = s.lead('Ren', [[0.4, 70], [-0.6, 65]]);
  await meet('Nami', -1, 66, async (f) => { f.pose = 'stand'; await s.say('Nami', 'Mind the buckets, please. The pond is only a little thirsty today. It is nothing.'); await s.say('Nami', 'And please don\'t throw stones into it. It doesn\'t like to be looked at.'); });
  await way; way = s.lead('Ren', [[1.6, 59], [2.8, 54.2]]);
  await meet('O-Kiku', 3.4, 54, async () => { await s.say('O-Kiku', 'Two cups, always two! My husband only went to fetch water.'); await s.say('O-Kiku', 'Sit, sit. You look like a man who forgets to eat.'); await s.say('Kage', '...Thank you. Later.'); });
  await way; way = s.lead('Ren', [[0.6, 50.4]]);
  await meet('Tetsu', -1, 50.4, async (f) => { f.pose = 'stand'; f.face_(PI / 2); await s.say('Tetsu', 'Don\'t touch that. Don\'t touch that either. I\'m late with something, and I can\'t remember what.'); s.sound()?.anvil(2); await s.note('Her hammer slips and rings on the stones. Across the road, somebody has already picked it up.'); s.partner = 'Daigo'; await s.say('Daigo', 'Three thousand and some seeds, stranger, and tomorrow they\'ll all be up! I can feel it in my feet!'); await s.note('He hands the hammer back. Neither of them says anything. Ren rolls his eyes.'); f.pose = 'hammer'; });
  await way; way = s.lead('Ren', [[0.6, 45], [-1.2, 41.6]]);
  await meet('Setsu', -1.6, 42.2, async () => { await s.wait(0); }); await way; await ladderScene(s);
}
async function ladderScene(s) {
  const ren = s.folk.get('Ren'), setsu = s.folk.get('Setsu'); s.hold(); s.music('setsu'); s.partner = 'Setsu'; setsu.pose = 'write'; s.samurai.speed = 0;
  s.cut({ eye: [0.6, 2.2, 36.6], look: [-2.5, 3.2, 40.2], fov: 38, drift: [-0.05, 0.02, 0.05] }); await s.wait(2.6);
  await s.say('Ren', 'Setsu! Look what I found!'); setsu.pose = 'stand'; setsu.free = false; await setsu.walk([[-1.9, 40.9]], 1.4); const p = s.samurai.position; setsu.face_(Math.atan2(p.x - setsu.position.x, p.z - setsu.position.z)); s.samurai.yaw = Math.atan2(setsu.position.x - p.x, setsu.position.z - p.z);
  await s.say('Setsu', 'Ren! You\'re late, and you\'ve found a person.'); await s.say('Ren', 'This is Kage. I named him. Kage, this is Setsu. She dances at the shrine, and she\'s the best writer in the valley.'); await s.say('Setsu', 'Kage. Nice to meet you. (She tilts her head.) Have we met?');
  s.music(null); s.cut({ eye: [p.x + (setsu.position.x - p.x) * 0.55 + 0.5, p.y + 1.45, p.z + (setsu.position.z - p.z) * 0.55], look: [p.x, p.y + 1.5, p.z], fov: 26 }); await s.wait(2.8); await s.say('Kage', 'No.', { still: true }); s.music('setsu');
  await s.say('Setsu', 'Tonight is Lantern Night. One lantern for everybody in Kasumi, with a name on it. Forty-three written. One to go.'); await s.say('Ren', 'Who\'s the last one?');
  await s.say('Setsu', 'That\'s the silly thing. I know there are forty-four. I count them every time.', { close: 0.8 }); await s.say('Setsu', 'And I can never remember whose it is.', { close: 0.8 });
  await s.note('She laughs. She rubs at the ink on her fingers. It does not come off.'); ren.face_(PI / 2); await s.say('Ren', 'Come on. Father will want to see you. He always wants to see people.');
}

async function supper(s) {
  if (!s.folk.has('Genzo')) street(s); if (!s.folk.has('Ren')) { s.person('Ren', 3, 40.4, PI / 2); s.hero(1, 41, PI / 2); } await s.talk.clear(0.5); s.music('street'); s.zones = VILLAGE.slice(0, 3); s.edges = HOME; s.go('Follow Ren home');
  const way = s.lead('Ren', [[6.2, 40.2], [9, 40], [12, 40.6]]); await s.until(() => s.samurai.position.x > 8.6); await way; s.hold(); await s.talk.fade('#000', 0.7);
  const floor = (x, z) => s.solid.floor(x, z, 3.4, true); s.person('Genzo', 19.75, 40, -PI / 2, 'sit'); s.person('Ren', 18, 41.75, PI, 'sit'); s.hero(16.15, 40, PI / 2); s.samurai.resting = true; s.partner = 'Genzo'; s.music('supper'); s.ink(0.25);
  const y = floor(18, 41.75); s.cut({ eye: [14.4, y + 1.9, 41.6], look: [18.4, y + 0.85, 40], fov: 44, drift: [0.1, -0.02, -0.02] }); await s.talk.clear(1.2); await s.wait(2.2);
  await s.say('Genzo', 'You gave my son back to me. Ask for something.'); await s.say('Kage', 'Supper was enough.'); await s.say('Genzo', 'Then I\'ll choose. (He puts a purse on the table. It is heavy.) The road over the pass is dry tonight.'); await s.say('Genzo', 'Be on it before the tea is cold.');
  await s.say('Ren', 'Father! It\'s Lantern Night!'); await s.say('Genzo', 'He is a busy man, Ren. Look at him. He carries his own firewood.', { close: 0.85 }); await s.note('He smiles. He is looking at the bundle, not at Kage.');
  s.cut({ eye: [12.9, 2.5, 41.1], look: [14.15, 2.3, 41.74], fov: 30, drift: [0.05, -0.01, 0.03] }); await s.note('On the doorpost, knife marks show how tall Ren is. There are very many. They are all on the same line.'); await s.talk.fade('#000', 0.8); s.ink(0.62);
}

async function bell(s) {
  s.dropProps(); s.clearPeople(); street(s); s.gone('Setsu'); s.person('Ren', 10.4, 41.2, -PI / 2); s.hero(9.2, 39.8, -PI / 2); s.samurai.resting = false; s.weather(0, 0.18); s.music('street'); s.zones = [...VILLAGE, ...TO_BELL]; s.edges = HOME; await s.talk.clear(0.9);
  await s.reach(0.6, 27, 6, 'Walk through the lanterns to the arena'); s.music(null); s.sound()?.on('quake'); s.rumble = 1; s.talk.murmur('The ground. It hums.'); await s.wait(1.6); s.rumble = 0.25; s.weather(0, 0.35); s.talk.goal('Run to the bell tower'); s.marks = [[-12, 7, -38]];
  await s.until(() => Math.hypot(s.samurai.position.x + 12, s.samurai.position.z + 38) < 6.5); s.hold(); s.marks = []; s.rumble = 0; s.music('frost');
  const y = s.solid.floor(-18.5, -41.5, 7, true), foe = s.frost = s.brawl.add({ body: s.rival, x: -18.5, z: -41.5, yaw: Math.atan2(6.5, 3.5), health: 900, skill: 1, power: 0.75, wall: 0.7, iron: 7, name: '?' }); foe.aura = 0.9; const h = s.samurai.position; s.samurai.yaw = Math.atan2(-18.5 - h.x, -41.5 - h.z);
  s.cut({ eye: [-15.6, y + 0.5, -38.9], look: [-18.5, y + 1.35, -41.5], fov: 36, drift: [-0.08, 0.05, -0.05] }); for (let i = 1; i <= 10; i++) { s.weather(0, 0.35 + i * 0.05); await s.wait(0.12); }
  await s.say('Frost', 'Not the bell.', { still: true, as: 'The Frost' }); s.cut({ eye: [h.x - 1.6, h.y + 1.4, h.z - 1.2], look: [h.x, h.y + 1.5, h.z], fov: 28 }); await s.wait(1); await s.say('Kage', '(very quietly) ...Yuki.', { still: true });
  s.cut({ eye: [-15.6, y + 1.2, -39.4], look: [-18.5, y + 1.5, -41.5], fov: 34, drift: [-0.05, 0, -0.03] }); await s.say('Frost', 'Everyone who comes to this valley wants to ring it. Not the bell. Not tonight.', { still: true, as: 'The Frost' });
  // Nobody wins this one yet.
  const rock = s.prop(mountain(), -44, 190, -150); s.zones = [[-11, -38, -17, -41, 9.5]]; s.brawl.heal(); s.brawl.mercy = true; foe.floor = 300; s.go('Survive'); s.brawl.wake(foe); const began = s.clock;
  let fall = 0; const sink = () => { fall = Math.min(1, (s.clock - began) / 42); rock.position.y = 190 - fall * 100; rock.rotation.y = s.clock * 0.004; s.weather(0, 0.85 + fall * 0.15); s.rumble = fall * 0.5; return s.brawl.health <= 2 || fall >= 1 || foe.health <= 330; }; await s.until(sink);
  s.hold(); s.brawl.awake.forEach((f) => { f.player.frozen = true; f.awake = false; }); s.talk.foes([]); s.talk.life(null); s.talk.goal(''); s.brawl.mercy = false; s.samurai.suffer('fall'); s.music(null); s.sound()?.on('quake');
  s.hero(-9, -37, PI + 0.35); s.samurai.suffer('defeat'); s.rival.position.set(-10.8, s.solid.floor(-10.8, -41, 7, true), -41); s.rival.yaw = PI + 0.3; s.rival.settle(); rock.position.set(-52, 86, -168);
  { const y0 = s.solid.floor(-7.9, -33.9, 7, true); s.cut({ eye: [-6.3, y0 + 1.5, -29.6], look: [-13.6, y0 + 6.2, -50], fov: 62, drift: [0, 0.06, 0.16] }); } s.rumble = 1.4; s.until(() => { rock.position.y -= 0.13; return rock.position.y < 40; }); await s.wait(3.6); s.sound()?.on('ko'); await s.talk.fade('#fff', 0.9);
  s.rumble = 0; s.music('names'); s.brawl.clear(); s.rival.group.visible = false; s.rival.sword.ready = false; s.dropProps(); s.weather(0);
  await s.talk.letters(['Ren. Genzo. O-Kiku.', 'Daigo. Tetsu. Nami.', 'Iwao...', 'Forty-one.', 'Forty-two.', 'Forty-three.', 'Who is missing?', 'Somebody is missing.', 'Then it isn\'t over yet.', 'Again.'], 15); await s.wait(2.6);
}

async function again(s) {
  const { ren, crows: c } = crowScene(s); s.talk.fade('#fff', 0); s.cut({ eye: [-1.4, 2.1, 83.6], look: [-5.3, 1.9, 79.2], fov: 40, drift: [-0.16, 0, -0.12] }); await s.wait(0.6); await s.talk.clear(2.2); await s.wait(1.2);
  s.cut({ eye: [-2.6, 1.8, 83.3], look: [-3.9, 2.45, 80.2], fov: 40, drift: [0.05, 0, 0] }); for (const f of c) f.body.yaw = Math.atan2(1.2 - f.body.position.x, 86 - f.body.position.z);
  await s.say('Crow', 'Walk on, straw hat. This is business.', { still: true, as: 'First crow' }); await s.say('Ren', 'It is NOT business! It\'s three against one!');
  s.cut({ eye: [2.4, 1.6, 83.4], look: [1.2, 2.35, 86], fov: 28, drift: [-0.04, 0, 0.03] }); await s.wait(2);
  if (await s.choose(['Now it\'s three against two.', 'The one on the left is going to trip.']) === 0) { await s.say('Kage', 'Now it\'s three against two.', { still: true }); s.cut({ eye: [-2.6, 1.8, 83.3], look: [-3.9, 2.45, 80.2], fov: 34 }); await s.say('Crow', '...That was my line.', { still: true, as: 'First crow' }); }
  else { await s.say('Kage', 'The one on the left is going to trip.', { still: true }); s.cut({ eye: [-4.4, 1.9, 84], look: [-5.6, 2.1, 80.4], fov: 38 }); await s.say('Crow', 'What? Why would I tr-', { still: true, as: 'Third crow' }); c[2].body.suffer('fall'); s.fx.heard.push(['crush']); await s.wait(1.8); }
  await fight(s, c); ren.pose = 'stand'; const p = s.samurai.position; s.hold(); await ren.walk([[p.x + (ren.position.x < p.x ? -1.5 : 1.5), p.z - 0.4]], 2.6); ren.face_(Math.atan2(p.x - ren.position.x, p.z - ren.position.z)); s.samurai.yaw = Math.atan2(ren.position.x - p.x, ren.position.z - p.z); s.partner = 'Ren'; await s.wait(0.5);
  await s.say('Ren', 'You didn\'t even take your hat off.'); await s.say('Kage', 'It wasn\'t a long f-'); s.music(null); await s.note('Ren holds his silver bell tight. He frowns.'); await s.say('Ren', 'You said that already.'); await s.say('Kage', 'When?'); await s.say('Ren', '...I don\'t know. I\'m Ren. What\'s- (He stops.)', { close: 0.85 }); s.music('setsu'); await s.say('Ren', 'Your name is Kage. Why do I know that?', { close: 0.75 });
  await s.wait(1.4); await s.talk.fade('#000', 1.6); s.talk.card('再', 'Again and again', 'The second circle'); await s.wait(4.6);
}

FOLK.Crow = { color: '#ffb52e', kanji: '鴉' }; FOLK.Frost = { color: LOOKS[1].aura, kanji: '霜' };
export const part1 = [['road', road], ['crows', crows], ['walk', walk], ['supper', supper], ['bell', bell], ['again', again]];
