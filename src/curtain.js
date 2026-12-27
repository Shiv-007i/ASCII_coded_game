import * as THREE from 'three';
import { lerp } from './kit.js';
import { FIRST, GLYPHS, KANJI as SIGNS, LENGTHS, LINES, LONGEST, WRITTEN } from './letters.js';
import { COMMON, U } from './surface.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

// THE CURTAIN
// 1. The world is drawn to a hidden image (alpha = what each pixel is, see ID in kit.js).
// 2. A small light image collects sun shafts, glow and soft contact shadows.
// 3. One fragment per character cell measures the shape inside it and picks the closest glyph.
// 4. The print weaves the glyphs into the picture. The world is text; light, steel and fish stay real.
// 5. Behind the curtain the picture itself is richer: wet stone mirrors the scene, lantern light hangs in the
//    mist, edges are smoothed, and it is dusk, with the letters as the light: they burn near the samurai, lanterns and
//    footprints, ripple with the wind, and flare when a blow lands. Then the whole weave glows.
// 6. All of it is shot like a scene at dusk: calm evening colours like a film, soft focus far away,
//    letters that only burn where there is light, sideways bloom, grain, and the wide bars of a cinema.
// The letters are Japanese and square (letters.js). Where there is an edge, the one with the closest shape stands there;
// calm places carry real old texts, a different one for every material.
// Shape matching follows the idea in "Beyond the Luminance Ramp" (Edoardo Lunardi, Codrops),
// rewritten with exact 3 x 3 coverage and memory against flicker.

export const FONT = '"M PLUS 1 Code"';
const BAR = 0.058; // height of each cinema bar, as a share of the picture

const quadVertex = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';

const SHARED = /* glsl */ `
precision highp int;
uniform sampler2D tScene, tDepth;
uniform vec3 uSunAt; // where the sun is on screen, and how much it matters
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Filmic curve with a little contrast.
vec3 film(vec3 c){ c = max(c, 0.) * 1.12; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
float metres(float z){ return .1 * 900. / (900. - z * 899.9); }
int idAt(vec2 uv){ return int(texelFetch(tScene, ivec2(uv * vec2(textureSize(tScene, 0))), 0).a + .5); }
const vec3 GOLD = vec3(1., .6, .26);`;

// The evening sky, laid on in bands of wiped colour like the sky of a woodblock print.
const PAINT = /* glsl */ `
uniform float uLake;
vec3 paintSky(vec3 ray){
  if (uLake > .5) { float s = dot(normalize(ray.xz + 1e-4), normalize(uSunDir.xz)) * .5 + .5; s *= s; return mix(mix(vec3(.10, .085, .21), vec3(.50, .11, .10), s), vec3(.03, .025, .07), smoothstep(0., .5, max(ray.y, 0.))); }
  float up = max(ray.y, 0.), side = dot(normalize(ray.xz + 1e-4), normalize(uSunDir.xz)) * .5 + .5; side *= side;
  vec3 c = mix(mix(vec3(.31, .29, .35), vec3(.8, .5, .32), side), mix(vec3(.2, .2, .28), vec3(.44, .3, .31), side), smoothstep(0., .16, up));
  return mix(mix(c, mix(vec3(.115, .125, .19), vec3(.2, .165, .215), side), smoothstep(.08, .36, up)), vec3(.05, .06, .105), smoothstep(.26, .72, up));
}`;

const lightFragment = SHARED + /* glsl */ `
uniform vec2 uSize; uniform float uAspect;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float jitter = hash(gl_FragCoord.xy);
  // Glow: only what is brighter than paper.
  vec3 glow = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec4 s = texture2D(tScene, uv + (vec2(i & 1, i >> 1) - .5) / uSize);
    vec3 c = min(s.rgb, 6.); float l = dot(c, vec3(.3, .55, .15));
    glow += c * max(l - 1.1, 0.) / max(l, .001) * .25;
  }
  // Shafts: how much open sky lies between here and the sun.
  float ray = 0.;
  if (uSunAt.z > 0.) {
    vec2 to = uSunAt.xy - uv; float open = 0.;
    for (int i = 0; i < 16; i++) {
      vec2 p = uv + to * (float(i) + jitter) / 16.;
      if (any(lessThan(p, vec2(0.))) || any(greaterThan(p, vec2(.999)))) { open += .5; continue; }
      int id = idAt(p);
      open += id == 0 || id == 14 ? 1. : 0.;
    }
    ray = pow(open / 16., 2.) * exp(-length(to * vec2(uAspect, 1.)) * 1.7) * uSunAt.z;
  }
  // Contact shadows: is there something close in front of the air around this point?
  float z = metres(texture2D(tDepth, uv).r), dark = 0.;
  if (z < 70.) {
    float r = clamp(.55 / z, .004, .12);
    for (int i = 0; i < 8; i++) {
      float a = (float(i) + jitter) * 2.4, k = sqrt((float(i) + .5) / 8.) * r;
      float d = z - metres(texture2D(tDepth, uv + vec2(cos(a) / uAspect, sin(a)) * k).r);
      dark += smoothstep(.03, .2, d) * smoothstep(1.3, .5, d);
    }
  }
  gl_FragColor = vec4(glow * .55 + GOLD * ray * .5, 1. - dark / 8. * .8);
}`;

const blurFragment = /* glsl */ `
uniform sampler2D tLight; uniform vec2 uStep;
void main(){
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(tLight, 0)); vec4 s = vec4(0.); float w = 0.;
  // Reading between two pixels gives both for the price of one.
  s = texture2D(tLight, uv);
  s += (texture2D(tLight, uv + uStep * 1.432) + texture2D(tLight, uv - uStep * 1.432)) * 1.608 + (texture2D(tLight, uv + uStep * 3.4) + texture2D(tLight, uv - uStep * 3.4)) * .75; w = 5.716;
  gl_FragColor = min(max(s / w, vec4(0.)), vec4(16.));
}`;

