import { LOOKS } from '../looks.js';
import { CROW } from './brawl.js';
import { FOLK, head } from './folk.js';
import { hub, meet, OPEN, to, village } from './part2.js';
import { NAMES, yuki } from './part5.js';
import * as props from './props.js';

// The story, half an hour long. A wanderer saves a boy, comes to a village on its feast day and helps five neighbours.
// Each of them hides one small thing. Together the five things are the warning nobody spoke aloud.
// Every chapter can be started on its own, because the game may be continued there.
const PI = Math.PI;
const faces = (s) => { s.samurai.bare(s.samurai.face ?? head('Haru', s.samurai.own)); };

// ---- 1. The road ----
const CROWS = [[-1.6, 109.4, 0.2], [0.4, 108.6, 0], [2.2, 109.6, -0.2]], ROAD = [[6, 138, 3, 122, 5.5], [3, 122, 0, 100, 6], [0, 100, 1, 80, 6]];
async function road(s) {
  s.dropProps(); s.clearPeople(); s.brawl.clear(); s.weather(1); s.zones = ROAD; s.edges = ['Nothing but snow that way.', 'The road only goes on.']; s.music('road'); s.hero(5, 133, PI + 0.15); s.hold();
  const ren = s.person('Ren', 0.3, 106.4, 0, 'sad'), start = CROWS.map(([x, z]) => [x, z]), crows = CROWS.map(([x, z, yaw], i) => s.enemy({ ...CROW, name: ['First crow', 'Second crow', 'Third crow'][i] }, { x, z, yaw: yaw + PI, health: [42, 46, 50][i], skill: [0.2, 0.32, 0.42][i], wall: [0.08, 0.2, 0.3][i], power: 0.7 }));
  s.cut({ eye: [8.4, 1.9, 127], look: [5, 2.1, 133], fov: 38, drift: [-0.12, 0.02, 0.03] }); await s.talk.clear(2.4); await s.note('Winter. A pass in the mountains.'); await s.note('An old man once told him: on still evenings you can hear them laugh, up there.');
  s.marks = [[2.6, 2.4, 119]]; s.go('Follow the road (W A S D, Shift to run)'); await s.until(() => s.samurai.position.z < 125.5); s.life.line('Ren', 'Let GO! That\'s MY bell!', 3); s.sound()?.on('mark'); s.talk.murmur('...A child.'); s.quest('Find out who is screaming'); s.marks = [[0.3, 2.6, 109]];
  await s.until(() => s.samurai.position.z < 117.5); s.hold(); s.marks = []; s.music(null); s.hero(1.2, 116.4, PI); for (const f of crows) f.body.yaw = to(f.body.position, ren.position);
  s.cut({ eye: [-4.2, 1.7, 112.4], look: [0.2, 1.8, 108], fov: 42, drift: [0.12, 0, -0.02] }); await s.wait(0.9); await s.say('Ren', 'It isn\'t even worth anything! Give it BACK!', { still: true });
  for (const f of crows) f.body.yaw = to(f.body.position, s.samurai.position); s.cut({ eye: [2.9, 1.8, 112.8], look: [0.1, 2.1, 109], fov: 38, drift: [-0.05, 0, 0] }); await s.say('Crow', 'Walk on, straw hat. This is business.', { still: true, as: 'First crow' }); await s.say('Ren', 'It is NOT business! It\'s three against one!', { still: true }); await s.say('Crow', '...Now it\'s three against two.', { still: true, as: 'First crow' });
  s.cut({ eye: [2.5, 1.7, 113.4], look: [1.2, 2.3, 116.4], fov: 30, drift: [-0.05, 0, 0.03] }); await s.say('Kage', 'No.', { still: true }); await s.note('He puts his bundle down in the snow. Carefully, like something asleep.'); await s.say('Kage', 'One.', { still: true });
  await allAtOnce(s, crows, start); ren.pose = 'cheer'; s.sound()?.on('round'); await s.wait(1.8);
  // A name.
  ren.pose = 'stand'; const p = s.samurai.position; s.hold(); await ren.walk([[p.x + (ren.position.x < p.x ? -1.5 : 1.5), p.z - 0.4]], 2.8); ren.face_(to(ren.position, p)); s.samurai.yaw = to(p, ren.position); s.partner = 'Ren'; s.music('setsu'); await s.wait(0.4);
  await s.say('Ren', 'You didn\'t even take your hat off.'); await s.say('Kage', 'It wasn\'t a long fight.'); await s.say('Ren', 'I\'m Ren. What\'s your name?'); await s.wait(1);
  const a = await s.choose(['I don\'t use one.', 'What would you pick?']); await s.say('Kage', a ? 'What would you pick?' : 'I don\'t use one.');
  await s.say('Ren', 'Then I\'ll give you one. You always stand where the light isn\'t. Kage. Shadow.'); await s.say('Ren', 'What\'s in the bundle?'); await s.say('Kage', 'Firewood.'); await s.say('Ren', 'You look at it a lot, for firewood. Come on! I live just behind the mist. It\'s Lantern Night, and you HAVE to stay for Lantern Night!');
}
// All three, from all sides. He learns while it happens. Losing only means: once more.
async function allAtOnce(s, crows, start) {
  const TIPS = ['Left mouse button or J: cut', 'Right mouse button or I: heavy cut', 'Hold L to guard, tap it at the last moment to parry', 'K and a direction: roll away'];
  for (;;) {
    s.brawl.heal(); s.player.combos.reset(); s.go(TIPS[0]); s.music(null); for (const f of crows) s.brawl.wake(f); const from = s.clock; let tip = 0;
    await s.until(() => { const n = Math.min(3, Math.floor((s.clock - from) / 6)); if (n !== tip) { tip = n; s.quest(TIPS[n]); } return s.brawl.hero.down || crows.every((f) => f.health <= 0); });
    if (!s.brawl.hero.down) return; await s.wait(1.6); await s.talk.fade('#000', 0.8); s.brawl.heal(); s.hero(1.2, 116, PI);
    crows.forEach((f, i) => { f.health = f.most; f.awake = false; f.player.frozen = true; f.player.reset(); f.body.sword.ready = false; f.body.suffer('wary'); [f.body.position.x, f.body.position.z] = start[i]; f.body.settle(); }); await s.talk.clear(0.6); s.talk.murmur('Again. Slower.');
  }
}

