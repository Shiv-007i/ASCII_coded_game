import * as THREE from 'three';
import { rng } from '../kit.js';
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
        gl_Position = projectionMatrix * vec4(rotPos, 1.0); gl_Position.z = gl_Position.w * .99999; // behind everything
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

      float fbm(vec2 p){
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.03 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main(){
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(uSunDir);
        vec3 sunNorm = normalize(uSun + vec3(1e-4));

        float elev = max(d.y, 0.0);
        float sunCos = clamp(dot(d, sunDir), -1.0, 1.0);
        float ang = acos(sunCos);
        float sunProx = pow(clamp(sunCos * 0.5 + 0.5, 1e-5, 1.0), 1.8);

        // Golden-hour gradient: warm peach-gold near sun horizon -> dusty rose -> muted blue overhead & opposite sun
        vec3 peachGold = uFog * vec3(1.25, 1.08, 0.88) + sunNorm * 0.17 + uZenith * 0.22;
        vec3 antiHoriz = mix(uFog * vec3(0.8, 0.76, 0.76), uZenith * 1.32, 0.42);
        vec3 horizCol = mix(antiHoriz, peachGold, sunProx);

        vec3 dustyRose = mix(uFog * vec3(1.05, 0.86, 0.72), uZenith * vec3(1.25, 1.05, 1.05), 0.5)
                       + vec3(0.07, 0.03, 0.02) * (0.4 + 0.6 * sunProx);
        vec3 zenithCol = mix(uZenith * vec3(0.92, 0.98, 1.08), uZenith * vec3(1.12, 1.04, 1.04), sunProx * 0.35);

        float roseBand = smoothstep(0.0, 0.16 + 0.12 * sunProx, elev)
                       * (1.0 - smoothstep(0.18 + 0.14 * sunProx, 0.56 + 0.14 * sunProx, elev));
        float zenithMix = smoothstep(0.03, 0.50 + 0.20 * sunProx, elev);

        vec3 col = mix(horizCol, zenithCol, zenithMix);
        col = mix(col, dustyRose, roseBand * (0.42 + 0.34 * sunProx));
        if (d.y < 0.0) {
          col = mix(col, uFog * 0.72, smoothstep(0.0, -0.15, d.y));
        }

        // Wide soft glow around the sun
        float wideGlow = pow(clamp(sunCos * 0.5 + 0.5, 1e-5, 1.0), 5.0);
        float midGlow = exp(-ang * 5.2);
        float tightGlow = exp(-ang * 24.0);
        col += sunNorm * (wideGlow * 0.20 + midGlow * 0.42 + tightGlow * 0.75);

        // Smooth HDR sun disc (~6x normalized uSun) with slightly softened edge
        float alpha = 0.0;
        float discEdge = 1.0 - smoothstep(uDisc * 0.78, uDisc * 1.06, ang);
        if (discEdge > 0.0) {
          col = mix(col, sunNorm * 6.0, discEdge);
          if (ang <= uDisc * 1.02) alpha = 14.0;
        }

        // Layered soft clouds on a projected plane, thin & long near horizon, drifting with vec2(.83, .55)
        if (d.y > 0.005) {
          vec2 wind = vec2(0.83, 0.55);
          vec2 sunXZ = normalize(sunDir.xz + vec2(1e-5, 0.0));
          float horizonFade = smoothstep(0.005, 0.07, d.y);

          vec2 p1 = d.xz / (d.y + 0.075) - wind * (uTime * 0.012);
          float n1 = fbm(p1 * 0.55 + vec2(2.3, 5.1));
          float n1s = fbm((p1 + sunXZ * 0.22) * 0.55 + vec2(2.3, 5.1));
          float c1 = smoothstep(0.46, 0.76, n1) * horizonFade * (1.0 - smoothstep(0.38, 0.85, d.y) * 0.45);

          vec2 p2 = d.xz / (d.y + 0.14) - wind * (uTime * 0.008);
          float n2 = fbm(p2 * 0.85 + vec2(11.4, 3.7));
          float n2s = fbm((p2 + sunXZ * 0.18) * 0.85 + vec2(11.4, 3.7));
          float c2 = smoothstep(0.50, 0.82, n2) * horizonFade * 0.65;

          float cloudCov = clamp(c1 + c2 * (1.0 - c1 * 0.6), 0.0, 1.0);
          if (cloudCov > 0.001) {
            float edgeLit1 = clamp((n1 - n1s) * 4.5 + 0.42, 0.0, 1.0);
            float edgeLit2 = clamp((n2 - n2s) * 4.0 + 0.48, 0.0, 1.0);
            float edgeLit = mix(edgeLit2, edgeLit1, clamp(c1 / max(cloudCov, 1e-4), 0.0, 1.0));
            float thinEdge = 1.0 - smoothstep(0.15, 0.85, cloudCov);
            float goldAmt = clamp(edgeLit * (0.45 + 0.65 * sunProx) + thinEdge * 0.35 * sunProx, 0.0, 1.0);

            vec3 mauve = mix(uZenith * vec3(1.2, 1.0, 1.05), uFog * vec3(0.72, 0.56, 0.54), 0.45)
                       + vec3(0.04, 0.02, 0.02);
            vec3 brightGold = sunNorm * (1.15 + 1.25 * pow(sunProx, 2.0)) + uFog * 0.55;
            vec3 cloudCol = mix(mauve, brightGold, goldAmt);

            // Thin clouds partly veil the sun disc
            float veil = cloudCov * mix(0.78, 0.52, discEdge);
            col = mix(col, cloudCol, veil);
          }
        }

        // Three mountain ridge layers with aerial perspective, mist at feet, and a Fuji-like peak ~35 deg left of sun
        vec2 xz = normalize(d.xz + vec2(1e-5, 0.0));
        vec2 sXZ = normalize(sunDir.xz + vec2(1e-5, 0.0));
        float c35 = 0.819152;
        float s35 = 0.573576;
        vec2 fujiDir = normalize(vec2(sXZ.x * c35 + sXZ.y * s35, -sXZ.x * s35 + sXZ.y * c35));
        float fujiAng = acos(clamp(dot(xz, fujiDir), -1.0, 1.0));
        float fujiT = clamp(1.0 - fujiAng / 0.21, 0.0, 1.0);
        float fujiSlope = pow(max(fujiT, 1e-5), 2.05) * step(1e-4, fujiT);
        float fujiShape = mix(fujiSlope, 0.955, smoothstep(0.92, 1.0, fujiSlope))
                        - 0.004 * exp(-(fujiAng * fujiAng) / 0.000035);
        float fujiH = 0.012 + 0.152 * max(fujiShape, 0.0);

        float farH = 0.018 + 0.072 * ridgeNoise(xz, 0.7);
        float midH = 0.010 + 0.056 * ridgeNoise(xz, 3.7);
        float nearH = 0.004 + 0.038 * ridgeNoise(xz, 7.9);
        float backH = max(farH, fujiH);

        vec3 hDir = normalize(vec3(xz.x, 0.0, xz.y));
        float hCos = clamp(dot(hDir, sunDir), -1.0, 1.0);
        float hAng = acos(hCos);
        float hProx = pow(clamp(hCos * 0.5 + 0.5, 1e-5, 1.0), 1.8);
        vec3 horizBase = mix(antiHoriz, peachGold, hProx);
        vec3 horizGlowCol = horizBase + sunNorm * (pow(clamp(hCos * 0.5 + 0.5, 1e-5, 1.0), 5.0) * 0.20 + exp(-hAng * 5.2) * 0.36);

        vec3 mtnDark = mix(uZenith * 0.38, vec3(0.10, 0.11, 0.18), 0.35);
        vec3 farCol = mix(mtnDark, horizGlowCol, 0.74);
        vec3 midCol = mix(mtnDark, horizGlowCol, 0.48);
        vec3 nearCol = mix(mtnDark, horizGlowCol, 0.22);

        if (d.y < backH) {
          vec3 ridgeC = farCol;
          if (fujiH > farH + 0.002) {
            float az = atan(xz.y, xz.x);
            float snowJitter = (vnoise(vec2(az * 28.0, d.y * 60.0)) - 0.5) * 0.018;
            float snow = smoothstep(0.108, 0.124, d.y + snowJitter);
            vec2 tang = vec2(-fujiDir.y, fujiDir.x);
            float sunSign = dot(sXZ, tang) >= 0.0 ? 1.0 : -1.0;
            float sunFlank = clamp(dot(xz - fujiDir, tang) * sunSign * 10.0 + 0.5, 0.0, 1.0);
            vec3 snowLit = mix(vec3(0.92, 0.80, 0.74), sunNorm * 1.15, 0.45);
            vec3 snowShad = mix(uZenith * 1.45, vec3(0.54, 0.52, 0.70), 0.5);
            vec3 snowCol = mix(mix(snowShad, snowLit, sunFlank), horizGlowCol, 0.42);
            ridgeC = mix(ridgeC, snowCol, snow);
          }
          float mist = 1.0 - smoothstep(0.0, 0.030, max(d.y, 0.0));
          col = mix(ridgeC, horizGlowCol, mist * 0.68);
          alpha = 15.0;
        }
        if (d.y < midH) {
          float mist = 1.0 - smoothstep(0.0, 0.022, max(d.y, 0.0));
          col = mix(midCol, horizGlowCol, mist * 0.58);
          alpha = 15.0;
        }
        if (d.y < nearH) {
          float mist = 1.0 - smoothstep(0.0, 0.015, max(d.y, 0.0));
          col = mix(nearCol, horizGlowCol, mist * 0.48);
          alpha = 15.0;
        }

        // Tiny hash dither to eliminate gradient banding
        col += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.3) - 1.0) * (1.25 / 255.0);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3; // last, so only the sky that is really seen gets painted
  mesh.frustumCulled = false;
  return mesh;
}

