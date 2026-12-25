// v0.26 §v0.26.1/§v0.26.2 — take-right / drop-right
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('take-right VALUE rows', () => {
  assert.deepStrictEqual(env.get('take-right')([['a','b','c','d'], 2]), ['c','d']);
  assert.deepStrictEqual(env.get('take-right')([['a','b'], 5]), ['a','b']);
  assert.deepStrictEqual(env.get('take-right')([['a','b','c'], 0]), []);
  assert.deepStrictEqual(env.get('take-right')([[], 0]), []);
  assert.deepStrictEqual(env.get('take-right')([[], 3]), []);
  assert.deepStrictEqual(env.get('take-right')([[1,2,3,4,5], 3]), [3,4,5]);
  const lst = ['a','b','c','d']; const out = env.get('take-right')([lst, 2]); assert.notStrictEqual(out, lst); assert.deepStrictEqual(lst, ['a','b','c','d']);
  assert.strictEqual(run('(display (take-right (quote (a b c d)) 2))'), '(c d)\n');
  assert.strictEqual(run('(display (take-right (quote (a b)) 5))'), '(a b)\n');
  assert.strictEqual(run('(display (take-right (quote (1 2 3 4 5)) 3))'), '(3 4 5)\n');
});

test('take-right ERROR rows', () => {
  assert.throws(() => env.get('take-right')([]), { name: 'SxprError', message: 'builtin: take-right expects 2 arguments, got 0' });
  assert.throws(() => env.get('take-right')([['a'], 1, 2]), { name: 'SxprError', message: 'builtin: take-right expects 2 arguments, got 3' });
  assert.throws(() => env.get('take-right')([5, 1]), { name: 'SxprError', message: 'builtin: take-right expects a list, got 5' });
  assert.throws(() => env.get('take-right')([new Vector([1,2]), 1]), { name: 'SxprError', message: 'builtin: take-right expects a list, got #(1 2)' });
  assert.throws(() => env.get('take-right')([['a'], -1]), { name: 'SxprError', message: 'builtin: take-right: count must be non-negative, got -1' });
  assert.throws(() => env.get('take-right')([['a'], 1.5]), { name: 'SxprError', message: 'builtin: take-right expects an integer, got 1.5' });
  assert.throws(() => runSource('(take-right 5 1)'), { name: 'SxprError', message: 'builtin: take-right expects a list, got 5' });
  assert.throws(() => runSource('(take-right (quote (a)) -1)'), { name: 'SxprError', message: 'builtin: take-right: count must be non-negative, got -1' });
});

test('drop-right VALUE rows', () => {
  assert.deepStrictEqual(env.get('drop-right')([['a','b','c','d'], 2]), ['a','b']);
  assert.deepStrictEqual(env.get('drop-right')([['a','b'], 5]), []);
  assert.deepStrictEqual(env.get('drop-right')([['a','b','c'], 0]), ['a','b','c']);
  assert.deepStrictEqual(env.get('drop-right')([[], 0]), []);
  const lst = ['a','b','c']; const out = env.get('drop-right')([lst, 0]); assert.notStrictEqual(out, lst); assert.deepStrictEqual(lst, ['a','b','c']);
  assert.strictEqual(run('(display (drop-right (quote (a b c d)) 2))'), '(a b)\n');
  assert.strictEqual(run('(display (drop-right (quote (a b)) 5))'), '()\n');
  assert.strictEqual(run('(display (drop-right (quote (a b c)) 0))'), '(a b c)\n');
});

test('drop-right ERROR rows', () => {
  assert.throws(() => env.get('drop-right')([]), { name: 'SxprError', message: 'builtin: drop-right expects 2 arguments, got 0' });
  assert.throws(() => env.get('drop-right')([['a'], 1, 2]), { name: 'SxprError', message: 'builtin: drop-right expects 2 arguments, got 3' });
  assert.throws(() => env.get('drop-right')([5, 1]), { name: 'SxprError', message: 'builtin: drop-right expects a list, got 5' });
  assert.throws(() => env.get('drop-right')([new Vector([1,2]), 1]), { name: 'SxprError', message: 'builtin: drop-right expects a list, got #(1 2)' });
  assert.throws(() => env.get('drop-right')([['a'], -1]), { name: 'SxprError', message: 'builtin: drop-right: count must be non-negative, got -1' });
  assert.throws(() => env.get('drop-right')([['a'], 1.5]), { name: 'SxprError', message: 'builtin: drop-right expects an integer, got 1.5' });
  assert.throws(() => runSource('(drop-right 5 1)'), { name: 'SxprError', message: 'builtin: drop-right expects a list, got 5' });
  assert.throws(() => runSource('(drop-right (quote (a)) -1)'), { name: 'SxprError', message: 'builtin: drop-right: count must be non-negative, got -1' });
});