const cellFragment = SHARED + /* glsl */ `
uniform sampler2D tShape, tPrev, tLines;
uniform vec2 uTexel; uniform ivec2 uGrid; uniform int uCount;
const int WRITTEN[20] = int[20](${WRITTEN.join(', ')}), LENGTHS[${LENGTHS.length}] = int[${LENGTHS.length}](${LENGTHS.join(', ')}); uniform float uBeat, uStill;
float tone(vec3 c){ return dot(film(c), vec3(.35, .5, .15)); }
// Cells remember their last colour, so one bad value would stay forever. max() drops NaN; isnan() gets optimised away.
vec4 clean4(vec4 c){ return min(max(c, vec4(0.)), vec4(64., 64., 64., 511.)); }
void main(){
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 old = clean4(texelFetch(tPrev, cell, 0));
  vec3 sum = vec3(0.); float v[9], n[9], all = 0.; for (int i = 0; i < 9; i++) v[i] = n[i] = 0.;
  for (int y = 0; y < 6; y++) for (int x = 0; x < 6; x++) {
    vec4 s = clean4(texelFetch(tScene, ivec2((vec2(cell * 6 + ivec2(x, y)) + .5) * uTexel), 0));
    s.rgb = min(s.rgb, 4.);
    // Slots go top-left, top-middle, top-right, next row... The hidden image starts at the bottom.
    // The fighters stand in front of the cloth: their colours must not leak into the letters around them.
    float w = s.a > 9.5 && s.a < 12.5 ? .01 : 1.; int slot = (2 - y / 2) * 3 + x / 2;
    v[slot] += tone(s.rgb) * w; n[slot] += w; sum += s.rgb * w; all += w;
  }
  sum /= all; for (int i = 0; i < 9; i++) v[i] /= n[i];
  for (int i = 0; i < 9; i++) if (n[i] < .5) v[i] = dot(film(sum), vec3(.35, .5, .15));
  float peak = 0., low = 1.;
  for (int i = 0; i < 9; i++) { peak = max(peak, v[i]); low = min(low, v[i]); }
  // Even areas get a light, even weave. Where something has an edge, the glyph follows the edge.
  float edge = smoothstep(.05, .3, peak - low);
  for (int i = 0; i < 9; i++) {
    float shape = peak > .001 ? pow((v[i] - low * .75) / max(peak - low * .75, .001), 1.5) * peak : 0.;
    v[i] = clamp(mix(v[i] * (.24 + .6 * v[i]), shape * 1.05, edge), 0., 1.);
  }
  // Which letter of its text would stand here: down the columns, from the right edge to the left.
  int line = WRITTEN[clamp(idAt((vec2(cell) + .5) / vec2(uGrid)), 0, 19)], place = uGrid.y - 1 - cell.y + (uGrid.x - 1 - cell.x) * uGrid.y, written = int(texelFetch(tLines, ivec2(place % LENGTHS[line], line), 0).r);
  int prev = int(old.a), best = 0; float fresh = fract(old.a), even = 1. - edge; float bestD = 1e9, prevD = 1e9;
  for (int g = 0; g < uCount; g++) {
    float d = 0.;
    for (int i = 0; i < 9; i++) { float w = texelFetch(tShape, ivec2(i, g), 0).r, e = v[i] - w; d += e * e; }
    // On even ground there is no shape to follow. Real writing stands there, and its brightness carries the tone (see print).
    d = mix(d, g == written ? 0. : 1., even);
    if (g == prev) prevD = d;
    if (d < bestD) { bestD = d; best = g; }
  }
  // A cell waits for a clearly better character before it changes. This is what stops the shimmer.
  if (prevD < bestD * 1.45 + .025) best = prev;
  // The part behind the point remembers how new the letter is. New ones flash and cool down.
  fresh = best != prev ? .9375 * uStill : max(0., fresh - (hash(vec2(cell) + uBeat) < .45 ? .0625 : 0.));
  gl_FragColor = vec4(mix(old.rgb, sum, .75), float(best) + fresh);
}`;

