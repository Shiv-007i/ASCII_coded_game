import * as THREE from 'three';
import { THEMES } from '../themes.js';
import { CROW } from './brawl.js';
import { head } from './folk.js';
import * as props from './props.js';

// Part two: again and again. An open village, five neighbours, five missing bells.
// Whoever gets his bell back keeps his memory; his lantern stays lit. Each of them hides one small silence.
const PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), to = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const OPEN = [[1, 88, 1, 28, 7.4], [8, 40, 19, 40, 6.4], [0, 30, 0, 8, 6], [0, -9, 0, -9, 17.5], [0, 11, -14, 9, 4.5], [-14, 9, -34, 9, 3.4], [-14, 5, -14.4, 17, 4], [-34, 9, -53, 8, 6.5], [0, 22, 18, 14, 4.6], [18, 14, 47, 21, 6.5], [47, 21, 65, 21, 5], [2, -11, 26, -20, 5], [27, -20, 28, -29, 4.6], [-3, -11, -29, -15, 5], [-29, -15, -47, -18, 7], [0, -22, 0, -52, 6]];
export const HOME = { Iwao: [4.3, 74.6, 0, 'guard'], Nami: [-15.6, 13.4, -PI / 2 + 0.4, 'sad'], 'O-Kiku': [5.0, 53.2, -PI / 2, 'pour'], Tetsu: [-5.6, 50.9, PI / 2 + 0.6, 'hammer'], Daigo: [43.6, 18.6, 0.6, 'sweep'], Setsu: [-1.9, 40.9, PI / 2, 'write'], Genzo: [13.2, 40, -PI / 2, 'stand'], Ren: [2.2, 45.6, 0, 'stand'] };
export const DOORS = { 'O-Kiku': [5.9, 50.7, -PI / 2], Tetsu: [-4.2, 47.4, PI / 2], Nami: [-13.4, 11.4, 0], Daigo: [41.8, 17.2, 0], Iwao: [-4.3, 74.2, PI / 2] };

// Everybody in his place, and a door bell for all who have theirs back.
export function village(s, { without = [], calm = true } = {}) {
  s.dropProps(); s.brawl.clear(); s.weather(0); s.zones = OPEN; if (calm) s.music('street');
  s.edges = ['I can\'t leave the village. Not by myself. Not yet.', 'Only mist and bamboo. It sends you back.', 'Not without them.'];
  for (const [name, [x, z, yaw, pose]] of Object.entries(HOME)) if (!without.includes(name)) s.person(name, x, z, yaw, pose); else if (s.folk.has(name)) s.gone(name);
  for (const [name, [x, z, yaw]] of Object.entries(DOORS)) { const lit = s.data.done.includes(name); s.prop(props.doorBell({ lit }), x, s.solid.floor(x, z, 4, true), z, yaw); }
}
// A bell comes home.
export async function bellHome(s, name) {
  const [x, z, yaw] = DOORS[name], y = s.solid.floor(x, z, 4, true), f = s.folk.get(name); s.data.done.push(name); s.keep(); s.prop(props.doorBell({ lit: true }), x, y, z, yaw);
  s.cut({ eye: [x + Math.sin(yaw + 0.5) * 2.4, y + 1.5, z + Math.cos(yaw + 0.5) * 2.4], look: [x, y + 1.75, z], fov: 36, drift: [0, 0.03, 0] }); s.sound()?.chime(); s.curtain.pulse(x, z, 1); await s.wait(2.6); if (f) { f.pose = 'stand'; f.stop(); }
}
const near = (s, x, z, r) => Math.hypot(s.samurai.position.x - x, s.samurai.position.z - z) < r;
const meet = (s, name) => { const f = s.folk.get(name), p = s.samurai.position; s.hold(); s.partner = name; f.pose = f.pose === 'guard' ? 'guard' : 'stand'; f.yaw = to(f.position, p); f.face_(f.yaw); s.samurai.yaw = to(p, f.position); s.samurai.speed = 0; return f; };
async function wave(s, list, goal) { // some crows, one after the other
  for (;;) {
    const foes = list.map(([x, z], i) => s.enemy(CROW, { x, z, yaw: to({ x, z }, s.samurai.position), health: 44 + i * 4, skill: 0.4 + i * 0.12, wall: 0.3 })); s.go(goal ?? 'Drive the crows away'); foes[0] && s.brawl.wake(foes[0]); foes[1] && s.brawl.wake(foes[1]);
    await s.until(() => s.brawl.hero.down || foes.slice(0, 2).some((f) => f.health <= 0)); for (const f of foes.slice(2)) if (!s.brawl.hero.down) s.brawl.wake(f); await s.until(() => s.brawl.hero.down || foes.every((f) => f.health <= 0));
    if (!s.brawl.hero.down) { await s.wait(1.4); s.brawl.clear(); s.brawl.heal(); return; }
    const p = s.samurai.position.clone(); await s.wait(1.4); await s.talk.fade('#000', 0.7); s.brawl.clear(); s.brawl.heal(); s.hero(p.x, p.z, s.samurai.yaw); await s.talk.clear(0.5); s.talk.murmur('Again. Slower.');
  }
}

