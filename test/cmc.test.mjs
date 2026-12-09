import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/CMC/index.html', import.meta.url), 'utf8');
const sandbox = { module: { exports: {} } };
runInNewContext(html.match(/<script id="cmc-engine">([\s\S]*?)<\/script>/)[1], sandbox);
const CMC = sandbox.module.exports;
const array = values => Array.from(values);
const app = () => ({
    rates: [.10, .145], margins: [.7, 1], scenario: CMC.preset('long20'),
    window: { type: 'cycles', value: 12 }, threshold: 6, seed: 20261208,
    specials: true, u: .25, sigma: .125, noiseLaw: 'normal',
    mesh: { additional: [], correlation: 0 },
});

test('S1–S7 reproduce the 30 calendar durations and nominal phases', () => {
    const short = [12, 11, 13, 12, 12, 11, 13, 12, 12, 12];
    const long = [16, 15, 17, 16, 16, 15, 17, 16, 16, 16];
    const cases = [
        ['s1', short, short, 30], ['s2', long, long, 0],
        ['s3', [12, 12, 16, 15, 17, 16, 16, 15, 17, 16], long, 2],
        ['s4', [12, 11, 13, 12, 16, 15, 17, 16, 16, 16], long, 4],
        ['s5', [12, 11, 13, 12, 12, 16, 15, 17, 16, 16], long, 5],
        ['s6', [12, 11, 13, 12, 12, 12, 16, 15, 17, 16], long, 6],
        ['s7', [12, 11, 13, 12, 12, 11, 13, 12, 16, 16], long, 8],
    ];
    for (const [key, head, tail, transition] of cases) {
        const c = CMC.calendar({ ...app(), scenario: CMC.preset(key), window: { type: 'cycles', value: 40 } });
        const durations = (dates, count) => array(dates).slice(1, count + 1).map((t, i) => t - dates[i]);
        assert.deepEqual(durations(c.actual, 40), [...head, ...tail, ...tail, ...tail], key);
        assert.deepEqual(durations(c.nominal, 30), Array.from({ length: 30 }, (_, i) => i < transition ? 12 : 16), key);
    }
});

for (const points of [1, 3]) {
    test('replay and ranking reproduce the counted histories at ' + points + ' points', () => {
        const config = app();
        if (points > 1) {
            config.noiseLaw = 'uniform';
            config.mesh = { additional: [{ offset: -.08, factor: .92 }, { offset: .12, factor: 1.15 }], correlation: .5 };
        }
        const calendar = CMC.calendar(config);
        const index = 1, count = 350;
        const summary = CMC.batch(config, calendar, Uint32Array.of(index), 0, count).out;
        const rank = CMC.rankHistories(config, calendar, index, count);
        for (let arm = 0; arm < 2; arm++) {
            const { order, end, stop } = rank[arm];
            assert.equal(new Set(order).size, count);
            const aggregate = [0, 0, 0, 0];
            for (let i = 0; i < count; i++) {
                const trial = order[i];
                const one = CMC.replay(config, calendar, index, trial, arm);
                assert.equal(one.stop, stop[trial]);
                assert.equal(one.end, end[trial]);
                assert.equal(one.visits[0].values.length, points);
                if (i > 0) {
                    const last = order[i - 1];
                    assert.ok(Number(stop[last] === CMC.STOP.CROSSING) > Number(stop[trial] === CMC.STOP.CROSSING)
                        || (Number(stop[last] === CMC.STOP.CROSSING) === Number(stop[trial] === CMC.STOP.CROSSING)
                            && (end[last] > end[trial] || (end[last] === end[trial] && last < trial))));
                }
                for (const [j, d] of one.decisions.entries()) {
                    const initial = one.visits[0], previous = one.visits[j + 1], current = one.visits[j + 2];
                    const slopes = current.values.map((raw, p) => [
                        (initial.values[p] - raw + arm * (2 * config.u)) * 12 / (d.time - initial.time),
                        (previous.values[p] - raw + arm * (2 * config.u)) * 12 / (d.time - previous.time),
                    ]);
                    const driver = slopes[d.driver];
                    assert.equal(d.slope, Math.max(...slopes.flat()));
                    assert.equal(d.slope, driver[d.source === 'history' ? 0 : 1]);
                    assert.equal(d.start, Math.min(...current.values) - config.u);
                }
                if (one.stop === CMC.STOP.CROSSING) aggregate[0]++;
                if (one.stop === CMC.STOP.REFUSAL) {
                    aggregate[1]++;
                    aggregate[2] += one.loss;
                    aggregate[3] += one.boundedLoss;
                }
            }
            assert.deepEqual(aggregate, array(summary).slice(4 * arm, 4 * (arm + 1)));
        }
        const a = CMC.replay(config, calendar, index, 100, 0);
        const b = CMC.replay(config, calendar, index, 100, 1);
        assert.deepEqual(a.visits.slice(0, 3), b.visits.slice(0, 3));
    });
}
