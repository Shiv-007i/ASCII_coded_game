import * as THREE from 'three';
import { ID } from './kit.js';

// THE CURTAIN
// 1. The world is drawn to a small hidden image: 4 x 8 texels per character (alpha = what it is).
// 2. One fragment per character cell measures the shape inside it and picks the closest glyph.
//    This runs on two grids: small crisp characters, and characters twice as big.
// 3. Near things and landmarks are printed with the small ones, far things with the big ones.
// Shape matching follows the idea in "Beyond the Luminance Ramp" (Edoardo Lunardi, Codrops),
// rewritten with exact 2 x 4 coverage, one vocabulary per material and memory against flicker.

export const FONT = '"M PLUS 1 Code"';
const SETS = {
  [ID.SKY]: ' .·\'`~',
  [ID.GROUND]: ' .·,\'`;~',
  [ID.ROAD]: ' .:·-~∴°c',
  [ID.GRASS]: ' .,\'`/\\|lJrvyYVWw',
  [ID.LEAF]: ' .:*°%&8@o¤§',
  [ID.TRUNK]: ' |/\\!Il][{}',
  [ID.WOOD]: ' -_=|/\\+IHT#ニエロ井',
  [ID.ROOF]: ' -_=/\\^#ミヨヲ彡三',
  [ID.STONE]: ' .:-=+ox#[]',
  [ID.LIGHT]: ' +xoO0火日',
  [ID.BODY]: ' .\\/_"7rcunoaLJTFePS4bdqMWNB$@',
  [ID.SCARF]: ' ~-/\\_=≈SsZz%',
  [ID.STEEL]: ' -/\\|_=!',
  [ID.MOTE]: ' .+*x花',
  [ID.SUN]: ' .-=O0@',
  [ID.RIDGE]: ' .-/\\^',
  [ID.WATER]: ' .-~=≈_',
  [ID.FISH]: ' .<>oO@8魚',
  [ID.WIND]: ' .-~≈',
};
const ROW = 32;                       // longest vocabulary
const GLYPHS = [...new Set(Object.values(SETS).join(''))];

const quadVertex = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';

const SHARED = /* glsl */ `
precision highp int;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 film(vec3 c){ c = c / (c + .6) * 1.32; return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
uniform sampler2D tScene;
uniform vec3 uSunAt; // where the sun is on screen, and how much it matters
// Light shafts: how much open sky lies between here and the sun.
float shafts(vec2 uv, float aspect, float jitter){
  if (uSunAt.z <= 0.) return 0.;
  vec2 to = uSunAt.xy - uv; float open = 0.;
  for (int i = 0; i < 14; i++) {
    vec2 p = uv + to * (float(i) + jitter) / 14.;
    if (any(lessThan(p, vec2(0.))) || any(greaterThan(p, vec2(1.)))) { open += .6; continue; }
    float id = texelFetch(tScene, ivec2(p * vec2(textureSize(tScene, 0))), 0).a;
    open += id < .5 || abs(id - 14.) < .5 ? 1. : 0.;
  }
  float d = length(to * vec2(aspect, 1.));
  return pow(open / 14., 1.6) * exp(-d * 1.9) * uSunAt.z;
}
const vec3 GOLD = vec3(1., .56, .22);`;

