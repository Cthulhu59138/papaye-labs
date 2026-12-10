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

const nominalHistory = { olderShort: 2, olderLong: 1, recentShort: 1, recentLong: 2 };

function recalculationCase(period, shortCycles) {
    const config = app();
    const history = CMC.historyFromCycles({ initial: 0, previous: 12 - period, current: 12 });
    return {
        ...config, rates: [.1], margins: [.7], seed: 20261210,
        scenario: { first: period, period, history: history.history },
        window: { type: 'cycles', value: period }, recalculation: { shortCycles }, nominalHistory: history.nominalHistory,
    };
}

test('a late switch keeps the justified rank and checks it against the longer realized interval', () => {
    const config = { ...recalculationCase(6, 1), sigma: 0, u: 0 };
    config.mesh.additional = [{ offset: -.025, factor: .5 }, { offset: .15, factor: 1.1 }];
    const cal = CMC.calendar(config);
    assert.deepEqual(array(cal.actual), [0, 12, 28, 44, 60, 76, 92]);
    assert.deepEqual(array(cal.slopeHistory), [-9, -4.5]);
    const ids = Uint32Array.of(0);
    const withSpecials = CMC.recalculationBatch(config, cal, ids, 0, 20);
    assert.deepEqual(array(withSpecials.out), [0, 0, 20, 0, 0, 0, 20, 0]);
    assert.deepEqual(array(withSpecials.nominalOut), [20, 0, 0, 0, 20, 0, 0, 0]);
    const programmedOnly = CMC.recalculationBatch({ ...config, specials: false }, cal, ids, 0, 20);
    assert.deepEqual(array(programmedOnly.out), [0, 20, 20, 0, 0, 20, 20, 0]);
    assert.deepEqual(programmedOnly.nominalOut, withSpecials.nominalOut);
});

test('the recalculation mode handles immediate and late transition dates and reproducible paired batches', () => {
    for (const [period, shortCycles, duration] of [[1, 0, 16], [2, 1, 28], [4, 3, 52], [6, 1, 92]]) {
        const config = recalculationCase(period, shortCycles);
        config.rates = [.1475];
        config.margins = [duration * config.rates[0] / 12 - .001, 2];
        const cal = CMC.calendar(config);
        assert.equal(cal.actual.at(-1), duration);
        const ids = Uint32Array.of(0, 1);
        const total = CMC.recalculationBatch(config, cal, ids, 0, 1000);
        const head = CMC.recalculationBatch(config, cal, ids, 0, 400);
        const tail = CMC.recalculationBatch(config, cal, ids, 400, 600);
        assert.deepEqual(array(total.exposed), [1, 0]);
        for (const field of ['out', 'nominalOut']) {
            assert.deepEqual(array(total[field]), array(head[field]).map((count, i) => count + tail[field][i]));
        }
        for (const offset of [0, CMC.METRICS]) {
            assert.ok(total.out[offset] <= total.nominalOut[offset]);
            assert.ok(total.nominalOut[offset] > 0);
            assert.equal(total.out[CMC.CELL_STRIDE + offset], 0);
            assert.equal(total.nominalOut[CMC.CELL_STRIDE + offset], 0);
        }
    }
});

test('a replay extends the last projection to the programmed control after a crossing at a special control', () => {
    const config = { ...app(), rates: [.15], margins: [.23], sigma: 0, u: 0 };
    for (const additional of [[], [{ offset: 0, factor: 1 }, { offset: 0, factor: 1 }]]) {
        config.mesh.additional = additional;
        const cal = CMC.calendar(config);
        const trace = CMC.replay(config, cal, 0, 0, 0);
        assert.equal(trace.stop, CMC.STOP.CROSSING);
        assert.equal(trace.end, 20);
        assert.ok(trace.truth.trueTime < trace.end);
        assert.equal(trace.programmedEnd, 60);
        assert.equal(trace.decisions.length, 1);
        assert.equal(trace.decisions[0].special, true);
        assert.equal(trace.visits.at(-1).time, 0);
        assert.deepEqual(array(trace.continuation.map(([time]) => time)), [20, 40, 60]);
        assert.equal(trace.continuation[0], trace.decisions[0].projection.at(-1));
        assert.ok(Math.abs(trace.continuation.at(-1)[1] - (6.23 - .15 * 48 / 12)) < 1e-10);
    }
});

