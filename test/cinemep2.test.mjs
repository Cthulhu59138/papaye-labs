import {test} from 'node:test';
import assert from 'node:assert/strict';
import {number,validate,model,project,limit,validateSimulation,surveillance,trueThickness,simulateCell} from '../public/cinemep2/engine.mjs';
const m=[{c:0,e:10},{c:1,e:9.85},{c:3,e:9.4}];
const p={B:5,u:.05,k:2,min:8.41,method:'span'};
const calc=(p2={},ms=m)=>model(ms,{...p,...p2});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8, x+' ≠ '+y);
const sim={v:.22,e:9.4,c:3,x:3,gap:4,horizon:12,noise:'zero',mode:'auto'};
test('cycle long et court valent un chacun, le seuil est le même quel que soit B',()=>{
 const q=calc(),r=project(q,4);near(q.vc,.7/3);near(q.e0,9.35);
 near(r.e,8.4166666667);assert.equal(r.type,'Long');
 assert.deepEqual(limit(q),{state:'finite',last:4,first:5});
 const allShort=calc({B:70});near(project(allShort,4).e,r.e);assert.equal(project(allShort,4).type,'Court');
 assert.deepEqual(limit(allShort),limit(q));
});
test('k, départ minoré et précision de seuil',()=>{
 const z=calc({k:0,min:8.55});near(z.e0,9.35);assert.equal(limit(z).last,4);
 assert.equal(limit(calc({min:9.35})).last,0);
 assert.equal(limit(calc({min:9.36})).state,'below');
 assert.equal(limit(calc({u:0,min:9},[{c:0,e:10},{c:3,e:10}])).state,'flat');
});
test('méthodes alternatives et correction de régression à deux points',()=>{
 for(const [method,v] of [['max',.275],['mean',.2625],['median',.2625],['fit',.2392857143],['recent',.275],['both',.275]])near(calc({method}).vc,v);
 const ms=[{c:0,e:10},{c:3,e:9.4}];near(calc({method:'fit'},ms).vc,calc({},ms).vc);
 const second=[{c:0,e:10},{c:1,e:9.5},{c:4,e:9.4}];
 near(calc({method:'both'},second).vc,.7/4);assert.ok(calc({method:'max'},second).vc>.7/4);
});
test('bascule descriptive et hausse',()=>{
 const q=calc({B:12},[{c:10,e:10},{c:14,e:9}]);
 assert.equal(q.intervals[0].s,2);assert.equal(q.intervals[0].g,2);near(q.vc,1.1/4);
 const rise=calc({},[{c:0,e:10},{c:3,e:10.15}]);assert.equal(rise.intervals[0].rise,'Hausse > 2u');assert.ok(rise.c.value<0);assert.equal(rise.vc,0);
});
test('entrées et historique',()=>{
 for(const v of ['','Infinity','5mm','0x12'])assert.ok(Number.isNaN(number(v)));
 near(number('0,05'),.05);assert.ok(validate([{c:1,e:10},{c:1,e:9}],p).errors.c1);
 assert.ok(validate([{c:0,e:10},{note:'seule'}],p).errors.e1);
 assert.ok(validateSimulation(p,{...sim,v:-.2,x:4,horizon:250}).errors.x);
 assert.deepEqual(validate([...m].reverse(),p).m.map(r=>r.c),[0,1,3]);
});
test('dates fixes : mêmes relevés, pente comparée et recalage vertical',()=>{
 const s={...sim,mode:'fixed'};
 const zero=surveillance(p,s,0), corrected=surveillance(p,s,2);
 assert.deepEqual(zero.events.map(r=>r.c),[7,11,15]);assert.deepEqual(corrected.events.map(r=>r.c),[7,11,15]);
 assert.ok(corrected.events.every(e=>e.type==='Programmé'));
 near(zero.events[0].before,.22);near(corrected.events[0].before,.22+.1/3);
 near(zero.events[0].jump,0);near(corrected.events[0].jump,4*.1/3);
 near(corrected.events[0].after,.22+.1/7);
 near(corrected.events[0].afterE,trueThickness(s,7)-p.u);
 assert.equal(corrected.segments[0].at(-1).c,corrected.segments[1][0].c);
});
test('contrôle spécial anticipé, programme préservé et arrêt sans boucle',()=>{
 const zero=surveillance(p,sim,0), adjusted=surveillance(p,sim,2);
 assert.deepEqual([zero.events[0].c,zero.events[0].type],[7,'Programmé']);
 assert.deepEqual([adjusted.events[0].c,adjusted.events[0].type],[6,'Spécial']);
 assert.deepEqual([adjusted.events[1].c,adjusted.events[1].type],[7,'Programmé']);
 assert.ok(adjusted.events.every((e,i,a)=>i===0||a[i-1].c<e.c));
 assert.ok(adjusted.stop);assert.equal(surveillance({...p,min:9.36},sim,2).events.length,0);
});
test('incertitude sans erreur fictive obligatoire, vraie indépendante',()=>{
 const fixed={...sim,mode:'fixed',noise:'alt'};const a=surveillance(p,fixed,0), b=surveillance(p,fixed,2);
 assert.deepEqual(a.events.map(e=>e.e),b.events.map(e=>e.e));assert.equal(a.events[0].err,-.05);
 const x=simulateCell(p,sim,.05,1,2), y=simulateCell(p,sim,.05,3,2);
 near(x.vc,.32);near(y.vc,.22+.1/3);near(x.e0,y.e0);
 near(trueThickness(sim,9),9.4-6*.22);
});

