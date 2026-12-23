import * as THREE from 'three';
import { U } from '../surface.js';

// Two shadow maps. The land does not move, so its map is drawn once and kept until he has walked on (layer 1).
// The samurai moves all the time, but he is small (layer 2).
const make = (size, reach, layer) => {
  const cam = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 1, 240); cam.layers.set(layer);
  return { size, reach, cam, target: new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) };
};
const land = make(2048, 44, 1), him = make(768, 3, 2);
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;
const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const at = new THREE.Vector3(), inv = new THREE.Quaternion(), drawn = new THREE.Vector3(Infinity, 0, 0);
U.uShadow.value = U.uShadowHim.value = blank;

function draw(renderer, scene, { size, reach, cam, target }, center, matrix) {
  cam.position.set(0, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(at.copy(U.uSunDir.value).negate());
  inv.copy(cam.quaternion).invert();
  at.copy(center).applyQuaternion(inv);
  const texel = (reach * 2) / size; // move in whole texels, so shadow edges do not crawl
  at.x = Math.round(at.x / texel) * texel; at.y = Math.round(at.y / texel) * texel;
  cam.position.copy(at.applyQuaternion(cam.quaternion)).addScaledVector(U.uSunDir.value, 120);
  cam.updateMatrixWorld();
  U.uShadow.value = U.uShadowHim.value = blank; U.uShadowPass.value = 1;
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
  U.uShadowPass.value = 0;
  matrix.value.multiplyMatrices(half, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
}

const chest = new THREE.Vector3();
export function renderShadow(renderer, scene) {
  const p = U.uHero.value, q = U.uRival.value, two = q.y > -900;
  if (!(drawn.distanceTo(p) < 8)) { drawn.copy(p); draw(renderer, scene, land, p, U.uShadowMatrix); }
  // In a duel one map holds both of them, so it must reach further.
  const reach = two ? Math.min(12, Math.ceil(p.distanceTo(q) / 2 + 2.5)) : 3;
  if (reach !== him.reach) { him.reach = reach; const c = him.cam; c.left = c.bottom = -reach; c.right = c.top = reach; c.updateProjectionMatrix(); }
  chest.copy(p); if (two) chest.add(q).multiplyScalar(0.5); chest.y += 1;
  draw(renderer, scene, him, chest, U.uShadowHimMatrix);
  U.uShadow.value = land.target.depthTexture; U.uShadowHim.value = him.target.depthTexture;
}
