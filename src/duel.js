import * as THREE from 'three';
import { Aura } from './aura.js';
import { T } from './finale.js';
import { Chain } from './finale-rule.js';
import { B } from './buttons.js';
import { clamp, lerp, smooth } from './kit.js';
import { LOOKS } from './looks.js';
import { MOVES } from './sword.js';
import { HEALTH, HITS, judge, ROUND, WINS } from './rules.js';
import { U } from './surface.js';
import { height, PLACES } from './world/terrain.js';

// Two samurai, two phones, one arena: the lobby, the rounds, who hits whom, and the camera. The numbers are in rules.js.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EDGE = 14.5, APART = 0.95, START = 2.1, SWEET = 1.45, REACH_IN = 1.5; // metres: the rim of the arena, how close two bodies get, where they begin,
// the distance a cut looks and lands best at, and how far an attacker is helped to get there
const LIGHT = 0, KAGE = 2.1, YUKI = 4.5, MOON = 6.9, CLASH = 9.0, READY = 10.7; // seconds: the lanterns, one comes, the other falls, both before the moon, steel, begin
const FIRE = LOOKS.map((l) => { const c = new THREE.Color(l.aura); return V(c.r, c.g, c.b).addScalar(0.05).multiplyScalar(0.55); });

const FREE = new Set(['flash', 'phantom', 'impact', 'moonflip', 'retreat']); // these go their own way
// When a move first hurts, and how far it carries him until then.
export const PLAN = Object.fromEntries(Object.entries(HITS).filter(([name]) => !FREE.has(name)).map(([name, h]) => {
  const m = MOVES[name], when = Math.min(...m.events.filter(([, e]) => h.at[e]).map(([t]) => t)), [a, b, v] = m.lunge ?? [0, 1, 0]; let far = 0;
  for (let t = 0; t < when; t += 0.005) if (t > a && t < b) far += Math.sin(Math.PI * (t - a) / (b - a)) * v * 0.005;
  return [name, { when, far }];
}));

export class Duel {
  on = false; state = 'off'; #t = 0; #time = ROUND; #round = 1; #side = V(0, 0, 1); #eye = V(); #look = V(); #fresh = true; #later = []; #held = [0, 0]; #missing = new Set(); #paused = false; #turned = [0, 0]; #idle = 0; #shot = null;

