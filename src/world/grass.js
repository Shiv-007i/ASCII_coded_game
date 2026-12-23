import * as THREE from 'three';
import { ID, rng, clamp } from '../kit.js';
import { U, COMMON, LIGHTING } from '../surface.js';
import { height, WORLD } from './terrain.js';

function buildClumpGeometry({ gridN, spacing, blades, segments, baseWidth, seed }) {
  const rand = rng(seed);
  const positions = [];
  const bladeData = [];
  const indices = [];

  const halfBase = baseWidth * 0.5;
  let vertOffset = 0;

  for (let b = 0; b < blades; b++) {
    const baseAngle = (b / blades) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const radius = 0.04 + rand() * 0.22;
    const rootX = Math.cos(baseAngle) * radius;
    const rootZ = Math.sin(baseAngle) * radius;
    const theta = baseAngle + (rand() - 0.5) * 0.55;
    // Negative heightMult marks blade 0 as a potential seed-head stem without extra attributes.
    const heightMult = (0.86 + rand() * 0.28) * (b === 0 ? -1 : 1);
    const lean = 0.14 + rand() * 0.18;

    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const taper = 1.0 - Math.pow(t, 1.55) * 0.82;
      const hw = halfBase * taper;

      positions.push(rootX, t, rootZ);
      bladeData.push(-hw, theta, heightMult, lean);

      positions.push(rootX, t, rootZ);
      bladeData.push(hw, theta, heightMult, lean);
    }

    // Tip vertex
    positions.push(rootX, 1.0, rootZ);
    bladeData.push(0.0, theta, heightMult, lean);

    for (let s = 0; s < segments - 1; s++) {
      const row = vertOffset + s * 2;
      indices.push(row, row + 1, row + 3);
      indices.push(row, row + 3, row + 2);
    }
    const lastRow = vertOffset + (segments - 1) * 2;
    const tip = lastRow + 2;
    indices.push(lastRow, lastRow + 1, tip);

    vertOffset += segments * 2 + 1;
  }

  const count = gridN * gridN;
  const order = new Int32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }

  const inst = new Float32Array(count * 4);
  for (let iz = 0; iz < gridN; iz++) {
    for (let ix = 0; ix < gridN; ix++) {
      const dst = order[iz * gridN + ix] * 4;
      inst[dst] = (ix + 0.08 + rand() * 0.84) * spacing;
      inst[dst + 1] = (iz + 0.08 + rand() * 0.84) * spacing;
      inst[dst + 2] = rand();
      inst[dst + 3] = rand();
    }
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aBlade', new THREE.Float32BufferAttribute(bladeData, 4));
  geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
  geo.setIndex(indices);
  geo.instanceCount = count;

  return { geo, count };
}

