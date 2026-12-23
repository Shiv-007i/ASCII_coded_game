const HINTS = [
  [['WASD'], 'move'],
  [['Shift'], 'run'],
  [['Mouse'], 'look'],
  [['Esc'], 'free mouse'],
  [['Space'], 'jump'],
  [['Click', 'F'], 'sword'],
  [['R'], 'rest'],
  [['V'], 'clean lens'],
  [['C'], 'curtain'],
  [['M'], 'mute'],
  [['H'], 'panels'],
];

export const MOVES_LIST = [
  [['draw', 'slant', 'whirl', 'heaven', 'cross'], 'Click ×6', 'Six cuts', '六連'],
  [['dragon'], '… 6th click', 'Dragon spiral', '昇龍'],
  [['skyfall'], 'W + double click', 'Skyfall', '天落'],
  [['stormLeft', 'stormRight'], 'A / D + double click', 'Storm wheel', '嵐車'],
  [['moonflip'], 'S + double click', 'Moon flip', '月返'],
  [['comet', 'impact'], 'Jump, then click', 'Comet', '彗星'],
  [['thrust'], 'W + click', 'Thrust', '突き'],
  [['gustLeft', 'gustRight'], 'A / D + click', 'Gust step', '疾風'],
  [['retreat'], 'S + click', 'Swallow retreat', '燕'],
  [['sweep'], 'Run + click', 'Low sweep', '草薙'],
  [['coil', 'flash'], 'Hold Q, let go', 'Flash draw', '居合'],
];

const CAPTION_IDS = new Set([
  'skyfall',
  'dragon',
  'stormLeft',
  'stormRight',
  'moonflip',
  'comet',
  'flash',
]);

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
    slider('size', 'Character size', 8, 20, 1, raw),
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

  const moveRows = [];
  const movesById = new Map();
  const moveListEl = el(
    'ul',
    { className: 'moves-list' },
    ...MOVES_LIST.map((entry) => {
      const [ids, keys, name, kanji] = entry;
      const li = el(
        'li',
        { className: 'move-item' },
        el(
          'span',
          { className: 'move-main' },
          el('kbd', { className: 'move-keys' }, keys),
          el('span', { className: 'move-name' }, name)
        ),
        el('span', { className: 'move-kanji', lang: 'ja' }, kanji)
      );
      const record = { li, name, kanji, timer: null };
      moveRows.push(record);
      for (const id of ids) movesById.set(id, record);
      return li;
    })
  );

  const movesPanel = el(
    'section',
    { id: 'moves-panel', className: 'panel panel-moves', 'aria-label': 'Moves', hidden: !movesOpen },
    el('h2', { className: 'panel-title' }, 'Moves ', el('span', { lang: 'ja' }, '技')),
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

  function perform(id) {
    const record = movesById.get(id);
    if (!record) return;

    if (record.timer) clearTimeout(record.timer);
    record.li.classList.add('is-active');
    record.timer = setTimeout(() => {
      record.li.classList.remove('is-active');
      record.timer = null;
    }, 900);

    if (CAPTION_IDS.has(id)) {
      if (captionTimer) clearTimeout(captionTimer);
      captionKanji.textContent = record.kanji;
      captionName.textContent = record.name;
      caption.hidden = false;
      caption.classList.remove('is-showing');
      void caption.offsetWidth;
      caption.classList.add('is-showing');
      captionTimer = setTimeout(() => {
        caption.classList.remove('is-showing');
        caption.hidden = true;
        captionTimer = null;
      }, 1400);
    }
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

  return { set, setFps, toggle, hint, fail, perform };
}