  // players: two Player objects. ui: duel-ui.js. onLeave: to the main menu, which is another page, so nothing is tidied up here.
  // finale: finale.js, the pictures of the special moves. titles: titles.js.
  constructor({ players, camera, fx, input, ui, onLeave, finale, titles, victory }) {
    Object.assign(this, { camera, fx, input, ui, onLeave, finale, titles, victory });
    this.men = players.map((player, i) => ({ i, player, body: player.samurai, look: LOOKS[i], aura: new Aura(LOOKS[i].aura), health: HEALTH, wins: 0, combo: 0, hurtFor: 0, dealt: 0, push: V(), pull: null, ready: false, chain: new Chain() }));
    this.group = new THREE.Group(); this.group.add(...this.men.map((m) => m.aura.group));
    input.addEventListener('phone', ({ detail: { seat, on } }) => {
      if (on) this.paint(seat);
      if (!this.on) return;
      if (this.state === 'lobby') this.men[seat].ready = false;
      // A phone that drops out stops the fight, so nobody loses to bad Wi-Fi.
      else if (!on) { this.#missing.add(seat); this.#pause(); }
      else if (this.#missing.delete(seat)) this.#pause();
    });
  }

  // Gives a phone its fighter's colour and name.
  paint(seat) { const { name, kanji, aura } = LOOKS[seat]; this.input.phone?.tell(seat, { fighter: { name, kanji, aura } }); }
  // Films play on without a phone; the fight itself waits. Asked whenever a phone comes or goes, a round begins or a finale ends.
  #pause() {
    if (this.special || !['ready', 'fight'].includes(this.state)) return;
    const [seat] = this.#missing;
    if (seat !== undefined) { this.#paused = true; this.titles?.clear(); this.ui.banner('Paused', `${LOOKS[seat].name}'s phone is gone. Waiting for it.`, LOOKS[seat].aura); this.#freeze(true); }
    else if (this.#paused) { this.#paused = false; this.ui.banner(''); if (this.state === 'ready') this.#t = 0; this.#freeze(this.state !== 'fight'); }
  }
  #freeze(on) { for (const m of this.men) m.player.frozen = on; }

  open(links) {
    this.on = true; this.state = 'lobby'; this.input.duel = true; this.#fresh = true;
    for (const m of this.men) { m.ready = false; m.wins = 0; m.body.group.visible = true; m.body.glow(1); m.body.sword.ready = true; m.player.foe = this.men[1 - m.i].body; m.body.gaze = m.player.foe.position; }
    U.uHeroFire.value.copy(FIRE[0]); U.uRivalFire.value.copy(FIRE[1]);
    this.#place(); this.#freeze(true);
    this.ui.lobby({ qr: links?.[0]?.qr ?? null, link: links?.[0]?.link, online: !!links?.[0]?.room, fighters: LOOKS.map((l) => ({ name: l.name, kanji: l.kanji, title: l.title, color: l.aura })), onBack: this.onLeave });
  }

  #place() {
    const { arena } = PLACES;
    for (const m of this.men) {
      const x = arena.x + (m.i ? START : -START), s = m.body;
      s.position.set(x, m.player.solid.floor(x, arena.z, arena.y + 3), arena.z); s.yaw = m.i ? -Math.PI / 2 : Math.PI / 2; s.speed = 0;
      m.player.reset(); s.settle(); s.suffer('wary'); s.grounded = true;
      Object.assign(m, { health: HEALTH, combo: 0, hurtFor: 0, dealt: 0 }); m.push.set(0, 0, 0); m.pull = null;
    }
    this.#later = [];
  }

  #begin() { // a round
    this.#place(); this.#freeze(true); this.state = 'ready'; this.#t = 0; this.#time = ROUND;
    this.men.forEach((m) => { this.ui.health(m.i, 1); this.ui.wins(m.i, m.wins); }); this.ui.timer(ROUND);
    if (this.titles) this.titles.round(this.#round); else this.ui.banner(`Round ${this.#round}`); this.fx.heard.push(['round']); this.#pause();
  }
  #match() { this.#round = 1; for (const m of this.men) { m.wins = 0; m.player.scripted = false; m.body.bow = 0; m.body.sword.ready = true; } this.#turned = [0, 0]; this.ui.hud({ fighters: LOOKS.map((l) => ({ name: l.name, kanji: l.kanji, color: l.aura })) }); this.#begin(); }

  // For tests: straight into the first round.
  quick() { this.#enter(); U.uLantern.value = this.lamplight; for (const m of this.men) { m.body.group.visible = true; m.body.glow(1); this.shown = [1, 1]; } U.uHeroFire.value.copy(FIRE[0]); U.uRivalFire.value.copy(FIRE[1]); this.#match(); }

  // Before the effects take this frame's sword events away. real: seconds on the clock.
  update(real) {
    this.#t += real; if (this.victory?.on) this.victory.update(real);
    const { state, men, ui } = this, t = this.#t;
    if (state === 'lobby' || state === 'over') this.#listen();
    if (state === 'lobby') {
      for (const m of men) {
        const own = this.input.who(m.i), here = own.phone !== null || own.pads.length || own.keys, device = own.phone !== null ? (this.input.phone.isDirect?.(own.phone) ? 'Phone directly' : 'Phone') : own.pads.length ? 'Gamepad' : 'Keyboard';
        ui.slot(m.i, { ready: m.ready, status: !here ? 'Waiting for a phone' : m.ready ? 'Ready' : own.phone !== null || own.pads.length ? `${device} connected. Press ✕ when ready` : 'No phone yet. Or press K to use the keyboard' });
      }
      if (men.every((m) => m.ready)) this.#enter();
      return;
    }
    if (this.special) return this.#special(real);
    if (state === 'entrance') return this.#perform(real);
    if (this.#paused) return;
    if (state === 'ready') {
      if (t > 1.3) { this.called = true; if (this.titles) this.titles.fight(); else ui.banner('Fight'); this.fx.heard.push(['fight']); this.state = 'fight'; this.#freeze(false); this.#t = 0; }
      return;
    }
    if (state === 'fight') {
      if (this.called && t > 0.7) { this.called = false; ui.banner(''); }
      this.#time = Math.max(0, this.#time - real); ui.timer(Math.ceil(this.#time));
      this.#strikes(real);
      const [a, b] = men; if (a.health <= 0 || b.health <= 0 || this.#time === 0) this.#finish();
    }
    // The last blow, a moment to understand it, then the winner's film.
    if (state === 'down' && this.winner && this.victory && t > 1.15) return this.#celebrate(real);
    if (state === 'down' && t > 3.4) this.#next();
  }
  // Another round, or the end of the match.
  #next() {
    const { men, ui } = this, best = men.find((m) => m.wins >= WINS);
    if (best) { this.state = 'over'; this.#t = 0; ui.banner(''); ui.over({ name: best.look.name, color: best.look.aura, onRematch: () => this.#match(), onMenu: this.onLeave }); }
    else { this.#round++; this.#begin(); }
  }

  // ---- the entrance: lanterns catch fire, he walks over the water, the other falls out of the sky, the moon, one clash ----
  #enter() {
    this.ui.hud({ fighters: [] }); this.ui.hide(); this.state = 'entrance'; this.#t = 0; this.done = new Set(); this.#freeze(true); this.#place(); this.lamplight ??= U.uLantern.value; U.uLantern.value = 0; this.cut = -1;
    const { arena } = PLACES; for (const m of this.men) { const s = m.body; m.player.scripted = true; s.sword.ready = false; s.sword.move = null; s.group.visible = false; s.position.set(arena.x + (m.i ? 6 : -11), this.#ground(arena.x), arena.z); s.settle(); m.aura.update(s.position, 0); s.glow(0); }
    U.uHeroFire.value.set(0, 0, 0); U.uRivalFire.value.set(0, 0, 0); this.shown = [0, 0];
  }
  #ground(x) { const { arena } = PLACES; return this.men[0].player.solid.floor(x, arena.z, arena.y + 3); }
  #perform() {
    const t = this.#t, { men, fx, titles } = this, { arena } = PLACES, [K, Y] = men.map((m) => m.body), once = (name, at, f) => { if (t >= at && !this.done.has(name)) { this.done.add(name); f(); } }, y = this.#ground(arena.x), dt = this.step ?? 0.016;
    // Fire runs down the avenue, gate by gate.
    [0.35, 0.85, 1.35].forEach((at, i) => once(`lamp${i}`, at, () => { this.light = (i + 1) / 3; fx.heard.push(['round']); fx.shake = 0.25 + i * 0.12; fx.pulses.push([arena.x, arena.z - 24 + i * 9, 0.8]); }));
    U.uLantern.value = lerp(U.uLantern.value, this.lamplight * (this.light ?? 0), 0.14); if (t < 0.3) this.light = 0;
    // Kage comes over the water, slowly, as if he had time.
    once('kage', KAGE, () => { K.group.visible = true; K.position.set(arena.x - 8.4, y, arena.z); K.yaw = Math.PI / 2; K.settle(); });
    if (t >= KAGE && t < MOON) { K.speed = t < YUKI + 0.4 ? 1.45 : lerp(K.speed, 0, 0.08); K.position.x = Math.min(arena.x - 4.4, K.position.x + K.speed * dt); K.position.y = K.floor = y; K.grounded = true; K.bow = 0.35 * (1 - smooth(KAGE + 1.1, KAGE + 1.7, t)); }
    once('name0', KAGE + 1.15, () => { titles?.name(0, men[0].look); fx.heard.push(['fight']); });
    // Yuki falls out of the night and the lake answers.
    once('yuki', YUKI, () => { titles?.clear(); Y.group.visible = true; Y.position.set(arena.x + 4.4, y + 13, arena.z); Y.yaw = -Math.PI / 2; Y.settle(); Y.sword.attack('plunge', true); fx.heard.push(['plunge']); });
    if (t >= YUKI && t < YUKI + 0.62) { const f = clamp((t - YUKI) / 0.62); Y.position.y = y + 13 * (1 - f * f); Y.floor = y; Y.grounded = false; Y.vy = -16; }
    once('land', YUKI + 0.62, () => { Y.position.y = Y.floor = y; Y.vy = 0; Y.grounded = true; Y.land(1); Y.sword.attack('landing', true); fx.burst(V(Y.position.x, y + 0.3, Y.position.z), 'frost'); fx.heard.push(['quake']); });
    once('name1', YUKI + 1.1, () => titles?.name(1, men[1].look));
    for (const m of men) { const from = m.i ? YUKI + 0.6 : KAGE + 1.1; this.shown[m.i] = lerp(this.shown[m.i], t > from ? 1 : 0, 0.05); m.body.glow(this.shown[m.i]); [U.uHeroFire, U.uRivalFire][m.i].value.copy(FIRE[m.i]).multiplyScalar(this.shown[m.i]); }
    // Before the moon. Both blades leave their sheaths.
    once('moon', MOON, () => { titles?.clear(); K.bow = 0; for (const m of men) { const s = m.body; s.position.set(arena.x + (m.i ? 2.9 : -2.9), y, arena.z); s.floor = y; s.speed = 0; s.yaw = m.i ? -Math.PI / 2 : Math.PI / 2; s.sword.move = null; s.sword.ready = false; s.settle(); } fx.heard.push(['float']); });
    once('draw0', MOON + 0.45, () => K.sword.attack('unsheathe', true)); once('draw1', MOON + 0.7, () => Y.sword.attack('unsheathe', true));
    if (t >= MOON && t < CLASH - 0.2) for (const s of [K, Y]) s.speed = 0;
    // One step, one cut, steel on steel.
    once('go', CLASH - 0.24, () => { for (const m of men) { m.body.sword.ready = true; m.body.sword.attack(m.i ? 'slant' : 'gustRight', true); } fx.heard.push(['dash']); });
    if (t >= CLASH - 0.2 && t < CLASH) { const f = clamp((t - CLASH + 0.2) / 0.2) ** 0.6; for (const m of men) m.body.position.x = arena.x + (m.i ? 1 : -1) * lerp(2.9, 0.62, f); }
    once('clash', CLASH, () => { const at = V(arena.x, y + 1.3, arena.z); fx.clash(at, V(0, 0, 1), true); fx.burst(at, 'ember'); fx.ink = 1; fx.heard.push(['clash'], ['parry']); titles?.clash(); for (const i of [0, 1]) this.input.phone?.buzz(i, [40, 30, 120]); });
    once('versus', CLASH + 0.24, () => titles?.versus(men.map((m) => m.look)));
    if (t >= CLASH + 0.12) { const f = 1 - (1 - clamp((t - CLASH - 0.12) / 0.7)) ** 3; for (const m of men) { m.body.position.x = arena.x + (m.i ? 1 : -1) * lerp(0.62, START, f); m.body.position.y = m.body.floor = y; } once('apart', CLASH + 0.3, () => { for (const m of men) m.body.suffer('wary'); }); }
    const pressed = men.some((m) => { const { bits, taps } = this.input.read(m.i), hit = (bits | taps) & 255 & ~this.#held[m.i]; this.#held[m.i] = bits; return hit; });
    if (t > READY || (pressed && t > 1)) { titles?.clear(); U.uLantern.value = this.lamplight; for (const m of men) { m.body.group.visible = true; m.body.glow(1); } U.uHeroFire.value.copy(FIRE[0]); U.uRivalFire.value.copy(FIRE[1]); this.#match(); } // any button skips it
  }

  // Both phones may press buttons here.
  #listen() {
    for (const m of this.men) {
      const { bits } = this.input.read(m.i), fresh = bits & ~this.#held[m.i]; this.#held[m.i] = bits;
      if (!fresh || this.#t < 0.4) continue;
      if (this.state === 'over') this.ui.steer(fresh);
      else if (fresh & (B.cross | B.square)) { m.ready = !m.ready; this.fx.heard.push(['pick']); }
    }
  }

  // Called by main.js when a player has pressed the last button of a named combo.
  named(i, combo) { if (this.state !== 'fight' || this.special) return; const done = this.men[i].chain.named(combo); if (done) this.begin(this.men[i], this.men[1 - i], done); }

  #strikes(real) {
    const blows = [];
    for (const a of this.men) {
      a.chain.tick(real);
      const b = this.men[1 - a.i], w = a.body.sword;
      a.hurtFor = a.body.hurt ? 0.12 : a.hurtFor - real; if (a.hurtFor <= 0) { a.combo = 0; b.dealt = 0; } // combo: hits he has taken in a row
      const plan = PLAN[w.move], p = a.body.position, q = b.body.position, far = Math.hypot(q.x - p.x, q.z - p.z);
      // A cut that begins within reach finds its man: the last step is measured for him, and he turns with the other until just before it lands.
      if (plan && w.events.includes('start') && !a.body.hurt) { const miss = far - plan.far - SWEET; a.pull = miss < REACH_IN ? { left: clamp(miss, -0.5, REACH_IN), time: Math.max(0.04, plan.when - 0.02) } : null; }
      if (plan && w.t < plan.when * 0.7) a.player.track();
      if (!plan || a.body.hurt) a.pull = null;
      for (const e of w.events) {
        if (e === 'dash') { const from = p.clone(); this.#later.push({ in: 0.15, do: () => { const d = a.body.position.clone().sub(from), k = clamp(b.body.position.clone().sub(from).dot(d) / (d.lengthSq() || 1)); if (this.#hit(this.#test(a, b, 'flash', 'flash', from.addScaledVector(d, k)))) this.fx.on('click', a.body); else a.body.dashed = null; } }); }
        else if (e === 'moon') { // it flies: it lands when it gets there, if he is still there
          const from = p.clone(), yaw = a.body.yaw; if (far < 16) this.#later.push({ in: far / 24, do: () => this.#hit(this.#test(a, b, 'moonflip', 'moon', from.clone().add(V(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(far)), 1.2)) });
        } else if (HITS[w.move]?.at[e]) blows.push(this.#test(a, b, w.move, e));
      }
    }
    for (const blow of blows) this.#hit(blow); // judged before any of them lands, so two cuts at the same moment both count
    for (const l of this.#later) l.in -= real;
    const due = this.#later.filter((l) => l.in <= 0); this.#later = this.#later.filter((l) => l.in > 0); for (const l of due) l.do();
  }

  // Does this moment of this move reach him, and what does it do? from: where the danger is, when it is not the attacker himself.
  #test(a, b, move, moment, from = a.body.position, reach = HITS[move].reach) {
    const p = b.body.position, far = Math.hypot(p.x - from.x, p.z - from.z), toward = Math.atan2(p.x - a.body.position.x, p.z - a.body.position.z);
    if (far > reach || Math.abs(p.y - from.y) > 1.7 || (from === a.body.position && far > 0.5 && Math.abs(wrap(toward - a.body.yaw)) > HITS[move].arc)) return null;
    const s = b.body, w = s.sword, held = w.move === 'guard' ? 'high' : w.move === 'guardLow' ? 'low' : null, instinct = held ? null : b.player.instinct;
    const verdict = judge(move, moment, { rolling: s.rolling, down: w.move === 'fall' || w.move === 'defeat', parrying: w.move === 'parry' && w.t < 0.22, guard: held ?? instinct, auto: !held && !b.player.backing,
      facing: Math.abs(wrap(toward + Math.PI - s.yaw)) < 1.5, attacking: s.attacking && !s.hurt && !s.guarding, high: Math.max(w.body.hop, p.y - s.floor), combo: b.combo });
    return { a, b, move, toward, verdict };
  }
  // Returns true when it was a real hit.
  #hit(blow) {
    if (!blow) return false;
    const { a, b, move, toward, verdict } = blow, s = b.body, p = s.position, low = HITS[move].height === 'low', away = V(Math.sin(toward), 0, Math.cos(toward)), across = V(away.z, 0, -away.x);
    const at = p.clone().lerp(a.body.position, 0.25).setY(p.y + (low ? 0.45 : 1.25));
    // Steel meets steel where the two blades really are closest.
    const cross = () => { const edge = (m, k) => m.body.sword.mesh.localToWorld(V(0, 0.15 + k * 0.7, 0)); let best = at, near = 1.1; for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) { const u = edge(a, i / 5), v = edge(b, j / 5), d = u.distanceTo(v); if (d < near) { near = d; best = u.lerp(v, 0.5); } } return best.lerp(p.clone().lerp(a.body.position, 0.5).setY(best.y), 0.35); };
    if (verdict.result === 'parry') { a.body.suffer('reel'); a.player.struck(); this.fx.clash(cross(), across, true); this.fx.heard.push(['parry']); this.input.phone?.buzz(b.i, 30); }
    if (verdict.result === 'block') {
      const { heavy, broken } = verdict;
      b.health = Math.max(1, b.health - verdict.chip); b.push.addScaledVector(away, heavy ? 4.5 : 2); a.push.addScaledVector(away, -1.4);
      const done = broken && a.chain.hit(move, { heavy, broke: true });
      if (broken) this.curtain?.blow(at, this.camera, 0.5 - a.i, 0.8, a.look.aura);
      if (broken) { s.suffer('reel'); b.player.struck(); } else b.player.shield(low, heavy ? 0.42 : 0.3);
      this.fx.clash(cross(), across, heavy); this.fx.heard.push(['clash']); this.input.phone?.buzz(b.i, heavy ? 45 : 20); this.ui.health(b.i, b.health / HEALTH);
      if (done) this.begin(a, b, done);
    }
    if (verdict.result !== 'hit') return false;
    const { damage, heavy, counter } = verdict;
    b.health = Math.max(0, b.health - damage); b.combo++; a.dealt += damage; b.hurtFor = 0.12;
    s.yaw = wrap(toward + Math.PI); s.suffer(heavy ? 'fall' : counter ? 'reel' : b.combo % 2 ? 'flinchA' : 'flinchB'); s.speed = 0; b.player.struck(); b.pull = null;
    b.push.addScaledVector(away, heavy ? 3 : 1.1); s.own.uHit.value = 0.55;
    this.fx.wound(at, across, heavy || counter); this.fx.heard.push([heavy ? 'crush' : 'wound']); this.curtain?.blow(at, this.camera, ((b.combo * 1.9 + a.i) % 2.4) - 1.2, heavy ? 1 : counter ? 0.75 : 0.32 + Math.min(b.combo, 5) * 0.05, a.look.aura);
    this.ui.health(b.i, b.health / HEALTH); if (b.combo > 1) this.ui.combo(a.i, b.combo, a.dealt);
    this.input.phone?.buzz(b.i, heavy ? [60, 30, 90] : 45); this.input.phone?.buzz(a.i, 18); b.chain.broken();
    const done = a.chain.hit(move, { heavy, count: b.combo }); if (done) this.begin(a, b, done);
    return true;
  }

  // ---- the finale: a combo that connected to its last blow. See finale.js for what the eye sees ----
  begin(a, b, combo) {
    const p = a.body.position, q = b.body.position, d = V(q.x - p.x, 0, q.z - p.z); if (d.lengthSq() < 0.01) d.set(1, 0, 0); d.normalize();
    const side = V(-d.z, 0, d.x); if (side.dot(this.#side) < 0) side.negate(); // the side the camera already stands on
    const { arena } = PLACES, mid = q.clone(), off = Math.hypot(mid.x - arena.x, mid.z - arena.z); if (off > 9) { mid.x = arena.x + (mid.x - arena.x) * 9 / off; mid.z = arena.z + (mid.z - arena.z) * 9 / off; }
    document.getElementById('duel')?.classList.add('is-special'); this.special = { a, b, combo, d, side, mid, t: 0, done: new Set(), cut: 0, roll: 0, y: q.y }; this.#later = []; this.ui.banner(''); this.#freeze(true);
    for (const m of this.men) { m.player.scripted = true; m.push.set(0, 0, 0); m.pull = null; m.player.struck(); m.body.sword.events.length = 0; }
    b.body.suffer('reel'); this.finale.start(a.look, this.#round * 7 + a.wins, this.shows = ((this.shows ?? -1) + 1) % 3); // the three pictures take turns
     this.sound?.()?.finale('open', a.look.element); this.input.phone?.buzz(b.i, [90, 40, 90, 40, 200]);
  }
  #special(real) {
    const s = this.special, { a, b, d, side, mid } = s, t = (s.t += real), once = (n, at, f) => { if (t >= at && !s.done.has(n)) { s.done.add(n); f(); } }, F = this.finale, A = a.body, B = b.body, hear = (e, i) => this.sound?.()?.finale(e, i ?? a.look.element);
    const MOVE = ['slant', 'gustRight', 'rise', 'whirl', 'gustLeft', 'cross', 'thrust', 'cleave'], floor = s.y;
    // He is lifted off the ground and hangs there; every cut turns him a little.
    const up = smooth(0.05, T.cuts, t) * (1 - smooth(T.burst, T.burst + 0.28, t)), hang = floor + up * (1.0 + 0.05 * Math.sin(t * 5)); B.position.set(mid.x, hang, mid.z); B.floor = hang; B.grounded = true; B.speed = 0;
    if (t >= T.cuts && t < T.black - 0.06) {
      const n = Math.floor((t - T.cuts) / T.every); if (n >= s.cut && s.cut < T.many) {
        s.cut = n + 1; const way = n % 2 ? 1 : -1, lift = [0.1, 0.9, 0.35, 1.25, 0.6, 0.2, 1.05, 0.5][n % 8]; // out of nothing, now left, now right, now above him
        A.position.copy(mid).addScaledVector(d, way * (1.25 + (n % 3) * 0.2)).addScaledVector(side, (n % 3 - 1) * 0.35); A.position.y = floor + lift; A.floor = A.position.y; A.yaw = Math.atan2(mid.x - A.position.x, mid.z - A.position.z); A.settle(); A.haste = 2.3; A.sword.attack(MOVE[n % MOVE.length], true);
        B.yaw = A.yaw + Math.PI + (n % 2 ? 0.5 : -0.5); B.suffer(n % 2 ? 'flinchA' : 'flinchB'); B.haste = 1.5; F.cut(); if (n % 2) F.cut(); s.roll = way * (0.05 + 0.03 * (n % 3)); hear('cut', n); this.input.phone?.buzz(a.i, 14);
      }
    }
    once('black', T.black, () => { // past him, back turned, blade low. Nothing moves
      A.position.copy(mid).addScaledVector(d, 2.35); A.position.y = floor; A.floor = floor; A.yaw = Math.atan2(d.x, d.z); A.settle(); A.haste = 1.4; A.sword.attack('draw', true); B.haste = 0.12; s.roll = 0; hear('silence'); this.titles?.special(a.i, { name: s.combo.name, kanji: s.combo.kanji, color: a.look.aura });
    });
    once('still', T.black + 0.3, () => { A.haste = 0.05; });
    once('bloom', T.bloom, () => { F.bloom(); hear('bloom'); });
    once('crack', T.crack, () => hear('crack'));
    once('burst', T.burst, () => {
      this.curtain?.forget();      hear('burst'); A.haste = B.haste = 1; A.sword.attack('flick', true); B.position.y = floor + 0.9; B.suffer('fall'); const p = V(mid.x, floor + 0.6, mid.z);
      b.health = Math.max(0, b.health - 18); a.dealt += 18; this.ui.health(b.i, b.health / HEALTH); this.ui.combo(a.i, b.combo + T.many, a.dealt); this.fx.burst(p, a.look.element); this.input.phone?.buzz(b.i, [200, 40, 120]);
    });
    for (const m of [A, B]) if (m.sword.events.length) m.sword.events.length = 0; // these blows are only to be seen
    const c = V(mid.x, hang + 1, mid.z).project(this.camera); F.update(real, new THREE.Vector2(clamp(c.x * 0.5 + 0.5, 0.2, 0.8), clamp(c.y * 0.5 + 0.5, 0.3, 0.7)));
    if (t > T.burst + 0.42) { // and the fight goes on
      document.getElementById('duel')?.classList.remove('is-special'); this.special = null; for (const m of this.men) { m.player.scripted = false; m.body.haste = 1; m.player.reset(); m.body.floor = floor; } B.position.y = floor; if (this.state === 'fight') this.#freeze(false); this.sound?.()?.finale('release'); this.finishing = true; this.#pause();
    }
  }
  #specialFilm(real) {
    const s = this.special, t = s.t, cam = this.camera, look = V(s.mid.x, s.y + 1.35, s.mid.z), far = t < T.black ? 5.2 - 0.5 * smooth(0, T.black, t) : 5.0 - (t - T.black) * 0.35, along = t < T.black ? 0 : 1.0 * smooth(T.black, T.black + 0.01, t);
    look.addScaledVector(s.d, along); const eye = look.clone().addScaledVector(s.side, far); eye.y = s.y + 0.55 + 0.25 * Math.sin(t); s.turn = lerp(s.turn ?? 0, s.roll, 1 - Math.exp(-real * 30));
    cam.position.copy(eye); cam.fov = 40; cam.updateProjectionMatrix(); cam.lookAt(look); const jolt = t < T.black || t > T.bloom ? 0.03 : 0; cam.rotateZ(s.turn + (Math.random() - 0.5) * jolt * 0.4); cam.position.x += (Math.random() - 0.5) * jolt; cam.position.y += (Math.random() - 0.5) * jolt; this.#fresh = true;
  }

  #celebrate(real) {
    const w = this.winner, l = this.men[1 - w.i], film = this.victory;
    if (!this.filming) {
      this.filming = true; document.getElementById('duel')?.classList.add('is-special'); this.ui.banner(''); for (const m of this.men) m.player.scripted = true;
      film.start(w.body, l.body, { ground: this.#ground(PLACES.arena.x), which: this.which, hear: (what) => this.sound?.()?.victory(what, w.look.element) }); this.titles?.victory(w.look, { place: film.film.title, last: w.wins >= WINS }); return;
    }
    const pressed = this.men.some((m) => { const { bits, taps } = this.input.read(m.i), hit = (bits | taps) & 255 & ~this.#held[m.i]; this.#held[m.i] = bits; return hit; }); if (pressed) film.skip();
    if (film.playing) return;
    this.filming = false; this.winner = null; this.titles?.clear(); document.getElementById('duel')?.classList.remove('is-special');
    for (const m of this.men) { m.player.scripted = false; m.body.haste = 1; m.body.flow = 0; m.body.group.visible = true; } this.sound?.()?.victory('end');
    // Behind the menu at the very end: he stands, the other lies.
    if (w.wins >= WINS) for (const [m, x, move] of [[w, -0.9, 'triumph'], [l, 1.3, 'defeat']]) { const { arena } = PLACES, s = m.body, y = this.#ground(arena.x); s.position.set(arena.x + x, y, arena.z); s.floor = y; s.yaw = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.settle(); s.suffer(move); }
    this.#next();
  }
  #finish() {
    const [a, b] = this.men, even = a.health === b.health, ko = a.health <= 0 || b.health <= 0, winner = even ? null : a.health > b.health ? a : b;
    this.state = 'down'; this.#t = 0; this.called = false; this.#later = []; this.#freeze(true);
    this.winner = winner; if (winner) { winner.wins++; this.ui.wins(winner.i, winner.wins); }
    for (const m of this.men) if (m.health <= 0) m.body.suffer('defeat');
    if (winner && !this.victory) setTimeout(() => { if (this.state === 'down' && !winner.body.hurt) winner.body.suffer('triumph'); }, 1100);
    this.fx.finish(); this.fx.heard.push(['ko']);
    this.ui.banner(ko ? (even ? 'Double K.O.' : 'K.O.') : 'Time', winner ? `${winner.look.name} takes the round` : 'Nobody takes the round', winner?.look.aura);
  }

  // After both have moved: bodies do not pass through each other, and nobody leaves the arena.
  settle(dt) {
    this.step = dt;
    const [a, b] = this.men, p = a.body.position, q = b.body.position, { arena } = PLACES;
    if (this.special || this.filming) { U.uRival.value.copy(q); for (const m of this.men) { m.aura.update(m.body.position, 0); m.body.own.uHit.value *= Math.exp(-dt * 16); } return; }
    for (const m of this.men) if (m.pull) { const k = Math.min(1, dt / m.pull.time), go = m.pull.left * k, y = m.player.yaw; m.body.position.x += Math.sin(y) * go; m.body.position.z += Math.cos(y) * go; m.pull.left -= go; m.pull.time -= dt; if (m.pull.time <= 0) m.pull = null; }
    for (const m of this.men) { m.body.position.addScaledVector(m.push, dt); m.push.multiplyScalar(Math.exp(-dt * 7)); m.body.own.uHit.value *= Math.exp(-dt * 16); }
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), free = [a, b].some((m) => m.body.rolling || m.body.sword.move === 'flash' || m.body.sword.move === 'defeat' || m.body.sword.move === 'phantom');
    if (d < APART && !free && Math.abs(q.y - p.y) < 1.4) { const k = (APART - d) / 2, nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0; p.x -= nx * k; p.z -= nz * k; q.x += nx * k; q.z += nz * k; }
    for (const { body: { position: r } } of this.men) { const x = r.x - arena.x, z = r.z - arena.z, far = Math.hypot(x, z); if (far > EDGE) { r.x = arena.x + x * EDGE / far; r.z = arena.z + z * EDGE / far; } }
    U.uRival.value.copy(q);
    for (const m of this.men) m.aura.update(m.body.position, this.state === 'entrance' ? this.shown[m.i] : this.state === 'lobby' ? 1 : m.health <= 0 ? 0 : m.health < HEALTH * 0.25 ? 1.7 : 1); // rage: only to be seen
  }

  // From the side, like a fighting game: closer when they are close, further when they part. Both players may turn it a little.
  film(real) {
    if (this.special) return this.#specialFilm(real);
    if (this.filming) { this.#fresh = true; return this.victory.shoot(this.camera); }
    if (this.state === 'entrance') return this.#cinema(real);
    const [a, b] = this.men, p = a.body.position, q = b.body.position, cam = this.camera, d = V(q.x - p.x, 0, q.z - p.z), apart = d.length();
    if (apart > 0.2) { d.divideScalar(apart); const n = V(-d.z, 0, d.x); if (n.dot(this.#side) < 0) n.negate(); this.#side.lerp(n, this.#fresh ? 1 : 1 - Math.exp(-real * 5)).normalize(); }
    this.#idle += real;
    for (const { player: { view } } of this.men) { if (view[0] || view[1]) this.#idle = 0; if (view[2]) this.#idle = 9; this.#turned[0] = clamp(this.#turned[0] - view[0], -1.1, 1.1); this.#turned[1] = clamp(this.#turned[1] + view[1], -0.12, 0.75); view.length = 0; view.push(0, 0); }
    if (this.#idle > 2.5) for (const i of [0, 1]) this.#turned[i] *= Math.exp(-real * 2.2); // and it finds its way back
    const last = this.state === 'down' ? smooth(0, 0.8, this.#t) : 0, tops = this.men.map(({ body: s }) => Math.max(s.sword.body.hop, 0) + s.position.y), low = Math.min(p.y, q.y), hop = Math.max(...tops) - low;
    const ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect, far = Math.max(this.state === 'lobby' ? 4.6 : 3.7, (apart / 2 + 1.1) / (tx * 0.84), (hop + 2.3) / (ty * 1.6)) * (1 - last * 0.16);
    const mid = V((p.x + q.x) / 2, low + 1.05 + hop * 0.42, (p.z + q.z) / 2), turn = this.#side.clone().applyAxisAngle(V(0, 1, 0), this.#turned[0]), eye = mid.clone().addScaledVector(turn, far * Math.cos(this.#turned[1])); eye.y += 0.25 + far * (0.05 + Math.sin(this.#turned[1])) - last * 0.35;
    const wider = far > this.#eye.distanceTo(this.#look) + 0.3, k = this.#fresh ? 1 : 1 - Math.exp(-real * (wider ? 12 : 5)); // out fast, in slowly
    this.#eye.lerp(eye, k); this.#look.lerp(mid, this.#fresh ? 1 : 1 - Math.exp(-real * 9)); this.#fresh = false;
    if (Math.abs(cam.fov - 42) > 0.01) { cam.fov = lerp(cam.fov, 42, k); cam.updateProjectionMatrix(); }
    cam.position.copy(this.#eye); cam.lookAt(this.#look); this.#hold(ty, tx);
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.4);
    const jolt = this.fx.shake * 0.05, n = performance.now() * 0.05; cam.position.x += Math.sin(n * 1.7) * jolt; cam.position.y += Math.sin(n * 2.3) * jolt; cam.rotateZ(this.fx.punch * 0.02);
    const right = V(1, 0, 0).applyQuaternion(cam.quaternion), s = d.dot(right) >= 0 ? 1 : -1; a.player.side = s; b.player.side = -s;
  }
  // The promise: whatever the smoothing above is doing, both bodies are inside the picture. Backs away exactly as far as needed.
  #hold(ty, tx) {
    const cam = this.camera, right = V(1, 0, 0).applyQuaternion(cam.quaternion), up = V(0, 1, 0).applyQuaternion(cam.quaternion), ahead = V(0, 0, -1).applyQuaternion(cam.quaternion); let back = 0;
    for (const { body: s } of this.men) { const hop = Math.max(s.sword.body.hop, 0); for (const y of [0, 2.05 + hop]) for (const x of [-0.8, 0.8]) { const v = s.position.clone().sub(cam.position); v.y += y; const depth = v.dot(ahead); back = Math.max(back, Math.abs(v.dot(right) + x) / (tx * 0.93) - depth, Math.abs(v.dot(up)) / (ty * 0.92) - depth); } }
    if (back > 0) cam.position.addScaledVector(ahead, -back);
  }

  // The entrance, shot by shot: from when, the eye, what it looks at, the lens, how far the picture leans.
  #cinema(real) {
    const t = this.#t, cam = this.camera, [p, q] = this.men.map((m) => m.body.position), { arena } = PLACES, y = arena.y, X = arena.x, Z = arena.z, e = (a, b) => smooth(a, b, t);
    const shots = [
      [LIGHT, () => [V(X - 0.6 + t * 0.2, y + 0.32 + e(0, 2) * 0.5, Z + 9 - t * 3.6), V(X, y + 2.6 + e(0, 2) * 1.4, Z - 40), 50, 0]],              // skims over the black water towards the moon
      [KAGE, () => [V(p.x + 3.1 - (t - KAGE) * 0.35, y + 0.22, Z + 0.9), V(p.x, y + 0.75, Z), 38, -0.05]],                                              // his feet, his rings on the water
      [KAGE + 1.0, () => [V(p.x + 1.55, y + 1.42, Z + 0.62), V(p.x, y + 1.62, Z), 34 - (t - KAGE - 1) * 2, 0.04]],                                      // his eyes
      [YUKI, () => [V(q.x - 3.4, y + 0.3, Z + 2.7), V(q.x, y + 0.9 + Math.max(0, q.y - y) * 0.95, Z), 46, 0.06]],                                       // looking up: something falls
      [YUKI + 1.05, () => { const a = 0.55 - (t - YUKI - 1.05) * 0.16; return [V(q.x - Math.cos(a) * 2.05, y + 1.05, Z + Math.sin(a) * 2.05), V(q.x, y + 1.38, Z), 36, -0.04]; }],
      [MOON, () => [V(X + (t - MOON) * 0.35 - 0.35, y + 0.7, Z + 22 - (t - MOON) * 1.4), V(X, y + 3.05, Z), 19, 0]],                                    // very far away, a long lens: the moon fills the sky behind them
      [CLASH - 0.26, () => [V(X + 0.5, y + 0.95, Z + 3.3), V(X, y + 1.2, Z), 42, -0.09]],
      [CLASH + 0.16, () => { const k = 1 - (1 - clamp((t - CLASH - 0.16) / 1.2)) ** 3; return [V(X, y + 0.75 + k * 0.5, Z + 3.2 + k * 1.7), V(X, y + 1.05, Z), 44, 0]; }],
    ];
    const i = shots.findLastIndex(([from]) => t >= from), [eye, look, fov, lean] = shots[i][1](), k = this.#shot !== i ? 1 : 1 - Math.exp(-real * (i === 3 ? 40 : 12)); if (this.#shot !== i) this.curtain?.forget(); this.#shot = i;
    this.#eye.lerp(eye, k); this.#look.lerp(look, k); cam.position.copy(this.#eye); cam.fov = lerp(cam.fov, fov, k); cam.updateProjectionMatrix(); cam.lookAt(this.#look); cam.rotateZ(lean); this.#side.set(0, 0, 1);
    const jolt = this.fx.shake * 0.045, n = performance.now() * 0.05; cam.position.x += Math.sin(n * 1.7) * jolt; cam.position.y += Math.sin(n * 2.3) * jolt;
  }
}
