import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/CMC/index.html', import.meta.url), 'utf8');
const read = id => html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1];
const { CMC, v } = runInNewContext(read('cmc-engine') + read('cmc-variability') + '\n({ CMC, v: createVariability(CMC) })');
const plain = value => JSON.parse(JSON.stringify(value));
const defaults = {
    kind: 'transition', horizon: 9, delay: 3, min: 16, max: 20, step: 2, nominal: 16, current: 20,
    shortPeriod: 4, longPeriod: 4, rule: 'apply', specials: true, rate: .18, margin: 1.1,
    points: 4, draws: 256, sigma: .125, u: .25, correlation: 0, seed: 20261208, cap: 1024,
};

test('variability enumerates ordered combinations with both endpoints and a fixed short prefix', () => {
    assert.deepEqual(plain(v.levels(16.5, 20, 2)), [16.5, 18.5, 20]);
    const p = v.plan(defaults);
    assert.equal(p.possible, 729n);
    assert.equal(p.exhaustive, true);
    const orders = v.sequences(p, defaults.seed);
    assert.equal(new Set(orders.map(order => order.join(','))).size, 729);
    assert(orders.every(order => order.slice(0, 3).every(m => m === 12)));
    assert.equal(v.plan({ ...defaults, min: 16, max: 16 }).total, 1);
    assert.deepEqual(plain(v.sequences(v.plan({ ...defaults, kind: 'short', horizon: 4 }), 0)), [[12,12,12,12]]);
    assert.throws(() => v.plan({ ...defaults, delay: 9 }), /au moins un cycle long/);
});

test('the partial design is reproducible and includes fixed extremes plus both directions', () => {
    const p = v.plan({ ...defaults, kind: 'long', horizon: 60, step: 1, cap: 80 });
    assert.equal(p.possible, 5n ** 60n);
    assert.equal(p.exhaustive, false);
    const a = v.sequences(p, 0), b = v.sequences(p, 0);
    assert.equal(a.length, 80);
    assert.equal(new Set(a.map(x => x.join('/'))).size, 80);
    assert.deepEqual(a, b);
    assert(a.some(x => x.every(d => d === 16)));
    assert(a.some(x => x.every(d => d === 20)));
    assert(a.some(x => x.join() === Array.from({length:60}, (_,i) => i % 2 ? 16 : 20).join()));
});

test('the same durations in reverse move inspections without changing nominal projection or measurement history at N', () => {
    const s = { ...defaults, margin: .81, sigma: 0, u: 0, specials: false };
    const a = [12,12,12,16,16,16,20,20,20];
    const b = [12,12,12,20,20,20,16,16,16];
    const c1 = v.calendarFor(s, a), c2 = v.calendarFor(s, b);
    assert.deepEqual(plain(c1.cal.history), [-240,-48]);
    assert.deepEqual(c1.cal.history, c2.cal.history);
    assert.deepEqual(plain(c1.cal.projectionDates.slice(0,10)), plain(c2.cal.projectionDates.slice(0,10)));
    assert.equal(c1.cal.actual[4],52);
    assert.equal(c2.cal.actual[4],56);
    const r1 = v.compare(s, a), r2 = v.compare(s, b);
    assert.equal(r1.total, r2.total);
    assert.equal(r1.key,r2.key);
    assert.equal(r1.threshold, r2.threshold);
    assert.deepEqual(r1, v.compare(s,a));
    assert.notEqual(r1.a, r2.a);
    assert.deepEqual(plain(r1.controls), [{ cycle: 24, month: 52 }, { cycle: 28, month: 124 }]);
});

test('pure longs use the long cadence before N; a short horizon distinguishes nonexposure from zero observed', () => {
    const s = { ...defaults, kind:'long', horizon: 3, longPeriod: 3, shortPeriod: 4, margin: 3 };
    const { cal, previous } = v.calendarFor(s,[20,18,16]);
    assert.equal(previous,18);
    assert.deepEqual(plain(cal.history),[-320,-32]);
    assert.deepEqual(plain(cal.actual.slice(0,4)),[0,20,38,54]);
    const r = v.compare(s,[20,18,16]);
    assert.equal(r.exposed,false);
    assert.equal(r.a,0);
    assert(v.wilson(0,2000)[1] > 0);
});

test('equal-period mixed schedules preserve nominal controls and special settings exactly', () => {
    const s = {...defaults, shortPeriod: 5, longPeriod: 3, delay: 1, horizon: 4, specials: false };
    const a = v.calendarFor(s,[12,20,16,18]), b = v.calendarFor({...s, rule:'finish'},[12,20,16,18]);
    assert.equal(a.config.scenario.first, 3);
    assert.equal(b.config.scenario.first, 5);
    assert.equal(a.config.specials, false);
    assert.equal(a.cal.nominal[3], 44);
});

