import * as THREE from 'three';
import '@fontsource/m-plus-1-code/500.css';
import '@fontsource/m-plus-1-code/700.css';
import './style.css';
import { Curtain, FONT } from './curtain.js';
import { Effects } from './fx.js';
import { Input } from './input.js';
import { clamp, lerp } from './kit.js';
import { Opening } from './opening.js';
import { Player, Solid } from './player.js';
import { Samurai } from './samurai.js';
import { Sound } from './sound.js';
import { surface, U } from './surface.js';
import { createUI } from './ui.js';
import { createArena } from './world/arena.js';
import { createGrass } from './world/grass.js';
import { createGround } from './world/ground.js';
import { renderShadow } from './world/shadow.js';
import { createPond } from './world/pond.js';
import { createShrines } from './world/shrines.js';
import { createMotes, createPetals, createSky } from './world/sky.js';
import { height, PLACES, POND, pondDistance, road, START } from './world/terrain.js';
import { gust } from './wind.js';
import { createTrees } from './world/trees.js';
import { createVillage } from './world/village.js';

const canvas = document.getElementById('view');
const state = { curtain: true, text: 0.6, size: 11, glow: 0.8, dusk: 0.8, music: 0.6, sounds: 0.8 };
const ui = createUI({ onCurtain: setCurtain, onChange: change });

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

// Tells the front page how far we are, and lets it draw a frame before the next heavy step.
function loading(done, what) {
  dispatchEvent(new CustomEvent('kage-loading', { detail: { done, what } }));
  return new Promise((go) => { requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 120); }); // a hidden tab gets no frames
}
await loading(0.1, 'Folding the steel');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 900);
const curtain = new Curtain(renderer);
const samurai = new Samurai(START.x, START.z);
await loading(0.25, 'Raising the shrines');
const arena = createArena(), shrines = createShrines(), village = createVillage(), pond = createPond();
await loading(0.45, 'Waiting for the cherry trees');
const trees = createTrees();
await loading(0.65, 'Sowing the grass');
const grass = createGrass();
scene.add(createSky(), createGround(), grass.group, trees.group, pond.group, samurai.group, createMotes(), createPetals(trees.sakura));
const fx = new Effects();
curtain.overlay.add(samurai.arc, fx.group);
for (const { geometry } of [arena, shrines, village]) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.layers.enable(1);
  scene.add(mesh);
}
await loading(0.8, 'Laying the stones');
const solid = new Solid([arena.solid, shrines.solid, village.solid, pond.solid, trees.solid]);
const input = new Input(canvas);
const player = new Player(canvas, camera, samurai, solid, trees.trunks, input);
const phone = input.connectPhone();
phone.then((links) => {
  if (!links) return;
  ui.phone(links, false);
  input.addEventListener('phone', (e) => ui.phone(null, e.detail));
});
const floorAt = (x, z, from) => solid.floor(x, z, from);

// Many lanterns, but only the eight nearest light the scene. They fade with distance, so none pops.
const lamps = [...arena.lights.map((l) => ({ ...l, strength: 0.6 })), ...shrines.lights, ...village.lights].map((l) => ({ ...l, d: 0 }));
function lightLamps() {
  for (const l of lamps) l.d = Math.hypot(l.x - samurai.position.x, l.z - samurai.position.z);
  lamps.sort((p, q) => p.d - q.d);
  const limit = lamps[8]?.d ?? Infinity;
  U.uLights.value.forEach((u, i) => { const l = lamps[i]; if (l) u.set(l.x, l.y, l.z, l.strength * clamp((limit - l.d) / 4) * (0.9 + 0.1 * Math.sin(time * (7 + i) + i * 4))); });
}

function setCurtain(on) { if (on !== state.curtain) sound?.on(on ? 'curtain' : 'uncurtain'); state.curtain = on; ui.set(state); }
function change(name, value) {
  state[name] = value;
  if (name === 'size') fit();
  else if (name === 'music' || name === 'sounds') sound?.level(name, value);
  else curtain[name] = value;
}

