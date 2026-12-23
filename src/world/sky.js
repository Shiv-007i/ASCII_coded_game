import * as THREE from 'three';
import { ID, rng } from '../kit.js';
import { U, COMMON } from '../surface.js';

export function createSky() {
  const geo = new THREE.SphereGeometry(400, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec3 rotPos = mat3(viewMatrix) * position;
        gl_Position = projectionMatrix * vec4(rotPos, 1.0);
      }
    `,
    fragmentShader: COMMON + /* glsl */ `
      uniform vec3 uZenith;
      uniform float uDisc;
      varying vec3 vDir;

      float ridgeNoise(vec2 xz, float seed){
        float a = vnoise(xz * 2.6 + seed);
        float b = vnoise(xz * 5.8 + seed * 1.7 + 4.2);
        float c = vnoise(xz * 12.5 + seed * 2.3 + 9.1);
        float d = vnoise(xz * 25.0 + seed * 3.1 + 15.7);
        return smoothstep(0.18, 0.85, a * 0.52 + b * 0.28 + c * 0.13 + d * 0.07);
      }

      void main(){
        vec3 d = normalize(vDir);

        // Vertical sky gradient from uFog at horizon to uZenith by ~35 degrees up
        float grad = smoothstep(0.0, 0.5736, max(d.y, 0.0));
        vec3 col = mix(uFog, uZenith, grad);
        float alpha = 0.0;

        // Two or three long thin horizontal cloud bands made with stretched vnoise
        if (d.y > 0.01 && d.y < 0.5) {
          float w1 = (vnoise(vec2(d.x * 2.0 + uTime * 0.012, d.z * 2.0 + 3.1)) - 0.5) * 0.025;
          float t1 = (d.y - 0.11 - w1) / 0.020;
          float b1 = exp(-t1 * t1)
                   * smoothstep(0.42, 0.78, vnoise(vec2(d.x * 2.4 + uTime * 0.016, d.z * 2.4 + d.y * 24.0)));

          float w2 = (vnoise(vec2(d.z * 2.2 - uTime * 0.010, d.x * 2.2 + 7.4)) - 0.5) * 0.022;
          float t2 = (d.y - 0.22 - w2) / 0.017;
          float b2 = exp(-t2 * t2)
                   * smoothstep(0.45, 0.80, vnoise(vec2(d.z * 2.8 - uTime * 0.013, d.x * 2.8 + d.y * 28.0 + 11.0)));

          float t3 = (d.y - 0.34) / 0.014;
          float b3 = exp(-t3 * t3)
                   * smoothstep(0.48, 0.82, vnoise(vec2((d.x + d.z) * 2.2 + uTime * 0.009, (d.x - d.z) * 2.2 + d.y * 30.0 + 21.0)));

          float clouds = clamp(b1 + b2 + b3 * 0.8, 0.0, 1.0);
          col += clouds * (col * 0.20 + uFog * 0.08);
        }

        // Soft warm glow around sun/moon falling off over ~25 degrees
        vec3 sunDir = normalize(uSunDir);
        float ang = acos(clamp(dot(d, sunDir), -1.0, 1.0));
        float g = clamp(1.0 - ang / 0.4363, 0.0, 1.0);
        float glow = g * g * sqrt(g);
        vec3 sunNorm = normalize(uSun + vec3(1e-4));
        col += sunNorm * glow * 0.30;

        // Sun disc
        if (ang <= uDisc) {
          float edge = 1.0 - smoothstep(max(uDisc - 0.003, 0.0), uDisc, ang);
          col = mix(col, sunNorm * 2.2, edge);
          alpha = 14.0;
        }

        // Two layers of distant mountain ridges wrapping seamlessly around the horizon
        vec2 xz = normalize(d.xz + vec2(1e-5, 0.0));
        float farH = 0.015 + 0.107 * ridgeNoise(xz, 1.3);
        float nearH = 0.006 + 0.064 * ridgeNoise(xz, 7.9);

        float dayAmt = smoothstep(0.35, 0.75, dot(uFog, vec3(0.299, 0.587, 0.114)));
        vec3 farCol = mix(mix(uFog, uZenith, 0.55), uFog * vec3(0.76, 0.81, 0.89), dayAmt);
        vec3 nearCol = mix(mix(uFog, uZenith, 0.85), uFog * vec3(0.64, 0.69, 0.77), dayAmt);

        if (d.y < farH) {
          col = farCol;
          alpha = 15.0;
        }
        if (d.y < nearH) {
          col = nearCol;
          alpha = 15.0;
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

export function createMotes() {
  const count = 1900;
  const rand = rng(77319);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand() * 40;
    positions[i * 3 + 1] = rand();
    positions[i * 3 + 2] = rand() * 40;

    seeds[i * 3] = i < 900 ? 0.0 : 1.0; // 0 = petals/leaves, 1 = ash specks
    seeds[i * 3 + 1] = rand();          // phase
    seeds[i * 3 + 2] = 0.7 + rand() * 0.6; // speed multiplier
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    depthWrite: false,
    vertexShader: COMMON + /* glsl */ `
      attribute vec3 aSeed;
      varying float vKind, vVis, vSeed;

      void main(){
        vKind = aSeed.x;
        float phase = aSeed.y;
        float spd = aSeed.z;
        vSeed = phase;

        vec2 windDir = vec2(0.83, 0.55);
        vec3 worldPos;
        vVis = 1.0;

        if (vKind < 0.5) {
          // Petals and leaves drifting on the wind in a 40 m box wrapping around uHero
          vec2 drift = windDir * (uGust * (1.1 + 0.5 * spd) + uTime * 0.35 * spd)
                     + vec2(sin(uTime * 1.4 + phase * 6.283), cos(uTime * 1.1 + phase * 6.283)) * 0.85;
          vec2 xz = uHero.xz + mod(position.xz + drift - uHero.xz + 20.0, 40.0) - 20.0;
          float yBase = uHero.y - 1.5;
          float y = yBase + mod(position.y * 12.0 - uTime * 0.45 * spd - yBase, 12.0);
          worldPos = vec3(xz.x, y, xz.y);
        } else {
          // Ash-like specks rising slowly from ground only where 85 <= dist(origin) <= 150
          vec2 drift = windDir * (uGust * 0.35)
                     + vec2(sin(uTime * 0.7 + phase * 6.283), cos(uTime * 0.6 + phase * 6.283)) * 0.55;
          vec2 xz = uHero.xz + mod(position.xz + drift - uHero.xz + 20.0, 40.0) - 20.0;
          float yRel = mod(position.y * 9.0 + uTime * 0.55 * spd, 9.0);
          worldPos = vec3(xz.x, uHero.y + yRel, xz.y);

          float originDist = length(xz);
          if (originDist < 85.0 || originDist > 150.0) {
            vVis = 0.0;
          }
        }

        if (vVis < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        vec4 mv = viewMatrix * vec4(worldPos, 1.0);
        float d = length(mv.xyz);
        gl_PointSize = clamp(20.0 / max(d, 0.1), 2.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: COMMON + /* glsl */ `
      varying float vKind, vVis, vSeed;

      void main(){
        if (vVis < 0.01) discard;
        if (length(gl_PointCoord - 0.5) > 0.5) discard;

        vec3 col = vKind < 0.5
          ? vec3(0.95, 0.62, 0.4)
          : vec3(0.26, 0.24, 0.22) + uRim * (0.7 + 0.25 * vSeed);

        gl_FragColor = vec4(col, 13.0);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

// Long pale strokes that ride the wind, so you can see where it is going.
export function createWindLines() {
  const LINES = 16, STEPS = 40, rand = rng(4242), pos = [], seed = [], index = [];
  for (let l = 0; l < LINES; l++) {
    const s = [rand() * 60, rand() * 60, rand(), rand()];
    for (let i = 0; i <= STEPS; i++) for (const side of [-1, 1]) { pos.push(i / STEPS, side, 0); seed.push(...s); }
    for (let i = 0; i < STEPS; i++) { const a = (l * (STEPS + 1) + i) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  geo.setIndex(index);
  const lines = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: COMMON + /* glsl */ `
      attribute vec4 aSeed;
      uniform sampler2D uMap;
      vec3 path(float s, vec2 base, float n){
        vec2 xz = base + vec2(.83, .55) * s * 9.;
        float curl = smoothstep(.45, .7, s) * step(.5, aSeed.w);
        xz += vec2(-.55, .83) * (sin(s * 5. + n * 9.) * .5 + sin(curl * 6.283) * .9);
        float y = texture2D(uMap, xz / 340. + .5).r + 1. + aSeed.z * 3.2 + sin(s * 7. + n * 20.) * .3 + (1. - cos(curl * 6.283)) * .55;
        return vec3(xz.x, y, xz.y);
      }
      void main(){
        float life = uTime * (.16 + aSeed.w * .07) + aSeed.z * 7., n = floor(life), t = fract(life);
        vec2 home = aSeed.xy + vec2(hash(vec2(n, aSeed.z)), hash(vec2(aSeed.w, n))) * 60.;
        vec2 base = uHero.xz + mod(home - uHero.xz + 30., 60.) - 30.;
        float head = t * 1.7, s = head - (1. - position.x) * .6;
        vec3 a = path(s, base, aSeed.w), b = path(s + .02, base, aSeed.w);
        vec3 side = normalize(cross(b - a, uEye - a) + vec3(1e-5));
        float width = .035 * sin(position.x * 3.1416) * smoothstep(0., .15, t) * smoothstep(1., .7, t) * (.35 + uWind);
        gl_Position = projectionMatrix * viewMatrix * vec4(a + side * position.y * width, 1.);
      }`,
    fragmentShader: 'void main(){ gl_FragColor = vec4(1.5, 1.25, .95, ' + ID.WIND.toFixed(1) + '); }',
  }));
  lines.frustumCulled = false;
  return lines;
}
