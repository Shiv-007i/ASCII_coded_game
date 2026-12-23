import * as THREE from 'three';
import { ID } from '../kit.js';
import { U, COMMON, LIGHTING } from '../surface.js';
import { WORLD, height, road, grassDensity, emptiness } from './terrain.js';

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
        float empty = m.a;
        float id = rd > 0.5 ? ${roadId} : ${groundId};

        float nSlow = vnoise(vP.xz * 0.055);
        float nMid = vnoise(vP.xz * 0.24 + 17.3);
        float nMix = nSlow * 0.65 + nMid * 0.35;

        vec3 earth = vec3(0.085, 0.07, 0.035) * mix(0.76, 1.24, nMix);
        earth += vec3(0.014, 0.008, -0.004) * (nMid - 0.5);

        float verge = smoothstep(0.0, 0.45, rd) * (1.0 - smoothstep(0.45, 0.9, rd));
        earth *= 1.0 - 0.32 * verge;

        // Symmetric cross-road asymmetry traces subtle parallel cart ruts along curves.
        float d = 1.2 / ${worldLit};
        float ax = texture2D(uMap, uv + vec2(d, 0.0)).g - texture2D(uMap, uv - vec2(d, 0.0)).g;
        float az = texture2D(uMap, uv + vec2(0.0, d)).g - texture2D(uMap, uv - vec2(0.0, d)).g;
        float asym = length(vec2(ax, az));
        float rutBand = smoothstep(0.16, 0.54, asym) * smoothstep(0.96, 0.56, asym);
        float rut = rutBand * smoothstep(0.72, 0.98, rd) * mix(0.45, 1.0, vnoise(vP.xz * 0.22 + 5.1));

        float pebPatch = smoothstep(0.62, 0.80, vnoise(vP.xz * 0.38 + 31.7));
        float peb = smoothstep(0.54, 0.78, vnoise(vP.xz * 6.5 + 4.2));

        vec3 roadCol = vec3(0.42, 0.31, 0.2) * mix(0.88, 1.12, nSlow * 0.5 + nMid * 0.5);
        roadCol *= 1.0 - 0.16 * rut;
        roadCol = mix(roadCol, vec3(0.32, 0.27, 0.22), pebPatch * peb * 0.55);

        vec3 albedo = mix(earth, roadCol, rd) * (.6 + .8 * vnoise(vP.xz * 3.1));
        vec3 N = normalize(vN);
        vec3 c = shade(albedo, N, vP, 0.1, 0.0, 0.0);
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
