// node tools/bout.mjs [seconds of fighting] [WxH]   Two robots fight with real button presses. Says what broke, how often the special moves came, how fast the pictures are.
import { openEyes } from '../../../3D_character_generator/shared/photo.mjs';
const [, , seconds = 150, size = '1920x1080'] = process.argv, [width, height] = size.split('x').map(Number), eyes = await openEyes(2);
const START = `await new Promise(r=>setTimeout(r,1500));const k=window.kage;k.renderer.setAnimationLoop(null);dispatchEvent(new CustomEvent('kage-go'));k.opening=null;k.player.stage=0;k.duel.open(null);for(const m of k.duel.men)m.ready=true;k.step(.016);k.duel.quick();
  // A robot walks up, plays the strings of the table in rhythm, guards now and then, rolls away.
  const B={S:16,T:32,X:64,O:128};const real=[...(${JSON.stringify(['S S S S', 'S S T', 'S S S T', 'S T S', 'S T T', 'T T T', 'T T S', 'T S S', 'T S T'])})];let seed=11;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const bots=[0,1].map(i=>({plan:[],wait:0,held:0}));const codes=k.codes;
  k.input.read=(i=0)=>{const b=bots[i],me=k.duel.men[i].body,foe=k.duel.men[1-i].body,far=me.position.distanceTo(foe.position);b.wait-=1/60;let bits=0,taps=0;const over=k.duel.state==='over'||k.duel.state==='lobby';
    if(over){b.f=(b.f??0)+1;return{bits:b.f%60<4?codes.cross:0,taps:0,look:[0,0],walk:null,drag:[0,0]}}
    if(far>2.1&&!b.plan.length)bits|=k.duel.men[i].player.side>0?codes.right:codes.left;
    if(b.wait<=0){if(!b.plan.length&&far<2.4){const c=rnd();if(c<.75){b.plan=real[Math.floor(rnd()*real.length)].split(' ')}else if(c<.9){b.guard=.5}b.wait=.1+rnd()*.5}else if(b.plan.length){const w=me.sword;if(!w.busy||w.t>.2){const s=b.plan.shift();bits|=s==='S'?codes.square:codes.triangle;taps|=s==='S'?codes.square:codes.triangle;b.wait=.24+rnd()*.05}}}
    if(b.guard>0){b.guard-=1/60;bits|=codes.circle}return{bits,taps,look:[0,0],walk:null,drag:[0,0]}};`;
const page = async (eye) => eye.open('http://localhost:3220/multiplayer', { width, height, ready: '!!window.kage', patience: 60 });
try {
  const [a, b] = await Promise.all(eyes.map(page));
  const bout = a.run(`(async()=>{${START}const out={special:0,rounds:0,matches:0,bad:[],moves:{}};let was=null,st='';const t0=performance.now();for(let n=0;n<${+seconds}*60;n++){k.step(1/60);const d=k.duel;if(d.special&&!was)out.special++;was=d.special;if(d.state!==st){if(d.state==='down')out.rounds++;if(d.state==='over')out.matches++;st=d.state}
    for(const m of d.men){const p=m.body.position;if(![p.x,p.y,p.z,m.health].every(Number.isFinite))out.bad.push('NaN '+n);if(!d.special&&Math.hypot(p.x,p.z+9)>14.7)out.bad.push('left the lake '+n);if(m.body.sword.move)out.moves[m.body.sword.move]=1;const h=m.body.hero?.bones.Head;if(h&&!Number.isFinite(h.matrixWorld.elements[12]))out.bad.push('bones '+n)}
    if(out.bad.length>5)break;if(n%240===0)await new Promise(r=>setTimeout(r))}out.moves=Object.keys(out.moves).length;out.ms_per_step=+((performance.now()-t0)/(${+seconds}*60)).toFixed(2);return out})()`, 200);
  const speed = b.run(`(async()=>{${START}for(let i=0;i<100;i++)k.step(1/60);const times=[];let last=performance.now();let shows=0;await new Promise(done=>{let n=0;k.renderer.setAnimationLoop(t=>{const now=performance.now();times.push(now-last);last=now;k.frame(t);const gl=k.renderer.getContext();const px=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);if(k.finale.on)shows++;if(n===200&&!k.duel.special&&k.duel.state==='fight')k.duel.begin(k.duel.men[0],k.duel.men[1],{name:'Three thunders',kanji:'三雷'});if(++n>620)done()})});k.renderer.setAnimationLoop(null);times.splice(0,20);const s=[...times].sort((x,y)=>x-y);return{middle_ms:+s[s.length>>1].toFixed(1),slow_ms:+s[Math.floor(s.length*.98)].toFixed(1),worst_ms:+s.at(-1).toFixed(0),level:k.level,calls:k.renderer.info.render.calls,finale_frames:shows}})()`, 100);
  console.log(JSON.stringify({ bout: await bout, speed: await speed, errors: [...new Set([...a.errors, ...b.errors])].slice(0, 6) }, null, 1));
} finally { await Promise.all(eyes.map((e) => e.close())); }
