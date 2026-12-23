import * as THREE from 'three';
import { U } from '../surface.js';

// One moving shadow map around the samurai. Only things on layer 1 cast.
const SIZE = 2048, REACH = 36;
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;
const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const cam = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 1, 240);
cam.layers.set(1);
const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const at = new THREE.Vector3(), inv = new THREE.Quaternion();
U.uShadow.value = blank;

export function renderShadow(renderer, scene, forward) {
  cam.position.set(0, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(at.copy(U.uSunDir.value).negate());
  inv.copy(cam.quaternion).invert();
  at.copy(U.uHero.value).addScaledVector(forward, 14).applyQuaternion(inv);
  const texel = (REACH * 2) / SIZE; // move in whole texels, so shadow edges do not crawl
  at.x = Math.round(at.x / texel) * texel; at.y = Math.round(at.y / texel) * texel;
  cam.position.copy(at.applyQuaternion(cam.quaternion)).addScaledVector(U.uSunDir.value, 120);
  cam.updateMatrixWorld();
  U.uShadow.value = blank; U.uShadowPass.value = 1;
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
  U.uShadowPass.value = 0; U.uShadow.value = target.depthTexture;
  U.uShadowMatrix.value.multiplyMatrices(half, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
}
