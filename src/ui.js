const HINTS = [
  [['WASD'], 'move'],
  [['Shift'], 'run'],
  [['Mouse'], 'look'],
  [['Esc'], 'free mouse'],
  [['Space'], 'jump'],
  [['Click', 'F'], 'sword'],
  [['Hold Q'], 'flash draw'],
  [['R'], 'rest'],
  [['V'], 'clean lens'],
  [['C'], 'curtain'],
  [['H'], 'panel'],
];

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

export function createUI({ onCurtain, onText, onSize } = {}) {
  const root = document.getElementById('ui');
  if (!root) throw new Error('Missing #ui container');
  root.replaceChildren();

  let isOpen = true;
  let curtainOn = false;
  let lastFps = '';
  let fromPointer = false;
  let failBox = null;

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

  const sizeValue = el('span', { className: 'size-val' }, '11');
  const sizeInput = el('input', {
    id: 'kage-size',
    className: 'range',
    type: 'range',
    min: '8',
    max: '20',
    step: '1',
    value: '11',
  });

  const sizeRow = el(
    'div',
    { className: 'row' },
    el(
      'label',
      { className: 'row-inline label', for: 'kage-size' },
      el('span', {}, 'Character size'),
      sizeValue
    ),
    sizeInput
  );

  const textValue = el('span', { className: 'size-val' }, '60%');
  const textInput = el('input', { id: 'kage-text', className: 'range', type: 'range', min: '0', max: '100', step: '5', value: '60' });
  const textRow = el(
    'div',
    { className: 'row' },
    el('label', { className: 'row-inline label', for: 'kage-text' }, el('span', {}, 'Text strength'), textValue),
    textInput
  );

  const fpsReadout = el('div', { className: 'fps', 'aria-hidden': 'true' }, '-- fps');

  const panel = el(
    'section',
    { id: 'kage-panel', className: 'panel', 'aria-label': 'KAGE controls' },
    el('h1', { className: 'panel-title' }, 'KAGE ', el('span', { lang: 'ja' }, '影')),
    curtainRow,
    textRow,
    sizeRow,
    fpsReadout
  );

  const dock = el('div', { className: 'dock' }, toggleBtn, panel);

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

  root.append(dock, hintBar);

  dock.addEventListener('pointerdown', () => {
    fromPointer = true;
  });
  dock.addEventListener('keydown', () => {
    fromPointer = false;
  });

  function blurIfPointer(target) {
    if (fromPointer) {
      fromPointer = false;
      target.blur();
    }
  }

  function applyCurtain(next) {
    curtainOn = Boolean(next);
    curtainSwitch.setAttribute('aria-checked', String(curtainOn));
    curtainSwitch.textContent = curtainOn ? 'On' : 'Off';
  }

  function toggle() {
    isOpen = !isOpen;
    panel.hidden = !isOpen;
    dock.classList.toggle('is-collapsed', !isOpen);
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    toggleBtn.firstChild.textContent = isOpen ? '−' : '+';
  }

  toggleBtn.addEventListener('click', () => {
    toggle();
    blurIfPointer(toggleBtn);
  });

  curtainSwitch.addEventListener('click', () => {
    applyCurtain(!curtainOn);
    onCurtain?.(curtainOn);
    blurIfPointer(curtainSwitch);
  });

  sizeInput.addEventListener('input', () => {
    sizeValue.textContent = sizeInput.value;
    onSize?.(Number(sizeInput.value));
  });
  textInput.addEventListener('input', () => {
    textValue.textContent = `${textInput.value}%`;
    onText?.(Number(textInput.value) / 100);
  });
  textInput.addEventListener('change', () => blurIfPointer(textInput));
  textInput.addEventListener('pointerup', () => blurIfPointer(textInput));
  sizeInput.addEventListener('change', () => blurIfPointer(sizeInput));
  sizeInput.addEventListener('pointerup', () => blurIfPointer(sizeInput));

  function set(state = {}) {
    if (!state) return;
    if (state.curtain !== undefined) {
      applyCurtain(state.curtain);
    }
    if (state.text !== undefined) {
      textInput.value = String(Math.round(state.text * 100));
      textValue.textContent = `${textInput.value}%`;
    }
    if (state.size !== undefined) {
      sizeInput.value = String(state.size);
      sizeValue.textContent = sizeInput.value;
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
    hintBar.hidden = true;
    if (!failBox) {
      failBox = el('div', { className: 'fail-overlay' }, el('p', { className: 'fail-msg', role: 'alert' }));
      root.append(failBox);
    }
    failBox.firstChild.textContent = message || 'WebGL2 is required.';
  }

  return { set, setFps, toggle, hint, fail };
}
