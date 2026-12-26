import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './kit.js';
import { PLACES } from './world/terrain.js';

// The opening, after the title: his shadow drops across the red sun and cuts the picture in two. Darkness, a flicker
// in the cracks, the screen bursts, and its pieces come back together as the living game while he lands in it.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SKY = 90;                                  // the shadow play happens far above the world, out of sight
const CUT = 0.98, APART = 1.5, BURST = 2.0, FAR = 2.5, WHOLE = 2.95, LAND = 3.3, PLAY = 3.95; // seconds
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const vertexShader = /* glsl */ `
attribute vec2 aHome; attribute vec4 aSeed; attribute vec3 aEdge;
uniform float uBurst, uAspect; varying vec2 vUv; varying vec3 vEdge; varying float vLight;
mat3 turn(vec3 a, float r){ float s = sin(r), c = cos(r), o = 1. - c; a = normalize(a);
  return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
void main(){
  vUv = position.xy * .5 + .5; vEdge = aEdge;
  vec3 p = vec3((position.xy - aHome) * vec2(uAspect, 1.), 0.);
  mat3 m = turn(aSeed.xyz * 2. - 1., uBurst * (2.5 + aSeed.w * 5.));
  p = m * p; vLight = .55 + .45 * abs((m * vec3(0., 0., 1.)).z) + pow(abs(m[2].x), 6.) * 1.5 * uBurst;
  vec2 out_ = aHome * vec2(uAspect, 1.);
  p += vec3(out_ * (1. + uBurst * (.5 + aSeed.w * 1.3)), uBurst * (aSeed.z * 2.6 - 1.1));
  float w = 1. - p.z * .32; // simple perspective
  gl_Position = vec4(p.x / uAspect, p.y, 0., max(w, .12));
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D tPoster, tBare, tLive, tScene;
uniform float uGone, uLive, uSplit, uLine, uShadow, uCrack, uSeal, uFlash, uAspect, uTime;
uniform vec2 uCutA, uCutN; varying vec2 vUv; varying vec3 vEdge; varying float vLight;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
// Three colours only: night, red sun, warm paper. He is cut out of the night.
vec3 poster(vec2 uv){
  // The kanji is blown away block by block, each one sliding off with the wind before it vanishes.
  vec2 grid = vec2(96. * uAspect, 96.), b = floor(uv * grid); float when = hash(b) * .55 + (1. - b.x / grid.x) * .45, gone = clamp((uGone * 1.6 - when) * 2.2, 0., 1.);
  vec3 bare = texture2D(tBare, uv).rgb, word = texture2D(tPoster, uv - vec2(gone * gone * .25, gone * .05 * (hash(b + 7.) - .5))).rgb;
  vec3 c = mix(word, bare, step(1. - gone * 1.15, hash(b + 3.)));
  vec2 px = 1. / vec2(textureSize(tScene, 0)); float black = 0., pale = 0., red = 0.;
  for (int i = 0; i < 4; i++) { float id = texture2D(tScene, uv + (vec2(i & 1, i >> 1) - .5) * px).a; if (id > 9.5 && id < 10.5) black += .25; else if (id > 10.5 && id < 11.5) red += .25; else if (id > 11.5 && id < 12.5) pale += .25; }
  vec3 lit = texture2D(tScene, uv).rgb; float edge = smoothstep(.5, 1.3, dot(lit, vec3(.33)));
  c = mix(c, vec3(.018, .014, .024) + vec3(1., .5, .25) * edge * .5, black);
  c = mix(c, vec3(1., .93, .8), red); return mix(c, vec3(1., .98, .92), pale);
}
void main(){
  vec2 q = (vUv - uCutA) * vec2(uAspect, 1.); float side = dot(q, uCutN); vec2 along = vec2(uCutN.y, -uCutN.x);
  // The two halves slide along the cut and away from it.
  float s = sign(side), gap = uSplit * .16; vec2 from = q - along * s * uSplit * .3 - uCutN * s * gap;
  vec3 c = dot(from, uCutN) * s > 0. ? poster(uCutA + from / vec2(uAspect, 1.)) : vec3(0.);
  float rim = abs(dot(from, uCutN)); c += vec3(1., .75, .5) * exp(-rim * 160.) * smoothstep(0., .1, uSplit) * (1. - uShadow);
  // A black shadow with a torn, inky edge sweeps across everything.
  float ink = uShadow * 1.5 - .25 + (noise(vUv * vec2(3., 26.)) - .5) * .22 - vUv.x; c *= 1. - smoothstep(0., .035, ink);
  // The stroke itself.
  float run = dot(q, along) / uAspect + .5; c = mix(c, vec3(1.), uLine * smoothstep(.012, 0., abs(side) * (1. + 14. * abs(run - .5))));
  c = mix(c, texture2D(tLive, vUv).rgb, uLive);
  float crack = min(vEdge.x, min(vEdge.y, vEdge.z));
  c *= mix(1., vLight, step(.001, uCrack));
  c += vec3(1., .82, .6) * (smoothstep(.012, 0., crack) * (uCrack + uSeal) + smoothstep(.07, 0., crack) * (uCrack + uSeal) * .3);
  gl_FragColor = vec4(c + uFlash, 1.);
}`;