// ---- sound: browsers only allow it after the first key or click ----
let sound = null; // stays empty until the browser really lets it play, so nothing piles up in silence
try {
  const s = new Sound(), wake = () => s.ctx.resume();
  const live = () => { if (sound || s.ctx.state !== 'running') return; sound = s; s.level('music', state.music); s.level('sounds', state.sounds); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); };
  s.ctx.addEventListener('statechange', live); addEventListener('pointerdown', wake); addEventListener('keydown', wake); live();
} catch { /* no audio device: the game goes on silently */ }
addEventListener('visibilitychange', () => { if (document.hidden) sound?.ctx.suspend(); else sound?.ctx.resume(); });
// The arena floor is a giant drum. Only the arena.
const onDrum = (p) => Math.hypot(p.x - PLACES.arena.x, p.z - PLACES.arena.z) < 17 && p.y > PLACES.arena.y + 0.2;
let foot = 0, flying = false, tumbling = false;
function listen(dt) {
  const s = samurai, p = s.position, wet = pondDistance(p.x, p.z) < 1.05 && p.y < POND.level - 0.05;
  const half = Math.floor(s.phase * 2);
  if (half !== foot && s.grounded && s.speed > 0.5) sound?.step(wet ? 'water' : onDrum(p) ? 'drum' : s.floor > height(p.x, p.z) + 0.06 ? 'wood' : road(p.x, p.z) > 0.5 ? 'dirt' : 'grass', 0.55 + s.speed * 0.09, half % 2 === 0);
  if (half !== foot && s.grounded && s.speed > 0.5 && onDrum(p)) curtain.pulse(p.x, p.z, 0.16 + s.speed * 0.02); // the skin of the drum ripples
  foot = half;
  if (flying !== !s.grounded) { flying = !s.grounded; if (flying && s.vy > 2) sound?.on('jump'); else if (!flying) sound?.step(wet ? 'water' : onDrum(p) ? 'drum' : 'dirt', 1.3); }
  for (const e of fx.heard.splice(0)) {
    sound?.on(e, s.sword.move);
    if (e === 'parry' || e === 'quake' || e === 'slam') input.phone?.buzz(0, e === 'parry' ? [20, 30, 50] : 90); // felt in the hand
  }
  if (s.rolling !== tumbling && (tumbling = s.rolling)) sound?.on('roll');
  for (const bits of player.log.splice(0)) ui.press(bits);
  if (player.combo) { const { name, kanji } = player.combo; ui.perform(player.combo); input.phone?.tell(0, { name, kanji }); player.combo = null; }
  for (const [x, z, power] of fx.pulses.splice(0)) curtain.pulse(x, z, power);
  sound?.update(dt, { wind: gust(p.x, p.z), fight: s.sword.busy, spirit: 1 - curtain.wipe, indoor: player.indoor,
    fire: Math.min(...lamps.slice(0, 8).map((l) => l.d)), water: Math.hypot(p.x - POND.x, p.z - POND.z) - 9, bell: Math.hypot(p.x - PLACES.bell.x, p.z - PLACES.bell.z) });
}


function fit() {
  // A budget of pixels, not a multiple of the window: a huge or very sharp screen must not cost four times as much.
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2.1e6 / (innerWidth * innerHeight))), w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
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
  else if (e.code === 'KeyM') sound?.mute();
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
let best = 60, quality = 1, frames = 0, clock = 0, slow = 0, fast = 0, drops = 0;
function measure(real) {
  frames++; clock += real;
  if (clock < 1) return;
  const fps = frames / clock; frames = clock = 0;
  ui.setFps(Math.round(fps));
  best = Math.min(Math.max(best, fps), 120); // how fast this screen can go
  slow = fps < best * 0.88 ? slow + 1 : 0;
  fast = fps > best * 0.96 ? fast + 1 : 0;
  if (slow >= 1 && curtain.detail > 0.36) { curtain.detail -= 0.12; slow = 0; drops++; }
  else if (slow >= 3 && quality > 0.3) { quality -= 0.25; grass.setQuality(quality); slow = 0; drops++; }
  // One bad moment is forgiven; a computer that keeps struggling is left alone.
  else if (fast >= 6 && drops < 5 && curtain.detail < 0.59) { curtain.detail += 0.12; fast = 0; }
  else if (fast >= 6 && quality < 1 && drops < 5) { quality += 0.25; grass.setQuality(quality); fast = 0; }
}

let call = 6, time = 0, last = performance.now(), walked = 0;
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
  Object.assign(curtain, { rush: fx.rush, dim: fx.dim, ink: fx.ink, ghost: samurai.blur });
  fx.spirit = U.uSpirit.value = 1 - curtain.wipe; curtain.tick(dt);
  // The main shrine calls: every few seconds a slow ring of light crosses the land.
  if ((call += dt) > 9) { call = 0; curtain.pulse(PLACES.hall.x, PLACES.hall.z, 0.95); }
  listen(real);
  walked += samurai.speed * dt;
  if (walked > 9) ui.hint(false);
}
let odd = false, opening = null;
function draw() {
  camera.updateMatrixWorld();
  odd = !odd;
  grass.update(samurai.position); trees.update(camera, samurai.position);
  // Every second frame is enough for a shadow.
  if (odd) renderShadow(renderer, scene);
  if (opening) opening.draw(scene, camera, U.uSunDir.value); else curtain.render(scene, camera, U.uSunDir.value);
}
function frame(now) {
  const real = (now - last) / 1000; last = now;
  const dt = clamp(real, 0.001, 0.05);
  if (player.stage === 1 && !opening) return player.update(dt, dt, fx); // behind the title page nothing needs drawing
  if (real < 0.4) measure(real); // a hidden tab is not a slow computer
  if (opening && !opening.update(dt)) { opening.dispose(); opening = null; }
  step(dt); draw();
}

ui.set(state); ui.hint(true);
fit();
renderer.setAnimationLoop(frame);
// Shaders compile on first use: draw once here, while the front page still covers everything.
await loading(0.9, 'Lighting the lanterns');
renderer.compile(scene, camera); renderer.compile(curtain.overlay, camera); // also what is still invisible, so the first slash does not stutter
step(0.016); draw(); draw();

// What the front page needs. onButton: called when a phone or gamepad button starts the game.
export const game = {
  phone, onButton: null,
  // poster, bare: the title page with and without its kanji. From here on the opening carries the picture.
  begin(poster, bare) { opening = new Opening({ renderer, curtain, samurai, player, fx, camera, sound: () => sound }, poster, bare); opening.update(0); step(0.001); draw(); },
};
player.waiting = () => game.onButton?.();
if (import.meta.env.DEV) window.kage = { state, U, curtain, player, samurai, camera, renderer, game, get opening() { return opening; }, set opening(v) { opening = v; }, step, draw, solid, pond, setCurtain, change, grass, scene, fx, Sound, input, get sound() { return sound; } };
