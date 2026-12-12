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

const dark = {...s,sequence:{mode:'dark',min:14,max:20}};
const rolling = {...s,sequence:{mode:'rolling',min:14,max:20}};
test('dark timeline preserves the older interval and switches min to max at N', () => {
    v.validate(dark);
    const r = v.computeRow(dark,4);
    assert.deepEqual([r.cells[0].realRecent,r.cells[0].trueMonths,r.cells[3].realMonths],[56,80,120]);
    near(r.cells[0].arms[0].mm,.6);
    near(r.cells[3].arms[0].mm,.5);
});
test('rolling calendar keeps 48 months over every triple, across both control boundaries', () => {
    v.validate(rolling);
    for (const y of [2,3,4,5,6,7,10]) for (const d of [y,y+1,y+4,40]) {
        const c = v.resolveSequence(rolling,y,d);
        const real = Array.from({length:d+y},(_,i) => c.motif[((i-d)%3+3)%3]);
        for (let i=0;i<real.length-2;i++) {
            assert.equal(real.slice(i,i+3).reduce((a,b)=>a+b),48);
        }
        assert.ok(real.every(t=>t>=14 && t<=20));
        const sum = a => a.reduce((x,z)=>x+z,0);
        assert.equal(sum(real.slice(0,d)),c.reference);
        assert.equal(sum(real.slice(d-y,d)),c.recent);
        assert.equal(sum(real.slice(d)),c.future);
    }
});
test('rolling calendar maximizes the deterministic A nominal deficit across all eligible calendars', () => {
    const score = (a,y,d) => {
        const sum = t => t.reduce((x,z)=>x+z,0);
        return sum(a.slice(d)) - Math.max(sum(a.slice(d-y,d)),sum(a.slice(0,d))*y/d);
    };
    for (const [y,d] of [[1,1],[2,4],[4,4],[4,9],[6,6]]) {
        // Independently enumerate as variable-length sequences, rejecting each failing window.
        let expected = -Infinity;
        function visit(a) {
            if (a.length === d+y) { expected = Math.max(expected,score(a,y,d)); return; }
            for (let t=14;t<=20;t++) {
                if (a.length>=2 && a.at(-1)+a.at(-2)+t !== 48) continue;
                visit([...a,t]);
            }
        }
        visit([]);
        const r = v.computeRow({...rolling,depths:[d]},y), c = r.cells[1];
        near(c.arms[0].mm,expected*.3/12);
        near(c.arms[1].mm,(c.trueMonths-r.projectedMonths)*.3/12);
    }
});
test('multiples of three have no calendar bias at a 16 month nominal when both intervals align', () => {
    const c = v.computeRow({...rolling,depths:[12]},6).cells[1];
    near(c.arms[0].mm,0);
    near(c.arms[1].mm,0);
    assert.throws(()=>v.validate({...rolling,sequence:{mode:'rolling',min:17,max:20}}),/16 mois/);
    assert.throws(()=>v.validate({...rolling,sequence:{mode:'rolling',min:14.5,max:20}}),/bornes entières/);
});

test('kinetic and projection maps retain distinct denominators and deltas compare paired estimates', () => {
    const r = v.computeRow(s,4), c = r.cells[0];
    near(v.mapValue(c,s.rate,'kinetic',0),12.5);
    near(v.mapValue(c,s.rate,'kinetic',1),0);
    near(v.mapValue(c,s.rate,'projection',0),30);
    near(v.mapValue(c,s.rate,'projection',1),20);
    near(v.mapValue(c,s.rate,'kinetic',4),-12.5);
    near(v.mapValue(c,s.rate,'projection',4),-10);
    near(v.mapValue(c,s.rate,'lossMm',4),-.2);
    near(v.mapValue(c,s.rate,'lossMm',5),c.arms[2].loss-c.arms[3].loss);
    const match = v.computeRow({...s,recent:16,older:16},4).cells[3];
    for (const m of ['kinetic','projection','lossMm']) {
        for (const a of [4,5]) near(v.mapValue(match,s.rate,m,a),0);
    }
});