function createGrassMaterial({ tileSize, isFar }) {
  const worldLit = WORLD.toFixed(1);
  const tileLit = tileSize.toFixed(2);
  const heightScale = isFar ? '1.15' : '1.0';
  const grassId = ID.GRASS.toFixed(1);

  const distFadeCode = isFar
    ? 'float distScale = smoothstep(15.0, 21.0, distHero) * (1.0 - smoothstep(62.0, 72.0, distHero));'
    : 'float distScale = 1.0 - smoothstep(17.0, 22.0, distHero);';

  const trailUniform = isFar ? '' : 'uniform vec4 uTrail[10], uShock;';
  const trailCode = isFar
    ? ''
    : /* glsl */ `
      vec2 push = vec2(0.0);
      float flatAmt = 0.0;
      for (int i = 0; i < 10; i++) {
        vec4 tr = uTrail[i];
        if (tr.w > 0.001) {
          vec2 d = bladeRootXZ - tr.xz;
          float r = length(d);
          float f = smoothstep(0.85, 0.08, r) * tr.w;
          if (f > 0.001) {
            vec2 pdir = r > 0.001 ? d / r : leanDir;
            push += pdir * f;
            flatAmt = max(flatAmt, f);
          }
        }
      }
      // A blow against the ground sends a ring outwards through the field.
      if (uShock.w > 0.0) {
        vec2 d = bladeRootXZ - uShock.xy; float r = length(d), ring = exp(-pow(r - uShock.z, 2.0) * 0.5) * uShock.w * 1.3;
        push += d / max(r, 0.01) * ring; flatAmt = max(flatAmt, min(ring, 1.0) * 0.8);
      }
      float pushLen = length(push);
      if (pushLen > 1.0) push /= pushLen;
      bendVec1 += push * 0.55;
      bendVec2 += push * 1.25;
    `;
  const flattenCode = isFar ? '' : 'spine.y *= 1.0 - 0.42 * flatAmt * smoothstep(0.0, 0.8, t);';
  const seedStemCode = isFar
    ? 'float isSeedStem = 0.0;'
    : 'float isSeedStem = (aBlade.z < 0.0 && fract(aInst.w * 37.13) > 0.945 && roadNear < 0.15) ? 1.0 : 0.0;';

  return new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: COMMON + /* glsl */ `
      uniform sampler2D uMap;
      ${trailUniform}
      attribute vec4 aInst, aBlade;
      varying vec3 vP, vN;
      varying float vT, vGust, vRand, vBow, vSeed;

      void main() {
        // Every tile holds the same clumps, mirrored and shuffled by where the tile stands in the world.
        vec2 tile = vec2(modelMatrix[3].x, modelMatrix[3].z);
        float mixup = hash(floor(tile / ${tileLit} + 0.5) + 3.7);
        vec2 spot = mixup > 0.5 ? aInst.yx : aInst.xy;
        if (fract(mixup * 4.0) > 0.5) spot.x = ${tileLit} - spot.x;
        vec2 clumpXZ = tile + spot;
        vec2 luck = fract(aInst.zw + mixup * vec2(7.13, 3.71));
        float distHero = length(clumpXZ - uHero.xz);

        ${distFadeCode}

        vec2 mapUV = clumpXZ / ${worldLit} + 0.5;
        vec4 m = texture2D(uMap, mapUV);
        float groundY = m.r;
        float density = m.b;

        if (density <= luck.x || density < 0.002 || distScale <= 0.001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // Check road proximity within 1.2 m around the clump to keep roadside grass below 0.6 m.
        float roadOff = 1.2 / ${worldLit};
        float roadNear = max(
          m.g,
          max(
            max(texture2D(uMap, mapUV + vec2(roadOff, 0.0)).g, texture2D(uMap, mapUV - vec2(roadOff, 0.0)).g),
            max(texture2D(uMap, mapUV + vec2(0.0, roadOff)).g, texture2D(uMap, mapUV - vec2(0.0, roadOff)).g)
          )
        );

        float meadow = smoothstep(0.18, 0.84, vnoise(clumpXZ * 0.045) * 0.68 + vnoise(clumpXZ * 0.14 + 5.7) * 0.32);
        float heightMult = abs(aBlade.z);
        float H = mix(0.56, 1.12, meadow * 0.80 + luck.y * 0.20) * heightMult;
        H = mix(H, min(H, 0.56), smoothstep(0.03, 0.40, roadNear));

        ${seedStemCode}
        float lean = aBlade.w;
        if (isSeedStem > 0.5) {
          H *= 1.32 + 0.16 * fract(luck.x * 19.7);
          lean *= 0.45;
        }
        H *= ${heightScale} * distScale;

        float t = position.y;
        float theta = aBlade.y;
        vec2 leanDir = vec2(cos(theta), sin(theta));
        vec2 sideDir = vec2(-leanDir.y, leanDir.x);

        vec2 bladeRootXZ = clumpXZ + position.xz;

        vec2 windDir = normalize(vec2(0.83, 0.55));
        float g = gust(clumpXZ);
        float gClamped = clamp(g, 0.0, 1.0);
        float strongGust = smoothstep(0.45, 0.95, gClamped);

        float clumpPhase = luck.y * 1.35;
        float ripplePhase = dot(clumpXZ, windDir) * 0.9 - uTime * 3.2 + clumpPhase;
        float ripple1 = sin(ripplePhase);
        float ripple2 = sin(ripplePhase - 0.9);
        float rippleAmp = mix(0.025, 0.24, gClamped);

        float flutter = sin(uTime * 6.2 + theta * 3.1 + clumpXZ.x * 2.1 + clumpXZ.y * 1.7) * 0.07 * strongGust;
        vec2 flutterLat = vec2(-windDir.y, windDir.x) * (cos(uTime * 5.4 + theta * 2.7 + clumpXZ.x * 1.9) * 0.045 * strongGust);

        // Gust bows the field from ~12 deg in calm up to ~60 deg at full gust.
        float baseWindAng = mix(0.21, 1.05, gClamped);
        vec2 restVec = leanDir * (lean * mix(0.85, 0.32, gClamped));

        vec2 bendVec1 = windDir * (0.28 * baseWindAng + rippleAmp * 0.55 * ripple1) + restVec * 0.35;
        vec2 bendVec2 = windDir * (baseWindAng + rippleAmp * ripple2 + flutter) + restVec + flutterLat;
        ${trailCode}

        float ang1 = min(length(bendVec1), 1.32);
        float ang2 = min(length(bendVec2), 1.46);
        vec2 dir1 = ang1 > 1e-4 ? bendVec1 / length(bendVec1) : windDir;
        vec2 dir2 = ang2 > 1e-4 ? bendVec2 / length(bendVec2) : windDir;

        vec3 u1 = vec3(dir1.x * sin(ang1), cos(ang1), dir1.y * sin(ang1));
        vec3 u2 = vec3(dir2.x * sin(ang2), cos(ang2), dir2.y * sin(ang2));

        // 3-point Gauss-Legendre arc length of B'(t) = mix(u1, u2, t) preserves blade length.
        float arcLen = (
          5.0 * length(mix(u1, u2, 0.1127017)) +
          8.0 * length(mix(u1, u2, 0.5)) +
          5.0 * length(mix(u1, u2, 0.8872983))
        ) / 18.0;
        float scaleH = H / max(arcLen, 1e-4);

        vec3 spine = ((t - 0.5 * t * t) * u1 + (0.5 * t * t) * u2) * scaleH;
        vec3 tangent = normalize(mix(u1, u2, t));
        ${flattenCode}

        // Widen slightly when seen edge-on without turning blades into billboards.
        vec2 toEye = uEye.xz - clumpXZ;
        float eyeLen = length(toEye);
        vec2 viewXZ = eyeLen > 0.001 ? toEye / eyeLen : vec2(0.0, 1.0);
        vec2 viewRight = vec2(-viewXZ.y, viewXZ.x);
        float edge = pow(1.0 - abs(dot(viewXZ, leanDir)), 2.0);
        float flip = dot(sideDir, viewRight) >= 0.0 ? 1.0 : -1.0;
        vec2 widthAxis = normalize(mix(sideDir, viewRight * flip, edge * 0.65));
        float w = aBlade.x * (1.0 + edge * 0.32);
        if (isSeedStem > 0.5) {
          w *= mix(0.42, 2.75, smoothstep(0.52, 0.75, t));
        }

        vec3 localPos = vec3(
          bladeRootXZ.x + spine.x + widthAxis.x * w,
          groundY + max(0.01 * t, spine.y),
          bladeRootXZ.y + spine.z + widthAxis.y * w
        );

        vec4 worldPos = vec4(localPos, 1.0);

        // Sky-facing normal perpendicular to the bent blade tangent, rounded across its width.
        vec3 upBladeN = vec3(-tangent.x * tangent.y, dot(tangent.xz, tangent.xz), -tangent.z * tangent.y);
        float horLen = length(tangent.xz);
        vec3 skyFaceN = horLen > 0.001 ? upBladeN / horLen : vec3(0.0, 1.0, 0.0);
        skyFaceN = normalize(mix(vec3(0.0, 1.0, 0.0), skyFaceN, smoothstep(0.0, 0.14, horLen)));
        float across = sign(aBlade.x);
        vec3 roundedN = normalize(skyFaceN + vec3(widthAxis.x, 0.0, widthAxis.y) * (across * 0.48));
        vec3 calmN = normalize(mix(roundedN, vec3(0.0, 1.0, 0.0), 0.55));

        vP = worldPos.xyz;
        vN = normalize(calmN);
        vT = t;
        vGust = gClamped;
        vRand = luck.y;
        vBow = clamp(gClamped * 0.72 + max(ripple2, 0.0) * (0.14 + 0.32 * gClamped), 0.0, 1.0);
        vSeed = isSeedStem;

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      varying vec3 vP, vN;
      varying float vT, vGust, vRand, vBow, vSeed;

      void main() {
        if (hides(vP)) discard;

        float pStraw = smoothstep(0.28, 0.74, vnoise(vP.xz * 0.042 + 2.3));
        float pGreen = smoothstep(0.30, 0.75, vnoise(vP.xz * 0.058 + 11.7));
        float pRust = smoothstep(0.66, 0.88, vnoise(vP.xz * 0.068 + 19.1));

        vec3 rootCol = vec3(0.032, 0.042, 0.016);

        vec3 midGreen = vec3(0.13, 0.18, 0.05);
        vec3 midGold = vec3(0.23, 0.21, 0.075);
        vec3 midStraw = vec3(0.27, 0.21, 0.092);
        vec3 midRust = vec3(0.24, 0.11, 0.042);

        vec3 midCol = mix(mix(midGreen, midGold, 0.55), midStraw, pStraw * 0.65);
        midCol = mix(midCol, midGreen * 1.06, pGreen * 0.35);
        midCol = mix(midCol, midRust, pRust * 0.55);

        vec3 tipSage = vec3(0.24, 0.30, 0.09);
        vec3 tipGold = vec3(0.42, 0.33, 0.10);
        vec3 tipStraw = vec3(0.46, 0.34, 0.12);
        vec3 tipRust = vec3(0.36, 0.17, 0.075);

        vec3 tipCol = mix(tipSage, tipGold, 0.45 + 0.55 * pStraw);
        tipCol = mix(tipCol, tipStraw, pStraw * 0.48);
        tipCol = mix(tipCol, tipSage * 0.92, pGreen * 0.35);
        tipCol = mix(tipCol, tipRust, pRust * 0.58);

        vec3 albedo = mix(rootCol, midCol, smoothstep(0.0, 0.48, vT));
        albedo = mix(albedo, tipCol, smoothstep(0.38, 0.96, vT));
        albedo *= mix(0.88, 1.12, vRand);
        albedo *= mix(0.60, 1.0, smoothstep(0.0, 0.34, vT));
        albedo *= 1.0 + vBow * smoothstep(0.25, 1.0, vT) * 0.22;

        float plumeMask = smoothstep(0.50, 0.66, vT);
        if (vSeed > 0.5) {
          vec3 stemCol = vec3(0.22, 0.20, 0.09) * mix(0.55, 1.0, smoothstep(0.0, 0.35, vT));
          vec3 plumeCol = mix(vec3(0.46, 0.41, 0.28), vec3(0.60, 0.54, 0.39), smoothstep(0.62, 0.96, vT));
          albedo = mix(stemCol, plumeCol, plumeMask);
        }

        // Far away the gaps between blades must close: roots stop fading to black and every blade takes the tone of the field,
        // the same tone the ground under it has (see turf in surface.js). Otherwise the pale tips float over dark earth like scratches.
        float far = smoothstep(9., 34., distance(vP, uEye));
        albedo = mix(albedo, turf(vP.xz) * mix(.8, 1.12, smoothstep(0., 1., vT)) * mix(.94, 1.06, vRand), far * .88);

        vec3 N = normalize(mix(vN, vec3(0., 1., 0.), far * .8));
        float through = mix(0.35, 1.15, smoothstep(0.30, 1.0, vT));
        through = mix(through, 2.45, vSeed * plumeMask);
        through *= 1. - far * .75;
        vec3 c = shade(albedo, N, vP, 0.58, through, (0.22 + 0.18 * vSeed * plumeMask) * (1. - far));

        // Soft waxy sun sheen on bowed blades and pale pampas plumes.
        vec3 V = normalize(uEye - vP);
        vec3 Hvec = normalize(uSunDir + V);
        float ndh = max(dot(N, Hvec), 0.0);
        float litEst = smoothstep(0.04, 0.55, dot(c, vec3(0.3, 0.55, 0.15)));
        float sheenMask = smoothstep(0.20, 0.90, vBow) * smoothstep(0.25, 0.92, vT);
        float sheen = pow(ndh, 12.0) * (0.28 * sheenMask + 0.22 * vSeed * plumeMask) * litEst;
        c += uSun * sheen * (1. - far) * mix(vec3(0.75, 0.72, 0.45), vec3(1.0, 0.92, 0.76), max(vT, vSeed * plumeMask));

        // Bright grass keeps its colour instead of burning out.
        c /= 1.0 + dot(c, vec3(0.3, 0.55, 0.15)) * 0.75;
        c = atmosphere(c, vP);

        gl_FragColor = vec4(c, ${grassId});
      }
    `,
  });
}

