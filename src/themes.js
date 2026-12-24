// The music of the story, as plain notes. Original pieces: a singable tune of five notes, played by one old instrument,
// over warm chords that keep leaning forward. 70 beats a minute; one bar is four beats.
// chords: MIDI notes held by the strings, one entry per bar. tune: per bar [beat, note, beats]. by: who sings it.
const G = [43, 59, 62, 66], A = [45, 57, 61, 64], Fm = [42, 57, 61, 66], Bm = [47, 59, 62, 66], D = [38, 57, 62, 66], Em = [40, 59, 64, 67], Gh = [43, 62, 66, 71];
const STREET = [
  [[0, 71, 1], [1, 74, 0.5], [1.5, 76, 1.5], [3, 74, 1]], [[0, 76, 1], [1, 78, 0.5], [1.5, 76, 0.5], [2, 74, 0.5], [2.5, 71, 1.5]], [[0, 69, 1.5], [1.5, 71, 0.5], [2, 69, 1], [3, 66, 1]], [[0, 71, 3], [3, 69, 0.5], [3.5, 71, 0.5]],
  [[0, 74, 1], [1, 76, 0.5], [1.5, 78, 1.5], [3, 81, 1]], [[0, 78, 1], [1, 76, 1], [2, 74, 0.5], [2.5, 76, 1.5]], [[0, 74, 1.5], [1.5, 71, 0.5], [2, 69, 1], [3, 71, 1]], [[0, 74, 3.5]],
];
const SETSU = [
  [[0, 78, 2], [2, 76, 1], [3, 74, 1]], [[0, 73, 1], [1, 69, 3]], [[0, 71, 2], [2, 74, 1], [3, 76, 1]], [[0, 76, 1.5], [1.5, 78, 0.5], [2, 76, 2]],
  [[0, 81, 2], [2, 78, 1], [3, 76, 1]], [[0, 78, 1], [1, 74, 3]], [[0, 71, 1], [1, 74, 1], [2, 73, 2]], [[0, 71, 4]],
];
export const THEMES = {
  // Warm evening, everybody at work: koto first, then the flute takes the tune over.
  street: { chords: [G, A, Fm, Bm, G, A, D, D], tune: STREET, by: ['koto', 'flute'], pluck: [0, 2, 3, 2, 1, 3, 2, 3], pad: 0.036, drum: 0.16 },
  // The girl on the ladder.
  setsu: { chords: [Gh, Fm, Em, A, D, G, Em, Bm], tune: SETSU, by: ['flute', 'both'], pluck: [0, null, 2, null, 3, null, 2, null], pad: 0.045, drum: 0 },
  // The tea is getting cold.
  supper: { chords: [G, A, Fm, Bm, Em, A, D, D], tune: STREET.map((bar) => bar.filter((n, i) => i % 2 === 0).map(([b, n, l]) => [b, n - 12, l])), by: ['koto'], pluck: [0, null, 1, null, 2, null, 3, null], pad: 0.018, drum: 0 },
  // Snow. One flute, and long silences.
  road: { chords: [[38, 45], null, [40, 47], null, [38, 45], null, [43, 50], null], tune: [[[0, 74, 2], [2, 76, 1], [3, 71, 3]], [], [[1, 69, 1], [2, 71, 1], [3, 66, 3]], [], [[0, 74, 1.5], [1.5, 78, 2.5]], [[0, 76, 1], [1, 71, 3]], [[1, 69, 3]], []], by: ['flute'], pad: 0.02, drum: 0 },
  // Her tune in ice: voices under the drums.
  frost: { chords: [[35, 47, 54], null, [31, 43, 55], null, [33, 45, 57], null, [30, 42, 54], null], tune: SETSU, by: ['voices'], pad: 0.03, drum: 0.3, loud: true },
  // A small silence is said aloud: the koto alone, with long breaths, and strings that only hold it.
  sorrow: { chords: [[47, 54, 62], null, [43, 55, 59], null, [45, 57, 61], null, [42, 54, 57], null], tune: [[[0, 78, 1.5], [2, 74, 2]], [[1, 71, 3]], [[0, 74, 1], [1, 76, 1], [2, 71, 2]], [[1, 69, 3]], [[0, 76, 1.5], [2, 73, 2]], [[1, 69, 1], [2, 71, 2]], [[0, 69, 1], [1, 66, 3]], []], by: ['koto', 'both'], pad: 0.03, drum: 0 },
  // Iron on the anvil, a tune that rolls up its sleeves.
  forge: { chords: [Bm, G, D, A, Bm, G, A, Bm], tune: STREET.map((bar) => bar.map(([b, n, l]) => [b, n === 76 ? 74 : n, l])), by: ['koto'], pluck: [0, 1, 2, 1, 3, 1, 2, 1], pad: 0.02, drum: 0.42 },
  // Something is wrong with the light.
  ink: { chords: [[35, 42], null, [36, 43], null, [35, 42], null, [33, 40], null], tune: [[[0, 59, 3]], [], [[2, 60, 2]], [], [[0, 59, 2], [2, 55, 2]], [], [[1, 54, 3]], []], by: ['voices', 'flute'], pad: 0.05, drum: 0.22 },
  // Three thousand evenings of the same supper: brother and sister.
  haru: { chords: [Gh, Fm, Em, A, D, G, Em, D], tune: SETSU.map((bar) => bar.map(([b, n, l]) => [b, n - 12, l])), by: ['koto', 'both'], pluck: [0, null, null, null, 2, null, null, null], pad: 0.04, drum: 0 },
  // Everybody walks. Strings, drums, both tunes that belong together.
  walk: { chords: [G, A, Fm, Bm, G, A, D, D], tune: STREET, by: ['both', 'voices'], pluck: [0, 2, 3, 2, 1, 3, 2, 3], pad: 0.055, drum: 0.5, loud: true },
  // Stars, blankets, tea.
  hill: { chords: [D, G, D, A, Bm, G, A, D], tune: [[[0, 69, 1], [1, 71, 1], [2, 74, 2]], [[0, 76, 1.5], [1.5, 74, 0.5], [2, 71, 2]], [[0, 69, 1], [1, 71, 1], [2, 78, 2]], [[0, 76, 3]], [[0, 78, 1], [1, 76, 1], [2, 74, 2]], [[0, 71, 1.5], [1.5, 74, 0.5], [2, 71, 2]], [[0, 69, 1], [1, 71, 1], [2, 73, 2]], [[0, 74, 4]]], by: ['flute', 'koto', 'both'], pluck: [0, null, 2, null, 1, null, 3, null], pad: 0.05, drum: 0 },
  // Somebody writes names on nothing.
  names: { chords: [[59, 66], null, [55, 62], null, [57, 64], null, [54, 61], null], tune: SETSU, by: ['bell'], pad: 0.014, drum: 0 },
};
