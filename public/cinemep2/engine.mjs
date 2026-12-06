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

// Les relevés décrivent des fins de cycle : D(a,b) couvre a+1 à b.
export function equivalentCycles(a,b,B,ratio){
 const short=Math.max(0,Math.min(b,B)-a);
 return short+(b-a-short)*ratio;
}
export function annualToShort(rate,hours){return rate*(hours/8760)}
export function validateStudy(raw,visits){
 const errors={},keys=['annual','hours','ratio','B','initial','min','shortGap','longGap'];
 const q=Object.fromEntries(keys.map(k=>[k,number(raw[k])]));
 for(const k of ['annual','hours','ratio','initial','min'])if(!Number.isFinite(q[k])||(k==='annual'?q[k]<0:q[k]<=0))errors[k]=k==='annual'?'Valeur positive ou nulle attendue.':'Valeur strictement positive attendue.';
 for(const k of ['B','shortGap','longGap'])if(!validCycle(q[k])||(k!=='B'&&q[k]===0))errors[k]=k==='B'?'Entier positif ou nul attendu.':'Entier strictement positif attendu.';
 const m=visits.map((row,i)=>{
  const {c,u,e}=Object.fromEntries(['c','u','e'].map(k=>[k,number(row[k])]));
  if(!validCycle(c))errors['c'+i]='Entier positif ou nul attendu.';
  if(!Number.isFinite(u)||u<0)errors['u'+i]='Incertitude positive ou nulle attendue.';
  if(!Number.isFinite(e)||e<=0)errors['e'+i]='Épaisseur brute strictement positive attendue.';
  return {c,u,e};
 });
 if(m.length!==3||!m.every(r=>validCycle(r.c))||!(m[0].c<m[1].c&&m[1].c<m[2].c))errors.order='Respecter l’ordre strict : visite initiale < visite N−1 < visite N.';
 return {errors,q,m};
}
export function generateReadings(q,visits){
 const values=visits.map(r=>q.initial-annualToShort(q.annual,q.hours)*equivalentCycles(visits[0].c,r.c,q.B,q.ratio));
 if(!values.every(e=>Number.isFinite(e)&&e>0))throw Error('Épaisseur théorique non positive ou hors plage : aucune saisie modifiée.');
 return visits.map((r,i)=>({...r,e:String(values[i])}));
}
export function weightedModel(m,q,ratio,corrected){
 const n=m.at(-1), c0=n.c, e0=n.e-n.u;
 const rate=a=>(a.e-n.e+(corrected?a.u+n.u:0))/equivalentCycles(a.c,c0,q.B,ratio);
 const historical=rate(m[0]),recent=rate(m.at(-2)),vc=Math.max(historical,recent);
 return {...q,ratio,corrected,c0,e0,historical,recent,vc,governs:historical===recent?'Égalité':historical>recent?'Historique':'Récente'};
}
export function weightedLimit(m){
 const margin=m.e0-m.min, cap=Number.MAX_SAFE_INTEGER-m.c0;
 if(![margin,m.vc,m.ratio].every(Number.isFinite)||m.ratio<=0)return {state:'range',last:null};
 const equal=(a,b)=>Math.abs(a-b)<=8*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b),Math.abs(m.e0),Math.abs(m.min));
 if(margin<0&&!equal(m.e0,m.min))return {state:'below',last:0};
 if(m.vc<=0)return {state:'flat',last:null};
 const precision=Math.min(8*Number.EPSILON*Math.max(Math.abs(m.e0),Math.abs(m.min)),m.vc*Math.min(1,m.ratio)/4);
 const pass=n=>{const loss=m.vc*equivalentCycles(m.c0,m.c0+n,m.B,m.ratio);return Number.isFinite(loss)&&(loss<=margin||loss-margin<=precision)};
 // At a zero margin, any strictly positive loss exhausts the margin.
 if(margin<=0)return {state:'finite',last:0};
 let lo=0,hi=Math.min(1,cap);
 while(hi<cap&&pass(hi)){lo=hi;hi=Math.min(hi*2,cap)}
 if(pass(hi))return {state:'range',last:null};
 while(hi-lo>1){const mid=lo+Math.floor((hi-lo)/2);if(pass(mid))lo=mid;else hi=mid}
 return {state:'finite',last:lo};
}
export function compareAssumptions(q,m){
 return [16,20].flatMap(months=>[false,true].map(corrected=>{
  const model=weightedModel(m,q,months/12,corrected);
  return {...model,months,result:weightedLimit(model)};
 }));
}

