import * as THREE from 'three';
import { ID, rng, clamp } from '../kit.js';
import { U, COMMON, LIGHTING } from '../surface.js';
import { WORLD } from './terrain.js';

function buildClumpGeometry({ gridN, spacing, blades, segments, baseWidth, seed }) {
  const rand = rng(seed);
  const positions = [];
  const bladeData = [];
  const indices = [];

  const halfBase = baseWidth * 0.5;
  let vertOffset = 0;

  for (let b = 0; b < blades; b++) {
    const baseAngle = (b / blades) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const radius = 0.05 + rand() * 0.24;
    const rootX = Math.cos(baseAngle) * radius;
    const rootZ = Math.sin(baseAngle) * radius;
    const theta = baseAngle + (rand() - 0.5) * 0.5;
    const heightMult = 0.82 + rand() * 0.36;
    const lean = 0.18 + rand() * 0.22;

    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const taper = 1.0 - Math.pow(t, 1.35) * 0.78;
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
  const halfLit = (tileSize * 0.5).toFixed(2);
  const heightScale = isFar ? '1.15' : '1.0';
  const grassId = ID.GRASS.toFixed(1);

  const distFadeCode = isFar
    ? 'float distScale = smoothstep(15.0, 21.0, distHero) * (1.0 - smoothstep(62.0, 72.0, distHero));'
    : 'float distScale = 1.0 - smoothstep(17.0, 22.0, distHero);';

  const trailUniform = isFar ? '' : 'uniform vec4 uTrail[10];';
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
      float pushLen = length(push);
      if (pushLen > 1.0) push /= pushLen;
      dispXZ += push * (H * 0.82 * t * t);
    `;
  const flattenCode = isFar ? '' : 'y *= 1.0 - 0.76 * flatAmt * smoothstep(0.0, 0.8, t);';

  return new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: COMMON + /* glsl */ `
      uniform sampler2D uMap;
      ${trailUniform}
      attribute vec4 aInst, aBlade;
      varying vec3 vP, vN;
      varying float vT, vGust, vRand;

      void main() {
        vec2 rel = mod(aInst.xy - uHero.xz + ${halfLit}, ${tileLit}) - ${halfLit};
        vec2 clumpXZ = uHero.xz + rel;
        float distHero = length(clumpXZ - uHero.xz);

        ${distFadeCode}

        vec2 mapUV = clumpXZ / ${worldLit} + 0.5;
        vec4 m = texture2D(uMap, mapUV);
        float groundY = m.r;
        float density = m.b;

        if (density <= aInst.z || density < 0.002 || distScale <= 0.001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float meadow = smoothstep(0.2, 0.82, vnoise(clumpXZ * 0.045) * 0.7 + vnoise(clumpXZ * 0.14 + 5.7) * 0.3);
        float H = mix(0.42, 0.95, meadow * 0.82 + aInst.w * 0.18) * aBlade.z * ${heightScale} * distScale;

        float t = position.y;
        float theta = aBlade.y;
        vec2 leanDir = vec2(cos(theta), sin(theta));
        vec2 sideDir = vec2(-leanDir.y, leanDir.x);

        vec2 bladeRootXZ = clumpXZ + position.xz;

        float g = gust(clumpXZ);
        float windBend = min(g * H * H * 0.6, 0.55 * H) * (t * t);
        float sway = sin(uTime * 1.35 + clumpXZ.x * 0.7 + clumpXZ.y * 0.5 + theta) * 0.035 * (0.35 + g * 0.65);

        vec2 dispXZ = leanDir * (aBlade.w * H * t * t) + vec2(0.83, 0.55) * (windBend + sway * t * t);
        ${trailCode}

        float horiz = length(dispXZ);
        float y = max(0.015 * t, H * t - 0.45 * horiz * horiz / max(H, 0.1));
        ${flattenCode}

        // Widen slightly when seen edge-on without turning blades into billboards.
        vec2 toEye = uEye.xz - clumpXZ;
        float eyeLen = length(toEye);
        vec2 viewXZ = eyeLen > 0.001 ? toEye / eyeLen : vec2(0.0, 1.0);
        vec2 viewRight = vec2(-viewXZ.y, viewXZ.x);
        float edge = pow(1.0 - abs(dot(viewXZ, leanDir)), 2.0);
        float flip = dot(sideDir, viewRight) >= 0.0 ? 1.0 : -1.0;
        vec2 widthAxis = normalize(mix(sideDir, viewRight * flip, edge * 0.65));
        float w = aBlade.x * (1.0 + edge * 0.35);

        vec3 localPos = vec3(
          bladeRootXZ.x + dispXZ.x + widthAxis.x * w,
          groundY + y,
          bladeRootXZ.y + dispXZ.y + widthAxis.y * w
        );

        vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
        vec3 rawN = normalize(vec3(leanDir.x, 0.35, leanDir.y));
        vec3 calmN = normalize(mix(rawN, vec3(0.0, 1.0, 0.0), 0.84));

        vP = worldPos.xyz;
        vN = normalize(mat3(modelMatrix) * calmN);
        vT = t;
        vGust = g;
        vRand = aInst.w;

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      varying vec3 vP, vN;
      varying float vT, vGust, vRand;

      void main() {
        if (hides(vP)) discard;

        float p1 = smoothstep(0.28, 0.72, vnoise(vP.xz * 0.055 + 2.3));
        float p2 = smoothstep(0.62, 0.86, vnoise(vP.xz * 0.075 + 19.1));

        vec3 rootCol = vec3(0.05, 0.055, 0.02);
        vec3 tipOlive = vec3(0.18, 0.27, 0.06);
        vec3 tipGold = vec3(0.42, 0.36, 0.12);
        vec3 tipRust = vec3(0.38, 0.16, 0.05);

        vec3 tipCol = mix(tipOlive, tipGold, p1);
        tipCol = mix(tipCol, tipRust, p2 * 0.65);
        tipCol *= mix(0.9, 1.1, vRand);

        vec3 albedo = mix(rootCol, tipCol, smoothstep(0.0, 0.9, vT));
        albedo *= 1.0 + clamp(vGust, 0.0, 1.0) * smoothstep(0.3, 1.0, vT) * 0.45;

        vec3 N = normalize(vN);
        vec3 c = shade(albedo, N, vP, 0.6, 0.85, 0.25);
        c = atmosphere(c, vP);

        gl_FragColor = vec4(c, ${grassId});
      }
    `,
  });
}

export function createGrass() {
  const nearCfg = { gridN: 124, spacing: 0.37, blades: 6, segments: 3, baseWidth: 0.075, seed: 1337 };
  const farCfg = { gridN: 150, spacing: 0.98, blades: 3, segments: 2, baseWidth: 0.2, seed: 7331 };

  const near = buildClumpGeometry(nearCfg);
  const far = buildClumpGeometry(farCfg);

  const nearMat = createGrassMaterial({ tileSize: nearCfg.gridN * nearCfg.spacing, isFar: false });
  const farMat = createGrassMaterial({ tileSize: farCfg.gridN * farCfg.spacing, isFar: true });

  const nearMesh = new THREE.Mesh(near.geo, nearMat);
  nearMesh.frustumCulled = false;
  nearMesh.name = 'grassNear';

  const farMesh = new THREE.Mesh(far.geo, farMat);
  farMesh.frustumCulled = false;
  farMesh.name = 'grassFar';

  const group = new THREE.Group();
  group.name = 'grass';
  group.add(nearMesh, farMesh);

  function setQuality(q) {
    const k = clamp(q, 0, 1);
    near.geo.instanceCount = Math.round(near.count * k);
    far.geo.instanceCount = Math.round(far.count * k);
  }

  return { group, setQuality };
}