import {equivalentCycles,annualToShort,validateStudy,generateReadings,compareAssumptions,weightedLimit,programmedCycle,recalage} from '../public/cinemep2/engine.mjs';
const studyFixture={annual:.3,hours:8000,ratio:16/12,B:5,initial:10,min:8.41,shortGap:4,longGap:3};
const measuredFixture=[{c:0,e:10,u:.03},{c:3,e:9.55,u:.06},{c:7,e:8.60,u:.08}];
test('bascule inclusive : cycles courts, longs et intervalle mixte',()=>{
 assert.equal(equivalentCycles(2,5,5,1.5),3);
 assert.equal(equivalentCycles(5,9,5,1.5),6);
 assert.equal(equivalentCycles(4,8,5,1.5),5.5);
 assert.equal(equivalentCycles(5,5,5,1.5),0);
});
test('macro : conversion 8 760 h, poids longs, seules les épaisseurs changent',()=>{
 assert.ok(Math.abs(annualToShort(.876,8000)-.8)<1e-14);
 const v=generateReadings(studyFixture,measuredFixture);
 assert.deepEqual(v.map(({c,u})=>({c,u})),measuredFixture.map(({c,u})=>({c,u})));
 assert.equal(Number(v[0].e),10);
 assert.ok(Math.abs(Number(v[2].e)-(10-(.3*8000/8760)*(5+2*(16/12))))<1e-12);
 assert.equal(measuredFixture[2].e,8.6);
 assert.throws(()=>generateReadings({...studyFixture,annual:100},measuredFixture),/non positive/);
});
test('comparatif : mêmes bruts, somme des incertitudes propres aux extrémités, maximum',()=>{
 const copy=structuredClone(measuredFixture);
 const r=compareAssumptions(studyFixture,copy);
 assert.deepEqual(r.map(x=>[x.months,x.corrected]),[[16,false],[16,true],[20,false],[20,true]]);
 const d=2+2*(16/12);
 assert.ok(Math.abs(r[1].recent-(9.55-8.60+.06+.08)/d)<1e-12);
 assert.ok(Math.abs(r[1].historical-(10-8.60+.03+.08)/(5+2*(16/12)))<1e-12);
 assert.equal(r[1].vc,Math.max(r[1].recent,r[1].historical));
 assert.equal(r[1].governs,'Récente');
 assert.equal(r[0].e0,r[1].e0);assert.equal(r[2].e0,r[0].e0);
 assert.deepEqual(copy,measuredFixture);
});
test('incertitude nulle : résultats identiques ; majorer ne gagne pas de cycle',()=>{
 const r=compareAssumptions({...studyFixture,min:6},measuredFixture.map(v=>({...v,u:0})));
 for(const i of [0,2]){assert.equal(r[i].vc,r[i+1].vc);assert.deepEqual(r[i].result,r[i+1].result)}
 const x=compareAssumptions({...studyFixture,min:6},measuredFixture);
 for(const i of [0,2])assert.ok(x[i].result.last>=x[i+1].result.last);
});
test('relevés tous courts : la durée longue ne joue que sur la projection après bascule',()=>{
 const x=compareAssumptions({...studyFixture,B:8,min:4},measuredFixture);
 assert.equal(x[0].vc,x[2].vc);
 assert.equal(x[1].vc,x[3].vc);
 assert.ok(x[0].result.last>x[2].result.last);
});
test('projection mixte : seuil atteint exactement inclus, aucune extrapolation d’un gain',()=>{
 const x={c0:3,B:5,ratio:1.5,vc:.2,e0:10,min:9};
 assert.deepEqual(weightedLimit(x),{state:'finite',last:4});
 assert.deepEqual(weightedLimit({...x,c0:5}),{state:'finite',last:3});
 assert.deepEqual(weightedLimit({...x,min:10}),{state:'finite',last:0});
 assert.deepEqual(weightedLimit({...x,min:10.1,vc:-.1}),{state:'below',last:0});
 assert.deepEqual(weightedLimit({...x,vc:0}),{state:'flat',last:null});
 assert.deepEqual(weightedLimit({...x,vc:-.1}),{state:'flat',last:null});
 assert.deepEqual(weightedLimit({...x,vc:1e-22}),{state:'range',last:null});
});
test('saisie : ordre strict, unités valides et périodicités entières',()=>{
 const f=validateStudy({...studyFixture,hours:0,ratio:-1,shortGap:1.5,longGap:0},[{c:3,e:10,u:-.1},{c:3,e:9,u:0},{c:2,e:8,u:0}]);
 for(const k of ['hours','ratio','shortGap','longGap','u0','order'])assert.ok(f.errors[k],k);
 assert.deepEqual(validateStudy(studyFixture,measuredFixture).errors,{});
});
test('recalage : deux cadences, courbe vraie pondérée, mêmes cycles en mode programmé',()=>{
 const q={...studyFixture,B:10,min:4,shortGap:2,longGap:4};
 assert.equal(programmedCycle(7,q),9);assert.equal(programmedCycle(9,q),13);
 assert.equal(programmedCycle(10,q),14);
 assert.equal(programmedCycle(8,{...q,shortGap:8,longGap:1}),11);
 const fixed={horizon:8,mode:'fixed',noise:'zero'},x=recalage(q,measuredFixture,fixed,false),y=recalage(q,measuredFixture,fixed,true);
 assert.deepEqual(x.events.map(e=>e.c),[9,13]);
 assert.deepEqual(x.events.map(e=>[e.c,e.afterE]),y.events.map(e=>[e.c,e.afterE]));
 assert.ok(Math.abs(y.events[1].e-(measuredFixture.at(-1).e-annualToShort(q.annual,q.hours)*7))<1e-12);
});
test('contrôle spécial simulé : ajoute une mesure sans repousser le prochain programmé',()=>{
 const q={...studyFixture,annual:.04,B:0,shortGap:4,longGap:4,min:8.9,ratio:1};
 const m=[{c:0,e:10,u:.06},{c:2,e:9.7,u:.06},{c:4,e:9.5,u:.06}];
 const sim=recalage(q,m,{horizon:8,mode:'auto',noise:'zero'},true);
 assert.equal(sim.events[0].type,'Spécial');
 assert.ok(sim.events[0].c<8);
 assert.ok(sim.events.some(e=>e.c===8&&e.type==='Programmé'));
});