export function createMotes() {
  const petalCount = 260;
  const count = petalCount + 1000;
  const rand = rng(77319);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand() * 40;
    positions[i * 3 + 1] = rand();
    positions[i * 3 + 2] = rand() * 40;

    seeds[i * 3] = i < petalCount ? 0.0 : 1.0; // 0 = petals/leaves, 1 = ash specks
    seeds[i * 3 + 1] = rand();                   // phase
    seeds[i * 3 + 2] = 0.7 + rand() * 0.6;       // speed multiplier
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
          float yRel = mod(position.y * 9.0 + uTime * mix(0.55, -1.25, uWinter) * spd, 9.0); // in winter it is snow, and falls
          worldPos = vec3(xz.x, uHero.y + yRel, xz.y);

          float originDist = length(xz);
          if (uWinter < 0.05 && (originDist < 85.0 || originDist > 150.0)) {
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
        gl_PointSize = vKind < 0.5
          ? clamp(24.0 / max(d, 0.1), 2.5, 8.5)
          : clamp(20.0 / max(d, 0.1), 2.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: COMMON + /* glsl */ `
      varying float vKind, vVis, vSeed;

      void main(){
        if (vVis < 0.01) discard;

        vec3 col;
        if (vKind < 0.5) {
          // Tumbling soft-cornered leaf/petal sprite
          float ang = uTime * (1.8 + vSeed * 2.1) + vSeed * 6.2831;
          float ca = cos(ang);
          float sa = sin(ang);
          vec2 p = gl_PointCoord - 0.5;
          vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
          float squash = 0.28 + 0.72 * abs(cos(uTime * (2.3 + vSeed * 1.9) + vSeed * 12.566));
          rp.y /= squash;

          float tip = mix(1.0, 1.35, abs(rp.x) * 2.2);
          float leafDist = length(vec2(rp.x * 2.4, rp.y * 3.8 * tip));
          if (leafDist > 1.0) discard;

          float tone = fract(vSeed * 13.37);
          vec3 rust = vec3(0.76, 0.27, 0.12);
          vec3 gold = vec3(0.96, 0.68, 0.22);
          vec3 pink = vec3(0.95, 0.70, 0.73);
          col = vSeed < 0.36
            ? mix(rust, gold, tone * 0.28)
            : vSeed < 0.72
              ? mix(gold, rust, tone * 0.22)
              : mix(pink, gold, tone * 0.20);
          col = mix(col, vec3(1.0, 1.05, 1.2), uWinter) * (0.90 + 0.15 * (1.0 - leafDist));
        } else {
          if (length(gl_PointCoord - 0.5) > 0.5) discard;
          col = mix(vec3(0.26, 0.24, 0.22) + uRim * (0.7 + 0.25 * vSeed), vec3(1.0, 1.06, 1.2), uWinter);
        }

        gl_FragColor = vec4(col, 13.0);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

// Petals falling from every sakura: they let go, ride the wind, and lie on the ground for a while.
export function createPetals(trees) {
  const EACH = 80, rand = rng(515), from = [], seed = [], tint = [];
  for (const t of trees) for (let i = 0; i < EACH; i++) {
    const a = rand() * 6.283, r = Math.sqrt(rand()) * 2.9 * t.scale;
    from.push(t.x + Math.cos(a) * r, t.y + (2.6 + rand() * 2.4) * t.scale, t.z + Math.sin(a) * r); seed.push(rand(), rand(), rand()); tint.push(...(t.tint ?? [0, 0, 0]));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(from, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
  geo.setAttribute('aDye', new THREE.Float32BufferAttribute(tint, 3));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: COMMON + /* glsl */ `
      attribute vec3 aSeed, aDye; uniform sampler2D uMap; uniform float uRuin; varying float vTurn, vTint; varying vec3 vDye;
      void main(){
        float life = fract(uTime * (.045 + aSeed.x * .03) + aSeed.y), fall = min(life / .72, 1.), t = fall * (9. + aSeed.z * 5.);
        vec3 p = position; float swing = uTime * (1.1 + aSeed.x) + aSeed.z * 40.;
        p.xz += vec2(.83, .55) * fall * (3. + aSeed.z * 9.) + vec2(sin(swing), cos(swing * .8)) * .45 * fall * (1. - step(1., fall));
        float ground = texture2D(uMap, p.xz / 340. + .5).r + .05;
        p.y = mix(position.y, ground, fall * fall * .35 + fall * .65);
        vec4 e = viewMatrix * vec4(p, 1.); float d = max(-e.z, .1);
        vTurn = fall < 1. ? swing * 1.6 : aSeed.z * 9.; vTint = aSeed.x; vDye = aDye; if (uRuin > .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
        gl_Position = projectionMatrix * e;
        gl_PointSize = d > 70. ? 0. : clamp(62. / d, 1.5, 11.) * smoothstep(1., .93, life) * smoothstep(0., .04, life);
      }`,
    fragmentShader: COMMON + /* glsl */ `
      varying float vTurn, vTint; varying vec3 vDye;
      void main(){
        vec2 q = gl_PointCoord - .5; float c = cos(vTurn), s = sin(vTurn); q = mat2(c, -s, s, c) * q; q.x *= 1.5 + sin(vTurn * 1.7) * .7;
        float notch = smoothstep(.1, 0., abs(q.x)) * .16; // the little cut at the tip of a cherry petal
        if (length(q * vec2(1.35, 1.)) > .46 - notch * step(0., q.y)) discard;
        gl_FragColor = vec4((vDye.r > 0. ? vDye * mix(.85, 1.35, vTint) : mix(vec3(1.05, .5, .62), vec3(1.2, .86, .9), vTint)) * (.75 + .35 * sin(vTurn)) * (.55 + .3 * uSun), 13.);
      }`,
  }));
  points.frustumCulled = false;
  return points;
}
