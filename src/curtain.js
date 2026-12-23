import * as THREE from 'three';
import { ID } from './kit.js';

// THE CURTAIN
// 1. The world is drawn to a small hidden image: 4 x 8 texels per character (alpha = what it is).
// 2. One fragment per character cell measures the shape inside it and picks the closest glyph.
// 3. The glyphs are printed to the screen. The hidden image itself is only shown when wiped clean.
// Shape matching follows the idea in "Beyond the Luminance Ramp" (Edoardo Lunardi, Codrops),
// rewritten with exact 2 x 4 coverage, one vocabulary per material and memory against flicker.

export const FONT = '"M PLUS 1 Code"';
const SETS = {
  [ID.SKY]: ' .·\'`:~',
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
};
const ROW = 32;                       // longest vocabulary
const GLYPHS = [...new Set(Object.values(SETS).join(''))];

const quadVertex = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';

const cellFragment = /* glsl */ `
precision highp int;
uniform sampler2D tScene, tShape, tSet, tPrev;
uniform int uSub, uStyle;
uniform float uPaper, uKeep;
uniform vec2 uCells;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// How loudly each material speaks, and how uneven its voice is. Order follows ID in kit.js.
const float GAIN[16] = float[16](.7, .8, 2., 1.1, 1.9, 1.6, 2., 2.2, 1.5, 1.5, 2.7, 1.6, 1.6, 1.4, 1.25, .6);
const float GRAIN[16] = float[16](.75, .8, .85, .4, .5, .45, .25, .3, .5, .2, .22, .25, .1, 0., .3, .7);
float tone(vec3 c){ c = c / (c + .55) * 1.35; return sqrt(clamp(dot(c, vec3(.3, .55, .15)), 0., 1.)); }
void main(){
  ivec2 cell = ivec2(gl_FragCoord.xy);
  // Which material owns this cell? The samurai needs far fewer votes than anything else.
  float votes[16]; for (int i = 0; i < 16; i++) votes[i] = 0.;
  vec4 tap[32];
  for (int y = 0; y < 8; y++) for (int x = 0; x < 4; x++) {
    vec4 s = texelFetch(tScene, (cell * ivec2(4, 8) + ivec2(x, y)) * uSub + uSub / 2, 0);
    // Cells remember their last colour, so one bad pixel would otherwise stay forever.
    if (any(isnan(s)) || any(isinf(s))) s = vec4(0.);
    tap[y * 4 + x] = s;
    int id = clamp(int(s.a + .5), 0, 15);
    votes[id] += id >= 10 && id <= 12 ? 4.5 : id == 9 ? 2. : id == 13 ? 6. : 1.;
  }
  int own = 0;
  for (int i = 1; i < 16; i++) if (votes[i] > votes[own]) own = i;
  bool hero = own >= 10 && own <= 12;

  float seed = hash(vec2(cell)), seed2 = hash(vec2(cell) + 71.3);
  float paper = step(seed * .98 + .01, uPaper);
  vec3 sum = vec3(0.); float n = 0.; float v[8]; for (int i = 0; i < 8; i++) v[i] = 0.;
  for (int i = 0; i < 32; i++) {
    if (int(tap[i].a + .5) != own) continue;
    float t = tone(tap[i].rgb);
    t = paper > .5 ? clamp((.93 - t) * 1.55 * min(GAIN[own], 1.3), hero ? .62 : 0., 1.) : min(hero ? t * GAIN[own] : pow(t, 1.5) * GAIN[own] * 1.35, 1.);
    // Slots go top-left, top-right, next row... The hidden image starts at the bottom.
    v[(3 - (i / 8)) * 2 + (i % 4) / 2] += t * .25;
    sum += tap[i].rgb; n += 1.;
  }
  vec3 color = sum / max(n, 1.) * mix(pow(GAIN[own], 1.3), 1., paper);
  float peak = 0., mean = 0.;
  for (int i = 0; i < 8; i++) { peak = max(peak, v[i]); mean += v[i] * .125; }
  // Push the two sides of an edge apart, so it becomes a stroke and not a smudge.
  if (peak > .001) for (int i = 0; i < 8; i++) v[i] = pow(v[i] / peak, 1.7) * peak;
  for (int i = 0; i < 8; i++) v[i] = clamp(v[i] * (1. - GRAIN[own] * seed2) + (hash(vec2(cell) + float(i) * 7.) - .5) * GRAIN[own] * .7 * smoothstep(.02, .3, mean), 0., 1.);

  // Grass too fine to have a shape still leans one way or the other, like brush strokes.
  if (own == 3) {
    float lean = (hash(vec2(cell) + 13.7) - .4) * 1.5 * mean;
    v[1] += lean; v[3] += lean * .5; v[4] += lean * .5; v[6] += lean;
    v[0] -= lean; v[2] -= lean * .5; v[5] -= lean * .5; v[7] -= lean;
    for (int i = 0; i < 8; i++) v[i] = clamp(v[i], 0., 1.);
  }
  int count = int(texelFetch(tSet, ivec2(0, own), 0).r + .5);
  int prev = int(texelFetch(tPrev, cell, 0).a + .5);
  int best = 0; float bestD = 1e9, prevD = 1e9;
  if (uStyle == 0) {
    for (int k = 1; k <= count; k++) {
      int g = int(texelFetch(tSet, ivec2(k, own), 0).r + .5);
      float d = 0.;
      for (int i = 0; i < 8; i++) { float e = v[i] - texelFetch(tShape, ivec2(i, g), 0).r; d += e * e; }
      if (g == prev) prevD = d;
      if (d < bestD) { bestD = d; best = g; }
    }
    // A cell waits for a clearly better character before it changes. This is what stops the shimmer.
    if (prevD < bestD * uKeep + .02) best = prev;
  } else {
    // Style 1: classic brightness ramp. Style 2: ramp fills with drawn outlines.
    float want = mean; float slope = 0.;
    vec2 grad = vec2(v[1]+v[3]+v[5]+v[7]-v[0]-v[2]-v[4]-v[6], v[0]+v[1]+v[2]+v[3]-v[4]-v[5]-v[6]-v[7]);
    int stroke = -1;
    if (uStyle == 2 && (n < 27. || length(grad) > 1.1)) {
      float a = mod(atan(grad.y, grad.x) + 3.14159, 3.14159);
      stroke = a < .39 || a > 2.75 ? 1 : a < 1.18 ? 2 : a < 1.96 ? 3 : 4;
    }
    for (int k = 1; k <= count; k++) {
      int g = int(texelFetch(tSet, ivec2(k, own), 0).r + .5);
      float d = abs(texelFetch(tShape, ivec2(8, g), 0).r - want);
      if (d < bestD) { bestD = d; best = g; }
    }
    if (stroke > 0) best = int(texelFetch(tSet, ivec2(stroke, 16), 0).r + .5);
  }
  // Colour also eases a little, except on the samurai, who must stay crisp.
  vec4 old = texelFetch(tPrev, cell, 0);
  if (!hero) color = mix(old.rgb, color, .7);
  gl_FragColor = vec4(color, float(best));
}`;

