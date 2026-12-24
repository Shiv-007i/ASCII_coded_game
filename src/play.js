import { PhonePad } from '../kit/phone.js';
import { B, STICK_WALKS, RUN, RECENTER } from './buttons.js';

const DPAD_DEAD_ZONE = 0.16;
const STICK_SIZE = 0.44;
const SECTOR_STEP = Math.PI / 4;
const SECTOR_HALF = Math.PI / 8;
const SECTOR_HYSTERESIS = (5 * Math.PI) / 180;
const HELD_MASK = 255 | RUN;
const SIZE_MAP = { S: 0.88, M: 1, L: 1.12 };
const SIZE_KEY = 'kage-size';
const BUZZ_KEY = 'kage-buzz';
const DOUBLE_TAP_MS = 320;
const RECENTER_PULSE_MS = 60;
const CAM_DRAG_THRESHOLD = 6;
const CAM_STICK_DEAD_ZONE = 0.12;
const CAM_STICK_YAW_RATE = 1.15;
const CAM_STICK_PITCH_RATE = 0.75;
const CAM_STICK_MAX_DT = 0.05;
const DIRS = [B.right, B.down | B.right, B.down, B.down | B.left, B.left, B.up | B.left, B.up, B.up | B.right];
const SHOULDER_BITS = { l2: B.cross | B.circle, l1: B.circle, r1: B.square | B.triangle, r2: RUN };
const END_EVENTS = ['pointerup', 'pointercancel', 'lostpointercapture'];

function readStore(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeStore(key, val) { try { localStorage.setItem(key, val); } catch { /* private tab */ } }
function isOppositeButtons(a, b) {
  const pair = a | b;
  return pair === (B.triangle | B.cross) || pair === (B.square | B.circle);
}

/**
 * Map normalized d-pad offset (dx, dy in radius units) to directional bits,
 * applying a 16% dead zone and slight angular hysteresis around sector borders.
 */
export function padBits(dx, dy, previousBits = 0) {
  const r = Math.hypot(dx, dy);
  if (!Number.isFinite(r) || r < DPAD_DEAD_ZONE) return 0;
  let angle = Math.atan2(dy, dx);
  if (angle < 0) angle += Math.PI * 2;
  const prevIdx = DIRS.indexOf(previousBits);
  if (prevIdx !== -1) {
    let diff = Math.abs(angle - prevIdx * SECTOR_STEP);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff <= SECTOR_HALF + SECTOR_HYSTERESIS) return previousBits;
  }
  return DIRS[Math.round(angle / SECTOR_STEP) & 7];
}

/**
 * Map pointer position (x, y) against a face-button layout { buttons, chordMargin, reach }
 * to the pressed button bitmask, supporting chords between two neighbouring buttons.
 */
