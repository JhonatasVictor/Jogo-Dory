(()=>{
const T=32, VH=320, LH=10, TIME_LIMIT=330*60, BOSS_TIME=240*60; // 5:30 to reach the house, then 4:00 to beat the boss
let VW=576; // logical view width: grows with wider screens, so a bigger window shows more of the farm
let LW=600;
const cv=document.getElementById('game'), ctx=cv.getContext('2d');
const barkBtn=document.getElementById('bBark');
const stage=document.getElementById('stage');
/* Fit the canvas to the stage: height is always 320 game units, width follows the screen shape (480–960 units),
   so a wider window or phone shows more of the farm */
function resize(){
  const r=stage.getBoundingClientRect(); if(!r.width||!r.height) return;
  const asp=r.width/r.height;
  VW=Math.round(Math.max(480,Math.min(960,VH*asp)));
  let w=r.width, h=w*VH/VW; if(h>r.height){ h=r.height; w=h*VW/VH; }
  cv.style.width=w+'px'; cv.style.height=h+'px';
  cv.style.left=((r.width-w)/2)+'px';
  cv.style.top=(asp<1?Math.max(0,(r.height-h)*0.3):(r.height-h)/2)+'px';
  const dpr=window.devicePixelRatio||1, s=Math.max(1,Math.min(3,w*dpr/VW));
  const cw=Math.round(VW*s), ch=Math.round(VH*s);
  if(cv.width!==cw||cv.height!==ch){ cv.width=cw; cv.height=ch; }
  // top buttons sit just under the score, aligned with the right edge of the picture
  const tb=document.getElementById('tbtns');
  if(tb){ const sc=h/VH; tb.style.top=(parseFloat(cv.style.top)+36*sc)+'px'; tb.style.right='calc(max('+(((r.width-w)/2)+10)+'px, env(safe-area-inset-right, 0px)) + 4px)'; }
}
addEventListener('resize',resize);
addEventListener('orientationchange',()=>setTimeout(resize,150));
if(window.ResizeObserver) new ResizeObserver(resize).observe(stage);
/* touch layout: on for coarse pointers, and as soon as anyone touches the screen */
function setTouch(on){ document.body.classList.toggle('touch',on); requestAnimationFrame(resize); }
const isTouchUI=()=>document.body.classList.contains('touch');
const isPortraitTouch=()=>isTouchUI()&&innerHeight>innerWidth;
setTouch(matchMedia('(pointer:coarse)').matches||(navigator.maxTouchPoints>0&&matchMedia('(hover:none)').matches));
addEventListener('touchstart',()=>setTouch(true),{passive:true,once:true});

/* ---------- Audio ---------- */
let ac=null, muted=false;
function ensureAudio(){ if(!ac){ try{ ac=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} } if(ac&&ac.state==='suspended') ac.resume(); }
function tone(type,f1,f2,dur,vol,delay=0){
  if(!ac||muted) return;
  const t=ac.currentTime+delay, o=ac.createOscillator(), g=ac.createGain();
  o.type=type; o.frequency.setValueAtTime(f1,t); o.frequency.exponentialRampToValueAtTime(Math.max(30,f2),t+dur);
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+dur+0.02);
}
const sfx={
  jump(){tone('square',320,640,0.13,0.06)},
  djump(){tone('triangle',500,1200,0.15,0.07)},
  stomp(){tone('square',720,240,0.09,0.08); tone('triangle',520,180,0.12,0.07,0.06)},
  coin(){tone('triangle',990,990,0.06,0.07); tone('triangle',1480,1480,0.08,0.07,0.06)},
  hurt(){tone('sawtooth',360,90,0.32,0.07)},
  life(){[660,880,1100].forEach((f,i)=>tone('triangle',f,f,0.09,0.07,i*0.08))},
  save(){[520,780].forEach((f,i)=>tone('sine',f,f,0.12,0.08,i*0.1))},
  win(){[523,659,784,1046,784,1046].forEach((f,i)=>tone('square',f,f,0.12,0.05,i*0.12))},
  over(){[392,330,262,196].forEach((f,i)=>tone('triangle',f,f*0.97,0.2,0.08,i*0.18))},
  bonk(){tone('square',180,120,0.08,0.07)},
  sprout(){[400,500,600,800].forEach((f,i)=>tone('triangle',f,f*1.05,0.07,0.06,i*0.05))},
  power(){[523,659,784,1046,1318].forEach((f,i)=>tone('square',f,f,0.08,0.05,i*0.07))},
  powerdown(){[700,520,380,260].forEach((f,i)=>tone('square',f,f,0.08,0.05,i*0.07))},
  bark(){tone('sawtooth',620,260,0.11,0.08); tone('square',480,200,0.1,0.05,0.03)},
  yip(){tone('square',900,500,0.06,0.05); tone('square',850,450,0.06,0.05,0.1)},
  tickT(){tone('sine',1200,1200,0.04,0.05)}
};
const muteBtn=document.getElementById('mute');
muteBtn.addEventListener('click',()=>{muted=!muted; muteBtn.textContent='Som: '+(muted?'desligado':'ligado'); ensureAudio();});

/* ---------- Level ---------- */
let grid, items, rats, crows, mplats, checkpoints, totalCoins, houseX, arenaLockX, arenaWallTx, arenaEndTx;
const SOLID='#BGHUI';
function cell(tx,ty){ if(ty<0||ty>=LH||tx<0||tx>=LW) return '.'; return grid[ty][tx]; }
function solidAt(tx,ty){ if(tx<0||tx>=LW) return true; if(ty<0||ty>=LH) return false; return SOLID.includes(grid[ty][tx]); }
function standable(c){ return SOLID.includes(c)||c==='-'; }
function buildLevel(){
  const MAXW=900;
  grid=Array.from({length:LH},()=>Array(MAXW).fill('.'));
  items=[]; rats=[]; crows=[]; mplats=[]; checkpoints=[];
  const set=(x,y,c)=>{grid[y][x]=c};
  const ground=(a,b)=>{for(let x=a;x<=b;x++){grid[8][x]='#';grid[9][x]='#';}};
  const crate=(x,y)=>set(x,y,'B');
  const col=(x,top)=>{for(let y=top;y<8;y++)crate(x,y)};
  const plank=(x,y,n)=>{for(let i=0;i<n;i++)set(x+i,y,'-')};
  const coin=(x,y)=>items.push({x:x*T+16,y:y*T+16,got:false,ph:(x*7+y)%9});
  const coins=(x,y,n)=>{for(let i=0;i<n;i++)coin(x+i,y)};
  const rat=(x,row=8)=>rats.push({x:x*T+4,y:row*T-14,w:24,h:14,vx:0,vy:0,dir:-1,speed:0.75+Math.min(0.5,x/1200),active:false,dead:false,dt:0,t:x*13});
  const crow=(x,row)=>crows.push({x:x*T,y0:row*T,y:row*T,w:24,h:14,t:x*7,dead:false,dt:0,active:false});
  const thorn=x=>set(x,7,'S');
  const water=(a,b)=>{for(let x=a;x<=b;x++) set(x,9,'~');};
  const mplat=(x,row,axis,rangeT,speed)=>mplats.push({x0:x*T,y0:row*T,axis,range:rangeT*T,speed,ph:0,x:x*T,y:row*T,w:64,h:10,dx:0,dy:0});

  // Opening meadow: the brick with Bidu's coin sits right above the start
  ground(0,34); set(4,5,'I');
  coins(8,6,3);
  crate(14,5); set(15,5,'G'); crate(16,5); coin(14,4); coin(16,4);
  rat(21); thorn(25); coins(24,5,3); rat(30);
  let X=35;

  const seg={
    gap(w,pw=0){ if(pw) plank(X+Math.floor((w-pw)/2),6,pw); X+=w; },
    meadow(len,nr=2,nt=0,crowRow=0){ const a=X; ground(a,a+len-1);
      coins(a+Math.floor(len/2)-2,6,4);
      for(let i=0;i<nr;i++) rat(a+4+Math.floor((len-7)*(i+0.5)/nr));
      for(let i=0;i<nt;i++){ const tx=a+3+Math.floor((len-6)*(i+1)/(nt+1)); thorn(tx); coin(tx,5); }
      if(crowRow){ crow(a+len-2,crowRow); if(len>20) crow(a+len+6,crowRow-1); }
      X+=len; },
    stairs(){ const a=X; ground(a,a+11); crate(a+2,7); col(a+3,6); col(a+4,5); col(a+5,4); coin(a+4,3); coin(a+5,2); rat(a+9); X+=12; },
    crates(gift){ const a=X; ground(a,a+13); crate(a+4,5); set(a+5,5,gift); crate(a+6,5); coin(a+4,4); coin(a+6,4); rat(a+10); X+=14; },
    planks(){ const a=X; ground(a,a+17); plank(a+3,6,3); plank(a+7,4,3); plank(a+11,2,3); coin(a+4,5); coin(a+8,3); coins(a+11,1,3); rat(a+6); rat(a+14); X+=18; },
    river(w,plats){ water(X,X+w-1); plats.forEach(([dx,row,axis,r,s])=>mplat(X+dx,row,axis,r,s)); coins(X+Math.floor(w/2)-1,3,2); X+=w; },
    checkpoint(){ ground(X,X+7); checkpoints.push((X+3)*T); X+=8; },
    tunnel(len){ const a=X; ground(a,a+len-1); for(let i=2;i<len-2;i++) crate(a+i,5); coins(a+3,7,len-6); rat(a+Math.floor(len/2)); rat(a+len-3); X+=len; },
    islands(n){ for(let i=0;i<n;i++){ X+=3; ground(X,X+3); coins(X+1,5,2); } X+=4+3; },
    wall(){ const a=X; ground(a,a+11); crate(a+3,7); col(a+4,6); col(a+5,5); col(a+6,5); coin(a+5,3); coin(a+6,3); rat(a+9); X+=12; },
    highway(len){ const a=X; ground(a,a+len-1); plank(a+2,5,len-4); coins(a+3,4,len-6);
      for(let i=0;i<3;i++) rat(a+4+Math.floor((len-8)*i/2)); thorn(a+Math.floor(len/2)); crow(a+len,3); X+=len; },
    // casinha do Bidu + arena do chefão (parede esquerda é fechada quando a luta começa)
    end(){ const a=X; ground(a,a+57); coins(a+3,6,3); rat(a+8); rat(a+11); houseX=(a+17)*T; arenaWallTx=a+21; arenaLockX=(a+23)*T; arenaEndTx=a+57; col(a+57,1); X+=58; }
  };
  seg.gap(3); seg.stairs(); seg.meadow(20,2,1); seg.crates('H'); seg.gap(4,2); seg.planks();
  seg.river(8,[[2,6,'x',3,0.02]]);
  seg.checkpoint();
  seg.meadow(22,3,1,6); seg.tunnel(14); seg.gap(3); seg.crates('G'); seg.islands(3); seg.wall();
  seg.meadow(18,2,2,5);
  seg.river(10,[[1,6,'y',2,0.025],[6,5,'x',2,0.03]]);
  seg.checkpoint();
  seg.highway(20); seg.crates('H'); seg.gap(4,2); seg.stairs(); seg.meadow(24,4,2,6); seg.islands(4); seg.tunnel(16);
  seg.river(12,[[1,6,'x',2,0.03],[5,4,'y',2,0.025],[9,6,'x',1,0.03]]);
  seg.checkpoint();
  seg.crates('G'); seg.planks(); seg.meadow(20,3,2,5); seg.wall(); seg.gap(4,2); seg.highway(22); seg.crates('H'); seg.islands(3);
  seg.meadow(26,5,3,6);
  seg.river(10,[[1,5,'x',5,0.018]]);
  seg.stairs(); seg.end();
  LW=X;
  totalCoins=items.length;
}

/* ---------- Physics helper ---------- */
function moveEntity(e){
  e.hitWall=0; e.bonk=null;
  e.x+=e.vx;
  let top=Math.floor(e.y/T), bot=Math.floor((e.y+e.h-0.01)/T);
  if(e.vx>0){ const tx=Math.floor((e.x+e.w)/T); for(let ty=top;ty<=bot;ty++) if(solidAt(tx,ty)){e.x=tx*T-e.w;e.vx=0;e.hitWall=1;break;} }
  else if(e.vx<0){ const tx=Math.floor(e.x/T); for(let ty=top;ty<=bot;ty++) if(solidAt(tx,ty)){e.x=(tx+1)*T;e.vx=0;e.hitWall=-1;break;} }
  const prevBottom=e.y+e.h;
  e.y+=e.vy; e.onGround=false;
  const l=Math.floor(e.x/T), r=Math.floor((e.x+e.w-0.01)/T);
  if(e.vy>0){
    const ty=Math.floor((e.y+e.h)/T);
    for(let tx=l;tx<=r;tx++){ const c=cell(tx,ty);
      if(solidAt(tx,ty)||(c==='-'&&prevBottom<=ty*T+0.5)){ e.y=ty*T-e.h; e.vy=0; e.onGround=true; break; } }
  } else if(e.vy<0){
    const ty=Math.floor(e.y/T);
    const cx=Math.floor((e.x+e.w/2)/T);
    const order=[cx,l,r].filter((v,i,a)=>a.indexOf(v)===i&&v>=l&&v<=r);
    for(const tx of order) if(solidAt(tx,ty)){ e.y=(ty+1)*T; e.vy=0; e.bonk={tx,ty}; break; }
  }
}
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;

/* ---------- Game state ---------- */
let state='title', paused=false, p, bidu=null, trail=[], camX=0, hearts, coinsGot, score, frames, combo;
let parts=[], pops=[], savedX=0, fin=0, tick=0, treats=[], waves=[], bumps=[];
let introT=0, introJump=false, introCoin=null, bannerT=0, bannerTxt='', overReason='';
let phase='run', boss=null, bossFrames=0, runLeft=0, finBoss=0, warned=false, drops=[], bossDeadT=0, shake=0;
const keys={left:false,right:false,run:false,jump:false,bark:false};

function newGirl(){ return {x:4*T+7,y:8*T-44,w:18,h:44,vx:0,vy:0,f:1,coyote:0,buf:0,anim:0,inv:0,onGround:true,skid:false,land:0,bark:false,boots:false,usedDouble:false,plat:null,barkCd:0}; }
function newBidu(x,y){ return {x,y,f:1,anim:0,moving:false,air:false,barkAnim:0}; }
function startGame(){
  buildLevel();
  p=newGirl(); bidu=null; trail=[];
  camX=0; hearts=3; coinsGot=0; score=0; frames=0; combo=0; parts=[]; pops=[]; savedX=0; fin=0; paused=false;
  treats=[]; waves=[]; bumps=[]; introT=0; introJump=false; introCoin=null; bannerT=0; overReason='';
  phase='run'; boss=null; bossFrames=0; runLeft=0; finBoss=0; warned=false; drops=[]; bossDeadT=0; shake=0;
  state='intro'; syncBarkBtn();
}
function syncBarkBtn(){ barkBtn.classList.toggle('dim',!(p&&p.bark)); }
function banner(t,d=120){ bannerTxt=t; bannerT=d; }
function respawn(){
  p.x=savedX||4*T+7; p.y=8*T-p.h; p.vx=0; p.vy=0; p.inv=90; p.plat=null;
  camX=Math.max(0,p.x-VW*0.35);
  if(bidu){ bidu.x=p.x-16; bidu.y=8*T; } trail=[];
}
function hurt(dir){
  if(p.boots||p.bark){
    if(p.boots){ p.boots=false; pop(p.x+9,p.y-10,'Perdeu as botas'); }
    else { p.bark=false; syncBarkBtn(); pop(p.x+9,p.y-10,'Perdeu o latido'); }
    sfx.powerdown(); p.inv=100; p.vy=-4; p.vx=dir*2.5; burst(p.x+9,p.y+20,'#ffd34d',12);
    return;
  }
  hearts--; sfx.hurt(); p.inv=100; p.vy=-5; p.vx=dir*3;
  burst(p.x+9,p.y+20,'#ff6b6b',10);
  if(hearts<=0) gameOver('hearts');
}
function gameOver(reason){ state='over'; overReason=reason; sfx.over(); }
function burst(x,y,col,n,spd=2.5){ for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=Math.random()*spd+0.5; parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-1,life:30+Math.random()*15,col,r:2+Math.random()*2});} }
function smoke(x,y,n){ for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=Math.random()*1.6+0.4; parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-0.6,life:34,col:'rgba(255,255,255,0.9)',r:4+Math.random()*4,g:-0.02});} }
function dust(x,y,n=4){ for(let i=0;i<n;i++) parts.push({x:x+(Math.random()-0.5)*14,y,vx:(Math.random()-0.5)*1.2,vy:-Math.random()*0.8,life:18,col:'rgba(255,245,225,0.8)',r:2.5+Math.random()*2}); }
function pop(x,y,txt){ pops.push({x,y,txt,life:55}); }
function killEnemy(e,pts){ e.dead=true; e.dt=34; score+=pts; pop(e.x+12,e.y-6,'+'+pts); burst(e.x+12,e.y+6,'#ffd34d',8,2); }
function doBark(){
  if(state!=='play'||paused||!bidu||p.barkCd>0) return;
  bidu.barkAnim=12;
  if(!p.bark){ p.barkCd=20; sfx.yip(); pop(bidu.x,bidu.y-30,'au!'); return; }
  p.barkCd=22; sfx.bark();
  waves.push({x:bidu.x+p.f*14,y:bidu.y-22,dir:p.f,life:50,t:0});
}

