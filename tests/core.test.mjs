import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, analyze, resolveType } from '../web/js/georef-core.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < eps, `${a} != ${b}`);
const src = [[0, 0], [1000, 0], [1000, -700], [0, -700], [500, -350], [250, -600], [800, -100]];
const affine = ([x, y]) => [2810000 + 1.2 * x - 0.5 * y, 7300000 + 0.4 * x + 1.1 * y];
const homo = ([x, y]) => { const w = 1 + 1e-4 * x - 2e-4 * y; return [2810000 + (1.2 * x - 0.5 * y) / w, 7300000 + (0.4 * x + 1.1 * y) / w]; };
const poly = ([x, y]) => [2810000 + x + 1e-4 * x * y, 7300000 + y + 2e-4 * x * x];
const probe = [333, -444];

test('affine is recovered from 3 points', () => near(fit('affine', src.slice(0, 3), src.slice(0, 3).map(affine))(probe), affine(probe)));
test('similarity from 2 points', () => { const s = ([x, y]) => [5 + 2 * x - 3 * y, 7 + 3 * x + 2 * y]; near(fit('sim', src.slice(0, 2), src.slice(0, 2).map(s))(probe), s(probe)); });
test('projective from 4 points', () => near(fit('proj', src.slice(0, 4), src.slice(0, 4).map(homo))(probe), homo(probe), 1e-4));
test('polynomial 2 from 6+ points', () => near(fit('poly2', src, src.map(poly))(probe), poly(probe), 1e-4));
test('TPS passes through all points and reproduces an affine map', () => {
  const f = fit('tps', src, src.map(homo)); src.forEach(p => near(f(p), homo(p), 1e-4));
  near(fit('tps', src, src.map(affine))(probe), affine(probe), 1e-4);
});
test('collinear points are degenerate', () => assert.equal(fit('affine', [[0, 0], [1, -1], [2, -2]], [[0, 0], [1, 1], [2, 2]]), null));
test('too few points', () => { assert.equal(fit('proj', src.slice(0, 3), src.slice(0, 3)), null); assert.deepEqual(resolveType('proj', 3), { type: 'affine', downgraded: true }); assert.deepEqual(resolveType('auto', 2), { type: 'sim', downgraded: false }); });
test('leave-one-out finds the shifted point', () => {
  const dst = src.map(affine); dst[4] = [dst[4][0] + 60, dst[4][1] - 30];
  const a = analyze('affine', src, dst); assert.equal(a.badIndex, 4); assert.ok(a.rms > 1);
  assert.equal(analyze('affine', src, src.map(affine), { eps: 1e-3 }).badIndex, -1);
});
