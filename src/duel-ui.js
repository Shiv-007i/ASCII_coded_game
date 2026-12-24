import './duel.css';
import { B } from './buttons.js';

const NO_SERVER_TEXT = 'Start the game with npm start to use phones. You can play with keyboard and gamepad.';
const QR_TEXT = 'Scan with both phones';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createDuelUI(root) {
  let activeScreen = null; // 'menu' | 'lobby' | 'hud' | 'over'
  let screenEl = null;
  let hudEl = null;
  let overEl = null;
  let keyHandler = null;
  let cards = [];
  let hudSlots = [];
  let timerEl = null;
  let bannerEl = null;
  let bannerTextEl = null;
  let bannerSubEl = null;
  let comboTimers = [null, null];

  function clearKey() {
    if (keyHandler) {
      window.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
  }

  function clearComboTimers() {
    for (let i = 0; i < comboTimers.length; i++) {
      if (comboTimers[i] !== null) {
        clearTimeout(comboTimers[i]);
        comboTimers[i] = null;
      }
    }
  }

  function visibleButtons() {
    const scope = overEl || screenEl;
    if (!scope) return [];
    return Array.from(scope.querySelectorAll('button')).filter((b) => !b.hidden && !b.disabled);
  }

  function moveFocus(delta) {
    const btns = visibleButtons();
    if (!btns.length) return;
    const idx = btns.indexOf(document.activeElement);
    const next = idx === -1 ? (delta > 0 ? 0 : btns.length - 1) : (idx + delta + btns.length) % btns.length;
    btns[next].focus();
  }

  function clickFocused() {
    const btns = visibleButtons();
    if (!btns.length) return;
    const idx = btns.indexOf(document.activeElement);
    (idx === -1 ? btns[0] : btns[idx]).click();
  }

  function setKeyHandler(fn) {
    clearKey();
    keyHandler = fn;
    window.addEventListener('keydown', keyHandler);
  }

  function resetAll() {
    clearKey();
    clearComboTimers();
    root.replaceChildren();
    activeScreen = null;
    screenEl = null;
    hudEl = null;
    overEl = null;
    cards = [];
    hudSlots = [];
    timerEl = null;
    bannerEl = null;
    bannerTextEl = null;
    bannerSubEl = null;
  }

  const makeChoice = (onPick, id, title, kanji, line, keyLabel) => {
    const btn = el('button', 'duel-choice');
    btn.type = 'button';
    btn.append(
      el('span', 'duel-choice-kanji', kanji),
      el('span', 'duel-choice-title', title),
      el('span', 'duel-choice-line', line),
      el('span', 'duel-choice-key', keyLabel)
    );
    btn.addEventListener('click', () => onPick && onPick(id));
    return btn;
  };

  function menu(onPick) {
    resetAll();
    activeScreen = 'menu';
    const wrap = el('div', 'duel-screen duel-menu');
    const choices = el('div', 'duel-choices');

    const story = makeChoice(onPick, 'story', 'Story', '物語', 'A village lives one evening again and again', '1');
    const mp = makeChoice(onPick, 'multiplayer', 'Multiplayer', '対戦', 'Two phones, two samurai', '2');
    const demo = makeChoice(onPick, 'demo', 'Demo', '演武', 'Walk the world and try every combo', '3');
    choices.append(story, mp, demo);
    wrap.append(choices);
    root.append(wrap);
    screenEl = wrap;
    story.focus();

    setKeyHandler((e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1);
      } else if (['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        onPick && onPick(['story', 'multiplayer', 'demo'][e.key - 1]);
      }
    });
  }

  const makeBack = (onBack) => { const b = el('button', 'duel-btn', 'Back'); b.type = 'button'; b.addEventListener('click', onBack); return b; };
  const arrows = (e, keys = {}) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (step) { e.preventDefault(); moveFocus(step); } else if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  };

  // Before a game for one: keyboard or phone?
  function control({ onPick, onBack }) {
    resetAll(); activeScreen = 'control';
    const wrap = el('div', 'duel-screen duel-control'), choices = el('div', 'duel-choices');
    const keyboard = makeChoice(onPick, 'keyboard', 'Keyboard', '鍵盤', 'Keyboard and mouse, or a gamepad', '1'), phone = makeChoice(onPick, 'phone', 'Phone', '携帯', 'Your phone becomes the controller', '2');
    choices.append(keyboard, phone); wrap.append(el('h2', 'duel-question', 'How do you want to play?'), choices, makeBack(onBack)); root.append(wrap); screenEl = wrap; keyboard.focus();
    setKeyHandler((e) => arrows(e, { 1: () => onPick('keyboard'), 2: () => onPick('phone'), Escape: onBack }));
  }

  // The code for the phone. The game waits here until it has joined. Returns what to call then.
  function connect({ qr, link, online, onBack }) {
    resetAll(); activeScreen = 'connect';
    const wrap = el('div', 'duel-screen duel-control'), box = el('div', 'duel-qr-box duel-connect'), code = el('div', 'duel-qr'), status = el('p', 'duel-connect-status', 'Waiting for your phone'), back = makeBack(onBack), steps = el('ol', 'duel-steps');
    code.innerHTML = qr; // SVG string generated by our own server
    for (const s of ['Scan the code with your phone camera', online ? 'Open the link' : 'Use the same Wi-Fi, open the link and accept the warning', 'Turn the phone sideways and tap to begin']) steps.append(el('li', '', s));
    status.setAttribute('role', 'status'); box.append(code, steps, el('p', 'duel-qr-link', link), status); wrap.append(el('h2', 'duel-question', 'Connect your phone'), box, back); root.append(wrap); screenEl = wrap; back.focus();
    setKeyHandler((e) => arrows(e, { Escape: onBack }));
    return () => { status.textContent = 'Phone connected'; box.classList.add('is-ready'); back.disabled = true; };
  }

  function lobby({ qr, link, online, fighters, onBack }) {
    resetAll();
    activeScreen = 'lobby';
    const wrap = el('div', 'duel-screen duel-lobby');
    const grid = el('div', 'duel-lobby-grid');

    const makeCard = (fighter) => {
      const card = el('div', 'duel-card');
      if (fighter.color) card.style.setProperty('--aura', fighter.color);
      const statusEl = el('div', 'duel-card-status', 'Waiting');
      card.append(
        el('div', 'duel-card-kanji', fighter.kanji || ''),
        el('div', 'duel-card-name', fighter.name || ''),
        el('div', 'duel-card-title', fighter.title || ''),
        statusEl
      );
      return { card, statusEl };
    };

    const c0 = makeCard(fighters[0] || {});
    const c1 = makeCard(fighters[1] || {});
    cards = [c0, c1];

    const center = el('div', 'duel-qr-box');
    if (qr) {
      const qrWrap = el('div', 'duel-qr');
      // SVG string generated by our own server.
      qrWrap.innerHTML = qr;
      center.append(qrWrap, el('p', 'duel-qr-text', online ? QR_TEXT : `${QR_TEXT}, on the same Wi-Fi`));
      if (link) center.append(el('p', 'duel-qr-link', link));
    } else {
      center.append(el('p', 'duel-qr-text', NO_SERVER_TEXT));
    }

    grid.append(c0.card, center, c1.card);

    const foot = el('div', 'duel-lobby-foot');
    const backBtn = el('button', 'duel-btn', 'Back');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => onBack && onBack());
    foot.append(backBtn);

    wrap.append(grid, foot);
    root.append(wrap);
    screenEl = wrap;
    backBtn.focus();

    setKeyHandler((e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1);
      }
    });

  }

  function slot(i, { status, ready }) {
    const c = cards[i];
    if (!c) return;
    if (status !== undefined) c.statusEl.textContent = status;
    c.card.classList.toggle('is-ready', Boolean(ready));
  }

  function hud({ fighters }) {
    resetAll();
    activeScreen = 'hud';
    const wrap = el('div', 'duel-screen duel-hud');

    timerEl = el('div', 'duel-timer', '99');
    wrap.append(timerEl);

    hudSlots = [0, 1].map((i) => {
      const f = (fighters && fighters[i]) || {};
      const box = el('div', `duel-fighter duel-fighter-${i}`);
      if (f.color) box.style.setProperty('--aura', f.color);

      const meta = el('div', 'duel-meta');
      const id = el('div', 'duel-identity');
      id.append(
        el('span', 'duel-name', f.name || ''),
        el('span', 'duel-kanji', f.kanji || '')
      );

      const winsWrap = el('div', 'duel-wins');
      const diamonds = [el('span', 'duel-diamond'), el('span', 'duel-diamond')];
      winsWrap.append(diamonds[0], diamonds[1]);
      meta.append(id, winsWrap);

      const track = el('div', 'duel-bar-track');
      track.setAttribute('role', 'meter');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-valuenow', '100');
      const trail = el('div', 'duel-bar-trail');
      const fill = el('div', 'duel-bar-fill');
      track.append(trail, fill);

      const comboEl = el('div', 'duel-combo');
      box.append(meta, track, comboEl);
      wrap.append(box);
      return { track, trail, fill, diamonds, comboEl, value: 1 };
    });

    bannerEl = el('div', 'duel-banner');
    bannerEl.setAttribute('aria-live', 'polite');
    bannerTextEl = el('div', 'duel-banner-text');
    bannerSubEl = el('div', 'duel-banner-sub');
    bannerEl.append(bannerTextEl, bannerSubEl);
    wrap.append(bannerEl);

    root.append(wrap);
    hudEl = wrap;
    screenEl = wrap;
  }

  function health(i, value) {
    const s = hudSlots[i];
    if (!s) return;
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    const prev = s.value;
    s.value = v;
    s.fill.style.transform = `scaleX(${v})`;
    // Jump trail immediately on heal/reset so it does not lag behind the new round.
    if (v > prev) {
      s.trail.style.transition = 'none';
      s.trail.style.transform = `scaleX(${v})`;
      void s.trail.offsetWidth;
      s.trail.style.transition = '';
    } else {
      s.trail.style.transform = `scaleX(${v})`;
    }
    s.track.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    s.track.classList.toggle('is-low', v < 0.25);
  }

  function wins(i, n) {
    const s = hudSlots[i];
    if (!s) return;
    for (let k = 0; k < s.diamonds.length; k++) {
      s.diamonds[k].classList.toggle('is-won', k < n);
    }
  }

  function timer(seconds) {
    if (!timerEl) return;
    const n = Math.max(0, Math.floor(seconds));
    timerEl.textContent = String(n);
    timerEl.classList.toggle('is-low', n < 10);
  }

  function banner(text, sub = '', color = '') {
    if (!bannerEl) return;
    if (!text) {
      bannerEl.classList.remove('is-showing');
      bannerTextEl.textContent = '';
      bannerSubEl.textContent = '';
      bannerEl.style.removeProperty('--aura');
      return;
    }
    if (color) bannerEl.style.setProperty('--aura', color);
    else bannerEl.style.removeProperty('--aura');
    bannerTextEl.textContent = text;
    bannerSubEl.textContent = sub;
    bannerEl.classList.remove('is-showing');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('is-showing');
  }

  function combo(i, hits, damage) {
    const s = hudSlots[i];
    if (!s) return;
    if (comboTimers[i] !== null) {
      clearTimeout(comboTimers[i]);
      comboTimers[i] = null;
    }
    const label = hits === 1 ? '1 hit' : `${hits} hits`;
    s.comboEl.textContent = `${label}  ${damage}`;
    s.comboEl.classList.add('is-showing');
    comboTimers[i] = setTimeout(() => {
      s.comboEl.classList.remove('is-showing');
      comboTimers[i] = null;
    }, 1200);
  }

  function over({ name, color, onRematch, onMenu }) {
    if (!hudEl) resetAll();
    else if (overEl) { overEl.remove(); overEl = null; }
    activeScreen = 'over';

    const wrap = el('div', 'duel-screen duel-over');
    const panel = el('div', 'duel-over-panel');
    if (color) panel.style.setProperty('--aura', color);

    const title = el('h2', 'duel-over-title', `${name} wins`);
    const actions = el('div', 'duel-over-actions');
    const rematchBtn = el('button', 'duel-btn', 'Rematch');
    rematchBtn.type = 'button';
    rematchBtn.addEventListener('click', () => onRematch && onRematch());

    const menuBtn = el('button', 'duel-btn', 'Menu');
    menuBtn.type = 'button';
    menuBtn.addEventListener('click', () => onMenu && onMenu());

    actions.append(rematchBtn, menuBtn);
    panel.append(title, actions);
    wrap.append(panel);
    root.append(wrap);
    overEl = wrap;
    rematchBtn.focus();

    setKeyHandler((e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1);
      }
    });
  }

  function steer(bits) {
    if (!['menu', 'control', 'connect', 'lobby', 'over'].includes(activeScreen)) return;
    if (!visibleButtons().length) return;
    if (bits & (B.left | B.up)) moveFocus(-1);
    else if (bits & (B.right | B.down)) moveFocus(1);
    if (bits & (B.cross | B.square)) clickFocused();
  }

  // The entrance: a fighter's name, written large at his side. -1 takes it away.
  function herald(i, look) {
    root.querySelector('.duel-herald')?.remove();
    if (i < 0) return;
    const card = el('div', `duel-herald duel-herald-${i}`);
    card.style.setProperty('--aura', look.aura);
    card.append(el('span', 'duel-herald-kanji', look.kanji), el('span', 'duel-herald-name', look.name), el('span', 'duel-herald-title', look.title));
    root.append(card);
  }

  function hide() {
    resetAll();
  }

  return { menu, control, connect, lobby, slot, hud, health, wins, timer, banner, combo, over, steer, herald, hide };
}
