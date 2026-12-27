// node tools/look.mjs <out.webp> [WxH] [path] [js that runs in the page, once for every picture; pictures are split by "||"]
// Looks at the game as a player sees it. Needs `npm run dev`. The 3D engine's camera is used.
import { openEye } from '../../../3D_character_generator/shared/photo.mjs';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('../../../3D_character_generator/node_modules/sharp');
const [, , out, size = '1280x720', path = 'multiplayer', js = ''] = process.argv, [width, height] = size.split('x').map(Number), eye = await openEye();
try {
  const p = await eye.open(`http://localhost:3220/${path.replace(/^\/+/, '')}`, { width, height, ready: '!!window.kage', patience: 60 }), shots = js.split('||'), pics = [];
  // Hands: K.fight() begins a round at once, K.go(seconds) lets the game run by itself, step by step.
  await p.run(`(async()=>{const k=window.kage,rest=(ms)=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<60&&!k.opening;i++){document.getElementById('intro')?.click();await rest(100)}k.renderer.setAnimationLoop(null);for(let i=0,t=performance.now();k.opening&&i<900;i++)k.frame(t+=16.7);k.player.stage=0;document.querySelectorAll('.is-taken').forEach((e)=>e.remove());
    window.K={go(s,dt=1/60){for(let t=0;t<s;t+=dt)k.step(dt);k.draw();},intro(){k.opening=null;k.player.stage=0;if(!k.duel.on)k.duel.open(null);for(const m of k.duel.men)m.ready=true;K.go(.02)},
    fight(){k.opening=null;k.player.stage=0;if(!k.duel.on)k.duel.open(null);k.duel.quick();K.go(1.6)},
    look(e,t,fov=40){const c=k.camera;c.position.set(...e);c.up.set(0,1,0);c.lookAt(...t);c.fov=fov;c.updateProjectionMatrix();k.U.uEye.value.copy(c.position)},
    see(i,a=0,d=2.6,y=1.15,fov=40){const m=k.duel.men[i].body,p=m.position,q=m.yaw+a;K.look([p.x+Math.sin(q)*d,p.y+y,p.z+Math.cos(q)*d],[p.x,p.y+1,p.z],fov)},
    move(i,name){k.duel.men[i].body.sword.attack(name,true)}};return 1})()`, 60);
  for (const s of shots) { const v = await p.run(`(async()=>{${s}\n;kage.draw();await new Promise(r=>setTimeout(r,60));kage.draw();return globalThis.said??null})()`, 60); if (v) console.log(v); pics.push(Buffer.from((await p.say('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
  const cols = pics.length > 1 ? 2 : 1; await sharp({ create: { width: cols * width, height: Math.ceil(pics.length / cols) * height, channels: 3, background: '#000' } }).composite(pics.map((input, i) => ({ input, left: (i % cols) * width, top: Math.floor(i / cols) * height }))).webp({ quality: 88 }).toFile(out);
  console.log('errors:', p.errors.slice(0, 6).join(' | ') || 'none'); await p.close();
} finally { await eye.close(); }
