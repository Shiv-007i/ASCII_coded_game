// The music of a fight, as a written piece. Original. 32 bars of sixteen steps at 160 beats a minute, 48 seconds:
// 0 the riff falls on you, 8 the theme over it, 16 a held breath, 20 the chorus with everybody, 28 the riff again, harder.
// The drums are short and never play two bars alike, so they push without booming. heat 0..1: how close somebody is to losing.
// Notes are midi numbers. A tune is a list of [step, note, steps long] for every bar.
export const BEAT = 60 / 160 / 4; // seconds of one step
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
const RIFF = [ // the low string: [step, note]. Off the beat, so it leans forward
  [[0, 38], [3, 38], [6, 41], [8, 38], [10, 38], [11, 39], [14, 36]], [[0, 38], [3, 38], [6, 43], [8, 44], [10, 43], [12, 41], [14, 39]],
  [[0, 38], [2, 38], [3, 38], [6, 41], [8, 38], [11, 46], [14, 45]], [[0, 34], [3, 34], [6, 36], [8, 36], [10, 37], [12, 37], [13, 37], [14, 37], [15, 37]],
];
const LICK = [[[0, 74], [1, 74], [3, 75], [4, 74], [6, 69], [8, 74], [9, 74], [11, 77], [12, 75], [14, 74]], [[0, 81], [2, 80], [3, 77], [4, 75], [6, 74], [8, 75], [10, 77], [12, 74], [13, 75], [14, 74]], [[0, 74], [1, 74], [3, 75], [4, 77], [6, 81], [8, 82], [9, 81], [11, 77], [12, 75], [14, 77]], [[0, 79], [2, 77], [4, 75], [6, 74], [8, 73], [9, 73], [10, 74], [11, 75], [12, 76], [13, 79], [14, 81], [15, 85]]];
const KICK = ['x..x..x...x.x...', 'x..x..x.x..x..x.', 'x.x...x...x.x..x', 'x..x..x.x.x.x...'], SNARE = ['....X..o....X...', '....X..o..o.X..o', '....X.......X.o.', '....X..o....XoXX'], TOMS = [[8, 6], [9, 6], [10, 5], [11, 5], [12, 5], [13, 4], [14, 4], [15, 4]];
const sung = Object.values(CHORDS).flatMap(([, ...c]) => c), theme = THEME.flat().map(([, n]) => n), chorus = CHORUS.flat().map(([, n]) => n);
// What has to be made before the fight, and nothing more.
export const NOTES = { kit: [0, 1, 2, 3, 4, 5, 6], growl: [...RIFF.flat().map(([, n]) => n), ...Object.values(CHORDS).map(([b]) => b)], shamisen: [...LICK.flat().map(([, n]) => n), ...theme.map((n) => n - 12)], strings: [...Object.values(CHORDS).flat(), ...theme, ...chorus], choir: sung, koto: chorus };