// ---- the evening turns ----
export async function turn(s, line) {
  s.hold(); s.music(null); s.sound()?.on('quake'); s.rumble = 1; s.talk.murmur('The mountain. Again.'); await s.wait(1.2); await s.talk.fade('#fff', 0.8); s.rumble = 0; s.music('names'); await s.talk.letters(line ?? ['Forty-two.', 'Forty-three.', 'Who is missing?', 'Again.'], 5); await s.wait(1.2);
}

async function second(s) {
  await s.talk.fade('#000', 0); village(s); s.hero(1.2, 43.4, PI); s.folk.get('Ren').position.set(0.2, 1, 41.9);
  s.show.fireflies = 0.5; await s.talk.clear(1.2);
  // Over the roofs, down the street, to the ladder.
  await s.fly([[22, 19, 92], [9, 12, 70], [1.2, 6, 56], [0.6, 3, 47.5]], [[0, 2, 40], [0, 2, 30], [-1, 2, 36], [-1.4, 2.2, 40]], 9, { fov: 50, to: 40 }); const setsu = meet(s, 'Setsu');
  await s.say('Setsu', 'Kage. Nice to meet you. (She tilts her head.) Have we met?');
  const a = await s.choose(['No.', 'Yes. A while ago.']); await s.say('Kage', a ? 'Yes. A while ago.' : 'No.'); await s.say('Setsu', a ? 'Funny. I would have remembered that hat.' : 'Funny. I was sure.');
  await s.say('Setsu', 'Listen, you look like someone who finds things. Every bell in the village has been stolen. Doors, shop, shrine. All of them.'); await s.say('Setsu', 'You can\'t have Lantern Night without bells. How will people know when to come?');
  await s.say('Setsu', 'And if you\'re out late, stay away from the tower. There is a ghost. They say she\'s all ice.'); await s.say('Kage', 'Are you afraid of her?'); await s.say('Setsu', 'I\'ve never seen her. (She laughs.) I always fall asleep before.', { close: 0.8 });
  setsu.pose = 'write'; s.partner = 'Ren'; await s.say('Ren', 'I still have mine. See? You didn\'t let them take it. (He holds the silver bell very tight.) It\'s strange. Since yesterday I remember yesterday.'); s.go();
}

