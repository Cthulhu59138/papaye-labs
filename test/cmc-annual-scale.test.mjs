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
const { annualDeltaScale, colorFor, scalePosition, drawAnnualRamp } = runInNewContext(
  config + '\n' + ['scalePosition', 'colorFor', 'drawAnnualRamp'].map(read).join('\n')
  + '\n({ annualDeltaScale, colorFor, scalePosition, drawAnnualRamp })',
);
const color = (scale, value) => colorFor(value, scale).join(',');

test('the B − A legend is linear, symmetric, and extends beyond the observed values', () => {
  const scale = annualDeltaScale(23.1);
  assert.equal(scale.limit, 24);
  assert.equal(scalePosition(scale, 0), .5);
  assert.equal(scalePosition(scale, 24), 1);
  assert.equal(scalePosition(scale, -24), 0);
  assert.ok(Math.abs((scalePosition(scale, 2) - scalePosition(scale, 1)) - 1 / 48) < 1e-12);
  assert.ok(scale.ticks.length <= 9);
});

test('one-year bands distinguish signs, zero, and exact year boundaries', () => {
  const scale = annualDeltaScale(5.1);
  assert.equal(color(scale, .001), color(scale, .999));
  assert.equal(color(scale, 1), color(scale, 1.999));
  assert.equal(color(scale, -1), color(scale, -1.999));
  assert.notEqual(color(scale, .999), color(scale, 1));
  assert.notEqual(color(scale, -.999), color(scale, -1));
  assert.notEqual(color(scale, -.001), color(scale, .001));
  assert.notEqual(color(scale, 0), color(scale, .001));
});

test('the drawn legend uses the same bands as the heatmap', () => {
  const scale = annualDeltaScale(5.1);
  const rows = [];
  const ctx = { fillRect() { rows.push(this.fillStyle); } };
  drawAnnualRamp(ctx, scale, 0, 0, 14, 12);
  assert.equal(rows[0], 'rgb(' + color(scale, 5.5) + ')');
  assert.equal(rows.at(-1), 'rgb(' + color(scale, -5.5) + ')');
});