const printFragment = /* glsl */ `
precision highp int;
uniform sampler2D tScene, tCells, tAtlas;
uniform ivec2 uCell; uniform int uAcross;
uniform vec2 uSize, uCells, uLens;
uniform float uPaper, uWipe, uLensR, uTime;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 film(vec3 c){ c = c / (c + .55) * 1.35; return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  ivec2 cell = px / uCell, in_ = px - cell * uCell;
  vec4 c = texelFetch(tCells, cell, 0);
  int g = int(c.a + .5);
  float ink = texelFetch(tAtlas, ivec2(g % uAcross, g / uAcross) * uCell + ivec2(in_.x, uCell.y - 1 - in_.y), 0).r;
  float paper = step(hash(vec2(cell)) * .98 + .01, uPaper);
  vec2 uv = gl_FragCoord.xy / uSize;

  vec3 raw = c.rgb;
  float top = max(max(raw.r, raw.g), max(raw.b, 1e-4));
  // The glyph already carries the tone, so its ink is lifted: dark things print thin, not invisible.
  vec3 light = film(raw / top * (pow(top, .62) * .95 + .035));
  // A faint breath of colour behind the text, spread over the neighbouring cells.
  vec3 haze = vec3(0.);
  vec2 cuv = gl_FragCoord.xy / vec2(uCell) / uCells;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .785; haze += texture2D(tCells, cuv + vec2(cos(a), sin(a) * .5) * (i % 2 == 0 ? 1.2 : 2.8) / uCells).rgb;
  }
  vec3 dark = vec3(.016, .013, .013) + pow(haze / 8., vec3(1.15)) * .085;
  dark = mix(dark, light, ink);
  vec3 sheet = vec3(.925, .893, .826) - (hash(vec2(px)) - .5) * .018;
  float sat = (top - min(raw.r, min(raw.g, raw.b))) / top;
  vec3 stain = mix(vec3(.13, .115, .11), film(raw * .5) * vec3(.8, .62, .58), smoothstep(.45, .95, sat));
  vec3 text = mix(dark, mix(sheet, stain, ink * .93), paper);

  // The clean world, seen through the wipe or the lens.
  float wob = (sin(uv.y * 9.) * .5 + sin(uv.y * 23. + 1.7) * .25) * .025 + (hash(vec2(0., cell.y)) - .5) * .02;
  float edge = uWipe * 1.12 - .06 + wob - uv.x;
  float clean = smoothstep(0., .012, edge);
  vec2 d = gl_FragCoord.xy - uLens;
  float rim = uLensR - length(d);
  clean = max(clean, smoothstep(0., 2., rim));
  vec3 world = vec3(0.);
  if (clean > 0.) {
    vec2 o = .5 / uSize;
    world = film(texture2D(tScene, uv + o).rgb) * .5 + film(texture2D(tScene, uv - o).rgb) * .5;
    world *= 1. - .22 * smoothstep(.35, .85, length(uv - .5));
  }
  vec3 col = mix(text, world, clean);
  float line = smoothstep(3., 0., abs(rim)) * step(1., uLensR);
  gl_FragColor = vec4(mix(col, mix(vec3(.9, .8, .65), vec3(.2), paper), line * .6), 1.);
}`;