// The open evening: go where you like. Ends when all five bells hang again.
async function hub(s) {
  village(s, { without: s.data.done.includes('Tetsu') ? [] : [] }); if (!near(s, 1, 44, 12)) s.hero(1.2, 46, PI); s.brawl.heal(); await s.talk.clear(0.6);
  const STORIES = { 'O-Kiku': cup, Daigo: seeds, Nami: water, Tetsu: tongue, Iwao: gate }, SAY = ['Ask O-Kiku, Daigo, Nami and Tetsu about their bells', 'Three neighbours are still without a bell', 'Two neighbours are still without a bell', 'One more bell', 'The old captain at the gate is waiting'];
  while (s.data.done.length < 5) {
    const open = Object.keys(STORIES).filter((n) => !s.data.done.includes(n) && (n !== 'Iwao' || s.data.done.length === 4)); let chosen = null;
    s.marks = open.map((n) => { const f = s.folk.get(n); return [f.position.x, f.position.y + 2.5, f.position.z]; }); s.music('street'); s.go(SAY[s.data.done.length]);
    const spots = open.map((n) => { const f = s.folk.get(n), spot = { get x() { return f.position.x; }, get z() { return f.position.z; }, r: 2.9, label: `Talk to ${n}`, done: () => { chosen = n; } }; s.near.push(spot); return spot; });
    await s.until(() => chosen); for (const q of spots) s.near.splice(s.near.indexOf(q), 1); s.marks = []; s.hold(); meet(s, chosen); await STORIES[chosen](s); s.keep('hub');
    if (s.data.done.length < 5) await between(s);
  }
}
// What Ren says in between, and the evening that turns.
const REN = [['Ren', 'I had a dream where I was exactly the same size.'], ['Ren', 'I made a list of things that are the same. Then I lost it. Then I found it, and it was the same list.'], ['Ren', 'O-Kiku called me by my name today. Not "little one". My name. As if she had been looking for it.'], ['Ren', 'Kage? My shoes never get too small. Other children complain about that. I\'ve been listening.']];
async function between(s) {
  const n = s.data.done.length; if (n === 2) { await turn(s); village(s); s.hero(1.2, 80, PI); s.person('Ren', 0.3, 77.6, 0); s.talk.fade('#fff', 0); await s.talk.clear(1.6); s.partner = 'Ren'; await s.say('Ren', 'I sent the crows home. I just told them what they were going to say, and they got scared.'); await s.say(...REN[1]); }
  else { const p = s.samurai.position, ren = s.person('Ren', p.x + Math.sin(s.samurai.yaw + 0.8) * 5, p.z + Math.cos(s.samurai.yaw + 0.8) * 5, s.samurai.yaw + PI); s.hold(); s.partner = 'Ren'; await ren.walk([[p.x + Math.sin(s.samurai.yaw + 0.5) * 1.9, p.z + Math.cos(s.samurai.yaw + 0.5) * 1.9]], 3); ren.face_(to(ren.position, p)); s.samurai.yaw = to(p, ren.position); await s.say(...REN[n - 1]); if (n === 4) { await s.say('Kage', 'Maybe you have good shoes.'); await s.say('Ren', 'You\'re not a good liar. You look at your firewood when you do it.', { close: 0.85 }); } }
}

