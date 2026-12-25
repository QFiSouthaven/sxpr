// v0.29 §v0.29.1 — list-tail
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('list-tail VALUE rows', () => {
  assert.deepStrictEqual(env.get('list-tail')([['a','b','c','d'], 2]), ['c','d']);
  assert.deepStrictEqual(env.get('list-tail')([['a','b'], 5]), []);
  assert.deepStrictEqual(env.get('list-tail')([['a','b','c'], 3]), []);
  assert.deepStrictEqual(env.get('list-tail')([[], 0]), []);
  assert.deepStrictEqual(env.get('list-tail')([[], 1]), []);
  assert.deepStrictEqual(env.get('list-tail')([[1,2,3], 1]), [2,3]);
  const lst = ['a','b','c','d']; const out = env.get('list-tail')([lst, 2]); assert.notStrictEqual(out, lst); assert.deepStrictEqual(lst, ['a','b','c','d']);
  assert.strictEqual(run('(display (list-tail (quote (a b c d)) 2))'), '(c d)\n');
  assert.strictEqual(run('(display (list-tail (quote (a b)) 5))'), '()\n');
  assert.strictEqual(run('(display (list-tail (quote (a b c)) 3))'), '()\n');
  assert.strictEqual(run('(display (list-tail (quote (1 2 3)) 1))'), '(2 3)\n');
});

test('list-tail ERROR rows', () => {
  assert.throws(() => env.get('list-tail')([]), { name: 'SxprError', message: 'builtin: list-tail expects 2 arguments, got 0' });
  assert.throws(() => env.get('list-tail')([['a'], 1, 2]), { name: 'SxprError', message: 'builtin: list-tail expects 2 arguments, got 3' });
  assert.throws(() => env.get('list-tail')([5, 1]), { name: 'SxprError', message: 'builtin: list-tail expects a list, got 5' });
  assert.throws(() => env.get('list-tail')([new Vector([1,2]), 1]), { name: 'SxprError', message: 'builtin: list-tail expects a list, got #(1 2)' });
  assert.throws(() => env.get('list-tail')([['a','b'], 'x']), { name: 'SxprError', message: 'builtin: list-tail expects an integer, got x' });
  assert.throws(() => env.get('list-tail')([['a','b'], 1.5]), { name: 'SxprError', message: 'builtin: list-tail expects an integer, got 1.5' });
  assert.throws(() => env.get('list-tail')([['a','b'], -1]), { name: 'SxprError', message: 'builtin: list-tail: count must be non-negative, got -1' });
  assert.throws(() => runSource('(list-tail 5 1)'), { name: 'SxprError', message: 'builtin: list-tail expects a list, got 5' });
  assert.throws(() => runSource('(list-tail (quote (a b)) -1)'), { name: 'SxprError', message: 'builtin: list-tail: count must be non-negative, got -1' });
});