/* ---------- Player update (shared by intro and play) ---------- */
function updatePlayer(dir,run,jumpHeld){
  if(p.plat){ const m=p.plat; if(p.x+p.w>m.x&&p.x<m.x+m.w){ p.x+=m.dx; p.y=m.y-p.h; } p.plat=null; }
  const max=run?4.2:2.6;
  if(dir){
    if(p.onGround&&Math.sign(p.vx)===-dir&&Math.abs(p.vx)>0.8){ p.vx+=dir*0.34; if(!p.skid) dust(p.x+9,p.y+p.h,3); p.skid=true; }
    else { p.vx+=dir*(p.onGround?(run?0.16:0.12):0.11); p.skid=false; }
    if(Math.abs(p.vx)>max) p.vx=Math.sign(p.vx)*Math.max(max,Math.abs(p.vx)-0.08);
    p.f=dir;
  } else {
    p.skid=false;
    const fr=p.onGround?0.15:0.03;
    p.vx=Math.abs(p.vx)<=fr?0:p.vx-Math.sign(p.vx)*fr;
  }
  if(p.onGround){ p.coyote=6; p.usedDouble=false; } else if(p.coyote>0) p.coyote--;
  if(p.buf>0) p.buf--;
  if(p.buf>0&&p.coyote>0){
    p.vy=-(8.6+Math.abs(p.vx)*0.35); p.coyote=0; p.buf=0; p.onGround=false; sfx.jump(); dust(p.x+9,p.y+p.h,4);
  } else if(p.buf>0&&!p.onGround&&p.boots&&!p.usedDouble){
    p.vy=-8.4; p.usedDouble=true; p.buf=0; sfx.djump();
    for(let i=0;i<8;i++) parts.push({x:p.x+9+(Math.random()-0.5)*12,y:p.y+p.h,vx:(Math.random()-0.5)*2,vy:Math.random()*1.5,life:20,col:'#ffd34d',r:2+Math.random()*1.5});
  }
  const g=(p.vy<0&&jumpHeld)?0.38:0.9;
  p.vy=Math.min(p.vy+g,9.5);
  const wasAir=!p.onGround, fallV=p.vy, pb=p.y+p.h;
  moveEntity(p);
  if(!p.onGround&&p.vy>=0){
    for(const m of mplats){ const prevTop=m.y-m.dy;
      if(p.x+p.w>m.x+2&&p.x<m.x+m.w-2&&pb<=prevTop+2&&p.y+p.h>=m.y){ p.y=m.y-p.h; p.vy=0; p.onGround=true; p.plat=m; break; } }
  }
  if(p.onGround){ combo=0; if(wasAir&&fallV>3){ dust(p.x+9,p.y+p.h,5); p.land=6; } }
  if(p.land>0) p.land--;
  if(p.barkCd>0) p.barkCd--;
  p.anim+=Math.abs(p.vx)*0.15+(p.onGround&&Math.abs(p.vx)>0.1?0.04:0);
  if(p.inv>0) p.inv--;

  if(p.bonk){
    const {tx,ty}=p.bonk, c=grid[ty][tx];
    if(c==='I'){
      grid[ty][tx]='U'; bumps.push({tx,ty,t:10}); sfx.sprout();
      introCoin={x:tx*T+16,y:ty*T+16,stage:'up',t:0};
    } else if(c==='G'||c==='H'){
      grid[ty][tx]='U'; bumps.push({tx,ty,t:10}); sfx.sprout();
      treats.push({x:tx*T+16,y:ty*T+16,top:ty*T-16,t:0,kind:c==='G'?'bark':'boots'});
      burst(tx*T+16,ty*T,'#ffe27a',8,1.8);
      for(const r of rats) if(!r.dead&&r.onGround&&Math.abs(r.x+12-(tx*T+16))<24&&Math.abs(r.y+r.h-ty*T)<4) killEnemy(r,200);
    } else { bumps.push({tx,ty,t:10}); sfx.bonk(); }
  }
}

function updateBidu(){
  if(!bidu) return;
  trail.push({y:p.y+p.h,g:p.onGround});
  if(trail.length>14) trail.shift();
  const tx=p.x+p.w/2-p.f*26;
  const dx=Math.max(-5,Math.min(5,(tx-bidu.x)*0.15));
  bidu.x+=dx;
  bidu.y=trail[0].y; bidu.air=!trail[0].g;
  bidu.moving=Math.abs(dx)>0.25;
  if(bidu.moving) bidu.f=Math.sign(dx); else bidu.f=p.f;
  bidu.anim+=Math.abs(dx)*0.18;
  if(bidu.barkAnim>0) bidu.barkAnim--;
  if(p.bark&&tick%7===0) parts.push({x:bidu.x+(Math.random()-0.5)*20,y:bidu.y-10-Math.random()*14,vx:0,vy:-0.4,life:22,col:'rgba(255,214,90,0.9)',r:1.5+Math.random()*1.5});
}

function updateWorld(){
  for(const m of mplats){
    m.ph+=m.speed; const k=(1-Math.cos(m.ph))/2;
    const nx=m.axis==='x'?m.x0+k*m.range:m.x0, ny=m.axis==='y'?m.y0-k*m.range:m.y0;
    m.dx=nx-m.x; m.dy=ny-m.y; m.x=nx; m.y=ny;
  }
  for(const b of bumps) b.t--;
  bumps=bumps.filter(b=>b.t>0);
}