const cellFragment = SHARED + /* glsl */ `
uniform sampler2D tDepth, tShape, tSet, tPrev;
uniform int uSub, uScale;
uniform vec2 uCells; uniform float uAspect;
// Per material, in ID order: how loud it speaks, how uneven its voice is, how far away it stays crisp (metres).
const float GAIN[20]  = float[20](.22, .95, 1.1, 1.1, 1.7, 1.5, 1.5, 1.7, 1.2, 1.4, 1.7, 1.5, 1.5, 1.4, 1.2, .4, 1., 1.6, 1.3, 1.);
const float GRAIN[20] = float[20](.5, .7, .7, .4, .4, .4, .22, .25, .45, .2, .16, .2, .1, 0., .3, .5, .3, .1, 0., 0.);
// Brightness of the coloured tile behind the text. Sky and hills are mostly tile, so they stay calm.
const float TILE[20]  = float[20](1.35, 1.15, 1.1, 1.05, 1.45, 1.3, 1.25, 1.35, 1.1, 1.1, 1.3, 1.25, 1.2, .5, 1.1, 1.35, 1.2, 1.3, .35, 1.);
const float CRISP[20] = float[20](0., 15., 20., 14., 24., 34., 75., 90., 45., 90., 999., 999., 999., 40., 0., 0., 26., 60., 60., 0.);
float tone(vec3 c){ c = c / (c + .6) * 1.32; return sqrt(clamp(dot(c, vec3(.3, .55, .15)), 0., 1.)); }
// Cells remember their last colour, so one bad value would stay forever. max() drops NaN; isnan() gets optimised away.
vec4 clean4(vec4 c){ return min(max(c, vec4(0.)), vec4(64., 64., 64., 511.)); }
float metres(float z){ return .1 * 900. / (900. - z * 899.9); }
void main(){
  ivec2 cell = ivec2(gl_FragCoord.xy);
  int stride = uSub * uScale;
  // Which material owns this cell? The samurai needs far fewer votes than anything else.
  float votes[20]; for (int i = 0; i < 20; i++) votes[i] = 0.;
  vec4 tap[32]; float near = 0.;
  vec4 old = clean4(texelFetch(tPrev, cell, 0));
  bool wasCrisp = old.a >= 256.;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 4; x++) {
    ivec2 at = (cell * ivec2(4, 8) + ivec2(x, y)) * stride + stride / 2;
    vec4 s = clean4(texelFetch(tScene, at, 0));
    tap[y * 4 + x] = s;
    int id = clamp(int(s.a + .5), 0, 19);
    votes[id] += id >= 10 && id <= 12 ? 4.5 : id == 9 || id == 17 ? 2.5 : id == 13 || id == 18 ? 5. : 1.;
    if (uScale == 2 && metres(texelFetch(tDepth, at, 0).r) < CRISP[id] * (wasCrisp ? 1.12 : 1.)) near += 1.;
  }
  int own = 0;
  for (int i = 1; i < 20; i++) if (votes[i] > votes[own]) own = i;
  bool hero = own >= 10 && own <= 12;

  // A thin dark outline around the samurai, wherever he stands.
  float quiet = 1.;
  if (!hero && uScale == 1) for (int i = 0; i < 8; i++) {
    float a = float(i) * .785;
    float id = texelFetch(tScene, (cell * ivec2(4, 8) + ivec2(2, 4) + ivec2(vec2(cos(a), sin(a)) * vec2(6., 7.))) * uSub, 0).a;
    if (id > 9.5 && id < 12.5) quiet = .3;
  }

  float uneven = hash(vec2(cell) + 71.3);
  vec3 sum = vec3(0.), behind = vec3(0.); float n = 0.; float v[8]; for (int i = 0; i < 8; i++) v[i] = 0.;
  float ray = own == 14 || hero ? 0. : shafts((vec2(cell) + .5) / uCells, uAspect, hash(vec2(cell)));
  for (int i = 0; i < 32; i++) {
    if (int(tap[i].a + .5) != own) { behind += tap[i].rgb; continue; }
    vec3 c = tap[i].rgb + GOLD * ray * .5;
    float t = tone(c);
    t = min(hero ? t * GAIN[own] : pow(t, 1.6) * GAIN[own] * 1.2, 1.) * quiet;
    // Slots go top-left, top-right, next row... The hidden image starts at the bottom.
    v[(3 - (i / 8)) * 2 + (i % 4) / 2] += t * .25;
    sum += c; n += 1.;
  }
  vec3 color = sum / max(n, 1.) * TILE[own] * quiet;
  // Wind and petals are thin: they brighten what is behind them instead of covering it.
  if ((own == 13 || own == 18) && n < 31.) color = behind / (32. - n) + color * .3;
  float peak = 0., mean = 0.;
  for (int i = 0; i < 8; i++) { peak = max(peak, v[i]); mean += v[i] * .125; }
  // Push the two sides of an edge apart, so it becomes a stroke and not a smudge.
  if (peak > .001) for (int i = 0; i < 8; i++) v[i] = pow(v[i] / peak, 1.7) * peak;
  // Grass too fine to have a shape still leans, mostly with the wind, like brush strokes.
  float lean = own == 3 ? (hash(vec2(cell) + 13.7) - .33) * 1.5 * mean : 0.;
  for (int i = 0; i < 8; i++) {
    float side = i == 1 || i == 6 ? 1. : i == 3 || i == 4 ? .5 : i == 2 || i == 5 ? -.5 : -1.;
    v[i] = v[i] * (1. - GRAIN[own] * uneven) + (hash(vec2(cell) + float(i) * 7.) - .5) * GRAIN[own] * .7 * smoothstep(.02, .3, mean) + lean * side;
    v[i] = clamp(v[i], 0., 1.);
  }

  int count = int(texelFetch(tSet, ivec2(0, own), 0).r + .5);
  int prev = int(mod(old.a + .5, 256.));
  int best = 0; float bestD = 1e9, prevD = 1e9;
  for (int k = 1; k <= count; k++) {
    int g = int(texelFetch(tSet, ivec2(k, own), 0).r + .5);
    float d = 0.;
    for (int i = 0; i < 8; i++) { float e = v[i] - texelFetch(tShape, ivec2(i, g), 0).r; d += e * e; }
    if (g == prev) prevD = d;
    if (d < bestD) { bestD = d; best = g; }
  }
  // A cell waits for a clearly better character before it changes. This is what stops the shimmer.
  if (prevD < bestD * 1.35 + .02) best = prev;
  // Colour also eases a little, except on the samurai, who must stay crisp.
  if (!hero) color = mix(old.rgb, color, .7);
  gl_FragColor = vec4(min(max(color, vec3(0.)), vec3(64.)), float(best) + (near > 1.5 ? 256. : 0.));
}`;

