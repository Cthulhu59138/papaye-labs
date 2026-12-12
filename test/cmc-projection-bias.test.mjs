import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
const html = readFileSync(new URL('../public/CMC/index.html', import.meta.url), 'utf8');
const read = id => html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1];
const v = runInNewContext(read('cmc-engine') + read('cmc-projection-bias') + '\ncreateProjectionBias(CMC)');
const s = {
    periods: [2,4,6,8,10], depths: [2,4,8,16,40], pastShort: false, recent:14, older:16,
    future:20, nominal:16, rate:.3, sigma:0, u:.25, points:1, correlation:0, draws:1000, seed:20261212,
};
const near = (a,b,tol=1e-8) => assert(Math.abs(a-b) < tol, a + ' ≉ ' + b);
test('the 56-to-80 witness and two calculation rules are independently reproduced', () => {
    v.validate(s);
    const r = v.computeRow(s, 4);
    assert.deepEqual([r.realRecent,r.trueMonths,r.projectedMonths],[56,80,64]);
    assert.equal(r.cells[1],null);
    assert.equal(r.cells[0],r.cells[2]);
    for (const [i,pct] of [30,20,5,-60/7].entries()) near(r.cells[0].arms[i].pct,pct);
    near(r.cells[3].arms[0].pct,25);
    near(r.cells[4].arms[0].pct,22.5);
});
test('future truth does not feed the fitted slope or the projected loss', () => {
    const a = v.computeRow(s,4), b = v.computeRow({...s,future:14},4);
    assert.notEqual(a.truth,b.truth);
    for (let i=0;i<4;i++) near(a.cells[3].arms[i].loss,b.cells[3].arms[i].loss);
});
test('with a 12-month historical regime or matching denominators, both bases match', () => {
    for (const opts of [{pastShort:true},{recent:16,older:16}]) {
        const r = v.computeRow({...s,...opts,sigma:.125},4);
        for (const c of r.cells.filter(Boolean)) {
            near(c.arms[0].pct,c.arms[1].pct);
            near(c.arms[2].pct,c.arms[3].pct);
        }
    }
});
test('identical paired points mitigate signed deficit under independent noise; fully correlated mesh gives no gain', () => {
    const noisy = {...s,sigma:.125,u:0};
    const a = v.computeRow(noisy,4), m = v.computeRow({...noisy,points:15},4);
    assert.deepEqual(a,v.computeRow(noisy,4));
    for (let i=0;i<4;i++) assert(a.cells[3].arms[i].pct > m.cells[3].arms[i].pct);
    const c = v.computeRow({...noisy,correlation:1},4);
    const d = v.computeRow({...noisy,correlation:1,points:15},4);
    assert.deepEqual(c,d);
    for (const z of m.cells.filter(Boolean)) {
        near(z.arms[0].pct,z.arms[2].pct);
        near(z.arms[1].pct,z.arms[3].pct);
    }
});
test('analytical means match the prior one-point A maps with noisy readings', () => {
    const r = v.computeRow({...s,sigma:.125,draws:50000},4);
    near(r.cells[3].arms[0].pct,23.817,.4);
    near(r.cells[3].arms[1].pct,16.507,.4);
    near(r.cells[4].arms[0].pct,21.759,.4);
});
test('the validation rejects out-of-range points, invalid ages and oversized runs', () => {
    assert.throws(() => v.validate({...s,points:33}),/Vérifie/);
    assert.throws(() => v.validate({...s,periods:[1.5]}),/Vérifie/);
    assert.throws(() => v.validate({...s,depths:Array.from({length:12},(_,i)=>10+i),points:32,draws:50000,sigma:.125}),/trop lourde/);
});

test('the absolute study recomputes at the entered rate: the 2u adjustment does not scale with rate', () => {
    const base = v.computeRow(s,4).cells[0].arms;
    const half = v.computeRow({...s,rate:.15,referenceRate:s.rate},4).cells[0].arms;
    near(base[0].mm,.6);
    near(half[0].mm,.3);
    near(base[2].mm,.1);
    near(half[2].mm,-.2);
});
