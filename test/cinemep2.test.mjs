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
