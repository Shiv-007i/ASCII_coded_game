import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ID, rng } from '../kit.js';
import { COMMON, LIGHTING, makeSurface, surface, U } from '../surface.js';
import { buildBamboo } from './grove.js';
import { createLakeLand } from './lake-land.js';
import { createLakeSky } from './lake-sky.js';
import { PLACES, WATER } from './terrain.js';

// The world of the duel: a still lake under a red moon. Two people fight on a mirror.
// The water shows a second picture of the whole scene, drawn from below; every step, blow and wave of force bends it.
const RINGS = 14;
export const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 0, 0)); // x, z, age in seconds, strength
let nextRing = 0;
export function ring(x, z, strength = 1) { rings[nextRing = (nextRing + 1) % RINGS].set(x, z, 0, strength); }

// Light of the lake: the moon stands low behind everything, the rest of the sky is a cold violet.
const c = (hex, k = 1) => { const q = new THREE.Color(hex); return new THREE.Vector3(q.r * k, q.g * k, q.b * k); };
export function moonlight() {
  for (const [k, v] of Object.entries({
    uSunDir: new THREE.Vector3(0, 0.2, -1).normalize(), uSun: c('#ff4a32', 1.45), uSky: c('#5a70c8', 0.34), uBounce: c('#a02a40', 0.24),
    uFog: c('#7a2230', 0.2), uZenith: c('#1c1a44', 0.35), uVoid: c('#0a0612'), uRim: c('#ff9a7a', 1.5), uFogDensity: 0.0085, uLantern: 0.72, uDisc: 0.2,
  })) U[k].value = v;
}

