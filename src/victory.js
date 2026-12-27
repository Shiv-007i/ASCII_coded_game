import * as THREE from 'three';
import { clamp, smooth } from './kit.js';
import { NOISE } from './finale.js';
import { PLACES } from './world/terrain.js';

// Every round ends with a short film of the winner. Six of them, after six ink drawings: shadows in the fog, white on black, the burning
// blade, petals in the brush, the ring, the storm. They take turns, so nobody sees the same one twice in a match.
// Here is all of it: where the two stand, how they move, the camera, and the picture. The movements are the ones of the fight, slowed down.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LONG = 3.9, FADE = 0.55; // seconds of film, and of ink that dries away over the next round
const LEFT = -Math.PI / 2, RIGHT = Math.PI / 2;

// w, l: winner and loser. put(who, x, y, z, yaw): places him, measured from the middle of the arena. go(who, move, haste). at(name, seconds, f): once.
// cam(t): [eye, what it looks at, lens, lean]. title: where the words go and whether they are dark or light.
const FILMS = [
  { name: 'fog', both: true, title: 'right dark low',
    start({ w, l, put, go }) { put(w, 0.95, 0, 0, LEFT); go(w, 'thrust', 1); put(l, -0.62, 0.02, 0, RIGHT); go(l, 'reel', 0.5); },
    play({ w, l, t, at, put, go }) {
      at('hold', 0.26, () => { w.haste = 0.02; l.haste = 0.04; });
      if (t < 2.55) put(l, -0.62, 0.02 + 0.34 * smooth(0.15, 1.7, t), 0, RIGHT, true); // lifted off his feet
      at('drop', 2.55, () => { w.haste = 1; go(w, 'flick', 0.8); go(l, 'fall', 0.75); });
      if (t >= 2.55) put(l, -0.62 - 0.6 * smooth(2.55, 3.2, t), 0.36 * (1 - smooth(2.55, 2.85, t) ** 2), 0, RIGHT, true);
    },
    cam: (t) => [V(0.05 - t * 0.05, 0.95, 5.5 - t * 0.28), V(-0.05, 1.05, 0), 36, 0] },
  { name: 'white', both: true, title: 'left light',
    start({ w, l, put, go }) { put(w, 1.35, 0, 0.5, RIGHT); go(w, 'sheathe', 0.62); put(l, -1.35, 0, -0.5, RIGHT); go(l, 'flinchA', 0.1); },
    play({ l, at, go }) { at('fall', 2.62, () => go(l, 'defeat', 0.9)); }, // the blade clicks home, and only then he falls
    cam: (t) => [V(0.4 + t * 0.06, 0.8, 5.2 - t * 0.22), V(0.1, 0.95, 0), 38, 0.02] },
  { name: 'blade', title: 'left light',
    start({ w, put, go }) { put(w, 0, 0, 0, 0.5); go(w, 'cleave', 1); },
    play({ w, t, at, go }) { at('slow', 0.16, () => { w.haste = 0.05; }); at('cut', 1.5, () => { w.haste = 1; go(w, 'cross', 0.9); }); at('still', 1.72, () => { w.haste = 0.012; }); },
    cam: (t) => [V(-0.55 + t * 0.12, 0.72, 2.75 - Math.min(t, 1.5) * 0.12), V(0.22, 1.22, 0), 44, -0.14 + t * 0.02] },
  { name: 'petals', title: 'right dark',
    start({ w, put, go }) { put(w, -0.35, -0.75, 0, 0.9); go(w, 'butterfly', 1); },
    play({ w, t, at, put, go }) { put(w, -0.35, -0.75 * (1 - smooth(2.2, 2.6, t)), 0, 0.9, true); // he leaps, and the picture goes with him
      at('slow', 0.3, () => { w.haste = 0.2; }); at('again', 2.5, () => { go(w, 'whirl', 0.8); }); at('hold', 2.78, () => { w.haste = 0.06; }); },
    cam: (t) => { const a = -0.55 + t * 0.26; return [V(Math.sin(a) * 4.1, 0.85, Math.cos(a) * 4.1), V(0.1, 1.25, 0), 42, 0.1 - t * 0.04]; } },
  { name: 'ring', title: 'right dark',
    start({ w, put, go }) { put(w, -0.55, 0, 0, RIGHT); go(w, 'gustRight', 1); },
    play({ w, at, go }) { at('slow', 0.16, () => { w.haste = 0.12; }); at('lunge', 1.15, () => { go(w, 'thrust', 1); }); at('hold', 1.4, () => { w.haste = 0.025; }); },
    cam: (t) => [V(0.1, 1.0, 4.1 + smooth(1.1, 1.4, t) * 0.25), V(0.0, 1.05, 0), 40, 0] },
  { name: 'storm', title: 'left light',
    start({ w, put, go }) { put(w, 0.5, 0, 0, Math.PI * 0.94); go(w, 'flick', 0.55); },
    play({ w, at, go }) { at('look', 1.7, () => { go(w, 'triumph', 0.8); }); },
    cam: (t) => [V(-0.35, 0.42 + t * 0.03, 5.9 - t * 0.5), V(0.05, 1.45, 0), 40, 0] },
];