// ---- O-Kiku: the second cup ----
async function cup(s) {
  await s.say('O-Kiku', 'Sit. Black or green? Not that cup, dear. That one is Sahei\'s. He only went to fetch water.'); await s.say('Kage', 'Which way?'); await s.say('O-Kiku', 'Over the bridge, past the old tea house. He always spills half of it. You could follow him by the puddles.');
  const kit = [[-6, 9.6, -PI / 2], [-36, 9.4, -PI / 2], [-44.6, 6.4, -PI / 2]].map(([x, z, r]) => s.prop(props.waterDrops(), x, s.solid.floor(x, z, 3, true) + 0.02, z, r)); s.marks = [[-24, 4.2, 9]]; s.go('Follow the water drops over the bridge'); await s.until(() => near(s, -24, 9, 3)); s.talk.murmur('Still wet. They never dry.'); s.marks = [[-52.5, 3.6, 5.8]];
  await s.until(() => near(s, -45, 7, 6)); s.hold(); s.cut({ eye: [-46.2, 4.1, 2.8], look: [-52, 2.5, 6.2], fov: 44, drift: [-0.1, 0, 0.03] }); await s.note('The puddles end at the last tree. Behind it there is only mist. Something small and bronze hangs from a branch.'); await wave(s, [[-49.5, 7.4], [-50.5, 3.8], [-51.6, 6]], 'The crows found it too');
  s.marks = [[-52.4, 3.4, 5.8]]; await s.use(-52.4, 5.8, 'Take the bell', { r: 2.2, goal: 'Take the bell from the tree' }); s.marks = []; s.sound()?.chime(0.5); s.seeing = true; s.hero(-52.2, 5.8, -PI / 2 + 0.3); s.cut({ eye: [-49.6, 2.8, 3.6], look: [-53.2, 2.5, 6.4], fov: 38, drift: [-0.03, 0, 0.02] }); await s.wait(0.8);
  s.see(true); s.show.letters = 0.15; await s.wait(1.6); await s.note('For a moment the mist is thin. On the other side stands a small hut in the snow. Two cups on a table. One has never been used.'); await s.say('Kage', '...That is how far you got.', { still: true }); s.see(false); s.seeing = false; s.show.letters = 0;
  s.marks = [[5, 3.4, 53.2]]; await s.use(4.4, 53.2, 'Give O-Kiku her bell', { r: 3, goal: 'Bring the bell to O-Kiku' }); s.marks = []; const kiku = meet(s, 'O-Kiku');
  s.cut({ eye: [4.1, 2.35, 52.2], look: [6.9, 2.1, 53.4], fov: 32, drift: [0.03, 0, 0] }); await s.note('Behind her is a shelf of small cups with names on them. Two are for children. 雪. And 春.'); await s.say('O-Kiku', 'Those? I had no children, so I fed the shrine\'s two orphans. Setsu eats like a bird. The little brother ate like a horse.'); await s.say('O-Kiku', '(She stops.) ...Isn\'t that strange. I can see his bowl. I can\'t see his face.');
  await bellHome(s, 'O-Kiku'); s.music('sorrow'); await s.wait(1); await s.say('O-Kiku', '...How long has he been fetching water?', { close: 0.8 });
  const a = await s.choose(['He\'s close by. He\'s waiting.', 'Ten years. He never went far.']); await s.say('Kage', a ? 'Ten years. He never went far.' : 'He\'s close by. He\'s waiting.'); await s.note('He puts the unused cup from the hut into her hands.'); kiku.pose = 'sad';
  await s.say('O-Kiku', 'At lunch he said the well tasted of earth. I said, then go and find better water. And don\'t hurry back.'); await s.say('O-Kiku', 'Earth in the well. And I made a joke.', { close: 0.75 }); await s.say('O-Kiku', 'Did he hurry back?'); await s.say('Kage', 'Every day. He could hear you laughing. He just couldn\'t find the door.'); await s.wait(1.6); kiku.pose = 'pour'; await s.say('O-Kiku', 'Drink. You\'ve earned the good tea.'); s.brawl.most = 210; s.brawl.heal(); await s.note('O-Kiku\'s tea: you are stronger now.');
}

