import { PhonePad } from '../kit/phone.js';
import { B, STICK_WALKS } from './buttons.js';

const DPAD_DEAD_ZONE = 0.16;
const SECTOR_STEP = Math.PI / 4;
const SECTOR_HALF = Math.PI / 8;
const SECTOR_HYSTERESIS = (5 * Math.PI) / 180;

const DIRS = [
  B.right,
  B.down | B.right,
  B.down,
  B.down | B.left,
  B.left,
  B.up | B.left,
  B.up,
  B.up | B.right,
];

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

  const scored = layout.buttons.map((btn) => ({
    bit: btn.bit,
    edgeDist: Math.hypot(x - btn.x, y - btn.y) - btn.r,
  }));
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
  const pad = new PhonePad();
  const dpadZone = document.getElementById('dpad-zone');
  const dpadEl = document.getElementById('dpad');
  const buttonsZone = document.getElementById('buttons-zone');
  const statusEl = document.getElementById('status');
  const startBtn = document.getElementById('start');
  const tellEl = document.getElementById('tell');
  const tellKanjiEl = document.getElementById('tell-kanji');
  const tellNameEl = document.getElementById('tell-name');

  const dpadArms = [...dpadEl.querySelectorAll('.dpad-arm')].map((el) => ({
    el,
    bit: Number(el.dataset.bit),
  }));
  const faceButtons = [...buttonsZone.querySelectorAll('.btn')].map((el) => ({
    el,
    bit: Number(el.dataset.bit),
  }));

  const activeRight = new Map();
  let dpadPointerId = null;
  let dpadBitsState = 0;
  let rightBitsState = 0;
  let currentBits = 0;
  let dpadGeom = null;
  let rightLayout = null;
  let tellTimer = 0;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function measureZones() {
    const dRect = dpadEl.getBoundingClientRect();
    dpadGeom = dRect.width > 0
      ? { cx: dRect.left + dRect.width / 2, cy: dRect.top + dRect.height / 2, r: dRect.width / 2 }
      : null;

    const vmin = Math.min(window.innerWidth, window.innerHeight) / 100;
    const chordMargin = 6 * vmin;
    const reach = 8 * vmin;
    rightLayout = {
      chordMargin,
      reach,
      buttons: faceButtons.map(({ el, bit }) => {
        const rect = el.getBoundingClientRect();
        return {
          bit,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          r: rect.width / 2,
        };
      }),
    };
  }

  function renderActiveStates() {
    for (const { el, bit } of dpadArms) {
      el.classList.toggle('is-active', (dpadBitsState & bit) !== 0);
    }
    for (const { el, bit } of faceButtons) {
      const pressed = (rightBitsState & bit) !== 0;
      el.classList.toggle('is-active', pressed);
      el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
  }

  function syncButtons() {
    const next = dpadBitsState | rightBitsState;
    const added = next & ~currentBits;
    const removed = currentBits & ~next;
    if (added === 0 && removed === 0) return;

    currentBits = next;
    if (added) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(8); } catch { /* ignore */ }
      }
      pad.press(added, true);
    }
    if (removed) {
      pad.press(removed, false);
    }
    renderActiveStates();
  }

  function releaseAll() {
    dpadPointerId = null;
    dpadBitsState = 0;
    rightBitsState = 0;
    activeRight.clear();
    syncButtons();
    if (pad.buttons & 255) pad.press(pad.buttons & 255, false); // the stick keeps its mode
  }

  function updateDpad(clientX, clientY) {
    if (!dpadGeom) measureZones();
    if (!dpadGeom || dpadGeom.r <= 0) return;
    const dx = (clientX - dpadGeom.cx) / dpadGeom.r;
    const dy = (clientY - dpadGeom.cy) / dpadGeom.r;
    dpadBitsState = padBits(dx, dy, dpadBitsState);
    syncButtons();
  }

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

  dpadZone.addEventListener('pointerdown', (e) => {
    if (dpadPointerId !== null) return;
    dpadPointerId = e.pointerId;
    try { dpadZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    measureZones();
    updateDpad(e.clientX, e.clientY);
  });

  dpadZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dpadPointerId) return;
    updateDpad(e.clientX, e.clientY);
  });

  function endDpad(e) {
    if (e.pointerId !== dpadPointerId) return;
    dpadPointerId = null;
    dpadBitsState = 0;
    syncButtons();
  }

  dpadZone.addEventListener('pointerup', endDpad);
  dpadZone.addEventListener('pointercancel', endDpad);
  dpadZone.addEventListener('lostpointercapture', endDpad);

  buttonsZone.addEventListener('pointerdown', (e) => {
    try { buttonsZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    measureZones();
    updateRightPointer(e.pointerId, e.clientX, e.clientY);
  });

  buttonsZone.addEventListener('pointermove', (e) => {
    if (!activeRight.has(e.pointerId)) return;
    updateRightPointer(e.pointerId, e.clientX, e.clientY);
  });

  function endRight(e) {
    if (!activeRight.has(e.pointerId)) return;
    activeRight.delete(e.pointerId);
    recomputeRight();
  }

  buttonsZone.addEventListener('pointerup', endRight);
  buttonsZone.addEventListener('pointercancel', endRight);
  buttonsZone.addEventListener('lostpointercapture', endRight);

  // The small stick in the middle: looks around, or walks in any direction when switched over.
  const stick = document.getElementById('stick'), cap = document.getElementById('stick-cap'), mode = document.getElementById('stick-mode');
  let stickFinger = null, stickHome = null, walks = false;
  const tilt = (x, y) => { cap.style.transform = `translate(${x * 42}%, ${y * 42}%)`; pad.stick(x, y); };
  stick.addEventListener('pointerdown', (e) => {
    if (stickFinger !== null) return;
    stickFinger = e.pointerId;
    try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const r = stick.getBoundingClientRect(); stickHome = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width * 0.42 };
    moveStick(e);
  });
  function moveStick(e) {
    if (e.pointerId !== stickFinger) return;
    const x = (e.clientX - stickHome.x) / stickHome.r, y = (e.clientY - stickHome.y) / stickHome.r, far = Math.max(1, Math.hypot(x, y));
    tilt(x / far, y / far);
  }
  function dropStick(e) { if (e.pointerId === stickFinger) { stickFinger = null; tilt(0, 0); } }
  stick.addEventListener('pointermove', moveStick);
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(end, dropStick);
  mode.addEventListener('click', () => { walks = !walks; pad.press(STICK_WALKS, walks); mode.textContent = walks ? 'Stick: walk' : 'Stick: look'; });

  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') releaseAll();
  });
  window.addEventListener('resize', measureZones);
  window.addEventListener('orientationchange', () => {
    releaseAll();
    measureZones();
  });
  document.addEventListener('fullscreenchange', measureZones);

  pad.addEventListener('seat', (e) => {
    setStatus(e.detail?.host ? 'Connected' : 'Waiting for the laptop');
  });
  pad.addEventListener('host', (e) => {
    setStatus(e.detail?.on ? 'Connected' : 'Waiting for the laptop');
  });
  pad.addEventListener('full', () => {
    releaseAll();
    setStatus('Someone else is playing');
  });
  pad.addEventListener('lost', (e) => {
    releaseAll();
    setStatus(e.detail?.replaced ? 'Playing in another tab' : 'Reconnecting…');
  });
  pad.addEventListener('tell', (e) => {
    const { kanji = '', name = '' } = e.detail ?? {};
    tellKanjiEl.textContent = kanji;
    tellNameEl.textContent = name;
    tellEl.classList.add('is-visible');
    clearTimeout(tellTimer);
    tellTimer = setTimeout(() => {
      tellEl.classList.remove('is-visible');
    }, 1600);
  });

  startBtn.addEventListener('click', () => {
    startBtn.hidden = true;
    pad.stick(0, 0); // no tilt steering here
    setStatus('Connecting…');
    pad.start();
    requestAnimationFrame(measureZones);
  });

  // Prevent browser gestures, scrolling, zooming, context menus, and back-swipe navigation.
  const prevent = (e) => e.preventDefault();
  document.addEventListener('contextmenu', prevent);
  document.addEventListener('selectstart', prevent);
  document.addEventListener('dragstart', prevent);
  document.addEventListener('touchmove', prevent, { passive: false });
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('gestureend', prevent, { passive: false });
  window.addEventListener('wheel', prevent, { passive: false });

  try {
    history.pushState({ kagePad: true }, '');
    window.addEventListener('popstate', () => {
      history.pushState({ kagePad: true }, '');
    });
  } catch { /* ignore */ }

  measureZones();
}

if (typeof document !== 'undefined') {
  initController();
}
