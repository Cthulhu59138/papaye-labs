import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/CMC/index.html', import.meta.url), 'utf8');
const read = name => {
  const start = html.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name);
  return html.slice(start, html.indexOf('\n}', start) + 2);
};
const config = html.slice(html.indexOf('const GRAY ='), html.indexOf('\n});', html.indexOf('const gradientRGB')) + 4);
const { scale, colorFor, scalePosition, scaleLabel, drawBandRamp } = runInNewContext(
  config + '\n' + ['scalePosition', 'scaleLabel', 'colorFor', 'drawBandRamp'].map(read).join('\n')
  + '\n({ scale: DELTA_BANDS, colorFor, scalePosition, scaleLabel, drawBandRamp })',
);
const color = value => colorFor(value, scale).join(',');

test('fixed B − A legend shows all five labeled ranges at equal visual spacing', () => {
  assert.deepEqual(Array.from(scale.ticks, i => scaleLabel(scale, i)), ['0–2', '2–5', '5–10', '10–20', '20+']);
  assert.deepEqual(Array.from(scale.ticks, i => scalePosition(scale, i)), [.1, .3, .5, .7, .9]);
});

test('each exact boundary starts the next band; negatives remain outside', () => {
  const limits = [0, 2, 5, 10, 20];
  assert.equal(new Set(limits.map(color)).size, 5);
  for (const [i, edge] of limits.slice(1).entries()) {
    assert.equal(color(edge - .0001), color(limits[i]));
    assert.notEqual(color(edge - .0001), color(edge));
  }
  assert.equal(color(200), color(20));
  assert.equal(color(-.001), color(-20));
  assert.notEqual(color(-.001), color(0));
});

test('on-screen and PNG ramps share the map palette without seams', () => {
  const calls = [];
  const ctx = { fillRect(x, y, w, h) { calls.push([this.fillStyle, y, h]); } };
  drawBandRamp(ctx, scale, 0, 0, 14, 512);
  assert.equal(calls.length, 5);
  assert.equal(calls.reduce((sum, [, , h]) => sum + h, 0), 512);
  assert.deepEqual(calls.map(([shade]) => shade), Array.from(scale.bands, b => b.color).reverse());
  for (let i = 1; i < calls.length; i++) assert.equal(calls[i][1], calls[i - 1][1] + calls[i - 1][2]);
  assert.equal(color(20), [0x8e, 0x28, 0x40].join(','));
});