const HASH = /float hash\(vec2 p\)[^\n]*\n/;
const printFragment = COMMON + SHARED.replace(HASH, '') + PAINT + /* glsl */ `
uniform sampler2D tPaint, tKanji, tCells, tAtlas, tLight, tGhost, tFire, tMirror, tAir, tHero;
uniform float uSharp;
varying float vSeen; varying vec3 vRay;
uniform ivec2 uCell, uDrift; uniform int uAcross;
// One large sign. at: where in it, size: how big it is printed.
float kanji(float seed, ivec2 at, int size){
  int k = int(seed * 971.) % ${SIGNS.length}; vec2 full = vec2(textureSize(tKanji, 0)); float s = full.x / 8.;
  return textureLod(tKanji, (vec2(k % 8, k / 8) * s + (vec2(at.x, size - 1 - at.y) + .5) * s / float(size)) / full, 0.).r;
}
uniform vec2 uSize, uLens;
uniform float uWipe, uLensR, uText, uRush, uDim, uInk, uDusk;
// How strongly each material turns to text, in ID order. Light, steel, petals, sun and fish are real.
const float WEAVE[20] = float[20](.55, .7, .6, .85, 1.1, 1., 1.15, 1.15, .7, 0., .1, .12, 0., 0., 0., .6, .9, 0., 0., 0.);
float luma(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
// The scene with its stair-steps smoothed away (after FXAA by Timothy Lottes).
vec3 smoothScene(vec2 uv){
  vec2 px = 1. / vec2(textureSize(tPaint, 0));
  vec3 m = film(texture2D(tPaint, uv).rgb);
  float a = luma(film(texture2D(tScene, uv + vec2(-1., -1.) * px).rgb)), b = luma(film(texture2D(tScene, uv + vec2(1., -1.) * px).rgb));
  float c = luma(film(texture2D(tScene, uv + vec2(-1., 1.) * px).rgb)), d = luma(film(texture2D(tScene, uv + vec2(1., 1.) * px).rgb)), e = luma(m);
  float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
  if (hi - lo < max(.03, hi * .08)) return m * clamp(1. + (e - (a + b + c + d) * .25) * 3., .85, 1.2); // fine grain, brought out again after the picture was enlarged
  vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * .03, .008)), -8., 8.) * px;
  vec3 A = .5 * (film(texture2D(tScene, uv - dir / 6.).rgb) + film(texture2D(tScene, uv + dir / 6.).rgb));
  vec3 B = A * .5 + .25 * (film(texture2D(tScene, uv - dir * .5).rgb) + film(texture2D(tScene, uv + dir * .5).rgb));
  float l = luma(B); return l < lo || l > hi ? A : B;
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uSize;
  float aspect = uSize.x / uSize.y;
  vec4 light = texture2D(tLight, uv);
  int id = idAt(uv);
  bool sky = id == 0 || id == 14 || id == 15, his = id >= 10 && id <= 12;
  vec3 real = smoothScene(uv) * (sky ? 1. : mix(1., light.a, .85)); float body = 0.;
  if (uSharp < .5 && his) real = film(texture2D(tPaint, uv).rgb / float(id)); // the same tone as in the sharp drawing below, whose alpha is this number too
  if (uSharp > .5) { // the characters, drawn sharp, with a line of ink around them
    vec4 h = textureLod(tHero, uv, 0.); body = clamp(h.a, 0., 1.);
    if (his && body < .5) { // the soft first drawing is a little wider than the sharp one: look past it
      vec2 lo = 2.2 / vec2(textureSize(tScene, 0));
      vec4 beside = vec4(0., 0., 0., -1.);
      for (int i = 0; i < 8; i++) { float q = float(i) * .785; vec4 s = texelFetch(tScene, ivec2((uv + vec2(cos(q), sin(q)) * lo) * vec2(textureSize(tScene, 0))), 0); if (beside.a < 0. && (s.a < 9.5 || s.a > 12.5)) beside = s; }
      if (beside.a >= 0.) { id = int(beside.a + .5); his = false; sky = id == 0 || id == 14 || id == 15; real = film(beside.rgb); }
    }
    vec2 px1 = 1.6 / uSize; float hull = min(min(textureLod(tHero, uv + vec2(px1.x, 0.), 0.).a, textureLod(tHero, uv - vec2(px1.x, 0.), 0.).a), min(textureLod(tHero, uv + vec2(0., px1.y), 0.).a, textureLod(tHero, uv - vec2(0., px1.y), 0.).a));
    vec3 drawn = film(h.rgb / max(h.a, .02)) * mix(.16, 1., smoothstep(.05, .85, hull));
    real = mix(real, drawn, body); if (body > .5 && !his) { his = true; sky = false; id = 10; }
  }

  float wob = (sin(uv.y * 9.) * .5 + sin(uv.y * 23. + 1.7) * .25) * .025;
  float rim = uLensR - length(gl_FragCoord.xy - uLens);
  float clean = max(smoothstep(0., .012, uWipe * 1.12 - .06 + wob - uv.x), smoothstep(0., 2., rim));

  ivec2 cell = px / uCell;
  vec4 c = texelFetch(tCells, cell, 0);
  int g = int(c.a); float fresh = fract(c.a);
  ivec2 at = px - cell * uCell;
  float ink = texelFetch(tAtlas, ivec2(g % uAcross, g / uAcross) * uCell + ivec2(at.x, uCell.y - 1 - at.y), 0).r;
  ivec2 lit = at + ivec2(-1, 1); // the same letter seen from the light: where only this one has ink, the letter throws its shadow
  float shadow = lit.x < 0 || lit.y >= uCell.y ? 0. : texelFetch(tAtlas, ivec2(g % uAcross, g / uAcross) * uCell + ivec2(lit.x, uCell.y - 1 - lit.y), 0).r * (1. - ink);
  float on = 1. - clean, k = clamp(WEAVE[clamp(id, 0, 19)] * uText * 1.5, 0., 1.) * on;

  if (id == 3) k *= .62; else if (his) k *= .4; // grass is fine already, and cloth has its own patterns
  ivec2 four = cell / 2; float s4 = hash(vec2(four) * 1.13 + 4.7); bool large = s4 < .06; // here four letters may join into one
  float seed = large ? s4 * 9. : hash(vec2(cell)), beat = .95 + .05 * sin(uTime * (1.5 + seed * 3.) + seed * 40.);
  vec3 fire = on > 0. && !sky ? texture2D(tFire, uv).rgb : vec3(0.);
  if (his) fire *= .3; // on himself it would drown the colours of his clothes
  if (id == 15) k = 0.;
  float bright = dot(film(c.rgb * 1.4), vec3(.35, .5, .15));
  // In the shade the writing thins out letter by letter, so the darkness stays clean.
  if (!sky && !his) k *= smoothstep(seed * .36 - .04, seed * .36 + .18, bright + dot(fire, vec3(.1)) - .06);
  // Letters gather where there is light, and let the picture speak where there is none.
  if (!sky && !his) k *= mix(1., .62 + .38 * smoothstep(.12, 1., dot(fire, vec3(.5))), uDusk * on);
  // The picture sinks into moonlight. The letters keep its colour, and carry the light.
  vec3 blue = mix(real, vec3(luma(real)) * vec3(.62, .82, 1.35), .5) * vec3(.3, .33, .45);
  vec3 night = mix(real, blue, uDusk * on * (his ? .12 : 1.));
  if (uLake > .5) night = mix(real, his ? real : mix(vec3(luma(real)), real, 1.18) * (id == 0 || id >= 14 ? vec3(1.) : vec3(.86, .82, .95)), uDusk * on);
  else if (id == 14) night = mix(night, mix(vec3(.86, .3, .15), vec3(1., .52, .25), smoothstep(-.05, .06, uv.y - uSunAt.y)), min(uDusk * 1.25, 1.) * on); // the sun burns down to an ember
  float painted = min(uDusk * 1.25, 1.) * on, fog = 0., near = 1.; vec3 ray = normalize(vRay), haze = vec3(0.);
  // The hidden picture is small, so the border between land and sky is worked out softly from its four nearest points.
  vec2 at4 = uv * vec2(textureSize(tScene, 0)) - .5, part = fract(at4); ivec2 p4 = ivec2(floor(at4)), end = textureSize(tScene, 0) - 1; float open = 0.;
  for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i & 1, i >> 1); float s = texelFetch(tScene, clamp(p4 + o, ivec2(0), end), 0).a; open += (s < .5 || abs(s - 15.) < .5 ? 1. : 0.) * mix(1. - part.x, part.x, float(o.x)) * mix(1. - part.y, part.y, float(o.y)); }
  vec3 plain = night;
  if (painted > 0. && id != 14) {
    haze = paintSky(vec3(ray.x, .03, ray.z)); vec3 dome = paintSky(ray) * (.5 + .62 * (id == 0 ? luma(real) : .78)); float side = dot(normalize(ray.xz), normalize(uSunDir.xz)) * .5 + .5;
    if (uLake > .5 && (id == 0 || id >= 15)) night = plain; // this sky is painted already, and the water is a true mirror
    else if (id == 0) night = mix(night, mix(min(plain, dome), dome, smoothstep(.3, 1., open)), painted); // the clouds of the real sky, in the colours of the evening
    else if (id == 15) night = mix(night, mix(haze * .74, vec3(.1, .105, .16), .12 + .6 * smoothstep(.0, .18, ray.y)), painted);
    else if (!his) {
      float z = metres(texture2D(tDepth, uv).r), mark = texture2D(tPaint, uv).a;
      night *= mix(vec3(1.08), uLake > .5 ? vec3(1.3, 1.02, 1.0) : vec3(1.55, 1.28, .92), side * side * painted); // looking towards the sun, the land turns golden
      // Far things sink into the colour of the horizon, layer behind layer.
      fog = id == 9 ? 0. : (1. - exp(-max(z - 14., 0.) * .012)) * .6 * painted;
      // The lens is focused on the fighters. What lies far behind them goes soft.
      float blur = smoothstep(22., 75., z) * painted; near = 1. - .5 * smoothstep(20., 70., z) * painted;
      if (blur > 0.) { vec2 b = 1.6 / vec2(textureSize(tPaint, 1)); vec3 s = vec3(0.); for (int i = 0; i < 4; i++) s += textureLod(tPaint, uv + (vec2(i & 1, i >> 1) * 2. - 1.) * b * .5, 1.3).rgb * .25; s = film(s); night = mix(night, mix(s, vec3(luma(s)) * vec3(.62, .82, 1.35), .5) * vec3(.3, .33, .45), blur * .85); }
      night = mix(night, haze * .6, fog);
      // The last light catches every edge that looks at the sky, and a line of ink closes every shape.
      night *= 1. - max(-mark, 0.) * .4 * painted; night += max(mark, 0.) * mix(vec3(.2, .25, .36), vec3(.9, .56, .3), side * side) * .24 * painted;
      night = mix(night, dome, smoothstep(.0, .7, open) * painted);
    }
  }
  vec3 under = night * (1. - .62 * k) + real * min(fire, 1.4) * .34 * on;
  vec3 base = film(c.rgb * 1.4 * (sky ? 1. : mix(1., light.a, .5)) + .012);
  float top = max(max(base.r, base.g), max(base.b, .001));
  vec3 letter = mix(base, base / top * pow(top, .7), .75) * mix(1., .82, uDusk * on) * beat + fire * (.3 + base) * 1.35;
  letter *= 1. + (vec3(hash(vec2(cell) + 1.7), hash(vec2(cell) + 5.3), hash(vec2(cell) + 9.1)) - .5) * vec3(.2, .13, .26); // hand-dyed: no two letters have quite the same colour
  letter += fresh * fresh * base * .5 * on;
  if (!sky && !his) letter *= mix(vec3(1.), vec3(1.2, 1.06, .84), painted);
  letter = mix(letter, haze * .8, fog * .7); if (!sky && !his) k *= near;
  // Four neighbours of the same tone may join into one large sign.
  if (!sky && !his && on > 0.) {
    if (large) {
      vec4 a = texelFetch(tCells, four * 2, 0), b = texelFetch(tCells, four * 2 + 1, 0); float la = luma(a.rgb), lb = luma(b.rgb);
      if (int(a.a) >= ${FIRST} && int(b.a) >= ${FIRST} && abs(la - lb) < .25 * max(la, lb)) { ink = kanji(s4 * 16., px - four * uCell * 2, uCell.y * 2); shadow = 0.; }
    }
  }
  // The sky stays empty and quiet. Only its stars are written.
  if (id == 0 && on > 0.) {
    ivec2 q = px + uDrift; int size = uCell.y; vec2 block = floor(vec2(q) / float(size));
    seed = hash(block * 1.7 + .5); ink = kanji(seed, q - ivec2(block) * size, size); shadow = 0.;
    k = step(.994, fract(seed * 57.3)) * smoothstep(.08, .35, ray.y) * (.4 + .2 * sin(uTime * (.4 + seed) + seed * 90.)) * on; letter = vec3(.8, .86, .95);
  }
  // Here and there a thread of letters runs down the sky like slow rain.
  if (id == 0 && on > 0.) {
    float lane = hash(vec2(float(cell.x), 3.)), run = fract(lane * 17. + uTime * (.03 + lane * .05)) * 1.5 - .25, tail = (float(cell.y) * float(uCell.y) / uSize.y) - (1. - run), thread = step(.985, lane) * step(0., tail) * exp(-tail * 9.);
    if (thread > .06) { ink = texelFetch(tAtlas, ivec2(g % uAcross, g / uAcross) * uCell + ivec2(at.x, uCell.y - 1 - at.y), 0).r; letter = vec3(.6, .68, .85); k = thread * .2 * on; }
  }
  under *= 1. - shadow * min(k, 1.) * .55;
  vec3 col = mix(under, letter, ink * min(k * 1.35, 1.));

  if (on > 0. && uDusk > 0.) {
    if (id == 8 || id == 2 || id == 1 || (id == 16 && uLake < .5)) {
      // Water is never perfectly still: the reflection is drawn soft, and softer the longer it is.
      vec2 soft = vec2(1.1, 1.9) / vec2(textureSize(tMirror, 0)); vec4 wet = texture2D(tMirror, uv) * .28;
      for (int i = 0; i < 6; i++) { float q = float(i) * 1.047; wet += texture2D(tMirror, uv + vec2(cos(q), sin(q)) * soft * (i % 2 == 0 ? 1. : 2.)) * .12; }
      wet *= uDusk * on; col = col * (1. - wet.a * .58) + wet.rgb; }
    col = 1. - (1. - min(col, 1.)) * exp(-texture2D(tAir, uv).rgb * uDusk * on);
  }

  // Real light lies over everything: shafts, glow, and the glare of the sun itself.
  vec3 shine = film(light.rgb) * mix(vec3(.85), id == 14 ? vec3(.14, .05, .02) : vec3(.5, .22, .13), uDusk * on);
  if (uSunAt.z > 0.) {
    vec2 d = (uv - uSunAt.xy) * vec2(aspect, 1.);
    float r = length(d), a = atan(d.y, d.x);
    float star = pow(abs(sin(a * 4. + .5)), 24.) * .5 + pow(abs(sin(a * 7. + 1.3)), 30.) * .3;
    float glare = exp(-r * 9.) * .55 + exp(-r * 2.6) * .2 + star * exp(-r * 6.5) * .3 + exp(-abs(d.y) * 70.) * exp(-abs(d.x) * 2.4) * .22;
    shine += GOLD * vec3(1., 1.1, 1.3) * glare * vSeen * uSunAt.z * mix(vec3(1.), vec3(.62, .22, .1) * (id == 14 ? .25 : .9), uDusk * on);
  }
  col = 1. - (1. - col) * (1. - clamp(shine, 0., 1.));

  if (!his) { vec4 g = texture2D(tGhost, uv); col = 1. - (1. - min(col, 1.)) * (1. - clamp(g.rgb * .62, 0., .92)); }

  // Grade: cool shadows, warm lights, a soft dark frame.
  float l = dot(col, vec3(.3, .59, .11));
  col = mix(col, col * mix(vec3(.9, .97, 1.12), vec3(1.05, 1.01, .93), smoothstep(.1, .7, l)), .8 * (1. - uDusk * on * .6));
  col *= 1. - .38 * smoothstep(.4, .95, length((uv - .5) * vec2(1.05, 1.)));
  col = mix(col, vec3(.95, .84, .66), smoothstep(2.5, 0., abs(rim)) * step(1., uLensR) * .6);
  // Before the strike the world goes quiet and dark; only he and his steel stay lit.
  col *= 1. - uDim * (his ? .1 : .3 + .55 * smoothstep(.12, .6, length((uv - .5) * vec2(aspect * .7, 1.))));
  // Speed lines rush in from the edges.
  if (uRush > .02) {
    vec2 q = (uv - .5) * vec2(aspect, 1.); float r = length(q), a = atan(q.y, q.x), lane = floor(a * 46.);
    float line = step(.72, hash(vec2(lane, floor(uRush * 9.)))) * smoothstep(.28 + hash(vec2(lane, 3.)) * .35, .95, r);
    col = mix(col, vec3(1., .93, .8), line * uRush * .75);
  }
  // One frame of ink: black, paper, and his red.
  float dark = smoothstep(.34, .4, dot(col, vec3(.3, .59, .11)));
  vec3 print = id == 11 ? vec3(.85, .06, .03) : id == 10 ? vec3(.05, .03, .03) : mix(vec3(.07, .04, .03), vec3(.96, .9, .8), dark);
  col = mix(col, print, uInk * .9);
  gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - .5) / 200., 1.);
}`;