// ---- the 3D engine's finished trees and houses, in the light of this game ----
async function load(loader, name) {
  const { scene } = await loader.loadAsync(`/engine/${name}.glb`), parts = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh) parts.push(o); });
  return parts;
}
// One part of a model: its picture and its own colours, plus what the curtain must know about it.
function dress(mesh, id, { emissive = 0, sway = 0, tint = [1, 1, 1] } = {}) {
  const src = mesh.geometry, g = new THREE.BufferGeometry(), n = src.attributes.position.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), mat = new Float32Array(n * 3);
  const v = new THREE.Vector3(), m3 = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), own = src.attributes.color, base = mesh.material.color;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(p, i * 3); v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(m3).normalize().toArray(q, i * 3);
    if (src.attributes.uv) { uv[i * 2] = src.attributes.uv.getX(i); uv[i * 2 + 1] = src.attributes.uv.getY(i); }
    const k = own ? [own.getX(i), own.getY(i), own.getZ(i)] : [1, 1, 1]; for (let j = 0; j < 3; j++) col[i * 3 + j] = k[j] * [base.r, base.g, base.b][j] * tint[j];
    mat[i * 3] = id; mat[i * 3 + 1] = emissive; mat[i * 3 + 2] = sway;
  }
  for (const [name, data, size] of [['position', p, 3], ['normal', q, 3], ['uv', uv, 2], ['color', col, 3], ['aMat', mat, 3]]) g.setAttribute(name, new THREE.BufferAttribute(data, size));
  if (src.index) g.setIndex(src.index);
  return { geometry: g, material: mesh.material.map ? makeSurface(mesh.material.map, undefined, false, false, true) : surface };
}
function plant({ geometry, material }, places) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length), o = new THREE.Object3D();
  places.forEach(({ x, y, z, size = 1, turn = 0 }, i) => { o.position.set(x, y, z); o.rotation.set(0, turn, 0); o.scale.setScalar(size); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
  mesh.layers.enable(1); mesh.frustumCulled = false; return mesh;
}

// ---- the water ----
function createWater(mirror) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U, tMirror: { value: mirror.texture }, uMirror: { value: new THREE.Matrix4() }, uRings: { value: rings } },
    vertexShader: 'varying vec3 vP; varying vec4 vM; uniform mat4 uMirror; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vM = uMirror * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      uniform sampler2D tMirror; uniform vec4 uRings[${RINGS}], uShock; varying vec3 vP; varying vec4 vM;
      // How the water leans at this spot: slow swell, wind, and the rings that feet and blades leave.
      vec2 lean(vec2 p, float far, out float crest){
        float calm = 1. / (1. + far * .05); vec2 s = vec2(0.); crest = 0.;
        s += (vec2(vnoise(p * .55 + uTime * .18), vnoise(p * .55 + 31. - uTime * .15)) - .5) * .035;
        s += (vec2(vnoise(p * 2.6 + uTime * .5), vnoise(p * 2.6 + 17. - uTime * .42)) - .5) * .05 * calm * (.4 + gust(p));
        for (int i = 0; i < ${RINGS}; i++) {
          vec4 r = uRings[i]; if (r.w <= 0.) continue;
          vec2 d = p - r.xy; float l = length(d) + 1e-3, front = r.z * 2.3, q = l - front, live = r.w * exp(-r.z * 1.25);
          float wave = sin(q * 13.) * exp(-q * q * 5.) * live; s += d / l * wave * .34; crest += max(wave, 0.) * live;
        }
        if (uShock.w > 0.) { vec2 d = p - uShock.xy; float l = length(d) + 1e-3, q = l - uShock.z; float wave = exp(-q * q * 2.2) * uShock.w; s += d / l * sin(q * 5.) * wave * .5; crest += wave * .8; }
        return s;
      }
      void main(){
        vec3 way = vP - uEye; float far = length(way); way /= far; float crest; vec2 s = lean(vP.xz, far, crest);
        vec2 uv = vM.xy / vM.w; float keep = clamp(6. / far, .12, 1.);
        // Reflections on water are long: they are pulled towards us, more the flatter one looks.
        vec3 seen = vec3(0.); float w = 0.;
        for (int i = 0; i < 5; i++) { float k = (float(i) - 1.5) * .0055 * (1. + far * .03); vec2 q = clamp(uv + s * vec2(1., .55) * keep + vec2(0., k), .002, .998); float g = exp(-float(i * i) * .16); seen += min(texture2D(tMirror, q).rgb, 5.) * g; w += g; }
        seen /= w;
        float up = clamp(dot(-way, normalize(vec3(s.x, 1., s.y))), 0., 1.), glass = mix(.34, .9, pow(1. - up, 2.6));
        vec3 deep = vec3(.010, .012, .028) + vec3(.02, .015, .05) * vnoise(vP.xz * .2 + uTime * .02);
        vec3 col = mix(deep, seen, glass * .93);
        // Broken moonlight on every small slope that looks at the moon.
        vec3 N = normalize(vec3(s.x * 2.2, 1., s.y * 2.2)), R = reflect(way, N); col += uSun * pow(max(dot(R, uSunDir), 0.), 240.) * .5;
        // The moon stands behind them: bodies, capes and blades throw long shadows over the water, bent by its waves. Only theirs: the hills would darken the whole lake.
        vec3 h = (uShadowHimMatrix * vec4(vP + vec3(s.x, .05, s.y) * vec3(2.5, 1., 2.5), 1.)).xyz;
        if (all(greaterThan(h, vec3(.01))) && all(lessThan(h, vec3(.99)))) {
          float dark = 0.; for (int i = 0; i < 4; i++) dark += .25 * step(texture2D(uShadowHim, h.xy + vec2(i & 1, i >> 1) / 768. - .5 / 768.).r, h.z - .0005);
          col *= mix(vec3(1.), vec3(.22, .2, .36), dark);
        }
        col += vec3(.75, .82, 1.) * crest * .5; // the lip of a ring catches light
        col = mix(col, uFog * .8, (1. - exp(-pow(far * uFogDensity, 1.6))) * .85);
        gl_FragColor = vec4(col, 16.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(320, 48).rotateX(-Math.PI / 2), material);
  mesh.position.set(PLACES.arena.x, WATER, PLACES.arena.z); mesh.renderOrder = 2; mesh.frustumCulled = false; return mesh;
}

