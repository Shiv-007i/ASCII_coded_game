// The rules of a duel, with no pictures in them. Both fighters use this one table, so nobody has an advantage.
// The numbers follow Tekken's habits: 180 health, quick cuts hurt little, slow ones a lot, lows must be guarded low,
// later hits of a combo count less, a hit into someone's attack counts more, and guarding can never lose you the round.
export const HEALTH = 180, ROUND = 60, WINS = 2;

// at: which moment of the move hurts, and how much. height: high, mid or low. reach in metres, arc in radians to each side.
// heavy: knocks down. slow moves are punished by themselves: he stands open until they end.
const m = (height, reach, at, more = {}) => ({ height, reach, at, arc: 1.1, ...more });
export const HITS = {
  slant: m('high', 2.4, { cut: 8 }), rise: m('mid', 2.4, { cut: 9 }), whirl: m('high', 2.4, { cut: 6 }, { arc: 1.6 }), cross: m('mid', 2.4, { cut: 8 }),
  cleave: m('mid', 2.5, { chop: 16 }), heaven: m('mid', 2.5, { cut: 7, slam: 16 }, { heavy: 'slam' }), draw: m('mid', 2.4, { cut: 14 }),
  thrust: m('mid', 2.7, { pierce: 14 }, { arc: 0.5 }), hornet: m('mid', 2.6, { pierce: 14, ring: 8 }, { arc: 0.6, heavy: 'ring' }), needle: m('high', 2.4, { pierce: 3 }, { arc: 0.7 }),
  gustLeft: m('high', 2.4, { cut: 10 }), gustRight: m('high', 2.4, { cut: 10 }), stormLeft: m('high', 2.4, { cut: 6, ring: 8 }, { arc: 3.2, heavy: 'ring' }), stormRight: m('high', 2.4, { cut: 6, ring: 8 }, { arc: 3.2, heavy: 'ring' }),
  retreat: m('high', 2.4, { cut: 9 }), moonflip: m('mid', 2.4, { cut: 7, moon: 14 }), sweep: m('low', 2.4, { cut: 13 }, { heavy: 'cut' }),
  petal: m('mid', 2.5, { cut: 7 }, { arc: 1.8 }), butterfly: m('high', 2.4, { cut: 6, ring: 8 }, { arc: 3.2, heavy: 'ring' }),
  skyfall: m('mid', 2.5, { quake: 28 }, { heavy: 'quake' }), dragon: m('mid', 2.5, { cut: 6, quake: 16 }, { arc: 3.2, heavy: 'quake' }), impact: m('mid', 2.5, { quake: 20 }, { arc: 3.2, heavy: 'quake' }),
  flash: m('high', 1.3, { flash: 27 }, { arc: 3.2, heavy: 'flash' }), phantom: m('mid', 4.4, { star: 34 }, { arc: 3.2, heavy: 'star' }), riposte: m('mid', 2.5, { cut: 15 }),
};

const SCALE = [1, 1, 0.8, 0.7, 0.6, 0.5, 0.4];
export const LONGEST = 10; // after this many hits in a row he goes down, so nobody is held forever

// him: { rolling, down, parrying, guard: 'high' | 'low' | null, auto (he did not hold guard himself), facing, attacking, high (metres off the ground), combo (hits so far) }
// Returns { result: 'miss' | 'parry' | 'block' | 'hit', damage, chip, heavy, counter, broken }.
// A heavy blow breaks a guard that was only instinct.
export function judge(move, moment, him) {
  const h = HITS[move], base = h?.at[moment];
  if (!base || him.down || him.rolling || (h.height === 'low' && him.high > 0.35)) return { result: 'miss' };
  const heavy = h.heavy === moment;
  if (him.facing && him.parrying) return { result: 'parry' };
  if (him.facing && him.guard) {
    if (him.guard === 'low' && h.height === 'high') return { result: 'miss' }; // it passes over his head
    if (him.guard === 'high' ? h.height !== 'low' : h.height === 'low') return { result: 'block', chip: heavy ? Math.round(base * (him.auto ? 0.35 : 0.15)) : 0, heavy, broken: !!him.auto && heavy };
  }
  const counter = him.attacking && !him.combo;
  return { result: 'hit', heavy: heavy || him.combo + 1 >= LONGEST, counter, damage: Math.max(1, Math.round(base * SCALE[Math.min(him.combo, SCALE.length - 1)] * (counter ? 1.2 : 1))) };
}
