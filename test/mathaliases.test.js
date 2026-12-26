// v0.52 §v0.52.1–§v0.52.6 — exact-round, exact-truncate, exact-floor, exact-ceiling, negate, square
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('exact-round', () => {
  assert.strictEqual(env.get('exact-round')([2.5]), 3);
  assert.strictEqual(env.get('exact-round')([-2.5]), -2);
  assert.strictEqual(env.get('exact-round')([3]), 3);
  assert.strictEqual(env.get('exact-round')([-3]), -3);
  assert.strictEqual(env.get('exact-round')([0]), 0);
  assert.strictEqual(run('(display (exact-round 2.5))'), '3\n');
  assert.strictEqual(run('(display (exact-round -2.5))'), '-2\n');
  assert.strictEqual(run('(display (exact-round 3))'), '3\n');
  assert.strictEqual(run('(display (exact-round -3))'), '-3\n');
  assert.strictEqual(run('(display (exact-round 0))'), '0\n');
});

test('exact-truncate', () => {
  assert.strictEqual(env.get('exact-truncate')([-3.7]), -3);
  assert.strictEqual(env.get('exact-truncate')([3.7]), 3);
  assert.strictEqual(env.get('exact-truncate')([-0.5]), -0);
  assert.strictEqual(run('(display (exact-truncate -3.7))'), '-3\n');
  assert.strictEqual(run('(display (exact-truncate 3.7))'), '3\n');
  assert.strictEqual(run('(display (exact-truncate -0.5))'), '0\n');
});

test('exact-floor', () => {
  assert.strictEqual(env.get('exact-floor')([-3.7]), -4);
  assert.strictEqual(env.get('exact-floor')([3.7]), 3);
  assert.strictEqual(run('(display (exact-floor -3.7))'), '-4\n');
  assert.strictEqual(run('(display (exact-floor 3.7))'), '3\n');
});

test('exact-ceiling', () => {
  assert.strictEqual(env.get('exact-ceiling')([3.2]), 4);
  assert.strictEqual(env.get('exact-ceiling')([-3.2]), -3);
  assert.strictEqual(run('(display (exact-ceiling 3.2))'), '4\n');
  assert.strictEqual(run('(display (exact-ceiling -3.2))'), '-3\n');
});

test('negate', () => {
  assert.strictEqual(env.get('negate')([5]), -5);
  assert.strictEqual(env.get('negate')([-3.5]), 3.5);
  assert.strictEqual(env.get('negate')([0]), -0);
  assert.strictEqual(run('(display (negate 5))'), '-5\n');
  assert.strictEqual(run('(display (negate -3.5))'), '3.5\n');
  assert.strictEqual(run('(display (negate 0))'), '0\n');
});

test('square', () => {
  assert.strictEqual(env.get('square')([7]), 49);
  assert.strictEqual(env.get('square')([-3]), 9);
  assert.strictEqual(env.get('square')([0]), 0);
  assert.strictEqual(run('(display (square 7))'), '49\n');
  assert.strictEqual(run('(display (square -3))'), '9\n');
  assert.strictEqual(run('(display (square 0))'), '0\n');
});

test('exact-round ≡ round cross-check', async (t) => {
  for (const n of [2.5, -2.5, 3, -3, 0]) {
    assert.strictEqual(env.get('exact-round')([n]), env.get('round')([n]));
  }
});

test('exact-truncate ≡ truncate cross-check', async (t) => {
  for (const n of [3.7, -3.7, 3]) {
    assert.strictEqual(env.get('exact-truncate')([n]), env.get('truncate')([n]));
  }
});

test('exact-floor ≡ floor cross-check', async (t) => {
  for (const n of [3.7, -3.7, 3]) {
    assert.strictEqual(env.get('exact-floor')([n]), env.get('floor')([n]));
  }
});

test('exact-ceiling ≡ ceil cross-check', async (t) => {
  for (const n of [3.2, -3.2, 3]) {
    assert.strictEqual(env.get('exact-ceiling')([n]), env.get('ceil')([n]));
  }
});

test('ERROR rows — §v0.52.8 exact table (48 rows)', () => {
  const names = ['exact-round', 'exact-truncate', 'exact-floor', 'exact-ceiling', 'negate', 'square'];
  for (const N of names) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => env.get(N)([1, 2]), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => run(`(${N} 1 2)`), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => env.get(N)([1, 2, 3]), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => run(`(${N} 1 2 3)`), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => env.get(N)(['x']), `builtin: ${N} expects a number, got x`);
    throws(() => run(`(${N} "x")`), `builtin: ${N} expects a number, got x`);
    throws(() => env.get(N)(['a']), `builtin: ${N} expects a number, got a`);
    throws(() => run(`(${N} (quote a))`), `builtin: ${N} expects a number, got a`);
    throws(() => env.get(N)(([[]])), `builtin: ${N} expects a number, got ()`);
    throws(() => run(`(${N} (quote ()))`), `builtin: ${N} expects a number, got ()`);
    throws(() => env.get(N)([true]), `builtin: ${N} expects a number, got #t`);
    throws(() => run(`(${N} #t)`), `builtin: ${N} expects a number, got #t`);
    throws(() => env.get(N)([env.get('void')([])]), `builtin: ${N} expects a number, got #<void>`);
    throws(() => run(`(${N} (void))`), `builtin: ${N} expects a number, got #<void>`);
  }
});