export function buttonBits(x, y, layout) {
  if (!layout?.buttons?.length || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const chordMargin = layout.chordMargin ?? 0;
  const reach = layout.reach ?? chordMargin;
  const scored = layout.buttons.map((btn) => ({ bit: btn.bit, edgeDist: Math.hypot(x - btn.x, y - btn.y) - btn.r }));
  scored.sort((a, b) => a.edgeDist - b.edgeDist);
  const withinChord = scored.filter((item) => item.edgeDist <= chordMargin);
  if (withinChord.length >= 2) {
    const first = withinChord[0].bit;
    const neighbour = withinChord.slice(1).find((item) => !isOppositeButtons(first, item.bit));
    return neighbour ? first | neighbour.bit : first;
  }
  if (withinChord.length === 1) return withinChord[0].bit;
  return scored[0].edgeDist <= reach ? scored[0].bit : 0;
}

function initController() {
  const $ = (id) => document.getElementById(id);
  const pad = new PhonePad();
  const dpadZone = $('dpad-zone'), dpadEl = $('dpad'), buttonsZone = $('buttons-zone');
  const cameraPad = $('camera-pad'), statusEl = $('status'), startBtn = $('start');
  const tellEl = $('tell'), tellKanjiEl = $('tell-kanji'), tellNameEl = $('tell-name');
  const cap = $('stick-cap'), gearBtn = $('gear'), settingsEl = $('settings'), settingsClose = $('settings-close');
  const camStick = $('cam-stick'), camStickCap = $('cam-stick-cap');
  const storyActEl = $('story-act'), storyActTextEl = $('story-act-text');
  const sizeBtns = [...settingsEl.querySelectorAll('[data-size]')];
  const buzzBtns = [...settingsEl.querySelectorAll('[data-buzz]')];
  const dpadArms = [...dpadEl.querySelectorAll('.dpad-arm')].map((el) => ({ el, bit: Number(el.dataset.bit) }));
  const faceButtons = [...buttonsZone.querySelectorAll('.btn')].map((el) => ({ el, bit: Number(el.dataset.bit) }));
  const shoulderButtons = [...document.querySelectorAll('.shoulder')].map((el) => ({
    el, id: el.dataset.shoulder, bit: SHOULDER_BITS[el.dataset.shoulder] ?? 0, rect: null,
  }));

  const activeRight = new Map();
  const activeShoulders = new Map();
  let dpadPointerId = null, onStick = false;
  let dpadBitsState = 0, rightBitsState = 0, shoulderBitsState = 0, currentBits = 0;
  let dpadGeom = null, rightLayout = null, camStickGeom = null;
  let tellTimer = 0, recenterTimer = 0, recenterGlowTimer = 0, buzzOn = true;
  let camPointerId = null, camStartX = 0, camStartY = 0, camLastX = 0, camLastY = 0;
  let camAccX = 0, camAccY = 0, camRaf = 0, camMoved = false, camLastTap = 0;
  let camStickPointerId = null, camStickStartX = 0, camStickStartY = 0;
  let camStickX = 0, camStickY = 0, camStickRaf = 0, camStickLastTime = 0, camStickMoved = false;

  const setStatus = (text) => { statusEl.textContent = text; };
  function setAct(text) {
    const clean = text.trim();
    storyActTextEl.textContent = clean;
    storyActEl.hidden = !clean;
  }
  function buzz(ms = 8) {
    if (!buzzOn || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try { navigator.vibrate(ms); } catch { /* ignore */ }
  }

  function applySize(key, save = true) {
    const norm = String(key ?? 'M').toUpperCase();
    const chosen = Object.hasOwn(SIZE_MAP, norm) ? norm : 'M';
    document.documentElement.style.setProperty('--k', String(SIZE_MAP[chosen]));
    for (const btn of sizeBtns) btn.setAttribute('aria-pressed', btn.dataset.size === chosen ? 'true' : 'false');
    if (save) writeStore(SIZE_KEY, chosen);
    requestAnimationFrame(measureZones);
  }

  function applyBuzz(enabled, save = true) {
    buzzOn = Boolean(enabled);
    window.kageQuiet = !buzzOn;
    for (const btn of buzzBtns) btn.setAttribute('aria-pressed', (btn.dataset.buzz === 'on') === buzzOn ? 'true' : 'false');
    if (save) writeStore(BUZZ_KEY, buzzOn ? 'on' : 'off');
  }

  function measureZones() {
    const dRect = dpadEl.getBoundingClientRect();
    dpadGeom = dRect.width > 0 ? { cx: dRect.left + dRect.width / 2, cy: dRect.top + dRect.height / 2, r: dRect.width / 2 } : null;
    const vmin = Math.min(window.innerWidth, window.innerHeight) / 100;
    rightLayout = {
      chordMargin: 6 * vmin,
      reach: 8 * vmin,
      buttons: faceButtons.map(({ el, bit }) => {
        const rect = el.getBoundingClientRect();
        return { bit, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: rect.width / 2 };
      }),
    };
    for (const item of shoulderButtons) item.rect = item.el.getBoundingClientRect();
    const sRect = camStick.getBoundingClientRect();
    camStickGeom = sRect.width > 0
      ? { cx: sRect.left + sRect.width / 2, cy: sRect.top + sRect.height / 2, r: sRect.width / 2 }
      : null;
  }

  function renderActiveStates() {
    for (const { el, bit } of dpadArms) el.classList.toggle('is-active', (dpadBitsState & bit) !== 0);
    for (const { el, bit } of faceButtons) {
      const pressed = (rightBitsState & bit) !== 0;
      el.classList.toggle('is-active', pressed);
      el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
    const heldIds = new Set([...activeShoulders.values()].map((item) => item.id));
    for (const { el, id } of shoulderButtons) {
      const pressed = heldIds.has(id);
      el.classList.toggle('is-active', pressed);
      el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
  }

  function syncButtons() {
    const next = dpadBitsState | rightBitsState | shoulderBitsState;
    const added = next & ~currentBits;
    const removed = currentBits & ~next;
    if (added === 0 && removed === 0) return renderActiveStates();
    currentBits = next;
    if (added) { buzz(8); pad.press(added, true); }
    if (removed) pad.press(removed, false);
    renderActiveStates();
  }

  function stopCamStick() {
    camStickPointerId = null;
    if (camStickRaf) { cancelAnimationFrame(camStickRaf); camStickRaf = 0; }
    camStickX = camStickY = 0;
    camStickCap.style.transform = '';
    camStick.classList.remove('is-active');
  }

  function releaseAll() {
    dpadPointerId = null;
    if (onStick) { onStick = false; tilt(0, 0); }
    camPointerId = null;
    if (camRaf) { cancelAnimationFrame(camRaf); camRaf = 0; }
    camAccX = camAccY = 0;
    cameraPad.classList.remove('is-active');
    stopCamStick();
    if (recenterTimer) { clearTimeout(recenterTimer); recenterTimer = 0; pad.press(RECENTER, false); }
    dpadBitsState = rightBitsState = shoulderBitsState = 0;
    activeRight.clear();
    activeShoulders.clear();
    syncButtons();
    if (pad.buttons & HELD_MASK) pad.press(pad.buttons & HELD_MASK, false);
  }

  function tilt(x, y) {
    cap.style.transform = `translate(${x * 55}%, ${y * 55}%)`;
    pad.press(STICK_WALKS, x !== 0 || y !== 0);
    pad.stick(x, y);
  }
  function updateDpad(clientX, clientY) {
    if (!dpadGeom) measureZones();
    if (!dpadGeom || dpadGeom.r <= 0) return;
    dpadBitsState = padBits((clientX - dpadGeom.cx) / dpadGeom.r, (clientY - dpadGeom.cy) / dpadGeom.r, dpadBitsState);
    syncButtons();
  }
  function trackDpad(e) {
    if (!onStick) return updateDpad(e.clientX, e.clientY);
    const r = dpadGeom.r * 0.5;
    const x = (e.clientX - dpadGeom.cx) / r, y = (e.clientY - dpadGeom.cy) / r;
    const far = Math.max(1, Math.hypot(x, y));
    tilt(x / far, y / far);
  }
  dpadZone.addEventListener('pointerdown', (e) => {
    if (dpadPointerId !== null) return;
    dpadPointerId = e.pointerId;
    try { dpadZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    measureZones();
    if (!dpadGeom) return;
    onStick = Math.hypot(e.clientX - dpadGeom.cx, e.clientY - dpadGeom.cy) < dpadGeom.r * STICK_SIZE;
    trackDpad(e);
  });
  dpadZone.addEventListener('pointermove', (e) => { if (e.pointerId === dpadPointerId) trackDpad(e); });
  function endDpad(e) {
    if (e.pointerId !== dpadPointerId) return;
    dpadPointerId = null;
    dpadBitsState = 0;
    if (onStick) { onStick = false; tilt(0, 0); }
    syncButtons();
  }
  for (const ev of END_EVENTS) dpadZone.addEventListener(ev, endDpad);

  function recomputeRight() {
    let bits = 0;
    for (const b of activeRight.values()) bits |= b;
    rightBitsState = bits;
    syncButtons();
  }
  function updateRightPointer(pointerId, clientX, clientY) {
    if (!rightLayout) measureZones();
    activeRight.set(pointerId, buttonBits(clientX, clientY, rightLayout));
    recomputeRight();
  }
  buttonsZone.addEventListener('pointerdown', (e) => {
    try { buttonsZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    measureZones();
    updateRightPointer(e.pointerId, e.clientX, e.clientY);
  });
  buttonsZone.addEventListener('pointermove', (e) => {
    if (activeRight.has(e.pointerId)) updateRightPointer(e.pointerId, e.clientX, e.clientY);
  });
  function endRight(e) { if (activeRight.delete(e.pointerId)) recomputeRight(); }
  for (const ev of END_EVENTS) buttonsZone.addEventListener(ev, endRight);

  // Shoulder buttons: multi-touch, instant pointerdown, slide between neighbours
  function shoulderAt(x, y) {
    return shoulderButtons.find(({ rect: r }) => (
      r && x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 4 && y <= r.bottom + 8
    )) ?? null;
  }
  function recomputeShoulders() {
    let bits = 0;
    for (const item of activeShoulders.values()) bits |= item.bit;
    shoulderBitsState = bits;
    syncButtons();
  }
  function endShoulder(e) { if (activeShoulders.delete(e.pointerId)) recomputeShoulders(); }
  for (const item of shoulderButtons) {
    item.el.addEventListener('pointerdown', (e) => {
      try { item.el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      measureZones();
      activeShoulders.set(e.pointerId, item);
      recomputeShoulders();
    });
    item.el.addEventListener('pointermove', (e) => {
      if (!activeShoulders.has(e.pointerId)) return;
      const hit = shoulderAt(e.clientX, e.clientY);
      if (hit && hit !== activeShoulders.get(e.pointerId)) {
        activeShoulders.set(e.pointerId, hit);
        recomputeShoulders();
      }
    });
    for (const ev of END_EVENTS) item.el.addEventListener(ev, endShoulder);
  }

  // Shared double-tap recenter pulse for camera pad and story camera stick
  function tapRecenter(el) {
    const now = performance.now();
    if (now - camLastTap <= DOUBLE_TAP_MS) {
      camLastTap = 0;
      buzz(8);
      pad.press(RECENTER, true);
      clearTimeout(recenterTimer);
      recenterTimer = setTimeout(() => { recenterTimer = 0; pad.press(RECENTER, false); }, RECENTER_PULSE_MS);
      el.classList.add('is-recentering');
      clearTimeout(recenterGlowTimer);
      recenterGlowTimer = setTimeout(() => {
        cameraPad.classList.remove('is-recentering');
        camStick.classList.remove('is-recentering');
      }, 180);
    } else {
      camLastTap = now;
    }
  }

  // Camera drag pad: accumulated delta in fractions of screen height + double tap recenter
  function flushCamera() {
    camRaf = 0;
    if (!camMoved || (camAccX === 0 && camAccY === 0)) return;
    const h = window.innerHeight || 1;
    const dx = camAccX / h, dy = camAccY / h;
    camAccX = camAccY = 0;
    pad.look(dx, dy);
  }
  cameraPad.addEventListener('pointerdown', (e) => {
    if (camPointerId !== null) return;
    camPointerId = e.pointerId;
    try { cameraPad.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    camStartX = camLastX = e.clientX;
    camStartY = camLastY = e.clientY;
    camAccX = camAccY = 0;
    camMoved = false;
    cameraPad.classList.add('is-active');
  });
  cameraPad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== camPointerId) return;
    camAccX += e.clientX - camLastX;
    camAccY += e.clientY - camLastY;
    camLastX = e.clientX;
    camLastY = e.clientY;
    if (!camMoved && Math.hypot(e.clientX - camStartX, e.clientY - camStartY) > CAM_DRAG_THRESHOLD) camMoved = true;
    if (camMoved && !camRaf) camRaf = requestAnimationFrame(flushCamera);
  });
  function endCamera(e) {
    if (e.pointerId !== camPointerId) return;
    camPointerId = null;
    if (camRaf) { cancelAnimationFrame(camRaf); camRaf = 0; }
    if (camMoved) flushCamera();
    camAccX = camAccY = 0;
    cameraPad.classList.remove('is-active');
    if (e.type !== 'pointerup' || camMoved) return;
    tapRecenter(cameraPad);
  }
  for (const ev of END_EVENTS) cameraPad.addEventListener(ev, endCamera);

  // Story camera stick: owns its pointer independently of the face buttons, turns camera via rAF
  function updateCamStick(clientX, clientY) {
    if (!camStickGeom) measureZones();
    if (!camStickGeom || camStickGeom.r <= 0) return;
    const rx = (clientX - camStickGeom.cx) / camStickGeom.r;
    const ry = (clientY - camStickGeom.cy) / camStickGeom.r;
    const mag = Math.hypot(rx, ry);
    const clamped = Math.max(1, mag);
    const nx = rx / clamped, ny = ry / clamped;
    camStickCap.style.transform = `translate(${nx * 55}%, ${ny * 55}%)`;
    if (mag < CAM_STICK_DEAD_ZONE) {
      camStickX = camStickY = 0;
    } else {
      camStickX = nx;
      camStickY = ny;
    }
    if (!camStickMoved && Math.hypot(clientX - camStickStartX, clientY - camStickStartY) > CAM_DRAG_THRESHOLD) {
      camStickMoved = true;
    }
  }
  function stepCamStick(now) {
    camStickRaf = 0;
    if (camStickPointerId === null) return;
    const dt = Math.min(CAM_STICK_MAX_DT, Math.max(0, (now - camStickLastTime) / 1000));
    camStickLastTime = now;
    if ((camStickX !== 0 || camStickY !== 0) && dt > 0) {
      pad.look(
        camStickX * Math.abs(camStickX) * CAM_STICK_YAW_RATE * dt,
        camStickY * Math.abs(camStickY) * CAM_STICK_PITCH_RATE * dt,
      );
    }
    camStickRaf = requestAnimationFrame(stepCamStick);
  }
  camStick.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (camStickPointerId !== null) return;
    camStickPointerId = e.pointerId;
    try { camStick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    measureZones();
    camStickStartX = e.clientX;
    camStickStartY = e.clientY;
    camStickMoved = false;
    camStick.classList.add('is-active');
    updateCamStick(e.clientX, e.clientY);
    camStickLastTime = performance.now();
    camStickRaf = requestAnimationFrame(stepCamStick);
  });
  camStick.addEventListener('pointermove', (e) => {
    e.stopPropagation();
    if (e.pointerId === camStickPointerId) updateCamStick(e.clientX, e.clientY);
  });
  function endCamStick(e) {
    e.stopPropagation();
    if (e.pointerId !== camStickPointerId) return;
    const wasTap = e.type === 'pointerup' && !camStickMoved;
    stopCamStick();
    if (wasTap) tapRecenter(camStick);
  }
  for (const ev of END_EVENTS) camStick.addEventListener(ev, endCamStick);

  // Settings sheet
  function setSettingsOpen(open) {
    if (open) releaseAll();
    settingsEl.hidden = !open;
    gearBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) requestAnimationFrame(measureZones);
  }
  gearBtn.addEventListener('click', () => setSettingsOpen(settingsEl.hidden));
  settingsClose.addEventListener('click', () => setSettingsOpen(false));
  settingsEl.addEventListener('click', (e) => { if (e.target === settingsEl) setSettingsOpen(false); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !settingsEl.hidden) setSettingsOpen(false); });
  for (const btn of sizeBtns) btn.addEventListener('click', () => applySize(btn.dataset.size));
  for (const btn of buzzBtns) btn.addEventListener('click', () => applyBuzz(btn.dataset.buzz === 'on'));

  // Pad lifecycle & events
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') releaseAll(); });
  window.addEventListener('resize', measureZones);
  window.addEventListener('orientationchange', () => { releaseAll(); measureZones(); });
  document.addEventListener('fullscreenchange', measureZones);

  pad.addEventListener('seat', (e) => { if (!e.detail?.host) setStatus('Waiting for the laptop'); });
  pad.addEventListener('host', (e) => { if (!e.detail?.on) setStatus('Waiting for the laptop'); });
  pad.addEventListener('full', () => { releaseAll(); setStatus('Someone else is playing'); });
  pad.addEventListener('lost', (e) => { releaseAll(); setStatus(e.detail?.replaced ? 'Playing in another tab' : 'Reconnecting…'); });
  pad.addEventListener('tell', (e) => {
    const { kanji = '', name = '', fighter, mode, act } = e.detail ?? {};
    if (mode === 'story' || mode === 'fight') {
      const story = mode === 'story';
      document.body.classList.toggle('story', story);
      if (!story) setAct('');
      camLastTap = 0;
      releaseAll();
      measureZones();
      return;
    }
    if (typeof act === 'string') {
      setAct(act);
      return;
    }
    if (fighter) {
      document.documentElement.style.setProperty('--aura', fighter.aura);
      document.body.classList.add('has-aura');
      document.querySelector('meta[name=theme-color]').content = fighter.aura;
      document.querySelector('.brand-kanji').textContent = fighter.kanji;
      document.querySelector('.brand-title').textContent = fighter.name;
      setStatus('You are ' + fighter.name);
      return;
    }
    tellKanjiEl.textContent = kanji;
    tellNameEl.textContent = name;
    tellEl.classList.add('is-visible');
    clearTimeout(tellTimer);
    tellTimer = setTimeout(() => tellEl.classList.remove('is-visible'), 1600);
  });

  startBtn.addEventListener('click', () => {
    startBtn.hidden = true;
    pad.stick(0, 0);
    setStatus('Connecting…');
    pad.start();
    requestAnimationFrame(measureZones);
  });

  // Prevent browser gestures, scrolling, zooming, context menus, and back-swipe navigation.
  const prevent = (e) => e.preventDefault();
  for (const ev of ['contextmenu', 'selectstart', 'dragstart']) document.addEventListener(ev, prevent);
  for (const ev of ['touchmove', 'gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, prevent, { passive: false });
  window.addEventListener('wheel', prevent, { passive: false });
  try {
    history.pushState({ kagePad: true }, '');
    window.addEventListener('popstate', () => history.pushState({ kagePad: true }, ''));
  } catch { /* ignore */ }

  applySize(readStore(SIZE_KEY) ?? 'M', false);
  const savedBuzz = readStore(BUZZ_KEY);
  applyBuzz(savedBuzz !== 'off' && savedBuzz !== '0' && savedBuzz !== 'false', false);
  measureZones();
}

if (typeof document !== 'undefined') initController();