// ---- 2. Together through the mist, into the village ----
async function arrive(s) {
  s.dropProps(); s.brawl.clear(); if (!s.folk.has('Ren')) s.person('Ren', 0.6, 111, PI); if (s.samurai.position.z < 100 || s.samurai.position.z > 125) s.hero(1.6, 113, PI); s.weather(1); s.zones = ROAD; s.edges = ['Not back into the snow.']; s.music('road'); await s.talk.clear(0.5);
  s.calls = false; s.lead('Ren', [[0, 106], [-0.4, 100], [0.2, 94], [0.8, 86], [1.4, 80]], 2.5); s.melting = true; s.go('Walk with Ren'); 
  const said = [[108, 'Father says I shouldn\'t go this far. Don\'t tell him.'], [102, 'An old man used to live in that hut. He waved at me, but he never came in.'], [96, 'Careful, the mist is thick here. Just keep walking.']]; let i = 0;
  await s.until(() => { if (i < said.length && s.samurai.position.z < said[i][0]) s.life.line('Ren', said[i++][1], 4.2); return s.samurai.position.z < 87; });
  s.hold(); s.melting = false; s.mist = 0; s.weather(0); village(s, { calm: false }); s.person('Ren', 1.4, 80, PI); s.life.open(); s.show.petals = 0.4; s.show.fireflies = 0.4; s.music('street'); s.sound()?.on('curtain');
  await s.fly([[1, 3, 92], [1.6, 7, 84], [6, 13, 72], [5, 9, 56], [2.4, 3.4, 47]], [[1, 3, 74], [1, 3.4, 62], [-1, 2, 44], [-2, 2, 40], [-1.8, 2.2, 40.6]], 13, { fov: 44, to: 52 }); await s.talk.card('霞', 'Kasumi', 'A village on Lantern Night'); s.show.petals = 0.08;
  s.hero(1.6, 82, PI); s.partner = 'Iwao'; const iwao = meet(s, 'Iwao'); await s.say('Iwao', 'Halt. Coming in is allowed. Going out is... hm. (He thinks about it.) Coming in is allowed.'); await s.say('Ren', 'He used to be a soldier. Now he guards the gate. He\'s very good at it.'); iwao.pose = 'guard'; iwao.face_(0); s.calls = true;
  // The street is his. Nobody stops him any more.
  s.lead('Ren', [[1.2, 74], [0.6, 62], [0.8, 52], [-0.2, 43.4]], 3); s.zones = OPEN; s.edges = EDGES; await s.use(-1.7, 41.3, 'Talk to Setsu', { r: 3, goal: 'Find Setsu under the ladder, in the middle of the street', y: 2.4 });
  const setsu = meet(s, 'Setsu'); s.music('setsu'); s.person('Ren', 0.4, 42.6, -PI / 2 - 0.4);
  await s.say('Ren', 'Setsu! Look what I found!'); await s.say('Setsu', 'Ren! You\'re late, and you\'ve found a person.'); await s.say('Ren', 'This is Kage. I named him. She dances at the shrine, and she\'s the best writer in the valley.'); await s.say('Setsu', 'Kage. Nice to meet you. (She tilts her head.) Have we met?', { close: 0.85 });
  s.music(null); await s.wait(2); await s.say('Kage', 'No.'); s.music('setsu'); await s.say('Setsu', 'Tonight every house in Kasumi hangs out a lantern with a name on it. Forty-three written. One to go.'); await s.say('Setsu', 'And that\'s the silly thing. I know there are forty-four. I can never remember whose it is.', { close: 0.8 });
  await s.say('Setsu', 'You look like someone who finds things. The crows have stolen the door bells. All of them. You can\'t have Lantern Night without bells. How would people know when to come?'); await s.say('Setsu', 'Ask around. O-Kiku, Daigo, Nami, Tetsu. And old Iwao, but he won\'t admit it.'); setsu.pose = 'write'; s.data.eye = false; s.keep();
}
const EDGES = ['Only mist and bamboo. It sends you back.', 'Behind the bamboo there is only mist.', 'Not that way. They are waiting for me.'];