// Repères d'axe uniquement : l'intersection reste à sa position fractionnaire.
export function wholeCycleTicks(min,max){
 const interval=Math.max(1,(max-min)/5);
 const scale=10**Math.floor(Math.log10(interval));
 const step=([1,2,4,5,10].find(n=>n*scale>=interval)??10)*scale;
 const first=Math.ceil(min/step)*step;
 return Array.from({length:6},(_,i)=>first+step*i).filter(c=>c>=min&&c<=max);
}

export const truthAt=(q,anchor,c)=>anchor.e-annualToShort(q.annual,q.hours)*equivalentCycles(anchor.c,c,q.B,q.ratio);
export function programmedCycle(c,q){
 const short=c+q.shortGap;
 return c<q.B&&short<=q.B?short:Math.max(q.B+1,c+q.longGap);
}
export function recalage(q,initial,options,corrected){
 const anchor=initial.at(-1), end=options.endCycle??anchor.c+options.horizon;
 const readings=[...initial], events=[],segments=[];
 let m=weightedModel(readings,q,q.ratio,corrected), scheduled=programmedCycle(m.c0,q);
 const projectAt=c=>m.e0-Math.max(0,m.vc)*equivalentCycles(m.c0,c,q.B,q.ratio);
 const startRate=m.vc;
 const close=(c,stop=null)=>({events,segments,end:c,stop,k:corrected?2:0,startRate,longRate:startRate*q.ratio});
 for(let i=0;i<= (options.sparse?400:options.horizon);i++){
  if(![m.vc,m.e0,truthAt(q,anchor,end)].every(Number.isFinite))throw Error('Données de surveillance hors plage.');
  const l=weightedLimit(m);
  const target=Math.min(end,scheduled);
  const special=options.mode==='auto'&&l.state==='finite'&&l.last<target-m.c0;
  if(options.mode==='auto'&&(l.state==='below'||(special&&l.last===0))){
   segments.push([{c:m.c0,e:m.e0}]);return close(m.c0,l.state==='below'?'Relevé minoré sous le seuil.':'Aucun cycle supplémentaire calculé pour ce scénario.');
  }
  const c=special?m.c0+l.last:target;
  const cycles=options.sparse?[m.c0,...(m.c0<q.B&&q.B<c?[q.B]:[]),...(c!==m.c0?[c]:[])]:Array.from({length:c-m.c0+1},(_,j)=>m.c0+j);
  segments.push(cycles.map(j=>({c:j,e:projectAt(j)})));
  if(!special&&scheduled>end)return close(c);
  const trueE=truthAt(q,anchor,c),u=initial.at(-1).u;
  const err=options.noise==='alt'?(c%2===0?u:-u):options.noise==='high'?u:options.noise==='low'?-u:0;
  const e=trueE+err, beforeE=projectAt(c), before=m.vc;
  if(e<=0)return close(c,'La simulation ne produit plus d’épaisseur positive.');
  readings.push({c,e,u});m=weightedModel(readings,q,q.ratio,corrected);
  const after=weightedLimit(m);
  events.push({c,type:special?'Spécial':'Programmé',trueE,e,err,beforeE,afterE:m.e0,jump:m.e0-beforeE,before,after:m.vc,beforeLong:before*q.ratio,afterLong:m.vc*q.ratio,last:after.state==='finite'?c+after.last:null});
  if(!special)scheduled=programmedCycle(c,q);
  if(c===end){segments.push([{c,e:m.e0}]);return close(c)}
 }
 if(options.sparse)segments.push([{c:m.c0,e:m.e0}]);
 return close(m.c0,options.sparse?'Affichage des recalages limité à 401 contrôles. La référence reste tracée jusqu’à son seuil.':null);
}

