import './talk.css';
import { B } from '../buttons.js';

const CHAR_POOL = '影斬風炎霜墨刃道夢夜月雪霧血鬼魂心剣流光零一二三四五六七八九十';
const SENTENCE_END_RE = /(\.\.\.|[.!?])["'”’)\]]*$/;
const INTERCEPT_KEYS = new Set(['Enter', 'Space', 'KeyK', 'KeyJ', 'ArrowUp', 'ArrowDown']);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function parseDialogue(text) {
  const segments = [];
  let buf = '';
  let depth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') {
      if (depth === 0 && buf) {
        segments.push({ text: buf, stage: false });
        buf = '';
      }
      depth++;
      buf += ch;
    } else if (ch === ')' && depth > 0) {
      buf += ch;
      depth--;
      if (depth === 0) {
        segments.push({ text: buf, stage: true });
        buf = '';
      }
    } else {
      buf += ch;
    }
  }
  if (buf) segments.push({ text: buf, stage: depth > 0 });

  const nodes = [];
  const words = [];
  for (const seg of segments) {
    const parts = seg.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        nodes.push(document.createTextNode(part));
      } else {
        const span = el('span', seg.stage ? 'talk-word talk-word-stage' : 'talk-word', part);
        nodes.push(span);
        words.push({
          el: span,
          pauseMs: 70 + (SENTENCE_END_RE.test(part) ? 220 : 0),
        });
      }
    }
  }
  return { nodes, words };
}

