import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './kit.js';
import { U } from './surface.js';

// Everything that makes a hit feel like anime: stopped time, slashes of light, sparks, shock rings, one ink frame.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LINES = 26, SPARKS = 220;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Effects {
  group = new THREE.Group();
  shake = 0; rush = 0; dim = 0; ink = 0;
  #hold = 0; #slow = 0; #lines = []; #sparks = []; #rand = rng(99); #sinceInk = 9; #dash = null;

  constructor() {
    const light = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: { uDepth: U.uDepth, uScreen: U.uScreen }, vertexShader, fragmentShader,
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
    this.sparks = new THREE.Points(s, light('attribute vec4 aDot; varying float a; void main(){ a = aDot.w; vec4 p = viewMatrix * vec4(aDot.xyz, 1.); gl_Position = projectionMatrix * p; gl_PointSize = a <= 0. ? 0. : clamp(26. * a / -p.z, 1., 9.); }',
      'varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1. || a <= 0.) discard; gl_FragColor = vec4(vec3(1., .72, .36) * (1. - d) * min(a * 1.6, 1.), 1.); }'));
    for (const m of [this.lines, this.sparks]) { m.frustumCulled = false; this.group.add(m); }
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
    const at = s.position, fwd = V(Math.sin(s.yaw), 0, Math.cos(s.yaw)), side = V(fwd.z, 0, -fwd.x), tip = s.sword.mesh.localToWorld(V(0, 0.8, 0));
    if (event === 'cut') { this.#hold = 0.045; this.shake = Math.max(this.shake, 0.35); this.#burst(tip, 7, 2.2, 0.8); }
    if (event === 'float') this.#slow = 0.16;
    if (event === 'slam') {
      this.#hold = 0.09; this.shake = 1; this.#inkFrame();
      const hit = at.clone().addScaledVector(fwd, 1.1); hit.y += 0.15;
      this.#burst(hit, 60, 5, 0.9); U.uShock.value.set(hit.x, hit.z, 0, 1);
      this.#slash(hit.clone().addScaledVector(fwd, -0.6), hit.clone().addScaledVector(fwd, 3.4), 0.16, 0.4);
    }
    if (event === 'dash') { this.#dash = at.clone(); this.rush = 1; this.shake = 0.7; this.#inkFrame(); }
    if (event === 'click' && this.#dash) { // the blade is home, and only now the cuts appear
      const from = this.#dash, path = V().subVectors(at, from), r = this.#rand; this.#dash = null;
      for (let i = 0; i < 9; i++) {
        const c = from.clone().addScaledVector(path, 0.12 + 0.7 * r()); c.y += 0.7 + r() * 0.9;
        const q = r() * 3.14, d = side.clone().multiplyScalar(Math.cos(q)).add(V(0, Math.sin(q) * 0.8, 0)).addScaledVector(fwd, r() - 0.5).normalize(), L = 1.3 + r() * 1.5;
        this.#slash(c.clone().addScaledVector(d, -L), c.clone().addScaledVector(d, L), 0.045 + r() * 0.04, 0.4, i * 0.035);
        if (i % 3 === 0) this.#burst(c, 16, 3);
      }
      const m = from.clone().addScaledVector(path, 0.5); U.uShock.value.set(m.x, m.z, 0, 1); this.shake = 0.6; this.#hold = 0.05;
    }
  }

  // Returns how fast time runs right now.
  update(dt, s, camera) {
    for (const e of s.sword.events.splice(0)) this.on(e, s);
    this.#hold -= dt; this.#slow -= dt; this.#sinceInk += dt;
    const coil = s.sword.move === 'coil' ? smooth(0.1, 0.5, s.sword.t) : 0;
    this.dim = lerp(this.dim, coil, 1 - Math.exp(-dt * (coil ? 5 : 16)));
    this.shake *= Math.exp(-dt * 9); this.rush *= Math.exp(-dt * 6); this.ink = Math.max(0, this.ink - dt / 0.09);
    const shock = U.uShock.value; if (shock.w > 0) { shock.z += dt * 13; shock.w = Math.max(0, shock.w - dt * 1.4); }
    const speed = this.#hold > 0 ? 0.06 : this.#slow > 0 ? 0.4 : 1 - this.dim * 0.55, t = dt * Math.max(speed, 0.35);

    // While dashing, light is left where he was.
    if (this.#dash && s.sword.move === 'flash' && s.sword.t > 0.09 && !this.#dash.drawn) {
      this.#dash.drawn = true; const r = this.#rand;
      for (let i = 0; i < 9; i++) { const y = 0.25 + i * 0.17, o = (r() - 0.5) * 0.5; this.#slash(this.#dash.clone().add(V(o, y, o)), s.position.clone().add(V(o, y, o)), 0.02 + r() * 0.035, 0.32 + r() * 0.2, 0, i % 3 === 1 ? 1 : 0); }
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
