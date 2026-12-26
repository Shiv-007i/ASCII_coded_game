import { HITS } from './rules.js';

// When does a combo end in a finale? No button for it: a named combo of three or more moves, and every single one must have hurt,
// one after the other, without a breath for the other man. Then the last blow opens it.
export const REST = 7; // seconds between two finales of one fighter
const same = (step, move) => (step.endsWith('~') ? move === `${step.slice(0, -1)}Left` || move === `${step.slice(0, -1)}Right` : step === move);

export class Chain {
  #landed = []; #combo = null; #rest = 0;
  named(combo) { this.#combo = combo.moves.length >= 3 ? combo : null; }
  hit(move, { heavy = false, count = 1 } = {}) {
    if (count <= 1) this.#landed = [];
    if (this.#landed.at(-1) !== move) this.#landed.push(move);
    const c = this.#combo; if (!c || this.#rest > 0 || !same(c.moves.at(-1), move)) return null;
    if (HITS[move]?.heavy && !heavy) return null;
    const tail = this.#landed.slice(-c.moves.length); if (tail.length < c.moves.length || !c.moves.every((m, i) => same(m, tail[i]))) return null;
    this.broken(); this.#rest = REST; return c;
  }
  tick(dt) { this.#rest = Math.max(0, this.#rest - dt); }
  broken() { this.#landed = []; this.#combo = null; }
}