test('planification uses a single cycle cadence anchored on the initial reading', () => {
    assert.deepEqual({ ...CMC.controlPlan(0, 8, 6) }, { previous: 6, next: 12 });
    assert.deepEqual({ ...CMC.controlPlan(0, 12, 6) }, { previous: 6, next: 18 });
    assert.deepEqual({ ...CMC.controlPlan(2, 8, 6) }, { previous: 2, next: 14 });
    assert.deepEqual({ ...CMC.controlPlan(2, 6, 6) }, { previous: 2, next: 8 });
    assert.deepEqual({ ...CMC.controlPlan(0, 1, 4, { transition: 2, after: 3 }) }, { previous: 0, next: 4 });
    assert.deepEqual({ ...CMC.controlPlan(0, 1, 4, { transition: 2, after: 3, rule: 'apply' }) }, { previous: 0, next: 3 });
    assert.deepEqual({ ...CMC.controlPlan(0, 5, 4, { transition: 2, after: 3 }) }, { previous: 4, next: 7 });
    assert.throws(() => CMC.controlPlan(4, 4, 6), /postérieur/);
});

test('four short cycles change to three long cycles with both transition rules', () => {
    const finish = { transition: 10, after: 3 };
    const apply = { ...finish, rule: 'apply' };
    assert.deepEqual({ ...CMC.controlPlan(0, 7, 4, finish) }, { previous: 4, next: 8 });
    assert.deepEqual({ ...CMC.controlPlan(0, 8, 4, finish) }, { previous: 4, next: 12 });
    assert.deepEqual({ ...CMC.controlPlan(0, 8, 4, apply) }, { previous: 4, next: 11 });
    assert.deepEqual({ ...CMC.controlPlan(0, 12, 4, finish) }, { previous: 8, next: 15 });
    assert.deepEqual({ ...CMC.controlPlan(0, 12, 4, apply) }, { previous: 11, next: 14 });
    assert.deepEqual({ ...CMC.controlPlan(0, 8, 4, { ...finish, transition: 8 }) }, { previous: 4, next: 11 });
    assert.deepEqual({ ...CMC.controlPlan(0, 7, 4, { ...apply, transition: 7, after: 2 }) }, { previous: 4, next: 8 });
    assert.deepEqual({ ...CMC.controlPlan(11, 16, 4, finish) }, { previous: 14, next: 17 });
});

test('relative transitions move with the current cycle and the worker changes the future cadence', () => {
    for (const delay of [2, 3, 4]) {
        for (const current of [7, 27, 38]) {
            const config = app();
            const initial = 0, period = 4;
            const timeline = CMC.relativeCalendar(current, delay);
            assert.equal(CMC.transitionCycle(timeline), current + delay);
            const schedule = { initial, after: 3, transition: CMC.transitionCycle(timeline) };
            const { previous, next } = CMC.controlPlan(initial, current, period, schedule);
            const { history, nominalHistory } = CMC.historyFromCycles({ initial, previous, current, timeline });
            assert.equal(nominalHistory.olderLong + nominalHistory.recentLong, 0);
            config.scenario = { ...timeline, history, startCycle: current, first: next - current, period, schedule };
            const actual = CMC.calendar(config);
            const nominal = CMC.calendar(config, nominalHistory);
            assert.deepEqual(array(actual.nominal.slice(0, delay + 2)), [...Array.from({ length: delay + 1 }, (_, i) => 12 * i), 12 * delay + 16]);
            assert.equal(actual.actual[delay + 1] - actual.actual[delay], 16);
            assert.deepEqual(actual.targets, nominal.targets);
            if (current === 7 && delay === 3) {
                assert.equal(actual.targets[0], 1); // C8
                assert.equal(actual.targets[1], 5); // C12
                assert.equal(actual.targets[5], 8); // C15
            }
        }
    }
});

