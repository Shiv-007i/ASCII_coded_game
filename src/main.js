import * as THREE from 'three';
import '@fontsource/m-plus-1-code/500.css';
import '@fontsource/m-plus-1-code/700.css';
import './style.css';
import { Curtain, FONT } from './curtain.js';
import { clamp, lerp } from './kit.js';
import { Player } from './player.js';
import { Samurai } from './samurai.js';
import { surface, TIMES, U } from './surface.js';
import { createUI } from './ui.js';
import { createGrass } from './world/grass.js';
import { createGround } from './world/ground.js';
import { renderShadow } from './world/shadow.js';
import { createShrines } from './world/shrines.js';
import { createMotes, createSky } from './world/sky.js';
import { START } from './world/terrain.js';
import { createTrees } from './world/trees.js';

const canvas = document.getElementById('view');
const state = { time: 'evening', curtain: true, size: 14 };
const ui = createUI({ onTime: setTime, onCurtain: setCurtain, onSize: setSize });

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch {
  ui.fail('KAGE needs WebGL2. Please try a recent version of Chrome, Edge, Firefox or Safari.');
  throw new Error('WebGL2 is not available');
}
renderer.autoClear = true;

// The curtain is made of letters, so the letters must exist first. If loading fails, system fonts take over.
await Promise.allSettled([document.fonts.load(`700 16px ${FONT}`, 'Aa#'), document.fonts.load(`700 16px ${FONT}`, 'ニエロ井ミヨヲ彡三火日花∴≈')]);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 900);
const curtain = new Curtain(renderer);
const samurai = new Samurai(START.x, START.z);
const shrines = createShrines(), trees = createTrees(), grass = createGrass();
const temple = new THREE.Mesh(shrines.geometry, surface);
temple.layers.enable(1);
trees.group.traverse((o) => o.layers.enable(1));
shrines.lights.slice(0, 8).forEach((l, i) => U.uLights.value[i].set(l.x, l.y, l.z, l.strength));
scene.add(createSky(), createGround(), grass.group, trees.group, temple, samurai.group, createMotes());
const player = new Player(canvas, camera, samurai, [...shrines.colliders, ...trees.colliders]);

// ---- time of day ----
const blended = Object.keys(TIMES.day).filter((k) => k in U);
for (const k of blended) set(k, TIMES[state.time][k]);
function set(k, v) { if (Array.isArray(v)) U[k].value.fromArray(v); else U[k].value = v; }
function blendTime(dt) {
  const to = TIMES[state.time], t = 1 - Math.exp(-dt * 1.3);
  for (const k of blended) {
    const u = U[k];
    if (Array.isArray(to[k])) { u.value.lerp(goal.fromArray(to[k]), t); if (k === 'uSunDir') u.value.normalize(); }
    else u.value = lerp(u.value, to[k], t);
  }
  curtain.paper += clamp(to.paper - curtain.paper, -dt / 1.6, dt / 1.6);
}
const goal = new THREE.Vector3();

function setTime(time) { state.time = time; ui.set(state); ui.setPaper(TIMES[time].paper === 1); }
function setCurtain(on) { state.curtain = on; ui.set(state); }
function setSize(size) { state.size = clamp(size, 10, 26); ui.set(state); fit(); }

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
  const time = { Digit1: 'day', Digit2: 'evening', Digit3: 'night' }[e.code];
  if (time) setTime(time);
  else if (e.code === 'KeyC') setCurtain(!state.curtain);
  else if (e.code === 'KeyH') ui.toggle();
});
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.fail('The graphics card stopped responding. Please reload the page.'); });

// ---- the footprints grass remembers ----
let trailAt = 0; const lastStep = new THREE.Vector3(0, -99, 0);
function trail(dt) {
  const t = U.uTrail.value, p = samurai.position;
  for (let i = 1; i < t.length; i++) t[i].w = Math.max(0, t[i].w - dt / 5);
  if (p.distanceTo(lastStep) > 0.55) { trailAt = (trailAt % (t.length - 1)) + 1; t[trailAt].set(p.x, p.y, p.z, 1); lastStep.copy(p); }
  t[0].set(p.x, p.y, p.z, 1);
}

// ---- quality: gives up grass before it gives up smoothness ----
let quality = 1, frames = 0, clock = 0, slow = 0;
function measure(real) {
  frames++; clock += real;
  if (clock < 1) return;
  const fps = frames / clock; frames = clock = 0;
  ui.setFps(Math.round(fps));
  slow = fps < 50 ? slow + 1 : 0;
  if (slow >= 3 && quality > 0.3) { quality -= 0.25; grass.setQuality(quality); slow = 0; }
}

const wind = new THREE.Vector3(), forward = new THREE.Vector3();
let time = 0, last = performance.now(), walked = 0;
function step(dt) {
  time += dt;
  const calm = clamp(0.45 + samurai.speed * 0.3, 0.45, 1); // he stands still, the world grows quieter
  U.uWind.value = lerp(U.uWind.value, calm, 1 - Math.exp(-dt * 0.8));
  U.uTime.value = time; U.uGust.value += dt * (2.2 + U.uWind.value * 3.4);
  blendTime(dt);
  player.update(dt, time);
  const g = U.uWind.value * (5 + 3 * Math.sin(time * 0.6) + 2 * Math.sin(time * 1.7 + 1));
  samurai.update(dt, time, wind.set(0.83 * g, 0, 0.55 * g));
  trail(dt);
  U.uHero.value.copy(samurai.position); U.uEye.value.copy(camera.position);
  curtain.wipe += clamp((state.curtain ? 0 : 1) - curtain.wipe, -dt / 1.1, dt / 1.1);
  const lens = player.held.has('lens') && state.curtain ? canvas.height * 0.27 : 0;
  curtain.lens.r = lens < 1 && curtain.lens.r < 2 ? 0 : lerp(curtain.lens.r, lens, 1 - Math.exp(-dt * 11));
  curtain.lens.x = canvas.width / 2; curtain.lens.y = canvas.height * 0.5;
  walked += samurai.speed * dt;
  if (walked > 9) ui.hint(false);
}
let odd = false;
function draw() {
  camera.updateMatrixWorld();
  odd = !odd;
  // On slower computers the shadows refresh every second frame.
  if (quality === 1 || odd) renderShadow(renderer, scene, camera.getWorldDirection(forward).setY(0).normalize());
  curtain.render(scene, camera);
}
function frame(now) {
  const real = (now - last) / 1000; last = now;
  if (real < 0.4) measure(real); // a hidden tab is not a slow computer
  step(clamp(real, 0.001, 0.05));
  draw();
}

ui.set(state); ui.setPaper(false); ui.hint(true);
fit();
renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.kage = { state, U, curtain, player, samurai, camera, renderer, step, draw, setTime, setCurtain, setSize, grass };