const vertexShader = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const fragmentShader = /* glsl */ `
uniform sampler2D tLive, tHero; uniform float uT, uAspect, uGone, uSoft; uniform vec3 uColor; uniform vec2 uChest; varying vec2 vUv;
${NOISE}
// His shadow, with an edge that the wind tears off: x how much of him is here, y blade, z how light he is.
vec3 him(vec2 uv, vec2 wind){
  if (uGone > 0.) return vec3(0.); // he has left the drawing
  vec4 h = texture2D(tHero, uv); float b = clamp(h.a, 0., 1.), steel = step(11.4, h.a);
  for (int i = 1; i < 7; i++) { float k = float(i) / 6.; vec2 p = uv - wind * .62 * k * (.4 + 1.1 * noise(uv * 11. + uT * .8)) / vec2(uAspect, 1.); float a = texture2D(tHero, p).a; if (a > .5 && a < 11.4) b = max(b, smoothstep(.40 + k * .55, .46 + k * .55, noise(vec2(dot(uv * vec2(uAspect, 1.), vec2(-wind.y, wind.x) / max(length(wind), 1e-4)) * 150., dot(uv, wind) * 90. + 3.)))); }
  return vec3(b, steel, dot(h.rgb / max(h.a, .05), vec3(.3, .59, .11)));
}
float hairs(float across, float along, float seed){ return smoothstep(.3, .78, noise(vec2(along * 7. + seed, across * 150. + seed * 9.))); }
// One stroke of a wide brush along a circle: from: where it begins, ran: how far it has run (in turns).
float stroke(vec2 p, float R, float width, float from, float ran, float seed){
  float r = length(p); if (abs(r - R) > width + .05) return 0.;
  float a = fract(atan(p.y, p.x) / 6.2832 - from), w = width * (.55 + .45 * sin(a * 3.1416 / max(ran, .01))) + .012 * noise(vec2(a * 30., seed));
  float edge = smoothstep(w, w * .72, abs(r - R - .03 * sin(a * 9. + seed))); return edge * mix(1., hairs(r - R, a, seed), smoothstep(.15, .9, a / max(ran, .01))) * smoothstep(ran, ran - .035, a) * smoothstep(0., .02, a);
}
float splash(vec2 p, float size, float amount){ return smoothstep(amount, amount + .03, noise(p * size) * .7 + noise(p * size * 2.7) * .3); }
void main(){
  vec2 uv = vUv, p = (uv - .5) * vec2(uAspect, 1.), q = (uv - uChest) * vec2(uAspect, 1.); float r = length(q); vec3 c, ink = vec3(.02, .017, .024);
#if FILM == 0 // shadows in the fog
    float fog = fbm(p * vec2(1.6, 2.4) + vec2(uT * .10, 0.)), light = exp(-dot(p - vec2(-.08, .16), p - vec2(-.08, .16)) * 2.1), beam = .5 + .5 * noise(vec2(atan(p.x + .1, .9 - p.y) * 16., uT * .25));
    c = mix(vec3(.10, .095, .11), vec3(.97, .95, .92), light * (.66 + .42 * fog)) + light * beam * .10; c = mix(c, c * mix(vec3(1.), uColor * 1.7 + .25, .75), smoothstep(2.4, 2.7, uT) * light);
    float land = .172 + .006 * noise(vec2(uv.x * 26., 2.)); c = mix(c, ink * 2.2, smoothstep(land + .012, land - .01, uv.y)); c += smoothstep(.09, .0, abs(uv.y - land - .03)) * fog * .22 * light;
    vec3 h = him(uv, vec2(-.035, .012)); float low = smoothstep(.30, .16, uv.y) * fog * .5; c = mix(c, mix(ink, c, low), h.x); if (h.y > .5) c = mix(ink, uColor * 1.6, smoothstep(2.4, 2.6, uT));
    c += uColor * splash(p + vec2(uT * .12, -uT * .18), 30., .83) * smoothstep(2.5, 2.8, uT) * 1.2;
#elif FILM == 1 // white on black, and for one breath black on white
    float turn = uSoft > .5 ? 0. : smoothstep(2.60, 2.62, uT) * smoothstep(3.02, 2.98, uT); vec3 h = him(uv, vec2(-.05, .035)); float land = uChest.y - .30;
    float back = .016 + .05 * exp(-dot(p, p) * 3.) * fbm(p * 3. + uT * .1), line = smoothstep(.004, .0, abs(uv.y - land - .003 * noise(vec2(uv.x * 40., 0.)))) * smoothstep(.95, .3, abs(p.x)) * hairs(uv.y, uv.x * 2., 4.);
    float shine = mix(.84, 1.12, smoothstep(.0, .42, h.z)); c = vec3(max(back, line * .9)); c = mix(c, vec3(shine), h.x); c = mix(c, vec3(1.) - min(c, 1.) * .98, turn); if (h.y > .5) c = uColor * 1.8;
    vec2 k = q - vec2(-.35, .02); float cutline = abs(dot(k, normalize(vec2(-.35, 1.)))); c = mix(c, mix(uColor * 1.5, vec3(1.3), smoothstep(.006, .002, cutline)), smoothstep(.016, .004, cutline * (1. + abs(q.x) * .8)) * smoothstep(2.56, 2.60, uT) * smoothstep(3.3, 2.75, uT));
#elif FILM == 2 // the burning blade
    float light = exp(-dot(p - vec2(.18, .22), p - vec2(.18, .22)) * 1.6), wash = fbm(p * 2.3 + 4.); c = mix(vec3(.30, .30, .31), vec3(.93, .93, .92), light) - wash * .16;
    for (int i = 0; i < 4; i++) { float k = float(i); c = mix(c, ink, stroke(q - vec2(.05 - k * .05, .08), .36 + k * .085, .055 + k * .012, .22 + k * .09 - uT * .035, min(.78, uT * (.62 - k * .06)), k * 3.7 + 1.) * (.92 - k * .12)); } // hair and cloth in the wind
    c = mix(c, ink, splash(p + .3, 21., .80) * smoothstep(.9, .2, r) * smoothstep(.3, .8, uT));
    vec3 h = him(uv, vec2(-.07, .03)); c = mix(c, mix(ink, vec3(.17), smoothstep(.5, 2.2, h.z) * .6), h.x);
    vec2 d = normalize(vec2(.80, .60)); float along = dot(q + vec2(.02, .10), d), across = dot(q + vec2(.02, .10), vec2(-d.y, d.x)) + .018 * sin(along * 5.), run = smoothstep(1.5, 1.72, uT) * 2.6 - 1.3, body = smoothstep(.030, .010, abs(across) * (1. + .5 * abs(along)) + .014 * noise(vec2(along * 26., 5.))) * step(along, run) * smoothstep(-1.15, -.5, along);
    float spray = splash(vec2(along * 1.2, across * 3.) + uT * .1, 24., .74) * smoothstep(.26, .02, abs(across)) * step(along, run); c = mix(c, uColor * .9, max(body, spray * .9)); c = mix(c, vec3(1.5, 1.25, 1.1), smoothstep(.007, .0, abs(across)) * body); c += uColor * exp(-abs(across) * 9.) * .35 * step(along, run) * step(-1.2, run);
    if (h.y > .5) c = mix(uColor * 1.4, vec3(1.4), .3);
#elif FILM == 3 // petals in the brush
    float wash = fbm(p * 1.7 + 8.); c = vec3(.95, .94, .925) - smoothstep(.45, .8, wash) * .24 - noise(uv * vec2(400., 60.)) * .025;
    for (int i = 0; i < 5; i++) { float k = float(i); c = mix(c, ink * 1.6, stroke(q * mat2(1., .18, -.12, 1.25) + vec2(.12 - k * .07, -.03 + k * .02), .40 + k * .105, .030 + k * .020, .55 + k * .13 + uT * .05, min(.85, max(0., uT - k * .09) * .75), k * 5.3) * (.75 + k * .05)); }
    vec3 h = him(uv, vec2(-.10, -.02)); c = mix(c, mix(ink, vec3(.24), smoothstep(.4, 2., h.z) * .5), h.x); if (h.y > .5) c = ink;
    for (int i = 0; i < 3; i++) { float k = float(i), size = 9. + k * 6.; vec2 g = p * size + vec2(-uT * (3.4 - k * .6), uT * (1.3 + k * .3)) + k * 7.1 + .8 * sin(uT * 1.7 + p.yx * 3.), cell = floor(g), f = fract(g) - .5; float s = hash(cell + k * 3.), a = s * 40. + uT * (2. + s * 4.); f = mat2(cos(a), -sin(a), sin(a), cos(a)) * (f + (vec2(hash(cell + 1.), hash(cell + 2.)) - .5) * .5); f.y *= 1.6 + sin(a * 1.3); c = mix(c, uColor * vec3(.85, .8, .8), smoothstep(.17, .12, length(f) + .05 * f.x) * step(.78, s)); }
#elif FILM == 4 // the ring
    float wash = fbm(p * 2. + 2.); c = vec3(.965, .96, .955) - smoothstep(.5, .85, wash) * .16; vec2 o = q - vec2(.10, .02);
    float turn_ = min(1.02, smoothstep(.05, 1.05, uT) * 1.02), a = stroke(o, .37, .040, .62, turn_, 2.), b = stroke(o, .335, .018, .10 - uT * .10, turn_ * .72, 7.), k_ = stroke(o * vec2(.96, 1.05), .435, .030, .72 + uT * .03, turn_ * .62, 11.);
    c += (uColor - c) * exp(-abs(length(o) - .36) * 14.) * .55 * turn_; c = mix(c, uColor * 1.05, a); c = mix(c, vec3(1.05), b * .8); c = mix(c, ink, k_ * .9);
    float hit = smoothstep(1.2, 1.32, uT); c = mix(c, ink, splash(p + 1.7, 17., .79) * smoothstep(.30, .42, length(o)) * smoothstep(.95, .5, length(o)) * hit); c = mix(c, uColor, splash(p + 4.1, 24., .82) * smoothstep(.9, .3, length(o)) * hit);
    float land = uChest.y - .355; c = mix(c, ink, smoothstep(.020, .004, abs(uv.y - land + .012 * noise(vec2(uv.x * 14., 1.)))) * hairs(uv.y, uv.x * 1.5, 3.) * smoothstep(1., .35, abs(p.x)) * smoothstep(0., .4, uT));
    vec3 h = him(uv, vec2(-.045, .01)); c = mix(c, mix(ink, vec3(.27, .27, .29), smoothstep(.5, 2.2, h.z) * .6), h.x); if (h.y > .5) c = mix(uColor * 1.3, vec3(1.3), .45);
    float dash_ = smoothstep(.010, .0, abs(q.y - .045 + .01 * sin(q.x * 9.))) * step(0., q.x) * smoothstep(1.2, 1.3, uT) * smoothstep(2., 1.35, uT); c = mix(c, uColor * 1.4, dash_);
#else // the storm
    vec2 g = p * 1.5 + vec2(uT * .05, -uT * .04), w = vec2(fbm(g + vec2(0., uT * .07)), fbm(g + vec2(5.2, 1.3 - uT * .06))), z = vec2(fbm(g + 3.6 * w + vec2(1.7, 9.2)), fbm(g + 3.6 * w + vec2(8.3, 2.8))); float f = fbm(g + 3.8 * z);
    float veins = smoothstep(.36, .64, f + .16 * sin(z.x * 26. + z.y * 14.)); c = mix(vec3(.015, .014, .02), vec3(.93, .90, .85), veins * smoothstep(.0, .5, uT)); vec2 m = p - vec2(-.10, .14); float disc = length(m) + .012 * noise(m * 22.), grown = .27 * smoothstep(.1, 1.1, uT);
    c = mix(c, uColor * mix(1.05, .72, veins * .6), smoothstep(grown + .006, grown - .006, disc)); c += uColor * exp(-max(disc - grown, 0.) * 7.) * .28;
    float land = uChest.y - .245; c = mix(c, vec3(.012), smoothstep(land + .02 + .03 * noise(vec2(uv.x * 9., 3.)), land - .03, uv.y)); vec3 h = him(uv, vec2(.06, .03)); c = mix(c, vec3(.006), h.x); if (h.y > .5) c = vec3(1.25);
#endif
  // It begins with one white picture, and dries away like ink over the next round.
  c = mix(c, vec3(1.15), uSoft > .5 ? 0. : smoothstep(.10, .0, uT)); c *= 1. - .35 * dot(p, p); c += (hash(gl_FragCoord.xy + fract(uT) * 61.) - .5) * .035;
  float dry = fbm(p * 3.4 + 3.) * .7 + noise(p * 24.) * .3, left = smoothstep(uGone * 1.25 - .06, uGone * 1.25 + .02, dry); if (uGone > 0.) { c = mix(ink, c, smoothstep(.0, .10, dry - uGone * 1.25)); c = mix(texture2D(tLive, uv).rgb, c, left); }
  gl_FragColor = vec4(c, 1.);
}`;