// ---- 4. The feast ----
const TABLE = { Genzo: [3.5, 47.2, -PI / 2], 'O-Kiku': [3.9, 51.4, -PI / 2 - 0.3, 'pour'], Daigo: [-1.6, 48.6, PI / 2], Tetsu: [-1.9, 46.8, PI / 2], Nami: [-1.7, 51.4, PI / 2 + 0.3], Iwao: [-0.4, 54.8, PI], Ren: [1.5, 45, 0] };
const PARTY = { Goro: [2.6, 56, PI], Isamu: [3.8, 57, PI + 0.3], Tomo: [-2.4, 56.4, 2.6], Saburo: [-2.2, 58, 2.8], Mitsu: [3.9, 44, -1], Ume: [4.2, 45.4, -1.4], Riku: [-2.6, 44.6, 1.2], Jiro: [-2.5, 42.6, 0.8], Kohana: [4.2, 49.4, -PI / 2] };
const TOAST = { Daigo: 'I told Tetsu that her fire smells nice. She said thank you. THANK YOU, Kage!', Tetsu: 'He told me my fire smells nice. What does one say to that?', Nami: 'I put the buckets away. Just for tonight.', 'O-Kiku': 'Two cups. One for you, and one for you when that one is empty.', Iwao: 'All quiet at the gate. For once I came in myself.' };
async function feast(s) {
  await s.talk.fade('#000', 0.6); village(s, { calm: false }); s.life.open(undefined, PARTY); for (const [n, [x, z, yaw, pose]] of Object.entries(TABLE)) s.person(n, x, z, yaw, pose); s.gone('Setsu'); s.festival(true); s.tint('dawn', 0.25); s.show.fireflies = 1; s.show.petals = 0.25; s.zones = OPEN; s.edges = EDGES; s.calls = false; s.hero(1, 70, PI); s.music('festival'); s.brawl.heal();
  s.talk.card('祭', 'Lantern Night', ''); await s.wait(4.2); await s.talk.clear(0.4); await s.until(() => !s.talk.busy); await s.fly([[1, 13, 86], [3, 8, 74], [1.6, 4, 62]], [[1, 4, 56], [1, 3, 50], [1, 2.4, 47]], 8, { fov: 50, to: 42 });
  for (const [n, text] of Object.entries(TOAST)) { const f = s.folk.get(n), q = { x: f.position.x, z: f.position.z, r: 1.9, label: `Talk to ${n}`, quiet: true, done: async () => { s.near.splice(s.near.indexOf(q), 1); s.hold(); s.partner = n; await s.say(n, text); s.go('Enjoy the evening. Sit down with Ren when you are ready'); s.marks = [[1.3, 2.6, 46.4]]; } }; s.near.push(q); }
  await s.use(1.2, 46.5, 'Sit down with them', { r: 1.7, goal: 'Enjoy the evening. Sit down with Ren when you are ready' }); s.near = s.near.filter((q) => !q.quiet);
  s.hero(1.1, 47.6, 0); s.samurai.resting = true; for (const n of Object.keys(TABLE)) s.folk.get(n).gaze = s.samurai.position; s.partner = 'Genzo'; s.cut({ eye: [5.6, 2.6, 43.4], look: [0.8, 1.7, 49.4], fov: 46, drift: [-0.12, 0.02, 0.02] }); await s.wait(2);
  await s.say('Genzo', 'To the man with the firewood. This morning he was a stranger. Now every door in Kasumi has its bell again.', { still: true }); for (const n of ['Ren', 'Daigo', 'Nami']) s.folk.get(n).pose = 'cheer'; s.sound()?.on('round'); await s.wait(2); for (const n of ['Ren', 'Daigo', 'Nami']) s.folk.get(n).pose = 'stand';
  await s.say('Ren', 'Forty-three lanterns! I counted them twice. Setsu says there has to be one more.'); await s.say('O-Kiku', 'Where is that girl? Her tea is getting cold.'); await s.note('Nobody has seen Setsu since the sun touched the mountain. It is still touching it.'); await s.say('Ren', 'It always does that.', { close: 0.85 });
  s.music(null); s.sound()?.on('quake'); s.rumble = 1; await s.wait(1.6); s.rumble = 0.2; await s.note('The ground hums. The cups tremble on the table. Nobody looks up. Nobody ever has.');
  const b = await s.choose(['Tell them.', 'Let them finish their tea.']); if (b) { await s.say('O-Kiku', 'We finished it long ago, dear. Say it.', { close: 0.8 }); } s.tint('ink', 0.35); await s.say('Kage', 'Ten years ago, on Lantern Night, the mountain came down on Kasumi.'); await s.say('Kage', 'There was a bell to warn you. The boy who should have rung it had run away that afternoon. He wanted to be somebody.'); s.music('names'); await s.wait(1.4); await s.say('Kage', 'Nobody got out.', { close: 0.75 }); await s.wait(2.6);
  // Five small silences, said aloud at last.
  const each = async (n, text) => { const f = s.folk.get(n), a = f.yaw; f.pose = 'sad'; const e = f.eyes; s.cut({ eye: [e.x + Math.sin(a - 0.4) * 1.7, e.y + 0.02, e.z + Math.cos(a - 0.4) * 1.7], look: [e.x, e.y - 0.08, e.z], fov: 32, drift: [Math.sin(a) * -0.03, 0, Math.cos(a) * -0.03] }); s.sound()?.chime(0.2 + Object.keys(TABLE).indexOf(n) * 0.12); await s.say(n, text, { still: true }); };
  await each('O-Kiku', 'The well tasted of earth. I made a joke.'); await each('Daigo', 'The ground was singing. I was afraid they would laugh.'); await each('Nami', 'The spring had stopped. I filled the pond at night, so nobody would see.'); await each('Tetsu', 'The bell was cracked. I told nobody.'); await each('Iwao', 'And I saluted the boy.');
  await s.say('Kage', 'Each of you had one piece. I had the bell.', { close: 0.8 }); await s.wait(1.6); await s.say('Ren', '...That\'s why my shoes never get too small.', { close: 0.7 }); await s.wait(2.4); await s.say('O-Kiku', 'Don\'t look so sad, boy. It was a lovely evening. We had it three thousand times.', { close: 0.8 });
  s.weather(0, 0.25); s.show.rain = 0; await s.say('Genzo', 'And who keeps the sun from going down?'); await s.say('Iwao', 'There is somebody in the arena. She wears ice, and she will not let the bell ring.'); await s.say('Kage', 'Yuki. My sister. (He gets up.) You call her Setsu.'); s.samurai.resting = false; await s.say('Iwao', 'Go, bell-ringer. We\'ll wait. We are good at it.'); s.life.line('Ren', 'Kage! Don\'t be mean to her!', 4);
  s.weather(0, 0.4); s.music('frost'); s.marks = [[0.4, 3, 20]]; await s.reach(0.4, 21, 5, 'Go to the arena'); s.hold(); await s.talk.fade('#000', 1); s.festival(false);
}

