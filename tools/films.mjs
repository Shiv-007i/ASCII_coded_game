// node tools/films.mjs <out.webp> <films, such as 0,1,5> <seconds, such as 0.6,1.7,2.8> [WxH] [level]   Pictures of the winner's films, every frame really drawn. Needs `npm run dev`.
import { openEye } from '../../../3D_character_generator/shared/photo.mjs';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('../../../3D_character_generator/node_modules/sharp');
const [, , out, films = '0,1,2,3,4,5', times = '0.8,1.8,3', size = '960x540', level = 1] = process.argv, [width, height] = size.split('x').map(Number), F = films.split(',').map(Number), T = times.split(',').map(Number), eye = await openEye();
try {
  const p = await eye.open('http://localhost:3220/multiplayer', { width, height, ready: '!!window.kage', patience: 40 }), pics = [];
  await p.run(`(async()=>{const k=window.kage,rest=(ms)=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<60&&!k.opening;i++){document.getElementById('intro')?.click();await rest(100)}k.renderer.setAnimationLoop(null);for(let i=0,t=performance.now();k.opening&&i<900;i++)k.frame(t+=16.7);k.player.stage=0;k.duel.open(null);k.duel.quick();k.setLevel(${+level});
    window.go=(s,all)=>{for(let t=0;t<s;t+=1/60){k.step(1/60);if(all)k.draw()}k.draw()};window.film=(n,w)=>{k.duel.which=n;while(k.duel.state!=='fight')k.step(1/60);k.duel.men[1-w].health=0;k.step(1/60);while(!k.victory.on)k.step(1/60)};document.querySelectorAll('.is-taken').forEach(e=>e.remove())})()`, 40);
  for (const [i, f] of F.entries()) { await p.run(`film(${f},${i % 2})`, 20); let was = 0; for (const t of T) { await p.run(`go(${t - was})`, 20); was = t; await new Promise((r) => setTimeout(r, t === T.at(-1) ? 1500 : 60)); pics.push(Buffer.from((await p.say('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } await p.run(`(()=>{kage.duel.men.forEach(m=>{m.wins=0});go(6)})()`, 20); }
  await sharp({ create: { width: width * T.length, height: height * F.length, channels: 3, background: '#000' } }).composite(pics.map((input, i) => ({ input, left: (i % T.length) * width, top: Math.floor(i / T.length) * height }))).webp({ quality: 88 }).toFile(out);
  console.log('errors:', [...new Set(p.errors)].map((e) => String(e).slice(0, 1200)).slice(0, 3).join('\n') || 'none');
} finally { await eye.close(); }
