import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './kit.js';
import { U } from './surface.js';
import { LAKE, PLACES, height, roadLines } from './world/terrain.js';

// Everything that makes a hit feel like anime: stopped time, slashes of light, sparks, shock rings, one ink frame.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LINES = 48, SPARKS = 420, WISPS = 150;
const EMBERS = [...'斬影風月火花侍夢'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Effects {
  group = new THREE.Group();
  shake = 0; rush = 0; dim = 0; ink = 0; punch = 0;
  spirit = 1; pulses = []; heard = [];                    // how present the spirit world is; light rings and sounds for others to pick up
  #moon = null; #knock = 1; #hold = 0; #slow = 0; #lines = []; #sparks = []; #rand = rng(99); #sinceInk = 9;

  constructor() {
    const sheet = document.createElement('canvas'); sheet.width = 512; sheet.height = 64;
    const ctx = sheet.getContext('2d'); ctx.font = '700 58px "M PLUS 1 Code", "Yu Gothic", "MS Gothic", sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    EMBERS.forEach((ch, i) => ctx.fillText(ch, i * 64 + 32, 35));
    this.uSpirit = { value: 1 };
    const extra = { uSpirit: this.uSpirit, uGlyphs: { value: new THREE.CanvasTexture(sheet) }, uTime: U.uTime };
    const light = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: { uDepth: U.uDepth, uScreen: U.uScreen, ...extra }, vertexShader, fragmentShader,
      side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const g = new THREE.BufferGeometry(), index = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(LINES * 12), 3); this.uv = new THREE.BufferAttribute(new Float32Array(LINES * 16), 4);
    for (let i = 0; i < LINES; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    g.setAttribute('position', this.pos); g.setAttribute('aLine', this.uv); g.setIndex(index);
    this.lines = new THREE.Mesh(g, light('attribute vec4 aLine; varying vec4 v; void main(){ v = aLine; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', /* glsl */ `
      uniform sampler2D uDepth; uniform vec2 uScreen; varying vec4 v; // along, across, light, red
      void main(){
        float taper = pow(max(1. - abs(v.x * 2. - 1.), 0.), .6), w = 1. - smoothstep(taper * .25, taper, abs(v.y));
        float core = 1. - smoothstep(taper * .08, taper * .3, abs(v.y));
        float seen = texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z ? .25 : 1.;
        gl_FragColor = vec4((mix(vec3(1., .62, .28), vec3(1., .08, .04), v.w) * w * .6 + core) * v.z * seen, 1.);
      }`));
    const s = new THREE.BufferGeometry();
    this.dot = new THREE.BufferAttribute(new Float32Array(SPARKS * 4).fill(0), 4);
    s.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); s.setAttribute('aDot', this.dot);
    this.sparks = new THREE.Points(s, light('attribute vec4 aDot; uniform float uSpirit; varying float a, n; void main(){ a = aDot.w; n = float(gl_VertexID); vec4 p = viewMatrix * vec4(aDot.xyz, 1.); gl_Position = projectionMatrix * p; gl_PointSize = a <= 0. ? 0. : clamp(26. * a / -p.z, 1., 9.) * (1. + uSpirit * 2.6); }',
      'uniform float uSpirit; uniform sampler2D uGlyphs; varying float a, n; void main(){ if (a <= 0.) discard; float d = max(1. - length(gl_PointCoord - .5) * 2., 0.); float ink = texture2D(uGlyphs, vec2((mod(n, 8.) + gl_PointCoord.x) / 8., 1. - gl_PointCoord.y)).a; gl_FragColor = vec4(vec3(1., .6, .24) * mix(d, ink * 1.3 + d * .3, uSpirit) * min(a * 1.8, 1.), 1.); }'));
    // Fox fires: small blue flames beside the roads and around the shrines. Only the curtain shows them.
    const r = rng(2024), spots = [], seeds = [], roads = roadLines.flat(), homes = Object.values(PLACES);
    for (let i = 0; i < WISPS; i++) {
      const [x, z] = i % 3 ? roads[Math.floor(r() * roads.length)] : (() => { const p = homes[Math.floor(r() * homes.length)], q = r() * 6.28, d = 5 + r() * 9; return [p.x + Math.cos(q) * d, p.z + Math.sin(q) * d]; })();
      const q = r() * 6.28, d = i % 3 ? 1.6 + r() * 2.4 : 0, X = x + Math.cos(q) * d, Z = z + Math.sin(q) * d;
      if (LAKE) { const a = r() * 6.28, b = 17 + r() * 34; spots.push(Math.cos(a) * b, height(0, 0) + 0.5 + r() * 2.2, PLACES.arena.z + Math.sin(a) * b); } else spots.push(X, height(X, Z) + 0.7 + r() * 1.5, Z); seeds.push(r());
    }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); f.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    this.wisps = new THREE.Points(f, light(/* glsl */ `
      attribute float aSeed; uniform float uTime, uSpirit; varying float vS, vL;
      void main(){
        vec3 p = position; float t = uTime * (.25 + aSeed * .3) + aSeed * 60.;
        p += vec3(sin(t * 1.3) * .8, sin(t * 2.1) * .3, cos(t) * .8);
        vec4 e = viewMatrix * vec4(p, 1.); vS = aSeed; vL = uSpirit * (.55 + .45 * sin(t * 5.)) * smoothstep(60., 25., -e.z) * smoothstep(1.5, 4., -e.z);
        gl_Position = projectionMatrix * e; gl_PointSize = vL <= 0. ? 0. : clamp(300. / -e.z, 5., 64.);
      }`, /* glsl */ `
      uniform sampler2D uDepth; uniform vec2 uScreen; uniform float uTime; varying float vS, vL;
      void main(){
        if (texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z) discard;
        vec2 q = gl_PointCoord - vec2(.5, .62); q.x += sin(q.y * 14. + uTime * 7. + vS * 40.) * .05 * smoothstep(.1, -.5, q.y);
        float flame = exp(-dot(q * vec2(7.5, q.y < 0. ? 3.2 : 8.), q * vec2(7.5, q.y < 0. ? 3.2 : 8.))), halo = max(1. - length(gl_PointCoord - .5) * 2., 0.);
        gl_FragColor = vec4((mix(vec3(.12, .5, 1.), vec3(.85, 1., 1.), flame) * flame + vec3(.08, .32, .7) * halo * halo * .5) * vL, 1.);
      }`));
    // A crescent of light that flies.
    this.moon = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.75, 40, 1, -1.25, 2.5), light('varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', /* glsl */ `
      varying vec3 p; uniform float uTime;
      void main(){ float r = length(p.xy), a = atan(p.y, p.x) / 1.25, w = pow(max(1. - a * a, 0.), .7), across = (r - 1.) / .75, edge = 1. - smoothstep(0., .16, abs(across - w));
        if (across > w + .1) discard; gl_FragColor = vec4(mix(vec3(.2, .55, 1.), vec3(1.), edge) * (edge * 1.3 + across * across * .5) * w, 1.); }`));
    this.moon.visible = false;
    for (const m of [this.wisps, this.moon, this.lines, this.sparks]) { m.frustumCulled = false; this.group.add(m); }
  }

  #slash(a, b, width, life, wait = 0, red = 0) { this.#lines.push({ a, b, width, life, age: -wait, red }); if (this.#lines.length > LINES) this.#lines.shift(); }
  #burst(at, n, power, up = 1) {
    const r = this.#rand;
    for (let i = 0; i < n; i++) { const q = r() * 6.283, v = power * (0.35 + r()); this.#sparks.push({ p: at.clone(), v: V(Math.cos(q) * v, r() * power * up, Math.sin(q) * v), age: 0, life: 0.35 + r() * 0.6 }); }
    if (this.#sparks.length > SPARKS) this.#sparks.splice(0, this.#sparks.length - SPARKS);
  }
  // One high-contrast frame, rarely, and never for people who ask for less motion.
  #inkFrame() { if (this.#sinceInk > 1.2 && !calm.matches) { this.ink = 1; this.#sinceInk = 0; } }

  on(event, s) {
    this.heard.push([event, s.sword.move]);
    const at = s.position, fwd = V(Math.sin(s.yaw), 0, Math.cos(s.yaw)), side = V(fwd.z, 0, -fwd.x), tip = s.sword.mesh.localToWorld(V(0, 0.8, 0));
    if (event === 'mark') { (s.marks ??= []).push(at.clone().add(V(0, 0.12, 0))); this.pulses.push([at.x, at.z, 0.5]); this.#burst(at.clone().add(V(0, 0.3, 0)), 9, 3, 0.7); }
    if (event === 'star' && (s.marks?.length ?? 0) > 2) { // the lines he ran catch fire, and the ground answers
      const m = s.marks; s.marks = [];
      for (let i = 0; i < m.length - 1; i++) { this.#slash(m[i], m[i + 1], 0.13, 0.95, i * 0.025); this.#slash(m[i].clone(), m[i].clone().add(V(0, 5.5, 0)), 0.12, 0.7, 0.12 + i * 0.03, i % 2); this.#burst(m[i].clone(), 18, 5); }
      this.#hold = 0.1; this.shake = 1.3; this.#inkFrame(); U.uShock.value.set(at.x, at.z, 0, 1.5); this.pulses.push([at.x, at.z, 1.25]); this.#burst(at.clone().add(V(0, 0.3, 0)), 50, 6);
    }
    if (event === 'cut') { this.punch = this.#knock = -this.#knock; this.#hold = 0.045; this.shake = Math.max(this.shake, 0.35); this.#burst(tip, 7, 2.2, 0.8); this.pulses.push([tip.x, tip.z, 0.42]); }
    if (event === 'guard') this.#burst(tip, 3, 0.9, 0.5);
    if (event === 'parry') { // steel knocks steel aside
      const mid = s.sword.mesh.localToWorld(V(0, 0.45, 0)), out = V(side.x * 0.8, 0.5, side.z * 0.8);
      this.#hold = 0.09; this.shake = 0.6; this.#burst(mid, 34, 4.2, 0.8); this.pulses.push([at.x, at.z, 0.85]);
      this.#slash(mid.clone().sub(out), mid.clone().add(out), 0.06, 0.28); this.#slash(mid.clone().add(V(-side.x * 0.6, 0.6, -side.z * 0.6)), mid.clone().add(V(side.x * 0.6, -0.6, side.z * 0.6)), 0.045, 0.24, 0.02);
    }
    if (event === 'chop') { const hit = at.clone().addScaledVector(fwd, 1.2); hit.y += 0.1; this.shake = 0.7; this.#burst(hit, 26, 3.4, 0.7); U.uShock.value.set(hit.x, hit.z, 0, 0.7); this.pulses.push([hit.x, hit.z, 0.7]); this.#slash(hit.clone(), hit.clone().addScaledVector(fwd, 2.4), 0.08, 0.3); }
    if (event === 'leap') { this.shake = 0.4; this.#burst(at.clone().add(V(0, 0.1, 0)), 22, 2.6, 0.4); U.uShock.value.set(at.x, at.z, 0, 0.6); this.pulses.push([at.x, at.z, 0.6]); }
    if (event === 'pierce') { const a = at.clone().add(V(0, 1.35, 0)); this.rush = Math.max(this.rush, 0.45); this.#slash(a.clone().addScaledVector(fwd, 0.4), a.clone().addScaledVector(fwd, 5.5), 0.07, 0.3); }
    if (event === 'ring') { U.uShock.value.set(at.x, at.z, 0, 0.9); this.pulses.push([at.x, at.z, 0.9]); this.#burst(at.clone().add(V(0, 0.4, 0)), 30, 4, 0.6); this.shake = 0.7; }
    if (event === 'moon') { this.#moon = { p: at.clone().add(V(0, 1.2, 0)).addScaledVector(fwd, 0.8), v: fwd.clone().multiplyScalar(24), age: 0, tilt: 0.35 }; }
    if (event === 'quake') { // the big one
      this.#hold = 0.13; this.shake = 1.5; this.#inkFrame();
      const hit = at.clone().addScaledVector(fwd, 1.1); hit.y += 0.12;
      this.#burst(hit, 110, 7.5, 1.1); U.uShock.value.set(hit.x, hit.z, 0, 1.5); this.pulses.push([hit.x, hit.z, 1.2]);
      for (let i = 0; i < 11; i++) { // cracks of light run through the ground, then pillars rise from them
        const q = (i / 11) * 6.283 + this.#rand() * 0.4, d = V(Math.cos(q), 0, Math.sin(q)), L = 2.4 + this.#rand() * 3.2, end = hit.clone().addScaledVector(d, L); end.y = height(end.x, end.z) + 0.12;
        this.#slash(hit.clone().addScaledVector(d, 0.3), end, 0.09, 0.55, i * 0.006);
        if (i % 2) this.#slash(end.clone(), end.clone().add(V(0, 2.2 + this.#rand() * 2.4, 0)), 0.07, 0.45, 0.14 + i * 0.012, i % 4 === 1 ? 1 : 0);
      }
    }
    if (event === 'float') this.#slow = 0.16;
    if (event === 'slam') {
      this.#hold = 0.09; this.shake = 1; this.#inkFrame();
      const hit = at.clone().addScaledVector(fwd, 1.1); hit.y += 0.15;
      this.pulses.push([hit.x, hit.z, 1]); this.#burst(hit, 60, 5, 0.9); U.uShock.value.set(hit.x, hit.z, 0, 1);
      this.#slash(hit.clone().addScaledVector(fwd, -0.6), hit.clone().addScaledVector(fwd, 3.4), 0.16, 0.4);
    }
    if (event === 'dash') { s.dashed = at.clone(); this.rush = 1; this.shake = 0.7; this.#inkFrame(); }
    if (event === 'click' && s.dashed) { // the blade is home, and only now the cuts appear
      this.heard.push(['bloom']);
      const from = s.dashed, path = V().subVectors(at, from), r = this.#rand; s.dashed = null;
      for (let i = 0; i < 9; i++) {
        const c = from.clone().addScaledVector(path, 0.12 + 0.7 * r()); c.y += 0.7 + r() * 0.9;
        const q = r() * 3.14, d = side.clone().multiplyScalar(Math.cos(q)).add(V(0, Math.sin(q) * 0.8, 0)).addScaledVector(fwd, r() - 0.5).normalize(), L = 1.3 + r() * 1.5;
        this.#slash(c.clone().addScaledVector(d, -L), c.clone().addScaledVector(d, L), 0.045 + r() * 0.04, 0.4, i * 0.035);
        if (i % 3 === 0) this.#burst(c, 16, 3);
      }
      const m = from.clone().addScaledVector(path, 0.5); U.uShock.value.set(m.x, m.z, 0, 1); this.pulses.push([m.x, m.z, 1.1]); this.shake = 0.6; this.#hold = 0.05;
    }
  }

  // A blade that found its man: sparks along the cut, a crossed flash, a longer breath of stopped time.
  wound(at, side, heavy) {
    const r = this.#rand, a = r() * 1.6 - 0.8, d = side.clone().multiplyScalar(Math.cos(a)).add(V(0, Math.sin(a), 0)), L = heavy ? 1.7 : 1.05;
    this.#hold = heavy ? 0.12 : 0.07; this.shake = Math.max(this.shake, heavy ? 1.1 : 0.55); this.#burst(at, heavy ? 60 : 24, heavy ? 6 : 3.8, 0.8);
    this.#slash(at.clone().addScaledVector(d, -L), at.clone().addScaledVector(d, L), heavy ? 0.1 : 0.06, 0.26, 0, 1);
    if (heavy) { this.#inkFrame(); this.#slash(at.clone().add(V(-d.y * side.x, d.x + d.z, -d.y * side.z).multiplyScalar(-L)), at.clone().add(V(-d.y * side.x, d.x + d.z, -d.y * side.z).multiplyScalar(L)), 0.06, 0.24, 0.03); }
    this.pulses.push([at.x, at.z, heavy ? 0.95 : 0.5]);
  }
  // Steel on steel.
  clash(at, side = V(1, 0, 0), heavy = false) {
    const r = this.#rand, n = heavy ? 70 : 42; this.#hold = heavy ? 0.1 : 0.07; this.shake = Math.max(this.shake, heavy ? 0.9 : 0.5);
    for (let i = 0; i < n; i++) { // two fans of sparks, thrown off along the edges
      const way = i % 2 ? 1 : -1, v = (heavy ? 7 : 5.2) * (0.3 + r()); this.#sparks.push({ p: at.clone(), v: V(side.x * way * v * r() + (r() - 0.5) * 2, (r() * 1.1 - 0.15) * v, side.z * way * v * r() + (r() - 0.5) * 2), age: 0, life: 0.25 + r() * 0.55 });
    }
    if (this.#sparks.length > SPARKS) this.#sparks.splice(0, this.#sparks.length - SPARKS);
    for (let i = 0; i < 6; i++) { const q = (i / 6) * 3.14 + r() * 0.4, L = (heavy ? 0.95 : 0.6) * (0.5 + r() * 0.8), d = side.clone().multiplyScalar(Math.cos(q) * L).add(V(0, Math.sin(q) * L, 0)); this.#slash(at.clone().sub(d), at.clone().add(d), i ? 0.022 : 0.06, 0.13 + r() * 0.08); } // a star, for two frames
    this.pulses.push([at.x, at.z, heavy ? 0.7 : 0.45]);
  }
  // The end of a finale: the ground answers with fire or with ice.
  burst(at, element) {
    this.shake = 1.8; U.uShock.value.set(at.x, at.z, 0, 1.7); this.pulses.push([at.x, at.z, 1.3]); this.#burst(at, 150, 9, 1.2);
    for (let i = 0; i < 16; i++) { const q = (i / 16) * 6.283 + this.#rand() * 0.3, L = 1.6 + this.#rand() * 4.5, end = at.clone().add(V(Math.cos(q) * L, -0.5, Math.sin(q) * L)); this.#slash(end.clone(), end.clone().add(V(0, 1.4 + this.#rand() * 4.2, 0)), element === 'frost' ? 0.1 : 0.14, 0.5 + this.#rand() * 0.4, i * 0.012, element === 'frost' ? 0 : 1); }
  }
  finish() { this.#slow = 0.9; this.#inkFrame(); } // the last blow of a round

  // Returns how fast time runs right now.
  update(dt, cast, camera) {
    for (const s of cast) for (const e of s.sword.events.splice(0)) this.on(e, s);
    this.#hold -= dt; this.#slow -= dt; this.#sinceInk += dt;
    const coil = Math.max(...cast.map((s) => (s.sword.move === 'coil' ? smooth(0.1, 0.5, s.sword.t) : 0)));
    this.dim = lerp(this.dim, coil, 1 - Math.exp(-dt * (coil ? 5 : 16)));
    this.shake *= Math.exp(-dt * 9); this.punch *= Math.exp(-dt * 13); this.rush *= Math.exp(-dt * 6); this.ink = Math.max(0, this.ink - dt / 0.09);
    const shock = U.uShock.value; if (shock.w > 0) { shock.z += dt * 13; shock.w = Math.max(0, shock.w - dt * 1.4); }
    const speed = this.#hold > 0 ? 0.06 : this.#slow > 0 ? 0.4 : 1 - this.dim * 0.55, t = dt * Math.max(speed, 0.35);

    // While dashing, light is left where he was.
    for (const s of cast) if (s.dashed && s.sword.move === 'flash' && s.sword.t > 0.09 && !s.dashed.drawn) {
      s.dashed.drawn = true; const r = this.#rand;
      for (let i = 0; i < 9; i++) { const y = 0.25 + i * 0.17, o = (r() - 0.5) * 0.5; this.#slash(s.dashed.clone().add(V(o, y, o)), s.position.clone().add(V(o, y, o)), 0.02 + r() * 0.035, 0.32 + r() * 0.2, 0, i % 3 === 1 ? 1 : 0); }
    }
    this.uSpirit.value = this.spirit; this.wisps.visible = this.spirit > 0.01;
    const moon = this.#moon; this.moon.visible = !!moon;
    if (moon) {
      moon.age += t; moon.p.addScaledVector(moon.v, t); moon.p.y = lerp(moon.p.y, height(moon.p.x, moon.p.z) + 1.3, 0.1);
      this.moon.position.copy(moon.p); // Upright and leaning, so it reads as a crescent moon from behind.
      const f = moon.v.clone().normalize(), side = V(f.z, 0, -f.x), out = V(0, 0.8, 0).addScaledVector(f, 0.35).addScaledVector(side, 0.5).normalize(), z = f.clone().addScaledVector(out, -f.dot(out)).normalize();
      this.moon.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(out, V().crossVectors(z, out), z)); this.moon.scale.setScalar(1 + moon.age * 1.3);
      U.uShock.value.set(moon.p.x, moon.p.z, 0.4, 0.8);
      if ((moon.lit = (moon.lit ?? 0) + t) > 0.12) { moon.lit = 0; this.pulses.push([moon.p.x, moon.p.z, 0.4]); this.#burst(moon.p, 5, 1.5); }
      if (moon.age > 0.95) { this.#burst(moon.p, 30, 4); this.#moon = null; }
    }
    this.#lines = this.#lines.filter((l) => (l.age += t) < l.life);
    const dir = V(), eye = V(), wide = V();
    for (let i = 0; i < LINES; i++) {
      const l = this.#lines[i], on = l && l.age >= 0;
      if (on) {
        const u = l.age / l.life, grow = 1 - (1 - Math.min(u * 5, 1)) ** 3, e = l.a.clone().lerp(l.b, grow);
        dir.subVectors(l.b, l.a); eye.subVectors(camera.position, l.a); wide.crossVectors(dir, eye).normalize().multiplyScalar(l.width * (1 - u) ** 0.7);
        [[l.a, -1, 0], [l.a, 1, 0], [e, -1, 1], [e, 1, 1]].forEach(([p, k, along], j) => { this.pos.setXYZ(i * 4 + j, p.x + wide.x * k, p.y + wide.y * k, p.z + wide.z * k); this.uv.setXYZW(i * 4 + j, along, k, 1 - u * u, l.red); });
      } else for (let j = 0; j < 4; j++) this.pos.setXYZ(i * 4 + j, 0, -999, 0);
    }
    this.pos.needsUpdate = this.uv.needsUpdate = true;
    this.#sparks = this.#sparks.filter((p) => (p.age += t) < p.life);
    for (let i = 0; i < SPARKS; i++) {
      const p = this.#sparks[i];
      if (!p) { this.dot.setW(i, 0); continue; }
      p.v.y -= 7 * t; p.v.multiplyScalar(Math.exp(-t * 2.5)); p.p.addScaledVector(p.v, t);
      this.dot.setXYZW(i, p.p.x, p.p.y, p.p.z, 1 - p.age / p.life);
    }
    this.dot.needsUpdate = true;
    return clamp(speed, 0.05, 1);
  }
}