// ---- Daigo: three thousand seeds ----
async function seeds(s) {
  await s.say('Daigo', 'Put your foot here. No, bare. Feel that? The ground is humming. Best soil in the country, it sings!'); await s.say('Kage', '...How long has it been humming?'); await s.say('Daigo', 'Since this morning! Hey! HEY! Get off my field!');
  s.cut({ eye: [41, 3.4, 23.4], look: [49, 2.6, 20.6], fov: 46, drift: [0.1, 0.03, 0] }); await s.wait(1.6); await wave(s, [[47.6, 21.6], [49.2, 20.2], [46.4, 23.4]], 'Keep the crows off the field');
  const daigo = meet(s, 'Daigo'); s.hero(44.6, 20.2, to({ x: 44.6, z: 20.2 }, daigo.position)); await s.say('Daigo', 'They were looking for my bell. Ha! I buried it, so they couldn\'t... I buried it. (He scratches his head.) Dig there for me, would you? One row. My back.');
  s.marks = [[39.4, 2.6, 21.8]]; for (const line of ['The spade hits seeds.', 'Under them, more seeds. Exactly the same.', 'Under them, more. And more. And more.']) { await s.use(39.4, 21.8, 'Dig', { r: 2.2, goal: 'Dig where Daigo points' }); s.sound()?.step('dirt', 2.4); s.samurai.suffer('wary'); s.prop(props.seedPit(), 39.4, s.solid.floor(39.4, 21.8, 3, true) + 0.01, 21.8, 0.3); await s.note(line); }
  s.marks = []; await daigo.walk([[40.8, 20.4]], 1.8); s.hero(38.2, 20.6, PI / 2); meet(s, 'Daigo'); s.cut({ eye: [41.4, 3.3, 24], look: [39.4, 1.5, 21.5], fov: 40, drift: [-0.05, -0.05, -0.05] }); await s.wait(1.8);
  await s.say('Daigo', 'That\'s... that\'s one seed for every evening I planted. (He starts to count. He stops laughing.)'); s.music(null); await s.wait(1.4); await s.say('Daigo', 'Three thousand six hundred and fifty-two.', { close: 0.8 }); await s.say('Kage', 'Yes.'); await bellHome(s, 'Daigo'); s.music('sorrow');
  await s.say('Daigo', 'The ground hummed that morning too. And the mice left, all in a line. I nearly went round to tell everyone.'); await s.say('Daigo', 'But last year I said it would hail, and it didn\'t, and they laughed for a week. So I kept my mouth shut and planted my rice.');
  const a = await s.choose(['They would have laughed.', 'I would have listened.']); await s.say('Kage', a ? 'I would have listened.' : 'They would have laughed.'); await s.say('Daigo', a ? 'You weren\'t here, stranger. (He looks at him for a while.) ...Were you?' : 'Yes. And they would have lived. I\'d have taken the laughing.');
  await s.say('Daigo', 'If you see Tetsu... no. Say nothing. (Pause.) That\'s what I always do, isn\'t it.', { close: 0.8 }); s.brawl.steady = true; await s.note('Daigo\'s stance: ▼ and △ sweeps everyone around you off their feet.');
}

