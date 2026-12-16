'use strict';
(() => {
 const W=1216,H=912,D=5.8,c=document.querySelector('canvas'),ctx=c.getContext('2d'),later=document.querySelector('#later'),btn=document.querySelector('#pause');
 const mq=matchMedia('(prefers-reduced-motion: reduce)'),load=src=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>resolve(null);i.src=src;});
 const layer=()=>Object.assign(document.createElement('canvas'),{width:W,height:H});
 const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),ease=n=>{n=clamp(n);return n*n*(3-2*n);};
 const seq=(t,a,b,c,d)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
 const brown='#2d1d15';
 let art,fg,atlas,atlasRects,rest=0,start=0,run=false,frame=0,external=false;
 function glow(x,y,rx,ry,a){
  if(a<=0)return;ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'rgba(255,173,71,'+a+')');g.addColorStop(.43,'rgba(250,121,45,'+(.61*a)+')');g.addColorStop(1,'rgba(241,103,32,0)');
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 function drawAtlas(progress,opacity){
  if(!atlas||!atlasRects||opacity<=0)return;
  const phases=clamp(progress)*5,lo=Math.floor(phases),hi=Math.min(5,lo+1),fade=ease(phases-lo);
  const x=392-(7*progress),y=335-29*progress,diam=164+144*ease(progress/.48);
  for(const [index,alpha] of [[lo,1-fade],[hi,fade]]){
   if(alpha<=0)continue;
   const [sx,sy,sw,sh]=atlasRects[index];ctx.save();ctx.globalAlpha=opacity*alpha;
   ctx.drawImage(atlas,sx,sy,sw,sh,x-diam/2,y-diam/2,diam,diam);ctx.restore();
  }
 }
 function flecks(t){
  for(let i=0;i<22;i++){
   const age=t-(.93+i*.018);if(age<0||age>2.35)continue;
   const speed=38+(i*19)%69,dx=Math.cos(i*2.4)*speed,dy=-24-(i*13)%95;
   ctx.save();ctx.translate(374+dx*age,332+dy*age+39*age*age);ctx.rotate(i+age*3);
   ctx.globalAlpha=seq(age,0,.11,.48,2.35)*(.5+(i%3)*.18);
   ctx.fillStyle=i%3?'#ffd479':'#f6be75';ctx.fillRect(-2,-.8,3+i%5,1.6+i%3);
   ctx.restore();
  }
  const age=t-1.26;if(age>0&&age<3.35){
   ctx.save();ctx.translate(345-42*age,345+24*age+7*age*age);ctx.rotate(-.5+Math.sin(age*3.3)*.56);ctx.globalAlpha=seq(age,0,.25,2.75,3.35);
   ctx.fillStyle='#f4d49c';ctx.strokeStyle=brown;ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(-13,-9);ctx.lineTo(11,-11);ctx.quadraticCurveTo(6,4,13,11);ctx.lineTo(-11,10);ctx.closePath();ctx.fill();ctx.stroke();
   ctx.strokeStyle='#a97039';for(let i=-4;i<7;i+=5){ctx.beginPath();ctx.moveTo(-7,i);ctx.lineTo(5,i-.5);ctx.stroke();}ctx.restore();
  }
 }
 function limb(points,w,fill){
  ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);
  ctx.strokeStyle=brown;ctx.lineWidth=w+2.3;ctx.stroke();ctx.strokeStyle=fill;ctx.lineWidth=w;ctx.stroke();
 }
 function actor(x,y,scale,dir,phase,alpha,jacket){
  const sin=Math.sin(phase),cy=Math.cos(phase);ctx.save();ctx.globalAlpha=alpha;
  ctx.fillStyle='#32221580';ctx.beginPath();ctx.ellipse(x,y+2,9*scale,2.3*scale,0,0,7);ctx.fill();
  ctx.translate(x,y-2.3*Math.abs(cy)*scale);ctx.scale(scale*dir,scale);
  const hand='#b87b43',boot='#3c2d22',pants='#545147';
  limb([[-3,-18],[-6+sin*5,-14],[-8+sin*10,-21-cy*2]],4.4,jacket);
  limb([[-1,-8],[-5-sin*8,-2],[-6-sin*13,2-cy*3]],5,pants);limb([[-6-sin*13,2-cy*3],[-1-sin*13,2-cy*3]],2.6,boot);
  ctx.fillStyle=jacket;ctx.strokeStyle=brown;ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(-6,-20);ctx.quadraticCurveTo(2,-26,8,-21);ctx.lineTo(5,-9);ctx.lineTo(-3,-7);ctx.quadraticCurveTo(-7,-11,-6,-20);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.strokeStyle='#d4a970';ctx.lineWidth=1.9;ctx.beginPath();ctx.moveTo(-4,-14);ctx.lineTo(5,-16);ctx.stroke();
  limb([[2,-8],[6+sin*8,-3],[2+sin*13,1+cy*3]],5.3,pants);limb([[2+sin*13,1+cy*3],[7+sin*13,1+cy*3]],2.7,boot);
  limb([[4,-19],[7-sin*6,-13],[12-sin*10,-19+cy*3]],4.7,jacket);limb([[12-sin*10,-19+cy*3],[14-sin*10,-20+cy*3]],3.2,hand);
  ctx.fillStyle=hand;ctx.strokeStyle=brown;ctx.lineWidth=1.6;ctx.beginPath();ctx.ellipse(6,-27,5,6,.42,0,7);ctx.fill();ctx.stroke();
  ctx.fillStyle='#d3a24d';ctx.beginPath();ctx.moveTo(0,-29);ctx.quadraticCurveTo(1,-37,8,-35);ctx.quadraticCurveTo(13,-35,13,-29);ctx.lineTo(17,-28);ctx.lineTo(-1,-27);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.strokeStyle='#ffcf6e';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(3,-33);ctx.lineTo(7,-34);ctx.stroke();
  ctx.restore();
 }
 function actors(t,still){
  // Separate distant walks; the same original papaye is repainted in front of both paths below.
  for(const [start,end,x0,x1,y0,y1,s0,s1,color] of [
   [1.32,3.42,547,306,570,587,1.67,1.78,'#a57947'],
   [1.68,3.45,839,1010,556,574,.96,1.17,'#7e7960'],
   [2.22,4.02,902,1052,577,589,1.11,1.21,'#a06b49']
  ]){
   const u=clamp((t-start)/(end-start)),alpha=still?.74:seq(t,start,start+.23,end-.24,end);
   if(alpha)actor(x0+(x1-x0)*u,y0+(y1-y0)*u,s0+(s1-s0)*u,x1>x0?1:-1,t*23+start,alpha,color);
  }
 }
 function renderAt(seconds,still=false){
  if(!art)return;const t=(Math.max(0,seconds)%D),energy=seq(t,.62,1.24,1.65,3.8);
  // Ambient displacement is a slow nudge of the backdrop only: no camera flash or displacement of the papaye.
  const nudge=2.4*seq(t,.7,1.06,1.19,1.74);
  ctx.drawImage(art,0,0,W,H);
  if(fg){
   if(nudge){ctx.save();ctx.globalAlpha=.2;ctx.drawImage(art,-nudge,-nudge,W+2*nudge,H+2*nudge);ctx.restore();}
   glow(379,330,264,219,(still?.24:.5*energy));glow(409,348,139,151,(still?.19:.41*energy));
   drawAtlas(still?.37:clamp((t-.67)/3.85),still?.76:seq(t,.68,1.03,2.38,4.62));
   flecks(still?1.57:t);actors(still?2.49:t,still);
   ctx.drawImage(fg,0,0);
  }
  const reply=still?1:ease((t-2.66)/.48)*(1-ease((t-5.22)/.5));
  later.style.opacity=String(still?1:.64+.36*reply);
  later.style.transform=still?'none':'translateY('+(1.6*(1-reply))+'px)';
 }
 function tick(now){if(!run||external)return;rest=((now-start)/1000)%D;renderAt(rest);frame=requestAnimationFrame(tick);}
 function setRun(yes){cancelAnimationFrame(frame);run=yes;btn.textContent=run?'Pause':'Reprendre';btn.setAttribute('aria-pressed',String(!run));if(run){start=performance.now()-rest*1000;frame=requestAnimationFrame(tick);}}
 function onPreference(){if(mq.matches){setRun(false);renderAt(2.72,true);}else if(!external){setRun(true);}}
 Promise.all([load('papaye-atelier.webp'),load('papaye-mask.svg'),load('papaye-explosion.webp')]).then(([a,mask,e])=>{
  art=a;atlas=e;if(!art)return;
  if(atlas)atlasRects=Array.from({length:6},(_,i)=>{
   const w=Math.floor(atlas.naturalWidth/3),h=Math.floor(atlas.naturalHeight/2),crop=3;return [i%3*w+crop,Math.floor(i/3)*h+crop,w-2*crop,h-2*crop];
  });
  if(mask){fg=layer();const g=fg.getContext('2d');g.drawImage(art,0,0,W,H);g.globalCompositeOperation='destination-in';g.drawImage(mask,0,0,W,H);}
  // Local deterministic rendering for screenshots/bookmarks is intentionally read-only.
  Object.defineProperty(window,'renderPapayeAt',{value:(t)=>{external=true;setRun(false);renderAt(t,mq.matches);},configurable:false});
  if(fg)btn.hidden=false;
  btn.addEventListener('click',()=>{external=false;setRun(!run);});
  mq.addEventListener('change',onPreference);
  onPreference();
 });
})();
