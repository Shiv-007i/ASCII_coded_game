import * as THREE from 'three';
import '@fontsource/m-plus-1-code/500.css';
import '@fontsource/m-plus-1-code/700.css';
import './style.css';
import { Curtain, FONT } from './curtain.js';
import { Effects } from './fx.js';
import { clamp, lerp } from './kit.js';
import { Player, Solid } from './player.js';
import { Samurai } from './samurai.js';
import { surface, U } from './surface.js';
import { createUI } from './ui.js';
import { createGrass } from './world/grass.js';
import { createGround } from './world/ground.js';
import { renderShadow } from './world/shadow.js';
import { createPond } from './world/pond.js';
import { createShrines } from './world/shrines.js';
import { createMotes, createSky } from './world/sky.js';
import { START } from './world/terrain.js';
import { createTrees } from './world/trees.js';
import { createVillage } from './world/village.js';

const canvas = document.getElementById('view');
const state = { curtain: true, text: 0.6, size: 11 };
const ui = createUI({ onCurtain: setCurtain, onText: (v) => { state.text = curtain.text = v; }, onSize: setSize });

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch {
  ui.fail('KAGE needs WebGL2. Please try a recent version of Chrome, Edge, Firefox or Safari.');
  throw new Error('WebGL2 is not available');
}
renderer.autoClear = true;

// The curtain is made of letters, so the letters must exist first. If loading fails, system fonts take over.
await Promise.allSettled([document.fonts.load(`700 16px ${FONT}`, 'Aa#')]);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 900);
const curtain = new Curtain(renderer);
const samurai = new Samurai(START.x, START.z);
const shrines = createShrines(), village = createVillage(), pond = createPond(), trees = createTrees(), grass = createGrass();
scene.add(createSky(), createGround(), grass.group, trees.group, pond.group, samurai.group, createMotes());
const fx = new Effects();
curtain.overlay.add(samurai.arc, fx.group);
for (const { geometry } of [shrines, village]) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.layers.enable(1);
  scene.add(mesh);
}
const solid = new Solid([shrines.solid, village.solid, pond.solid, trees.solid]);
const player = new Player(canvas, camera, samurai, solid, trees.trunks);
const floorAt = (x, z, from) => solid.floor(x, z, from);

// Many lanterns, but only the eight nearest light the scene. They fade with distance, so none pops.
const lamps = [...shrines.lights, ...village.lights].map((l) => ({ ...l, d: 0 }));
function lightLamps() {
  for (const l of lamps) l.d = Math.hypot(l.x - samurai.position.x, l.z - samurai.position.z);
  lamps.sort((p, q) => p.d - q.d);
  const limit = lamps[8]?.d ?? Infinity;
  U.uLights.value.forEach((u, i) => { const l = lamps[i]; if (l) u.set(l.x, l.y, l.z, l.strength * clamp((limit - l.d) / 4)); });
}

function setCurtain(on) { state.curtain = on; ui.set(state); }
function setSize(size) { state.size = clamp(size, 8, 20); ui.set(state); fit(); }

function fit() {
  const ratio = Math.min(devicePixelRatio, 2), w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  curtain.resize(w, h, state.size * ratio);
  camera.aspect = curtain.aspect;
  camera.updateProjectionMatrix();
}
addEventListener('resize', fit);
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyC') setCurtain(!state.curtain);
  else if (e.code === 'KeyH') ui.toggle();
});
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.fail('The graphics card stopped responding. Please reload the page.'); });

// ---- the footprints grass remembers ----
let trailAt = 0; const lastStep = new THREE.Vector3(0, -99, 0);
function trail(dt) {
  const t = U.uTrail.value, p = samurai.position;
  for (let i = 1; i < t.length; i++) t[i].w = Math.max(0, t[i].w - dt / 5);
  if (p.distanceTo(lastStep) > 0.55) { trailAt = (trailAt % (t.length - 1)) + 1; t[trailAt].set(p.x, p.y, p.z, 1); lastStep.copy(p); }
  t[0].set(p.x, p.y, p.z, samurai.grounded ? 1 : 0);
}

// ---- quality: gives up grass before it gives up smoothness ----
let quality = 1, frames = 0, clock = 0, slow = 0, fast = 0, drops = 0;
function measure(real) {
  frames++; clock += real;
  if (clock < 1) return;
  const fps = frames / clock; frames = clock = 0;
  ui.setFps(Math.round(fps));
  slow = fps < 50 ? slow + 1 : 0;
  fast = fps > 57 ? fast + 1 : 0;
  if (slow >= 2 && curtain.detail > 0.5) { curtain.detail -= 0.1; slow = 0; }
  else if (slow >= 3 && quality > 0.3) { quality -= 0.25; grass.setQuality(quality); slow = 0; drops++; }
  // One bad moment is forgiven; a computer that keeps struggling is left alone.
  else if (fast >= 6 && quality < 1 && drops < 5) { quality += 0.25; grass.setQuality(quality); fast = 0; }
}

const forward = new THREE.Vector3();
let time = 0, last = performance.now(), walked = 0;
function step(real) {
  const dt = real * fx.update(real, samurai, camera);
  time += dt;
  const calm = clamp(0.7 + samurai.speed * 0.15, 0.7, 1); // he stands still, the world grows quieter
  U.uWind.value = lerp(U.uWind.value, calm, 1 - Math.exp(-dt * 0.8));
  U.uTime.value = time; U.uGust.value += dt * (2.2 + U.uWind.value * 3.4);
  player.update(dt, real, fx);
  samurai.shelter = player.indoor;
  samurai.update(dt, time, floorAt);
  pond.update(dt, time, samurai.position);
  lightLamps();
  trail(dt);
  U.uHero.value.copy(samurai.position); U.uEye.value.copy(camera.position);
  curtain.wipe += clamp((state.curtain ? 0 : 1) - curtain.wipe, -real / 1.1, real / 1.1);
  const lens = player.held.has('lens') && state.curtain ? canvas.height * 0.27 : 0;
  curtain.lens.r = lens < 1 && curtain.lens.r < 2 ? 0 : lerp(curtain.lens.r, lens, 1 - Math.exp(-real * 11));
  curtain.lens.x = canvas.width / 2; curtain.lens.y = canvas.height * 0.5;
  Object.assign(curtain, { rush: fx.rush, dim: fx.dim, ink: fx.ink });
  walked += samurai.speed * dt;
  if (walked > 9) ui.hint(false);
}
let odd = false;
function draw() {
  camera.updateMatrixWorld();
  odd = !odd;
  grass.update(samurai.position); trees.update(camera, samurai.position);
  // Shadows move slowly, so every second frame is enough.
  if (odd) renderShadow(renderer, scene, camera.getWorldDirection(forward).setY(0).normalize());
  curtain.render(scene, camera, U.uSunDir.value);
}
function frame(now) {
  const real = (now - last) / 1000; last = now;
  if (real < 0.4) measure(real); // a hidden tab is not a slow computer
  step(clamp(real, 0.001, 0.05));
  draw();
}

ui.set(state); ui.hint(true);
fit();
renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.kage = { state, U, curtain, player, samurai, camera, renderer, step, draw, solid, pond, setCurtain, setSize, grass, scene, fx };
