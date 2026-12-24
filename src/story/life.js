import * as THREE from 'three';
import { FOLK } from './folk.js';

// Everybody who is not in the story but makes it a village: fishers, walkers, children, people around a fire.
// They all wear the one body from body.js. They talk over their shoulder as he passes; nobody ever stops him.
const PI = Math.PI, SKIN = ['#eebf9c', '#d29a76', '#c18c66', '#e4b48e', '#b57c55'], HAIR = ['#1c1318', '#2a1c18', '#3a2016', '#8f8f98', '#15131f'];
const CLOTH = [['#5a3b52', '#b98a3a'], ['#2f5a66', '#cdbb8e'], ['#6b4a2c', '#4a6a3a'], ['#38476e', '#9c3a18'], ['#7a3b34', '#c9a15a'], ['#46603a', '#6b2f35'], ['#5b5468', '#a33a24'], ['#8a6a34', '#2f4a66']];
const dress = (i, kind, more) => { const [robe, belt] = CLOTH[i % 8], child = kind === 'child', woman = kind === 'woman'; return { extra: true, kanji: '村', color: '#d8c9a8', kind, size: (child ? 0.7 : woman ? 0.92 : 1) + (i * 7 % 5) * 0.016, head: child ? 1.26 : 1.06, skin: SKIN[i % 5], hair: child ? 'short' : woman ? ['bun', 'long', 'tied'][i % 3] : ['topknot', 'tied', 'short'][i % 3], hairC: more?.face?.old ? '#96969e' : HAIR[i % 5 === 3 ? 0 : i % 5], pin: ['#d8453a', '#7fe0d0', '#e2b04a'][i % 3], bandana: false, robe, pattern: [[10, 5, 2, 11, 6, 7, 8, 1][(i * 3 + (i > 7 ? 2 : 0)) % 8], 0], belt, under: '#a59c8a', dyes: ['#d9cfae', '#d8a646', '#d8a646', '#8a6a44'], legs: woman ? undefined : '#33303a', sleeve: woman ? 1 : 0.7, bow: child, ...more, face: { eye: ['#7a5236', '#3f6f8a', '#5a7a4a', '#6a4a7a'][i % 4], glow: '#c8a870', child, lash: woman, brow: i % 2 ? 'kind' : 'soft', thick: woman ? 4.8 : child ? 5.5 : 8, smile: 0.35 + (i % 3) * 0.15, ...more?.face } }; };
// name: [kind, more]
Object.assign(FOLK, Object.fromEntries([['Ume', 'woman', { face: { old: true }, stoop: 0.1 }], ['Kenji', 'man'], ['Hana', 'child'], ['Goro', 'man', { hold: 'rod', strawHat: true }], ['Shizu', 'woman', { hair: 'long' }], ['Taro', 'child'], ['Mitsu', 'woman', { apron: '#8d8068' }], ['Isamu', 'man', { hold: 'rod', face: { old: true } }], ['Fumi', 'woman'], ['Saburo', 'man', { wide: 1.1, towel: '#a9a596' }], ['Aki', 'child', { hair: 'tied' }], ['Jiro', 'man', { hold: 'broom' }], ['Kohana', 'woman', { hair: 'long', sleeve: 1.2 }], ['Riku', 'man', { towel: '#7a8496' }], ['Sayo', 'woman', { pack: '#6b5a7a' }], ['Tomo', 'man', { face: { old: true }, stoop: 0.12 }]].map(([n, kind, more], i) => [n, dress(i, kind, more)])));

