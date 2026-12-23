import { U } from './surface.js';

// The same wind the shaders use (see gust() in surface.js), readable from JavaScript.
// Grass, leaves, petals, scarf and cloak all feel this one field, so they always agree.
export const WIND = { x: 0.83, z: 0.55 };
const fract = (v) => v - Math.floor(v);
function hash(x, y) {
  x = fract(x * 123.34); y = fract(y * 456.21);
  const d = x * (x + 45.32) + y * (y + 45.32);
  return fract((x + d) * (y + d));
}
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g;
}
export function gust(x, z) {
  const u = x - WIND.x * U.uGust.value, v = z - WIND.z * U.uGust.value;
  const t = Math.min(1, Math.max(0, (vnoise(u * 0.055, v * 0.055) * 0.7 + vnoise(u * 0.16 + 9, v * 0.16 + 9) * 0.3 - 0.3) / 0.45));
  return t * t * (3 - 2 * t) * U.uWind.value;
}
