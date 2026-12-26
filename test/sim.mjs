// A whole duel without a browser: two real fighters, the real rules and camera, pretend phones.
globalThis.document={getElementById:()=>null,createElement:()=>({getContext:()=>new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:1}):()=>({addColorStop(){}}),set:()=>true}),width:0,height:0,style:{}})};globalThis.matchMedia=()=>({matches:false});globalThis.addEventListener=()=>{};
const THREE=await import('three');const {Samurai}=await import('../src/samurai.js'),{LOOKS}=await import('../src/looks.js'),{Player}=await import('../src/player.js'),{Duel}=await import('../src/duel.js'),{Effects}=await import('../src/fx.js'),{PLACES,height}=await import('../src/world/terrain.js');
const floorY=PLACES.arena.y+.3;const solid={floor:()=>floorY,push:()=>null,cast:()=>Infinity};
export function make(aspect=1.96){
 const P=[{bits:0,x:0,y:0},{bits:0,x:0,y:0}];const tapped=(i)=>{const t=P[i].taps??0;P[i].taps=0;return t;};const lose=(seat)=>input.told({detail:{seat,on:false}}),find=(seat)=>input.told({detail:{seat,on:true}});const input={duel:false,phone:{seats:new Map([[0,1],[1,1]]),tell(){},buzz(){}},addEventListener(_,f){this.told=f;},who:(i)=>({phone:i,pads:[],keys:false}),read:(i)=>({bits:P[i].bits,taps:tapped(i),look:[0,0],drag:[0,0],walk:P[i].walk??null}),seat(i){return {read:()=>this.read(i)};}};
 const cam=new THREE.PerspectiveCamera(46,aspect,.1,900);const a=new Samurai(0,0,LOOKS[0]),b=new Samurai(1,0,LOOKS[1]);
 const p=new Player(null,cam,a,solid,[],input.seat(0)),q=new Player(null,cam,b,solid,[],input.seat(1));p.stage=q.stage=0;const fx=new Effects();const log=[];
 const ui=new Proxy({},{get:(_,k)=>(...x)=>{if(k==='over')ui_.over=x[0];if(k==='banner')log.push(x[0]);}}),ui_={};
 const duel=new Duel({players:[p,q],camera:cam,fx,input,ui,onLeave(){}});let time=0;
 const step=(real=1/60)=>{duel.update(real);const dt=real*fx.update(real,[a,b],cam);time+=dt;p.update(dt,real,fx);q.update(dt,real,fx);duel.settle(dt);a.update(dt,time,()=>floorY);b.update(dt,time,()=>floorY);duel.film(real);cam.updateMatrixWorld();fx.heard.length=0;fx.pulses.length=0;};
 return {P,lose,find,duel,cam,a,b,p,q,step,ui_,log,fx};
}
export const start=(g)=>{g.duel.open(null);for(let i=0;i<40;i++)g.step();g.P[0].bits=g.P[1].bits=64;g.step();g.step();g.P[0].bits=g.P[1].bits=0;for(let i=0;i<90;i++)g.step();g.P[0].bits=64;g.step();g.P[0].bits=0;let n=0;while(g.duel.state!=='fight'&&n++<900)g.step();return g.duel.state;};
export const pick=()=>{const r=Math.random(),dir=[0,1,2,4,8,8,4][Math.random()*7|0];return r<.3?[dir,8]:r<.55?[dir|16,2]:r<.78?[dir|32,2]:r<.86?[128|(Math.random()<.4?2:0),14]:r<.94?[dir|64,2]:[[48,192,80][Math.random()*3|0],3];};