const printFragment = SHARED + /* glsl */ `
uniform sampler2D tFine, tBig, tAtlasFine, tAtlasBig;
uniform ivec2 uCell; uniform int uAcross;
uniform vec2 uSize, uCells, uLens;
uniform float uWipe, uLensR;
float stamp(sampler2D atlas, ivec2 px, ivec2 size, int g){
  ivec2 at = px - px / size * size;
  return texelFetch(atlas, ivec2(g % uAcross, g / uAcross) * size + ivec2(at.x, size.y - 1 - at.y), 0).r;
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 c = texelFetch(tBig, px / (uCell * 2), 0);
  float ink, fill;
  if (c.a >= 256.) { c = texelFetch(tFine, px / uCell, 0); ink = stamp(tAtlasFine, px, uCell, int(mod(c.a + .5, 256.))); fill = .44; }
  else { ink = stamp(tAtlasBig, px, uCell * 2, int(mod(c.a + .5, 256.))); fill = .58; }

  float top = max(max(c.r, c.g), max(c.b, 1e-4));
  // The glyph already carries the tone, so its ink is lifted: dark things print thin, not invisible.
  vec3 letter = film(c.rgb / top * (pow(top, .55) * 1.45 + .05));
  // Each character sits on a dim tile of its own colour, so big shapes read at a glance.
  vec3 tile = pow(film(c.rgb), vec3(1.7)) * fill + vec3(.018, .013, .012);
  vec3 haze = vec3(0.);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .785;
    haze += texture2D(tBig, uv + vec2(cos(a), sin(a) * .5) * (i % 2 == 0 ? 1. : 2.4) / uCells * 2.).rgb;
  }
  vec3 text = mix(tile + pow(haze / 8., vec3(1.3)) * .05, letter, ink);

  // The clean world, seen through the wipe or the lens.
  float wob = (sin(uv.y * 9.) * .5 + sin(uv.y * 23. + 1.7) * .25) * .025 + (hash(vec2(0., px.y / uCell.y)) - .5) * .02;
  float clean = smoothstep(0., .012, uWipe * 1.12 - .06 + wob - uv.x);
  float rim = uLensR - length(gl_FragCoord.xy - uLens);
  clean = max(clean, smoothstep(0., 2., rim));
  vec3 world = vec3(0.);
  if (clean > 0.) {
    vec2 o = .5 / uSize;
    vec3 ray = GOLD * shafts(uv, uSize.x / uSize.y, hash(gl_FragCoord.xy)) * .42;
    world = film(texture2D(tScene, uv + o).rgb + ray) * .5 + film(texture2D(tScene, uv - o).rgb + ray) * .5;
  }
  vec3 col = mix(text, world, clean) * (1. - .3 * smoothstep(.45, .95, length(uv - .5)));
  gl_FragColor = vec4(mix(col, vec3(.95, .84, .66), smoothstep(3., 0., abs(rim)) * step(1., uLensR) * .6), 1.);
}`;

