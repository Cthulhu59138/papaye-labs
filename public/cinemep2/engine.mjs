export const EPS=1e-9;
export const methods={span:'Bilan premier–dernier',recent:'Deux derniers relevés',max:'Maximum par intervalle',mean:'Moyenne des taux',median:'Médiane des taux',fit:'Régression linéaire',both:'Maximum : bilan global ou dernier intervalle'};
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2};
export const number=value=> typeof value==='number'?value: (()=>{const s=String(value??'').trim().replace(/[\u00a0\u202f ]/g,'').replace(',','.');return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)?Number(s):NaN})();
const validCycle=c=>Number.isSafeInteger(c)&&c>=0;
export function validate(rows,p){
 const errors={}, m=[], seen=new Set(), fail=(key,msg)=>errors[key]=msg;
 rows.forEach((r,i)=>{
  if([r.c,r.e,r.note].every(x=>!String(x??'').trim()))return;
  const c=number(r.c),e=number(r.e);
  if(!validCycle(c))fail('c'+i,'Entier positif ou nul attendu.');
  else if(seen.has(c))fail('c'+i,'Cycle déjà saisi.');
  else seen.add(c);
  if(!Number.isFinite(e)||e<=0)fail('e'+i,'Épaisseur strictement positive attendue.');
  m.push({c,e,note:r.note||''});
 });
 if(m.length<2)fail('rows','Saisir au moins deux relevés complets.');
 m.sort((a,b)=>a.c-b.c);
 return {errors:{...validateCommon(p).errors,...errors},m,q:validateCommon(p).q};
}
function validateCommon(p){
 const errors={},q=Object.fromEntries(['B','u','k','min'].map(x=>[x,number(p[x])]));
 if(!validCycle(q.B))errors.B='Dernier cycle court : entier positif ou nul.';
 if(!Number.isFinite(q.u)||q.u<0)errors.u='Incertitude positive ou nulle.';
 if(!Number.isFinite(q.min)||q.min<=0)errors.min='Seuil strictement positif.';
 if(![0,1,2].includes(q.k))errors.k='Sélectionner 0, 1 ou 2.';
 if(!Object.hasOwn(methods,p.method))errors.method='Choisir une méthode.';
 q.method=p.method;return {errors,q};
}
function estimate(x,y,k,u,m){
 const d=x.slice(1).map((v,i)=>(y[i]-y[i+1]+k*u)/(v-x[i]));
 const global=(y[0]-y.at(-1)+k*u)/(x.at(-1)-x[0]);
 if(m==='max'){const value=Math.max(...d);return {value,governs:d.indexOf(value)}}
 if(m==='recent')return {value:d.at(-1),governs:d.length-1};
 if(m==='both')return d.at(-1)>global?{value:d.at(-1),governs:d.length-1}:{value:global};
 if(m==='mean'||m==='median')return {value:(m==='mean'?mean:median)(d)};
 if(m==='fit'){
  const av=mean(x), xs=x.map(v=>v-av), ss=xs.reduce((s,v)=>s+v*v,0);
  return {value:-xs.reduce((s,v,i)=>s+v*(y[i]-y[0]),0)/ss+(k*u/2)*xs.reduce((s,v)=>s+Math.abs(v),0)/ss};
 }
 return {value:global};
}
export function model(m,p){
 const c0=m.at(-1).c, e0=m.at(-1).e-p.u;
 const intervals=m.slice(1).map((r,i)=>{const prev=m[i],x=r.c-prev.c,s=Math.max(0,Math.min(r.c,p.B)-prev.c),g=x-s,raw=prev.e-r.e,loss=raw+p.k*p.u;
  return {from:prev.c,to:r.c,x,s,g,raw,loss,vc:loss/x,rise:raw<0?(raw< -2*p.u?'Hausse > 2u':'Hausse mesurée'):''};
 });
 const c=estimate(m.map(r=>r.c),m.map(r=>r.e),p.k,p.u,p.method);
 if(![e0,...intervals.flatMap(i=>[i.loss,i.vc]),c.value].every(Number.isFinite))throw Error('Données trop grandes pour un calcul numérique fiable.');
 return {...p,c0,e0,vc:Math.max(0,c.value),c,intervals};
}
export function project(m,n){
 const c=m.c0+n, loss=m.vc*n, e=m.e0-loss;
 return {n,c,type:n===0?'Dernier relevé':c<=m.B?'Court':'Long',loss,e,margin:e-m.min};
}
export function limit(m){
 const pass=n=>project(m,n).e>=m.min-EPS;
 const cap=Number.MAX_SAFE_INTEGER-m.c0;
 if(!pass(0))return {state:'below',first:0,last:null};
 if(m.vc===0)return {state:'flat',first:null,last:null};
 if(cap<=0)return {state:'range',first:null,last:null};
 let lo=0,hi=Math.min(1,cap);
 while(hi<cap&&pass(hi)){lo=hi;hi=Math.min(hi*2,cap)}
 if(pass(hi))return {state:'range',first:null,last:null};
 while(hi-lo>1){const mid=lo+Math.floor((hi-lo)/2);if(pass(mid))lo=mid;else hi=mid}
 return {state:'finite',last:lo,first:hi};
}
export function validateSimulation(p,s){
 const {errors,q}=validateCommon(p), z=Object.fromEntries(['v','e','c','x','gap','horizon'].map(key=>[key,number(s[key])]));
 if(!Number.isFinite(z.v)||z.v<0)errors.v='Entrer une perte vraie positive ou nulle.';
 if(!Number.isFinite(z.e)||z.e<=0)errors.e='Entrer une épaisseur vraie strictement positive.';
 if(!validCycle(z.c))errors.c='Entrer un cycle absolu positif ou nul.';
 if(!validCycle(z.x)||z.x<1||z.x>z.c)errors.x='Entrer entre 1 et le cycle initial (le premier relevé doit être au cycle 0 ou après).';
 if(!validCycle(z.gap)||z.gap<1)errors.gap='Entrer un intervalle entier d’au moins un cycle.';
 if(!validCycle(z.horizon)||z.horizon<1||z.horizon>200||!validCycle(z.c+z.horizon))errors.horizon='Horizon de simulation compris entre 1 et 200 cycles.';
 z.noise=s.noise;z.mode=s.mode;return {errors,q,z};
}
export const trueThickness=(s,c)=>s.e-s.v*(c-s.c);
function measuredAt(p,s,c){
 // Erreur déterministe par cycle, commune aux branches : le même cycle produit le même relevé.
 const err=s.noise==='alt'?(c%2===0?p.u:-p.u):s.noise==='high'?p.u:s.noise==='low'?-p.u:0;
 const e=trueThickness(s,c)+err;
 if(!Number.isFinite(e))throw Error('Épaisseur simulée non finie : vérifier les paramètres.');
 return {c,e,err};
}
export function surveillance(p,s,k){
 const readings=[measuredAt(p,s,s.c-s.x),measuredAt(p,s,s.c)];
 let m=model(readings,{...p,k}), end=s.c+s.horizon, nextScheduled=s.c+s.gap;
 const events=[],segments=[],stop=null;
 const segment=(from,to,projector)=>Array.from({length:to-from+1},(_,i)=>({c:from+i,e:project(projector,from+i-projector.c0).e}));
 const close=(c,reason)=>({events,segments,end:c,stop:reason,k});
 for(let i=0;i<=s.horizon;i++){
  const l=limit(m), last=l.last===null?null:m.c0+l.last;
  if(l.state==='below'&&s.mode==='auto'){segments.push([{c:m.c0,e:m.e0}]);return close(m.c0,'Mesure minorée déjà sous le seuil. Simulation arrêtée pour ce scénario.');}
  const targetIsScheduled=nextScheduled<=end;
  const target=Math.min(end,nextScheduled);
  const special=s.mode==='auto'&&last!==null&&last<target;
  if(special&&last===m.c0){segments.push([{c:m.c0,e:m.e0}]);return close(m.c0,'Aucun cycle supplémentaire calculé. Aucun contrôle futur simulé.');}
  const c=special?last:target;
  segments.push(segment(m.c0,c,m));
  if(!special&&!targetIsScheduled)return close(c,stop);
  const predicted=project(m,c-m.c0).e, before=m.vc;
  const actual=measuredAt(p,s,c);
  readings.push(actual);
  m=model(readings,{...p,k});
  const after=limit(m);
  events.push({c,type:special?'Spécial':'Programmé',trueE:trueThickness(s,c),e:actual.e,err:actual.err,beforeE:predicted,afterE:m.e0,jump:m.e0-predicted,before,after:m.vc,last:after.last===null?null:c+after.last});
  if(!special)nextScheduled+=s.gap;
  if(c===end){segments.push([{c,e:m.e0}]);return close(c,stop)}
 }
 return close(end,stop);
}
export function simulateCell(p,s,u,x,k){
 const vc=s.v+k*u/x;
 return {...p,u,k,c0:s.c,e0:s.e-u,vc};
}