// One sixteenth note of the piece. to: where it is heard, S: seconds a step lasts.
export function playFight(band, step, t, S, to, heat = 0) {
  const at = step % 16, bar = Math.floor(step / 16) % 32, part = bar < 8 ? 'riff' : bar < 16 ? 'theme' : bar < 20 ? 'breath' : bar < 28 ? 'chorus' : 'end', n = bar % 4, late = () => Math.random() * 0.005, hot = heat > 0.55;
  const tune = part === 'theme' ? THEME[bar - 8] : part === 'chorus' ? CHORUS[bar - 20] : null, [bass, ...chord] = CHORDS[part === 'theme' ? UNDER_THEME[bar - 8] : part === 'chorus' ? UNDER_CHORUS[bar - 20] : part === 'breath' ? ['Dm', 'Bb', 'Gm', 'A'][n] : 'Dm'];
  const hit = (k, v, pan = 0, send = 0.08) => band.strike('kit', k, t + (k ? late() : 0), v, { to, pan, send }), stab = (v, long = 1.6) => chord.forEach((c, i) => { band.bow(c, t, long * S, v, { to, who: 'choir', attack: 0.012, open: 6500, swell: 0.1, fall: 0.09, pan: (i - 1) * 0.4, send: 0.5 }); band.bow(c + 12, t, long * S, v * 0.9, { to, attack: 0.01, open: 7000, swell: 0.1, fall: 0.07, pan: (1 - i) * 0.4 }); });

  if (part === 'breath') { // everything stops but one great drum, voices, and something that climbs
    if (at === 0) { hit(4, 1, 0, 0.7); hit(0, 0.9); chord.forEach((c, i) => band.bow(c, t, 15 * S, 0.3, { to, who: 'choir', attack: 0.05, open: 4200, pan: (i - 1) * 0.5, send: 0.7 })); band.bow(bass, t, 15 * S, 0.3, { to, attack: 0.03, open: 1500 }); }
    if (at === 10 && n < 3) hit(5, 0.7, 0.2, 0.6);
    if (n < 3) { for (const [s, note] of LICK[n]) if (s === at && s % 3 === 0) band.strike('shamisen', note, t, 0.6, { to, send: 0.5, pan: -0.1 }); } else { hit(1, 0.25 + at * 0.045, at % 2 ? 0.15 : -0.15); if (at >= 8) band.bow(57 + at, t, S * 0.9, 0.2 + (at - 8) * 0.03, { to, attack: 0.01, open: 6000, swell: 0.1, fall: 0.03 }); }
    return;
  }
  // ---- what pushes ----
  if (KICK[n][at] === 'x' || (hot && at % 2 === 0 && part !== 'theme')) hit(0, KICK[n][at] === 'x' ? 0.74 : 0.5);
  const snare = SNARE[n][at]; if (snare !== '.') hit(1, snare === 'X' ? 0.95 : 0.42, 0.05, 0.25);
  if (at % 2 === 0 || part === 'chorus' || part === 'end' || hot) hit(2, at % 4 === 2 ? 0.68 : at % 2 ? 0.34 : 0.48, at % 4 < 2 ? 0.35 : -0.35, 0);
  if (at === 0 && (bar % 8 === 0 || bar === 20 || bar === 28)) hit(3, 0.62, 0.2, 0.4); if (at === 0 && bar % 4 === 0) hit(4, 0.7, -0.1, 0.4);
  if (bar % 8 === 7) for (const [s, k] of TOMS) if (s === at) hit(k, 0.62 + (s - 8) * 0.045, (k - 5) * -0.35, 0.3);
  // ---- the low string: the riff, or the ground of the tune in the same rhythm ----
  for (const [s, note] of RIFF[n]) if (s === at) { const low = tune ? bass - (bass > 43 ? 12 : 0) : note; band.strike('growl', low, t, at === 0 ? 0.72 : 0.62, { to, send: 0.05, pan: -0.08 }); if (part !== 'theme') band.strike('growl', low + 12, t, 0.62, { to, send: 0.05, pan: 0.22 }); }
  // Strings that never rest.
  const c = [chord[0], chord[2], chord[1], chord[2]][at % 4] + (part === 'chorus' || hot ? 12 : 0), lean = at % 3 === 0; if (tune || at % 2 === 0) band.bow(c, t + late(), 0.06, lean ? 0.27 : 0.15, { to, attack: 0.006, open: lean ? 6500 : 3800, swell: 0.1, fall: 0.03, pan: -0.32, send: 0.15 });
  if (!tune) { for (const [s, note] of LICK[n]) if (s === at) { band.strike('shamisen', note - (bar < 4 ? 12 : 0), t, 0.98, { to, send: 0.2, pan: 0.14 }); if (part === 'end' || bar > 3) band.bow(note, t, 1.2 * S, 0.24, { to, attack: 0.008, open: 7000, swell: 0.1, fall: 0.05, pan: 0.2 }); } if ((at === 0 || at === 6 || (at === 11 && n === 3)) && (bar > 3)) stab(at ? 0.24 : 0.32); return; }
  // ---- the tune, over a choir that hits instead of floating ----
  const big = part === 'chorus'; if (at === 0 || at === 6 || at === 11) stab(big ? 0.27 : 0.17, at === 11 ? 4 : 3);
  for (const [s, note, long] of tune) if (s === at) { band.bow(note, t, long * S * 0.95, 0.62, { to, attack: 0.012, open: 11000, swell: 0.25, fall: 0.07, pan: 0.1, send: 0.35 }); band.strike(big ? 'koto' : 'shamisen', big ? note : note - 12, t, 0.72, { to, pan: 0.18, send: 0.25 }); if (big) { band.bow(note - 12, t, long * S * 0.95, 0.34, { to, attack: 0.012, open: 7000, swell: 0.25, fall: 0.07, pan: -0.15 }); band.blow(note, t, long * S * 0.95, 0.2, { to, pan: -0.1 }); } }
}
