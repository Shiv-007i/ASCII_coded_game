// The music of the story, as notes. Original pieces. One tune belongs to the village and comes back in many clothes:
// as an evening walk, as a feast, in winter, and at last alone on a piano, with notes missing.
// A piece is a list of sections. chords: MIDI notes, bass first, one per bar (null: the last one goes on). tune: per bar [beat, note, beats].
// lead: who sings. under: who plays the broken chord, with which steps of the chord on the eight half beats.
// pad, bass, drum: how loud strings, low string and drums are. beat: sixteenths of a beat, always even (8 slow, 6 dancing, 10 very slow).
const G = [43, 59, 62, 66], A = [45, 57, 61, 64], Fm = [42, 57, 61, 66], Bm = [47, 59, 62, 66], D = [38, 57, 62, 66], Em = [40, 59, 64, 67], Gh = [43, 62, 66, 71], As = [45, 57, 62, 64];
const HOME = [
  [[0, 71, 1], [1, 74, 0.5], [1.5, 76, 1.5], [3, 74, 1]], [[0, 76, 1], [1, 78, 0.5], [1.5, 76, 0.5], [2, 74, 0.5], [2.5, 71, 1.5]], [[0, 69, 1.5], [1.5, 71, 0.5], [2, 69, 1], [3, 66, 1]], [[0, 71, 3], [3, 69, 0.5], [3.5, 71, 0.5]],
  [[0, 74, 1], [1, 76, 0.5], [1.5, 78, 1.5], [3, 81, 1]], [[0, 78, 1], [1, 76, 1], [2, 74, 0.5], [2.5, 76, 1.5]], [[0, 74, 1.5], [1.5, 71, 0.5], [2, 69, 1], [3, 71, 1]], [[0, 74, 3.5]],
];
const ANSWER = [ // the second verse climbs, looks over the roofs, and comes down again
  [[0, 79, 1.5], [1.5, 78, 0.5], [2, 76, 1], [3, 71, 1]], [[0, 73, 0.5], [0.5, 76, 0.5], [1, 78, 3]], [[0, 79, 1], [1, 81, 0.5], [1.5, 83, 1], [2.5, 81, 0.5], [3, 78, 1]], [[0, 76, 3], [3, 74, 0.5], [3.5, 76, 0.5]],
  [[0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 1], [3, 71, 1]], [[0, 73, 1], [1, 76, 1], [2, 69, 2]], [[0, 71, 0.5], [0.5, 74, 0.5], [1, 76, 1], [2, 78, 0.5], [2.5, 76, 0.5], [3, 74, 1]], [[0, 76, 2], [2, 73, 1.5]],
];
const HER = [
  [[0, 78, 2], [2, 76, 1], [3, 74, 1]], [[0, 73, 1], [1, 69, 3]], [[0, 71, 2], [2, 74, 1], [3, 76, 1]], [[0, 76, 1.5], [1.5, 78, 0.5], [2, 76, 2]],
  [[0, 81, 2], [2, 78, 1], [3, 76, 1]], [[0, 78, 1], [1, 74, 3]], [[0, 71, 1], [1, 74, 1], [2, 73, 2]], [[0, 71, 4]],
];
const down = (tune, by = 12) => tune.map((bar) => bar.map(([b, n, l]) => [b, n - by, l]));
const thin = (tune, every = 2) => tune.map((bar) => bar.filter((n, i) => i % every === 0));
const minor = (tune) => tune.map((bar) => bar.map(([b, n, l]) => [b, { 78: 77, 66: 65, 71: 70, 83: 82, 73: 72 }[n] ?? n, l]));
const HOMEWAY = [G, A, Fm, Bm, G, A, D, D], CLIMB = [Em, Fm, G, A, Bm, Fm, G, As], HERS = [Gh, Fm, Em, A, D, G, Em, Bm], REST = { chords: [G, null, D, null], tune: [[], [], [], []], pad: 0.05 };
const ROLL = [0, 2, 3, 2, 1, 3, 2, 3], WIDE = [0, null, 2, null, 3, null, 2, null], RISE = [0, 1, 2, 3, 2, 3, 1, 2];
export const THEMES = {
  street: { beat: 8, sections: [
    { chords: HOMEWAY, tune: HOME, lead: 'koto', under: ['piano', WIDE], pad: 0.035 },
    { chords: HOMEWAY, tune: HOME, lead: 'flute', under: ['koto', ROLL], pad: 0.075, bass: 0.3, drum: 0.16 },
    { chords: CLIMB, tune: ANSWER, lead: 'strings', second: 'flute', under: ['piano', RISE], pad: 0.085, bass: 0.34, drum: 0.2 },
    { chords: HOMEWAY, tune: HOME, lead: 'koto', second: 'strings', under: ['piano', ROLL], pad: 0.07, bass: 0.28 }, REST] },
  festival: { beat: 6, loud: true, sections: [
    { chords: HOMEWAY, tune: HOME, lead: 'flute', under: ['shamisen', ROLL], bass: 0.4, drum: 0.5, dance: true },
    { chords: HOMEWAY, tune: HOME, lead: 'koto', second: 'flute', under: ['shamisen', RISE], pad: 0.05, bass: 0.42, drum: 0.6, dance: true },
    { chords: CLIMB, tune: ANSWER, lead: 'flute', second: 'strings', under: ['shamisen', ROLL], pad: 0.09, bass: 0.45, drum: 0.7, dance: true }] },
  setsu: { beat: 8, sections: [{ chords: HERS, tune: HER, lead: 'piano', under: ['koto', WIDE], pad: 0.05 }, { chords: HERS, tune: HER, lead: 'flute', under: ['piano', WIDE], pad: 0.09, bass: 0.25 }] },
  road: { beat: 10, sections: [{ chords: [[38, 45], null, [40, 47], null, [38, 45], null, [43, 50], null], tune: [[[0, 74, 2], [2, 76, 1], [3, 71, 3]], [], [[1, 69, 1], [2, 71, 1], [3, 66, 3]], [], [[0, 74, 1.5], [1.5, 78, 2.5]], [[0, 76, 1], [1, 71, 3]], [[1, 69, 3]], []], lead: 'flute', pad: 0.06 }] },
  camp: { beat: 8, sections: [{ chords: HOMEWAY, tune: thin(down(HOME)), lead: 'shamisen', under: ['koto', WIDE], pad: 0.02 }, { chords: CLIMB, tune: down(ANSWER), lead: 'koto', under: ['shamisen', WIDE], pad: 0.03, bass: 0.2 }] },
  sorrow: { beat: 10, sections: [{ chords: [[47, 54, 62], null, [43, 55, 59], null, [45, 57, 61], null, [42, 54, 57], null], tune: [[[0, 78, 1.5], [2, 74, 2]], [[1, 71, 3]], [[0, 74, 1], [1, 76, 1], [2, 71, 2]], [[1, 69, 3]], [[0, 76, 1.5], [2, 73, 2]], [[1, 69, 1], [2, 71, 2]], [[0, 69, 1], [1, 66, 3]], []], lead: 'piano', second: 'strings', pad: 0.07 }] },
  forge: { beat: 6, sections: [{ chords: [Bm, G, D, A, Bm, G, A, Bm], tune: HOME.map((bar) => bar.map(([b, n, l]) => [b, n === 76 ? 74 : n, l])), lead: 'shamisen', under: ['koto', RISE], bass: 0.4, drum: 0.6 }] },
  // Her tune in ice.
  frost: { beat: 6, loud: true, sections: [{ chords: [[35, 47, 54], null, [31, 43, 55], null, [33, 45, 57], null, [30, 42, 54], null], tune: HER, lead: 'strings', under: ['shamisen', [0, 0, 2, 0, 1, 0, 2, 1]], pad: 0.1, bass: 0.5, drum: 0.85, dance: true }] },
  haru: { beat: 8, sections: [{ chords: [Gh, Fm, Em, A, D, G, Em, D], tune: down(HER), lead: 'piano', under: ['piano', [0, null, null, null, 2, null, null, null]], pad: 0.06 }, { chords: [Gh, Fm, Em, A, D, G, Em, D], tune: HER, lead: 'strings', second: 'flute', under: ['piano', WIDE], pad: 0.11, bass: 0.3 }] },
  names: { beat: 10, sections: [{ chords: [[59, 66], null, [55, 62], null, [57, 64], null, [54, 61], null], tune: HER, lead: 'bell', pad: 0.05 }] },
  // Everybody says goodbye: the village's tune, slowly, everyone playing.
  farewell: { beat: 8, loud: true, sections: [{ chords: HOMEWAY, tune: HOME, lead: 'piano', under: ['koto', WIDE], pad: 0.08 }, { chords: CLIMB, tune: ANSWER, lead: 'strings', second: 'flute', under: ['piano', ROLL], pad: 0.14, bass: 0.4, drum: 0.3 }, { chords: HOMEWAY, tune: HOME, lead: 'strings', second: 'piano', under: ['koto', ROLL], pad: 0.15, bass: 0.42, drum: 0.35 }] },
  // Nobody is left to sing it. A piano remembers every second note.
  ruin: { beat: 10, sections: [{ chords: [[38, 57, 62, 65], null, [34, 58, 62, 65], null, [43, 58, 62, 67], null, [45, 57, 60, 64], null], tune: thin(minor(HOME)), lead: 'piano', pad: 0.045 }, { chords: [[38, 57, 62], null, null, null], tune: [[], [], [], []], pad: 0.03 }] },
};
