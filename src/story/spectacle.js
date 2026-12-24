import * as THREE from 'three';
import { rng } from '../kit.js';
import { COMMON, U } from '../surface.js';

const GLYPHS = '春雪影蓮玄菊大鉄波岩鴉灯鐘名花水火土風月山川夢空心声人手目耳口足石竹米酒茶湯墨筆紙糸布車門戸道橋寺村家父母兄姉弟妹友アイウエオカキクケコ';
const KEYS = ['letters', 'stars', 'rain', 'embers', 'fireflies', 'petals', 'rays'];
const SKY_BLEND = {
  transparent: true, depthTest: true, depthWrite: false, blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};
const OVERLAY = { transparent: true, depthTest: false, depthWrite: false };
const randAttrs = (n, seed, fn) => {
  const r = rng(seed), a = new Float32Array(n * 3), b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) fn(r, a, b, i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(b, 3));
  return g;
};
const makeAtlas = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.font = '42px "Yu Mincho","Hiragino Mincho ProN","Noto Serif JP","MS Mincho",serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff1d6';
  ctx.shadowColor = '#fff1d6'; ctx.shadowBlur = 7;
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 64 + 32, y = ((i / 8) | 0) * 64 + 34;
    ctx.fillText(GLYPHS[i], x, y); ctx.fillText(GLYPHS[i], x, y);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.needsUpdate = true;
  return tex;
};
const makeCards = () => {
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3, cx = Math.cos(a) * 0.45, cz = Math.sin(a) * 0.45, o = i * 4;
    pos.push(-cx, 0, -cz, cx, 0, cz, cx, 1.55, cz, -cx, 1.55, -cz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
};
const drop = (o) => {
  if (!o) return;
  o.parent?.remove(o);
  const parts = o.isGroup ? o.children : [o];
  for (const m of parts) {
    m.geometry?.dispose();
    const u = m.material?.uniforms;
    u?.uAtlas?.value?.dispose?.();
    m.material?.dispose();
  }
};

export class Spectacle {
  letters = 0; stars = 0; rain = 0; embers = 0; fireflies = 0; petals = 0; rays = 0;
  emberAt = new THREE.Vector3();
  rayFrom = U.uSunDir.value.clone();
  #cur = { letters: 0, stars: 0, rain: 0, embers: 0, fireflies: 0, petals: 0, rays: 0 };
  #fx = {};
  #props = new Set();

  constructor(scene, overlay) {
    this.scene = scene;
    this.overlay = overlay;
  }

  #build(k) {
    const m = this.#makers[k]();
    m.frustumCulled = false;
    (k === 'stars' ? this.scene : this.overlay).add(m);
    this.#fx[k] = m;
    return m;
  }

  #makers = {
    letters: () => {
      const geo = randAttrs(1400, 101, (r, p, s, i) => {
        p[i] = r(); p[i + 1] = r(); p[i + 2] = r();
        s[i] = Math.floor(r() * 64); s[i + 1] = r(); s[i + 2] = r();
      });
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY,
        uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uAtlas: { value: makeAtlas() } },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; uniform float uTime, uAmt; uniform vec3 uEye;
          varying float vGlyph, vTurn, vA;
          void main(){
            vec3 box = vec3(40., 22., 40.), p = position * box;
            float sp = .55 + aSeed.y * .7;
            p.y -= uTime * sp;
            p.x += sin(uTime * (.5 + aSeed.z * .6) + aSeed.y * 40.) * 1.1 + uTime * .35;
            p.z += cos(uTime * (.45 + aSeed.y * .5) + aSeed.z * 35.) * .9;
            p = uEye + mod(p - uEye, box) - box * .5;
            vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z;
            float show = smoothstep(aSeed.z * .6, aSeed.z * .6 + .4, uAmt);
            vGlyph = aSeed.x; vTurn = uTime * (aSeed.y - .5) * .9 + aSeed.z * 6.283;
            vA = show * smoothstep(.8, 2.5, d) * smoothstep(23., 11., d) * (.45 + .55 * aSeed.y);
            gl_Position = projectionMatrix * e;
            gl_PointSize = d < .5 ? 0. : clamp((190. + 170. * aSeed.z) / d, 4., 46.);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uAtlas; varying float vGlyph, vTurn, vA;
          void main(){
            if (vA < .004) discard;
            vec2 q = gl_PointCoord - .5; float c = cos(vTurn), s = sin(vTurn);
            q = mat2(c, -s, s, c) * q;
            if (max(abs(q.x), abs(q.y)) > .46) discard;
            vec2 uv = (vec2(mod(vGlyph, 8.), floor(vGlyph / 8.)) + q + .5) / 8.;
            float a = texture2D(uAtlas, uv).a * smoothstep(.5, .28, length(q));
            if (a < .01) discard;
            gl_FragColor = vec4(vec3(1., .88, .67), a * vA * .9);
          }`,
      });
      return new THREE.Points(geo, mat);
    },

    stars: () => {
      const mwN = new THREE.Vector3(0.42, 0.68, -0.60).normalize();
      const mwU = new THREE.Vector3(1, 0, 0).cross(mwN).normalize();
      const mwV = mwN.clone().cross(mwU).normalize();
      const tmp = new THREE.Vector3();
      const geo = randAttrs(1800, 202, (r, p, s, i) => {
        if (i / 3 < 650) {
          const ang = r() * 6.283, b = (r() + r() + r() - 1.5) * 0.24;
          tmp.copy(mwU).multiplyScalar(Math.cos(ang)).addScaledVector(mwV, Math.sin(ang)).addScaledVector(mwN, b).normalize();
        } else {
          const z = r() * 1.15 - 0.15, a = r() * 6.283, q = Math.sqrt(Math.max(0, 1 - z * z));
          tmp.set(Math.cos(a) * q, z, Math.sin(a) * q);
        }
        tmp.multiplyScalar(380).toArray(p, i);
        s[i] = r(); s[i + 1] = r(); s[i + 2] = r();
      });
      const shared = { uTime: { value: 0 }, uAmt: { value: 0 } };
      const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
        ...SKY_BLEND, uniforms: shared,
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; uniform float uTime, uAmt; varying vec3 vCol; varying float vA;
          void main(){
            vec3 d = normalize(position);
            float tw = .72 + .28 * sin(uTime * (1.2 + aSeed.x * 2.8) + aSeed.y * 62.8);
            vA = uAmt * tw * smoothstep(.02, .12, d.y) * (.35 + .65 * pow(aSeed.z, 1.8));
            vCol = mix(vec3(.72, .82, 1.), vec3(1., .91, .76), smoothstep(.62, .95, aSeed.y));
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
            gl_PointSize = mix(1.4, 3.8, pow(aSeed.z, 3.));
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol; varying float vA;
          void main(){
            float r = length(gl_PointCoord - .5) * 2.;
            if (r > 1.) discard;
            gl_FragColor = vec4(vCol * (vA * smoothstep(1., .05, r)), 0.);
          }`,
      }));
      pts.frustumCulled = false;
      const band = new THREE.Mesh(new THREE.SphereGeometry(382, 32, 18), new THREE.ShaderMaterial({
        ...SKY_BLEND, side: THREE.BackSide, uniforms: shared,
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }`,
        fragmentShader: COMMON + /* glsl */ `
          uniform float uAmt; varying vec3 vD;
          void main(){
            float vis = smoothstep(.02, .18, vD.y);
            if (vis < .002) discard;
            float b = dot(vD, normalize(vec3(.42, .68, -.60)));
            float stripe = exp(-b * b * 22.);
            float n = vnoise(vD.xz * 4.5 + vD.y * 3.1) * .6 + vnoise(vD.yz * 9. + vD.x * 7.) * .4;
            float rift = smoothstep(.42, .72, vnoise(vD.xz * 7. + vec2(b * 6., 2.))) * exp(-b * b * 95.);
            float m = stripe * (.38 + .85 * n) * (1. - .6 * rift) * vis * uAmt;
            vec3 col = mix(vec3(.24, .31, .56), vec3(.58, .63, .82), n * stripe);
            gl_FragColor = vec4(col * m * .32, 0.);
          }`,
      }));
      band.frustumCulled = false;
      const grp = new THREE.Group(); grp.add(band, pts); grp.renderOrder = 0;
      return grp;
    },

    rain: () => {
      const n = 1200, r = rng(303), p = new Float32Array(n * 6), s = new Float32Array(n * 6), e = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const x = r(), y = r(), z = r(), a = r(), b = r(), c = r(), k = i * 6;
        p[k] = p[k + 3] = x; p[k + 1] = p[k + 4] = y; p[k + 2] = p[k + 5] = z;
        s[k] = s[k + 3] = a; s[k + 1] = s[k + 4] = b; s[k + 2] = s[k + 5] = c;
        e[i * 2] = 0; e[i * 2 + 1] = 1;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(s, 3));
      geo.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY,
        uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uAmt: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; attribute float aEnd; uniform float uTime, uAmt; uniform vec3 uEye;
          varying float vA;
          void main(){
            vec3 box = vec3(28., 16., 28.), q = position * box;
            float sp = 14. + aSeed.x * 7.;
            q.y -= uTime * sp; q.x -= uTime * sp * .22; q.z -= uTime * sp * .09;
            q = uEye + mod(q - uEye, box) - box * .5;
            q += vec3(-.22, -1., -.09) * aEnd * (.65 + aSeed.y * .55);
            vec4 ev = viewMatrix * vec4(q, 1.); float d = -ev.z;
            vA = uAmt * smoothstep(.6, 2., d) * smoothstep(16., 8., d) * (.22 + .35 * aSeed.z) * mix(.15, 1., aEnd);
            gl_Position = projectionMatrix * ev;
          }`,
        fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(.62, .72, .86, vA); }`,
      });
      return new THREE.LineSegments(geo, mat);
    },

    embers: () => {
      const geo = randAttrs(500, 404, (r, p, s, i) => {
        p[i] = r(); p[i + 1] = r(); p[i + 2] = r();
        s[i] = r(); s[i + 1] = r(); s[i + 2] = r();
      });
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uEmberAt: { value: new THREE.Vector3() } },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; uniform float uTime, uAmt; uniform vec3 uEmberAt;
          varying float vA, vHot;
          void main(){
            float life = fract(uTime * (.13 + aSeed.x * .16) + position.y);
            float rad = (1. + aSeed.z * 11.) * (.35 + life * .9);
            float ang = position.x * 6.283 + uTime * (.4 + aSeed.y * .9) + life * 3.4;
            vec3 p = uEmberAt + vec3(cos(ang) * rad, life * (6. + aSeed.y * 8.) - .5, sin(ang) * rad);
            p.x += sin(uTime * 1.9 + position.z * 31.) * .7 * life;
            p.z += cos(uTime * 1.5 + aSeed.x * 29.) * .7 * life;
            vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z;
            float fl = .65 + .35 * sin(uTime * (8. + aSeed.x * 9.) + position.z * 50.);
            vA = uAmt * smoothstep(0., .08, life) * smoothstep(1., .32, life) * smoothstep(.4, 1.5, d) * fl;
            vHot = (1. - life * .75) * (.5 + .5 * aSeed.z);
            gl_Position = projectionMatrix * e;
            gl_PointSize = d < .3 ? 0. : clamp((24. + 22. * aSeed.y) / d, 1.8, 12.);
          }`,
        fragmentShader: /* glsl */ `
          varying float vA, vHot;
          void main(){
            float r = length(gl_PointCoord - .5) * 2.;
            if (r > 1.) discard;
            vec3 col = mix(vec3(.95, .22, .03), vec3(1., .84, .34), vHot);
            gl_FragColor = vec4(col * 1.4, vA * pow(1. - r, 1.8));
          }`,
      });
      return new THREE.Points(geo, mat);
    },

    fireflies: () => {
      const geo = randAttrs(90, 505, (r, p, s, i) => {
        p[i] = r(); p[i + 1] = r(); p[i + 2] = r();
        s[i] = r(); s[i + 1] = r(); s[i + 2] = r();
      });
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uHero: U.uHero, uAmt: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; uniform float uTime, uAmt; uniform vec3 uEye, uHero;
          varying float vA;
          void main(){
            vec2 box = vec2(26.), xz = position.xz * box + vec2(sin(uTime * (.35 + aSeed.x * .3) + position.y * 20.), cos(uTime * (.3 + aSeed.y * .3) + aSeed.z * 20.)) * 1.4;
            xz = uEye.xz + mod(xz - uEye.xz, box) - box * .5;
            float base = mix(uEye.y - 1.4, uHero.y, smoothstep(35., 18., length(uEye.xz - uHero.xz)));
            float y = base + .3 + position.y * 2.1 + sin(uTime * (.7 + aSeed.z * .6) + aSeed.x * 30.) * .35;
            vec4 e = viewMatrix * vec4(vec3(xz.x, y, xz.y), 1.); float d = -e.z;
            float blink = pow(.5 + .5 * sin(uTime * (.7 + aSeed.y * 1.1) + aSeed.z * 40.), 3.2);
            vA = uAmt * blink * smoothstep(.5, 1.8, d) * smoothstep(14., 7., d);
            gl_Position = projectionMatrix * e;
            gl_PointSize = d < .4 ? 0. : clamp((42. + 30. * aSeed.x) / d, 3., 24.);
          }`,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main(){
            float r = length(gl_PointCoord - .5) * 2.;
            if (r > 1.) discard;
            float g = exp(-r * r * 4.5);
            gl_FragColor = vec4(mix(vec3(1., .72, .2), vec3(1., .96, .62), g) * 1.25, vA * g);
          }`,
      });
      return new THREE.Points(geo, mat);
    },

    petals: () => {
      const geo = randAttrs(1100, 606, (r, p, s, i) => {
        p[i] = r(); p[i + 1] = r(); p[i + 2] = r();
        s[i] = r(); s[i + 1] = r(); s[i + 2] = r();
      });
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY,
        uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uGust: U.uGust, uAmt: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed; uniform float uTime, uGust, uAmt; uniform vec3 uEye;
          varying float vTurn, vTint, vA;
          void main(){
            vec3 box = vec3(26., 14., 26.), p = position * box;
            float w = uTime * (1.8 + aSeed.x * 1.4) + uGust * (.7 + aSeed.y * .5), ph = aSeed.z * 40.;
            p.x += w * 1.45 + sin(uTime * 1.9 + ph) * 1.3;
            p.z += w * .95 + cos(uTime * 1.6 + ph * 1.3) * 1.1;
            p.y -= uTime * (.9 + aSeed.y * .85) + sin(uTime * 1.4 + ph * .7) * .6;
            p = uEye + mod(p - uEye, box) - box * .5;
            vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z;
            vTurn = uTime * (2.2 + aSeed.x * 2.8) + ph; vTint = aSeed.y;
            vA = uAmt * smoothstep(.5, 1.6, d) * smoothstep(14., 7., d);
            gl_Position = projectionMatrix * e;
            gl_PointSize = d < .35 ? 0. : clamp((56. + 34. * aSeed.z) / d, 2.5, 16.);
          }`,
        fragmentShader: /* glsl */ `
          varying float vTurn, vTint, vA;
          void main(){
            if (vA < .004) discard;
            vec2 q = gl_PointCoord - .5; float c = cos(vTurn), s = sin(vTurn);
            q = mat2(c, -s, s, c) * q; q.x *= 1.5 + sin(vTurn * 1.7) * .7;
            float notch = smoothstep(.1, 0., abs(q.x)) * .16;
            float edge = length(q * vec2(1.35, 1.)) - (.46 - notch * step(0., q.y));
            if (edge > 0.) discard;
            vec3 col = mix(vec3(1., .46, .6), vec3(1., .84, .89), vTint) * (.8 + .25 * sin(vTurn));
            gl_FragColor = vec4(col, vA * smoothstep(0., -.08, edge));
          }`,
      });
      return new THREE.Points(geo, mat);
    },

    rays: () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      const mat = new THREE.ShaderMaterial({
        ...OVERLAY, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uRayFrom: { value: new THREE.Vector3(0.25, 0.25, -1).normalize() } },
        vertexShader: /* glsl */ `
          uniform vec3 uRayFrom; varying vec3 vVd, vRd;
          void main(){
            vRd = normalize(mat3(viewMatrix) * normalize(uRayFrom));
            vVd = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.);
            gl_Position = vec4(position.xy, 0., 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uAmt; varying vec3 vVd, vRd;
          void main(){
            vec3 rd = normalize(vRd), vd = normalize(vVd);
            float cs = dot(vd, rd);
            vec3 up = abs(rd.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
            vec3 t = normalize(cross(up, rd)), b = cross(rd, t);
            vec3 perp = vd - rd * cs;
            float ang = atan(dot(perp, b), dot(perp, t));
            float streaks = .62 + .38 * sin(ang * 7. + uTime * .14) * sin(ang * 13. - uTime * .09);
            float glow = (pow(max(cs * .5 + .5, 0.), 4.) * .38 + pow(max(cs, 0.), 9.) * .62) * streaks;
            gl_FragColor = vec4(vec3(1., .72, .38) * (glow * uAmt * .32), 1.);
          }`,
      });
      return new THREE.Mesh(geo, mat);
    },
  };

  update(dt, time, camera) {
    const k = dt > 0 ? 1 - Math.exp(-dt * 3.2) : 0;
    for (const key of KEYS) {
      const target = Math.max(0, Math.min(1, this[key] || 0));
      let v = this.#cur[key];
      v += (target - v) * k;
      if (Math.abs(target - v) < 0.002) v = target;
      this.#cur[key] = v;
      if (v <= 0) { if (this.#fx[key]) this.#fx[key].visible = false; continue; }
      const m = this.#fx[key] ?? this.#build(key);
      m.visible = true;
      const u = (key === 'stars' ? m.children[1] : m).material.uniforms;
      u.uTime.value = time; u.uAmt.value = v;
      u.uEye?.value.copy(camera.position);
      u.uEmberAt?.value.copy(this.emberAt);
      u.uRayFrom?.value.copy(this.rayFrom);
    }
  }

  flames(list) {
    // Every fire is a handful of tongues that always face the camera, each with a rhythm of its own.
    const r = rng(4242); list = list.flatMap(([x, y, z, s = 1]) => Array.from({ length: 6 }, (_, i) => { const a = r() * 6.28, d = i ? 0.55 * s : 0; return [x + Math.cos(a) * d, y - 0.05, z + Math.sin(a) * d, s * (i ? 0.45 + r() * 0.55 : 1.05)]; }));
    const n = list.length, geo = new THREE.PlaneGeometry(1.5, 2.2).translate(0, 1.1, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uPower: { value: 1 } }, side: THREE.DoubleSide,
      vertexShader: COMMON + /* glsl */ `
        uniform float uPower; varying vec2 vUv; varying float vSeed;
        void main(){
          vUv = uv; vec3 at = instanceMatrix[3].xyz; vSeed = hash(at.xz) * 19.7; float size = instanceMatrix[0].x;
          vec3 right = normalize(vec3(viewMatrix[0].x, 0., viewMatrix[2].x));
          vec3 p = at + right * position.x * size + vec3(0., position.y * size * uPower * (.85 + .15 * sin(uTime * 7. + vSeed * 3.)), 0.);
          p.xz += vec2(.83, .55) * uv.y * uv.y * .35 * size;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: COMMON + /* glsl */ `
        varying vec2 vUv; varying float vSeed;
        void main(){
          float u = vUv.x * 2. - 1., v = vUv.y, t = uTime * 1.25;
          float a = vnoise(vec2(u * 1.6 + vSeed, v * 2.2 - t * 2.6)), b = vnoise(vec2(u * 3.7 - vSeed, v * 4.6 - t * 4.4)), c = vnoise(vec2(u * 8. + vSeed * 2., v * 8. - t * 6.));
          u += (a - .5) * .9 * v + (b - .5) * .35 * v; // it licks from side to side
          float body = (1. - v) * .62 * smoothstep(0., .1, v + .04) * (.6 + .8 * a) - abs(u) * .72;
          float h = body + (b - .42) * .5 * v + (c - .5) * .22 * (.3 + v) - smoothstep(.45, 1., v) * .16;
          if (h < .03) discard;
          vec3 col = h < .11 ? vec3(.62, .05, .012) : h < .23 ? vec3(1.15, .22, .02) : h < .37 ? vec3(1.35, .62, .09) : vec3(1.4, 1.12, .62);
          gl_FragColor = vec4(col, 9.);
        }`,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    mesh.count = n; mesh.frustumCulled = false; mesh.visible = n > 0;
    const tmp = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const [x, y, z, sz = 1] = list[i];
      mesh.setMatrixAt(i, tmp.makeScale(sz, sz, sz).setPosition(x, y, z));
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
    const remove = () => { if (!this.#props.delete(remove)) return; this.scene.remove(mesh); geo.dispose(); mat.dispose(); };
    this.#props.add(remove);
    return {
      mesh,
      get power() { return mat.uniforms.uPower.value; },
      set power(v) { const c = Math.max(0, Math.min(1, v)); mat.uniforms.uPower.value = c; mesh.visible = n > 0 && c > 0.001; },
      remove,
    };
  }

  lanternGlow(list) {
    const n = Math.min(list.length, 60), geo = new THREE.LatheGeometry([[0.001, -0.27], [0.1, -0.27], [0.105, -0.235], [0.155, -0.2], [0.188, -0.08], [0.192, 0.04], [0.165, 0.18], [0.11, 0.235], [0.1, 0.27], [0.001, 0.27]].map(([a, b]) => new THREE.Vector2(a, b)), 18);
    const r = rng(707), seeds = new Float32Array(Math.max(1, n)), on = new Float32Array(Math.max(1, n));
    for (let i = 0; i < n; i++) { seeds[i] = r(); on[i] = 1; }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    const onAttr = new THREE.InstancedBufferAttribute(on, 1);
    geo.setAttribute('aOn', onAttr);
    // A name in black ink on every one of them.
    if (!this.names) { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'); x.font = '700 58px "M PLUS 1 Code", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; ['蓮', '玄蔵', '菊', '大悟', '鉄', '波', '八', '巌', '平', '梅', '健', '花', '五郎', '静', '春', '雪'].forEach((n, i) => [...n].forEach((ch, k) => x.fillText(ch, i * 64 + 32, n.length === 1 ? 64 : 34 + k * 60))); this.names = new THREE.CanvasTexture(c); }
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, tNames: { value: this.names } },
      vertexShader: COMMON + /* glsl */ `
        attribute float aSeed, aOn; varying vec2 vUv; varying vec3 vN; varying float vSeed, vOn;
        void main(){
          vUv = uv; vN = normal; vSeed = aSeed; vOn = aOn;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
          w.y += sin(uTime * (.65 + aSeed * .4) + aSeed * 19.) * .18;
          w.xz += vec2(sin(uTime * .4 + aSeed * 13.), cos(uTime * .35 + aSeed * 23.)) * .06;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: COMMON + /* glsl */ `
        uniform sampler2D tNames; varying vec2 vUv; varying vec3 vN; varying float vSeed, vOn;
        void main(){
          float fl = .86 + .14 * sin(uTime * 6.5 + vSeed * 31.) * sin(uTime * 11. + vSeed * 17.);
          float cap = step(.8, abs(vUv.y - .5) * 2.) , frame = 0.;
          float d = abs(vUv.y - .42 - (fl - .86) * .2) * 1.3, side = fract(vUv.x * 2.), rib = smoothstep(.30, .5, abs(fract(vUv.y * 13.) - .5));
          float ink = texture2D(tNames, vec2((floor(vSeed * 15.99) + clamp((side - .5) * 2.1 + .5, .02, .98)) / 16., clamp((vUv.y - .5) * 1.75 + .5, 0., 1.))).a * step(abs(side - .5), .235);
          vec3 core = mix(vec3(1., .36, .08), vec3(1., .92, .62), exp(-d * d * 7.5)) * fl * (1. - rib * .28);
          vec3 paper = mix(vec3(.18, .15, .13), core * 1.05, vOn) * (1. - ink * .88);
          vec3 col = mix(paper, vec3(.06, .04, .03), max(frame, cap));
          gl_FragColor = vec4(col, 9.);
        }`,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    mesh.count = n; mesh.frustumCulled = false; mesh.visible = n > 0;
    const tmp = new THREE.Matrix4();
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, tmp.makeTranslation(list[i][0], list[i][1], list[i][2]));
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
    const remove = () => { if (!this.#props.delete(remove)) return; this.scene.remove(mesh); geo.dispose(); mat.dispose(); };
    this.#props.add(remove);
    return {
      mesh,
      move(i, x, y, z) { if (i < 0 || i >= n) return; mesh.setMatrixAt(i, tmp.makeTranslation(x, y, z)); mesh.instanceMatrix.needsUpdate = true; },
      light(i, lit) { if (i < 0 || i >= n) return; onAttr.setX(i, lit ? 1 : 0); onAttr.needsUpdate = true; },
      remove,
    };
  }

  dispose() {
    for (const k of KEYS) { drop(this.#fx[k]); delete this.#fx[k]; }
    for (const remove of [...this.#props]) remove();
  }
}
