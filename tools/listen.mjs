// node tools/listen.mjs <out.wav> [seconds] [battle 0..1] [from bar]   Records the music without playing it, and says what it is made of. Needs `npm run dev`.
import fs from 'node:fs';
import { openEye } from '../../../3D_character_generator/shared/photo.mjs';
const [, , out, seconds = 40, battle = 1, bar = 0] = process.argv, eye = await openEye();
try {
  const p = await eye.open('http://localhost:3220/src/battle-music.js', { width: 320, height: 200, ready: 'true', patience: 10 });
  const r = await p.run(`(async()=>{const S=${+seconds},B=${+battle},sr=44100,ctx=new OfflineAudioContext(2,S*sr,sr),{Sound}=await import('/src/sound.js'),s=new Sound(ctx);
    let kept=0;const t0=performance.now();const keep=s.band.onkeep;s.band.onkeep=(...a)=>{kept=performance.now();keep(...a)};kept=performance.now();await new Promise(r=>setTimeout(r,2500));while(performance.now()-kept<2500)await new Promise(r=>setTimeout(r,100));
    const t1=performance.now();s.battle=B;s.heat=${+(process.argv[6] ?? 0)};s.from=-16*${+bar};s.calm.gain.value=1-B*.8;s.war.gain.value=Math.min(1,B*1.7)*.95;s.schedule(1.4);for(let q=1;q<S;q++)ctx.suspend(q).then(()=>{s.schedule(q+1.4);ctx.resume()}); // a moment ahead, as in the game
    const t2=performance.now(),b=await ctx.startRendering(),t3=performance.now(),L=b.getChannelData(0),R=b.getChannelData(1),n=L.length;
    const m=new Float32Array(n);for(let i=0;i<n;i++)m[i]=(L[i]+R[i])/2;const lp=(f)=>{const k=1-Math.exp(-2*Math.PI*f/sr),o=new Float32Array(n);let y=0,z=0;for(let i=0;i<n;i++){y+=(m[i]-y)*k;z+=(y-z)*k;o[i]=z}return o};
    const E=(a)=>{let e=0;for(const v of a)e+=v*v;return e/n},low=lp(110),all=E(m),mid=lp(2500);let peak=0;for(const v of m)peak=Math.max(peak,Math.abs(v));
    // booms: how often the bass jumps up, and how even the distances are
    const w=Math.floor(sr*.02),env=[];for(let i=0;i+w<n;i+=w){let e=0;for(let j=0;j<w;j++)e+=low[i+j]**2;env.push(Math.sqrt(e/w))}const top=[...env].sort((a,b)=>b-a)[Math.floor(env.length*.05)],hits=[];for(let i=3;i<env.length;i++)if(env[i]>top*.45&&env[i]>env[i-3]*1.7&&i-(hits.at(-1)??-9)>5)hits.push(i);
    const pcm=new Int16Array(n);for(let i=0;i<n;i++)pcm[i]=Math.max(-1,Math.min(1,m[i]))*32767;let str='';const u=new Uint8Array(pcm.buffer);for(let i=0;i<u.length;i+=32768)str+=String.fromCharCode(...u.subarray(i,i+32768));
    const parts=[];for(let k=0;k<S/4;k++)parts.push(+(10*Math.log10(E(m.subarray(k*4*sr,(k+1)*4*sr))*n/(4*sr)+1e-9)).toFixed(1));
    return JSON.stringify({info:{made_in_s:+((t1-t0)/1e3-2.5).toFixed(1),rendered_in_s:+((t3-t2)/1e3).toFixed(1),loudness_db:+(10*Math.log10(all)).toFixed(1),peak:+peak.toFixed(2),bass_share:+(E(low)/all).toFixed(2),above_2500_share:+(1-E(mid)/all).toFixed(2),booms_per_second:+(hits.length/S).toFixed(2),every_4_s_db:parts},wav:btoa(str)})})()`, 55);
  const { info, wav } = typeof r === 'string' ? JSON.parse(r) : r, d = Buffer.from(wav, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  fs.writeFileSync(out, Buffer.concat([h, d])); console.log(JSON.stringify(info), [...new Set(p.errors)].slice(0, 3));
} finally { await eye.close(); }
