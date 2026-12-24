import * as THREE from 'three';
import { ID } from '../kit.js';
import { U, COMMON, LIGHTING } from '../surface.js';
import { WORLD, height, road, grassDensity, emptiness, STREET } from './terrain.js';

const MAP_SIZE = 384;
const GRID_SEGS = 220;

function bakeWorldMap() {
  const data = new Uint16Array(MAP_SIZE * MAP_SIZE * 4);
  for (let iz = 0; iz < MAP_SIZE; iz++) {
    const v = (iz + 0.5) / MAP_SIZE;
    const z = (v - 0.5) * WORLD;
    for (let ix = 0; ix < MAP_SIZE; ix++) {
      const u = (ix + 0.5) / MAP_SIZE;
      const x = (u - 0.5) * WORLD;
      const idx = (iz * MAP_SIZE + ix) * 4;
      data[idx] = THREE.DataUtils.toHalfFloat(height(x, z));
      data[idx + 1] = THREE.DataUtils.toHalfFloat(road(x, z));
      data[idx + 2] = THREE.DataUtils.toHalfFloat(grassDensity(x, z));
      data[idx + 3] = THREE.DataUtils.toHalfFloat(emptiness(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, MAP_SIZE, MAP_SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createGround() {
  U.uMap.value = bakeWorldMap();

  const geo = new THREE.PlaneGeometry(WORLD, WORLD, GRID_SEGS, GRID_SEGS);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const eps = 0.6;
  const n = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, height(x, z));

    const hx = height(x + eps, z) - height(x - eps, z);
    const hz = height(x, z + eps) - height(x, z - eps);
    n.set(-hx, 2 * eps, -hz).normalize();
    norm.setXYZ(i, n.x, n.y, n.z);
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const worldLit = WORLD.toFixed(1);
  const groundId = ID.GROUND.toFixed(1);
  const roadId = ID.ROAD.toFixed(1);

  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: COMMON + /* glsl */ `
      varying vec3 vP, vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vP, vN;

      void main() {
        vec2 uv = vP.xz / ${worldLit} + 0.5;
        vec4 m = texture2D(uMap, uv);
        float rd = m.g;
        float density = m.b;
        float empty = m.a * (1. - uWinter);
        float id = rd > 0.5 ? ${roadId} : ${groundId};

        float camDist = distance(vP, uEye);
        float nearDetail = 1.0 - smoothstep(4.0, 18.0, camDist);

        // Rotated coordinates avoid grid-aligned noise repetition across octaves.
        vec2 pRot = vec2(vP.x * 0.8 - vP.z * 0.6, vP.x * 0.6 + vP.z * 0.8);
        float nMacro = vnoise(vP.xz * 0.055);
        float nMid = vnoise(pRot * 0.24 + 17.3);
        float nFine = vnoise(vP.xz * 2.8 + 7.1) * 0.55 + vnoise(pRot * 7.5 + 23.4) * 0.45;
        float nMicro = vnoise(pRot * 19.0 + 41.2);

        // Soft dirt base with calm multi-scale soil variation.
        vec3 dirt = vec3(0.095, 0.078, 0.044) * mix(0.84, 1.16, nMacro * 0.6 + nMid * 0.4);
        dirt += vec3(0.012, 0.008, -0.002) * (nMid - 0.5);
        dirt *= mix(1.0, 0.86 + 0.28 * nFine, 0.35 + 0.55 * nearDetail);
        dirt *= 1.0 + (nMicro - 0.5) * 0.14 * nearDetail;

        // Short-grass tint where density is high so gaps between blades read as green-gold turf.
        float mossPatch = smoothstep(0.25, 0.78, vnoise(vP.xz * 0.065 + 4.1));
        vec3 shortGrass = mix(vec3(0.072, 0.088, 0.030), vec3(0.135, 0.128, 0.046), mossPatch);
        shortGrass *= mix(0.88, 1.12, nMacro * 0.45 + nFine * 0.55 * nearDetail);
        shortGrass *= 1.0 + (nMicro - 0.5) * 0.16 * nearDetail;

        float turfMask = smoothstep(0.12, 0.72, density) * (1.0 - smoothstep(0.05, 0.55, rd));
        vec3 earth = mix(dirt, shortGrass, turfMask * 0.82);

        // Far off, the ground is the grass: see grass.js.
        float afar = smoothstep(9.0, 34.0, camDist);
        earth = mix(earth, turf(vP.xz) * 0.95, afar * 0.92 * smoothstep(0.02, 0.4, density) * (1.0 - smoothstep(0.05, 0.55, rd)));

        // Worn road verge: trodden soil transition along the road borders.
        float verge = smoothstep(0.02, 0.42, rd) * (1.0 - smoothstep(0.45, 0.92, rd));
        earth = mix(earth, earth * 0.74 + vec3(0.018, 0.013, 0.006), verge * 0.75);

        // Symmetric cross-road asymmetry traces subtle parallel cart ruts along curves.
        float d = 1.2 / ${worldLit};
        float ax = texture2D(uMap, uv + vec2(d, 0.0)).g - texture2D(uMap, uv - vec2(d, 0.0)).g;
        float az = texture2D(uMap, uv + vec2(0.0, d)).g - texture2D(uMap, uv - vec2(0.0, d)).g;
        float asym = length(vec2(ax, az));
        float rutBand = smoothstep(0.16, 0.54, asym) * smoothstep(0.96, 0.56, asym);
        float rut = rutBand * smoothstep(0.72, 0.98, rd) * mix(0.45, 1.0, vnoise(vP.xz * 0.22 + 5.1));

        // Packed-earth road with worn edges and fine grit up close.
        vec3 roadCol = vec3(0.34, 0.25, 0.16) * mix(0.88, 1.12, nMacro * 0.55 + nMid * 0.45);
        roadCol *= 1.0 - 0.15 * rut;
        roadCol *= 1.0 + (nFine - 0.5) * 0.14 * (0.35 + 0.65 * nearDetail) + (nMicro - 0.5) * 0.12 * nearDetail;

        float rdNoised = clamp(rd + (nMid - 0.5) * 0.15 + (nFine - 0.5) * 0.12 * nearDetail, 0.0, 1.0);
        float roadMix = smoothstep(0.18, 0.80, rdNoised);
        vec3 albedo = mix(earth, roadCol, roadMix);

        // Small stones along worn edges, dirt clearings, and sparse gravel patches.
        vec2 stoneP = vP.xz * 3.1;
        vec2 stoneCell = floor(stoneP);
        vec2 stoneF = fract(stoneP);
        float stonePatch = smoothstep(0.46, 0.78, vnoise(vP.xz * 0.36 + 31.7));
        float stoneZone = clamp(verge * 0.95 + rd * 0.45 * stonePatch + (1.0 - turfMask) * 0.35 * stonePatch, 0.0, 1.0);
        float stoneKeep = step(0.75, hash(stoneCell + 3.1)) * step(0.18, stoneZone);
        vec2 stoneCenter = vec2(0.24 + 0.52 * hash(stoneCell + 1.3), 0.24 + 0.52 * hash(stoneCell + 7.9));
        float stoneRad = 0.07 + 0.07 * hash(stoneCell + 11.4);
        float stoneDist = length(stoneF - stoneCenter);
        float stoneMask = stoneKeep * smoothstep(stoneRad, stoneRad * 0.52, stoneDist) * nearDetail;
        vec3 stoneCol = mix(vec3(0.24, 0.21, 0.18), vec3(0.35, 0.30, 0.24), hash(stoneCell + 19.7));
        albedo = mix(albedo, stoneCol, stoneMask * 0.82);

        // The village street: pale slabs laid in uneven rows, worn smooth in the middle, petals in the joints.
        float mid = abs(vP.x - ${STREET.x.toFixed(1)}), paved = smoothstep(4.0, 3.7, mid + (nMid - .5) * .25) * smoothstep(${(STREET.from - 2).toFixed(1)}, ${STREET.from.toFixed(1)}, vP.z + nFine) * smoothstep(${(STREET.to + 4).toFixed(1)}, ${(STREET.to + 2.5).toFixed(1)}, vP.z + nFine);
        if (paved > .001) {
          float line = floor(vP.z / 1.12), across = vP.x + hash(vec2(line, 3.)) * 2.1, wide = 1.3 + .5 * hash(vec2(line, 9.)); vec2 cell = vec2(floor(across / wide), line), f = vec2(fract(across / wide) * wide, fract(vP.z / 1.12) * 1.12);
          float rimS = min(min(f.x, wide - f.x), min(f.y, 1.12 - f.y)), joint = smoothstep(.015, .06, rimS + (nMicro - .5) * .03), edgeS = smoothstep(3.35, 3.42, mid);
          vec3 slab = mix(vec3(.30, .265, .285), vec3(.43, .37, .36), hash(cell + 2.7)) * (.86 + .22 * nFine) * (1. + .12 * smoothstep(2.4, .4, mid)); slab = mix(slab, vec3(.23, .205, .235), edgeS);
          slab *= mix(1., .42 + .58 * joint, 1. - smoothstep(16., 46., camDist)); slab = mix(slab, vec3(.62, .34, .40), (1. - joint) * nearDetail * step(.55, hash(floor(vP.xz * 9.))) * .8);
          albedo = mix(albedo, slab, paved); }

        // Fallen leaves as sparse small warm specks fading cleanly with distance.
        vec2 leafP = pRot * 4.2 + 5.3;
        vec2 leafCell = floor(leafP);
        vec2 leafF = fract(leafP);
        float leafDrift = smoothstep(0.38, 0.82, vnoise(vP.xz * 0.11 + 29.3));
        float leafKeep = step(0.87, hash(leafCell + 13.7)) * step(0.2, leafDrift);
        vec2 leafCenter = vec2(0.22 + 0.56 * hash(leafCell + 2.7), 0.22 + 0.56 * hash(leafCell + 9.1));
        float leafAng = hash(leafCell + 17.3) * 6.283;
        float ca = cos(leafAng);
        float sa = sin(leafAng);
        vec2 dl = leafF - leafCenter;
        dl = vec2(dl.x * ca - dl.y * sa, dl.x * sa + dl.y * ca);
        dl.x *= 1.65;
        float leafRad = 0.065 + 0.035 * hash(leafCell + 23.1);
        float leafMask = leafKeep * smoothstep(leafRad, leafRad * 0.45, length(dl)) * nearDetail;
        vec3 leafCol = mix(vec3(0.34, 0.14, 0.05), vec3(0.44, 0.27, 0.08), hash(leafCell + 5.1));
        albedo = mix(albedo, leafCol, leafMask * 0.85);

        albedo = mix(albedo, vec3(.70, .76, .90) * (.9 + .16 * nMid), uWinter * smoothstep(.95, .35, roadMix * (.55 + .45 * nFine)));
        vec3 N = normalize(vN);
        vec3 c = shade(albedo, normalize(mix(N, vec3(0.0, 1.0, 0.0), afar * 0.7)), vP, mix(0.1, 0.58, afar * smoothstep(0.02, 0.4, density)), 0.0, 0.0);
        c = atmosphere(c, vP);

        float islands = vnoise(vP.xz * 0.09) * 0.65 + vnoise(vP.xz * 0.35 + 12.4) * 0.35;
        float specks = vnoise(vP.xz * 1.15 + 3.7);
        float field = mix(islands, max(islands, specks * 0.85), smoothstep(0.45, 0.85, empty));
        float mask = smoothstep(empty * 1.18 - 0.22, empty * 1.18 - 0.02, field)
                   * (1.0 - smoothstep(0.95, 1.0, empty));
        c = mix(mix(uVoid, uFog, .75 * smoothstep(25., 120., distance(vP, uEye))), c, mask);

        gl_FragColor = vec4(c, id);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  return mesh;
}