// The screen, broken from one point: rings of jagged pieces, small near the blow and large at the rim.
export function shards(aspect) {
  const r = rng(77), spokes = 17, rings = [0, 0.1, 0.24, 0.45, 0.75, 1.15, 1.8, 3.2], P = rings.map((R, i) => Array.from({ length: spokes }, (_, j) => {
    const a = ((j + (i % 2) * 0.5 + (r() - 0.5) * 0.55) / spokes) * Math.PI * 2, q = R * (1 + (r() - 0.5) * 0.3); return [0.12 + Math.cos(a) * q / aspect, 0.05 + Math.sin(a) * q];
  }));
  const pos = [], home = [], seed = [], edge = [];
  const piece = (a, b, c) => {
    const h = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], s = [r(), r(), r(), r()], away = (p, u, v) => { const x = (v[0] - u[0]) * aspect, y = v[1] - u[1]; return Math.abs((p[0] - u[0]) * aspect * y - (p[1] - u[1]) * x) / (Math.hypot(x, y) || 1); };
    [[a, away(a, b, c), 0], [b, away(b, a, c), 1], [c, away(c, a, b), 2]].forEach(([p, d, k]) => { pos.push(p[0], p[1], 0); home.push(...h); seed.push(...s); edge.push(k === 0 ? d : 0, k === 1 ? d : 0, k === 2 ? d : 0); });
  };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < spokes; j++) {
    const n = (j + 1) % spokes, a = P[i][j], b = P[i][n], c = P[i + 1][j], d = P[i + 1][n];
    if (i) piece(a, b, c); piece(b, d, c);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['aHome', home, 2], ['aSeed', seed, 4], ['aEdge', edge, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  return g;
}

export class Opening {
  t = 0; #said = new Set();

  // poster, bare: the finished title page, with and without its kanji. brief: only the landing.
  constructor({ renderer, curtain, samurai, player, fx, camera, sound }, poster, bare, brief) {
    Object.assign(this, { renderer, curtain, samurai, player, fx, camera, sound });
    const flat = (c) => { const tex = new THREE.CanvasTexture(c); tex.flipY = false; // the title page hands them over upside down already
      tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.colorSpace = THREE.NoColorSpace; return tex; };
    const t = (value) => ({ value }), size = renderer.getDrawingBufferSize(new THREE.Vector2()), aspect = size.x / size.y;
    this.live = new THREE.WebGLRenderTarget(size.x, size.y, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, type: THREE.HalfFloatType });
    const n = new THREE.Vector2(-0.34, 0.94).normalize();
    this.u = { tPoster: t(flat(poster)), tBare: t(flat(bare)), uGone: t(0), tLive: t(this.live.texture), tScene: t(curtain.hidden.texture), uAspect: t(aspect), uTime: t(0), uCutA: t(new THREE.Vector2(0.5, 0.52)), uCutN: t(n),
      uBurst: t(0), uLive: t(0), uSplit: t(0), uLine: t(0), uShadow: t(0), uCrack: t(0), uSeal: t(0), uFlash: t(0) };
    this.scene = new THREE.Scene();
    this.mesh = new THREE.Mesh(shards(aspect), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader, fragmentShader, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.flat = new THREE.Camera();
    this.floor = samurai.floor;
    player.scripted = true; player.director = (cam) => this.#film(cam);
    samurai.resting = false; samurai.grounded = false; samurai.speed = 0;
    this.#place(V(-2.2, SKY + 6.5, 0), 0.75); samurai.sword.attack('plunge');
    if (brief || calm.matches) { this.t = LAND - 0.35; for (const past of ['fall', 'cut', 'shadow', 'burst', 'back']) this.#said.add(past); } // no bursts or flicker for people who ask for less motion
  }

  #place(p, yaw) { this.samurai.position.copy(p); this.samurai.yaw = yaw; this.samurai.settle(); }
  #once(name, at, f) { if (this.t >= at && !this.#said.has(name)) { this.#said.add(name); f(); } }

  // Real seconds. Returns false when the game can go on alone.
  update(dt) {
    const s = this.samurai, t = (this.t += dt), u = this.u, { arena } = PLACES, hear = (e, m) => this.sound()?.on(e, m);
    u.uTime.value = t;
    this.#once('fall', 0, () => hear('plunge'));
    if (t < BURST) { // falls into the picture, almost hangs in front of the sun, then the cut carries him down
      const a = smooth(0.12, 0.7, t), hang = smooth(0.7, CUT, t), away = clamp((t - CUT) / 0.5);
      s.position.set(lerp(-2.2, -0.35, a) + hang * 0.35 + away * 1.6, SKY + lerp(5.5, 0.75, 1 - (1 - a) ** 2.2) - hang * 0.45 - away * away * 5, 0);
      s.vy = t < CUT ? -3 : -14; s.floor = SKY - 99;
      this.#once('swing', CUT - 0.2, () => s.sword.attack('sunder', true));
    } else {
      this.#once('down', BURST, () => { this.#place(V(arena.x, this.floor + 11, arena.z + 4), Math.PI * 0.86); s.sword.attack('plunge', true); });
      const f = clamp((t - BURST) / (LAND - BURST));
      if (t < LAND) { s.position.y = this.floor + 11 * (1 - f ** 2.2); s.vy = -10; s.floor = this.floor; this.#once('ready', LAND - 0.2, () => s.sword.attack('landing', true)); }
      else this.#once('land', LAND, () => { s.position.y = this.floor; s.vy = 0; s.grounded = true; s.land(1); });
    }
    this.#once('cut', CUT, () => hear('sunder'));
    this.#once('shadow', APART - 0.12, () => hear('shadow'));
    this.#once('burst', BURST, () => hear('shatter'));
    this.#once('back', FAR + 0.05, () => hear('gather'));

    u.uGone.value = smooth(0, 0.55, t);
    u.uLine.value = t < CUT ? 0 : 1 - smooth(CUT + 0.1, CUT + 0.42, t);
    u.uFlash.value = t < CUT ? 0 : Math.max(0, 0.55 - (t - CUT) * 4) + (t < LAND ? 0 : Math.max(0, 0.3 - (t - LAND) * 3));
    u.uSplit.value = smooth(CUT + 0.12, APART + 0.25, t) * (1 - smooth(BURST - 0.02, BURST, t));
    u.uShadow.value = smooth(APART - 0.12, APART + 0.2, t) * (1 - smooth(BURST - 0.02, BURST + 0.05, t));
    // Two soft flickers run through the cracks before they give way.
    const flicker = Math.max(0, 1 - Math.abs(t - APART - 0.28) * 14) * 0.5 + Math.max(0, 1 - Math.abs(t - APART - 0.42) * 20) * 0.9;
    u.uCrack.value = t < BURST ? flicker : (1 - smooth(BURST, BURST + 0.5, t)) * 0.8 + 0.12;
    if (t >= WHOLE) u.uCrack.value = 0;
    u.uSeal.value = t < WHOLE - 0.08 ? 0 : 1 - smooth(WHOLE, WHOLE + 0.4, t);
    u.uBurst.value = t < BURST ? 0 : t < FAR ? 1 - (1 - (t - BURST) / (FAR - BURST)) ** 3 : (1 - smooth(FAR, WHOLE, t)) ** 1.4;
    u.uLive.value = smooth(BURST + 0.12, FAR, t);
    this.#once('play', PLAY, () => { this.player.scripted = false; this.player.begin(); });
    return t < PLAY + 0.05; // never before he has been handed over
  }

  #film(cam) {
    const s = this.samurai.position;
    if (this.t < BURST) { const near = lerp(5.6, 4.4, smooth(0.3, CUT, this.t)); cam.position.set(0.3, SKY + 0.75, near); cam.fov = 38; cam.lookAt(0.05, SKY + 1.35, 0); cam.updateProjectionMatrix(); return; }
    // Low in front of him: looks up as he comes, is knocked back by the blow, then creeps closer.
    const since = this.t - LAND, a = -0.72 + (this.t - BURST) * 0.08, far = since < 0 ? 4.4 : 3.3 - 0.4 * smooth(0, 0.7, since), jolt = since < 0 ? 0 : Math.exp(-since * 9) * 0.16;
    cam.position.set(s.x + Math.sin(this.samurai.yaw + a) * far, this.floor + 0.42 + Math.sin(this.t * 90) * jolt, s.z + Math.cos(this.samurai.yaw + a) * far);
    cam.lookAt(s.x, this.floor + 0.72 + Math.min(s.y - this.floor, 5) * 0.55 + Math.sin(this.t * 71) * jolt, s.z);
  }

  // Draws one frame in place of the plain game picture.
  draw(scene, camera, sunDir) {
    const r = this.renderer;
    this.curtain.render(scene, camera, sunDir, this.live);
    r.setRenderTarget(null); r.setClearColor(0x000000, 1); r.clear();
    r.render(this.scene, this.flat);
    if (this.t < CUT + 0.3) { r.autoClear = false; r.render(this.curtain.overlay, camera); r.autoClear = true; }
  }
  dispose() { this.live.dispose(); this.u.tPoster.value.dispose(); this.u.tBare.value.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.player.director = null; }
}