/* ---------- Chefão: o Ratão ---------- */
function startBoss(){
  phase='boss'; runLeft=Math.max(0,TIME_LIMIT-frames); fin=frames; bossFrames=0;
  for(let y=1;y<8;y++) grid[y][arenaWallTx]='B'; // fecha a arena atrás da Doriane
  boss={x:Math.min((arenaEndTx-3)*T,camX+VW-100),y:8*T-38,w:64,h:38,vx:0,vy:0,dir:-1,hp:5,max:5,st:'roar',t:0,inv:0,anim:0,spawnT:0,hintT:0,onGround:false,hitWall:0};
  shake=8; sfx.hurt(); burst(boss.x+32,boss.y+20,'#cfcfdc',14,3);
  banner('O RATÃO CHEFE! Pule na CABEÇA dele! Você tem 4 minutos',210);
}
function winGame(){
  state='win'; finBoss=bossFrames;
  score+=hearts*500+Math.floor(runLeft/60)*10+Math.floor(Math.max(0,BOSS_TIME-bossFrames)/60)*10;
  sfx.win();
}
function updateBoss(){
  const b=boss; b.t++; b.anim+=0.15; if(b.inv>0) b.inv--; if(b.hintT>0) b.hintT--;
  if(b.st==='dead'){
    bossDeadT++; b.vx=0; b.vy=Math.min(b.vy+0.6,8); moveEntity(b);
    if(bossDeadT%5===0) burst(b.x+Math.random()*b.w,b.y+Math.random()*b.h,'#ffd34d',6,2.4);
    if(bossDeadT>110) winGame();
    return;
  }
  b.vy=Math.min(b.vy+0.6,9);
  const toP=Math.sign((p.x+p.w/2)-(b.x+b.w/2))||1, rage=b.max-b.hp;
  if(b.st==='roar'){ b.vx=0; if(b.t%14===0) shake=3; if(b.t>85){ b.st='walk'; b.t=0; } }
  else if(b.st==='walk'){ b.dir=toP; b.vx=b.dir*(0.9+rage*0.22); if(b.t>(b.hp<=2?105:160)){ b.st='windup'; b.t=0; } }
  else if(b.st==='windup'){ b.vx=0; b.dir=toP; if(b.t>42){ b.st='charge'; b.t=0; } }
  else if(b.st==='charge'){ b.vx=b.dir*(4+rage*0.3); }
  else if(b.st==='dizzy'){ b.vx=0; if(b.t>130){ b.st='walk'; b.t=0; } }
  else if(b.st==='hurt'){ b.vx=0; if(b.t>40){ b.st='walk'; b.t=0; } }
  moveEntity(b);
  if(b.st==='charge'){
    if(b.hitWall){ b.st='dizzy'; b.t=0; b.vx=0; shake=11; sfx.bonk(); burst(b.x+(b.dir>0?b.w:0),b.y+20,'rgba(255,245,225,0.9)',10,2.2); pop(b.x+b.w/2,b.y-14,'Tontinho!'); }
    else if(b.t>130){ b.st='walk'; b.t=0; }
  }
  // reforço: ratinhos entram quando o chefão está quase caindo
  if(b.hp<=2){ b.spawnT++; if(b.spawnT>380&&rats.filter(r=>!r.dead).length<2){ b.spawnT=0; const sx=Math.min((arenaEndTx-1)*T,camX+VW-24); rats.push({x:sx,y:8*T-14,w:24,h:14,vx:0,vy:0,dir:-1,speed:1.1,active:true,dead:false,dt:0,t:0}); } }
  // contato com a Doriane
  if(overlap(p,b)){
    const feet=p.y+p.h, pc=p.x+p.w/2;
    const headL=b.dir>0?b.x+b.w-32:b.x, onHead=b.st==='dizzy'?(pc>b.x&&pc<b.x+b.w):(pc>headL&&pc<headL+32);
    if(p.vy>0&&feet-b.y<18+p.vy){
      if(onHead&&b.inv===0){
        b.hp--; b.inv=70; b.st='hurt'; b.t=0; score+=500; shake=9; sfx.stomp(); burst(p.x+9,b.y+4,'#ffd34d',12,2.6);
        p.y=b.y-p.h; p.vy=keys.jump?-10:-7.5; combo=0;
        if(b.hp<=0){ b.st='dead'; bossDeadT=0; score+=2000; sfx.power(); pop(b.x+b.w/2,b.y-18,'Derrotado! +2000'); }
        else{ pop(b.x+b.w/2,b.y-16,b.hp===1?'Falta 1!':'Faltam '+b.hp); if(b.hp===3) drops.push({x:camX+VW/2,y:60,vy:0,t:0}); }
      } else {
        p.y=b.y-p.h; p.vy=-7; sfx.bonk();
        if(b.hintT===0){ b.hintT=100; pop(b.x+b.w/2,b.y-16,'Pule na CABEÇA!'); }
      }
    } else if(p.inv===0&&b.st!=='dizzy'&&b.st!=='hurt'){ hurt(b.x+b.w/2<p.x+p.w/2?-1:1); }
  }
}

function update(){
  tick++;
  if(bannerT>0) bannerT--;
  if(isPortraitTouch()) return; // phone held upright: wait for it to be turned
  if(paused||state==='title'||state==='over'||state==='win'){ updateFx(); return; }

  if(state==='intro'){
    introT++;
    updateWorld();
    if(introT===30){ p.buf=7; introJump=true; }
    if(introJump&&(p.vy>=0&&introT>34)) introJump=false;
    updatePlayer(0,false,introJump);
    if(introT>140&&!introCoin&&grid[5][4]==='I'){ grid[5][4]='U'; introCoin={x:4*T+16,y:5*T+16,stage:'up',t:0}; }
    if(introCoin){
      const c=introCoin; c.t++;
      if(c.stage==='up'){ c.y-=2.2; if(c.t>=18){ c.stage='hover'; c.t=0; } }
      else if(c.stage==='hover'){ if(c.t>=24){ c.stage='fly'; c.t=0; c.sx=c.x; c.sy=c.y; } }
      else if(c.stage==='fly'){
        const k=Math.min(1,c.t/26), tx=p.x+p.w/2, ty=p.y+10;
        c.x=c.sx+(tx-c.sx)*k+Math.sin(k*Math.PI)*28; c.y=c.sy+(ty-c.sy)*k-Math.sin(k*Math.PI)*20;
        if(k>=1){
          c.stage='done'; c.t=0; sfx.coin(); score+=100; burst(c.x,c.y,'#ffe27a',14,2.4);
          bidu=newBidu(p.x-14,8*T); bidu.f=1; bidu.barkAnim=20;
          smoke(bidu.x,bidu.y-12,18); sfx.yip(); pop(bidu.x,bidu.y-40,'Au au!');
          banner('O Bidu entrou na aventura!',150);
        }
      } else if(c.stage==='done'){ if(c.t>50){ introCoin=null; state='play'; banner('Vá até a casinha do Bidu em 5 minutos e meio!',150); } }
    }
    updateBidu();
    updateFx();
    return;
  }

  // play
  let timeLeft;
  if(phase==='run'){ frames++; timeLeft=TIME_LIMIT-frames; }
  else { if(boss.st!=='dead') bossFrames++; timeLeft=BOSS_TIME-bossFrames; }
  if(timeLeft<=30*60&&timeLeft>0&&timeLeft%60===0) sfx.tickT();
  if(timeLeft<=0&&!(boss&&boss.st==='dead')){ gameOver(phase==='boss'?'boss':'time'); return; }
  updateWorld();
  const dir=(keys.right?1:0)-(keys.left?1:0);
  updatePlayer(dir,keys.run,keys.jump);
  updateBidu();
  if(state!=='play') return;

  // pit / river
  if(p.y>LH*T+60){ hearts--; sfx.hurt(); if(hearts<=0){ gameOver('hearts'); return; } respawn(); }

  // thorns
  if(p.inv===0){
    const l=Math.floor(p.x/T), r=Math.floor((p.x+p.w)/T);
    for(let tx=l;tx<=r;tx++){ if(cell(tx,7)==='S'){ const hz={x:tx*T+5,y:7*T+14,w:22,h:18}; if(overlap(p,hz)){ hurt(p.x+p.w/2<tx*T+16?-1:1); p.vy=-6.5; if(state!=='play') return; break; } } }
  }

  // treats (power items)
  for(const tr of treats){
    tr.t++;
    if(tr.y>tr.top) tr.y=Math.max(tr.top,tr.y-1.1);
    const box={x:tr.x-11,y:tr.y-11,w:22,h:22};
    if(tr.t>12&&overlap(p,box)){
      tr.got=true; burst(tr.x,tr.y,'#ffd34d',16,2.6);
      if(tr.kind==='bark'){
        if(p.bark){ score+=1000; pop(tr.x,tr.y-10,'+1000'); sfx.life(); }
        else { p.bark=true; syncBarkBtn(); score+=500; sfx.power(); banner('SUPER LATIDO! Aperte C para o Bidu latir',150); }
      } else {
        if(p.boots){ score+=1000; pop(tr.x,tr.y-10,'+1000'); sfx.life(); }
        else { p.boots=true; score+=500; sfx.power(); banner('BOTAS DE MOLA! Pule de novo no ar',150); }
      }
    }
  }
  treats=treats.filter(t=>!t.got);

  // rats
  for(const r of rats){
    if(r.dead){ r.dt--; continue; }
    if(!r.active){ if(r.x<camX+VW+40) r.active=true; else continue; }
    r.vy=Math.min(r.vy+0.6,8); r.vx=r.dir*r.speed;
    moveEntity(r);
    if(r.hitWall) r.dir*=-1;
    else if(r.onGround){
      const ax=r.dir>0?r.x+r.w+1:r.x-1, c=cell(Math.floor(ax/T),Math.floor((r.y+r.h+2)/T));
      if(!standable(c)) r.dir*=-1;
    }
    if(r.y>LH*T+50){ r.dead=true; r.dt=0; }
    r.t++;
    if(overlap(p,r)){
      if(p.vy>0&&p.y+p.h-r.y<10+p.vy){
        combo++; killEnemy(r,100*Math.pow(2,Math.min(combo-1,4)));
        p.y=r.y-p.h; p.vy=keys.jump?-9.4:-6.4; sfx.stomp();
      } else if(p.inv===0){ hurt(r.x+r.w/2<p.x+p.w/2?1:-1); if(state!=='play') return; }
    }
  }
  rats=rats.filter(r=>!(r.dead&&r.dt<=0));

  // crows
  for(const c of crows){
    if(c.dead){ c.dt--; c.y+=3; continue; }
    if(!c.active){ if(c.x<camX+VW+40) c.active=true; else continue; }
    c.t++; c.x-=1.05; c.y=c.y0+Math.sin(c.t*0.05)*18;
    if(c.x<camX-140) { c.dead=true; c.dt=0; }
    if(overlap(p,c)){
      if(p.vy>0&&p.y+p.h-c.y<10+p.vy){
        combo++; killEnemy(c,150*Math.pow(2,Math.min(combo-1,4)));
        p.y=c.y-p.h; p.vy=keys.jump?-9.4:-6.4; sfx.stomp();
      } else if(p.inv===0){ hurt(c.x+c.w/2<p.x+p.w/2?1:-1); if(state!=='play') return; }
    }
  }
  crows=crows.filter(c=>!(c.dead&&c.dt<=0));

  // chefão
  if(phase==='boss'&&boss){
    updateBoss(); if(state!=='play') return;
    for(const d of drops){ d.t++; d.vy=Math.min(d.vy+0.35,6); d.y+=d.vy; if(d.y>8*T-12){ d.y=8*T-12; d.vy=-3.2; } if(overlap(p,{x:d.x-10,y:d.y-10,w:20,h:20})){ d.got=true; if(hearts<5){ hearts++; pop(p.x+9,p.y-10,'+1 coração'); } else { score+=300; pop(p.x+9,p.y-10,'+300'); } sfx.life(); } }
    drops=drops.filter(d=>!d.got);
  }
  // bark waves
  for(const w of waves){
    w.x+=w.dir*5.5; w.t++; w.life--;
    if(solidAt(Math.floor(w.x/T),Math.floor((w.y+6)/T))){ w.life=0; burst(w.x,w.y+6,'rgba(255,240,190,0.9)',5,1.2); continue; }
    if(boss&&boss.st!=='dead'&&Math.abs(w.x-(boss.x+boss.w/2))<boss.w/2&&w.y+6>boss.y&&w.y+6<boss.y+boss.h){ w.life=0; burst(w.x,w.y+6,'rgba(255,240,190,0.9)',6,1.4); sfx.bonk(); continue; }
    for(const e of rats.concat(crows)){
      if(e.dead||!e.active) continue;
      if(Math.abs(w.x-(e.x+12))<18&&Math.abs((w.y+6)-(e.y+7))<22){ killEnemy(e,200); sfx.stomp(); w.life=0; break; }
    }
  }
  waves=waves.filter(w=>w.life>0);

  // coins
  for(const b of items){
    if(b.got) continue;
    if(overlap(p,{x:b.x-8,y:b.y-8,w:16,h:16})){
      b.got=true; coinsGot++; score+=10; sfx.coin(); burst(b.x,b.y,'#ffe27a',6,1.6);
      if(coinsGot%30===0&&hearts<5){ hearts++; sfx.life(); pop(p.x+9,p.y-10,'+1 coração'); }
    }
  }
  // checkpoints
  for(const cx of checkpoints){ if(cx>savedX&&p.x>cx){ savedX=cx; sfx.save(); pop(cx+16,8*T-40,'Progresso salvo'); burst(cx+16,8*T-10,'#7fd3ff',12,2); } }
  // home
  if(phase==='run'){
    if(!warned&&p.x+p.w>houseX+18&&p.y>5*T){ warned=true; sfx.save(); banner('Você chegou! Mas um ratão chefe guarda a casinha do Bidu!',200); }
    if(p.x>arenaLockX&&p.onGround) startBoss();
  }

  const target=p.x+9-VW*0.42+p.f*24;
  camX+=(target-camX)*0.1;
  camX=Math.max(phase==='boss'?arenaWallTx*T:0,Math.min(camX,LW*T-VW));
  updateFx();
}
function updateFx(){
  if(shake>0.3) shake*=0.86; else shake=0;
  for(const q of parts){ q.x+=q.vx; q.y+=q.vy; q.vy+=(q.g!==undefined?q.g:0.12); q.life--; }
  parts=parts.filter(q=>q.life>0);
  for(const q of pops){ q.y-=0.6; q.life--; }
  pops=pops.filter(q=>q.life>0);
}