test('the cadence change is derived from the nominal scenario', () => {
    assert.equal(CMC.transitionCycle(CMC.preset('s1')), Infinity);
    assert.equal(CMC.transitionCycle(CMC.preset('s2')), 0);
    assert.equal(CMC.transitionCycle(CMC.preset('s4')), 4);
    assert.equal(CMC.transitionCycle(CMC.preset('s7')), 8);
    assert.equal(CMC.transitionCycle(CMC.preset('mix18a')), 2);
    assert.equal(CMC.transitionCycle({ nominal: [12, 16], prefixNominal: [] }), null);
});

test('the selected transition supplies durations on either side of the current cycle', () => {
    const config = app();
    const timeline = CMC.preset('s4');
    const initial = 0, current = 8, period = 6;
    const { previous, next } = CMC.controlPlan(initial, current, period);
    const { history, nominalHistory } = CMC.historyFromCycles({ initial, previous, current, timeline });
    config.scenario = { ...timeline, history, startCycle: current, first: next - current, period };
    const actual = CMC.calendar(config);
    const nominal = CMC.calendar(config, nominalHistory);
    assert.deepEqual(array(history), [-112, -33]);
    assert.deepEqual({ ...nominalHistory }, { olderShort: 4, olderLong: 2, recentShort: 0, recentLong: 2 });
    assert.deepEqual(array(nominal.slopeHistory), [-7, -2]);
    assert.deepEqual(array(actual.actual.slice(0, 5)), [0, 16, 32, 48, 63]);
    assert.deepEqual(array(actual.nominal.slice(0, 5)), [0, 16, 32, 48, 64]);
    assert.equal(actual.targets[0], 4);
    assert.equal(actual.targets[3], 4);
    assert.equal(actual.targets[4], 10);
    assert.deepEqual(actual.targets, nominal.targets);

    config.scenario = { ...timeline, history, startCycle: 3, first: 3, period };
    const crosses = CMC.calendar(config);
    assert.deepEqual(array(crosses.nominal.slice(0, 4)), [0, 12, 28, 44]);
});

test('the initial and preceding readings share a single observation before the second programmed control', () => {
    const config = app();
    const timeline = CMC.preset('s4');
    const { history, nominalHistory } = CMC.historyFromCycles({ initial: 0, previous: 0, current: 3, timeline });
    config.scenario = { ...timeline, history, startCycle: 3, first: 3, period: 6 };
    for (const additional of [[], [{ offset: 0, factor: 1 }]]) {
        config.mesh.additional = additional;
        for (const cal of [CMC.calendar(config), CMC.calendar(config, nominalHistory)]) {
            const trace = CMC.replay(config, cal, 3, 0, 0);
            assert.deepEqual(array(trace.visits.slice(0, 2).map(visit => visit.time)), [-36, 0]);
            assert.equal(trace.visits.filter(visit => visit.time === -36).length, 1);
            assert.equal(trace.decisions[0].source, 'history');
        }
    }
});

test('visit cycle numbers reconstruct a historical transition and both calendars', () => {
    const visits = { initial: 2, previous: 6, current: 10, lastShort: 7 };
    const standard = CMC.historyFromCycles(visits);
    const measured = CMC.historyFromCycles({ ...visits, actual: [11, 12, 13, 12, 12, 18, 18, 18] });
    const counts = { olderShort: 4, olderLong: 0, recentShort: 1, recentLong: 3 };
    assert.deepEqual({ ...standard.nominalHistory }, counts);
    assert.deepEqual(measured.nominalHistory, standard.nominalHistory);
    assert.deepEqual(array(standard.history), [-108, -60]);
    assert.deepEqual(array(measured.history), [-114, -66]);
    assert.deepEqual(array(CMC.equivalentHistory(measured.nominalHistory)), [-6.75, -3.75]);

    const atPrevious = CMC.historyFromCycles({ ...visits, lastShort: visits.previous });
    assert.deepEqual({ ...atPrevious.nominalHistory }, { olderShort: 4, olderLong: 0, recentShort: 0, recentLong: 4 });
    const allLong = CMC.historyFromCycles({ ...visits, lastShort: 0 });
    assert.deepEqual(array(allLong.history), [-128, -64]);
    assert.throws(() => CMC.historyFromCycles({ ...visits, previous: 10 }), /numéros croissants/);
    assert.throws(() => CMC.historyFromCycles({ ...visits, actual: [12] }), /8 durées réelles.*C3 à C10/);
});

