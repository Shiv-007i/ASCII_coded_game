// The music of a fight, as a written piece: the tune leads, chords carry it, and the drums only mark where a phrase begins.
// Original. 32 bars of sixteen steps, a little under a minute: theme, chorus, a breath with flute and koto, chorus with everybody.
// Notes are midi numbers. A tune is a list of [step, note, steps long] for every bar.
const THEME = [
  [[0, 74, 6], [6, 77, 2], [8, 81, 8]], [[0, 79, 3], [3, 77, 3], [6, 74, 10]], [[0, 72, 6], [6, 74, 2], [8, 77, 8]], [[0, 76, 3], [3, 74, 3], [6, 72, 6], [12, 76, 4]],
  [[0, 74, 6], [6, 81, 2], [8, 86, 8]], [[0, 84, 3], [3, 82, 3], [6, 81, 6], [12, 77, 4]], [[0, 79, 6], [6, 81, 2], [8, 82, 8]], [[0, 81, 12], [12, 73, 4]],
];
const CHORUS = [
  [[0, 86, 8], [8, 84, 4], [12, 82, 4]], [[0, 84, 8], [8, 79, 8]], [[0, 81, 4], [4, 84, 4], [8, 86, 8]], [[0, 84, 6], [6, 81, 6], [12, 77, 4]],
  [[0, 82, 4], [4, 81, 4], [8, 77, 8]], [[0, 79, 4], [4, 81, 4], [8, 84, 8]], [[0, 85, 12], [12, 81, 4]], [[0, 73, 4], [4, 76, 4], [8, 81, 8]],
];
// bass, then the chord above it
const CHORDS = { Dm: [38, 57, 62, 65], Bb: [46, 58, 62, 65], F: [41, 57, 60, 65], C: [48, 55, 60, 64], Gm: [43, 58, 62, 67], A: [45, 57, 61, 64] };
const UNDER_THEME = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm', 'A'], UNDER_CHORUS = ['Bb', 'C', 'Dm', 'F', 'Bb', 'C', 'A', 'A'];
const PARTS = [{ tune: THEME, under: UNDER_THEME }, { tune: CHORUS, under: UNDER_CHORUS, big: 0.8 }, { tune: THEME, under: UNDER_THEME, breath: true }, { tune: CHORUS, under: UNDER_CHORUS, big: 1 }];
const ROLL = [0, 3, 6, 8, 11, 14]; // where the moving strings lean in: 3 + 3 + 2
// What has to be made before the fight, and nothing more.
const sung = Object.values(CHORDS).flatMap(([, ...c]) => c), theme = THEME.flat().map(([, n]) => n), chorus = CHORUS.flat().map(([, n]) => n);
export const NOTES = { strings: [...Object.values(CHORDS).flat(), ...theme, ...chorus], choir: sung, shamisen: theme.map((n) => n - 12), koto: [...chorus, ...sung, ...sung.map((n) => n + 12)] };
export const BARS = PARTS.length * 8;

// One sixteenth note of the piece. to: where it is heard, S: seconds a step lasts.
export function playFight(band, step, t, S, to) {
  const at = step % 16, bar = Math.floor(step / 16) % BARS, P = PARTS[bar >> 3], n = bar % 8, [bass, ...chord] = CHORDS[P.under[n]], late = () => Math.random() * 0.009, big = P.big ?? 0;
  if (at === 0) { // the ground: one long bass note and the chord, sung
    band.bow(bass, t, 15 * S, P.breath ? 0.18 : 0.32, { to, attack: 0.09, open: 1300, send: 0.2 });
    chord.forEach((c, i) => { band.bow(c, t + late(), 15 * S, P.breath ? 0.09 : 0.13 + big * 0.12, { to, who: 'choir', attack: P.breath ? 0.5 : 0.16, open: 3000 + big * 3500, pan: (i - 1) * 0.45, send: 0.6 }); if (big) band.bow(c, t + late(), 15 * S, 0.08, { to, attack: 0.2, open: 2600, pan: (1 - i) * 0.35 }); });
  }
  // Strings that keep moving: this, not the drum, is what drives the fight.
  if (!P.breath) { const lean = ROLL.includes(at), c = [chord[0], chord[2], chord[1], chord[2]][at % 4]; if (lean || at % 2 === 0) band.bow(c, t + late(), 0.085, lean ? 0.3 : 0.17, { to, attack: 0.012, open: lean ? 5200 : 3400, swell: 0.1, fall: 0.045, pan: -0.28, send: 0.22 }); }
  if (P.breath || big === 1) { const c = chord[[0, 1, 2, 1, 2, 0, 1, 2][at % 8]] + (at % 8 > 3 ? 12 : 0); if (P.breath ? at % 2 === 0 : at % 4 === 2) band.strike('koto', c, t + late(), P.breath ? 0.5 + 0.12 * (at % 8 === 0) : 0.42, { to, pan: 0.3, send: 0.45 }); }
  for (const [s, note, long] of P.tune[n]) if (s === at) {
    if (P.breath) { band.blow(note, t, long * S * 0.96, 0.3, { to, pan: 0.06 }); continue; }
    band.bow(note, t, long * S * 0.95, 0.4, { to, attack: 0.035, open: 7500, swell: 0.3, fall: 0.12, pan: 0.08, send: 0.5 }); band.strike(big ? 'koto' : 'shamisen', big ? note : note - 12, t, 0.62, { to, pan: 0.16, send: 0.35 });
    if (big) band.blow(note, t + 0.01, long * S * 0.95, 0.17 * big, { to, pan: -0.12 });
  }
  // Drums: the start of a phrase, a light answer, and small sticks that nobody notices until they stop.
  if (P.breath) { if (n === 7 && at >= 8) band.strike('drum', 2, t, 0.14 + (at - 8) * 0.045, { to, pan: 0.2 }); return; }
  if (at === 0 && n % 4 === 0) band.strike('drum', 0, t, 0.62, { to, send: 0.5, long: 0.5 });
  if (at === 8 || (at === 14 && n % 2)) band.strike('drum', 1, t, at === 8 ? 0.42 : 0.3, { to, pan: -0.2, send: 0.35, long: 0.2 });
  if (at % 4 === 2) band.strike('drum', 3, t + late(), 0.26 + big * 0.06, { to, pan: at < 8 ? 0.4 : -0.4, send: 0.2 });
  if (n === 7 && at >= 10) band.strike('drum', 2, t, 0.2 + (at - 10) * 0.05, { to, pan: (at - 13) * 0.1 });
}