// Sheets of falling water: bright threads that run down.
const fallMaterial = () => new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 v; varying vec3 vP; void main(){ v = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: COMMON + /* glsl */ `varying vec2 v; varying vec3 vP;
    void main(){ float t = uTime * .9, a = vnoise(vec2(v.x * 26., v.y * 5. - t * 3.2)), b = vnoise(vec2(v.x * 60. + 9., v.y * 9. - t * 5.)), edge = smoothstep(0., .12, v.x) * smoothstep(1., .88, v.x);
      float body = smoothstep(.25, .8, a * .65 + b * .45) * (.55 + .45 * edge); if (edge * (.35 + body) < .18) discard;
      vec3 col = mix(vec3(.03, .04, .1), vec3(.20, .24, .42), body) + uSun * .12 * body + vec3(.16, .18, .3) * smoothstep(.86, 1., v.y);
      gl_FragColor = vec4(mix(col, uFog, 1. - exp(-pow(distance(vP, uEye) * uFogDensity, 1.6))), 16.); }` });

// Little paper boats with a light, drifting on the lake.
function createBoats(rand) {
  const N = 34, spots = [], g = new THREE.BoxGeometry(0.34, 0.42, 0.34), mesh = new THREE.InstancedMesh(paint(g, ID.LIGHT, 1.25, '#ff6a2e'), surface, N), foot = new THREE.InstancedMesh(paint(new THREE.BoxGeometry(0.56, 0.08, 0.56), ID.WOOD, 0, '#1c0f10'), surface, N);
  for (let i = 0; i < N; i++) { const a = rand() * 6.283, r = 17.5 + rand() * 30; spots.push({ x: PLACES.arena.x + Math.cos(a) * r, z: PLACES.arena.z + Math.sin(a) * r, a: rand() * 6.28, s: 0.75 + rand() * 0.6 }); }
  mesh.frustumCulled = foot.frustumCulled = false; const o = new THREE.Object3D();
  return { group: new THREE.Group().add(mesh, foot), update(time) { spots.forEach((p, i) => { o.position.set(p.x + Math.sin(time * 0.11 + p.a) * 1.4, WATER + 0.26 * p.s + Math.sin(time * 1.1 + p.a) * 0.03, p.z + Math.cos(time * 0.09 + p.a) * 1.4); o.rotation.set(Math.sin(time + p.a) * 0.04, p.a + time * 0.05, Math.cos(time * 0.9 + p.a) * 0.05); o.scale.setScalar(p.s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); o.position.y -= 0.24 * p.s; o.updateMatrix(); foot.setMatrixAt(i, o.matrix); }); mesh.instanceMatrix.needsUpdate = foot.instanceMatrix.needsUpdate = true; } };
}
function paint(g, id, emissive, hex) { const n = g.attributes.position.count, k = new THREE.Color(hex), col = new Float32Array(n * 3), mat = new Float32Array(n * 3); for (let i = 0; i < n; i++) { k.toArray(col, i * 3); mat[i * 3] = id; mat[i * 3 + 1] = emissive; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3)); return g; }