// at: [x, z, yaw, pose]. way: points he walks along, there and back again. run: his speed. with: whom he talks to.
const seat = (a) => { const q = a / 57.3; return [-13 + Math.sin(q) * 2.4, 90 + Math.cos(q) * 2.4, q + PI, 'sit']; };
const PEOPLE = {
  Goro: { at: [-24.35, 18.4, PI, 'stand'], say: ['Shh. The big one is thinking.', 'I haven\'t caught anything today. Best day of my life.'], talk: ['Forty years I\'ve been fishing here. I know every fish by name.', 'And they know mine. That\'s the problem.'] },
  Isamu: { at: [-15.4, 12.8, -PI / 2, 'stand'], say: ['The water is lower than yesterday. Or I am taller.', 'Goro talks to them. That\'s why they leave.'] },
  Tomo: { at: seat(20), with: 'Saburo', say: ['...and then the horse sat DOWN. In the soup.', 'I am telling you, it was THIS big.'], talk: ['Sit, traveller! We are deciding what is the best smell in the world.', 'Saburo says rain. He is wrong. It is somebody else\'s supper.'] },
  Saburo: { at: seat(95), with: 'Tomo', say: ['You told it differently last night!', 'A horse does not sit.'] },
  Mitsu: { at: seat(165), with: 'Ume', say: ['If I hear about that horse once more...', 'The rice is ready when I say it is ready.'] },
  Ume: { at: seat(235), with: 'Mitsu', say: ['In my day the horses were politer.', 'Eat something, you look like a fence post.'] },
  Riku: { at: seat(305), with: 'Tomo', say: ['Tomorrow I\'ll fix the cart. I said that yesterday.', 'Look at that sky. It just doesn\'t want to end.'] },
  Kenji: { at: [3.4, 34, 0], way: [[3.4, 34], [3.7, 48.6], [3.2, 60], [3.6, 71.5]], say: ['Evening! Mind the cart.', 'Lantern Night! I still have to buy oil.'] },
  Shizu: { at: [-1.7, 70, PI], way: [[-1.7, 70], [-2.1, 56.8], [-1.6, 45], [-1.9, 32]], say: ['Good evening. What a hat!', 'Smell that? Somebody is burning sugar.'] },
  Sayo: { at: [3.9, 66, PI], way: [[3.9, 66], [3.4, 52.5], [3.7, 36], [2.4, 26]], say: ['Persimmons! Last ones of the year!', 'You carry a lot of firewood for one man.'] },
  Hana: { at: [-1, 27, 0], way: [[-1, 27], [2.6, 30.5], [3.2, 26.2], [0.2, 23.8]], run: 3.1, say: ['Can\'t catch me!', 'You\'re it! No, YOU\'RE it!'] },
  Taro: { at: [2.2, 25, 0], way: [[0.2, 23.8], [-1, 27], [2.6, 30.5], [3.2, 26.2]], run: 2.9, say: ['Wait for ME!', 'Is that a real sword?'] },
  Aki: { at: [-2.4, 58.6, PI / 2 + 0.5], with: 'Fumi', say: ['Mama, that man has a DRAGON.', 'I lost a tooth. Want to see?'] },
  Fumi: { at: [-1.6, 59.4, -2.4], with: 'Aki', say: ['Don\'t stare, Aki.', 'Setsu has written our lanterns already. Such a lovely hand.'] },
  Jiro: { at: [6.4, 31.4, -PI / 2, 'sweep'], say: ['Leaves. Every evening the same leaves.', 'The inn is full tonight. It is always full.'] },
  Kohana: { at: [4.6, 72.4, -PI / 2], say: ['Radishes, turnips, good advice!', 'New face! Welcome to Kasumi.'], talk: ['Take one, it\'s a gift. Everyone in Kasumi gives too much.', 'You\'ll see. It\'s hard to leave.'] },
};
// What the neighbours call after him until he really talks to them.
const CALLS = { Iwao: ['Coming in is allowed.', 'Mind the step.'], Nami: ['Mind the buckets, please.', 'Please don\'t throw stones into the pond.'], 'O-Kiku': ['Two cups, always two!', 'You look like a man who forgets to eat.'], Tetsu: ['Don\'t touch that. Or that.', 'I\'m late with something...'], Daigo: ['Feel that? The ground is singing!', 'Tomorrow they\'ll all be up!'], Genzo: ['A good evening for a walk.'], Ren: ['It\'s Lantern Night!', 'Did you see the lanterns?', 'I\'m going to stay up until the end.'], Setsu: ['Forty-three. One to go.', 'Hold still, brush...'] };