// How much of the sun is in view: the same for the whole picture, so it is worked out four times, not two million.
const printVertex = SHARED + `varying float vSeen; varying vec3 vRay; uniform mat4 uUnproject; uniform vec3 uEye;
void main(){
  gl_Position = vec4(position.xy, 0., 1.); vSeen = 0.; vec4 far = uUnproject * vec4(position.xy, .5, 1.); vRay = far.xyz / far.w - uEye;
  if (uSunAt.z > 0.) for (int i = 0; i < 5; i++) {
    vec2 p = uSunAt.xy + vec2(i == 1 ? .02 : i == 2 ? -.02 : 0., i == 3 ? .03 : i == 4 ? -.03 : 0.);
    if (all(greaterThan(p, vec2(0.))) && all(lessThan(p, vec2(.999)))) { int s = idAt(p); vSeen += s == 14 || s == 0 ? .2 : 0.; } else vSeen += .1;
  }
}`;

// Everything soft is worked out on a picture nine times smaller: the fire in the letters, wet mirrors, glowing mist.
const airFragment = COMMON + SHARED.replace(HASH, '') + PAINT + /* glsl */ `
uniform vec3 uHeroFire, uRivalFire;
layout(location = 0) out vec4 oFire; layout(location = 1) out vec4 oMirror; layout(location = 2) out vec4 oAir;
uniform vec2 uSize; uniform mat4 uUnproject, uProject;
uniform vec4 uLights[8], uTrail[10], uPulse[6];
vec3 worldAt(vec2 uv){ vec4 w = uUnproject * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); return w.xyz / w.w; }
// Follows a mirrored ray through the picture. a: did it meet something?
vec4 mirror(vec3 P, vec3 R, float jitter){
  float t = .12 + jitter * .12;
  for (int i = 0; i < 13; i++) {
    vec4 q = uProject * vec4(P + R * t, 1.); vec3 s = q.xyz / q.w * .5 + .5;
    if (q.w <= 0. || any(lessThan(s.xy, vec2(0.))) || any(greaterThan(s.xy, vec2(.998)))) break;
    float gap = metres(s.z) - metres(texture2D(tDepth, s.xy).r);
    if (gap > 0. && gap < .35 + t * .3) { int id = idAt(s.xy); return vec4(film(texture2D(tScene, s.xy).rgb), id == 0 || id == 15 ? 0. : id >= 9 && id <= 14 ? 1. : .45); }
    t *= 1.55;
  }
  return vec4(0.);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize; int id = idAt(uv); bool sky = id == 0 || id == 14 || id == 15;
  vec3 P = worldAt(uv), fire = vec3(0.), ray = P - uEye; float far = length(ray); ray /= far;
  oFire = oMirror = vec4(0.);
  // What sets the letters alight at this spot in the world?
  if (!sky) {
    vec2 h = P.xz - uHero.xz, r2 = P.xz - uRival.xz;
    fire += uHeroFire * exp(-dot(h, h) / 30.) + uRivalFire * exp(-dot(r2, r2) / 30.);
    for (int i = 0; i < 8; i++) { vec3 d = P - uLights[i].xyz; fire += vec3(1., .5, .16) * uLights[i].w * 1.7 * exp(-dot(d, d) * .075); }
    for (int i = 0; i < 10; i++) { vec3 d = P - uTrail[i].xyz; fire += vec3(.35, .8, 1.) * uTrail[i].w * uTrail[i].w * .9 * exp(-dot(d, d) * 4.); }
    for (int i = 0; i < 6; i++) if (uPulse[i].w > 0.) {
      float r = length(P.xz - uPulse[i].xy), q = r - uPulse[i].z;
      fire += mix(vec3(.4, .85, 1.), vec3(1., .5, .18), smoothstep(.2, .9, uPulse[i].w)) * uPulse[i].w * 2.4 * (exp(-q * q * 1.4) + .3 * exp(-max(-q, 0.) * .7) * step(q, 0.));
    }
    if (id == 3 || id == 4) { float wave = gust(P.xz); fire += vec3(.41, .68, .71) * wave * wave * .55; }
    oFire.rgb = fire / (1. + dot(fire, vec3(.35, .45, .2)) * .8); // many fires together stay golden instead of flooding everything
  }
  // Wet stone and packed earth: a dark mirror with dry patches. a: how much of it is wet.
  if ((id == 8 || id == 2 || id == 1 || (id == 16 && uLake < .5)) && far < 60.) {
    vec2 e = 1.5 / vec2(textureSize(tDepth, 0)); vec3 N = normalize(cross(worldAt(uv + vec2(0., e.y)) - P, worldAt(uv + vec2(e.x, 0.)) - P));
    float level = smoothstep(.93, .985, abs(N.y));
    if (level > 0.) {
      float puddle = smoothstep(.3, .68, vnoise(P.xz * .55) * .7 + vnoise(P.xz * 1.9) * .3) * (id == 1 ? .35 : id == 2 ? .7 : 1.);
      vec3 ripple = vec3(vnoise(P.xz * 5. + uTime * .5) - .5, 0., vnoise(P.xz * 5. + 40. - uTime * .4) - .5) * .035;
      vec3 R = reflect(ray, normalize(vec3(0., 1., 0.) + ripple));
      float shy = .34 + .66 * pow(1. - max(R.y, 0.), 4.);
      vec4 hit = mirror(P + vec3(0., .03, 0.), R, .5);
      vec3 seen = mix(paintSky(R) * .55 + vec3(1., .4, .16) * pow(max(dot(R, uSunDir), 0.), 14.) * .9, hit.rgb * (hit.a > .9 ? 1.1 : .75), step(.01, hit.a));
      for (int i = 0; i < 8; i++) { vec3 d = normalize(uLights[i].xyz - P); seen += vec3(1., .55, .2) * uLights[i].w * pow(max(dot(vec3(d.x, d.y * .55, d.z), vec3(R.x, R.y * .55, R.z)), 0.), 90.) * 1.4; } // long streaks
      float wet = shy * level * (.35 + .65 * puddle); oMirror = vec4(min(seen, 4.) * wet, wet);
    }
  }
  // Lantern light hanging in the evening mist, summed along the whole line of sight.
  vec3 air = vec3(0.); float reach = min(far, 80.);
  for (int i = 0; i < 8; i++) if (uLights[i].w > 0.) {
    vec3 q = uEye - uLights[i].xyz; float b = dot(ray, q), h = 1. / sqrt(max(dot(q, q) - b * b, .06));
    air += vec3(1., .5, .18) * uLights[i].w * h * (atan((reach + b) * h) - atan(b * h)) * .05;
  }
  float mist = (1. - exp(-reach * .03)) * exp(-max((sky ? 14. : P.y) - uHero.y - .4, 0.) * .55) * (.6 + .4 * vnoise(P.xz * .16 - uGust * .1));
  oAir = vec4(air + mix(vec3(.05, .07, .16), paintSky(vec3(ray.x, .05, ray.z)) * .3, .6) * mist, 1.);
}`;

