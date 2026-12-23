import { B } from './buttons.js';

// Every combo in the game. This one table drives the fighting and the list on screen.
//
// A step is written as [where +] button. Buttons: S square, T triangle, X cross, O circle.
// Where: u up, d down, h left or right, q a roll of the thumb from down to a side, uu up twice, r out of a roll,
// g while guarding, a in the air. Without a where, any direction will do.
// '~' in a move becomes Left or Right. quick: the second press may cut the first move short.
const c = (group, steps, moves, name, kanji, more) => ({ group, steps: steps.split(' '), moves: moves.split(' '), name, kanji, ...more });
export const COMBOS = [
  c('Strings', 'S S S S', 'slant rise whirl cross', 'Four winds', '四風'),
  c('Strings', 'S S T', 'slant rise cleave', 'Falling rock', '落石'),
  c('Strings', 'S S S T', 'slant rise whirl heaven', 'Rising moon', '昇月'),
  c('Strings', 'S T S', 'slant cleave petal', 'Scattered flowers', '散花'),
  c('Strings', 'S T T', 'slant cleave dragon', 'Dragon gate', '龍門'),
  c('Strings', 'T T T', 'cleave heaven skyfall', 'Three thunders', '三雷'),
  c('Strings', 'T T S', 'cleave heaven petal', 'Moon and flowers', '月花'),
  c('Strings', 'T S S', 'cleave rise needle', 'Autumn rain', '時雨'),
  c('Strings', 'T S T', 'cleave rise butterfly', 'Butterfly', '胡蝶'),
  c('Directions', 'u+S', 'thrust', 'Thrust', '突き'),
  c('Directions', 'u+S S', 'thrust skyfall', 'Skyfall', '天落', { quick: true }),
  c('Directions', 'u+S T', 'thrust hornet', 'Hornet', '雀蜂'),
  c('Directions', 'u+T', 'butterfly', 'Swallowtail', '揚羽'),
  c('Directions', 'u+T T', 'butterfly skyfall', 'Comet tail', '彗尾'),
  c('Directions', 'h+S', 'gust~', 'Gust step', '疾風'),
  c('Directions', 'h+S S', 'gust~ storm~', 'Storm wheel', '嵐車', { quick: true }),
  c('Directions', 'h+S T', 'gust~ petal', 'Wind and flowers', '風花'),
  c('Directions', 'h+T', 'petal', 'Petal dance', '花舞'),
  c('Directions', 'd+S', 'retreat', 'Swallow retreat', '燕'),
  c('Directions', 'd+S S', 'retreat moonflip', 'Moon flip', '月返', { quick: true }),
  c('Directions', 'd+S T', 'retreat hornet', 'Ebb and flood', '引潮'),
  c('Directions', 'd+T', 'sweep', 'Low sweep', '草薙'),
  c('Directions', 'd+T T', 'sweep dragon', 'Sea dragon', '海龍'),
  c('Directions', 'd+T S', 'sweep rise', 'Reed cutter', '葦切'),
  c('Motions', 'q+S', 'needle', 'Early summer rain', '五月雨'),
  c('Motions', 'q+T', 'flash', 'Lightning step', '稲妻'),
  c('Motions', 'uu+S', 'hornet', 'Thunder thrust', '雷突'),
  c('Pairs', 'ST', 'coil', 'Flash draw (hold)', '居合'),
  c('Pairs', 'TO', 'dragon', 'Dragon spiral', '昇龍'),
  c('Pairs', 'SX', 'needle', 'Needle storm', '針嵐'),
  c('Pairs', 'XO', 'phantom', 'Phantom star', '幻星'),
  c('After a roll', 'r+S', 'sweep', 'Rolling blade', '転刃'),
  c('After a roll', 'r+T', 'heaven', 'Rolling moon', '転月'),
  c('While guarding', 'g+S', 'riposte', 'Riposte', '返し'),
  c('While guarding', 'g+T', 'whirl', 'Open the gate', '開門'),
  c('In the air', 'a+S', 'comet', 'Comet', '彗星'),
  c('In the air', 'a+T', 'comet', 'Comet', '彗星', { hidden: true }),
];

const LETTER = { [B.square]: 'S', [B.triangle]: 'T', [B.cross]: 'X', [B.circle]: 'O' };
const PAIR = 0.075, DOUBLE = 0.32, MOTION = 0.45; // seconds

// Turns button presses into moves. Knows nothing about the screen or the samurai.
export class Combos {
  #done = []; #side = 'Left'; #last = { t: -9, bit: 0 }; #ways = [];

  // A direction was pressed: remember it for motions such as down, right.
  way(bit, t) { this.#ways.push({ bit, t }); if (this.#ways.length > 4) this.#ways.shift(); }
  reset() { this.#done = []; }

  // bit: the button just pressed. held: everything held now. at: { air, roll, guard, busy }.
  // Returns { move, urgent, combo } or null. combo is set when a named combo has just been completed.
  press(bit, held, t, at) {
    if (!at.busy) this.reset();
    const now = LETTER[bit], since = t - this.#last.t, partner = LETTER[this.#last.bit];
    const pair = since < PAIR && partner && partner !== now && held & this.#last.bit ? [partner + now, now + partner] : [];
    const first = this.#last.t; this.#last = { t, bit };
    for (const p of pair) { const hit = this.#find([], p); if (hit) return this.#take(hit, [], p, true); }
    if (now !== 'S' && now !== 'T') return null; // cross and circle alone are roll, jump and guard

    const side = held & B.left ? 'Left' : held & B.right ? 'Right' : null;
    const recent = this.#ways.filter((w) => t - w.t < MOTION).map((w) => w.bit), [was, is] = recent.slice(-2);
    const where = [];
    if (at.air) where.push('a'); if (at.guard) where.push('g'); if (at.roll) where.push('r');
    if (was === B.down && (is === B.left || is === B.right)) where.push('q'); if (was === B.up && is === B.up) where.push('uu');
    if (held & B.up) where.push('u'); if (held & B.down) where.push('d'); if (side) where.push('h');
    if (at.air) where.length = 1; // nothing else works up there
    for (const done of this.#done.length ? [this.#done, []] : [[]]) for (const step of [...(done.length ? [] : where.map((w) => `${w}+${now}`)), now]) {
      const hit = this.#find(done, step);
      if (!hit) continue;
      if (!done.length && side) this.#side = side;
      const quick = hit.quick && t - first < DOUBLE;
      if (hit.quick && !quick && done.length) continue; // too slow for the big sister: starts a new string instead
      return this.#take(hit, done, step, quick);
    }
    return null;
  }

  // The shortest combo that begins with these steps.
  #find(done, step) { return COMBOS.filter((o) => o.steps[done.length] === step && done.every((d, i) => d === o.steps[i])).sort((a, b) => a.steps.length - b.steps.length)[0]; }
  #take(hit, done, step, urgent) {
    this.#done = [...done, step];
    return { move: hit.moves[done.length].replace('~', this.#side), urgent, combo: hit.steps.length === this.#done.length ? hit : null };
  }
}
