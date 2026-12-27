import '@fontsource/m-plus-1-code/700.css';

// The front page: letters fall like rain and gather into the kanji 影 (shadow) while the world loads, and a red sun
// rises behind the word. It is drawn in title.worker.js; here it only gets its letters. Then opening.js takes over.
const root = document.getElementById('intro'), canvas = document.getElementById('title'), line = document.getElementById('intro-line');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '"M PLUS 1 Code", "Yu Gothic", "MS Gothic", monospace', LETTERS = 'いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせすアカサタナハマヤラワ影風火花月刀侍夢雪水剣心空';
const INK = ['#fff3d8', '#ffd38a', '#f0a03c', '#c4551f', '#0a0609']; // the last one is for letters standing in front of the sun
const TAU = Math.PI * 2;

// Every letter in every colour, and the four big ones, as pictures.
function carve(cell, D, tall) {
  const stamp = Math.ceil(cell * D * 1.25), make = (w, h, size) => { const c = new OffscreenCanvas(Math.ceil(w), Math.ceil(h)), x = c.getContext('2d'); x.font = `700 ${size}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; return [c, x]; };
  const [sheet, x] = make(stamp * LETTERS.length, stamp * INK.length, cell * D), [name, y] = make(tall * 4, tall, tall / 1.4);
  INK.forEach((color, j) => { x.fillStyle = color; [...LETTERS].forEach((ch, i) => x.fillText(ch, (i + 0.5) * stamp, (j + 0.5) * stamp)); });
  y.fillStyle = '#fbeed6'; [...'KAGE'].forEach((ch, i) => y.fillText(ch, (i + 0.5) * tall, tall / 2));
  return { stamp, sheet: sheet.transferToImageBitmap(), name: name.transferToImageBitmap() };
}

function layout() {
  const D = Math.min(devicePixelRatio, 2), W = innerWidth, H = innerHeight;
    const size = Math.min(W * 0.8, H * 0.6), mid = W / 2,
    cell = Math.max(8, Math.round(size / 46));
  // Where does the kanji have ink? Those spots become seats for letters.
  const probe = document.createElement('canvas'), n = Math.round(size / cell); probe.width = probe.height = n * 6;
  const p = probe.getContext('2d', { willReadFrequently: true }); p.font = `700 ${n * 5.7}px ${FONT}`; p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillText('影', n * 3, n * 3.15);
  const data = p.getImageData(0, 0, n * 6, n * 6).data, x0 = mid - size / 2, y0 = H * 0.37 - size / 2;
  const seats = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let ink = 0; for (let b = 0; b < 6; b++) for (let a = 0; a < 6; a++) ink += data[((j * 6 + b) * n * 6 + i * 6 + a) * 4 + 3] > 120;
    if (ink > 13) seats.push({ x: x0 + (i + 0.5) * cell, y: y0 + (j + 0.5) * cell, order: 0.75 * (1 - j / n) + 0.25 * Math.random(), ch: Math.random() * LETTERS.length | 0, fall: 0.5 + Math.random() * 0.7, seed: Math.random(), born: 0 });
  }
  // They fill from the bottom, like rain in a bowl.
  seats.sort((a, b) => a.order - b.order).forEach((s, i) => { s.at = i / seats.length; });
  const drops = Array.from({ length: calm ? 0 : Math.round(W / cell / 1.6) }, () => ({ x: Math.round(Math.random() * W / cell) * cell, y: Math.random() * H * 1.4 - H * 0.4, v: 90 + Math.random() * 260, n: 4 + Math.random() * 12 | 0, seed: Math.random() * 99 }));
  const petals = Array.from({ length: calm ? 0 : 46 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 3 + Math.random() * 6, a: Math.random() * TAU, v: 22 + Math.random() * 40 }));
  return { W, H, D, cell, seats, drops, petals, calm, letters: LETTERS.length, ...carve(cell, D, Math.min(W * 0.15, H * 0.145) * 1.4 * D) };
}


let worker = null, done;
const finished = new Promise((ok) => { done = ok; });
const send = () => { const page = layout(); worker.postMessage({ page }, [page.sheet, page.name]); };
addEventListener('kage-loading', (e) => { worker?.postMessage({ progress: e.detail.done }); if (e.detail.what) line.textContent = e.detail.what; });
await Promise.allSettled([document.fonts.load(`700 40px ${FONT}`, LETTERS)]);
try {
  worker = new Worker(new URL('./title.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => done(data); worker.onerror = () => done(null);
  const off = canvas.transferControlToOffscreen(); worker.postMessage({ canvas: off }, [off]); send(); addEventListener('resize', send);
} catch { worker = null; done(null); } // a very old browser: starts from a dark page

try {
  const { game } = await import('./main.js');
  line.hidden = true;
  // Impatient players can skip the wait with any key, a click or the phone.
  const skip = () => worker?.postMessage({ finish: true });
  const key = (e) => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); skip(); } };
  addEventListener('keydown', key); root.addEventListener('click', skip); game.onButton = skip;
  worker?.postMessage({ ready: true });
  const again = document.referrer.startsWith(`${location.origin}/`); if (again) skip(); // comes from another page of the game: no long show
  const dark = new OffscreenCanvas(4, 4); dark.getContext('2d').fillRect(0, 0, 4, 4);
  const [poster, bare] = await finished ?? [dark, dark];
  removeEventListener('keydown', key); removeEventListener('resize', send);
  game.begin(poster, bare, again); // draws the same picture in 3D before this page is taken away
  root.remove(); worker?.terminate();
} catch (error) {
  console.error(error);
  line.hidden = false; line.textContent = 'KAGE could not start. Please try a recent Chrome, Edge, Firefox or Safari.';
}