export class Victory {
  on = false; #next = -1; #done = new Set();
  // finale: finale.js. The two films never run at once, so they share the big pictures.
  constructor(renderer, curtain, finale) {
    Object.assign(this, { renderer, curtain, finale }); const t = (value) => ({ value });
    this.u = { tLive: t(null), tHero: t(null), uT: t(0), uAspect: t(1), uGone: t(0), uSoft: t(matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0), uColor: t(new THREE.Color()), uChest: t(new THREE.Vector2(0.5, 0.5)) };
    // Every film is a small program of its own: all six in one took the graphics card eleven seconds to prepare.
    this.looks = FILMS.map((_, i) => new THREE.ShaderMaterial({ uniforms: this.u, defines: { FILM: i }, vertexShader, fragmentShader, depthTest: false, depthWrite: false }));
    this.scene = new THREE.Scene(); this.flat = new THREE.Camera(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.looks[0]); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  get playing() { return this.on && this.t < LONG; } // after that only the ink still dries
  // One after the other, while the players are still in the lobby. Nobody waits for it.
  async warm() { for (const look of this.looks) { if (this.on) return; this.quad.material = look; await this.renderer.compileAsync(this.scene, this.flat); } }
  // winner, loser: two Samurai. hear(what, i): sounds. which: a certain film, for tests.
  start(winner, loser, { ground, hear, which }) {
    if (this.#next < 0) this.#next = Math.floor(Math.random() * FILMS.length); const film = this.film = FILMS[which ?? this.#next++ % FILMS.length]; this.#done.clear();
    Object.assign(this, { on: true, t: 0, w: winner, l: loser, ground, hear }); this.quad.material = this.looks[FILMS.indexOf(film)]; this.u.uColor.value.set(winner.outfit.element === 'frost' ? '#2f8dff' : winner.outfit.aura); this.u.uGone.value = 0;
    for (const s of [winner, loser]) { s.group.visible = s === winner || !!film.both; s.speed = 0; s.drift.set(0, 0, 0); s.vy = 0; s.bow = 0; s.flow = 0.7; s.sword.ready = true; s.glow(1); }
    film.start(this.#hands()); this.hear?.('open');
  }
  #hands() {
    const { arena } = PLACES, put = (s, x, y, z, yaw, soft) => { s.position.set(arena.x + x, this.ground + y, arena.z + z); s.floor = s.position.y; s.grounded = true; s.yaw = yaw; if (!soft) s.settle(); };
    return { w: this.w, l: this.l, t: this.t, put, go: (s, move, haste = 1) => { s.haste = haste; s.sword.suffer(move); }, at: (name, time, f) => { if (this.t >= time && !this.#done.has(name)) { this.#done.add(name); f(); this.hear?.(name); } } };
  }
  update(real) {
    this.t += real; this.u.uT.value = this.t; if (this.playing) this.film.play(this.#hands()); else this.u.uGone.value = clamp((this.t - LONG) / FADE); if (this.t > LONG + FADE) this.on = false;
  }
  skip() { if (this.playing && this.t > 0.8) this.t = LONG; }
  shoot(cam) {
    const { arena } = PLACES, [eye, look, lens, lean] = this.film.cam(this.t), o = V(arena.x, this.ground, arena.z); cam.position.copy(eye.add(o)); cam.up.set(0, 1, 0); cam.lookAt(look.add(o)); cam.rotateZ(lean); if (cam.fov !== lens) { cam.fov = lens; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); const c = V(this.w.position.x, this.w.position.y + 1.1, this.w.position.z).project(cam); this.u.uChest.value.set(clamp(c.x * 0.5 + 0.5, 0.1, 0.9), clamp(c.y * 0.5 + 0.5, 0.2, 0.8));
  }
  // The world is only drawn while it comes back.
  draw(scene, camera, sun) {
    const r = this.renderer, live = this.finale.picture(); if (this.playing) this.curtain.castOnly(scene, camera); else this.curtain.render(scene, camera, sun, live);
    this.u.tLive.value = live.texture; this.u.tHero.value = this.curtain.hero; this.u.uAspect.value = live.width / live.height; r.setRenderTarget(null); r.render(this.scene, this.flat);
  }
}
