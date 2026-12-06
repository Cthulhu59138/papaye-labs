export const HC=8000, EPS=1e-9;
export const methods={span:'Bilan premier–dernier',max:'Maximum par intervalle',mean:'Moyenne des taux',median:'Médiane des taux',fit:'Régression linéaire'};
export const series={temps:'Temps',cycles:'Cycles',mixte:'Mixte',env:'Enveloppe'};
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2};
export const number=value=> typeof value==='number'?value: (()=>{const s=String(value??'').trim().replace(/[\u00a0\u202f ]/g,'').replace(',','.');return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)?Number(s):NaN})();
export function validate(rows,p){
 const errors={}, m=[], seen=new Set(), fail=(key,msg)=>errors[key]=msg;
 rows.forEach((r,i)=>{
  if([r.c,r.e,r.note].every(x=>!String(x??'').trim()))return;
  const c=number(r.c),e=number(r.e);
  if(!Number.isSafeInteger(c)||c<0)fail('c'+i,'Entier positif ou nul attendu.');
  else if(seen.has(c))fail('c'+i,'Cycle déjà saisi.');
  else seen.add(c);
  if(!Number.isFinite(e)||e<=0)fail('e'+i,'Épaisseur strictement positive attendue.');
  m.push({c,e,note:r.note||''});
 });
 if(m.length<2)fail('rows','Saisir au moins deux relevés complets.');
 m.sort((a,b)=>a.c-b.c);
 const q=Object.fromEntries(['B','Lh','L','u','k','a','min'].map(x=>[x,number(p[x])]));
 if(!Number.isSafeInteger(q.B)||q.B<0)fail('B','Dernier cycle court : entier positif ou nul.');
 if(m.some(r=>r.c>q.B)||String(p.Lh??'').trim())if(!Number.isFinite(q.Lh)||q.Lh<12)fail('Lh','Indiquer une durée historique de 12 mois ou plus.');
 if(!Number.isFinite(q.L)||q.L<12||!Number.isFinite(HC*(q.L/12)))fail('L','Indiquer au moins 12 mois équivalents.');
 if(!Number.isFinite(q.u)||q.u<0)fail('u','Incertitude positive ou nulle.');
 if(!Number.isFinite(q.min)||q.min<=0)fail('min','Seuil strictement positif.');
 if(![0,1,2].includes(q.k))fail('k','Sélectionner 0, 1 ou 2.');
 if(!(q.a>=0&&q.a<=1))fail('a','Valeur comprise entre 0 et 1.');
 if(!Object.hasOwn(methods,p.method))fail('method','Choisir une méthode.');
 q.method=p.method; if(!Number.isFinite(q.Lh))q.Lh=16;
 return {errors,m,q};
}
function estimate(x,y,k,u,m){
 const d=x.slice(1).map((v,i)=>(y[i]-y[i+1]+k*u)/(v-x[i]));
 if(m==='max'){const value=Math.max(...d);return {value,governs:d.indexOf(value)}}
 if(m==='mean'||m==='median')return {value:(m==='mean'?mean:median)(d)};
 if(m==='fit'){
  const av=mean(x), xs=x.map(v=>v-av), ss=xs.reduce((s,v)=>s+v*v,0);
  return {value:-xs.reduce((s,v,i)=>s+v*(y[i]-y[0]),0)/ss+(k*u/2)*xs.reduce((s,v)=>s+Math.abs(v),0)/ss};
 }
 return {value:(y[0]-y.at(-1)+k*u)/(x.at(-1)-x[0])};
}
export function model(m,p){
 const c0=m.at(-1).c, e0=m.at(-1).e-p.u, b=Math.max(0,p.B-c0), hl=HC*(p.L/12), hh=HC*(p.Lh/12);
 let cum=0;
 const intervals=m.slice(1).map((r,i)=>{const prev=m[i],x=r.c-prev.c,s=Math.max(0,Math.min(r.c,p.B)-prev.c),g=x-s,h=HC*s+(g?hh*g:0),raw=prev.e-r.e,loss=raw+p.k*p.u;
  cum+=h; return {from:prev.c,to:r.c,x,s,g,h,cum,raw,loss,vt:loss/h,vc:loss/x,rise:raw<0?(raw< -2*p.u?'Hausse > 2u':'Hausse mesurée'):''};
 });
 const y=m.map(r=>r.e),t=estimate([0,...intervals.map(i=>i.cum)],y,p.k,p.u,p.method),c=estimate(m.map(r=>r.c),y,p.k,p.u,p.method);
 if(![e0,hl,cum,...intervals.flatMap(i=>[i.h,i.loss,i.vt,i.vc]),t.value,c.value].every(Number.isFinite))throw Error('Données trop grandes pour un calcul numérique fiable.');
 return {...p,c0,e0,b,hl,vt:Math.max(0,t.value),vc:Math.max(0,c.value),t,c,intervals};
}
export function project(m,n,L=m.L){
 const hl=HC*(L/12), H=HC*Math.min(n,m.b)+hl*Math.max(0,n-m.b);
 const temps=m.vt*H,cycles=m.vc*n,mixte=m.a*temps+(1-m.a)*cycles,env=Math.max(temps,cycles);
 const loss={temps,cycles,mixte,env},e=Object.fromEntries(Object.entries(loss).map(([k,v])=>[k,m.e0-v]));
 return {n,c:m.c0+n,h:n===0?0:n<=m.b?HC:hl,H,type:n===0?'Dernier relevé':n<=m.b?'Court':'Long',loss,e,margin:e.env-m.min};
}
export function limit(m,s='env'){
 const pass=n=>project(m,n).e[s]>=m.min-EPS;
 const cap=Number.MAX_SAFE_INTEGER-m.c0;
 if(!pass(0))return {state:'below',first:0,last:null};
 const zero={temps:m.vt===0,cycles:m.vc===0,mixte:(m.a===0||m.vt===0)&&(m.a===1||m.vc===0),env:m.vt===0&&m.vc===0};
 if(zero[s])return {state:'flat',first:null,last:null};
 if(cap<=0)return {state:'range',first:null,last:null};
 let lo=0,hi=Math.min(1,cap);
 while(hi<cap&&pass(hi)){lo=hi;hi=Math.min(hi*2,cap)}
 if(pass(hi))return {state:'range',first:null,last:null};
 while(hi-lo>1){const mid=lo+Math.floor((hi-lo)/2);if(pass(mid))lo=mid;else hi=mid}
 return {state:'finite',last:lo,first:hi};
}
export function comparison(m,L,n=null){
 let losses;
 if(n===null){const t=m.vt*HC*(L/12),c=m.vc;losses={temps:t,cycles:c,mixte:m.a*t+(1-m.a)*c,env:Math.max(t,c)}}
 else losses=project(m,n,L).loss;
 return Object.fromEntries(Object.entries(losses).map(([k,v])=>{const delta=v-losses.cycles;return [k,{loss:v,ref:losses.cycles,delta,pct:losses.cycles===0?null:100*delta/losses.cycles}]}));
}
export function simulate(m,u,x,trueRate){
 const vc=trueRate+m.k*u/x;return {...m,u,e0:m.e0+m.u-u,vc,vt:vc/HC};
}