// The grass is laid in square tiles that follow the player. Tiles outside the view are never drawn,
// and only the tiles around his feet use the finest blades: further out, the text hides the difference.
export function createGrass() {
  const kinds = {
    fine: buildClumpGeometry({ gridN: 20, spacing: 0.37, blades: 8, segments: 4, baseWidth: 0.05, seed: 1337 }),
    plain: buildClumpGeometry({ gridN: 20, spacing: 0.37, blades: 5, segments: 2, baseWidth: 0.075, seed: 1337 }),
    far: buildClumpGeometry({ gridN: 19, spacing: 0.98, blades: 7, segments: 2, baseWidth: 0.085, seed: 7331 }),
  };
  const NEAR = 20 * 0.37, FAR = 19 * 0.98;
  const nearMat = createGrassMaterial({ tileSize: NEAR, isFar: false });
  const farMat = createGrassMaterial({ tileSize: FAR, isFar: true });
  const group = new THREE.Group();
  group.name = 'grass';
  const tiles = [];
  const lay = (n, size, geo, mat) => {
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, 0.5, size / 2), size * 0.71 + 2.5);
    for (let i = 0; i < n * n; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { i: (i % n) - (n - 1) / 2, j: Math.floor(i / n) - (n - 1) / 2, size };
      group.add(mesh); tiles.push(mesh);
    }
  };
  kinds.plain.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(NEAR / 2, 0.5, NEAR / 2), NEAR * 0.71 + 2.5);
  lay(7, NEAR, kinds.fine.geo, nearMat);
  lay(9, FAR, kinds.far.geo, farMat);

  function update(hero) {
    for (const mesh of tiles) {
      const { i, j, size } = mesh.userData;
      const x = (Math.floor(hero.x / size) + i) * size, z = (Math.floor(hero.z / size) + j) * size;
      if (mesh.position.x !== x || mesh.position.z !== z) mesh.position.set(x, height(x + size / 2, z + size / 2), z);
      const d = Math.hypot(x + size / 2 - hero.x, z + size / 2 - hero.z);
      if (size === NEAR) { mesh.visible = d < 22 + size * 0.71; mesh.geometry = (d < 11 ? kinds.fine : kinds.plain).geo; }
      else mesh.visible = d < 72 + size * 0.71 && d > 15 - size * 0.71;
    }
  }
  function setQuality(q) {
    for (const { geo, count } of Object.values(kinds)) geo.instanceCount = Math.round(count * clamp(q, 0, 1));
  }
  return { group, setQuality, update };
}