function sampleKanjiPoints(kanji, size) {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size * 0.78)}px "M PLUS 1 Code", "Hiragino Mincho ProN", "Yu Mincho", serif`;
  ctx.fillText(kanji || '', size * 0.5, size * 0.5);

  const img = ctx.getImageData(0, 0, size, size).data;
  const collect = (step) => {
    const pts = [];
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        if (img[(y * size + x) * 4 + 3] > 80) {
          pts.push({ x, y });
        }
      }
    }
    return pts;
  };

  let pts = collect(Math.max(2, Math.round(size / 68)));
  if (pts.length < 220) pts = collect(1);

  if (pts.length > 560) {
    const sampled = [];
    const stride = pts.length / 520;
    for (let i = 0; i < 520; i++) {
      sampled.push(pts[Math.floor(i * stride)]);
    }
    pts = sampled;
  } else if (pts.length > 0 && pts.length < 200) {
    const baseLen = pts.length;
    while (pts.length < 220) {
      const p = pts[pts.length % baseLen];
      pts.push({
        x: p.x + (Math.random() - 0.5) * 1.6,
        y: p.y + (Math.random() - 0.5) * 1.6,
      });
    }
  }
  return pts;
}

export function createTalk(root, { onTick } = {}) {
  let disposed = false;
  let listenersActive = false;

  // Persistent layers inside root
  root.replaceChildren();
  root.classList.add('talk-root');

  const barTop = el('div', 'talk-bar talk-bar-top');
  const barBottom = el('div', 'talk-bar talk-bar-bottom');

  const goalEl = el('div', 'talk-goal');
  goalEl.setAttribute('aria-live', 'polite');
  const goalDiamond = el('span', 'talk-goal-diamond');
  const goalTextEl = el('span', 'talk-goal-text');
  goalEl.append(goalDiamond, goalTextEl);

  const foesEl = el('div', 'talk-foes');

  const lifeEl = el('div', 'talk-life');
  const lifeTrack = el('div', 'talk-life-track');
  const lifeFill = el('div', 'talk-life-fill');
  lifeTrack.append(lifeFill);
  lifeEl.append(lifeTrack);

  const promptEl = el('div', 'talk-prompt');
  const promptKeyEl = el('span', 'talk-prompt-key');
  const promptTextEl = el('span', 'talk-prompt-text');
  promptEl.append(promptKeyEl, promptTextEl);

  const murmurEl = el('div', 'talk-murmur');
  murmurEl.setAttribute('aria-live', 'polite');

  const fadeEl = el('div', 'talk-fade');
  const lettersEl = el('div', 'talk-letters');

  const sayEl = el('div', 'talk-say');
  const saySpeakerEl = el('div', 'talk-say-speaker');
  const sayNameEl = el('span', 'talk-say-name');
  const sayKanjiEl = el('span', 'talk-say-kanji');
  saySpeakerEl.append(sayNameEl, sayKanjiEl);
  const sayTextEl = el('p', 'talk-say-text');
  sayTextEl.setAttribute('aria-live', 'polite');
  const sayNextEl = el('span', 'talk-say-next');
  sayNextEl.setAttribute('aria-hidden', 'true');
  sayEl.append(saySpeakerEl, sayTextEl, sayNextEl);

  const choicesEl = el('div', 'talk-choices');

  root.append(
    barTop,
    barBottom,
    goalEl,
    foesEl,
    lifeEl,
    promptEl,
    murmurEl,
    fadeEl,
    lettersEl,
    sayEl,
    choicesEl
  );

  // Active interaction states
  let activeSay = null;
  let activeChoose = null;
  let activeCard = null;

  // Non-blocking UI states
  let currentGoal = '';
  let goalTimer = null;
  let murmurTimer = null;
  let fadeTimer = null;
  let lettersTimers = [];

  // Per-frame HUD caches
  let foesVisible = false;
  let cachedFoes = [];
  let cachedLife = null;
  let cachedLifeLow = false;

  function isBusy() {
    return Boolean(activeSay || activeChoose || activeCard);
  }

  function syncListeners() {
    const shouldListen = !disposed && isBusy();
    if (shouldListen === listenersActive) return;
    listenersActive = shouldListen;
    if (shouldListen) {
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('click', onClickCapture, true);
    } else {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('click', onClickCapture, true);
    }
  }

  function hideMurmur() {
    if (murmurTimer !== null) {
      clearTimeout(murmurTimer);
      murmurTimer = null;
    }
    murmurEl.classList.remove('talk-showing');
  }

  function moveChoice(delta) {
    if (!activeChoose || !activeChoose.buttons.length) return;
    const { buttons } = activeChoose;
    const next = (activeChoose.index + delta + buttons.length) % buttons.length;
    activeChoose.index = next;
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('talk-active', i === next);
    }
    buttons[next].focus();
  }

  function pickChoice(index) {
    if (!activeChoose) return;
    const current = activeChoose;
    activeChoose = null;
    choicesEl.classList.remove('talk-showing');
    choicesEl.replaceChildren();
    syncListeners();
    current.resolve(index);
  }

  function onKeyDown(e) {
    if (!isBusy()) return;
    const keyId = INTERCEPT_KEYS.has(e.code) ? e.code : (e.key === ' ' ? 'Space' : e.key);
    if (!INTERCEPT_KEYS.has(keyId)) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;

    if (keyId === 'ArrowUp') {
      if (activeChoose) moveChoice(-1);
    } else if (keyId === 'ArrowDown') {
      if (activeChoose) moveChoice(1);
    } else {
      advance();
    }
  }

  function onClickCapture(e) {
    if (!isBusy()) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    if (activeChoose) {
      const target = e.target instanceof Element ? e.target.closest('.talk-choice') : null;
      if (!target) return;
      const idx = activeChoose.buttons.indexOf(target);
      if (idx !== -1) pickChoice(idx);
      return;
    }

    advance();
  }

  function say(name, text, { color = '#ffd38a', kanji = '', quiet = false } = {}) {
    if (disposed) return Promise.resolve();
    if (activeSay) {
      const prev = activeSay;
      if (prev.timer !== null) clearTimeout(prev.timer);
      activeSay = null;
      prev.resolve();
    }

    hideMurmur();

    const speakerName = name == null ? '' : String(name);
    const bodyText = text == null ? '' : String(text);
    const { nodes, words } = parseDialogue(bodyText);

    sayEl.classList.toggle('talk-quiet', Boolean(quiet));
    sayNameEl.textContent = quiet ? '' : speakerName;
    sayNameEl.style.color = color || '#ffd38a';
    sayKanjiEl.textContent = quiet ? '' : (kanji || '');
    sayKanjiEl.style.color = color || '#ffd38a';
    sayTextEl.replaceChildren(...nodes);
    sayNextEl.classList.remove('talk-showing');
    sayEl.classList.add('talk-showing');
    root.classList.add('talk-has-say');

    return new Promise((resolve) => {
      const state = {
        words,
        index: 0,
        finished: words.length === 0,
        timer: null,
        resolve,
      };
      activeSay = state;
      syncListeners();

      if (state.finished) {
        sayNextEl.classList.add('talk-showing');
        return;
      }

      const step = () => {
        if (activeSay !== state) return;
        const word = state.words[state.index];
        word.el.classList.add('talk-shown');
        state.index++;
        if (typeof onTick === 'function') onTick(speakerName);

        if (state.index >= state.words.length) {
          state.timer = setTimeout(() => {
            if (activeSay !== state) return;
            state.timer = null;
            state.finished = true;
            sayNextEl.classList.add('talk-showing');
          }, 70);
          return;
        }
        state.timer = setTimeout(step, word.pauseMs);
      };

      step();
    });
  }

  function choose(options) {
    if (disposed) return Promise.resolve(-1);
    const list = Array.isArray(options) ? options : [];
    if (activeChoose) {
      const prev = activeChoose;
      activeChoose = null;
      prev.resolve(-1);
    }

    if (!list.length) {
      choicesEl.classList.remove('talk-showing');
      choicesEl.replaceChildren();
      syncListeners();
      return Promise.resolve(-1);
    }

    hideMurmur();

    return new Promise((resolve) => {
      const buttons = list.map((label, idx) => {
        const btn = el('button', 'talk-choice', String(label));
        btn.type = 'button';
        if (idx === 0) btn.classList.add('talk-active');
        return btn;
      });

      choicesEl.replaceChildren(...buttons);
      choicesEl.classList.add('talk-showing');

      activeChoose = {
        buttons,
        index: 0,
        resolve,
      };
      syncListeners();
      buttons[0].focus();
    });
  }

  function card(kanji, title, sub) {
    if (disposed) return Promise.resolve();
    if (activeCard) activeCard.cleanup(true);

    const wrap = el('div', 'talk-card');
    const canvas = el('canvas', 'talk-card-canvas');
    const meta = el('div', 'talk-card-meta');
    const kanjiEl = el('div', 'talk-card-kanji', kanji || '');
    const titleEl = el('div', 'talk-card-title', title || '');
    const subEl = el('div', 'talk-card-sub', sub || '');
    meta.append(kanjiEl, titleEl, subEl);
    wrap.append(canvas, meta);
    root.append(wrap);

    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    return new Promise((resolve) => {
      const startTime = performance.now();
      let rafId = 0;
      let earlyTimer = null;
      let holdTimer = null;
      let ending = false;
      let done = false;

      const cleanup = (skipResolve = false) => {
        if (done) return;
        done = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (earlyTimer !== null) clearTimeout(earlyTimer);
        if (holdTimer !== null) clearTimeout(holdTimer);
        wrap.remove();
        if (activeCard && activeCard.wrap === wrap) {
          activeCard = null;
          syncListeners();
        }
        if (!skipResolve) resolve();
      };

      const finishEarly = () => {
        if (ending || done) return;
        if (performance.now() - startTime < 1000) return;
        ending = true;
        if (holdTimer !== null) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        wrap.classList.add('talk-fading');
        earlyTimer = setTimeout(() => cleanup(false), 280);
      };

      activeCard = { wrap, finishEarly, cleanup };
      syncListeners();

      if (reduced) {
        wrap.classList.add('talk-reduced');
        void wrap.offsetWidth;
        wrap.classList.add('talk-showing');
        holdTimer = setTimeout(() => {
          if (ending || done) return;
          ending = true;
          wrap.classList.add('talk-fading');
          earlyTimer = setTimeout(() => cleanup(false), 450);
        }, 3750);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');

      const sampleSize = Math.round(Math.max(140, Math.min(340, Math.min(w, h) * 0.42)));
      const points = sampleKanjiPoints(kanji || '', sampleSize);
      const displaySize = Math.min(w * 0.62, h * 0.46);
      const scale = displaySize / sampleSize;
      const ox = w * 0.5 - displaySize * 0.5;
      const oy = h * 0.43 - displaySize * 0.5;
      const charSize = Math.max(9, Math.min(15, Math.min(w, h) * 0.018));

      const particles = points.map((p, idx) => {
        const tx = ox + p.x * scale;
        const ty = oy + p.y * scale;
        return {
          tx,
          ty,
          sx: tx + (Math.random() - 0.5) * w * 0.55,
          sy: -24 - Math.random() * h * 0.72,
          sway: (Math.random() - 0.5) * 42,
          delay: Math.random() * 0.34,
          char: CHAR_POOL[(idx * 7 + Math.floor(Math.random() * CHAR_POOL.length)) % CHAR_POOL.length],
          ember: Math.random() < 0.07,
        };
      });

      // Cut geometry across the center
      const angle = -0.34;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const nx = -uy;
      const ny = ux;
      const cx = w * 0.5;
      const cy = h * 0.47;
      const span = Math.hypot(w, h);
      const cutX0 = cx - ux * span;
      const cutY0 = cy - uy * span;
      const cutX1 = cx + ux * span;
      const cutY1 = cy + uy * span;

      let sceneCanvas = null;

      const drawAssembled = (targetCtx, uGather, nowMs) => {
        targetCtx.fillStyle = '#000000';
        targetCtx.fillRect(0, 0, w, h);

        if (uGather > 0.72 && kanji) {
          const glowAlpha = Math.min(1, (uGather - 0.72) / 0.28) * 0.22;
          targetCtx.save();
          targetCtx.fillStyle = `rgba(243, 230, 207, ${glowAlpha})`;
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.font = `700 ${Math.round(displaySize * 0.78)}px "M PLUS 1 Code", "Hiragino Mincho ProN", "Yu Mincho", serif`;
          targetCtx.fillText(kanji, w * 0.5, h * 0.43);
          targetCtx.restore();
        }

        targetCtx.textAlign = 'center';
        targetCtx.textBaseline = 'middle';
        targetCtx.font = `${charSize}px "M PLUS 1 Code", monospace`;

        for (let i = 0; i < particles.length; i++) {
          const pt = particles[i];
          const local = Math.max(0, Math.min(1, (uGather - pt.delay) / (1 - pt.delay)));
          if (local <= 0) continue;
          const ease = 1 - Math.pow(1 - local, 3);
          const x = pt.sx + (pt.tx - pt.sx) * ease + Math.sin(local * Math.PI) * pt.sway;
          const y = pt.sy + (pt.ty - pt.sy) * ease;
          const shimmer = uGather >= 1 ? 0.84 + 0.16 * Math.sin(nowMs * 0.008 + i) : Math.min(1, local * 2.2);
          targetCtx.fillStyle = pt.ember
            ? `rgba(255, 77, 31, ${0.9 * shimmer})`
            : `rgba(243, 230, 207, ${0.94 * shimmer})`;
          targetCtx.fillText(pt.char, x, y);
        }
      };

      const clipHalf = (sign) => {
        ctx.beginPath();
        ctx.moveTo(cutX0, cutY0);
        ctx.lineTo(cutX1, cutY1);
        ctx.lineTo(cutX1 + nx * span * 2 * sign, cutY1 + ny * span * 2 * sign);
        ctx.lineTo(cutX0 + nx * span * 2 * sign, cutY0 + ny * span * 2 * sign);
        ctx.closePath();
        ctx.clip();
      };

      const frame = (now) => {
        if (done) return;
        const elapsed = now - startTime;

        if (elapsed >= 900 && elapsed < 2700 && !meta.classList.contains('talk-showing')) {
          meta.classList.add('talk-showing');
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (elapsed < 2700) {
          const uGather = Math.min(1, elapsed / 1850);
          drawAssembled(ctx, uGather, now);
          rafId = requestAnimationFrame(frame);
          return;
        }

        if (!sceneCanvas) {
          sceneCanvas = document.createElement('canvas');
          sceneCanvas.width = canvas.width;
          sceneCanvas.height = canvas.height;
          const sctx = sceneCanvas.getContext('2d');
          sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawAssembled(sctx, 1, now);
          meta.classList.remove('talk-showing');
        }

        if (elapsed < 3020) {
          ctx.drawImage(sceneCanvas, 0, 0, w, h);
          const p = (elapsed - 2700) / 320;
          const reach = span * 0.65;
          const sx0 = cx - ux * reach;
          const sy0 = cy - uy * reach;
          const sx1 = sx0 + (ux * reach * 2) * Math.min(1, p * 1.45);
          const sy1 = sy0 + (uy * reach * 2) * Math.min(1, p * 1.45);
          const fade = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;

          ctx.save();
          ctx.lineCap = 'round';
          ctx.strokeStyle = `rgba(255, 77, 31, ${0.75 * fade})`;
          ctx.lineWidth = 18 * fade + 2;
          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx1, sy1);
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 246, 232, ${0.98 * fade})`;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx1, sy1);
          ctx.stroke();
          ctx.restore();

          rafId = requestAnimationFrame(frame);
          return;
        }

        const splitT = Math.min(1, (elapsed - 3020) / 1180);
        const ease = Math.pow(splitT, 1.55);
        const along = ease * Math.min(w, h) * 0.18;
        const perp = ease * Math.max(w, h) * 0.56;
        const alpha = splitT > 0.72 ? 1 - (splitT - 0.72) / 0.28 : 1;

        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);

        // Upper-left half
        ctx.save();
        ctx.translate(-ux * along + nx * perp, -uy * along + ny * perp);
        clipHalf(1);
        ctx.drawImage(sceneCanvas, 0, 0, w, h);
        ctx.restore();

        // Lower-right half
        ctx.save();
        ctx.translate(ux * along - nx * perp, uy * along - ny * perp);
        clipHalf(-1);
        ctx.drawImage(sceneCanvas, 0, 0, w, h);
        ctx.restore();

        ctx.restore();

        if (splitT < 1) {
          rafId = requestAnimationFrame(frame);
        } else {
          sceneCanvas = null;
          cleanup(false);
        }
      };

      rafId = requestAnimationFrame(frame);
    });
  }

  // Names rise like lanterns, then the last lines. Ends by itself.
  function credits(names, lines) {
    const box = el('div', 'talk-credits'), list = el('div', 'talk-credits-names'), end = el('div', 'talk-credits-end'); for (const n of names) list.append(el('span', '', n)); lines.forEach((l, i) => end.append(el(i ? 'p' : 'h2', '', l || '\u00a0'))); box.append(list, end); root.append(box);
    return new Promise((done) => setTimeout(() => { box.remove(); done(); }, 34000));
  }

  function goal(text) {
    if (disposed) return;
    const next = text ? String(text) : '';
    if (next === currentGoal) return;
    currentGoal = next;

    if (goalTimer !== null) {
      clearTimeout(goalTimer);
      goalTimer = null;
    }

    if (!next) {
      goalEl.classList.remove('talk-showing');
      goalTimer = setTimeout(() => {
        goalTimer = null;
        if (!currentGoal) goalTextEl.textContent = '';
      }, 240);
      return;
    }

    if (goalEl.classList.contains('talk-showing')) {
      goalEl.classList.remove('talk-showing');
      goalTimer = setTimeout(() => {
        goalTimer = null;
        goalTextEl.textContent = currentGoal;
        goalEl.classList.add('talk-showing');
      }, 220);
    } else {
      goalTextEl.textContent = currentGoal;
      void goalEl.offsetWidth;
      goalEl.classList.add('talk-showing');
    }
  }

  function prompt(text, key = '✕') {
    if (disposed) return;
    const next = text ? String(text) : '';
    if (!next) {
      promptEl.classList.remove('talk-showing');
      return;
    }
    promptKeyEl.textContent = key == null ? '' : String(key);
    promptKeyEl.hidden = !key;
    promptTextEl.textContent = next;
    promptEl.classList.add('talk-showing');
  }

  function murmur(text) {
    if (disposed) return;
    if (activeSay || activeChoose) return;
    const next = text ? String(text) : '';
    hideMurmur();
    if (!next) return;

    murmurEl.textContent = next;
    void murmurEl.offsetWidth;
    murmurEl.classList.add('talk-showing');
    murmurTimer = setTimeout(() => {
      murmurTimer = null;
      murmurEl.classList.remove('talk-showing');
    }, 3200);
  }

  function clearLettersTimers() {
    for (let i = 0; i < lettersTimers.length; i++) {
      clearTimeout(lettersTimers[i]);
    }
    lettersTimers = [];
  }

  function fade(color, seconds = 0.4) {
    if (disposed) return Promise.resolve();
    if (fadeTimer !== null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }

    const sec = Math.max(0, Number(seconds) || 0);
    fadeEl.style.backgroundColor = color || '#000';

    if (sec <= 0) {
      fadeEl.style.transition = 'none';
      fadeEl.style.opacity = '1';
      return Promise.resolve();
    }

    fadeEl.style.transition = `opacity ${sec}s ease`;
    void fadeEl.offsetWidth;
    fadeEl.style.opacity = '1';

    return new Promise((resolve) => {
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        resolve();
      }, sec * 1000);
    });
  }

  function clear(seconds = 0.4) {
    if (disposed) return Promise.resolve();
    if (fadeTimer !== null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    clearLettersTimers();

    const sec = Math.max(0, Number(seconds) || 0);
    lettersEl.style.transition = sec > 0 ? `opacity ${sec}s ease` : 'none';
    lettersEl.classList.remove('talk-showing');

    if (sec <= 0) {
      fadeEl.style.transition = 'none';
      fadeEl.style.opacity = '0';
      lettersEl.replaceChildren();
      return Promise.resolve();
    }

    fadeEl.style.transition = `opacity ${sec}s ease`;
    void fadeEl.offsetWidth;
    fadeEl.style.opacity = '0';

    return new Promise((resolve) => {
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        lettersEl.replaceChildren();
        resolve();
      }, sec * 1000);
    });
  }

  function letters(lines, seconds = 3) {
    if (disposed) return Promise.resolve();
    clearLettersTimers();
    if (fadeTimer !== null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }

    const list = Array.isArray(lines) ? lines.map((s) => String(s)) : [];
    const totalMs = Math.max(0, (Number(seconds) || 0) * 1000);

    // Ensure white screen background
    fadeEl.style.backgroundColor = '#ffffff';
    fadeEl.style.transition = 'opacity 400ms ease';
    void fadeEl.offsetWidth;
    fadeEl.style.opacity = '1';

    lettersEl.style.transition = '';
    lettersEl.replaceChildren();
    lettersEl.classList.add('talk-showing');

    if (!list.length) {
      return new Promise((resolve) => {
        const t = setTimeout(resolve, totalMs);
        lettersTimers.push(t);
      });
    }

    let prevX = 0.5;
    const lineNodes = list.map((line, i) => {
      // Scatter horizontally while avoiding clustering right on top of the previous line.
      let xFrac = (Math.sin(i * 2.39996 + 0.7) * 0.5 + 0.5);
      if (Math.abs(xFrac - prevX) < 0.22) {
        xFrac = (xFrac + 0.43) % 1;
      }
      prevX = xFrac;

      const band = (i + 0.5) / list.length;
      const jitterY = (Math.cos(i * 3.17) * 0.32) * (70 / Math.max(1, list.length));
      const yPct = Math.max(10, Math.min(86, 12 + band * 70 + jitterY));
      const leftPct = 8 + xFrac * 84;
      const txPct = -xFrac * 100;

      const node = el('div', 'talk-letter-line', line);
      node.style.left = `${leftPct.toFixed(1)}%`;
      node.style.top = `${yPct.toFixed(1)}%`;
      node.style.transform = `translate(${txPct.toFixed(1)}%, calc(-50% - 8px))`;
      node.dataset.tx = txPct.toFixed(1);
      lettersEl.append(node);
      return node;
    });

    const stepMs = totalMs / list.length;

    return new Promise((resolve) => {
      lineNodes.forEach((node, i) => {
        const showAt = Math.round(i * stepMs);
        const t = setTimeout(() => {
          node.style.opacity = '1';
          node.style.transform = `translate(${node.dataset.tx}%, -50%)`;
        }, showAt);
        lettersTimers.push(t);
      });

      const doneTimer = setTimeout(resolve, totalMs);
      lettersTimers.push(doneTimer);
    });
  }

  function foes(list) {
    if (disposed) return;
    const arr = Array.isArray(list) ? list : [];

    if (!arr.length) {
      if (foesVisible) {
        foesVisible = false;
        foesEl.classList.remove('talk-showing');
        if (cachedFoes.length) {
          foesEl.replaceChildren();
          cachedFoes = [];
        }
      }
      return;
    }

    if (!foesVisible) {
      foesVisible = true;
      foesEl.classList.add('talk-showing');
    }

    if (arr.length !== cachedFoes.length) {
      const nextCache = [];
      const frag = document.createDocumentFragment();
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i] || {};
        const name = item.name == null ? '' : String(item.name);
        const share = clamp01(item.share);

        const row = el('div', 'talk-foe');
        const nameEl = el('div', 'talk-foe-name', name);
        const track = el('div', 'talk-foe-track');
        const fillEl = el('div', 'talk-foe-fill');
        fillEl.style.transform = `scaleX(${share})`;
        track.append(fillEl);
        row.append(nameEl, track);
        frag.append(row);
        nextCache.push({ name, share, nameEl, fillEl });
      }
      foesEl.replaceChildren(frag);
      cachedFoes = nextCache;
      return;
    }

    for (let i = 0; i < arr.length; i++) {
      const item = arr[i] || {};
      const c = cachedFoes[i];
      const name = item.name == null ? '' : String(item.name);
      const share = clamp01(item.share);

      if (name !== c.name) {
        c.name = name;
        c.nameEl.textContent = name;
      }
      if (share !== c.share) {
        c.share = share;
        c.fillEl.style.transform = `scaleX(${share})`;
      }
    }
  }

  function life(share) {
    if (disposed) return;
    if (share === null || share === undefined) {
      if (cachedLife !== null) {
        cachedLife = null;
        cachedLifeLow = false;
        lifeEl.classList.remove('talk-showing', 'talk-low');
      }
      return;
    }

    const v = clamp01(share);
    if (cachedLife === null) {
      lifeEl.classList.add('talk-showing');
    }
    if (v !== cachedLife) {
      cachedLife = v;
      lifeFill.style.transform = `scaleX(${v})`;
      const isLow = v < 0.25;
      if (isLow !== cachedLifeLow) {
        cachedLifeLow = isLow;
        lifeEl.classList.toggle('talk-low', isLow);
      }
    }
  }

  function advance() {
    if (disposed) return;

    if (activeCard) {
      activeCard.finishEarly();
      return;
    }

    if (activeChoose) {
      pickChoice(activeChoose.index);
      return;
    }

    if (activeSay) {
      const state = activeSay;
      if (!state.finished) {
        if (state.timer !== null) {
          clearTimeout(state.timer);
          state.timer = null;
        }
        for (let i = state.index; i < state.words.length; i++) {
          state.words[i].el.classList.add('talk-shown');
        }
        state.index = state.words.length;
        state.finished = true;
        sayNextEl.classList.add('talk-showing');
        return;
      }

      activeSay = null;
      root.classList.remove('talk-has-say');
      sayEl.classList.remove('talk-showing', 'talk-quiet');
      sayNextEl.classList.remove('talk-showing');
      sayTextEl.replaceChildren();
      syncListeners();
      state.resolve();
    }
  }

  function steer(bits) {
    if (disposed || !isBusy()) return;
    if (activeChoose) {
      if (bits & B.up) moveChoice(-1);
      else if (bits & B.down) moveChoice(1);
    }
    if (bits & (B.cross | B.square)) advance();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    syncListeners();

    if (activeSay) {
      const s = activeSay;
      if (s.timer !== null) clearTimeout(s.timer);
      activeSay = null;
      s.resolve();
    }
    if (activeChoose) {
      const c = activeChoose;
      activeChoose = null;
      c.resolve(-1);
    }
    if (activeCard) {
      const k = activeCard;
      activeCard = null;
      k.cleanup(false);
    }

    if (goalTimer !== null) {
      clearTimeout(goalTimer);
      goalTimer = null;
    }
    if (murmurTimer !== null) {
      clearTimeout(murmurTimer);
      murmurTimer = null;
    }
    if (fadeTimer !== null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    clearLettersTimers();

    root.replaceChildren();
    root.classList.remove('talk-root', 'talk-has-say');
  }

  return {
    say,
    choose,
    card,
    goal,
    prompt,
    murmur,
    fade,
    clear,
    letters,
    credits,
    foes,
    life,
    advance,
    steer,
    get busy() {
      return isBusy();
    },
    dispose,
  };
}