// The land behind the letters, painted: every spot takes the calmest of the four corners around it (after Kuwahara).
// Small noise melts into flat strokes of colour, and edges stay where they are.
const paintFragment = SHARED + /* glsl */ `
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(tScene, 0) - 1; vec4 here = texelFetch(tScene, p, 0); int id = int(here.a + .5);
  if (id == 0 || (id >= 9 && id <= 14)) { gl_FragColor = vec4(min(here.rgb, 64.), 0.); return; }
  // The edge of things. Above 0: it faces the open sky and catches light. Below 0: something nearer begins here, draw ink.
  ivec2 to = ivec2(uSunAt.x * float(top.x) > float(p.x) ? 1 : -1, 0); float mark = 0., z = metres(texelFetch(tDepth, p, 0).r);
  if (id != 15 && z < 110.) {
    float above = metres(texelFetch(tDepth, min(p + ivec2(0, 1), top), 0).r), beside = metres(texelFetch(tDepth, clamp(p + to, ivec2(0), top), 0).r), below = metres(texelFetch(tDepth, clamp(p - to, ivec2(0), top), 0).r), fine = id == 3 ? .16 : id == 4 ? .5 : 1.;
    mark = max(smoothstep(.1, .5, (above - z) / z), smoothstep(.1, .5, (beside - z) / z)) * smoothstep(110., 40., z) - smoothstep(.04, .2, (z - min(min(above, beside), below)) / z) * smoothstep(60., 20., z);
    mark *= fine;
  }
  vec3 out3 = vec3(0.); float all = 0.;
  for (int q = 0; q < 4; q++) {
    ivec2 way = ivec2(q % 2 * 2 - 1, q / 2 * 2 - 1); vec3 m = vec3(0.); float m2 = 0.;
    for (int i = 0; i < 5; i++) { ivec2 o = ivec2(i == 1 || i == 3 ? 2 : i == 4 ? 1 : 0, i == 2 || i == 3 ? 2 : i == 4 ? 1 : 0); vec3 c = min(texelFetch(tScene, clamp(p + o * way, ivec2(0), top), 0).rgb, 8.); m += c * .2; float l = dot(c, vec3(.3, .59, .11)); m2 += l * l * .2; }
    float l = dot(m, vec3(.3, .59, .11)), rough = max(m2 - l * l, 0.) / (l * l + .0004), w = 1. / (.004 + rough * rough * 4. + rough * .15);
    out3 += m * w; all += w;
  }
  gl_FragColor = vec4(mix(out3 / all, min(here.rgb, 8.), .2), mark);
}`;

const ghostFragment = SHARED + /* glsl */ `
uniform sampler2D tPast; uniform float uFresh;
void main(){
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(tPast, 0));
  int id = idAt(uv);
  vec4 past = min(max(texture2D(tPast, uv), 0.), 4.) * vec4(.80, .88, .93, .9) - .004;
  vec3 now = id == 11 ? vec3(1.6, .5, .3) : id == 12 ? vec3(1.6, 1.5, 1.3) : film(texture2D(tScene, uv).rgb) * 1.3 + vec3(.1, .16, .3);
  gl_FragColor = id >= 10 && id <= 12 ? max(past, vec4(now * uFresh, uFresh)) : max(past, 0.);
}`;