test('depth sweep changes the initial observation only, not N−1, projection or future checks', () => {
    const sequence = [12,12,12,16,16,16,20,20,20];
    const s = { ...defaults, rate: .4, margin: 4.133, draws: 2000 };
    assert.deepEqual(plain(v.historyDepths(s)), {depths:[5,9,13,16,20], recent:4, first:5});
    assert.throws(() => v.historyDepths(s,[4,20]), /entre 5 et 20/);
    const shallow = v.calendarFor({...s, depth:5}, sequence);
    const deep = v.calendarFor({...s, depth:20}, sequence);
    assert.deepEqual(plain(shallow.cal.history),[-60,-48]);
    assert.deepEqual(plain(deep.cal.history),[-240,-48]);
    assert.equal(shallow.initial,15);
    assert.equal(deep.initial,0);
    assert.equal(shallow.previous,16);
    assert.equal(deep.previous,16);
    assert.deepEqual(plain(shallow.cal.actual),plain(deep.cal.actual));
    assert.deepEqual(plain(shallow.cal.projectionDates),plain(deep.cal.projectionDates));
    assert.deepEqual(plain(shallow.cal.targets),plain(deep.cal.targets));
    const a = v.compare({...s, depth:5},sequence), b = v.compare({...s,depth:20},sequence);
    assert.deepEqual(plain(b),plain(v.compare(s,sequence)));
    assert.equal(a.threshold,b.threshold);
    assert.equal(a.total,b.total);
    assert.notEqual(a.a,b.a);
    assert.equal(b.a,63);
});

test('same-lot chart profiles preserve the transition prefix and each duration multiplicity', () => {
    const base = [12,12,12,16,18,16,20,16,20];
    const variants = v.profiles(defaults, base);
    const keys = variants.map(p=>p.sequence.join('/'));
    assert.equal(new Set(keys).size,keys.length);
    assert(variants.some(p=>p.name==='Ordre inverse'));
    for (const {sequence} of variants) {
        assert.deepEqual(plain(sequence.slice(0,3)),[12,12,12]);
        assert.deepEqual(plain(sequence.slice(3).sort((a,b)=>a-b)),[16,16,16,18,20,20]);
    }
    assert.equal(v.profiles(defaults).length,7);
    assert.equal(v.profiles({...defaults,kind:'short'}).length,1);
});

test('wide design includes more than 4096 unique, reproducible orders and maintains the relative transition', () => {
    const s = { ...defaults, horizon:20, min:14, max:20, step:1, cap:5000 };
    const p = v.plan(s), a = v.wideOrders(p, s.seed);
    assert.equal(p.possible, 7n ** 17n);
    assert.equal(a.length,5000);
    assert.equal(new Set(a.map(x=>x.join('/'))).size,5000);
    assert(a.every(x=>x.length===20 && x.slice(0,3).every(m=>m===12) && x.slice(3).every(m=>m>=14 && m<=20)));
    assert.deepEqual(a, v.wideOrders(p,s.seed));
});

test('same safe prefix gives exact counts while actual controls after threshold still differ', () => {
    const s = { ...defaults, horizon:10, current:10, rate:.2, margin:1.99, nominal:10 };
    const a = [12,12,12,15,16,14,20,20,20,14];
    const b = [12,12,12,15,16,14,20,19,14,16];
    const cache = new Map();
    const r1 = v.compare(s,a,17,cache), r2 = v.compare(s,b,17,cache);
    assert.equal(cache.size,1); // last end before the threshold is C17, at month 101
    for(const k of ['a','b','ar','br']) assert.equal(r1[k],r2[k]);
    assert.deepEqual(r2,v.compare(s,b,17));
    assert.notEqual(r1.gap,r2.gap);
    assert.notEqual(r1.controls.at(-1).month,r2.controls.at(-1).month);
    assert.deepEqual(r1,v.compare(s,a,17));
});

test('adaptive finalists independently reserve cases near the threshold and exclude non-exposure', () => {
    const rows = Array.from({length:40},(_,i)=>({ a:i, b:40-i, exposed:i!==39, controls:[{ month:i }], gap:i/2, total:120+i }));
    const chosen = Array.from(v.chooseConfirm(rows,12));
    assert.equal(chosen.length,12);
    assert.equal(new Set(chosen).size,12);
    assert(chosen.includes(38) && chosen.includes(0));
    assert(!chosen.includes(39));
    assert.deepEqual(chosen,Array.from(v.chooseConfirm(rows,12)));
    assert.equal(v.chooseConfirm(rows.map(r=>({...r,exposed:false})),12).length,0);
});