const V = new THREE.Vector3();
export class Life {
  #here = new Map(); #bubbles = []; #quiet = 0; on = false;
  constructor(s, root) {
    this.s = s; for (let i = 0; i < 3; i++) { const el = document.createElement('div'); el.className = 'life-line'; root.append(el); this.#bubbles.push({ el, t: 0, who: null }); }
  }
  // Everybody takes his place. only: names, or all of them.
  open(only = Object.keys(PEOPLE), places = {}) { // places: somewhere else for tonight, and then nobody walks about
    this.close(); this.on = true; this.still = false;
    for (const n of only) { const P = places[n] ? { say: PEOPLE[n].say, at: places[n] } : PEOPLE[n], [x, z, yaw, pose = 'stand'] = P.at, f = this.s.person(n, x, z, yaw, pose); this.#here.set(n, { f, P, said: -99, i: 0, leg: 1, wait: Math.random() * 3, beat: Math.random() * 6 }); if (P.talk) this.#chat(n, f, P); }
  }
  // Talking is an offer: a small sign, never a stop.
  #chat(n, f, P) { const spot = { get x() { return f.position.x; }, get z() { return f.position.z; }, r: 2.4, label: `Talk to ${n}`, quiet: true, done: async () => { const { s } = this, goal = s.goalNow; s.near.splice(s.near.indexOf(spot), 1); s.hold(); s.partner = n; s.samurai.speed = 0; for (const t of P.talk) await s.say(n, t); s.go(goal); } }; this.s.near.push(spot); }
  close() { this.on = false; for (const n of this.#here.keys()) if (this.s.folk.has(n)) this.s.gone(n); this.#here.clear(); for (const b of this.#bubbles) { b.t = 0; b.el.classList.remove('is-on'); } this.s.near = this.s.near.filter((q) => !q.quiet); }
  names() { return [...this.#here.keys()]; }
  // Puts words over somebody's head while everything goes on.
  line(who, text, seconds = 3.4) { const b = this.#bubbles.find((q) => q.who === who) ?? this.#bubbles.reduce((a, q) => (q.t < a.t ? q : a)); b.who = who; b.t = seconds; b.el.textContent = text; b.el.classList.add('is-on'); const f = this.s.folk.get(who); if (f) f.talking = Math.min(2.2, text.length * 0.05); }
  update(dt) {
    const { s } = this, hero = s.samurai.position, free = s.free && !s.brawl.awake.length; this.#quiet -= dt;
    if (this.on) for (const [n, q] of this.#here) {
      const { f, P } = q; if (!s.folk.has(n)) { this.#here.delete(n); continue; } const far = Math.hypot(f.position.x - hero.x, f.position.z - hero.z);
      if (P.way && !f.walking && (q.wait -= dt) < 0) { const to = P.way[q.leg]; q.leg = (q.leg + 1) % P.way.length; if (!P.run && q.leg === 0) P.way.reverse(); q.wait = P.run ? 0.1 : 1 + Math.random() * 5; f.walk([to], P.run ?? 1.15 + (n.length % 3) * 0.12); }
      if (P.with && (q.beat -= dt) < 0) { q.beat = 3 + Math.random() * 5; const o = s.folk.get(P.with); if (o) { f.gaze = o.position; f.talking = 1 + Math.random() * 1.8; if (free && far < 11 && far > 4 && this.#quiet < 0) { this.#quiet = 4; this.line(n, P.say[q.i++ % P.say.length]); } } }
      if (!this.still && free && far < 4.4 && s.clock - q.said > 24 && this.#quiet < 0) { q.said = s.clock; this.#quiet = 3.2; f.gaze = hero; this.line(n, P.say[q.i++ % P.say.length]); }
      else if (far > 7 && f.gaze === hero) f.gaze = null;
    }
    // The neighbours call too.
    if (free && this.#quiet < 0 && s.calls !== false) for (const [n, lines] of Object.entries(CALLS)) { const f = s.folk.get(n); if (!f || f.group.visible === false) continue; this.said ??= {}; const far = f.position.distanceTo(hero); if (far < 5 && far > 1.2 && s.clock - (this.said[n] ?? -99) > 30) { this.said[n] = s.clock; this.#quiet = 3.4; this.line(n, lines[Math.floor(Math.random() * lines.length)]); break; } }
    for (const b of this.#bubbles) { b.t -= dt; const f = s.folk.get(b.who); if (b.t < 0 || !f || !s.free) { b.el.classList.remove('is-on'); continue; } V.copy(f.eyes); V.y += 0.42; V.project(s.camera); const ok = V.z < 1 && Math.abs(V.x) < 1.05; b.el.style.visibility = ok ? 'visible' : 'hidden'; if (ok) b.el.style.transform = `translate(-50%, -100%) translate(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - V.y) / 2 * innerHeight).toFixed(1)}px)`; }
  }
  // 0..1: how many people one hears here.
  get loud() { if (!this.on) return 0; const h = this.s.samurai.position; let sum = 0; for (const { f } of this.#here.values()) sum += Math.max(0, 1 - Math.hypot(f.position.x - h.x, f.position.z - h.z) / 26); return Math.min(1, sum / 5); }
}