// The glow of the finished weave: bright letters bleed light into the dusk around them.
const glowFragment = /* glsl */ `
uniform sampler2D tWoven; uniform vec2 uSize;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize; vec3 s = vec3(0.);
  for (int i = 0; i < 4; i++) { vec3 c = texture2D(tWoven, uv + (vec2(i & 1, i >> 1) - .5) / uSize).rgb; float l = max(c.r, max(c.g, c.b)); s += c * smoothstep(.32, .95, l) * .25; }
  gl_FragColor = vec4(s, 1.);
}`;
const finishFragment = /* glsl */ `
uniform sampler2D tWoven, tGlow, tHaze; uniform vec2 uSize; uniform float uGlow, uTime, uMono, uShafts, uPower; uniform vec3 uSunAt, uBlowColor; uniform vec4 uBlow; // where on the screen, the angle of the cut, its age in seconds
float grain(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  vec3 c = texture2D(tWoven, uv).rgb, g = (texture2D(tGlow, uv).rgb * 1.1 + texture2D(tHaze, uv).rgb * .8) * uGlow;
  // Shafts of light: from every point a ray is walked towards the sun, collecting the brightness it meets.
  if (uShafts > 0. && uSunAt.z > 0.) { vec2 way = (uSunAt.xy - uv) / 22.; float reach = length(way * 22.), far = grain(gl_FragCoord.xy + fract(uTime) * 37.), sum = 0., w = 1.; vec2 p = uv + way * far;
    for (int i = 0; i < 22; i++) { if (p.x > 0. && p.x < 1. && p.y > 0. && p.y < 1.) sum += dot(texture2D(tHaze, p).rgb, vec3(.4, .4, .2)) * w; w *= .94; p += way; }
    g += vec3(1., .72, .42) * min(sum / 22., .6) * uShafts * smoothstep(1.3, .1, reach); }
  c = 1. - (1. - min(c, 1.)) * exp(-g * vec3(1.1, .86, .74)); // light spills a little warm, as on film
  float l = dot(c, vec3(.3, .59, .11)), on = min(uGlow * 1.25, 1.);
  // Graded like film: calm colours, cool shadows, warm light, soft shoulders, and blacks that never close completely.
  c = mix(c, vec3(l), .12 * on); c = mix(c, c * mix(vec3(.84, 1., 1.12), vec3(1.07, 1., .88), smoothstep(.06, .6, l)), on);
  c = mix(c, c * c * (3. - 2. * c), .3 * on); c = mix(c, c * .95 + vec3(.012, .016, .022), on);
  // Ink, paper and one colour: memories and the breath before a duel. Only red stays.
  if (uMono > 0.) { float red = smoothstep(.40, .27, max(c.g, c.b) / max(c.r, .02)) * smoothstep(.14, .3, c.r), k = pow(smoothstep(.02, 1.15, l), .74); vec3 ink = mix(vec3(.035, .03, .04), vec3(.94, .89, .80), k * k * (3. - 2. * k)); c = mix(c, mix(ink, vec3(.80, .10, .05) * (.35 + 1.5 * l), red), uMono); }
  // A blow that lands: one breath of black and white, a stroke along the cut, and the screen cracks like glass around it.
  if (uPower > 0.) {
    vec2 d = (uv - uBlow.xy) * vec2(uSize.x / uSize.y, 1.); float age = uBlow.w, r = length(d), turn = atan(d.y, d.x) / 6.2832 + .5, life = 1. - age / .42;
    if (uPower > .8 && age < .075) { float k = smoothstep(.10, .34, dot(c, vec3(.3, .59, .11))); k = age < .04 ? k : 1. - k; c = mix(vec3(.02), mix(vec3(1.), uBlowColor, .12), k); }
    float n = 23., s = floor(turn * n), j = grain(vec2(s, 3.) + floor(uBlow.xy * 40.)), ray = abs(fract(turn * n) - .5 - (j - .5) * .7) / n * 6.2832 * r, reach = (.10 + .34 * j) * uPower * smoothstep(0., .05, age);
    float bow = abs(r - reach * (.35 + .4 * grain(vec2(s, 8.)))), web = max(smoothstep(.0030, .0008, ray) * step(.015, r) * step(r, reach), smoothstep(.0028, .0008, bow) * step(.35, j)) * step(.5, uPower);
    c = mix(c, c * .55 + texture2D(tWoven, uv + d * .05).rgb * .6, smoothstep(reach, reach * .3, r) * .6 * life * step(.5, uPower)); c += web * mix(vec3(1.), uBlowColor, .25) * life * 1.1;
    vec2 way = vec2(cos(uBlow.z), sin(uBlow.z)); float along = dot(d, way) / (1.15 * uPower + .12), across = abs(dot(d, vec2(-way.y, way.x)) + .012 * sin(along * 3.)), thick = (.0008 + .0185 * uPower * uPower) * pow(max(1. - along * along, 0.), .8) * pow(max(life, 0.), 1.5) * step(along, age * 34. - 1.);
    c = mix(c, uBlowColor * 1.1, smoothstep(thick * 2.4, thick, across)); c = mix(c, vec3(1.), smoothstep(thick, thick * .5, across)); c += uBlowColor * exp(-across * 16.) * smoothstep(0., .01, thick) * .35;
  }
  c += (grain(gl_FragCoord.xy + fract(uTime * 7.) * 91.) - .5) * .035 * on * (1. - l);
  // The wide picture of a cinema.
  float bar = ${BAR} * smoothstep(.2, 1., on) * uSize.y; c *= step(bar, gl_FragCoord.y) * step(gl_FragCoord.y, uSize.y - bar);
  gl_FragColor = vec4(c, 1.);
}`;

export class Curtain {
  // detail: size of the picture under the text. The letters carry the look, so the world can be drawn small.
  mono = 0; shafts = 0; // mono: ink, paper and red. shafts: light falling through the trees
  wipe = 0; text = 0.6; detail = 0.6; rush = 0; dim = 0; ink = 0; ghost = 0;
  // How brightly the letters burn, and how dark it gets around them.
  glow = 0.8; dusk = 0.8; lens = { x: 0, y: 0, r: 0 };
  overlay = new THREE.Scene(); // drawn last, over the text: things made of pure light
  #renderer; #flip = 0; #scene = new THREE.Scene(); #cam = new THREE.Camera(); #quad; #at = new THREE.Vector3(); #cells; #light; #pulses = Array.from({ length: 6 }, () => new THREE.Vector4()); #next = 0; #glow; #haze; #ghosts; #air; #hero; #paint; #eye = new THREE.Vector3(); #aim = new THREE.Quaternion(); #haunted = 0; sharp = true;