/* ---------- Drawing helpers ---------- */
function ell(x,y,rx,ry,fill,stroke){ ctx.beginPath(); ctx.ellipse(x,y,Math.max(0.1,rx),Math.max(0.1,ry),0,0,Math.PI*2); ctx.fillStyle=fill; ctx.fill(); if(stroke){ctx.strokeStyle=stroke;ctx.stroke();} }
function rrect(x,y,w,h,r,fill,stroke){ ctx.beginPath(); ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h); ctx.fillStyle=fill; ctx.fill(); if(stroke){ctx.strokeStyle=stroke;ctx.stroke();} }
function hash(a,b){ let h=(a*374761393+b*668265263)|0; h=(h^(h>>>13))*1274126177; return ((h^(h>>>16))>>>0)/4294967295; }

/* Doriane: about 1.5 m, fair skin, black hair down to the hips, straw hat, white blouse and denim overalls */
function drawGirl(cx,feetY,f,t,moving,air,boots,sc=1){
  const SK='#f8dccb', HAIR='#151113', HAIRH='#3b3238', DEN='#3f6fb0', DEND='#2d5590', BL='#fbfaf4', HAT='#ecc76b', HATD='#a57a2a', BAND='#c8323a', O='#2a1a14';
  const BOOT=boots?'#d6352a':'#7a4a24';
  ctx.save(); ctx.translate(cx,feetY); ctx.scale(f*sc,sc);
  ctx.lineJoin='round'; ctx.lineCap='round'; ctx.lineWidth=1.3; ctx.strokeStyle=O;
  const st=moving&&!air?Math.sin(t):0, sw=moving&&!air?Math.cos(t):0;
  const bob=moving&&!air?-Math.abs(Math.sin(t))*1.2:0;
  const flow=air?-5:(moving?-2-Math.abs(st)*2:0), lift=air?-4:0;
  // long hair behind, down to the hips
  ctx.beginPath(); ctx.moveTo(-5,-40+bob);
  ctx.quadraticCurveTo(-10+flow*0.5,-28+bob,-9+flow*1.4,-13+lift);
  ctx.quadraticCurveTo(-6+flow,-11+lift,-2,-15+bob);
  ctx.lineTo(3,-36+bob); ctx.closePath(); ctx.fillStyle=HAIR; ctx.fill(); ctx.stroke();
  ctx.strokeStyle=HAIRH; ctx.lineWidth=0.8; ctx.beginPath(); ctx.moveTo(-6,-34+bob); ctx.quadraticCurveTo(-8+flow*0.4,-25,-7+flow,-15+lift); ctx.stroke();
  ctx.lineWidth=1.3; ctx.strokeStyle=O;
  // back arm
  const ab=air?-6:sw*5;
  ctx.lineWidth=4.2; ctx.strokeStyle=O; ctx.beginPath(); ctx.moveTo(-1,-26+bob); ctx.lineTo(-2-ab*0.6,-17+bob+(air?-6:0)); ctx.stroke();
  ctx.lineWidth=2.8; ctx.strokeStyle='#ead0bf'; ctx.stroke();
  ctx.lineWidth=1.3; ctx.strokeStyle=O;
  // legs
  const bl=air?-3:-st*3, fl=air?3:st*3, fy=air?-2:0;
  rrect(-3.5+bl,-15,4.6,12+fy,1.5,DEND,O);
  rrect(-4+bl,-4+fy,6.5,4,1.6,BOOT,O);
  rrect(-1+fl,-15,4.6,12+fy,1.5,DEN,O);
  rrect(-1.5+fl,-4+fy,6.5,4,1.6,BOOT,O);
  if(boots){ ctx.fillStyle='#ffd34d'; ctx.fillRect(-4+bl,-3+fy,6.5,1.2); ctx.fillRect(-1.5+fl,-3+fy,6.5,1.2); }
  ctx.save(); ctx.translate(0,bob);
  // torso: blouse and overall bib
  rrect(-5,-28,10,9,3,BL,O);
  rrect(-5,-18,10,5,1.5,DEN,O);
  rrect(-4,-24,8,8,1.5,DEN,O);
  ctx.strokeStyle=DEND; ctx.beginPath(); ctx.moveTo(-3,-24); ctx.lineTo(-2,-28); ctx.moveTo(3,-24); ctx.lineTo(2,-28); ctx.stroke(); ctx.strokeStyle=O;
  ell(-2.4,-23,0.8,0.8,'#f2c230'); ell(2.4,-23,0.8,0.8,'#f2c230');
  // front arm
  const af=air?-7:-sw*5;
  ell(2,-26,2.6,2.2,BL,O);
  ctx.lineWidth=4.2; ctx.beginPath(); ctx.moveTo(2,-25); ctx.lineTo(3+af*0.6,-17+(air?-8:0)); ctx.stroke();
  ctx.lineWidth=2.8; ctx.strokeStyle=SK; ctx.stroke();
  ctx.lineWidth=1.3; ctx.strokeStyle=O;
  // head
  ctx.fillStyle=SK; ctx.fillRect(-1,-31,3,3);
  ell(1.2,-35,6,6.2,SK,O);
  // bangs and hair framing the face
  ctx.beginPath(); ctx.moveTo(-5.6,-33); ctx.quadraticCurveTo(-5.5,-42,1.5,-41.6); ctx.quadraticCurveTo(7.6,-41,7.2,-36.5);
  ctx.quadraticCurveTo(4.5,-38.8,1,-38); ctx.quadraticCurveTo(-1.5,-36,-3,-31); ctx.closePath(); ctx.fillStyle=HAIR; ctx.fill();
  // face
  ell(4.4,-35,0.95,1.35,'#1a1010'); ell(4.7,-35.5,0.35,0.35,'#fff');
  ctx.strokeStyle='#1a1010'; ctx.lineWidth=0.7; ctx.beginPath(); ctx.moveTo(3.4,-36.6); ctx.lineTo(5.6,-36.8); ctx.stroke();
  ell(4.8,-32.6,1.6,0.9,'rgba(236,120,120,0.45)');
  ctx.strokeStyle='#8a3a2a'; ctx.lineWidth=0.8; ctx.beginPath(); ctx.arc(5.4,-31.9,1.4,0.2,1.6); ctx.stroke();
  // straw hat
  ctx.lineWidth=1.2;
  ell(1,-40.2,11.5,2.7,HAT,HATD);
  rrect(-5,-47.5,12.5,8,3.5,HAT,HATD);
  ctx.fillStyle=BAND; ctx.fillRect(-5,-42.6,12.5,2);
  ctx.strokeStyle='rgba(150,105,30,0.55)'; ctx.lineWidth=0.6; ctx.beginPath();
  for(let i=-8;i<=9;i+=3){ ctx.moveTo(i,-41.6); ctx.lineTo(i+1.2,-39); } ctx.moveTo(-3,-46); ctx.lineTo(5,-46); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawDog(sx,sy,f,t,moving,air,sc=1,tongue=false,power=false,barking=false){
  const O='#5b2f12',C='#d98632',C2='#b4671f',L='#f3bb6c',CR='#fde6c2';
  ctx.save(); ctx.translate(sx+10,sy+22); ctx.scale(f*sc,sc);
  if(power){ ell(3,-16,22,19,`rgba(255,214,90,${0.18+0.08*Math.sin(tick*0.2)})`); }
  ctx.lineWidth=1.5; ctx.lineJoin='round'; ctx.lineCap='round';
  const leg=moving&&!air?Math.sin(t)*3.2:0;
  const bob=moving&&!air?-Math.abs(Math.sin(t))*1.4:0;
  const tuck=air?-2:0;
  rrect(-8-leg,-7+tuck,4.5,7,2,C2,O); rrect(5+leg,-7+tuck,4.5,7,2,C2,O);
  ctx.save(); ctx.translate(0,bob);
  const wag=Math.sin(t*0.8+tick*0.15)*1.2;
  ell(-10,-18+wag*0.3,8,7,L,O); ell(-6,-23+wag,6.5,5.5,L,O); ell(-12,-21,4,3.5,'#f7cd8a');
  ell(0,-11,12.5,8.5,C,O);
  ctx.restore();
  rrect(-10+leg,-7+tuck,5,7,2,C,O); rrect(3-leg,-7+tuck,5,7,2,C,O);
  ell(-7.5+leg,-0.8+tuck,3,1.6,CR); ell(5.5-leg,-0.8+tuck,3,1.6,CR);
  ctx.save(); ctx.translate(0,bob);
  ell(7,-15,8.5,8.5,L,O);
  ell(8,-11,5,4,CR);
  if(power){
    ctx.beginPath(); ctx.moveTo(1,-15); ctx.quadraticCurveTo(8,-11,14,-15); ctx.lineTo(9,-6); ctx.closePath();
    ctx.fillStyle='#d62f3a'; ctx.fill(); ctx.strokeStyle='#7a1018'; ctx.stroke();
    ell(6,-12,0.9,0.9,'#fff'); ell(10,-12.5,0.9,0.9,'#fff'); ell(8.5,-9,0.9,0.9,'#fff');
  }
  ell(10.5,-21,7.5,7,C,O);
  ctx.beginPath(); ctx.moveTo(5,-24); ctx.lineTo(6.5,-33); ctx.lineTo(10.5,-27); ctx.closePath(); ctx.fillStyle=C; ctx.fill(); ctx.strokeStyle=O; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10,-27); ctx.lineTo(14,-34); ctx.lineTo(16,-25); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11.6,-27.5); ctx.lineTo(13.9,-31.5); ctx.lineTo(14.8,-26.5); ctx.closePath(); ctx.fillStyle='#f2a08f'; ctx.fill();
  ell(16,-19,4.4,3.2,CR,O);
  ell(19.8,-20.2,1.8,1.5,'#1d0f07');
  if(barking){ ell(16.5,-16,2.6,2.4,'#5a1820',O); }
  else { ctx.beginPath(); ctx.moveTo(17,-17); ctx.quadraticCurveTo(16,-16,14.5,-16.6); ctx.strokeStyle=O; ctx.stroke(); }
  if(tongue&&!barking){ ell(16.6,-15.3,1.7,2.2,'#ef6f86','#a83a52'); }
  ell(12.6,-23,1.9,2.1,'#1d0f07'); ell(13.1,-23.7,0.7,0.7,'#fff');
  ctx.strokeStyle=O; ctx.beginPath(); ctx.moveTo(3.2,-18); ctx.lineTo(1.5,-16.5); ctx.moveTo(3.4,-14); ctx.lineTo(1.4,-13); ctx.stroke();
  ctx.restore();
  ctx.restore();
}
function drawRat(sx,sy,dir,t,squash){
  const O='#2f2c3a',G='#7e7b8e',P='#eba1ad';
  ctx.save(); ctx.translate(sx+12,sy+14); ctx.scale(dir,squash?0.35:1);
  ctx.lineWidth=1.4; ctx.lineCap='round';
  const w=squash?0:Math.sin(t*0.25);
  ctx.beginPath(); ctx.moveTo(-11,-5); ctx.quadraticCurveTo(-20,-15+w*3,-27,-5+w*2); ctx.strokeStyle=P; ctx.lineWidth=2.2; ctx.stroke(); ctx.lineWidth=1.4;
  const ft=squash?0:Math.sin(t*0.4)*2;
  rrect(-7+ft,-3,4,3,1.5,P); rrect(4-ft,-3,4,3,1.5,P);
  ell(0,-6.5,12,6.5,G,O); ell(1,-3.6,8,2.6,'#aeacbd');
  ell(10,-7.5,6,5,G,O); ell(6.5,-12.5,3.4,3.4,P,O); ell(17,-7,1.6,1.4,P);
  ell(11.8,-9,1.4,1.4,squash?O:'#d4283c');
  ctx.strokeStyle=O; ctx.lineWidth=0.8; ctx.beginPath(); ctx.moveTo(15,-6); ctx.lineTo(20,-8); ctx.moveTo(15,-5.5); ctx.lineTo(20,-4.5); ctx.stroke();
  ctx.restore();
}
function drawCrow(sx,sy,t,dead){
  ctx.save(); ctx.translate(sx+12,sy+8); ctx.scale(-1,dead?-1:1);
  ctx.lineWidth=1.2; ctx.strokeStyle='#0b0b12';
  const flap=dead?0:Math.sin(t*0.35)*7;
  ctx.beginPath(); ctx.moveTo(-12,0); ctx.lineTo(-17,-3); ctx.lineTo(-16,3); ctx.closePath(); ctx.fillStyle='#22222e'; ctx.fill();
  ell(0,0,11,6,'#2a2a38','#0b0b12');
  ctx.beginPath(); ctx.moveTo(-4,-2); ctx.lineTo(4,-2); ctx.lineTo(-2,-4-flap*1.2); ctx.closePath(); ctx.fillStyle='#3a3a4c'; ctx.fill(); ctx.stroke();
  ell(10,-3,5,4.5,'#2a2a38','#0b0b12');
  ctx.beginPath(); ctx.moveTo(14,-4); ctx.lineTo(20,-2); ctx.lineTo(14,-1); ctx.closePath(); ctx.fillStyle='#f2b632'; ctx.fill();
  ell(11.5,-4.5,1.6,1.6,'#fff'); ell(12,-4.5,0.8,0.8,'#000');
  ctx.restore();
}
/* coin with Bidu's face */
function drawCoin(x,y,t,s=1){
  const spin=Math.cos(t*0.06), sx=Math.max(0.2,Math.abs(spin));
  ctx.save(); ctx.translate(x,y); ctx.scale(sx*s,s);
  ctx.lineWidth=1.4;
  ell(0,0,8.5,8.5,'#f2b632','#8a5a12');
  ell(0,0,6.6,6.6,'#f7c94b');
  if(sx>0.55){
    ctx.lineWidth=0.8; ctx.strokeStyle='#5b2f12';
    ctx.beginPath(); ctx.moveTo(-5,-1); ctx.lineTo(-4.4,-6.4); ctx.lineTo(-1.6,-3.4); ctx.closePath(); ctx.fillStyle='#d98632'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(5,-1); ctx.lineTo(4.4,-6.4); ctx.lineTo(1.6,-3.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ell(0,0.2,4.6,4.2,'#d98632','#5b2f12');
    ell(0,1.9,2.4,1.7,'#fde6c2');
    ell(0,1.2,0.9,0.7,'#1d0f07');
    ell(-1.8,-0.8,0.6,0.7,'#1d0f07'); ell(1.8,-0.8,0.6,0.7,'#1d0f07');
  } else { ctx.fillStyle='#c9922a'; ctx.fillRect(-1,-6,2,12); }
  ctx.restore();
}
function pawPrint(x,y,s,col){
  ell(x,y+2*s,3.4*s,2.8*s,col);
  ell(x-3.6*s,y-1.6*s,1.4*s,1.8*s,col); ell(x-1.2*s,y-3.4*s,1.4*s,1.8*s,col);
  ell(x+1.2*s,y-3.4*s,1.4*s,1.8*s,col); ell(x+3.6*s,y-1.6*s,1.4*s,1.8*s,col);
}
function drawBiscuit(x,y,t,s=1){
  ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
  ell(0,0,14+Math.sin(t*0.15)*2,14+Math.sin(t*0.15)*2,'rgba(255,220,100,0.28)');
  ctx.lineWidth=1.6; ell(0,0,9,9,'#e9a640','#8a5a12');
  ell(-2,-2.5,6,5,'rgba(255,240,170,0.4)');
  pawPrint(0,0.5,1,'#9a5a16');
  ctx.restore();
}
function drawBoss(b){
  if(!b) return;
  const x0=b.x-camX; if(x0<-140||x0>VW+140) return;
  ctx.save();
  let ox=0, oy=0;
  if(b.st==='windup') ox=Math.sin(b.t*1.9)*2.5;
  if(b.st==='roar') oy=-Math.abs(Math.sin(b.t*0.3))*4;
  if(b.st==='dead') ctx.globalAlpha=Math.max(0.15,1-bossDeadT/130);
  else if(b.inv>0&&Math.floor(b.inv/4)%2===0) ctx.globalAlpha=0.5;
  const sc=2.2, cx=b.x+b.w/2-camX+ox-b.dir*8.8, by=b.y+b.h+oy;
  ctx.translate(cx,by); ctx.scale(sc,sc);
  const stepT=b.st==='charge'?b.anim*7:(b.st==='walk'?b.anim*2.4:0);
  drawRat(-12,-14,b.dir,stepT,false);
  ctx.scale(b.dir,1); ctx.strokeStyle='#17141f'; ctx.lineWidth=1.6; ctx.lineCap='round';
  ctx.beginPath(); if(b.st==='dizzy'||b.st==='dead'){ ctx.moveTo(9,-12); ctx.lineTo(14,-12.5); } else { ctx.moveTo(8.5,-13); ctx.lineTo(14.5,-10.6); } ctx.stroke();
  ctx.strokeStyle='#d6d4e2'; ctx.lineWidth=0.9; ctx.beginPath(); ctx.moveTo(-5,-12); ctx.lineTo(-1,-5); ctx.moveTo(-3.5,-12.5); ctx.lineTo(0.5,-6); ctx.stroke(); // cicatriz
  ctx.restore();
  if(b.st==='dizzy'){ for(let i=0;i<3;i++){ const a=b.t*0.12+i*2.09; ell(b.x+b.w/2-camX+Math.cos(a)*22,b.y-8+Math.sin(a)*5,3,3,'#ffe27a','#a8791a'); } }
  if(b.st==='windup'){ ctx.globalAlpha=0.6+0.4*Math.sin(b.t*0.9); hudText('!',b.x+b.w/2-camX,b.y-14,22,'center','#ff6b6b'); ctx.globalAlpha=1; }
}
function drawBootsItem(x,y,t,s=1){
  ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
  ell(0,0,14+Math.sin(t*0.15)*2,14+Math.sin(t*0.15)*2,'rgba(120,200,255,0.28)');
  ctx.lineWidth=1.3; ctx.strokeStyle='#5a1410';
  ctx.beginPath(); ctx.moveTo(-5,-9); ctx.lineTo(1,-9); ctx.lineTo(1,0); ctx.lineTo(7,1); ctx.lineTo(7,4); ctx.lineTo(-5,4); ctx.closePath(); ctx.fillStyle='#d6352a'; ctx.fill(); ctx.stroke();
  ctx.fillStyle='#ffd34d'; ctx.fillRect(-5,-5,6,1.6);
  ctx.strokeStyle='#c9cfd6'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(-4,5); for(let i=0;i<5;i++){ ctx.lineTo(-4+i*2.5+1.25,i%2?6:9); } ctx.stroke();
  ctx.restore();
}
function heart(x,y,s,fill){
  ctx.beginPath(); ctx.moveTo(x,y+s*0.3);
  ctx.bezierCurveTo(x,y,x-s/2,y,x-s/2,y+s*0.3); ctx.bezierCurveTo(x-s/2,y+s*0.6,x,y+s*0.8,x,y+s);
  ctx.bezierCurveTo(x,y+s*0.8,x+s/2,y+s*0.6,x+s/2,y+s*0.3); ctx.bezierCurveTo(x+s/2,y,x,y,x,y+s*0.3);
  ctx.fillStyle=fill; ctx.fill(); ctx.strokeStyle='#4a1d14'; ctx.lineWidth=1.4; ctx.stroke();
}

/* ---------- Farm background ---------- */
function repeatLayer(par,S,fn){ const o=camX*par; const k0=Math.floor((o-500)/S), k1=Math.floor((o+VW+500)/S); for(let k=k0;k<=k1;k++) fn(k*S-o,k); }
const farHillY=x=>{ const wx=x+camX*0.15; return 168-Math.sin(wx*0.005)*20-Math.sin(wx*0.013)*7; };
const pastureY=x=>{ const wx=x+camX*0.35; return 206-Math.sin(wx*0.004)*5; };
function barn(x,b){
  const w=96,h=46,m=x+w/2;
  ctx.lineWidth=1.5; ctx.strokeStyle='#5a1a12';
  ctx.fillStyle='#c63f2e'; ctx.fillRect(x,b-h,w,h); ctx.strokeRect(x,b-h,w,h);
  ctx.fillStyle='rgba(0,0,0,0.1)'; for(let i=1;i<8;i++) ctx.fillRect(x+i*12,b-h,1,h);
  ctx.beginPath(); ctx.moveTo(x-6,b-h); ctx.lineTo(x+8,b-h-22); ctx.lineTo(m,b-h-34); ctx.lineTo(x+w-8,b-h-22); ctx.lineTo(x+w+6,b-h); ctx.closePath();
  ctx.fillStyle='#6f2a20'; ctx.fill(); ctx.stroke();
  ctx.strokeStyle='#f6efe2'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(x+4,b-h-2); ctx.lineTo(x+14,b-h-18); ctx.lineTo(m,b-h-28); ctx.lineTo(x+w-14,b-h-18); ctx.lineTo(x+w-4,b-h-2); ctx.stroke();
  ctx.fillStyle='#f6efe2'; ctx.fillRect(m-8,b-h-16,16,12); ctx.fillStyle='#3a1a10'; ctx.fillRect(m-6,b-h-14,12,8);
  ctx.fillStyle='#e9c25a'; ctx.fillRect(m-5,b-h-9,10,3);
  ctx.fillStyle='#a8321f'; ctx.fillRect(m-18,b-30,36,30);
  ctx.strokeStyle='#f6efe2'; ctx.lineWidth=2.5; ctx.strokeRect(m-18,b-30,36,30);
  ctx.beginPath(); ctx.moveTo(m-18,b-30); ctx.lineTo(m,b); ctx.lineTo(m+18,b-30); ctx.moveTo(m-18,b); ctx.lineTo(m,b-30); ctx.lineTo(m+18,b); ctx.moveTo(m,b-30); ctx.lineTo(m,b); ctx.stroke();
  ctx.lineWidth=2; ctx.strokeRect(x+8,b-38,12,10); ctx.strokeRect(x+w-20,b-38,12,10);
}
function silo(x,b){
  ctx.lineWidth=1.4; ctx.strokeStyle='#4b5560';
  ctx.fillStyle='#c9d2d9'; ctx.fillRect(x,b-78,26,78); ctx.strokeRect(x,b-78,26,78);
  ctx.fillStyle='rgba(255,255,255,0.35)'; ctx.fillRect(x+4,b-78,5,78);
  ctx.fillStyle='#98a5b0'; for(let i=1;i<6;i++) ctx.fillRect(x,b-78+i*13,26,2);
  ctx.beginPath(); ctx.ellipse(x+13,b-78,13,11,0,Math.PI,0); ctx.fillStyle='#8a97a3'; ctx.fill(); ctx.stroke();
}
function windmill(x,b){
  ctx.strokeStyle='#6d747c'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(x-14,b); ctx.lineTo(x-3,b-72); ctx.moveTo(x+14,b); ctx.lineTo(x+3,b-72);
  for(let i=0;i<4;i++){ const y1=b-i*18, y2=b-(i+1)*18, w1=14-i*2.75, w2=14-(i+1)*2.75; ctx.moveTo(x-w1,y1); ctx.lineTo(x+w2,y2); ctx.moveTo(x+w1,y1); ctx.lineTo(x-w2,y2); }
  ctx.stroke();
  ctx.save(); ctx.translate(x,b-76);
  for(let i=0;i<12;i++){ ctx.save(); ctx.rotate(tick*0.03+i*Math.PI/6); ctx.fillStyle='#eef2f4'; ctx.strokeStyle='#7d858c'; ctx.lineWidth=0.8; ctx.beginPath(); ctx.moveTo(2,-2); ctx.lineTo(22,-4); ctx.lineTo(22,3); ctx.lineTo(2,2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ell(0,0,3.5,3.5,'#c63f2e','#5a1a12');
  ctx.fillStyle='#c63f2e'; ctx.beginPath(); ctx.moveTo(-3,-1); ctx.lineTo(-22,-7); ctx.lineTo(-22,6); ctx.lineTo(-3,1); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function farmhouse(x,b){
  ctx.lineWidth=1.4; ctx.strokeStyle='#6a5240';
  ctx.fillStyle='#f3ede0'; ctx.fillRect(x,b-36,78,36); ctx.strokeRect(x,b-36,78,36);
  ctx.fillStyle='#9b6a3f'; ctx.fillRect(x+58,b-58,8,16);
  ctx.beginPath(); ctx.moveTo(x-8,b-36); ctx.lineTo(x+12,b-56); ctx.lineTo(x+66,b-56); ctx.lineTo(x+86,b-36); ctx.closePath(); ctx.fillStyle='#c8643a'; ctx.fill(); ctx.stroke();
  [[x+8,b-28],[x+52,b-28]].forEach(([wx,wy])=>{ ctx.fillStyle='#2f7a8a'; ctx.fillRect(wx,wy,16,13); ctx.fillStyle='#8fd0e0'; ctx.fillRect(wx+2,wy+2,12,9); ctx.fillStyle='#2f7a8a'; ctx.fillRect(wx+7,wy,2,13); });
  ctx.fillStyle='#3f7d3a'; ctx.fillRect(x+32,b-24,14,24);
  ctx.fillStyle='#8c5a33'; ctx.fillRect(x-4,b-3,86,3);
}
function farmTree(x,b){
  ctx.fillStyle='#6b4a2f'; ctx.fillRect(x-3,b-28,6,28);
  ell(x,b-40,22,17,'#4f9a45'); ell(x-12,b-32,13,10,'#5fae52'); ell(x+12,b-34,13,10,'#4a8f40');
  [[x-8,b-42],[x+6,b-36],[x+12,b-46],[x-14,b-32]].forEach(([a,c])=>ell(a,c,1.8,1.8,'#f2a33a'));
}
function ipe(x,b){ ctx.fillStyle='#6b4a2f'; ctx.fillRect(x-2,b-26,4,26); ell(x,b-32,15,11,'#f5c518'); ell(x-9,b-27,9,7,'#f9d43d'); ell(x+10,b-28,9,7,'#efb812'); }
function cow(x,b,f,t){
  ctx.save(); ctx.translate(x,b); ctx.scale(f,1); ctx.lineWidth=1.1; ctx.strokeStyle='#2b2b2b';
  const graze=Math.sin(t*0.02)>0.2?5:0;
  [-13,-7,6,11].forEach(lx=>rrect(lx,-10,4,10,1,'#f4f1ea','#2b2b2b'));
  ctx.beginPath(); ctx.moveTo(-18,-20); ctx.quadraticCurveTo(-22,-14,-20,-8); ctx.stroke();
  ell(0,-17,18,9,'#f7f4ee','#2b2b2b');
  ell(-6,-19,5.5,4,'#2b2b2b'); ell(7,-14,4,3,'#2b2b2b'); ell(-12,-14,3,2.4,'#2b2b2b'); ell(3,-23,3,2,'#2b2b2b');
  ell(19,-19+graze,6,5,'#f7f4ee','#2b2b2b'); ell(23.5,-16.5+graze,3.6,3,'#f1a7a9','#2b2b2b'); ell(14.5,-22+graze,2.6,1.4,'#f7f4ee','#2b2b2b');
  ctx.strokeStyle='#d8c79a'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.moveTo(17,-23+graze); ctx.lineTo(16,-27+graze); ctx.moveTo(21,-23+graze); ctx.lineTo(22,-27+graze); ctx.stroke();
  ell(20.5,-20.5+graze,0.9,0.9,'#111');
  ctx.restore();
}
function sheep(x,b,f,t){
  ctx.save(); ctx.translate(x,b); ctx.scale(f,1);
  [-6,-2,3,7].forEach(lx=>{ctx.fillStyle='#2e2a2a'; ctx.fillRect(lx,-7,2.4,7);});
  [[-6,-12],[0,-14],[6,-12],[-3,-9],[4,-9],[0,-10]].forEach(([a,c])=>ell(a,c,6,5,'#f7f5f0','#cfc9bd'));
  const bob=Math.sin(t*0.05);
  ell(11,-13+bob,3.8,3.2,'#2e2a2a'); ell(9,-15+bob,2,1.2,'#2e2a2a'); ell(12,-14+bob,0.7,0.7,'#fff');
  ctx.restore();
}
function haybale(x,b){
  ctx.lineWidth=1.2; ctx.strokeStyle='#9c7420';
  rrect(x-16,b-22,22,22,3,'#d9a83d','#9c7420');
  ell(x+6,b-11,9,11,'#e8be52','#9c7420');
  ctx.beginPath(); ctx.ellipse(x+6,b-11,5,6,0,0,Math.PI*1.6); ctx.stroke();
}
function tractor(x,b){
  ctx.lineWidth=1.3; ctx.strokeStyle='#3a1410';
  rrect(x-6,b-22,30,12,2,'#d23a2a','#3a1410'); rrect(x-20,b-36,18,24,2,'#d23a2a','#3a1410');
  ctx.fillStyle='#9fd6ea'; ctx.fillRect(x-17,b-33,12,10);
  ctx.fillStyle='#3a3a3a'; ctx.fillRect(x+16,b-32,3,10);
  ell(x-12,b-10,11,11,'#2a2a2a'); ell(x-12,b-10,5,5,'#f2c230','#3a1410');
  ell(x+18,b-6,6,6,'#2a2a2a'); ell(x+18,b-6,2.6,2.6,'#f2c230');
}
function drawBackground(){
  const g=ctx.createLinearGradient(0,0,0,VH); g.addColorStop(0,'#6cc4f5'); g.addColorStop(1,'#e2f5ff');
  ctx.fillStyle=g; ctx.fillRect(0,0,VW,VH);
  ell(VW-80,52,30,30,'rgba(255,236,150,0.45)'); ell(VW-80,52,22,22,'#ffe782');
  for(let i=0;i<7;i++){
    const span=VW+260, x=((i*233-camX*0.08)%span+span)%span-130, y=26+(i*47)%62;
    ell(x,y,30,11,'#ffffff'); ell(x+18,y-7,18,11,'#ffffff'); ell(x-16,y-4,14,9,'#ffffff');
  }
  ctx.save();
  ctx.beginPath(); ctx.moveTo(0,VH); for(let x=0;x<=VW;x+=8) ctx.lineTo(x,farHillY(x)); ctx.lineTo(VW,VH); ctx.closePath();
  ctx.fillStyle='#a8d98c'; ctx.fill(); ctx.clip();
  const off=camX*0.15, bw=74, cols=['#9fd07f','#d3d77a','#86c068','#e6cf7c','#b2dc8e','#78b85e','#c4e08f'];
  const i0=Math.floor(off/bw)-3, i1=i0+Math.ceil(VW/bw)+5;
  for(let i=i0;i<=i1;i++){
    const x=i*bw-off;
    ctx.fillStyle=cols[Math.floor(hash(i,3)*cols.length)];
    ctx.beginPath(); ctx.moveTo(x,140); ctx.lineTo(x+bw,140); ctx.lineTo(x+bw+40,VH); ctx.lineTo(x+40,VH); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='rgba(60,90,30,0.14)'; ctx.lineWidth=1;
    ctx.beginPath(); for(let k=1;k<5;k++){ const sx=x+k*bw/5; ctx.moveTo(sx,140); ctx.lineTo(sx+40,VH); } ctx.stroke();
  }
  ctx.restore();
  for(let i=0;i<9;i++){ const span=VW+200, x=((i*157+40-camX*0.15)%span+span)%span-100, y=farHillY(x); ell(x,y-5,5,5,'#5d9b4d'); ctx.fillStyle='#5d9b4d'; ctx.fillRect(x-0.8,y-2,1.6,4); }
  ctx.beginPath(); ctx.moveTo(0,VH); for(let x=0;x<=VW;x+=8) ctx.lineTo(x,pastureY(x)); ctx.lineTo(VW,VH); ctx.closePath(); ctx.fillStyle='#93d073'; ctx.fill();
  repeatLayer(0.35,980,(x)=>{
    barn(x+40,pastureY(x+88)+2); silo(x+146,pastureY(x+159)+2); windmill(x+330,pastureY(x+330)+2); ipe(x+420,pastureY(x+420)+2);
    farmhouse(x+520,pastureY(x+559)+2); farmTree(x+660,pastureY(x+660)+2); farmTree(x+700,pastureY(x+700)+3); ipe(x+860,pastureY(x+860)+2);
  });
  ctx.fillStyle='#86c768'; ctx.fillRect(0,224,VW,VH-224);
  repeatLayer(0.55,760,(x,k)=>{
    cow(x+70,250,1,tick+k*50); cow(x+190,248,-1,tick+k*90+300);
    haybale(x+300,250); haybale(x+326,250);
    sheep(x+430,250,1,tick); sheep(x+458,251,-1,tick+40); sheep(x+484,249,1,tick+80);
    tractor(x+610,250);
  });
  const o=camX*0.72, sp=56;
  ctx.fillStyle='#a3703f'; ctx.fillRect(0,228,VW,5); ctx.fillRect(0,242,VW,5);
  for(let x=-((o%sp)+sp)%sp-sp; x<VW+sp; x+=sp){ ctx.fillStyle='#7d5230'; ctx.fillRect(x,220,7,36); ctx.fillStyle='#93643a'; ctx.fillRect(x,220,3,36); }
}

/* ---------- Tiles & props ---------- */
function bumpOffset(tx,ty){ for(const b of bumps) if(b.tx===tx&&b.ty===ty) return -Math.sin((10-b.t)/10*Math.PI)*6; return 0; }
function crateBase(x,y,dark,fill){ ctx.fillStyle=dark; ctx.fillRect(x,y,T,T); ctx.fillStyle=fill; ctx.fillRect(x+2,y+2,T-4,T-4); }
function drawTiles(){
  const c0=Math.max(0,Math.floor(camX/T)), c1=Math.min(LW-1,c0+Math.ceil(VW/T)+1);
  for(let tx=c0;tx<=c1;tx++){
    for(let ty=0;ty<LH;ty++){
      const c=grid[ty][tx], x=Math.round(tx*T-camX);
      let y=ty*T;
      if(c==='.') continue;
      if(c==='#'){
        ctx.fillStyle='#9a6334'; ctx.fillRect(x,y,T,T);
        for(let k=0;k<3;k++){ const h=hash(tx*3+k,ty); ctx.fillStyle='rgba(70,38,16,0.35)'; ctx.fillRect(x+4+h*22,y+8+((h*97)%1)*20,4,3); }
        if(cell(tx,ty-1)!=='#'){
          ctx.fillStyle='#4f9e35'; ctx.fillRect(x,y,T,11); ctx.fillStyle='#69bf47'; ctx.fillRect(x,y,T,8); ctx.fillStyle='#8bdb63'; ctx.fillRect(x,y,T,3);
          ctx.fillStyle='#4f9e35'; for(let k=0;k<4;k++){ const bx=x+3+k*8+hash(tx,k)*3; ctx.fillRect(bx,y+8,2,4+hash(k,tx)*3); }
          if(cell(tx-1,ty)!=='#'){ ctx.fillStyle='rgba(0,0,0,0.12)'; ctx.fillRect(x,y,3,T); }
          if(cell(tx+1,ty)!=='#'){ ctx.fillStyle='rgba(0,0,0,0.12)'; ctx.fillRect(x+T-3,y,3,T); }
        }
      } else if(c==='B'){
        y+=bumpOffset(tx,ty); crateBase(x,y,'#7a4a1f','#cc8c48');
        ctx.strokeStyle='#8e5726'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(x+5,y+5); ctx.lineTo(x+T-5,y+T-5); ctx.moveTo(x+T-5,y+5); ctx.lineTo(x+5,y+T-5); ctx.stroke();
        ctx.strokeStyle='#e0a868'; ctx.lineWidth=1; ctx.strokeRect(x+4.5,y+4.5,T-9,T-9);
      } else if(c==='I'){
        // rustic farm brick
        y+=bumpOffset(tx,ty);
        ctx.fillStyle='#e8dccb'; ctx.fillRect(x,y,T,T);
        const rows=4, bh=T/rows;
        for(let r=0;r<rows;r++){ const offx=r%2?-8:0; for(let k=-1;k<3;k++){ const bx=x+offx+k*16+1, by=y+r*bh+1; const cx0=Math.max(x+1,bx), cx1=Math.min(x+T-1,bx+14); if(cx1>cx0){ ctx.fillStyle=hash(tx*5+k,r)>0.5?'#b9472f':'#c75636'; ctx.fillRect(cx0,by,cx1-cx0,bh-2); } } }
        ctx.strokeStyle='#5a1f12'; ctx.lineWidth=1.5; ctx.strokeRect(x+0.75,y+0.75,T-1.5,T-1.5);
        const sh=0.5+0.5*Math.sin(tick*0.1); ctx.fillStyle=`rgba(255,240,170,${0.4+0.5*sh})`; ctx.fillRect(x+6,y+5,3,3); ctx.fillRect(x+T-9,y+T-10,2,2);
      } else if(c==='G'){
        y+=bumpOffset(tx,ty); crateBase(x,y,'#7a4a12','#f0b13a');
        ctx.fillStyle='#ffd36a'; ctx.fillRect(x+2,y+2,T-4,4); ctx.fillStyle='#c98620'; ctx.fillRect(x+2,y+T-6,T-4,4);
        pawPrint(x+16,y+17,1.5,'#7a4a12');
        const sh=0.5+0.5*Math.sin(tick*0.08+tx); ctx.fillStyle=`rgba(255,255,230,${0.35+0.5*sh})`; ctx.fillRect(x+5,y+5,3,3);
      } else if(c==='H'){
        y+=bumpOffset(tx,ty); crateBase(x,y,'#1d4a78','#4f9ad6');
        ctx.fillStyle='#86c2ee'; ctx.fillRect(x+2,y+2,T-4,4); ctx.fillStyle='#3474ad'; ctx.fillRect(x+2,y+T-6,T-4,4);
        ctx.strokeStyle='#fff7d6'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x+9,y+9); for(let i=0;i<5;i++) ctx.lineTo(i%2?x+9:x+23,y+11+i*3); ctx.stroke();
        const sh=0.5+0.5*Math.sin(tick*0.08+tx); ctx.fillStyle=`rgba(255,255,255,${0.35+0.5*sh})`; ctx.fillRect(x+T-8,y+5,3,3);
      } else if(c==='U'){
        y+=bumpOffset(tx,ty); crateBase(x,y,'#5e4128','#8f6a47');
        ctx.fillStyle='#4a3018'; [[4,4],[T-6,4],[4,T-6],[T-6,T-6]].forEach(([a,b])=>ctx.fillRect(x+a,y+b,2,2));
      } else if(c==='-'){
        ctx.fillStyle='#6e4220'; ctx.fillRect(x,y,T,11); ctx.fillStyle='#bf8148'; ctx.fillRect(x,y+1,T,8); ctx.fillStyle='#d9a066'; ctx.fillRect(x,y+1,T,2);
        ctx.fillStyle='#5b3414'; ctx.fillRect(x+4,y+4,2,2); ctx.fillRect(x+T-6,y+4,2,2);
      } else if(c==='S'){
        const by=y+T;
        ell(x+16,by-8,13,9,'#2f6b35','#173a1c'); ell(x+9,by-12,7,6,'#3a7d40','#173a1c'); ell(x+22,by-13,7,6,'#3a7d40','#173a1c');
        ctx.fillStyle='#efe6c4';
        for(let k=0;k<9;k++){ const a=Math.PI+k*Math.PI/8, px=x+16+Math.cos(a)*14, py=by-9+Math.sin(a)*11; ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(px+Math.cos(a)*5,py+Math.sin(a)*5); ctx.lineTo(px+Math.cos(a+0.5)*2,py+Math.sin(a+0.5)*2); ctx.closePath(); ctx.fill(); }
        ell(x+12,by-10,1.6,1.6,'#d6303a'); ell(x+20,by-6,1.6,1.6,'#d6303a');
      } else if(c==='~'){
        const top=8*T+12+Math.sin(tick*0.05+tx)*2;
        ctx.fillStyle='#3a8fd0'; ctx.fillRect(x,top,T,VH-top);
        ctx.fillStyle='#6cc0f0'; ctx.fillRect(x,top,T,3);
        ctx.fillStyle='rgba(255,255,255,0.5)'; ctx.fillRect(x+((tick*0.5+tx*11)%T),top+8,6,1.5);
      }
    }
  }
}
function drawPlats(){
  for(const m of mplats){
    const x=m.x-camX; if(x<-80||x>VW+20) continue;
    ctx.fillStyle='#5a3418'; ctx.fillRect(x,m.y,m.w,m.h);
    ctx.fillStyle='#b77b43'; ctx.fillRect(x+1,m.y+1,m.w-2,m.h-3);
    ctx.fillStyle='#8a5530'; for(let i=1;i<4;i++) ctx.fillRect(x+i*16,m.y+1,1.5,m.h-3);
    ctx.fillStyle='#e7cf9a'; ctx.fillRect(x+4,m.y+3,m.w-8,1.4);
  }
}
function drawProps(){
  for(const cx of checkpoints){
    const bx=cx+16-camX; if(bx<-60||bx>VW+60) continue;
    const y=8*T, done=savedX>=cx;
    ell(bx,y-4,15,6,'#2f7fd0','#123a66'); ctx.fillStyle='#2f7fd0'; ctx.fillRect(bx-15,y-10,30,6);
    ell(bx,y-10,15,4.5,done?'#9fe3ff':'#6cc9f2','#123a66');
    ctx.fillStyle='#fff'; ctx.font='700 9px "Baloo 2", system-ui, sans-serif'; ctx.textAlign='center'; ctx.fillText('ÁGUA',bx,y-1.5);
  }
  const hx=houseX-camX;
  if(hx>-120&&hx<VW+40){
    const y=8*T;
    ctx.lineWidth=2; ctx.strokeStyle='#4a1910';
    ctx.fillStyle='#d6503d'; ctx.fillRect(hx,y-56,76,56); ctx.strokeRect(hx,y-56,76,56);
    ctx.fillStyle='rgba(0,0,0,0.12)'; for(let k=1;k<5;k++) ctx.fillRect(hx,y-56+k*11,76,1.5);
    ctx.beginPath(); ctx.moveTo(hx-10,y-54); ctx.lineTo(hx+38,y-90); ctx.lineTo(hx+86,y-54); ctx.closePath(); ctx.fillStyle='#7c2c20'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx+20,y); ctx.lineTo(hx+20,y-24); ctx.arc(hx+38,y-24,18,Math.PI,0); ctx.lineTo(hx+56,y); ctx.closePath(); ctx.fillStyle='#2a120c'; ctx.fill();
    rrect(hx+20,y-76,36,13,3,'#f3d9a8','#4a1910');
    ctx.fillStyle='#4a1910'; ctx.font='800 10px "Baloo 2", system-ui, sans-serif'; ctx.textAlign='center'; ctx.fillText('BIDU',hx+38,y-66);
  }
}
function drawWaves(){
  for(const w of waves){
    const x=w.x-camX, y=w.y+6, a=Math.min(1,w.life/14);
    ctx.save(); ctx.translate(x,y); ctx.scale(w.dir,1); ctx.lineCap='round';
    for(let i=0;i<3;i++){ const r=6+i*5+Math.min(6,w.t*0.4); ctx.strokeStyle=`rgba(255,${226-i*20},${120+i*30},${a*(1-i*0.22)})`; ctx.lineWidth=3-i*0.6; ctx.beginPath(); ctx.arc(-i*6,0,r,-0.9,0.9); ctx.stroke(); }
    ctx.restore();
  }
}

/* ---------- HUD & overlays ---------- */
function hudText(t,x,y,size,align='left',col='#fff'){
  ctx.font=`800 ${size}px "Baloo 2", system-ui, sans-serif`; ctx.textAlign=align;
  ctx.lineWidth=4; ctx.strokeStyle='rgba(40,20,8,0.85)'; ctx.lineJoin='round'; ctx.strokeText(t,x,y); ctx.fillStyle=col; ctx.fillText(t,x,y);
}
const isTouch=()=>document.body.classList.contains('touch');
function fmtTime(fr){ const s=Math.max(0,Math.ceil(fr/60)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
function drawHUD(){
  for(let i=0;i<5;i++){ if(i<hearts) heart(18+i*20,10,15,'#ff5a6a'); else if(i<3) heart(18+i*20,10,15,'rgba(255,255,255,0.35)'); }
  drawCoin(128,18,0,1); hudText('× '+coinsGot,140,24,16);
  // clock
  const total=phase==='boss'?BOSS_TIME:TIME_LIMIT, left=phase==='boss'?BOSS_TIME-bossFrames:TIME_LIMIT-(state==='intro'?0:frames), low=left<=30*60;
  const cxp=VW/2-30;
  ell(cxp,16,8,8,'#fff8e8','#4a1d14'); ctx.strokeStyle='#4a1d14'; ctx.lineWidth=1.4;
  const ang=-Math.PI/2+(1-left/total)*Math.PI*2; ctx.beginPath(); ctx.moveTo(cxp,16); ctx.lineTo(cxp+Math.cos(ang)*6,16+Math.sin(ang)*6); ctx.moveTo(cxp,16); ctx.lineTo(cxp,11); ctx.stroke();
  hudText(fmtTime(left),cxp+13,23,18,'left',low&&Math.floor(tick/15)%2===0?'#ff6b6b':'#fff');
  const prog=Math.min(1,(p.x)/(houseX||1));
  if(phase==='boss'&&boss){
    const bw=150; rrect(VW/2-bw/2,32,bw,9,4,'rgba(40,20,8,0.65)'); if(boss.hp>0) rrect(VW/2-bw/2,32,bw*boss.hp/boss.max,9,4,'#d6303a');
    ctx.strokeStyle='rgba(40,20,8,0.8)'; ctx.lineWidth=1; ctx.beginPath(); for(let i=1;i<boss.max;i++){ const lx=VW/2-bw/2+bw*i/boss.max; ctx.moveTo(lx,32); ctx.lineTo(lx,41); } ctx.stroke();
    hudText('CHEFÃO · '+Math.max(0,boss.hp)+'/'+boss.max,VW/2,56,11,'center','#ffd0d0');
  } else { rrect(VW/2-60,32,120,6,3,'rgba(40,20,8,0.45)'); rrect(VW/2-60,32,Math.max(6,120*prog),6,3,'#ffcf5a'); }
  hudText('PONTOS '+String(score).padStart(6,'0'),VW-12,24,16,'right');
  let py=46;
  if(p.bark){ drawBiscuit(20,py,tick,0.65); hudText('SUPER LATIDO · '+(isTouch()?'LATIR':'C'),34,py+5,12,'left','#ffd36a'); py+=20; }
  if(p.boots){ drawBootsItem(20,py,tick,0.7); hudText('BOTAS DE MOLA · pulo duplo',34,py+5,12,'left','#9fd6ff'); }
  if(bannerT>0){ ctx.globalAlpha=Math.min(1,bannerT/20); hudText(bannerTxt,VW/2,phase==='boss'?84:74,Math.min(17,Math.floor(VW/(bannerTxt.length*0.5))),'center','#ffe27a'); ctx.globalAlpha=1; }
}
function panel(h,w=420){ ctx.fillStyle='rgba(28,14,6,0.55)'; ctx.fillRect(0,0,VW,VH); rrect(VW/2-w/2,VH/2-h/2,w,h,18,'rgba(46,28,16,0.94)','#e8923a'); }
function drawOverlay(){
  ctx.lineWidth=2;
  if(state==='title'){
    panel(262,460);
    hudText('Aventuras da Doriane e o Bidu',VW/2,VH/2-96,26,'center','#ffcf7a');
    drawGirl(VW/2-70,VH/2-6,1,tick*0.2,true,false,false,1.7);
    drawDog(VW/2-24,VH/2-40,1,tick*0.25,true,false,1.7,true);
    drawCoin(VW/2+70,VH/2-40,tick,1.8);
    drawRat(VW/2+110,VH/2-20,-1,tick,false);
    hudText('Atravesse a fazenda até a casinha do Bidu em 5 minutos e meio.',VW/2,VH/2+22,13,'center');
    hudText('Junte moedas, pegue poderes e enfrente o ratão chefe!',VW/2,VH/2+40,13,'center');
    hudText('Pule na cabeça dele para vencer: você terá 4 minutos.',VW/2,VH/2+58,13,'center');
    if(Math.floor(tick/30)%2===0) hudText('Toque em PULAR ou aperte ESPAÇO',VW/2,VH/2+100,15,'center','#ffcf7a');
  } else if(state==='over'){
    panel(180);
    hudText(overReason==='time'?'O tempo acabou!':(overReason==='boss'?'O tempo do chefão acabou!':'Fim de jogo'),VW/2,VH/2-42,30,'center','#ff8a7a');
    hudText(`${score} pontos · ${coinsGot} moedas`,VW/2,VH/2-4,17,'center');
    hudText(boss?`O ratão ainda tinha ${Math.max(0,boss.hp)} de ${boss.max} de vida`:`Chegou a ${Math.round(Math.min(1,p.x/houseX)*100)}% do caminho`,VW/2,VH/2+20,14,'center','#e8cfae');
    if(Math.floor(tick/30)%2===0) hudText('ESPAÇO ou PULAR para tentar de novo',VW/2,VH/2+60,15,'center','#ffcf7a');
  } else if(state==='win'){
    panel(226);
    hudText('Ratão derrotado! Doriane e Bidu chegaram em casa!',VW/2,VH/2-70,20,'center','#ffcf7a');
    hudText(`${score} pontos`,VW/2,VH/2-30,22,'center');
    hudText(`${coinsGot} de ${totalCoins} moedas`,VW/2,VH/2-4,15,'center');
    hudText(`fase ${fmtTime(fin)} · chefão ${fmtTime(finBoss)}`,VW/2,VH/2+16,15,'center');
    hudText('(bônus: 500 por coração e 10 por segundo que sobrou)',VW/2,VH/2+38,12,'center','#e8cfae');
    if(Math.floor(tick/30)%2===0) hudText('ESPAÇO ou PULAR para jogar de novo',VW/2,VH/2+82,15,'center','#ffcf7a');
  } else if(paused){
    panel(110,300); hudText('Pausado',VW/2,VH/2,30,'center','#ffcf7a'); hudText('Aperte P para continuar',VW/2,VH/2+28,14,'center');
  }
}

/* ---------- Render ---------- */
function render(){
  ctx.setTransform(cv.width/VW,0,0,cv.height/VH,0,0);
  ctx.save(); if(shake>0.3) ctx.translate((Math.random()-0.5)*shake,(Math.random()-0.5)*shake);
  if(!grid) buildLevel();
  drawBackground();
  for(const tr of treats){ const yy=tr.y+(tr.y<=tr.top?Math.sin(tr.t*0.08)*2:0); tr.kind==='bark'?drawBiscuit(tr.x-camX,yy,tr.t):drawBootsItem(tr.x-camX,yy,tr.t); }
  if(introCoin&&introCoin.stage==='up') drawCoin(introCoin.x-camX,introCoin.y,tick*3,1.3);
  drawTiles();
  drawPlats();
  drawProps();
  for(const b of items){ if(b.got) continue; const x=b.x-camX; if(x<-20||x>VW+20) continue; drawCoin(x,b.y+Math.sin(tick*0.07+b.ph)*2,tick+b.ph*20); }
  for(const r of rats){ const x=r.x-camX; if(x<-40||x>VW+40) continue; drawRat(Math.round(x),r.y,r.dir,r.t,r.dead); }
  drawBoss(boss);
  for(const d of drops) heart(d.x-camX,d.y-6+Math.sin(d.t*0.2)*1.5,13,'#ff5a6a');
  for(const c of crows){ if(!c.active) continue; const x=c.x-camX; if(x<-40||x>VW+40) continue; drawCrow(x,c.y,c.t,c.dead); }
  if(introCoin&&introCoin.stage!=='up'&&introCoin.stage!=='done'){ const c=introCoin; ell(c.x-camX,c.y,14,14,'rgba(255,230,120,0.3)'); drawCoin(c.x-camX,c.y,tick*3,1.3); }
  if(state!=='title'&&p){
    if(bidu) drawDog(Math.round(bidu.x-10-camX),bidu.y-22,bidu.f,bidu.anim,bidu.moving,bidu.air,1,bidu.moving&&!bidu.air,p.bark,bidu.barkAnim>0);
    if(!(p.inv>0&&Math.floor(p.inv/4)%2===0)){
      ctx.save();
      const fx=p.x-camX+9, fy=p.y+p.h;
      if(p.land>0){ ctx.translate(fx,fy); ctx.scale(1+p.land*0.03,1-p.land*0.03); ctx.translate(-fx,-fy); }
      drawGirl(Math.round(fx),fy,p.f,p.anim,Math.abs(p.vx)>0.15,!p.onGround,p.boots);
      ctx.restore();
    }
  }
  drawWaves();
  for(const q of parts){ ctx.globalAlpha=Math.min(1,q.life/15); ell(q.x-camX,q.y,q.r,q.r,q.col); }
  ctx.globalAlpha=1;
  for(const q of pops){ ctx.globalAlpha=Math.min(1,q.life/20); hudText(q.txt,q.x-camX,q.y,13,'center','#ffe27a'); }
  ctx.globalAlpha=1;
  ctx.restore();
  if(state!=='title'&&p) drawHUD();
  if(state==='intro'&&!bidu&&introT>4){ hudText('Doriane, pule e bata no tijolo!',VW/2,74,17,'center','#ffe27a'); }
  drawOverlay();
}

/* ---------- Input ---------- */
function pressJump(){
  ensureAudio();
  if(state==='title'||state==='over'||state==='win'){ startGame(); return; }
  if(state!=='play'||paused) return;
  p.buf=7;
}
const KEYMAP={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'jump',ArrowUp:'jump',KeyW:'jump',KeyZ:'jump',KeyK:'jump',ShiftLeft:'run',ShiftRight:'run',KeyX:'run',KeyJ:'run',KeyC:'bark',KeyL:'bark'};
addEventListener('keydown',e=>{
  if(e.target&&e.target.tagName==='BUTTON'&&(e.code==='Space'||e.code==='Enter')) return;
  const k=KEYMAP[e.code];
  if(k||e.code==='ArrowDown') e.preventDefault();
  if(e.code==='KeyP'&&state==='play'){ paused=!paused; return; }
  if(e.code==='Enter'&&(state==='title'||state==='over'||state==='win')){ ensureAudio(); startGame(); return; }
  if(!k) return;
  if(k==='jump'&&!e.repeat) pressJump();
  if(k==='bark'&&!e.repeat){ ensureAudio(); doBark(); }
  keys[k]=true;
});
addEventListener('keyup',e=>{ const k=KEYMAP[e.code]; if(k) keys[k]=false; });
let runToggle=false;
addEventListener('blur',()=>{ for(const k in keys) keys[k]=false; keys.run=runToggle; dPointers.clear(); dpadUpdate(); });
function holdBtn(id,key,onDown){
  const el=document.getElementById(id);
  el.addEventListener('pointerdown',e=>{ e.preventDefault(); try{el.setPointerCapture(e.pointerId);}catch(_){} el.classList.add('on'); keys[key]=true; if(onDown) onDown(); });
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>el.addEventListener(ev,()=>{ el.classList.remove('on'); keys[key]=false; }));
  el.addEventListener('contextmenu',e=>e.preventDefault());
}
holdBtn('bJump','jump',pressJump);
holdBtn('bBark','bark',()=>{ ensureAudio(); doBark(); });
// D-pad: one thumb, slide between left and right without lifting
const dpad=document.getElementById('dpad'), dL=document.getElementById('dL'), dR=document.getElementById('dR');
const dPointers=new Map();
function dpadUpdate(){
  let l=false,r=false; const rect=dpad.getBoundingClientRect(), mid=rect.left+rect.width/2;
  for(const x of dPointers.values()){ if(x<mid) l=true; else r=true; }
  if(dPointers.size||dL.classList.contains('on')||dR.classList.contains('on')){ keys.left=l; keys.right=r; }
  dL.classList.toggle('on',l); dR.classList.toggle('on',r);
}
dpad.addEventListener('pointerdown',e=>{ e.preventDefault(); ensureAudio(); try{dpad.setPointerCapture(e.pointerId);}catch(_){} dPointers.set(e.pointerId,e.clientX); dpadUpdate(); if(state==='title'||state==='over'||state==='win') startGame(); });
dpad.addEventListener('pointermove',e=>{ if(dPointers.has(e.pointerId)){ dPointers.set(e.pointerId,e.clientX); dpadUpdate(); } });
['pointerup','pointercancel','lostpointercapture'].forEach(ev=>dpad.addEventListener(ev,e=>{ if(dPointers.delete(e.pointerId)) dpadUpdate(); }));
dpad.addEventListener('contextmenu',e=>e.preventDefault());
// Run: a toggle on touch screens, so one thumb can steer and the other can jump
const runBtn=document.getElementById('bRun');
runBtn.addEventListener('pointerdown',e=>{ e.preventDefault(); runToggle=!runToggle; keys.run=runToggle; runBtn.classList.toggle('on',runToggle); runBtn.setAttribute('aria-pressed',String(runToggle)); });
runBtn.addEventListener('contextmenu',e=>e.preventDefault());
// Fullscreen (where the browser allows it)
const fsBtn=document.getElementById('fs'), root=document.documentElement;
if(!(document.fullscreenEnabled||document.webkitFullscreenEnabled)) fsBtn.hidden=true;
fsBtn.addEventListener('click',()=>{
  const d=document;
  if(d.fullscreenElement||d.webkitFullscreenElement){ const ex=d.exitFullscreen||d.webkitExitFullscreen; if(ex) try{ const r=ex.call(d); if(r&&r.catch) r.catch(()=>{}); }catch(_){} return; }
  const req=root.requestFullscreen||root.webkitRequestFullscreen; if(!req) return;
  try{ const r=req.call(root); if(r&&r.then) r.then(()=>{ try{ const o=screen.orientation&&screen.orientation.lock&&screen.orientation.lock('landscape'); if(o&&o.catch) o.catch(()=>{}); }catch(_){} }).catch(()=>{}); }catch(_){}
});
const syncFs=()=>{ fsBtn.textContent=(document.fullscreenElement||document.webkitFullscreenElement)?'Sair da tela cheia':'Tela cheia'; setTimeout(resize,100); };
// On-screen buttons over the game (phone/tablet)
const tPause=document.getElementById('tPause'), tSound=document.getElementById('tSound'), tFs=document.getElementById('tFs');
if(fsBtn.hidden) tFs.hidden=true;
tFs.addEventListener('click',()=>{ if(!locked) fsBtn.click(); });
tSound.addEventListener('click',()=>{ if(locked) return; muteBtn.click(); tSound.classList.toggle('off',muted); });
tPause.addEventListener('click',()=>{ if(locked) return; if(state==='play'){ paused=!paused; tPause.classList.toggle('off',paused); } });

/* Lock screen: fullscreen + landscape lock + screen kept on, and the top buttons stop reacting so they are not hit by accident */
const tLock=document.getElementById('tLock'), tbtns=document.getElementById('tbtns'), toastEl=document.getElementById('toast');
let locked=false, wake=null, toastTimer=0;
function showToast(t){ toastEl.textContent=t; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>toastEl.classList.remove('show'),2600); }
async function wakeOn(){ try{ if(navigator.wakeLock) wake=await navigator.wakeLock.request('screen'); }catch(_){ wake=null; } }
async function setLock(on){
  locked=on; tLock.classList.toggle('active',on); tLock.setAttribute('aria-pressed',String(on)); tbtns.classList.toggle('locked',on);
  if(on){
    let rotated=false;
    try{ if(!(document.fullscreenElement||document.webkitFullscreenElement)){ const req=root.requestFullscreen||root.webkitRequestFullscreen; if(req) await req.call(root); } }catch(_){}
    try{ if(screen.orientation&&screen.orientation.lock){ await screen.orientation.lock('landscape'); rotated=true; } }catch(_){}
    await wakeOn();
    showToast(rotated?'Tela travada na horizontal e sempre acesa':'Tela travada e sempre acesa. Se ela girar, ligue o bloqueio de rotação do aparelho');
  } else {
    try{ if(screen.orientation&&screen.orientation.unlock) screen.orientation.unlock(); }catch(_){}
    try{ if(wake) wake.release(); }catch(_){}
    wake=null; showToast('Tela destravada');
  }
}
tLock.addEventListener('click',()=>setLock(!locked));
document.addEventListener('visibilitychange',()=>{ if(locked&&document.visibilityState==='visible') wakeOn(); });
// pause the game when the page is hidden
document.addEventListener('visibilitychange',()=>{ if(document.hidden&&state==='play'&&!paused){ paused=true; tPause.classList.add('off'); } });
// no browser menus, zoom or pull-to-refresh while playing on touch
document.addEventListener('gesturestart',e=>e.preventDefault());
document.addEventListener('touchmove',e=>{ if(isTouchUI()) e.preventDefault(); },{passive:false});
document.addEventListener('contextmenu',e=>{ if(isTouchUI()) e.preventDefault(); });
document.addEventListener('fullscreenchange',syncFs); document.addEventListener('webkitfullscreenchange',syncFs);
cv.addEventListener('pointerdown',()=>{ if(state==='title'||state==='over'||state==='win'){ ensureAudio(); startGame(); } });

/* ---------- Loop ---------- */
let last=performance.now(), acc=0; const STEP=1000/60;
function loop(now){
  acc+=Math.min(100,now-last); last=now;
  while(acc>=STEP){ update(); acc-=STEP; }
  render();
  requestAnimationFrame(loop);
}
buildLevel();
p=newGirl();
requestAnimationFrame(loop);
})();