// v0.31 §v0.31.1–§v0.31.3 — union, intersection, difference
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('union VALUE rows', () => {
  const a = [1, 2, 2, 3]; const b = [2, 3, 4]; const out = env.get('union')([a, b]);
  assert.deepStrictEqual(out, [1, 2, 3, 4]);
  assert.notStrictEqual(out, a);
  assert.notStrictEqual(out, b);
  assert.deepStrictEqual(env.get('union')([[], ['a', 'b']]), ['a', 'b']);
  assert.deepStrictEqual(env.get('union')([['a', 'a', 'a'], []]), ['a']);
  assert.deepStrictEqual(env.get('union')([[], []]), []);
  assert.deepStrictEqual(env.get('union')([[1, 2], [1, 2]]), [1, 2]);
  assert.strictEqual(run('(display (union (quote (1 2 2 3)) (quote (2 3 4))))'), '(1 2 3 4)\n');
  assert.strictEqual(run('(display (union (quote ()) (quote (a b))))'), '(a b)\n');
  assert.strictEqual(run('(display (union (quote (a a a)) (quote ())))'), '(a)\n');
  assert.strictEqual(run('(display (union (quote ()) (quote ())))'), '()\n');
  assert.strictEqual(run('(display (union (quote (1 2)) (quote (1 2))))'), '(1 2)\n');
  assert.strictEqual(run('(display (union (quote (a)) (list "a")))'), '(a a)\n'); // pinned Sym-vs-string row
});

test('union ERROR rows', () => {
  assert.throws(() => env.get('union')([1]), { name: 'SxprError', message: 'builtin: union expects 2 arguments, got 1' });
  assert.throws(() => env.get('union')([1, [2], 3]), { name: 'SxprError', message: 'builtin: union expects 2 arguments, got 3' });
  assert.throws(() => env.get('union')([5, [1]]), { name: 'SxprError', message: 'builtin: union expects a list, got 5' });
  assert.throws(() => env.get('union')([[1], 5]), { name: 'SxprError', message: 'builtin: union expects a list, got 5' });
  assert.throws(() => env.get('union')([new Vector([1]), [2]]), { name: 'SxprError', message: 'builtin: union expects a list, got #(1)' });
  assert.throws(() => env.get('union')([[1], new Vector([2])]), { name: 'SxprError', message: 'builtin: union expects a list, got #(2)' });
  assert.throws(() => runSource('(union 5 (quote ()))'), { name: 'SxprError', message: 'builtin: union expects a list, got 5' });
  assert.throws(() => runSource('(union (quote (1)) 5)'), { name: 'SxprError', message: 'builtin: union expects a list, got 5' });
  assert.throws(() => runSource('(union (vector 1) (quote ()))'), { name: 'SxprError', message: 'builtin: union expects a list, got #(1)' });
});

test('intersection VALUE rows', () => {
  assert.deepStrictEqual(env.get('intersection')([[1, 2, 2, 3], [2, 3, 4]]), [2, 3]);
  assert.deepStrictEqual(env.get('intersection')([[1, 2], [3, 4]]), []);
  assert.deepStrictEqual(env.get('intersection')([[], [1]]), []);
  assert.deepStrictEqual(env.get('intersection')([['a', 'b'], ['b', 'a']]), ['a', 'b']);
  assert.strictEqual(run('(display (intersection (quote (1 2 2 3)) (quote (2 3 4))))'), '(2 3)\n');
  assert.strictEqual(run('(display (intersection (quote (1 2)) (quote (3 4))))'), '()\n');
  assert.strictEqual(run('(display (intersection (quote ()) (quote (1))))'), '()\n');
  assert.strictEqual(run('(display (intersection (quote (a b)) (quote (b a))))'), '(a b)\n');
});

test('intersection ERROR rows', () => {
  assert.throws(() => env.get('intersection')([1]), { name: 'SxprError', message: 'builtin: intersection expects 2 arguments, got 1' });
  assert.throws(() => env.get('intersection')([1, [2], 3]), { name: 'SxprError', message: 'builtin: intersection expects 2 arguments, got 3' });
  assert.throws(() => env.get('intersection')([5, [1]]), { name: 'SxprError', message: 'builtin: intersection expects a list, got 5' });
  assert.throws(() => env.get('intersection')([[1], 5]), { name: 'SxprError', message: 'builtin: intersection expects a list, got 5' });
  assert.throws(() => env.get('intersection')([new Vector([1]), [2]]), { name: 'SxprError', message: 'builtin: intersection expects a list, got #(1)' });
  assert.throws(() => env.get('intersection')([[1], new Vector([2])]), { name: 'SxprError', message: 'builtin: intersection expects a list, got #(2)' });
  assert.throws(() => runSource('(intersection 5 (quote ()))'), { name: 'SxprError', message: 'builtin: intersection expects a list, got 5' });
  assert.throws(() => runSource('(intersection (quote (1)) 5)'), { name: 'SxprError', message: 'builtin: intersection expects a list, got 5' });
  assert.throws(() => runSource('(intersection (vector 1) (quote ()))'), { name: 'SxprError', message: 'builtin: intersection expects a list, got #(1)' });
});

test('difference VALUE rows', () => {
  assert.deepStrictEqual(env.get('difference')([[1, 2, 2, 3], [2, 3, 4]]), [1]);
  assert.deepStrictEqual(env.get('difference')([['a', 'b'], ['a', 'b']]), []);
  assert.deepStrictEqual(env.get('difference')([[], [1]]), []);
  assert.deepStrictEqual(env.get('difference')([[1, 2], []]), [1, 2]);
  assert.strictEqual(run('(display (difference (quote (1 2 2 3)) (quote (2 3 4))))'), '(1)\n');
  assert.strictEqual(run('(display (difference (quote (a b)) (quote (a b))))'), '()\n');
  assert.strictEqual(run('(display (difference (quote ()) (quote (1))))'), '()\n');
  assert.strictEqual(run('(display (difference (quote (1 2)) (quote ())))'), '(1 2)\n');
});

test('difference ERROR rows', () => {
  assert.throws(() => env.get('difference')([1]), { name: 'SxprError', message: 'builtin: difference expects 2 arguments, got 1' });
  assert.throws(() => env.get('difference')([1, [2], 3]), { name: 'SxprError', message: 'builtin: difference expects 2 arguments, got 3' });
  assert.throws(() => env.get('difference')([5, [1]]), { name: 'SxprError', message: 'builtin: difference expects a list, got 5' });
  assert.throws(() => env.get('difference')([[1], 5]), { name: 'SxprError', message: 'builtin: difference expects a list, got 5' });
  assert.throws(() => env.get('difference')([new Vector([1]), [2]]), { name: 'SxprError', message: 'builtin: difference expects a list, got #(1)' });
  assert.throws(() => env.get('difference')([[1], new Vector([2])]), { name: 'SxprError', message: 'builtin: difference expects a list, got #(2)' });
  assert.throws(() => runSource('(difference 5 (quote ()))'), { name: 'SxprError', message: 'builtin: difference expects a list, got 5' });
  assert.throws(() => runSource('(difference (quote (1)) 5)'), { name: 'SxprError', message: 'builtin: difference expects a list, got 5' });
  assert.throws(() => runSource('(difference (vector 1) (quote ()))'), { name: 'SxprError', message: 'builtin: difference expects a list, got #(1)' });
});