  constructor(renderer) {
    this.#renderer = renderer;
    const t = (value = null) => ({ value }), v2 = () => t(new THREE.Vector2());
    const target = (extra) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra });
    this.hidden = target({ depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    const exact = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.#cells = [target(exact), target(exact)]; this.#light = [target(), target()];
    this.#ghosts = [target(), target()];
    this.#air = target({ count: 3 });
    this.#hero = target({ depthBuffer: true, samples: 4 }); this.#paint = target({ minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    this.woven = target({ type: THREE.UnsignedByteType }); this.#glow = [target(), target()]; this.#haze = [target(), target()];
    this.sun = t(new THREE.Vector3());
    U.uDepth.value = this.hidden.depthTexture;
    const both = { tScene: t(this.hidden.texture), tDepth: U.uDepth, uSunAt: this.sun };
    const make = (fragmentShader, uniforms, more) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: quadVertex, fragmentShader, uniforms, ...more });
    this.lightMat = make(lightFragment, { ...both, uSize: v2(), uAspect: t(1) });
    this.paintMat = make(paintFragment, both);
    this.blurMat = make(blurFragment, { tLight: t(), uStep: v2() });
    this.cellMat = make(cellFragment, { ...both, tShape: t(), tPrev: t(), tLines: t(), uGrid: t([1, 1]), uTexel: v2(), uCount: t(GLYPHS.length), uBeat: t(0), uStill: t(1) });
    this.ghostMat = make(ghostFragment, { ...both, tPast: t(), uFresh: t(0) });
    this.glowMat = make(glowFragment, { tWoven: t(this.woven.texture), uSize: v2() });
    this.finishMat = make(finishFragment, { tWoven: t(this.woven.texture), tGlow: t(this.#glow[0].texture), tHaze: t(this.#haze[0].texture), uSize: v2(), uGlow: t(0), uTime: U.uTime, uMono: t(0), uShafts: t(0), uSunAt: this.sun, uPower: t(0), uBlow: t(new THREE.Vector4()), uBlowColor: t(new THREE.Color()) });
    const unproject = t(new THREE.Matrix4());
    this.printMat = make(printFragment, { ...U, ...both, uUnproject: unproject, tPaint: t(this.#paint.texture), tKanji: t(), uDrift: t([0, 0]), tGhost: t(), uDusk: t(0), tFire: t(this.#air.textures[0]), tMirror: t(this.#air.textures[1]), tAir: t(this.#air.textures[2]), tCells: t(), tAtlas: t(), tLight: t(this.#light[0].texture), tHero: t(this.#hero.texture), uSharp: t(0),
      uCell: t([16, 16]), uAcross: t(16), uSize: v2(), uLens: v2(), uWipe: t(0), uLensR: t(0), uText: t(0), uRush: t(0), uDim: t(0), uInk: t(0) }, { vertexShader: printVertex });
    this.airMat = make(airFragment, { ...U, ...both, uSize: v2(), uUnproject: unproject, uProject: t(new THREE.Matrix4()), uPulse: t(this.#pulses) }, { glslVersion: THREE.GLSL3 });
    this.#quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.printMat);
    this.#quad.frustumCulled = false;
    this.#scene.add(this.#quad);
  }

  // Letters with very many strokes: drawn thinner, or they would close up into a black square.
  #dense = null;
  #heavy(family) {
    if (this.#dense) return this.#dense; const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 46px ${family}`;
    return this.#dense = new Set(GLYPHS.filter((ch) => { x.clearRect(0, 0, 48, 48); x.fillText(ch, 24, 25); const d = x.getImageData(0, 0, 48, 48).data; let ink = 0; for (let i = 3; i < d.length; i += 4) ink += d[i]; return ink / 255 / 48 / 48 > 0.33; }));
  }
  // Draw every glyph at its exact printed size, and measure where its ink sits.
  #atlas(w, h) {
    const across = 16, rows = Math.ceil(GLYPHS.length / across), family = `${FONT}, "Yu Gothic", "MS Gothic", sans-serif`;
    const canvas = document.createElement('canvas');
    canvas.width = across * w; canvas.height = rows * h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const heavy = this.#heavy(family);
    GLYPHS.forEach((ch, i) => {
      const x = (i % across) * w, y = Math.floor(i / across) * h;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.font = `${heavy.has(ch) ? 500 : 700} ${h * 0.98}px ${family}`; ctx.fillText(ch, x + w / 2, y + h * 0.53);
      ctx.restore();
    });
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const ink = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4];
    const shape = new Float32Array(9 * GLYPHS.length);
    GLYPHS.forEach((_, g) => {
      const ox = (g % across) * w, oy = Math.floor(g / across) * h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const slot = Math.min(2, Math.floor((y / h) * 3)) * 3 + Math.min(2, Math.floor((x / w) * 3));
        shape[g * 9 + slot] += ink[(oy + y) * canvas.width + ox + x] / 255 / ((w * h) / 9);
      }
    });
    // Each slot is scaled by its own fullest glyph, so flat tones use the whole vocabulary.
    for (let s = 0; s < 9; s++) {
      let peak = 1e-4;
      for (let g = 0; g < GLYPHS.length; g++) peak = Math.max(peak, shape[g * 9 + s]);
      for (let g = 0; g < GLYPHS.length; g++) shape[g * 9 + s] /= peak;
    }
    const tex = (data, tw, th, type) => { const q = new THREE.DataTexture(data, tw, th, THREE.RedFormat, type); q.unpackAlignment = 1; q.needsUpdate = true; return q; };
    this.printMat.uniforms.tAtlas.value?.dispose();
    this.cellMat.uniforms.tShape.value?.dispose();
    this.printMat.uniforms.tAtlas.value = tex(ink, canvas.width, canvas.height, THREE.UnsignedByteType);
    this.cellMat.uniforms.tShape.value = tex(shape, 9, GLYPHS.length, THREE.FloatType);
    this.cellMat.uniforms.tLines.value ??= tex(new Float32Array(LINES.flat()), LONGEST, LINES.length, THREE.FloatType);
    this.printMat.uniforms.uAcross.value = across;
    // The large signs, drawn twice as high as a letter.
    const s = h * 2, big = document.createElement('canvas'); big.width = 8 * s; big.height = Math.ceil(SIGNS.length / 8) * s;
    const b = big.getContext('2d'); b.fillStyle = '#fff'; b.textAlign = 'center'; b.textBaseline = 'middle'; b.font = `700 ${s * 0.94}px ${FONT}, "Yu Gothic", sans-serif`;
    SIGNS.forEach((ch, i) => b.fillText(ch, (i % 8 + 0.5) * s, (Math.floor(i / 8) + 0.54) * s));
    const seen = b.getImageData(0, 0, big.width, big.height).data, signs = new Uint8Array(big.width * big.height);
    for (let i = 0; i < signs.length; i++) signs[i] = seen[i * 4 + 3];
    this.printMat.uniforms.tKanji.value?.dispose(); const k = this.printMat.uniforms.tKanji.value = tex(signs, big.width, big.height, THREE.UnsignedByteType); k.minFilter = k.magFilter = THREE.LinearFilter;
  }

  // width, height and charHeight in device pixels.
  resize(width, height, charHeight) {
    const h = Math.max(8, Math.round(charHeight)), w = h; // Japanese letters are square
    this.cell = [w, h];
    this.cols = Math.ceil(width / w); this.rows = Math.ceil(height / h);
    this.#atlas(w, h);
    for (const c of this.#cells) c.setSize(this.cols, this.rows);
    this.woven.setSize(width, height); this.#hero.setSize(width, height);
    for (const l of this.#ghosts) l.setSize(Math.ceil(width / 3), Math.ceil(height / 3));
    this.#air.setSize(Math.ceil(width / 3), Math.ceil(height / 3)); this.airMat.uniforms.uSize.value.set(this.#air.width, this.#air.height);
    for (const l of this.#glow) l.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
    for (const l of this.#haze) l.setSize(Math.ceil(width / 16), Math.ceil(height / 16));
    this.finishMat.uniforms.uSize.value.set(width, height);
    const lw = Math.ceil(width / 6), lh = Math.ceil(height / 6);
    for (const l of this.#light) l.setSize(lw, lh);
    this.lightMat.uniforms.uSize.value.set(lw, lh); this.lightMat.uniforms.uAspect.value = this.aspect;
    this.printMat.uniforms.uCell.value = [w, h]; this.cellMat.uniforms.uGrid.value = [this.cols, this.rows];
    this.printMat.uniforms.uSize.value.set(this.cols * w, this.rows * h);
    U.uScreen.value.copy(this.printMat.uniforms.uSize.value);
  }

  figures = false;
  // Only the two, on nothing: enough for a film that covers the world.
  castOnly(scene, camera) {
    const r = this.#renderer, seen = camera.layers.mask, clear = r.getClearAlpha(), depth = U.uDepth.value; camera.layers.set(2); r.setClearAlpha(0); U.uDepth.value = null; r.setRenderTarget(this.#hero); r.render(scene, camera); r.setRenderTarget(null); camera.layers.mask = seen; r.setClearAlpha(clear); U.uDepth.value = depth;
  }
  // at: a point in the world. power: 0.3 a light cut, 1 one that knocks down. The hard black and white comes at most once a second.
  #hardAt = 9;
  blow(at, camera, angle, power, color) {
    const p = at.clone().project(camera), u = this.finishMat.uniforms; if (power > 0.8 && (this.#hardAt < 1 || calm.matches)) power = 0.8; if (power > 0.8) this.#hardAt = 0;
    u.uPower.value = power; u.uBlow.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, angle, 0); u.uBlowColor.value.set(color);
  }
  #age(real) { const u = this.finishMat.uniforms; this.#hardAt += real; if (u.uPower.value && (u.uBlow.value.w += real) > 0.42) u.uPower.value = 0; }
  get hero() { return this.#hero.texture; } // the fighters alone, sharp, on nothing
  get aspect() { return (this.cols * this.cell[0]) / (this.rows * this.cell[1]); }

  // Gets every pass ready without holding up the page. All are handed over at once: the driver works on several at a time.
  warm() {
    const all = []; for (const [material, where] of [[this.lightMat, this.#light[0]], [this.paintMat, this.#paint], [this.blurMat, this.#light[1]], [this.cellMat, this.#cells[0]], [this.ghostMat, this.#ghosts[0]], [this.airMat, this.#air], [this.printMat, this.woven], [this.glowMat, this.#glow[0]], [this.finishMat, null]]) {
      this.#quad.material = material; this.#renderer.setRenderTarget(where); all.push(this.#renderer.compileAsync(this.#scene, this.#cam));
    }
    return Promise.all(all);
  }

  // The camera has cut to another place: nothing of the old picture may linger.
  forget() { const r = this.#renderer; for (const g of this.#ghosts) { r.setRenderTarget(g); r.clear(); } r.setRenderTarget(null); this.#haunted = 0; }
  // A ring of light through the letters, spreading over the ground from x, z.
  pulse(x, z, strength) { this.#pulses[this.#next = (this.#next + 1) % 6].set(x, z, 0, strength); }
  tick(dt, real = dt) { this.#age(real); for (const p of this.#pulses) if (p.w > 0) { p.z += dt * (5 + 9 * p.w); p.w = Math.max(0, p.w - dt * 0.42); } }

  #soften([a, b], step, wide = step) { // wide: sideways, as in the lenses films are shot with
    const u = this.blurMat.uniforms;
    u.tLight.value = a.texture; u.uStep.value.set(wide / a.width, 0); this.#pass(this.blurMat, b);
    u.tLight.value = b.texture; u.uStep.value.set(0, step / a.height); this.#pass(this.blurMat, a);
  }

  #pass(material, target) {
    this.#quad.material = material;
    this.#renderer.setRenderTarget(target);
    this.#renderer.render(this.#scene, this.#cam);
  }

  // target: a picture to draw into, or null for the screen.
  render(scene, camera, sunDir, target = null) {
    // The text hides fine detail, so the picture under it is drawn smaller. Wiped clean, it needs more.
    const detail = this.wipe > 0 || this.lens.r > 0 ? Math.min(1, this.detail + 0.3) : this.detail;
    const [w, h] = this.cell, W = Math.round(this.cols * w * detail), H = Math.round(this.rows * h * detail);
    this.hidden.setSize(W, H); this.#paint.setSize(W, H);
    this.cellMat.uniforms.uTexel.value.set(W / (this.cols * 6), H / (this.rows * 6));
    const s = this.#at.copy(camera.position).addScaledVector(sunDir, 500).project(camera);
    const ahead = s.z < 1 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 1) / 0.7) : 0;
    this.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, ahead);

    const r = this.#renderer, p = this.printMat.uniforms;
    // The depth picture is being drawn here, so no shader may read it meanwhile: the card would silently draw nothing.
    const depth = U.uDepth.value; U.uDepth.value = null;
    r.setRenderTarget(this.hidden);
    r.render(scene, camera);
    U.uDepth.value = depth;
    p.uSharp.value = this.sharp ? 1 : 0;
    if (this.sharp || this.figures) { // figures: a film needs the two alone, on every computer. The world may be small under the letters, but not the fighters
      const seen = camera.layers.mask, clear = r.getClearAlpha(); camera.layers.set(2); r.setClearAlpha(0); U.uCrisp.value = 1; r.setRenderTarget(this.#hero); r.render(scene, camera); U.uCrisp.value = 0; camera.layers.mask = seen; r.setClearAlpha(clear);
    }
    this.#pass(this.paintMat, this.#paint);
    this.#pass(this.lightMat, this.#light[0]);
    this.#soften(this.#light, 1);
    const was = this.#cells[this.#flip], now = this.#cells[this.#flip ^= 1];
    this.cellMat.uniforms.tPrev.value = was.texture;
    // While the camera moves every letter is new, so the flashing waits until it rests.
    const cu = this.cellMat.uniforms, moved = this.#eye.distanceTo(camera.position) + this.#aim.angleTo(camera.quaternion) * 6; this.#eye.copy(camera.position); this.#aim.copy(camera.quaternion);
    cu.uStill.value = lerp(cu.uStill.value, moved < 0.012 ? 1 : 0, moved < 0.012 ? 0.06 : 0.5); cu.uBeat.value = (cu.uBeat.value + 0.618) % 61;
    this.#pass(this.cellMat, now);
    // Afterimages: in fast moves his shape stays on the picture for a moment, cooling from white to blue.
    // Once they have faded there is nothing to draw.
    this.#haunted = this.ghost > 0.02 ? 60 : this.#haunted - 1;
    if (this.#haunted > 0 || !p.tGhost.value) {
      const g = this.ghostMat.uniforms, [past, shade] = this.#ghosts; this.#ghosts.reverse();
      g.tPast.value = past.texture; g.uFresh.value = this.ghost; this.#pass(this.ghostMat, shade); p.tGhost.value = shade.texture;
    }
    p.tCells.value = now.texture; p.uText.value = this.text;
    p.uRush.value = this.rush; p.uDim.value = this.dim; p.uInk.value = this.ink;
    p.uWipe.value = this.wipe; p.uLens.value.set(this.lens.x, this.lens.y); p.uLensR.value = this.lens.r;
    p.uDusk.value = this.dusk;
    p.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    // The writing in the sky belongs to the sky: it stays in its place when the camera turns.
    const look = camera.getWorldDirection(this.#at), far = (this.rows * h) / 2 / Math.tan(camera.fov * Math.PI / 360);
    p.uDrift.value = [Math.round(-Math.atan2(look.x, look.z) * far), Math.round(Math.asin(look.y) * far)];
    if (this.wipe < 1) {
      const a = this.airMat.uniforms; a.uProject.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.#pass(this.airMat, this.#air);
    }
    if (this.wipe >= 1 || this.glow <= 0) this.#pass(this.printMat, target);
    else {
      this.#pass(this.printMat, this.woven);
      for (const [pair, step, wide] of [[this.#glow, 1], [this.#haze, 1.2, 3]]) {
        this.glowMat.uniforms.uSize.value.set(pair[0].width, pair[0].height);
        this.#pass(this.glowMat, pair[0]); this.#soften(pair, step, wide);
      }
      this.finishMat.uniforms.uGlow.value = this.glow * (1 - this.wipe); this.finishMat.uniforms.uMono.value = this.mono; this.finishMat.uniforms.uShafts.value = this.shafts;
      this.#pass(this.finishMat, target);
    }
    r.autoClear = false;
    const bar = target || this.wipe > 0 ? 0 : Math.ceil(BAR * this.rows * h); // light keeps inside the picture
    if (bar) { r.setScissor(0, bar, this.cols * w, this.rows * h - bar * 2); r.setScissorTest(true); }
    r.render(this.overlay, camera); r.setScissorTest(false);
    r.autoClear = true;
  }
}
