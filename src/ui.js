import { B } from './buttons.js';
import { COMBOS } from './combos.js';

const HINTS = [
  [['WASD'], 'move, twice to run'],
  [['J'], '□'],
  [['I'], '△'],
  [['K'], '✕ roll, jump'],
  [['L'], '○ guard'],
  [['Mouse'], 'look'],
  [['C'], 'curtain'],
  [['V'], 'lens'],
  [['R'], 'rest'],
  [['M'], 'mute'],
  [['H'], 'panels'],
];

const SIGN = { S: '□', T: '△', X: '✕', O: '○' };
const WHERE = { u: '▲', d: '▼', h: '◀▶', q: '▼▶', uu: '▲▲', r: '✕ then', g: 'hold ○', a: 'jump' };
const COLOR = { '□': 'square', '△': 'triangle', '✕': 'cross', '○': 'circle' };
// 'u+S S' becomes ▲ □ □, with every button in its own colour.
const signs = (steps) => steps.flatMap((step) => {
  const [where, button] = step.includes('+') ? step.split('+') : ['', step];
  return [WHERE[where], ...[...button].flatMap((b, i) => (i ? ['+', SIGN[b]] : [SIGN[b]]))].filter(Boolean);
});
const signEls = (list) => list.map((s) => el('span', { className: `sign ${COLOR[s] ?? ''}` }, s));

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'className') node.className = value;
    else if (key in node && !key.includes('-')) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child != null) node.append(child);
  }
  return node;
}