// ---- Nami: the water remembers ----
async function water(s) {
  await s.say('Nami', 'You looked. I asked you not to look.'); s.seeing = true; s.cut({ eye: [-15.2, 1.9, 12.2], look: [-21, 0.7, 10.4], fov: 40, drift: [-0.06, -0.02, 0] }); await s.wait(1.2); s.see(true); await s.wait(2.4); await s.note('In the pond it is night, and it is snowing, and the houses have no roofs.'); await s.note('Kage is in the reflection. Nami is not.'); s.see(false); s.seeing = false;
  await s.say('Nami', 'I clean it every day. It keeps showing the same dirty picture.'); await s.say('Nami', 'If you have to look, then look properly. Don\'t look at the water. Look the way the water does.', { close: 0.8 }); s.data.eye = true; s.keep();
  await s.note('The Clear Eye: hold △ (I) and the curtain lifts.'); const at = [[-14.6, 6.2], [-17.6, 9], [-24, 9], [-30.6, 9], [-14.8, 16.4]], glow = s.glow(at.map(([x, z]) => [x, s.solid.floor(x, z, 5, true) + 0.9, z])); at.forEach((_, i) => glow.light(i, false)); let lit = 0;
  const spots = at.map(([x, z], i) => ({ x, z, r: 1.9, label: 'Light the lantern', done: () => { const k = s.near.indexOf(spots[i]); if (k >= 0) s.near.splice(k, 1); spots[i].lit = true; lit++; glow.light(i, true); s.sound()?.chime(0.4 + i * 0.2); s.talk.goal(`Light the lanterns only the water knows: ${lit} of 5`); } })); s.go('Light the lanterns only the water knows: 0 of 5');
  await s.until(() => { glow.mesh.visible = !!s.truth || lit > 0; spots.forEach((q, i) => { const on = s.truth && !q.lit, k = s.near.indexOf(q); if (!q.lit) glow.light(i, false); glow.move(i, at[i][0], s.truth || q.lit ? s.solid.floor(...at[i], 5) + 0.95 : -30, at[i][1]); if (on && k < 0) s.near.push(q); if (!on && k >= 0) s.near.splice(k, 1); }); return lit >= 5; });
  const nami = meet(s, 'Nami'); s.hero(-14.2, 14.6, to({ x: -14.2, z: 14.6 }, nami.position)); s.cut({ eye: [-14.4, 2.2, 15.2], look: [-20, 0.5, 11], fov: 36, drift: [-0.05, 0, -0.04] }); await s.note('At the bottom of the pond lies a small bell. Only the reflection has it. Kage reaches in, and has it in his hand.'); await bellHome(s, 'Nami'); s.music('sorrow');
  await s.say('Nami', 'Three days before Lantern Night the water went cloudy. Then the spring stopped.'); await s.say('Nami', 'I\'m the pond keeper. I thought they\'d say it was my fault. So I carried buckets at night and filled it up, so nobody would see.', { close: 0.8 }); await s.say('Kage', 'Did anybody know?');
  await s.say('Nami', 'My father would have. He was the watchman on the pass, he knew what water means. But he hasn\'t visited since yesterday.'); s.music(null); await s.wait(1.6); await s.say('Nami', '(She hears the word.) ...Since yesterday.', { close: 0.7 }); s.music('sorrow'); await s.say('Nami', 'If you meet him: he laughs too loudly. And he only does it when he\'s ashamed.');
}