export class Curtain {
  style = 0; paper = 0; wipe = 0; lens = { x: 0, y: 0, r: 0 };
  #renderer; #flip = 0; #sub = 1; #cells = []; #scene = new THREE.Scene(); #cam = new THREE.Camera(); #quad;

  constructor(renderer) {
    this.#renderer = renderer;
    const t = (value = null) => ({ value });
    const common = { depthTest: false, depthWrite: false, vertexShader: quadVertex };
    this.cellMat = new THREE.ShaderMaterial({ ...common, fragmentShader: cellFragment, uniforms: {
      tScene: t(), tShape: t(), tSet: t(this.#sets()), tPrev: t(), uSub: t(1), uStyle: t(0), uPaper: t(0), uKeep: t(1.35), uCells: t(new THREE.Vector2()) } });
    this.printMat = new THREE.ShaderMaterial({ ...common, fragmentShader: printFragment, uniforms: {
      tScene: t(), tCells: t(), tAtlas: t(), uCell: { value: [8, 16] }, uAcross: t(16), uSize: t(new THREE.Vector2()), uCells: t(new THREE.Vector2()),
      uLens: t(new THREE.Vector2()), uPaper: t(0), uWipe: t(0), uLensR: t(0), uTime: t(0) } });
    this.#quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cellMat);
    this.#quad.frustumCulled = false;
    this.#scene.add(this.#quad);
    const target = (filter, depthBuffer) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer });
    this.hidden = target(THREE.LinearFilter, true);
    this.#cells = [target(THREE.LinearFilter, false), target(THREE.LinearFilter, false)];
  }

  #sets() {
    const data = new Float32Array(ROW * 17);
    for (const [id, chars] of Object.entries(SETS)) {
      const list = [...chars];
      if (list.length >= ROW) throw new Error(`Vocabulary ${id} is longer than ${ROW - 1}`);
      data[id * ROW] = list.length;
      list.forEach((ch, i) => { data[id * ROW + i + 1] = GLYPHS.indexOf(ch); });
    }
    ['|', '\\', '-', '/'].forEach((ch, i) => { data[16 * ROW + i + 1] = GLYPHS.indexOf(ch); });
    const tex = new THREE.DataTexture(data, ROW, 17, THREE.RedFormat, THREE.FloatType);
    tex.needsUpdate = true;
    return tex;
  }

  // Draw every glyph at its exact printed size, and measure where its ink sits.
  #atlas(w, h) {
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
    const shape = new Float32Array(9 * GLYPHS.length);
    GLYPHS.forEach((_, g) => {
      const ox = (g % across) * w, oy = Math.floor(g / across) * h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const slot = Math.min(3, Math.floor((y / h) * 4)) * 2 + Math.min(1, Math.floor((x / w) * 2));
        shape[g * 9 + slot] += ink[(oy + y) * canvas.width + ox + x] / 255 / ((w * h) / 8);
      }
    });
    // Each slot is scaled by its own fullest glyph, so flat tones use the whole vocabulary.
    for (let s = 0; s < 8; s++) {
      let peak = 1e-4;
      for (let g = 0; g < GLYPHS.length; g++) peak = Math.max(peak, shape[g * 9 + s]);
      for (let g = 0; g < GLYPHS.length; g++) { shape[g * 9 + s] /= peak; shape[g * 9 + 8] += shape[g * 9 + s] / 8; }
    }
    const tex = (data, tw, th, type) => { const q = new THREE.DataTexture(data, tw, th, THREE.RedFormat, type); q.unpackAlignment = 1; q.needsUpdate = true; return q; };
    this.printMat.uniforms.tAtlas.value?.dispose();
    this.cellMat.uniforms.tShape.value?.dispose();
    this.printMat.uniforms.tAtlas.value = tex(ink, canvas.width, canvas.height, THREE.UnsignedByteType);
    this.cellMat.uniforms.tShape.value = tex(shape, 9, GLYPHS.length, THREE.FloatType);
    this.printMat.uniforms.uAcross.value = across;
  }

  // width and height in device pixels, charHeight in device pixels.
  resize(width, height, charHeight) {
    const h = Math.max(8, Math.round(charHeight)), w = Math.max(4, Math.round(h / 2));
    this.cell = [w, h]; this.size = [width, height];
    this.cols = Math.ceil(width / w); this.rows = Math.ceil(height / h);
    this.#atlas(w, h);
    for (const c of this.#cells) c.setSize(this.cols, this.rows);
    this.#fit();
    const p = this.printMat.uniforms;
    p.uCell.value = [w, h]; p.uSize.value.set(this.cols * w, this.rows * h); p.uCells.value.set(this.cols, this.rows);
    this.cellMat.uniforms.uCells.value.set(this.cols, this.rows);
  }

  // The curtain hides detail, so the hidden image is tiny, and only grows when someone looks behind it.
  #fit() {
    const sub = this.wipe > 0 || this.lens.r > 0 ? Math.max(1, Math.round(this.cell[1] / 8)) : 1;
    this.#sub = sub;
    this.hidden.setSize(this.cols * 4 * sub, this.rows * 8 * sub);
  }

  get aspect() { return (this.cols * this.cell[0]) / (this.rows * this.cell[1]); }

  render(scene, camera) {
    this.#fit();
    const r = this.#renderer, c = this.cellMat.uniforms, p = this.printMat.uniforms;
    r.setRenderTarget(this.hidden);
    r.render(scene, camera);
    const prev = this.#cells[this.#flip], next = this.#cells[this.#flip ^= 1];
    c.tScene.value = this.hidden.texture; c.tPrev.value = prev.texture; c.uSub.value = this.#sub;
    c.uStyle.value = this.style; c.uPaper.value = p.uPaper.value = this.paper;
    this.#quad.material = this.cellMat;
    r.setRenderTarget(next);
    r.render(this.#scene, this.#cam);
    p.tScene.value = this.hidden.texture; p.tCells.value = next.texture; p.uWipe.value = this.wipe;
    p.uLens.value.set(this.lens.x, this.lens.y); p.uLensR.value = this.lens.r;
    this.#quad.material = this.printMat;
    r.setRenderTarget(null);
    r.render(this.#scene, this.#cam);
  }
}
