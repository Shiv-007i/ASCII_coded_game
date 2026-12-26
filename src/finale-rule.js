import { HITS } from './rules.js';

// When does a combo end in a finale? No button for it: a named string of three or more moves whose last blow connects.
// Connects: it hurts him and is not the first to do so, or it smashes a guard that was only instinct. Some strings knock him down one move
// early; then the last press is enough, while he is still falling. Whoever holds his guard on purpose, rolls or strikes back is safe.
export const REST = 7; // seconds between two finales of one fighter
const FALLING = 0.8; // seconds a blow stays fresh
const same = (step, move) => (step.endsWith('~') ? move === `${step.slice(0, -1)}Left` || move === `${step.slice(0, -1)}Right` : step === move);

export class Chain {
  #combo = null; #last = null; #rest = 0;
  // Both may be the one that completes it: the press, or the blow. They return the combo then.
  named(combo) { this.#combo = combo.moves.length >= 3 ? combo : null; return this.#check(); }
  // count: blows in this row so far. broke: went through a guard. heavy: the moment that knocks down.
  hit(move, { heavy = false, count = 1, broke = false } = {}) { this.#last = { move, heavy, sure: broke || count > 1, age: 0 }; return this.#check(); }
  #check() {
    const c = this.#combo, l = this.#last; if (!c || !l || !l.sure || this.#rest > 0) return null;
    const end = same(c.moves.at(-1), l.move) && (l.heavy || !HITS[l.move]?.heavy), felled = same(c.moves.at(-2), l.move) && l.heavy; if (!end && !felled) return null;
    this.broken(); this.#rest = REST; return c;
  }
  tick(dt) { this.#rest = Math.max(0, this.#rest - dt); if (this.#last && (this.#last.age += dt) > FALLING) this.#last = null; }
  broken() { this.#last = null; this.#combo = null; }
}
