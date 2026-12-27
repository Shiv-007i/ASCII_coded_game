import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './kit.js';
import { shards } from './opening.js';
import { U } from './surface.js';

// The finale of a combo, as a picture: the world turns into ink on paper, cuts fly across it, everything goes black and holds its breath,
// the picture cracks like glass, and the pieces fall out of the frame while the fight goes on behind them.
// Three pictures take turns: ink before a red sun; the screen cut in two, black and white; and a world that goes pale.
// The choreography of the two bodies is in duel.js; here is only what the eye sees. T: the beats, in seconds.
export const T = { ink: 0.07, cuts: 0.42, every: 0.125, many: 8, black: 1.62, bloom: 2.12, crack: 2.3, burst: 2.62, end: 3.55 };
const CUTS = 16, calm = matchMedia('(prefers-reduced-motion: reduce)');

export const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(.8, .6, -.6, .8) * p * 2.1 + 7.3; a *= .5; } return v; }`;
const vertexShader = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const inkFragment = /* glsl */ `
uniform sampler2D tLive, tHero; uniform float uInk, uDark, uFlash, uAspect, uTime, uCrack, uSwirl, uFrost; uniform vec3 uColor; uniform vec2 uHeart; uniform vec4 uCut[${CUTS}], uCutLife[${CUTS}]; uniform int uMode; uniform float uSplit;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 uv = vUv, n = vec2(.39, .92), lay = (uv - uHeart) * vec2(uAspect, 1.); float side = dot(lay, n) > 0. ? 1. : -1., dark = uDark;
  if (uMode == 1) { uv -= side * vec2(n.y, -n.x) / vec2(uAspect, 1.) * uSplit; dark = side > 0. ? 1. - uDark : uDark; } // each half its own colour, and they change places
  if (uMode == 2) dark = 0.;
  vec2 q = (uv - uHeart) * vec2(uAspect, 1.); vec3 live = texture2D(tLive, uv).rgb;
  if (uInk < .001 && uDark < .001) { gl_FragColor = vec4(live + uFlash, 1.); return; }
  // ---- paper: warm white, stained with washes of ink, a great disc of colour behind the two ----
  float wash = fbm(uv * vec2(3.2, 2.2) + 3.), fibre = noise(uv * vec2(420., 60.)) * .03, r = length(q), a = atan(q.y, q.x);
  vec3 paper = vec3(.93, .905, .86) - fibre - smoothstep(.5, .85, wash) * .22 - smoothstep(.45, 1.15, length((uv - .5) * vec2(uAspect * .8, 1.))) * .34;
  float rough = noise(vec2(a * 9., r * 6.)) * .02 + noise(vec2(a * 40., 2.)) * .008, disc = smoothstep(.335 + rough, .325 + rough, r), dry = smoothstep(.25, .75, noise(vec2(q.x * 5. + q.y * 2., q.y * 60.)));
  paper = mix(paper, uColor * vec3(.92, .85, .85), disc * (.78 + .22 * dry) * smoothstep(.0, .5, uSwirl) * (uMode == 0 ? 1. : 0.));
  if (uMode == 2) { float l = dot(live, vec3(.3, .59, .11)); paper = mix(live, vec3(mix(.80, 1., smoothstep(.02, .5, l))) - wash * .10, uInk); paper = mix(paper, vec3(.985), uDark); }
  float brush = uMode == 2 ? 0. : 1.;
  // Two strokes of a wide brush run round them, like the drawing of a storm.
  if (dark < 1. && brush > 0.) for (int i = 0; i < 3; i++) { float k = float(i), R = .43 + k * .13 + .05 * sin(a * 2. + k * 2.1 + uTime * .6), run = fract((a / 6.2832) + k * .37 - uTime * (.55 - k * .1)), body = smoothstep(.075 - k * .012, .0, abs(r - R) - .02 * noise(vec2(a * 14., k))), hair = smoothstep(.32, .75, noise(vec2(run * 9., (r - R) * 170. + k * 9.)));
    paper = mix(paper, vec3(.05, .04, .06), body * hair * smoothstep(0., .25, run) * smoothstep(1., .55, run) * uSwirl * .92 * brush); }
  float drops = smoothstep(.80, .83, noise(uv * vec2(uAspect, 1.) * 34. + 9.)) * smoothstep(.52, .7, fbm(uv * 4. + 1.)); paper = mix(paper, vec3(.06, .05, .07), drops * uSwirl * (1. - uDark * (1. - brush)));
  float leaf = smoothstep(.93, .95, noise(uv * vec2(uAspect, 1.) * 46. + vec2(uTime * 3., -uTime * 1.2))) * step(.45, noise(uv * 5. + 4.)); paper = mix(paper, uColor, leaf * uSwirl);
  // ---- the dark: nothing but a breath of light behind them ----
  vec3 night = vec3(.012, .011, .016) + mix(vec3(.30, .28, .30), uColor * .55, .35) * exp(-dot(q * vec2(.9, 1.5), q * vec2(.9, 1.5)) * 5.) * (.55 + .45 * fbm(q * 3. + uTime * .12)) * .55;
  float floor_ = smoothstep(.0045, .0, abs(uv.y - uHeart.y + .285 + .002 * noise(vec2(uv.x * 60., 1.)))) * smoothstep(.62, .1, abs(q.x)); night += floor_ * .55;
  vec3 ground = mix(paper, uMode == 1 ? vec3(.008) + floor_ * .5 : night, dark);
  // ---- the two of them, cut out ----
  vec4 h = texture2D(tHero, uv); float k = max(h.a, 0.), own = k > .01 ? h.a : 0., body = clamp(h.a, 0., 1.);
  float tone = dot(h.rgb / max(h.a, .05), vec3(.3, .59, .11)), steel = step(11.4, h.a), hot = smoothstep(.35, .9, abs(h.r - h.b) / max(max(h.r, h.b), .05)) * smoothstep(.15, .9, tone);
  vec3 black = mix(vec3(.022, .018, .026), vec3(.30, .27, .30), smoothstep(.55, 2.6, tone) * .55), white = mix(vec3(.80, .78, .77), vec3(1.), smoothstep(.1, 1.2, tone)) * mix(.62, 1., smoothstep(.0, .5, tone));
  vec3 figure = mix(black, white * (uMode == 1 ? 1.25 : 1.), dark); if (uMode != 1) figure = mix(figure, uColor * mix(1., 1.9, dark), hot * .8 * (1. - uDark * (uMode == 2 ? 1. : .4))); figure = mix(figure, mix(uColor * 1.5, vec3(1.), .25), steel);
  vec3 c = mix(ground, figure, body);
  // ---- the cuts: strokes that taper, white hot inside, torn by the brush outside ----
  for (int i = 0; i < ${CUTS}; i++) {
    vec4 s = uCut[i], l = uCutLife[i]; if (l.x <= 0.) continue; // s: a point on it, its direction. l: life 0..1, width, half length, seed
    vec2 d = (uv - s.xy) * vec2(uAspect, 1.); float along = dot(d, s.zw) / l.z, across = dot(d, vec2(-s.w, s.z)) + .02 * sin(along * 3. + l.w * 20.) , grow = smoothstep(0., .18, l.x) * 2.2 - 1.1;
    if (abs(along) > 1. || along > grow) continue; float taper = pow(1. - along * along, .7) * (1. - smoothstep(.55, 1., l.x)), w = l.y * taper, e = abs(across); if (e > l.y * 4. + .18) continue;
    float bristle = noise(vec2(along * 5. + l.w * 40., across / max(l.y, .001) * 9.)), outer = smoothstep(w * 2.9, w * 1.2, e + bristle * w * 1.3), core = smoothstep(w, w * .55, e);
    c = mix(c, mix(vec3(.03, .02, .04), uColor * 1.6, max(dark, .15)), outer * .93); c = mix(c, vec3(1.35), core);
    c += uColor * exp(-e * 22.) * taper * .22 * (1. + dark);
  }
  if (uMode == 1) { float e = abs(dot(lay, n)); c = mix(c, vec3(1.4), smoothstep(.004 + uSplit * .05, .001 + uSplit * .02, e)); c += uColor * exp(-e * 26.) * (.35 + uSplit * 3.); } // the cut itself
  c = mix(live, c, max(uInk, uDark));
  gl_FragColor = vec4(c + uFlash + (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .03, 1.);
}`;

const shardVertex = /* glsl */ `
attribute vec2 aHome; attribute vec4 aSeed; attribute vec3 aEdge; uniform float uBurst, uAspect, uFall; varying vec2 vUv, vBend; varying vec3 vEdge; varying float vLight, vSheen;
mat3 turn(vec3 a, float r){ float s = sin(r), c = cos(r), o = 1. - c; a = normalize(a); return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
void main(){
  vUv = position.xy * .5 + .5; vEdge = aEdge; float late = max(uBurst - length(aHome) * .12, 0.); vec3 p = vec3((position.xy - aHome) * vec2(uAspect, 1.), 0.);
  mat3 m = turn(aSeed.xyz * 2. - 1., late * (3. + aSeed.w * 7.)); p = m * p; vLight = .6 + .4 * abs(m[2].z) + pow(abs(m[2].x), 5.) * 2.2 * step(.001, late);
  vBend = (aSeed.xy - .5) + m[2].xy * .6; vSheen = fract(aSeed.z * 7. + late * .9);
  vec2 o = aHome * vec2(uAspect, 1.); p += vec3(o * (1. + late * (.35 + aSeed.w * 1.5)) + vec2(0., -late * late * (1.1 + aSeed.y * 1.6)), late * (aSeed.z * 3.4 - 1.0));
  gl_Position = vec4(p.x / uAspect, p.y, 0., max(1. - p.z * .34, .1));
}`;
const shardFragment = /* glsl */ `
uniform sampler2D tStill; uniform float uCrack, uBurst; uniform vec3 uColor; varying vec2 vUv, vBend; varying vec3 vEdge; varying float vLight, vSheen;
void main(){
  float e = min(vEdge.x, min(vEdge.y, vEdge.z)), loose = step(.001, uBurst);
  // Every piece is a pane of its own: it bends what is behind it, a little differently for each colour, most at its ground edges.
  vec2 bend = vBend * (uCrack * .012 + loose * .02 + smoothstep(.035, 0., e) * .03 * uCrack);
  vec3 c = vec3(texture2D(tStill, vUv + bend * .75).r, texture2D(tStill, vUv + bend).g, texture2D(tStill, vUv + bend * 1.3).b) * mix(1., vLight, loose);
  float streak = smoothstep(.09, 0., abs(fract(vUv.x * .9 + vUv.y * 1.3) - vSheen)); c += (vec3(.75, .85, 1.) * .35 + uColor * .15) * streak * loose; // light runs over it as it turns
  c += (vec3(1.) * smoothstep(.0055, 0., e) + mix(uColor, vec3(.8, .9, 1.), .4) * smoothstep(.04, 0., e) * .5) * uCrack;
  gl_FragColor = vec4(c, 1.);
}`;

export class Finale {
  on = false; t = 0;
  constructor(renderer, curtain) { Object.assign(this, { renderer, curtain }); this.scene = new THREE.Scene(); this.broken = new THREE.Scene(); this.flat = new THREE.Camera(); }
  #build() {
    const t = (value) => ({ value }), size = this.renderer.getDrawingBufferSize(new THREE.Vector2()), aspect = size.x / size.y, target = () => new THREE.WebGLRenderTarget(size.x, size.y, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, type: THREE.HalfFloatType });
    this.dispose(); this.size = size.clone(); this.live = target(); this.still = target(); const color = t(new THREE.Color());
    this.u = { tLive: t(this.live.texture), tHero: t(this.curtain.hero), uInk: t(0), uDark: t(0), uFlash: t(0), uAspect: t(aspect), uTime: t(0), uCrack: t(0), uMode: t(0), uSplit: t(0), uSwirl: t(0), uFrost: t(0), uColor: color, uHeart: t(new THREE.Vector2(0.5, 0.52)), uCut: t(Array.from({ length: CUTS }, () => new THREE.Vector4())), uCutLife: t(Array.from({ length: CUTS }, () => new THREE.Vector4())), tStill: t(this.still.texture), uBurst: t(0) };
    const mat = (v, f) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: v, fragmentShader: f, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(vertexShader, inkFragment)); this.glass = new THREE.Mesh(shards(aspect), mat(shardVertex, shardFragment)); this.quad.frustumCulled = this.glass.frustumCulled = false;
    this.scene.clear(); this.scene.add(this.quad); this.broken.clear(); this.broken.add(this.glass);
  }
  // Shaders compile here, while nobody is waiting.
  warm() { this.#build(); this.renderer.setRenderTarget(this.still); const ink = this.renderer.compileAsync(this.scene, this.flat); this.renderer.setRenderTarget(null); return Promise.all([ink, this.renderer.compileAsync(this.broken, this.flat)]); }
  // mode: 0 ink and sun, 1 cut in two, 2 pale
  // The big picture, in the size of the window as it is now.
  picture() { const size = this.renderer.getDrawingBufferSize(new THREE.Vector2()); if (!this.size?.equals(size)) this.#build(); return this.live; }
  start(look, seed = 1, mode = 0) {
    this.picture();
    this.on = true; this.t = 0; this.mode = this.u.uMode.value = mode; this.u.uSplit.value = 0; this.captured = false; this.cuts = []; this.rand = rng(seed * 97 + 5); this.u.uColor.value.set(look.aura); if (look.element === 'frost') this.u.uColor.value.set('#2f8dff'); this.u.uFrost.value = look.element === 'frost' ? 1 : 0; this.u.uBurst.value = 0;
  }
  // A cut across the picture. big: through the whole of it.
  cut(big = false) { const r = this.rand, a = big ? -0.42 + r() * 0.2 : r() * 6.283, h = this.u.uHeart.value; this.cuts.push({ x: h.x + (r() - 0.5) * (big ? 0.02 : 0.2), y: h.y + (r() - 0.5) * (big ? 0.02 : 0.24), a, w: big ? 0.016 : 0.0045 + r() * 0.0065, l: big ? 2.6 : 0.75 + r() * 0.9, seed: r(), age: 0, life: big ? 0.9 : 0.34 + r() * 0.12 }); if (this.cuts.length > CUTS) this.cuts.shift(); }
  bloom() { const h = this.u.uHeart.value; for (let i = 0; i < CUTS - 1; i++) { const r = this.rand, a = (i / (CUTS - 1)) * Math.PI + r() * 0.24; this.cuts.push({ x: h.x + (r() - 0.5) * 0.16, y: h.y + (r() - 0.5) * 0.2, a, w: 0.0035 + r() * 0.006, l: 1.1 + r() * 1.3, seed: r(), age: -i * 0.011, life: 1.4 }); } this.cut(true); this.cuts = this.cuts.slice(-CUTS); }
  // heart: where on the picture the struck one is.
  update(dt, heart) {
    if (!this.on) return; const t = (this.t += dt), u = this.u, soft = calm.matches; u.uTime.value = t; if (heart && t < T.burst) u.uHeart.value.lerp(heart, t < 0.1 ? 1 : 1 - Math.exp(-dt * 9));
    u.uFlash.value = soft ? 0 : Math.max(0, 0.9 - t * 11) + Math.max(0, 0.5 - Math.abs(t - T.black) * 9) * (t < T.black ? 1 : 0) + (t > T.bloom ? Math.max(0, 0.75 - (t - T.bloom) * 5) : 0) + (t > T.burst ? Math.max(0, 0.5 - (t - T.burst) * 4) : 0);
    u.uInk.value = t < T.burst ? smooth(T.ink - 0.05, T.ink + 0.03, t) : 0; u.uSwirl.value = smooth(T.ink, T.cuts + 0.35, t); u.uSplit.value = this.mode === 1 && t < T.burst ? 0.07 * smooth(T.black, T.black + 0.09, t) + Math.max(0, t - T.black) * 0.035 : 0; u.uDark.value = t < T.burst ? smooth(T.black - 0.02, T.black + 0.02, t) : 0;
    this.cuts = this.cuts.filter((c) => (c.age += dt) < c.life); for (let i = 0; i < CUTS; i++) { const c = this.cuts[i]; if (!c || c.age <= 0) { u.uCutLife.value[i].set(0, 0, 1, 0); continue; } u.uCut.value[i].set(c.x, c.y, Math.cos(c.a), Math.sin(c.a)); u.uCutLife.value[i].set(Math.max(0.001, Math.min(0.999, c.age / c.life)), c.w, c.l, c.seed); }
    u.uCrack.value = t < T.crack ? 0 : t < T.burst ? 0.35 + 0.65 * Math.abs(Math.sin((t - T.crack) * 24)) : 1 - smooth(T.burst + 0.2, T.end, t); u.uBurst.value = t < T.burst ? 0 : (t - T.burst) * (soft ? 0.4 : 1.35);
    if (t >= T.end) this.on = false;
  }
  // The world behind is not to be seen now, so it need not be drawn. The pale picture is made of it.
  get covers() { return this.on && this.mode !== 2 && this.t > T.ink + 0.05 && this.t < T.burst; }
  draw(scene, camera, sun) {
    const r = this.renderer; if (this.covers) this.curtain.castOnly(scene, camera); else { this.curtain.figures = true; this.curtain.render(scene, camera, sun, this.live); this.curtain.figures = false; } this.u.tHero.value = this.curtain.hero;
    if (this.t < T.crack) { r.setRenderTarget(null); r.render(this.scene, this.flat); return; }
    if (this.t < T.burst) { this.captured = true; r.setRenderTarget(this.still); r.render(this.scene, this.flat); r.setRenderTarget(null); r.render(this.broken, this.flat); return; }
    r.setRenderTarget(null); r.render(this.scene, this.flat); const auto = r.autoClear; r.autoClear = false; r.render(this.broken, this.flat); r.autoClear = auto;
  }
  dispose() { this.live?.dispose(); this.still?.dispose(); this.quad?.material.dispose(); this.glass?.material.dispose(); }
}
