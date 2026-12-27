import * as THREE from 'three';
import '@fontsource/m-plus-1-code/500.css';
import '@fontsource/m-plus-1-code/700.css';
import './style.css';
import { clothCare } from './engine/cloth.js';
import { Pace } from './pace.js';
import { Duel } from './duel.js';
import { createDuelUI } from './duel-ui.js';
import { Finale } from './finale.js';
import { Victory } from './victory.js';
import { Effects } from './fx.js';
import { wear } from './hero.js';
import { Input } from './input.js';
import { B } from './buttons.js';
import { clamp, lerp } from './kit.js';
import { LOOKS } from './looks.js';
import { Opening } from './opening.js';
import { Player, Solid } from './player.js';
import { HEALTH } from './rules.js';
import { Samurai } from './samurai.js';
import { Sound } from './sound.js';
import { createTitles } from './titles.js';
import { surface, U } from './surface.js';
import { createUI } from './ui.js';
import { renderShadow } from './world/shadow.js';
import { LAKE, PLACES, POND, START } from './world/terrain.js';
import { gust } from './wind.js';

const canvas = document.getElementById('view');
// The duel is written in Japanese, the demo keeps the curtain it always had.
const { Curtain, FONT, GLYPHS, KANJI } = LAKE ? { ...await import('./curtain.js'), ...await import('./letters.js') } : await import('./curtain-demo.js');
const state = { curtain: true, text: 0.6, size: LAKE ? 15 : 11, glow: 0.8, dusk: 0.8, music: 0.6, sounds: 0.8 };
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
await Promise.allSettled([500, 700].map((weight) => document.fonts.load(`${weight} 16px ${FONT}`, [...GLYPHS, ...KANJI].join(''))));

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
await loading(0.17, 'Waking the second blade');
const rival = new Samurai(START.x + 3, START.z, LOOKS[1]); rival.group.visible = false;
await Promise.all([wear(samurai), wear(rival)]);
const { createWorld } = await (LAKE ? import('./world/lake.js') : import('./world/land.js'));
const world = await createWorld(loading, { renderer, curtain });
scene.matrixWorldAutoUpdate = false; // see draw()
scene.add(...world.moving, samurai.group, rival.group);
const fx = new Effects();
curtain.overlay.add(samurai.arc, rival.arc, fx.group);
for (const geometry of world.still) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.layers.enable(1);
  scene.add(mesh);
}
await loading(0.8, 'Laying the stones');
const solid = new Solid(); for (const s of world.solids(solid)) solid.add(s);
const input = new Input(canvas);
const player = new Player(canvas, camera, samurai, solid, world.trunks, input);
const phone = input.connectPhone();
input.addEventListener('phone', ({ detail: { seat, on } }) => { if (on) input.phone.tell(seat, { mode: 'fight' }); });
input.addEventListener('replaced', () => ui.taken(() => input.phone.takeBack()));
phone.then((links) => {
  if (!links) return;
  ui.phone(links, false);
  input.addEventListener('phone', (e) => ui.phone(null, e.detail.any));
});
const second = new Player(null, camera, rival, solid, world.trunks, input.seat(1)); second.stage = 0;
const screens = createDuelUI(document.getElementById('duel'));
const finale = new Finale(renderer, curtain), victory = new Victory(renderer, curtain, finale);
const duel = new Duel({ players: [player, second], camera, fx, input, ui: screens, onLeave: leave, finale, victory, titles: createTitles(Object.assign(document.body.appendChild(document.createElement('div')), { id: 'titles', style: 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:30' })) }); duel.sound = () => sound; duel.curtain = curtain;
curtain.overlay.add(duel.group);

// ---- the main menu: over the living world, once he has landed ----
// Each mode is a page of its own. Leaving one loads a fresh page, so nothing of a fight can follow him into the next.
const PAGE = /^\/(multiplayer|demo)$/.exec(location.pathname)?.[1];
function leave() { location.href = '/'; }
addEventListener('popstate', () => location.reload()); // the browser's own back button
let choosing = false, held = 0;
// Keyboard or phone? With a phone the game begins only when it has joined.
async function controls() {
  document.body.classList.add('intro-on'); player.frozen = true; const links = await phone; if (!links) return; // without our server there are no phones
  choosing = true;
  while (await new Promise((pick) => screens.control({ onPick: pick, onBack: leave })) === 'phone' && !input.phone.seats.size) {
    let on; const joined = await new Promise((done) => {
      const { qr, link, room } = links[0], ready = screens.connect({ qr, link, online: !!room, onBack: () => done(false) });
      input.addEventListener('phone', on = ({ detail }) => { if (detail.on) { sound?.on('pick'); ready(); setTimeout(() => done(true), 1200); } });
    });
    input.removeEventListener('phone', on); if (joined) break;
  }
  choosing = false; screens.hide();
}
async function enter(what) {
  if (what !== 'multiplayer') await controls(); // the duel has a lobby of its own
  if (what === 'multiplayer') { document.body.classList.add('intro-on'); duel.open(await phone); }
  else { player.frozen = false; document.body.classList.remove('intro-on'); ui.hint(true); }
}
function menu() {
  choosing = true; player.frozen = true; document.body.classList.add('intro-on'); // the panels belong to the demo
  screens.menu((what) => {
    if (!choosing) return; choosing = false; sound?.on('pick'); screens.hide();
    if (what === 'demo') { location.href = '/demo'; return; } // the demo has another world
    history.pushState(null, '', `/${what}`); enter(what); // this page is still untouched, so it can simply become the other one
  });
}
function choose() { for (const i of input.phone?.seats.size > 1 ? [0, 1] : [0]) { const { bits } = input.read(i), fresh = bits & ~(held >> (i * 8)); held = (held & ~(255 << (i * 8))) | ((bits & 255) << (i * 8)); if (fresh & 255) screens.steer(fresh & 255); } }
addEventListener('keydown', (e) => { if (e.code !== 'Escape' || choosing || opening || player.stage > 0) return; leave(); });
const floorAt = (x, z, from) => solid.floor(x, z, from);

// Many lanterns, but only the eight nearest light the scene. They fade with distance, so none pops.
const lamps = world.lights.map((l) => ({ ...l, d: 0 }));
function lightLamps() {
  for (const l of lamps) l.d = Math.hypot(l.x - samurai.position.x, l.z - samurai.position.z);
  lamps.sort((p, q) => p.d - q.d);
  const limit = lamps[8]?.d ?? Infinity;
  U.uLights.value.forEach((u, i) => { const l = lamps[i]; if (l) u.set(l.x, l.y, l.z, l.strength * (1 - U.uOut.value) * clamp((limit - l.d) / 4) * (0.9 + 0.1 * Math.sin(time * (7 + i) + i * 4))); });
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
// What one of them does with his feet.
function tread(s) {
  const p = s.position, under = world.underfoot(p, s.floor), drum = under === 'drum';
  const half = Math.floor(s.phase * 2);
  if (half !== s.treadHalf && s.grounded && s.gait > 0.5) sound?.step(under, 0.55 + s.gait * 0.09, half % 2 === 0);
  if (half !== s.treadHalf && s.grounded && s.gait > 0.5 && drum) curtain.pulse(p.x, p.z, 0.16 + s.gait * 0.02); // the skin of the drum ripples
  s.treadHalf = half;
  if (!!s.flying !== !s.grounded) { s.flying = !s.grounded; if (s.flying && s.vy > 2) sound?.on('jump'); else if (!s.flying) sound?.step(under === 'drum' || under === 'water' ? under : 'dirt', 1.3); }
  if (s.rolling !== !!s.tumbling && (s.tumbling = s.rolling)) sound?.on('roll');
}
function listen(dt) {
  const s = samurai, p = s.position; tread(s); if (duel.on) tread(rival);
  for (const [e, move] of fx.heard.splice(0)) {
    sound?.on(e, move);
    if (!duel.on && (e === 'parry' || e === 'quake' || e === 'slam')) input.phone?.buzz(0, e === 'parry' ? [20, 30, 50] : 90); // felt in the hand
  }
  for (const bits of player.log.splice(0)) if (!duel.on) ui.press(bits);
  second.log.length = 0; if (duel.on) for (const [i, q] of [player, second].entries()) if (q.combo) { const { name, kanji } = q.combo; duel.named(i, q.combo); input.phone?.tell(i, { name, kanji }); q.combo = null; }
  if (player.combo) { const { name, kanji } = player.combo; ui.perform(player.combo); input.phone?.tell(0, { name, kanji }); player.combo = null; }
  for (const [x, z, power] of fx.pulses.splice(0)) curtain.pulse(x, z, power);
  sound?.update(dt, { wind: gust(p.x, p.z), fight: duel.on ? duel.state === 'ready' || duel.state === 'fight' : s.sword.busy && !choosing, spirit: 1 - curtain.wipe, indoor: player.indoor, heat: duel.on ? 1 - Math.min(...duel.men.map((m) => m.health)) / HEALTH : 0,
    fire: Math.min(...lamps.slice(0, 8).map((l) => l.d)), water: Math.hypot(p.x - POND.x, p.z - POND.z) - 9, bell: Math.hypot(p.x - PLACES.bell.x, p.z - PLACES.bell.z) });
  if (!duel.on) sound?.place.update(dt, { x: p.x, z: p.z, wind: gust(p.x, p.z), night: clamp(0.75 - U.uSunDir.value.y * 1.6), winter: U.uWinter.value, truth: U.uTruth.value, indoor: player.indoor ? 1 : 0, sad: 0,
    water: Math.hypot(p.x - POND.x, p.z - POND.z) - 9, mill: Math.hypot(p.x - PLACES.mill.x, p.z - PLACES.mill.z), street: clamp(1 - Math.abs(p.x) / 26) * clamp((82 - p.z) / 10) * clamp((p.z + 10) / 10) });
}


addEventListener('blur', () => { held = 0; });

// ---- quality: six levels, from a gaming computer down to an old office one ----
// pixels: of the finished picture. detail: size of the world under the letters. grass: share of the blades.
const LEVELS = [{ pixels: 3.7e6, detail: 0.8, grass: 1 }, { pixels: 2.1e6, detail: 0.6, grass: 1 }, { pixels: 1.7e6, detail: 0.52, grass: 0.75 }, { pixels: 1.25e6, detail: 0.5, grass: 0.5 }, { pixels: 0.85e6, detail: 0.5, grass: 0.3 }, { pixels: 0.55e6, detail: 0.5, grass: 0.15 }];
// Graphics built into the processor start in the middle instead of stuttering their way down.
const chip = (() => { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); })();
let level = /SwiftShader|Basic Render|llvmpipe/i.test(chip) ? 5 : /Intel(?!.*Arc)|Radeon\(TM\) (Graphics|Vega)|Vega \d|Mali|Adreno/i.test(chip) ? 4 : 1; // the best level must be earned: Pace climbs there when the frame rate holds
function setLevel(n) { const care = Math.max(0, n - 1); level = n; clothCare(simple ? 3 : care); curtain.sharp = care < 3; curtain.shafts = LAKE && care < 2 ? 0.5 : 0; curtain.detail = LEVELS[n].detail; world.quality(LEVELS[n].grass, care); fit(); }
function fit() {
  // A budget of pixels, not a multiple of the window: a huge or very sharp screen must not cost four times as much.
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(LEVELS[level].pixels / (innerWidth * innerHeight))), w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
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

// Moves between the levels by watching the frame rate.
let busy = 0, simple = false; // busy: milliseconds this page itself worked
let frames = 0, clock = 0; const pace = new Pace(LEVELS.length - 1);
function measure(real) {
  frames++; clock += real;
  if (clock < 1) return;
  const fps = frames / clock, work = busy / Math.max(1, fps); frames = clock = busy = 0;
  ui.setFps(Math.round(fps));
  const next = pace.second(fps, work, level);
  if (next !== level) setLevel(next);
  if (pace.simple && !simple) { simple = true; clothCare(3); }
}

let call = 6, time = 0, last = performance.now(), walked = 0;
function step(real) {
  if (sound) { sound.winter = U.uWinter.value > 0.4; }
  const cast = duel.on ? [samurai, rival] : [samurai];
  if (duel.on) duel.update(real); else if (choosing) choose();
  const dt = real * fx.update(real, cast, camera);
  time += dt;
  const calm = clamp(0.7 + samurai.speed * 0.15, 0.7, 1); // he stands still, the world grows quieter
  U.uWind.value = lerp(U.uWind.value, calm, 1 - Math.exp(-dt * 0.8));
  U.uTime.value = time; U.uGust.value += dt * (2.2 + U.uWind.value * 3.4);
  player.update(dt, real, fx);
  if (duel.on) { second.update(dt, real, fx); duel.settle(dt); }
  samurai.shelter = player.indoor;
  for (const s of cast) s.update(dt, time, floorAt);
  if (finale.on && !duel.special) finale.update(real);
  if (duel.on) duel.film(real);
  world.update(dt, time, samurai.position, camera.position, cast);
  lightLamps();
  trail(dt);
  U.uHero.value.copy(samurai.position); U.uEye.value.copy(camera.position);
  curtain.wipe += clamp((state.curtain ? 0 : 1) - curtain.wipe, -real / 1.1, real / 1.1);
  const lens = player.held.has('lens') && state.curtain ? canvas.height * 0.27 : 0;
  curtain.lens.r = lens < 1 && curtain.lens.r < 2 ? 0 : lerp(curtain.lens.r, lens, 1 - Math.exp(-real * 11));
  curtain.lens.x = canvas.width / 2; curtain.lens.y = canvas.height * 0.5;
  Object.assign(curtain, { rush: fx.rush, dim: fx.dim, ink: fx.ink, ghost: Math.max(...cast.map((s) => s.blur)) });
  fx.spirit = U.uSpirit.value = 1 - curtain.wipe; curtain.tick(dt, real);
  // The main shrine calls: every few seconds a slow ring of light crosses the land.
  if (!LAKE && (call += dt) > 9) { call = 0; curtain.pulse(PLACES.hall.x, PLACES.hall.z, 0.95); }
  listen(real);
  walked += samurai.speed * dt;
  if (walked > 9) ui.hint(false);
}
let odd = false, opening = null, landed = false;
function draw() {
  camera.updateMatrixWorld(); scene.updateMatrixWorld(); // once for all passes of this picture
  odd = !odd; const film = victory.playing ? victory : finale.covers && !opening ? finale : null; if (film) return film.draw(scene, camera, U.uSunDir.value); // it covers the whole world
  world.before(renderer, scene, camera, samurai.position);
  // Every second frame is enough for a shadow.
  if (odd) renderShadow(renderer, scene);
  if (opening) opening.draw(scene, camera, U.uSunDir.value); else if (finale.on) finale.draw(scene, camera, U.uSunDir.value); else if (victory.on) victory.draw(scene, camera, U.uSunDir.value); else curtain.render(scene, camera, U.uSunDir.value);
}
function frame(now) {
  const real = (now - last) / 1000; last = now;
  const began = performance.now(), dt = clamp(real, 0.001, 0.05);
  if (player.stage === 1 && !opening) return player.update(dt, dt, fx); // behind the title page nothing needs drawing
  if (real < 0.4 && !finale.on && !victory.on) measure(real); // a hidden tab is not a slow computer, and a film says nothing about the fight
  if (opening && !opening.update(dt)) { opening.dispose(); opening = null; player.frozen = true; }
  if (landed && !opening && player.stage === 0) { landed = false; if (PAGE) enter(PAGE); else menu(); }
  step(dt); draw(); busy += performance.now() - began;
}

ui.set(state);
world.bake(renderer); // the pictures of the distant trees
setLevel(level);
renderer.setAnimationLoop(frame);
// Shaders compile on first use: draw once here, while the front page still covers everything.
await loading(0.9, 'Lighting the lanterns');
// Also what is still invisible, so the first slash does not stutter. Asked politely: the driver compiles on its own threads.
renderer.setRenderTarget(curtain.hidden); const ready = [renderer.compileAsync(scene, camera), curtain.warm(), finale.warm()]; renderer.setRenderTarget(null); await Promise.all([...ready, renderer.compileAsync(curtain.overlay, camera)]);
step(0.016); draw(); await loading(0.97); draw();
victory.warm().catch(() => {}); // not waited for

// What the front page needs. onButton: called when a phone or gamepad button starts the game.
export const game = {
  phone, onButton: null,
  // poster, bare: the title page with and without its kanji. brief: he has seen the opening. From here on the opening carries the picture.
  begin(poster, bare, brief) { landed = true; opening = new Opening({ renderer, curtain, samurai, player, fx, camera, sound: () => sound }, poster, bare, brief); opening.update(0); step(0.001); draw(); },
};
player.waiting = () => game.onButton?.();
if (import.meta.env.DEV) window.kage = { codes: B, frame, state, U, curtain, player, samurai, camera, renderer, game, duel, rival, second, screens, setLevel, get level() { return level; }, get simple() { return simple; }, get opening() { return opening; }, set opening(v) { opening = v; }, step, draw, solid, world, finale, victory, setCurtain, change, scene, fx, Sound, input, get sound() { return sound; } };
