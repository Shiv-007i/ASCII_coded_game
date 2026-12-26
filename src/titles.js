import './titles.css';

const ROUND_NUMS = ['一', '二', '三'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createTitles(root) {
  const layer = el('div', 'duel-titles');
  layer.setAttribute('aria-hidden', 'true');
  root.append(layer);

  const timers = new Set();
  let activeName = null;

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clear() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    activeName = null;
    layer.replaceChildren();
  }

  function name(i, look) {
    if (activeName) {
      const prev = activeName;
      activeName = null;
      prev.classList.add('is-exit');
      later(() => prev.remove(), 220);
    }
    if (!look) return;

    const side = i === 1 ? 1 : 0;
    const node = el('div', `duel-title-name is-side-${side}`);
    node.style.setProperty('--aura', look.aura || '#d9482b');

    const brush = el('div', 'duel-title-brush');
    const kanji = el('div', 'duel-title-kanji', look.kanji || '');
    const meta = el('div', 'duel-title-meta');
    const roman = el('div', 'duel-title-roman', look.name || '');
    const rule = el('div', 'duel-title-rule');
    const sub = el('div', 'duel-title-sub', look.title || '');
    meta.append(roman, rule, sub);

    node.append(brush, kanji, meta);
    layer.append(node);
    activeName = node;
  }

  function versus(looks) {
    layer.querySelector('.duel-title-vs')?.remove();
    const [a = {}, b = {}] = looks || [];
    const node = el('div', 'duel-title-vs');
    node.style.setProperty('--aura-a', a.aura || '#d9482b');
    node.style.setProperty('--aura-b', b.aura || '#5ab4e6');

    const split = el('div', 'duel-title-vs-split');
    const barA = el('div', 'duel-title-vs-bar is-a');
    barA.append(el('span', 'duel-title-vs-name', a.name || ''));
    const barB = el('div', 'duel-title-vs-bar is-b');
    barB.append(el('span', 'duel-title-vs-name', b.name || ''));
    const mark = el('div', 'duel-title-vs-mark', '決闘');

    node.append(barA, barB, split, mark);
    layer.append(node);

    later(() => node.classList.add('is-exit'), 1280);
    later(() => node.remove(), 1620);
  }

  function clash() {
    const node = el('div', 'duel-title-clash');
    node.append(
      el('div', 'duel-title-flash'),
      el('div', 'duel-title-slash is-a'),
      el('div', 'duel-title-slash is-b')
    );
    layer.append(node);
    later(() => node.remove(), 420);
  }

  function special(i, { name: label = '', kanji = '', color = '' } = {}) {
    const side = i === 1 ? 1 : 0;
    const node = el('div', `duel-title-special is-side-${side}`);
    if (color) node.style.setProperty('--aura', color);

    const col = el('div', 'duel-title-spec-kanji');
    Array.from(String(kanji)).forEach((ch, idx) => {
      const glyph = el('span', 'duel-title-glyph', ch);
      glyph.style.setProperty('--delay', `${idx * 70}ms`);
      col.append(glyph);
    });

    const eng = el('div', 'duel-title-spec-name', label);
    node.append(col, eng);
    layer.append(node);
    later(() => node.remove(), 1500);
  }

  function round(n) {
    layer.querySelector('.duel-title-round')?.remove();
    const num = ROUND_NUMS[n - 1] || String(n);
    const node = el('div', 'duel-title-round');
    node.append(
      el('div', 'duel-title-round-kanji', `第${num}回`),
      el('div', 'duel-title-round-rule'),
      el('div', 'duel-title-round-sub', `ROUND ${n}`)
    );
    layer.append(node);
    later(() => node.remove(), 1400);
  }

  function fight() {
    layer.querySelector('.duel-title-round')?.remove();
    layer.querySelector('.duel-title-fight')?.remove();
    const node = el('div', 'duel-title-fight');
    node.append(
      el('div', 'duel-title-ring'),
      el('div', 'duel-title-fight-kanji', '始め')
    );
    layer.append(node);
    later(() => node.remove(), 600);
  }

  // Over the winner's film. place: 'left' or 'right', and 'dark' or 'light' letters. last: he has won the whole match.
  function victory(look, { place = 'right dark', last = false } = {}) {
    const node = el('div', `duel-title-win ${place.split(' ').map((w) => `is-${w}`).join(' ')}`), seal = el('div', 'duel-title-win-seal', '勝');
    node.style.setProperty('--aura', look.aura || '#d9482b');
    const column = el('div', 'duel-title-win-kanji'); Array.from(last ? `${look.kanji}天下` : `${look.kanji}一勝`).forEach((ch, i) => { const glyph = el('span', '', ch); glyph.style.setProperty('--delay', `${380 + i * 110}ms`); column.append(glyph); });
    const words = el('div', 'duel-title-win-words'); words.append(el('div', 'duel-title-win-name', look.name), el('div', 'duel-title-win-sub', last ? 'wins the match' : 'wins the round'));
    node.append(column, seal, words); layer.append(node);
  }

  return { name, versus, clash, special, round, fight, victory, clear };
}