// ---- Tetsu: a bell without a tongue ----
async function tongue(s) {
  await s.say('Tetsu', 'I\'m late with something. It\'s as long as my arm, and I can see it when I close my eyes.'); await s.say('Tetsu', 'And every evening the fire is cold and I start again. Somebody takes my iron. Follow the scratches, if you\'re so good at finding things.');
  s.prop(props.bells(22), 28, 2.16, -28.6); const crow = s.enemy({ ...CROW, name: 'A big crow' }, { x: 28.6, z: -29, yaw: 0.4, big: 1.14, health: 999 }); crow.body.resting = true;
  s.marks = [[28, 4.4, -24]]; s.go('Follow the trail to the storehouse'); await s.until(() => near(s, 28, -23.4, 3)); s.hold(); s.marks = []; s.music(null); s.ink(0.35);
  await s.fly([[28, 3.9, -24.6], [28.1, 3.9, -26.6]], [[28.2, 4.2, -30], [28.5, 3.1, -29.2]], 4.5, { fov: 48, to: 40 }); await s.note('Every bell in the valley hangs here, wrapped in cloth. Between them sits a very big man in a crow mask. He is crying.'); await s.say('Crow', 'I was... counting. That\'s all. Somebody has to count them. BOYS!', { still: true, as: 'The big crow' });
  await s.talk.fade('#000', 0.35); s.brawl.clear(); s.hero(28, -21.4, PI); await s.talk.clear(0.35); await wave(s, [[26.6, -24.6], [29.6, -24.4], [28, -25.6]], 'Get past the crows'); s.marks = [[28, 3.6, -28.6]]; await s.use(28, -28.2, 'Take the iron and Tetsu\'s bell', { r: 2.2, goal: 'Take what belongs to Tetsu' }); s.marks = []; s.sound()?.chime(0.3); s.talk.murmur('He ran. But he left them hanging very carefully.'); s.ink(0.62);
  s.marks = [[-4.6, 3.6, 50.6]]; await s.use(-4.2, 50.6, 'Give Tetsu the iron', { r: 3, goal: 'Back to the smithy' }); s.marks = []; const tetsu = meet(s, 'Tetsu'); await bellHome(s, 'Tetsu'); await s.say('Tetsu', 'The striker. (She sits down.) That\'s what it is. The striker of the great bell.', { close: 0.85 }); await s.say('Tetsu', 'Hold the tongs. On my beat. Now.');
  s.prop(props.anvilWork(), -6.6, 1.05, 51.8, 0.3); tetsu.pose = 'hammer'; tetsu.face_(PI / 2 + 0.6); s.hero(-6.9, 49.6, to({ x: -6.9, z: 49.6 }, tetsu.position)); s.cut({ eye: [-4.7, 2.15, 48.5], look: [-6.3, 1.95, 51.2], fov: 44, drift: [-0.02, 0, 0.02] }); s.show.emberAt.set(-6.6, 1.9, 51.8); s.show.embers = 0.5; s.music('forge'); await s.beats(8); s.show.embers = 0; tetsu.pose = 'stand'; s.music('sorrow');
  await s.say('Tetsu', 'The old one cracked that winter. I promised a new one before Lantern Night. That afternoon it still wasn\'t ready. And I told nobody.'); await s.say('Kage', 'Nobody?'); await s.say('Tetsu', 'I thought, one evening. What can happen in one evening. So you see, it wouldn\'t have mattered who was on duty. That bell was mute.', { close: 0.8 });
  s.music(null); s.hero(-3.0, 49.6, to({ x: -3.0, z: 49.6 }, tetsu.position)); s.samurai.resting = true; s.cut({ eye: [-0.9, 1.75, 47.6], look: [s.samurai.position.x, 1.9, s.samurai.position.z], fov: 30, drift: [-0.02, 0, 0.02] }); await s.wait(2.6); await s.note('Kage has to sit down. She does not know what she has just told him.'); s.music('sorrow'); await s.say('Tetsu', 'The bell-ringer was only a boy. They must all have blamed him. And it couldn\'t have rung.'); await s.say('Kage', '...He could have run from door to door.'); await s.say('Tetsu', 'You talk as if you knew him.', { close: 0.75 }); s.samurai.resting = false; s.brawl.sharp = 1.25; await s.note('Your sword has been sharpened: every cut goes deeper.');
}