import {makeCinemep2Html} from '../scripts/cinemep2-offline.mjs';
test('page autonome : une seule saisie et aucune dépendance chargée via le cache',async()=>{
 const html=await makeCinemep2Html();
 assert.equal([...html.matchAll(/<button data-tab="([^"]+)"/g)].map(m=>m[1]).join(','),'params,planning,compare,months,sensitivity');
 assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+rel="stylesheet"|id="row-|id="history"/);
 assert.match(html,/<script id="cinemep2-app" type="module">/);
 assert.match(html,/function compareAssumptions/);
});

import {elapsedMonths,monthlySurveillance,simulation} from '../public/cinemep2/engine.mjs';
test('mois conventionnels : 12 avant la bascule puis 16, 18 ou 20 par cycle',()=>{
 for(const long of [16,18,20]){
  assert.equal(elapsedMonths(6,6,8,long),0);
  assert.equal(elapsedMonths(6,8,8,long),24);
  assert.equal(elapsedMonths(6,10,8,long),24+2*long);
  assert.equal(elapsedMonths(8,10,8,long),2*long);
  assert.equal(elapsedMonths(6,7,8,long),12);
 }
});
test('les trois surveillances recalculent les relevés futurs et conservent les visites saisies',()=>{
 const q={...studyFixture,B:9,shortGap:2,longGap:3,min:5,annual:.24}, m=structuredClone(measuredFixture);
 const views=monthlySurveillance(q,m,{mode:'fixed',noise:'zero',horizon:6});
 assert.deepEqual(views.map(v=>[v.longMonths,v.basculeMonths]),[[16,24],[18,24],[20,24]]);
 for(const [i,v] of views.entries()){
  assert.deepEqual(v.runs[0].events.slice(0,2).map(e=>[e.c,e.month]),[[9,24],[12,72+6*i]]);
  assert.deepEqual(v.runs[0].events.map(e=>e.month),v.runs[1].events.map(e=>e.month));
  assert.equal(v.runs[0].segments[0][0].e,m.at(-1).e-m.at(-1).u);
 }
 assert.equal(views[0].truth[1].e,views[2].truth[1].e);
 assert.ok(views[0].runs[0].events[1].trueE>views[2].runs[0].events[1].trueE);
 assert.deepEqual(m,measuredFixture);
});
test('bascule avant N : repère conservé si visible dans les relevés',()=>{
 const opts={mode:'fixed',noise:'zero',horizon:3};
 const short=monthlySurveillance({...studyFixture,B:10,annual:0},measuredFixture,opts);
 const long=monthlySurveillance({...studyFixture,B:5,annual:0},measuredFixture,opts);
 assert.deepEqual(short.map(v=>[v.basculeMonths,v.endMonths]),[[null,36],[null,36],[null,36]]);
 assert.deepEqual(long.map(v=>[v.basculeMonths,v.endMonths]),[[-32,48],[-36,54],[-40,60]]);
 assert.equal(monthlySurveillance({...studyFixture,B:7,annual:0},measuredFixture,opts)[0].basculeMonths,0);
});

test('un écart entre les mesures et la cinétique paramétrée ne décale plus le départ à N',()=>{
 const q={...studyFixture,B:5,min:7.3,annual:.04}, m=[{c:0,e:10,u:.05},{c:3,e:9.2,u:.05},{c:6,e:8.2,u:.05}];
 const fixed={horizon:6,mode:'fixed',noise:'zero'},n=m.at(-1);
 const models=monthlySurveillance(q,m,fixed);
 for(const v of models){
  assert.equal(v.truth[0].e,n.e);
  assert.equal(v.runs[1].segments[0][0].e,n.e-n.u);
  assert.ok(v.runs[1].events[0].e<n.e);
  assert.ok(v.runs[1].events[0].e>8);
 }
 assert.deepEqual(models.map(v=>v.month(0)),[-76,-78,-80]);
 assert.deepEqual(models.map(v=>v.month(3)),[-40,-42,-44]);
 assert.equal(elapsedMonths(6,5,5,18),-18);
});

test('chaque ratio garde ses vitesses et son cycle fractionnaire au seuil',()=>{
 const q={...studyFixture,B:8,min:5,annual:.24},opts={mode:'fixed',noise:'zero',horizon:1};
 const models=monthlySurveillance(q,measuredFixture,opts);
 const n=measuredFixture.at(-1),delta=(n.e-q.min)/annualToShort(q.annual,q.hours);
 for(const v of models){
  assert.ok(Math.abs(v.end-(q.B+(delta-1)*12/v.longMonths))<1e-10);
  assert.ok(Math.abs(v.endMonths-delta*12)<1e-10);
  assert.equal(v.truth.at(-1).e,q.min);
  assert.equal(v.truth.at(-1).threshold,true);
  assert.ok(v.runs[0].events.length>1);
  assert.equal(v.runs[0].segments.at(-1).at(-1).c,v.end);
  assert.ok(v.runs[0].events.every(e=>Number.isSafeInteger(e.c)&&e.c<=v.end));
 }
 assert.equal(models[0].runs[0].startRate,models[2].runs[0].startRate);
 assert.ok(models[0].runs[0].longRate<models[2].runs[0].longRate);
 const after=monthlySurveillance({...q,B:5},measuredFixture,opts);
 assert.ok(after[0].runs[0].startRate>after[2].runs[0].startRate);
 assert.ok(after[0].runs[0].longRate<after[2].runs[0].longRate);
 assert.deepEqual(monthlySurveillance({...q,B:5,ratio:2},measuredFixture,opts).map(v=>v.end),after.map(v=>v.end));
});

test('fin avant la bascule, seuil déjà atteint, pente nulle et horizon très long',()=>{
 const q={...studyFixture,B:14,annual:.876,hours:8000,min:8.2},n=measuredFixture.at(-1);
 const opts={mode:'fixed',noise:'zero',horizon:3};
 assert.equal(simulation(q,measuredFixture,opts).end,7.5);
 assert.equal(simulation(q,measuredFixture,opts).runs[0].events.length,0);
 assert.equal(simulation({...q,min:n.e},measuredFixture,opts).truth[0].threshold,true);
 assert.equal(simulation({...q,min:n.e+.01},measuredFixture,opts).state,'below');
 assert.equal(simulation({...q,annual:0},measuredFixture,opts).end,n.c+3);
 const long=simulation({...q,annual:.0001},measuredFixture,opts);
 assert.equal(long.truth.at(-1).e,q.min);
 assert.ok(long.end>1000);
 assert.ok(long.runs[0].events.length<=401);
 assert.match(long.runs[0].stop,/401 contrôles/);
});

import {wholeCycleTicks} from '../public/cinemep2/engine.mjs';
test('graduations entières sur l’axe des cycles, même lorsque le seuil est fractionnaire',()=>{
 assert.deepEqual(wholeCycleTicks(0,18),[0,4,8,12,16]);
 assert.deepEqual(wholeCycleTicks(5,7),[5,6,7]);
 const wide=wholeCycleTicks(12345678,12345701);
 assert.ok(wide.every(c=>Number.isSafeInteger(c)&&c>=12345678&&c<=12345701));
 assert.ok(wide.length>=2&&wide.length<=6);
});

import {durationSensitivity} from '../public/cinemep2/engine.mjs';
test('un plan de 2 cycles de 16 mois finit 8 mois plus tard si les cycles font 20 mois',()=>{
 const q={B:0,min:6,annual:.6,hours:8760};
 const m=[{c:0,e:9.2,u:0},{c:1,e:8.4,u:0},{c:2,e:7.6,u:0}];
 const sim=durationSensitivity(q,m,{historicalMonths:16});
 const r=sim.rows.find(r=>r.assumed===16&&!r.corrected);
 assert.ok(Math.abs(sim.deadline-32)<1e-10);
 assert.equal(r.cycles,2);assert.equal(r.planned,32);
 assert.deepEqual(r.cells.map(c=>c.actualMonths),[32,36,40]);
 const c=r.cells.at(-1);
 assert.equal(c.delay,8);assert.ok(Math.abs(c.vsThreshold-8)<1e-10);
 assert.ok(Math.abs(c.margin-(-.4))<1e-10);assert.equal(c.status,'non-conservatif');
 assert.equal(sim.rows[2].cells[0].status,'dans-le-seuil');
 const longerPast=durationSensitivity(q,m,{historicalMonths:20});
 assert.ok(longerPast.rows[0].model.vc>longerPast.rows[2].model.vc);
});
test('les cas pénalisants se mesurent en cycles entiers non retenus, pas par l’arrondi seul',()=>{
 const q={B:0,min:6,annual:.3,hours:8760};
 const m=[{c:0,e:9.2,u:.12},{c:1,e:8.4,u:.12},{c:2,e:7.6,u:.12}];
 const sim=durationSensitivity(q,m);
 assert.ok(sim.rows[0].cells[0].spare>0);
 assert.equal(sim.rows[0].cells[0].status,'penalisant');
 assert.equal(durationSensitivity({...q,annual:0},m).deadline,null);
 assert.equal(m[0].e,9.2);
});