// La cinétique vraie est fixée par unité d'exposition. L'intersection est calculée
// sur chaque régime, sans arrondir en nombre entier de cycles.
export function simulation(q,visits,settings){
 const anchor=visits.at(-1),n=anchor.c,rate=annualToShort(q.annual,q.hours);
 const shortLeft=Math.max(0,q.B-n), exposure=(anchor.e-q.min)/rate;
 let end,state;
 if(anchor.e<=q.min){end=n;state=anchor.e===q.min?'reached':'below'}
 else if(rate===0){end=n+settings.horizon;state='flat'}
 else {
  const offset=exposure<=shortLeft?exposure:shortLeft+(exposure-shortLeft)/q.ratio;
  end=n+offset;
  if(!Number.isFinite(end)||end>=Number.MAX_SAFE_INTEGER||end===n){end=n+settings.horizon;state='range'}
  else state='reached';
 }
 const truth=[{c:n,e:anchor.e,threshold:end===n&&state==='reached'},...(n<q.B&&q.B<end?[{c:q.B,e:truthAt(q,anchor,q.B)}]:[]),...(end!==n?[{c:end,e:state==='reached'?q.min:truthAt(q,anchor,end),threshold:state==='reached'}]:[])];
 const runs=[false,true].map(corrected=>({...recalage(q,visits,{...settings,endCycle:end,sparse:true},corrected),corrected}));
 return {end,state,truth,runs};
}

// Axe conventionnel : 12 mois par cycle court indépendamment des heures d'exposition.
export function elapsedMonths(from,to,bascule,longMonths){
 if(to<from)return -elapsedMonths(to,from,bascule,longMonths);
 const short=Math.max(0,Math.min(to,bascule)-from);
 return short*12+(to-from-short)*longMonths;
}
export function monthlySurveillance(q,visits,settings){
 const first=visits[0], n=visits.at(-1).c;
 return [16,18,20].map(longMonths=>{
  const scenario={...q,ratio:longMonths/12};
  const month=c=>elapsedMonths(n,c,q.B,longMonths);
  const sim=simulation(scenario,visits,settings);
  const runs=sim.runs.map(run=>({...run,events:run.events.map(e=>({...e,month:month(e.c)}))}));
  return {...sim,longMonths,month,runs,endMonths:month(sim.end),basculeMonths:q.B>=first.c&&q.B<sim.end?month(q.B):null};
 });
}

// Sensibilité du planning sans recalage : l'hypothèse forme le planning,
// puis la référence fictive est interrogée à la fin de ces mêmes cycles.
export function durationSensitivity(q,visits,{historicalMonths=null}={}){
 const durations=[16,18,20], n=visits.at(-1), trueRate=annualToShort(q.annual,q.hours);
 const source=historicalMonths===null?visits:visits.map(v=>({...v,
  e:n.e+trueRate*equivalentCycles(v.c,n.c,q.B,historicalMonths/12)
 }));
 if(!Number.isFinite(trueRate)||!source.every(v=>Number.isFinite(v.e)))throw Error('Référence fictive hors plage.');
 const deadline=n.e<=q.min?0:trueRate>0?(n.e-q.min)/trueRate*12:null;
 return {deadline:Number.isFinite(deadline)?deadline:null,rows:[false,true].flatMap(corrected=>durations.map(assumed=>{
  const model=weightedModel(source,q,assumed/12,corrected), result=weightedLimit(model), cycles=result.last;
  const planned=cycles===null?null:elapsedMonths(n.c,n.c+cycles,q.B,assumed);
  return {corrected,assumed,model,result,cycles,planned,cells:durations.map(actual=>{
   const actualMonths=cycles===null?null:elapsedMonths(n.c,n.c+cycles,q.B,actual);
   const thickness=actualMonths===null?null:n.e-trueRate*(actualMonths/12);
   const margin=thickness===null?null:thickness-q.min;
   const reference=weightedLimit({...q,c0:n.c,e0:n.e,vc:trueRate,ratio:actual/12});
   const missed=Number.isFinite(margin)&&margin< -8*Number.EPSILON*Math.max(n.e,q.min,Math.abs(thickness));
   const spare=cycles!==null&&reference.state==='finite'?Math.max(0,reference.last-cycles):null;
   const unbounded=cycles!==null&&reference.state==='flat';
   const status=!Number.isFinite(margin)?'indetermine':missed?'non-conservatif':spare>0||unbounded?'penalisant':'dans-le-seuil';
   return {actual,actualMonths,thickness,margin,delay:planned===null?null:actualMonths-planned,
    vsThreshold:Number.isFinite(deadline)&&actualMonths!==null?actualMonths-deadline:null,spare,unbounded,status};
  })};
 }))};
}