// Petals of the great cherry tree and sparks of the fire bowls: they cross the whole scene, slowly.
function createDriftLights(sakura) {
  const N = 700, r = rng(31), seed = new Float32Array(N * 4), g = new THREE.BufferGeometry(); for (let i = 0; i < seed.length; i++) seed[i] = r();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uTree: { value: new THREE.Vector3(sakura.x, sakura.y + 9, sakura.z) } },
    vertexShader: COMMON + /* glsl */ `attribute vec4 aS; uniform vec3 uTree; varying float vK, vA; varying vec4 vS;
      void main(){ vS = aS; vK = step(.78, aS.w); float life = fract(uTime * mix(.035, .12, vK) * (.6 + aS.z) + aS.y); vec3 p;
        if (vK < .5) { p = uTree + vec3((aS.x - .5) * 12., (aS.z - .5) * 5., (aS.w * 1.28 - .5) * 12.); p += vec3(34. * life + sin(uTime * .8 + aS.x * 40.) * 1.2, -life * 11.5, 16. * life + cos(uTime * .7 + aS.y * 40.) * 1.2); p.y = max(p.y, ${WATER.toFixed(2)} + .03); }
        else { float a = floor(aS.x * 8.) * .7854 + .3927; p = vec3(cos(a) * 20.5, .9 + life * 7., sin(a) * 20.5 - 9.) + vec3(sin(uTime * 2. + aS.y * 50.), 0., cos(uTime * 1.7 + aS.z * 50.)) * (.25 + life * 1.3); }
        vA = smoothstep(0., .06, life) * smoothstep(1., .85, life); vec4 e = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e; gl_PointSize = vA <= 0. ? 0. : clamp(mix(46., 30., vK) / max(-e.z, .3), 1.2, 6.5) * smoothstep(1.2, 3.5, -e.z); }`,
    fragmentShader: COMMON + /* glsl */ `varying float vK, vA; varying vec4 vS;
      void main(){ float t = uTime * (1. + vS.x * 2.) + vS.y * 9.; vec2 q = gl_PointCoord - .5; q = mat2(cos(t), -sin(t), sin(t), cos(t)) * q; q.x *= 1.5 + sin(t * 1.7) * .7; if (length(q) > .46 || vA < hash(gl_FragCoord.xy)) discard;
        gl_FragColor = vec4(vK > .5 ? vec3(3., .9, .25) : mix(vec3(1.1, .34, .5), vec3(1.5, .85, .95), vS.x) * (.7 + .4 * sin(t)), 13.); }` }));
  points.frustumCulled = false; return points;
}

