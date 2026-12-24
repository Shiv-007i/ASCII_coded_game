// node tools/sweep.mjs [cell] [lines] [seconds]: the robot spreads over the valley like water, only from places it has really reached,
// running, jumping and rolling in eight directions from each. BOX=x0,x1,z0,z1 keeps to one area, SAVE=file writes the places down, OLD=1 leaves out the rule in src/world/hard.js.
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import os from 'node:os';
if (isMainThread) {
  const cell = +(process.argv[2] ?? 2), lines = +(process.argv[3] ?? 20), limit = +(process.argv[4] ?? 50) * 1000, n = Math.max(1, Math.min(5, os.cpus().length - 1, Math.floor(os.freemem() / 1.5e9)));
  const all = {}, seen = new Set(), queue = []; let runs = 0, busy = 0, left = 0; const key = (p) => `${Math.round(p[0] / cell)},${Math.round(p[1] / 0.9)},${Math.round(p[2] / cell)}`, box = process.env.BOX?.split(',').map(Number), add = (p) => { if (box && (p[0] < box[0] || p[0] > box[1] || p[2] < box[2] || p[2] > box[3])) return; const k = key(p); if (!seen.has(k)) { seen.add(k); queue.push(p); } };
  for (const p of process.env.SEED ? [process.env.SEED.split(',').map(Number)] : [[0, 1, -5], [1, 1, 60], [1, 1, 30], [1, 1, 92], [16, 1.3, 40], [28, 1.6, -24], [-30, 1, 3], [57, 2, 5], [66, 5.6, 22]]) add(p);
  const workers = Array.from({ length: n }, () => new Worker(new URL(import.meta.url))), t0 = performance.now(); let started = 0, t = 0;
  await new Promise((done) => {
    const give = (w) => { if (performance.now() - t > limit) { left += queue.length; queue.length = 0; } if (queue.length) { busy++; w.idle = false; w.postMessage(queue.splice(0, 6)); } else { w.idle = true; if (!busy) done(); } };
    for (const w of workers) { w.on('error', (e) => { console.error(e); process.exit(1); }); w.on('message', (m) => { if (m === 'ready') { t ||= performance.now(); started++; give(w); return; } busy--; runs += m.runs; for (const [k, l] of Object.entries(m.found)) (all[k] ??= []).push(...l); m.ends.forEach(add); for (const v of workers) if (v === w || v.idle) give(v); }); }
  });
  for (const w of workers) w.terminate();
  if (process.env.SAVE) (await import('node:fs')).writeFileSync(process.env.SAVE, JSON.stringify([...seen]));
  console.log(`${seen.size} places reached, ${left} not visited, ${runs} runs, ${((performance.now() - t0) / 1000).toFixed(0)} s, ${n} workers`); let bad = 0;
  for (const [kind, list] of Object.entries(all)) { // near ones are the same fault
    const groups = []; for (const f of list.sort((a, b) => (b.v ?? 0) - (a.v ?? 0))) { const g = groups.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < 1.3 && Math.abs(q.y - f.y) < 1.2); if (g) g.n++; else groups.push({ ...f, n: 1 }); }
    bad += groups.length; console.log(`${kind}: ${list.length} times, ${groups.length} places`); for (const g of groups.sort((a, b) => b.n - a.n).slice(0, lines)) console.log(`  ${g.x.toFixed(1)}, ${g.y.toFixed(2)}, ${g.z.toFixed(1)}  x${g.n}  ${g.v?.toFixed?.(2) ?? ''} ${g.how ?? ''}`);
  }
  process.exitCode = bad ? 1 : 0;
} else {
  const { robot, solid, seen, EDGE } = await import('./robot.mjs'), look = seen(), r = robot(), { s } = r; let k = 0;
  parentPort.on('message', (starts) => {
    const found = {}, ends = []; let runs = 0, from; const note = (kind, v, how) => (found[kind] ??= []).push({ x: s.position.x, y: s.position.y, z: s.position.z, v, how: `${how} from ${from.map((q) => +q.toFixed(2))}` });
    for (from of starts) for (let d = 0; d < 8; d++) {
      const [x, y, z] = from, dt = [1 / 60, 1 / 60, 0.05, 1 / 30][(d + k) % 4], act = [null, 'jump', 'roll', null, 'jump', null, 'roll', null][(d + k * 3) % 8], go = d * Math.PI / 4 + (k % 5) * 0.13, way = `${act ?? 'run'} ${(1 / dt).toFixed(0)}fps ${(go * 57.3).toFixed(0)}deg`;
      const begin = () => { r.put(x, z, y + 0.1); s.position.set(x, y, z); }; begin(); runs++; let hops = 0, was = true; const bad = new Set();
      for (let t = 0, f = 0; t < 1.5; t += dt, f++) {
        for (const w of r.step(dt, go, act && f === Math.round(0.45 / dt) ? act : null)) if (!bad.has(w)) { bad.add(w); note(w, 1, way); }
        if (!act && was && !s.grounded) hops++; was = s.grounded;
        if (t > 0.3 && !bad.has('ghost') && f % 3 === 0) { const g = r.inside(look, 0.12); if (g > 0.03) { bad.add('ghost'); note('ghost', g, way); } }
      }
      if (hops > 3) note('bounce', hops, way);
      for (let q = 0; q < 90 && (q < 6 || !s.grounded); q++) r.step(1 / 60, null, null); if (!s.grounded) note('falls', 1, way);
      const deep = r.inside(solid, 0.24); if (deep > 0.08) note('inside', deep, way);
      const a = s.position.clone(); if (Math.hypot(a.x, a.z) < EDGE - 4) ends.push([a.x, a.y, a.z]);
      if (d % 2 === 0) { let most = 0; for (let e = 0; e < 8 && most < 0.5; e++) { r.put(a.x, a.z, a.y + 0.1); s.position.copy(a); for (let f = 0; f < 60; f++) r.step(1 / 60, e * Math.PI / 4, f === 20 ? 'jump' : null); most = Math.max(most, Math.hypot(s.position.x - a.x, s.position.z - a.z)); } if (most < 0.5) { s.position.copy(a); note('stuck', most, way); } }
    }
    k++; parentPort.postMessage({ found, runs, ends });
  });
  parentPort.postMessage('ready');
}