// ---- Iwao: nobody leaves today ----
export const IWAO = { ...CROW, name: 'Iwao', kanji: '岩', aura: '#c9d2ea', plain: true, robe: '#3b4256', under: '#8a8578', hakama: '#30364a', wrap: '#2a3040', sock: '#d8d2c2', skin: '#cf9d78', saya: '#7c2a20' };
async function gate(s) {
  const iwao = s.folk.get('Iwao'); await s.say('Iwao', 'Coming in is allowed.'); await s.say('Kage', 'And going out?'); await s.say('Iwao', 'Try it.'); s.marks = [[1, 3.4, 84]]; s.go('Walk out through the gate'); await s.until(() => s.samurai.position.z > 83.5); s.hold(); s.marks = []; s.samurai.speed = 0;
  await s.talk.fade('#d8d4dc', 1.2); s.person('Iwao', -44.4, -17.4, -PI / 2 - 0.3, 'guard'); s.hero(-50.4, -18.6, PI / 2 - 0.2); s.show.petals = 0.25; await s.talk.clear(1.6); s.cut({ eye: [-53.4, 3.6, -19.6], look: [-46, 2.6, -17.6], fov: 42, drift: [0.14, 0, 0.02] }); await s.wait(2.4); await s.note('He has walked out of the village in the south. He is coming in from the west. Iwao is standing there. He has not moved.');
  meet(s, 'Iwao'); await s.say('Iwao', 'I have a list. Everyone who tries. Nobody remembers it but the paper. (He unrolls it. It is very long. It is one name, again and again: his own.)'); await s.say('Iwao', 'They never got my bell. I wrapped it myself, on the first evening. I didn\'t want to hear it.'); await s.say('Iwao', 'I don\'t sleep, stranger. Do me the honour. Draw.', { close: 0.8 });
  const [p, q] = [s.samurai.position, iwao.position]; s.hero(-48.6, -18.2, PI / 2 - 0.15); s.music(null); s.curtain.mono = 1; s.two(p, q, { far: 4.6, high: 1.35, fov: 34 }); await s.wait(3.2); s.cut({ eye: [p.x + 0.9, p.y + 1.5, p.z + 0.7], look: [p.x, p.y + 1.55, p.z], fov: 22 }); await s.wait(1.2);
  s.gone('Iwao'); for (let tries = 0; ; tries++) {
    s.curtain.mono = 0; const foe = s.enemy(IWAO, { x: -44.4, z: -17.4, yaw: -PI / 2, health: Math.round(190 * Math.max(0.4, 0.8 ** tries)), skill: 0.75, wall: 0.75, power: 0.7 * Math.max(0.4, 0.8 ** tries), iron: 3, name: 'Captain Iwao' }); foe.body.bare(head('Iwao', foe.body.own)); s.zones = [[-46, -18, -46, -18, 9]]; s.brawl.heal(); s.go('A duel of honour. Tap ○ at the last moment to parry'); s.brawl.wake(foe); await s.until(() => foe.health <= 0 || s.brawl.hero.down);
    if (!s.brawl.hero.down) break; await s.wait(1.6); await s.talk.fade('#000', 0.7); s.brawl.clear(); s.brawl.heal(); s.hero(-48.6, -18.2, PI / 2); await s.talk.clear(0.5); s.talk.murmur('He waits until I am ready. He would.');
  }
  await s.wait(1.8); await s.talk.fade('#000', 0.6); s.brawl.clear(); s.zones = OPEN; const old = s.person('Iwao', -44.6, -17.2, -PI / 2, 'sad'); s.hero(-46.4, -18, to({ x: -46.4, z: -18 }, old.position)); s.music('sorrow'); await s.talk.clear(0.8); await s.samuraiBows(); await s.note('Kage bows. He turns to go. He looks back at the bell tower. Three times.');
  meet(s, 'Iwao'); await s.say('Iwao', 'That afternoon a boy walked out through my gate with a wooden sword. He looked back at the bell three times. I knew he was on duty.'); await s.say('Iwao', 'I saluted him. I thought, let him have his adventure. And I didn\'t tell his sister.', { close: 0.8 }); s.music(null); await s.wait(2.4);
  await s.say('Iwao', 'You\'ve grown.', { close: 0.65 }); await s.say('Iwao', 'You still look back three times.', { close: 0.65 }); const a = await s.choose(['Don\'t tell them.', 'I\'m sorry, Captain.']); s.music('sorrow'); await s.say('Kage', a ? 'I\'m sorry, Captain.' : 'Don\'t tell them.'); await s.say('Iwao', 'I\'ve been guarding this gate for you, boy. I was just facing the wrong way.', { close: 0.75 });
  await s.talk.fade('#000', 0.8); village(s); s.hero(-2.4, 73.4, PI / 2); s.data.done = s.data.done.filter((n) => n !== 'Iwao'); await s.talk.clear(0.8); await bellHome(s, 'Iwao'); await s.note('Five bells. Five lanterns that stay lit when the evening turns.'); s.brawl.patient = 0.36; await s.note('The captain\'s patience: your parry forgives more.');
}

export const part2 = [['second', second], ['hub', hub]];
export { near, meet, wave, to, THEMES };