export class Curtain {
  wipe = 0; lens = { x: 0, y: 0, r: 0 };
  #renderer; #flip = 0; #scene = new THREE.Scene(); #cam = new THREE.Camera(); #quad; #grids; #sun = new THREE.Vector3();

  constructor(renderer) {
    this.#renderer = renderer;
    const t = (value = null) => ({ value });
    const common = { depthTest: false, depthWrite: false, vertexShader: quadVertex };
    this.sun = t(new THREE.Vector3());
    const target = (extra) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra });
    this.hidden = target({ depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    const set = this.#sets();
    this.#grids = [1, 2].map((scale) => ({
      scale, cells: [target(), target()], atlas: t(),
      mat: new THREE.ShaderMaterial({ ...common, fragmentShader: cellFragment, uniforms: {
        tScene: t(this.hidden.texture), tDepth: t(this.hidden.depthTexture), tShape: t(), tSet: t(set), tPrev: t(),
        uSub: t(1), uScale: t(scale), uCells: t(new THREE.Vector2()), uAspect: t(1), uSunAt: this.sun } }),
    }));
    this.printMat = new THREE.ShaderMaterial({ ...common, fragmentShader: printFragment, uniforms: {
      tScene: t(this.hidden.texture), tFine: t(), tBig: t(), tAtlasFine: this.#grids[0].atlas, tAtlasBig: this.#grids[1].atlas,
      uCell: t([8, 16]), uAcross: t(16), uSize: t(new THREE.Vector2()), uCells: t(new THREE.Vector2()),
      uLens: t(new THREE.Vector2()), uWipe: t(0), uLensR: t(0), uSunAt: this.sun } });
    this.#quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.printMat);
    this.#quad.frustumCulled = false;
    this.#scene.add(this.#quad);
  }

  #sets() {
    const data = new Float32Array(ROW * 20);
    for (const [id, chars] of Object.entries(SETS)) {
      const list = [...chars];
      if (list.length >= ROW) throw new Error(`Vocabulary ${id} is longer than ${ROW - 1}`);
      data[id * ROW] = list.length;
      list.forEach((ch, i) => { data[id * ROW + i + 1] = GLYPHS.indexOf(ch); });
    }
    const tex = new THREE.DataTexture(data, ROW, 20, THREE.RedFormat, THREE.FloatType);
    tex.needsUpdate = true;
    return tex;
  }

  // Draw every glyph at its exact printed size, and measure where its ink sits.
  #atlas(grid, w, h) {
    const across = 16, rows = Math.ceil(GLYPHS.length / across);
    const canvas = document.createElement('canvas');
    canvas.width = across * w; canvas.height = rows * h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    GLYPHS.forEach((ch, i) => {
      const x = (i % across) * w, y = Math.floor(i / across) * h;
      const wide = ch.charCodeAt(0) > 0x2fff;
      const size = wide ? h * 0.8 : h;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.translate(x + w / 2, y + h * 0.53);
      ctx.font = `700 ${size}px ${FONT}, "Cascadia Mono", Consolas, "Yu Gothic", "MS Gothic", monospace`;
      ctx.scale(Math.min(1.15, (w * (wide ? 0.98 : 1.04)) / ctx.measureText(ch).width), 1);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const ink = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4];
    const shape = new Float32Array(8 * GLYPHS.length);
    GLYPHS.forEach((_, g) => {
      const ox = (g % across) * w, oy = Math.floor(g / across) * h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const slot = Math.min(3, Math.floor((y / h) * 4)) * 2 + Math.min(1, Math.floor((x / w) * 2));
        shape[g * 8 + slot] += ink[(oy + y) * canvas.width + ox + x] / 255 / ((w * h) / 8);
      }
    });
    // Each slot is scaled by its own fullest glyph, so flat tones use the whole vocabulary.
    for (let s = 0; s < 8; s++) {
      let peak = 1e-4;
      for (let g = 0; g < GLYPHS.length; g++) peak = Math.max(peak, shape[g * 8 + s]);
      for (let g = 0; g < GLYPHS.length; g++) shape[g * 8 + s] /= peak;
    }
    const tex = (data, tw, th, type) => { const q = new THREE.DataTexture(data, tw, th, THREE.RedFormat, type); q.unpackAlignment = 1; q.needsUpdate = true; return q; };
    grid.atlas.value?.dispose();
    grid.mat.uniforms.tShape.value?.dispose();
    grid.atlas.value = tex(ink, canvas.width, canvas.height, THREE.UnsignedByteType);
    grid.mat.uniforms.tShape.value = tex(shape, 8, GLYPHS.length, THREE.FloatType);
    this.printMat.uniforms.uAcross.value = across;
  }

  // width, height and charHeight (of the small characters) in device pixels.
  resize(width, height, charHeight) {
    const h = Math.max(8, Math.round(charHeight)), w = Math.max(4, Math.round(h / 2));
    this.cell = [w, h];
    this.cols = Math.ceil(width / w / 2) * 2; this.rows = Math.ceil(height / h / 2) * 2;
    for (const g of this.#grids) {
      this.#atlas(g, w * g.scale, h * g.scale);
      for (const c of g.cells) c.setSize(this.cols / g.scale, this.rows / g.scale);
      g.mat.uniforms.uCells.value.set(this.cols / g.scale, this.rows / g.scale);
      g.mat.uniforms.uAspect.value = this.aspect;
    }
    const p = this.printMat.uniforms;
    p.uCell.value = [w, h]; p.uSize.value.set(this.cols * w, this.rows * h); p.uCells.value.set(this.cols, this.rows);
  }

  get aspect() { return (this.cols * this.cell[0]) / (this.rows * this.cell[1]); }

  render(scene, camera, sunDir) {
    // The curtain hides detail, so the hidden image is tiny, and only grows when someone looks behind it.
    const sub = this.wipe > 0 || this.lens.r > 0 ? Math.max(1, Math.round(this.cell[1] / 8)) : 1;
    this.hidden.setSize(this.cols * 4 * sub, this.rows * 8 * sub);
    const s = this.#sun.copy(camera.position).addScaledVector(sunDir, 500).project(camera);
    const ahead = s.z < 1 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 1) / 0.7) : 0;
    this.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, ahead);

    const r = this.#renderer, p = this.printMat.uniforms, was = this.#flip, now = (this.#flip ^= 1);
    r.setRenderTarget(this.hidden);
    r.render(scene, camera);
    for (const g of this.#grids) {
      g.mat.uniforms.tPrev.value = g.cells[was].texture; g.mat.uniforms.uSub.value = sub;
      this.#quad.material = g.mat;
      r.setRenderTarget(g.cells[now]);
      r.render(this.#scene, this.#cam);
    }
    p.tFine.value = this.#grids[0].cells[now].texture; p.tBig.value = this.#grids[1].cells[now].texture;
    p.uWipe.value = this.wipe; p.uLens.value.set(this.lens.x, this.lens.y); p.uLensR.value = this.lens.r;
    this.#quad.material = this.printMat;
    r.setRenderTarget(null);
    r.render(this.#scene, this.#cam);
  }
}