test('the default visit cycle numbers preserve the real history of every preset', () => {
    const longAtN = new Set(['s2', 'long16', 'long18', 'long20']);
    for (const key of Object.keys(CMC.PRESETS)) {
        const preset = CMC.preset(key);
        const reconstructed = CMC.historyFromCycles({ initial: 0, previous: 4, current: longAtN.has(key) ? 9 : 8 });
        assert.deepEqual(reconstructed.history, preset.history, key);
        const [initial, previous] = CMC.equivalentHistory(reconstructed.nominalHistory);
        assert.deepEqual(array(reconstructed.history), [initial * 16, previous * 16], key);
    }
});

test('nominal slopes use weighted cycle counts and preserve the true calendar and readings', () => {
    const config = { ...app(), scenario: CMC.preset('s4'), rates: [.09], margins: [1.1] };
    config.mesh = { additional: [{ offset: 0, factor: 1 }], correlation: .3 };
    const actual = CMC.calendar(config);
    const nominal = CMC.calendar(config, nominalHistory);
    assert.deepEqual(array(nominal.slopeHistory), [-5.25, -2.75]);
    assert.deepEqual(array(nominal.slopeDates.slice(0, 7)), [0, .75, 1.5, 2.25, 3, 4, 5]);
    assert.deepEqual(nominal.actual, actual.actual);
    assert.deepEqual(nominal.targets, actual.targets);
    assert.throws(() => CMC.equivalentHistory({ ...nominalHistory, recentShort: 0, recentLong: 0 }), /au moins un cycle/);
    for (const arm of [0, 1]) {
        const trace = CMC.replay(config, nominal, 0, 111, arm);
        assert.deepEqual(trace.visits.slice(0, 3), CMC.replay(config, actual, 0, 111, arm).visits.slice(0, 3));
        assert.ok(trace.decisions.length > 1);
        for (const [j, decision] of trace.decisions.entries()) {
            const [initial, previous, current] = [trace.visits[0], trace.visits[j + 1], trace.visits[j + 2]];
            const currentCycle = nominal.slopeDates[decision.rank];
            const previousCycle = j === 0 ? -2.75 : nominal.slopeDates[trace.decisions[j - 1].rank];
            const allowance = arm * 2 * config.u;
            const expected = Math.max(...current.values.flatMap((value, point) => [
                (initial.values[point] - value + allowance) / (currentCycle + 5.25),
                (previous.values[point] - value + allowance) / (currentCycle - previousCycle),
            ]));
            assert.equal(decision.slope, expected);
            assert.equal(decision.start, Math.min(...current.values) - config.u);
        }
    }
});

test('the paired comparison agrees for equivalent calendars at one and several points', () => {
    const config = app();
    config.scenario = { ...config.scenario, real: [16], history: [-84, -44] };
    const ids = Uint32Array.of(0, 1, 2, 3);
    for (const additional of [[], [{ offset: 0, factor: 1 }]]) {
        config.mesh.additional = additional;
        const actual = CMC.batch(config, CMC.calendar(config), ids, 0, 1000);
        const nominal = CMC.batch(config, CMC.calendar(config, nominalHistory), ids, 0, 1000);
        assert.deepEqual(actual, nominal);
    }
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