export async function createWorld(loading, { renderer, curtain }) {
  moonlight();
  await loading(0.25, 'Filling the lake');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), land = createLakeLand(), rand = rng(606), P = land.places, turned = (list, more = 1) => list.map((p) => ({ ...p, size: (p.size ?? 1) * more, turn: rand() * 6.28 }));
  const [sakura, maple, pine, shrine] = await Promise.all(['sakura_pink', 'maple_red', 'pine_black', 'shrine_01'].map((n) => load(loader, n)));
  await loading(0.5, 'Waiting for the cherry trees');
  const group = new THREE.Group();
  // Trees: the simple trunk is enough here, nobody stands beside them.
  for (const [parts, places, glow, tint] of [[sakura, turned(P.sakura), 0.42, [1.25, 0.86, 1.0]], [maple, turned(P.maple), 0.28, [1.25, 0.7, 0.55]], [pine, turned(P.pine), 0, [0.7, 0.85, 1]]]) for (const mesh of parts) {
    if (mesh.name === 'trunk') continue; const leaf = mesh.name.startsWith('leaves');
    group.add(plant(dress(mesh, leaf ? ID.LEAF : ID.TRUNK, leaf ? { emissive: glow, sway: 0.12, tint } : { tint: [0.6, 0.5, 0.55] }), places));
  }
  const kinds = { roof_bark: ID.ROOF, stone: ID.STONE, yard: ID.STONE, gold: ID.METAL, paper: ID.LIGHT, shide: ID.WOOD };
  for (const mesh of shrine) if (mesh.name !== 'yard') group.add(plant(dress(mesh, kinds[mesh.material.name] ?? ID.WOOD, mesh.material.name === 'paper' ? { emissive: 1.1, tint: [1, 0.6, 0.3] } : { tint: [0.95, 0.85, 0.95] }), [{ ...P.shrine, turn: P.shrine.rot }]));
  group.add(buildBamboo(P.bamboo, rand));
  await loading(0.7, 'Lighting the lanterns');
  const wheel = new THREE.Mesh(land.wheel.geometry, surface); wheel.position.set(land.wheel.x, land.wheel.y, land.wheel.z); wheel.rotation.y = land.wheel.turn ?? Math.PI / 2; wheel.rotation.order = 'YXZ';
  const falls = new THREE.Mesh(land.falls.geometry, fallMaterial()); falls.frustumCulled = false;
  const boats = createBoats(rand), drift = createDriftLights(P.sakura[0]), sky = createLakeSky();
  const mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), water = createWater(mirror);
  const twin = new THREE.PerspectiveCamera(), up = new THREE.Vector3(), look = new THREE.Vector3(), at = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), size = new THREE.Vector2(); let share = 0.55;
  const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  // Draws the scene once more, seen from under the water.
  function reflect(renderer, scene, camera) {
    renderer.getDrawingBufferSize(size); const w = Math.max(4, Math.round(size.x * share)), h = Math.max(4, Math.round(size.y * share)); if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    const flip = (v) => { v.y = 2 * WATER - v.y; return v; }; camera.getWorldDirection(look).add(camera.position); up.set(0, 1, 0).applyQuaternion(camera.quaternion); up.y = -up.y;
    twin.position.copy(flip(at.copy(camera.position))); twin.up.copy(up); twin.lookAt(flip(look)); twin.near = camera.near; twin.far = camera.far; twin.updateMatrixWorld(); twin.projectionMatrix.copy(camera.projectionMatrix);
    // The picture is upside down seen with its own up vector, so it is asked for by projection, not by screen place.
    water.material.uniforms.uMirror.value.copy(half).multiply(twin.projectionMatrix).multiply(twin.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(up.set(0, 1, 0), at.set(0, WATER - 0.02, 0)).applyMatrix4(twin.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); // nothing below the surface may be seen
    const e = twin.projectionMatrix.elements; q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    const still = U.uStill.value, crisp = U.uDepth.value; U.uStill.value = 1; U.uDepth.value = null; water.visible = false; twin.layers.mask = camera.layers.mask;
    renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, twin); renderer.setRenderTarget(null); water.visible = true; U.uStill.value = still; U.uDepth.value = crisp;
  }
  const feet = new WeakMap();
  return {
    lake: true, water, mirror, ring, still: land.blocks.map((b) => b.geometry), moving: [sky, group, wheel, falls, boats.group, drift, water], trunks: [], solids: () => [], lights: land.lights,
    underfoot: () => 'water',
    update(dt, time, hero, eye, cast = []) {
      for (const r of rings) if (r.w > 0) { r.z += dt; if (r.z > 4) r.w = 0; }
      // Whoever stands on the water sets it moving: small rings while he waits, strong ones with every step.
      for (const s of cast) { const f = feet.get(s) ?? { half: 0, rest: 0 }; feet.set(s, f); const now = Math.floor(s.phase * 2), p = s.position; f.rest += dt; if (!s.grounded) { f.air = true; continue; } if (f.air) { f.air = false; ring(p.x, p.z, 1.5); } if (now !== f.half && s.gait > 0.4) { f.half = now; f.rest = 0; ring(p.x, p.z, 0.45 + s.gait * 0.1); } else if (f.rest > 2.4) { f.rest = 0; ring(p.x, p.z, 0.28); } }
      wheel.rotation.z = -time * 0.35; boats.update(time);
    },
    // Water never stands still, so on weaker computers every second mirror picture is enough.
    before(renderer, scene, camera) { if (this.low && (this.odd = !this.odd) && this.eye?.distanceTo(camera.position) < 0.12) return; (this.eye ??= camera.position.clone()).copy(camera.position); reflect(renderer, scene, camera); }, bake() {}, quality(_, level) { this.low = level > 1; share = [0.6, 0.5, 0.42, 0.34, 0.25][level] ?? 0.4; },
  };
}