export function createUI({ onCurtain, onChange } = {}) {
  const root = document.getElementById('ui');
  if (!root) throw new Error('Missing #ui container');
  root.replaceChildren();

  let controlsOpen = true;
  let movesOpen = typeof window !== 'undefined' ? window.innerWidth >= 820 : true;
  let curtainOn = false;
  let lastFps = '';
  let fromPointer = false;
  let failBox = null;
  let captionTimer = null;

  const pct = (v) => `${Math.round(v * 100)}%`;
  const raw = (v) => String(v);
  const sliders = {};

  function blurIfPointer(target) {
    if (fromPointer) {
      fromPointer = false;
      target.blur();
    }
  }

  function slider(name, label, min, max, step, format = raw) {
    const id = `kage-${name}`;
    const valueEl = el('span', { className: 'size-val' }, format(min));
    const input = el('input', {
      id,
      className: 'range',
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(min),
    });
    const row = el(
      'div',
      { className: 'row' },
      el('label', { className: 'row-inline label', for: id }, el('span', {}, label), valueEl),
      input
    );

    input.addEventListener('input', () => {
      const val = Number(input.value);
      valueEl.textContent = format(val);
      onChange?.(name, val);
    });
    input.addEventListener('change', () => blurIfPointer(input));
    input.addEventListener('pointerup', () => blurIfPointer(input));

    function setValue(val) {
      input.value = String(val);
      valueEl.textContent = format(Number(input.value));
    }

    function setDisabled(disabled) {
      input.disabled = disabled;
      row.classList.toggle('is-disabled', disabled);
    }

    sliders[name] = { setValue, setDisabled };
    return row;
  }

  const toggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'panel-toggle',
      'aria-expanded': 'true',
      'aria-controls': 'kage-panel',
      'aria-label': 'Toggle controls panel',
    },
    el('span', { 'aria-hidden': 'true' }, '−')
  );

  const curtainSwitch = el(
    'button',
    {
      type: 'button',
      className: 'switch',
      role: 'switch',
      'aria-checked': 'false',
      'aria-labelledby': 'kage-curtain-label',
    },
    'Off'
  );

  const curtainRow = el(
    'div',
    { className: 'row row-inline' },
    el('span', { id: 'kage-curtain-label', className: 'label' }, 'Curtain'),
    curtainSwitch
  );

  const curtainSliderRows = [
    slider('text', 'Text strength', 0, 1, 0.05, pct),
    slider('size', 'Character size', 10, 28, 1, raw),
    slider('glow', 'Letter glow', 0, 1.5, 0.05, pct),
    slider('dusk', 'Darkness', 0, 1, 0.05, pct),
  ];

  const soundSliderRows = [
    slider('music', 'Music', 0, 1, 0.05, pct),
    slider('sounds', 'Effects', 0, 1, 0.05, pct),
  ];

  const fpsReadout = el('div', { className: 'fps', 'aria-hidden': 'true' }, '-- fps');

  const panel = el(
    'section',
    { id: 'kage-panel', className: 'panel', 'aria-label': 'KAGE controls' },
    el('h1', { className: 'panel-title' }, 'KAGE ', el('span', { lang: 'ja' }, '影')),
    el('h2', { className: 'group-title' }, 'Curtain'),
    curtainRow,
    ...curtainSliderRows,
    el('h2', { className: 'group-title' }, 'Sound'),
    ...soundSliderRows,
    fpsReadout
  );

  const dock = el('div', { className: 'dock' }, toggleBtn, panel);

  const movesToggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'panel-toggle',
      'aria-expanded': String(movesOpen),
      'aria-controls': 'moves-panel',
      'aria-label': 'Toggle moves panel',
    },
    el('span', { 'aria-hidden': 'true' }, movesOpen ? '−' : '+')
  );

  const moveRows = new Map(); // combo -> its row
  const groups = [...new Set(COMBOS.map((c) => c.group))];
  const moveListEl = el('div', { className: 'moves-list' }, ...groups.flatMap((group) => [
    el('h3', { className: 'group-title' }, group),
    el('ul', {}, ...COMBOS.filter((c) => c.group === group && !c.hidden).map((combo) => {
      const li = el('li', { className: 'move-item' },
        el('span', { className: 'move-main' }, el('span', { className: 'move-keys' }, ...signEls(signs(combo.steps))), el('span', { className: 'move-name' }, combo.name)),
        el('span', { className: 'move-kanji', lang: 'ja' }, combo.kanji));
      moveRows.set(combo, { li, timer: null });
      return li;
    })),
  ]));

  const movesPanel = el(
    'section',
    { id: 'moves-panel', className: 'panel panel-moves', 'aria-label': 'Moves', hidden: !movesOpen },
    el('h2', { className: 'panel-title' }, 'Combos ', el('span', { lang: 'ja' }, '技')),
    moveListEl
  );

  const movesDock = el(
    'div',
    { className: `dock dock-left${movesOpen ? '' : ' is-collapsed'}` },
    movesToggleBtn,
    movesPanel
  );

  const captionKanji = el('div', { className: 'move-caption-kanji', lang: 'ja' });
  const captionName = el('div', { className: 'move-caption-name' });
  const caption = el(
    'div',
    { className: 'move-caption', 'aria-hidden': 'true', hidden: true },
    captionKanji,
    captionName
  );

  const hintBar = el(
    'div',
    { className: 'hint' },
    ...HINTS.map(([keys, text]) => {
      const item = el('span', { className: 'hint-item' });
      keys.forEach((k, i) => {
        if (i > 0) item.append(' or ');
        item.append(el('kbd', {}, k));
      });
      item.append(` ${text}`);
      return item;
    })
  );

  root.append(movesDock, dock, caption, hintBar);

  root.addEventListener('pointerdown', () => {
    fromPointer = true;
  });
  root.addEventListener('keydown', () => {
    fromPointer = false;
  });

  function applyCurtain(next) {
    curtainOn = Boolean(next);
    curtainSwitch.setAttribute('aria-checked', String(curtainOn));
    curtainSwitch.textContent = curtainOn ? 'On' : 'Off';
    for (const key of ['text', 'size', 'glow', 'dusk']) {
      sliders[key].setDisabled(!curtainOn);
    }
  }

  applyCurtain(false);

  function setControlsOpen(next) {
    controlsOpen = Boolean(next);
    panel.hidden = !controlsOpen;
    dock.classList.toggle('is-collapsed', !controlsOpen);
    toggleBtn.setAttribute('aria-expanded', String(controlsOpen));
    toggleBtn.firstChild.textContent = controlsOpen ? '−' : '+';
  }

  function setMovesOpen(next) {
    movesOpen = Boolean(next);
    movesPanel.hidden = !movesOpen;
    movesDock.classList.toggle('is-collapsed', !movesOpen);
    movesToggleBtn.setAttribute('aria-expanded', String(movesOpen));
    movesToggleBtn.firstChild.textContent = movesOpen ? '−' : '+';
  }

  function toggle() {
    const next = !(controlsOpen || movesOpen);
    setControlsOpen(next);
    setMovesOpen(next);
  }

  toggleBtn.addEventListener('click', () => {
    setControlsOpen(!controlsOpen);
    blurIfPointer(toggleBtn);
  });

  movesToggleBtn.addEventListener('click', () => {
    setMovesOpen(!movesOpen);
    blurIfPointer(movesToggleBtn);
  });

  curtainSwitch.addEventListener('click', () => {
    applyCurtain(!curtainOn);
    onCurtain?.(curtainOn);
    blurIfPointer(curtainSwitch);
  });

  function set(state = {}) {
    if (!state) return;
    if (state.curtain !== undefined) {
      applyCurtain(state.curtain);
    }
    for (const [name, control] of Object.entries(sliders)) {
      if (state[name] !== undefined) {
        control.setValue(state[name]);
      }
    }
  }

  // combo: a row of the table in combos.js that has just been completed.
  function perform(combo) {
    const record = moveRows.get(combo);
    if (record) {
      clearTimeout(record.timer);
      record.li.classList.add('is-active');
      record.li.scrollIntoView({ block: 'nearest' });
      record.timer = setTimeout(() => record.li.classList.remove('is-active'), 900);
    }
    clearTimeout(captionTimer);
    captionKanji.textContent = combo.kanji;
    captionName.textContent = combo.name;
    caption.hidden = false;
    caption.classList.remove('is-showing');
    void caption.offsetWidth;
    caption.classList.add('is-showing');
    captionTimer = setTimeout(() => { caption.classList.remove('is-showing'); caption.hidden = true; }, 1400);
  }

  // The last buttons pressed, like the practice mode of a fighting game.
  const pressed = el('div', { className: 'pressed', 'aria-hidden': 'true' });
  root.append(pressed);
  const NAMES = [[B.up, '▲'], [B.down, '▼'], [B.left, '◀'], [B.right, '▶'], [B.square, '□'], [B.triangle, '△'], [B.cross, '✕'], [B.circle, '○']];
  let pressedTimer = null;
  function press(bits) {
    pressed.append(...signEls(NAMES.filter(([b]) => bits & b).map(([, s]) => s)));
    while (pressed.children.length > 14) pressed.firstChild.remove();
    pressed.classList.add('is-showing');
    clearTimeout(pressedTimer);
    pressedTimer = setTimeout(() => { pressed.classList.remove('is-showing'); pressed.replaceChildren(); }, 2500);
  }

  // Phone as a controller. links: what the little server offers, best address first.
  const phoneText = el('p', { className: 'phone-text' }), phoneCode = el('div', { className: 'phone-code' });
  const phoneBox = el('div', { className: 'phone', hidden: true }, el('h2', { className: 'group-title' }, 'Phone controller'), phoneCode, phoneText);
  panel.append(phoneBox, el('a', { className: 'to-menu', href: '/' }, 'Back to the menu'));
  let scan = '';
  function phone(links, connected) {
    if (links) scan = links[0].room ? 'Scan this and turn the phone sideways.' : 'Same Wi-Fi: scan this, accept the warning, turn the phone sideways.';
    phoneBox.hidden = false;
    phoneCode.hidden = connected;
    if (links) { phoneCode.innerHTML = links[0].qr; phoneCode.title = links[0].link; } // drawn by our own server
    phoneText.textContent = connected ? 'Phone connected' : scan;
  }

  function setFps(value) {
    if (!Number.isFinite(value)) return;
    const text = `${Math.round(value)} fps`;
    if (text === lastFps) return;
    lastFps = text;
    fpsReadout.textContent = text;
  }

  function hint(visible) {
    hintBar.classList.toggle('is-hidden', !visible);
  }

  function fail(message) {
    dock.hidden = true;
    movesDock.hidden = true;
    caption.hidden = true;
    hintBar.hidden = true;
    if (!failBox) {
      failBox = el('div', { className: 'fail-overlay' }, el('p', { className: 'fail-msg', role: 'alert' }));
      root.append(failBox);
    }
    failBox.firstChild.textContent = message || 'WebGL2 is required.';
  }

  // The game was opened in a second window, and that one has the phones now.
  function taken(onBack) {
    const back = el('button', { className: 'duel-btn', type: 'button', onclick: () => { box.remove(); onBack(); } }, 'Play here'), box = el('div', { className: 'fail-overlay is-taken' }, el('div', { className: 'fail-msg', role: 'alertdialog', 'aria-label': 'Phones are in another window' }, el('p', {}, 'The game is open in another window. The phones play there now.'), back));
    document.body.append(box); back.focus();
  }

  return { set, setFps, toggle, hint, fail, taken, perform, press, phone };
}