// ---- 6. The bell, and goodbye ----
const LAST = [ // where, and what they say. The nearest one is always the next.
  ['Iwao', 2.9, 72, -PI / 2, async (s) => { await s.say('Iwao', 'Coming in was allowed, boy. (He salutes.) Going out, too.'); }],
  ['Nami', -1.4, 66.5, PI / 2, async (s) => { await s.say('Nami', 'The pond is clear tonight. I can see all the way down. I can see me.'); }],
  ['Tetsu', 3.1, 60.4, -PI / 2, async (s) => { const d = s.folk.get('Daigo'), t = s.folk.get('Tetsu'); s.two(d.position, t.position, { far: 3, side: -1 }); await s.say('Daigo', 'Three thousand seeds, Tetsu. And with every single one of them I thought about you.', { still: true }); await s.wait(0.8); await s.say('Tetsu', 'I know. I dropped the hammer on purpose. Every time.', { still: true }); d.leave(4); }],
  ['O-Kiku', 3.6, 53, -PI / 2, async (s) => { await s.say('O-Kiku', 'Do you hear that? Somebody is spilling water on my doorstep. Two cups, then. (She laughs.) You should eat more, Haru.'); }],
  ['Genzo', 3.2, 47, -PI / 2, async (s) => { await s.say('Genzo', 'You gave my son back to me. Twice. Look after yourself. Somebody has to.'); }],
  ['Ren', 0.6, 43.4, 0, async (s) => { await s.say('Ren', 'Is it like falling asleep?'); await s.say('Haru', 'Just like that.'); await s.say('Ren', 'I wanted to stay up until the end.', { close: 0.8 }); await s.say('Haru', 'You did.', { close: 0.8 }); s.sound()?.chime(0.95); await s.note('He puts his silver bell into Haru\'s hand and closes his fingers around it.'); await s.say('Ren', 'I\'m good at names, you know. But yours was better.', { close: 0.75 }); }],
  ['Setsu', -1.7, 40.6, PI / 2, async (s) => { s.music('haru'); await s.say('Setsu', 'Forty-four. All lit.'); await s.say('Haru', 'Yuki...'); await s.say('Setsu', 'Live a long time. Somebody has to remember how the tea tasted.', { close: 0.8 }); await s.say('Setsu', 'It\'s late, little brother. I\'ll go ahead and put the light out.', { close: 0.7 }); }],
];
async function farewell(s) {
  await s.talk.fade('#000', 0); s.brawl.clear(); s.dropProps(); s.clearPeople(); faces(s); s.weather(0, 0.5); s.show.stars = 0.35; s.music(null); s.base = 7; s.calls = false; s.zones = [[-20, -40, -20, -40, 5]]; s.edges = ['One more thing to do.']; s.hero(-20.2, -39.8, to({ x: -20.2, z: -39.8 }, { x: -24, z: -44 })); s.person('Setsu', -18.7, -40.8, to({ x: -18.7, z: -40.8 }, { x: -24, z: -44 }));
  const yb = s.solid.floor(-20.2, -39.8, 7, true); s.cut({ eye: [-16.4, yb + 1.6, -36.6], look: [-23, yb + 2.3, -43], fov: 46, drift: [-0.06, 0.01, -0.05] }); await s.talk.clear(1.2); await s.say('Setsu', 'If it rings, I can\'t hold the evening any longer.', { still: true }); await s.say('Haru', 'I know. But this time they\'ll hear it. This time nobody is alone in the house.', { still: true }); await s.say('Setsu', 'Together?', { still: true });
  await s.use(-21.2, -41, 'Ring the bell', { r: 4, goal: 'Ring the great bell of Kasumi' }); s.cut({ eye: [-19.2, yb + 1.1, -39.4], look: [-24, yb + 2.7, -44], fov: 50, drift: [0.03, 0.02, 0.03] }); await s.wait(0.6); s.sound()?.toll(1.1); s.rumble = 0.8; s.curtain.pulse(-24, -44, 1); await s.wait(3); s.rumble = 0; s.sound()?.toll(0.7); s.curtain.pulse(-24, -44, 1); await s.wait(2.4);
  // The street, for the last time. Everybody has come out.
  await s.talk.fade('#000', 1); s.base = 3; village(s, { without: Object.keys(FOLK), calm: false }); s.festival(true); const CROWD = { Goro: [3.8, 80.4, -2], Isamu: [-1.4, 80.8, 1.8], Tomo: [4, 78.8, -1.8], Saburo: [-1.8, 79, 1.7], Kohana: [4.3, 70, -1.6], Mitsu: [-2.2, 70, 1.6], Ume: [-2.4, 71.4, 1.5], Riku: [4, 64, -1.7], Shizu: [-2, 62.6, 1.6], Kenji: [4.1, 57.4, -1.7], Sayo: [-2.2, 57, 1.5], Jiro: [-2.4, 50.4, 1.5], Fumi: [-2.2, 47.6, 1.6], Aki: [-1.4, 47, 1.7], Hana: [2.2, 41.8, -0.4], Taro: [1.4, 41.2, -0.2] };
  s.life.open(Object.keys(CROWD), CROWD); s.life.still = true; for (const [n, x, z, yaw] of LAST) s.person(n, x, z, yaw); s.person('Daigo', 1.6, 60.2, PI / 2); s.weather(0, 0.45); s.show.stars = 0.5; s.show.fireflies = 1; s.zones = [[1, 84, 1, 38, 6]]; s.edges = ['They are all still here. I\'ll walk to the end.']; s.hero(1, 83, PI); s.music('farewell'); await s.talk.clear(1.4); s.life.line('Goro', 'There he is! Good night, bell-ringer!', 4);
  const left = new Set(LAST.map(([n]) => n)), gone = new Set(), total = left.size; let step = 0; const GOOD = ['Good night!', 'Thank you for the bells!', 'Sleep well!', 'It was a lovely evening.', 'Good night, Haru!'];
  const fading = s.until(() => { for (const n of Object.keys(CROWD)) { const f = s.folk.get(n); if (!f || gone.has(n)) continue; if (s.free && f.position.distanceTo(s.samurai.position) < 4.2) { gone.add(n); f.gaze = s.samurai.position; f.pose = 'cheer'; s.life.line(n, GOOD[gone.size % GOOD.length], 2.6); s.wait(1.4).then(() => { f.pose = 'stand'; f.leave(3.2); s.sound()?.chime(0.3 + Math.random() * 0.6); }); } } return !left.size; });
  for (const [n, x, z, , say] of LAST) {
    await s.use(x, z, n === 'Tetsu' ? 'Say goodbye to Tetsu and Daigo' : `Say goodbye to ${n}`, { r: 2.8, goal: n === 'Setsu' ? 'Setsu is waiting under the last lantern' : 'Say goodbye. There is no hurry' }); const f = meet(s, n); s.partner = n; await say(s); f.gaze = s.samurai.position; f.leave(n === 'Ren' || n === 'Setsu' ? 5 : 3.4); s.sound()?.chime(0.4 + step * 0.08); s.curtain.pulse(x, z, 0.7); left.delete(n); step++; await s.wait(n === 'Setsu' ? 5.4 : 2.2); s.dim(step / total); s.weather(0, 0.45 + step / total * 0.4);
  }
  await fading; s.music(null); s.festival(false); s.hold();
  // Ten years come in one breath.
  s.sound()?.on('quake'); s.sound()?.on('ko'); s.show.letters = 0.5; s.over(9, (k) => { s.ruin(k); s.rumble = 0.9 * (1 - k); s.sun(k); s.weather(0, 0.85 * (1 - k)); s.tint('ash', k); }); await s.fly([[1, 3, 44], [2, 7, 56], [4, 14, 74], [2, 20, 92]], [[1, 3, 60], [0, 2, 66], [0, 1, 50], [0, 0, 40]], 11, { fov: 52, to: 46 }); s.rumble = 0; s.show.letters = 0; s.show.stars = 0; await s.talk.fade('#000', 1.6);
}

