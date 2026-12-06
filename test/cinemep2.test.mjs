import {test} from 'node:test';
import assert from 'node:assert/strict';
import {number,validate,model,project,limit,comparison,simulate} from '../public/cinemep2/engine.mjs';
const m=[{c:0,e:10},{c:1,e:9.85},{c:3,e:9.4}];
const p={B:5,Lh:16,L:16,u:.05,k:2,a:.5,min:8.41,method:'span'};
const calc=(p2={},ms=m)=>model(ms,{...p,...p2});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8, x+' ≠ '+y);
test('jeu de recette : 6 sous enveloppe, 7 scénario cycles et écart relatif',()=>{
 const q=calc(),r=project(q,4);
 near(q.vt,.7/24000);near(q.vc,.7/3);near(q.e0,9.35);
 near(r.e.cycles,8.4166666667);near(r.e.env,8.2611111111);
 assert.deepEqual(limit(q),{state:'finite',last:3,first:4});
 assert.equal(limit(q,'cycles').last,4);
 const c=comparison(q,16,4).temps;near(c.delta,.1555555556); near(c.pct,16.6666666667);
});
test('k, durée future, α, égalité au seuil et dernier relevé minoré',()=>{
 for(const [k,L,last] of [[0,16,4],[0,20,3],[1,16,3]]){
  const q=calc({k,L});near(q.e0,9.35);assert.equal(limit(q).last,last);
 }
 assert.equal(limit(calc({a:0}),'mixte').last,4);
 assert.equal(limit(calc({a:1}),'mixte').last,3);
 assert.equal(limit(calc({k:0,L:12,min:8.55})).last,4);
 assert.equal(limit(calc({min:9.35})).last,0);
 assert.equal(limit(calc({min:9.36})).state,'below');
});
test('méthodes alternatives et correction de régression à deux points',()=>{
 for(const [method,v] of [['max',.275],['mean',.2625],['median',.2625],['fit',.2392857143]]){
  const q=calc({method});near(q.vc,v);near(q.vt,q.vc/8000);
 }
 const ms=[{c:0,e:10},{c:3,e:9.4}];
 near(calc({method:'fit'},ms).vc,calc({},ms).vc);
 assert.equal(calc({method:'max'}).c.governs,1);
});
test('simulation et indépendance de la durée projetée',()=>{
 const q=calc();for(const [x,v,last] of [[1,.3,2],[3,.2333333333,3]]){const s=simulate(q,.05,x,.20);near(s.vc,v);assert.equal(limit(s).last,last)}
 near(calc({L:20}).vt,q.vt);near(comparison(q,20,1).temps.delta,0);
});
test('bascule historique, écart négatif et zéro',()=>{
 const q=calc({B:12},[{c:10,e:10},{c:14,e:9}]);
 assert.equal(q.b,0);assert.equal(q.intervals[0].s,2);assert.equal(q.intervals[0].g,2);near(q.intervals[0].h,37333.3333333333);
 const a=calc({B:3,Lh:20,k:0},[{c:3,e:10},{c:5,e:9.4}]);
 const c=comparison(a,16);near(c.temps.delta,-.06);near(c.temps.pct,-20);near(c.env.delta,0);
 const z=calc({u:0,min:9},[{c:0,e:10},{c:3,e:10}]);
 assert.equal(limit(z).state,'flat');assert.equal(comparison(z,16).temps.pct,null);
 const rise=calc({u:.05,k:2},[{c:0,e:10},{c:3,e:10.15}]);
 assert.equal(rise.intervals[0].rise,'Hausse > 2u');assert.ok(rise.c.value<0);assert.equal(rise.vc,0);
});
test('validation explicite, décimales françaises et tri',()=>{
 for(const v of ['','Infinity','5mm','0x12'])assert.ok(Number.isNaN(number(v)));
 near(number('0,05'),.05);
 assert.ok(validate([{c:1,e:10},{c:1,e:9}],p).errors.c1);
 assert.ok(validate([{c:0,e:10},{note:'seule'}],p).errors.e1);
 assert.ok(validate(m,{...p,B:1,Lh:''}).errors.Lh);
 assert.ok(validate(m,{...p,u:-1,L:11,min:0,a:2,k:3}).errors.L);
 const q=validate([...m].reverse(),p);assert.deepEqual(q.errors,{});assert.deepEqual(q.m.map(r=>r.c),[0,1,3]);
});
test('horizons étendus et tolérance de seuil',()=>{
 const q=calc({min:8.5}); const lo=limit(q);assert.ok(project(q,lo.last).margin>=-1e-9);assert.ok(project(q,lo.first).margin< -1e-9);
 const far=calc({u:0,k:0,min:9},[{c:0,e:10},{c:1,e:9.999999}]);const n=limit(far);assert.ok(n.last>100000&&n.first===n.last+1);
});