// ---- 7. What is left ----
const REMAINS = [[4.4, 53.2, 'Look at the tea stall', 'Two cups, one inside the other. The upper one is clean.'], [-4.2, 50.6, 'Look at the smithy', 'The fire has been cold for ten years. On the anvil lies a small bell, finished.'], [3.9, 73, 'Look at the gate', 'Somebody has oiled the hinges.'], [-1.9, 40.9, 'Look at the ladder', 'Forty-four lanterns, washed white by the rain. On one of them the ink is still wet.'], [11, 40, 'Look at the doorpost', 'Knife marks, to show how tall a boy is. They are all on the same line. Haru cuts one more, a hand higher.']];
async function ruin(s) {
  s.brawl.clear(); s.clearPeople(); s.dropProps(); s.life.close(); s.calls = false; faces(s); s.base = 3; s.ruin(1); s.dim(1); s.sun(1); s.bright = 0.92; s.weather(0, 0); s.tint('ash', 1); s.show.rain = 0.5; s.mist = 0.12; s.curtain.shafts = 0.15; s.music('ruin'); s.zones = OPEN; s.edges = ['Not yet. One more thing to do.']; s.hero(1, 76, PI); await s.talk.clear(2.6); s.cut({ eye: [2.8, 1.6, 79.6], look: [0.6, 2.2, 60], fov: 50, drift: [0, 0.02, -0.06] }); await s.note('Kasumi, ten years after the mountain fell.'); await s.note('No smoke. No voices. The lanterns are only paper.');
  for (const [x, z, label, text] of REMAINS) { const q = { x, z, r: 2.4, label, quiet: true, done: async () => { s.near.splice(s.near.indexOf(q), 1); const goal = s.goalNow, marks = s.marks; s.hold(); await s.note(text); s.go(goal); s.marks = marks; } }; s.near.push(q); }
  await s.use(1, 45.4, 'Open the bundle', { r: 2.4, goal: 'Carry the bundle to the middle of the street' }); s.near = s.near.filter((q) => !q.quiet); s.hero(1, 47, PI); s.samurai.resting = true; s.prop(props.tablets(43, { gap: 0.24, perRow: 9 }), 1, s.solid.floor(1, 44.6, 3, true), 44.6, 0);
  s.cut({ eye: [3.4, 2.4, 42.6], look: [1, 1.3, 45.4], fov: 38, drift: [-0.05, 0, 0.02] }); await s.wait(1.6); await s.note('There was never any firewood. Forty-three small boards, and on each of them a name. He carved four every winter.'); await s.note('He stands them up in the street, one by one, where everybody used to be.'); await s.talk.fade('#000', 1.2);
  await s.talk.letters(['Ren. Genzo. O-Kiku.', 'Daigo. Tetsu. Nami.', 'Iwao.', 'Goro. Ume. Taro. Hana.', 'Everybody.', 'And Yuki.'], 9); await s.wait(1.6); s.show.rain = 0; s.bright = 0; s.sun(0); s.tint('ash', 0.45); s.music('haru');
  s.cut({ eye: [1.6, 2.5, 41.2], look: [1, 1.5, 46], fov: 42, drift: [-0.02, 0.01, 0.05] }); await s.talk.clear(2.4); await s.note('It stops raining. A still evening. He sits there until it gets dark.'); s.music(null); await s.wait(2.6); s.sound()?.laugh(); await s.wait(2.8); await s.say('Haru', '...I can hear you.', { still: true }); s.sound()?.chime(0.95); await s.wait(1.4); s.music('farewell');
  await s.fly([[1.2, 2.4, 40.6], [3, 8, 50], [1, 22, 78], [0, 34, 104]], [[1, 1.8, 47], [1, 1, 48], [0, 0, 46], [0, 0, 30]], 14, { fov: 42, to: 54, hold: true }); await s.talk.fade('#000', 2.4); await s.talk.credits([...NAMES, 'Yuki', 'Haru'], ['KAGE', 'The people of Kasumi', '', 'Everything you saw and heard', 'was written in code.', '', 'Thank you for ringing the bell.']);
  s.samurai.bare(null); s.rival.bare(null); s.ruin(0); s.dim(0); s.mist = 0; s.data = { done: [], eye: false }; s.keep();
}

FOLK.Crow = { color: '#ffb52e', kanji: '鴉' }; FOLK.Frost = { color: LOOKS[1].aura, kanji: '霜' };
// [name for saving, scene, title over the map]
export const TALE = [['road', road, 'The road'], ['arrive', arrive, 'Behind the mist'], ['hub', hub, 'Five neighbours'], ['feast', feast, 'Lantern Night'], ['yuki', yuki, 'The winter in the arena'], ['farewell', farewell, 'Good night, Kasumi'], ['ruin', ruin, 'What is left']];
