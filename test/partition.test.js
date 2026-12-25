// v0.22 §v0.22.2/§v0.22.3 — partition, replicate
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { Sym, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('P1 even? split', () => {
  const out = env.get('partition')([env.get('even?'), [1, 2, 3, 4, 5, 6]]);
  assert.strictEqual(format(out), '((2 4 6) (1 3 5))');
  assert.deepStrictEqual(out, [[2, 4, 6], [1, 3, 5]]);
  assert.strictEqual(run('(display (partition even? (quote (1 2 3 4 5 6))))'), '((2 4 6) (1 3 5))\n');
});

test('P2 lambda split', () => {
  assert.strictEqual(run('(display (partition (lambda (x) (> x 2)) (quote (1 3 2 5))))'), '((3 5) (1 2))\n');
});

test('P3 empty lst', () => {
  const out = env.get('partition')([env.get('identity'), []]);
  assert.strictEqual(format(out), '(() ())');
  assert.deepStrictEqual(out, [[], []]);
  assert.strictEqual(run('(display (partition identity (quote ())))'), '(() ())\n');
});

test('P4 truthiness rows', () => {
  const out = env.get('partition')([env.get('identity'), [0, []]]);
  assert.strictEqual(format(out), '((0 ()) ())');
  assert.strictEqual(run('(display (partition (lambda (x) x) (quote (0 ()))))'), '((0 ()) ())\n');
});

test('P5 non-callable f errors — f checked BEFORE lst', () => {
  assert.throws(() => env.get('partition')([5, 5]), { name: 'SxprError', message: 'builtin: partition expects a function, got 5' });
  assert.throws(() => env.get('partition')([new Sym('a'), [1]]), { name: 'SxprError', message: 'builtin: partition expects a function, got a' });
  assert.throws(() => env.get('partition')(['ab', [1]]), { name: 'SxprError', message: 'builtin: partition expects a function, got ab' });
  assert.throws(() => env.get('partition')([true, [1]]), { name: 'SxprError', message: 'builtin: partition expects a function, got #t' });
  assert.throws(() => env.get('partition')([new Vector([1]), [1]]), { name: 'SxprError', message: 'builtin: partition expects a function, got #(1)' });
  assert.throws(() => env.get('partition')([[1], [1]]), { name: 'SxprError', message: 'builtin: partition expects a function, got (1)' });
});

test('P6 non-list lst errors', () => {
  assert.throws(() => env.get('partition')([env.get('car'), 5]), { name: 'SxprError', message: 'builtin: partition expects a list, got 5' });
  assert.throws(() => env.get('partition')([env.get('car'), 'ab']), { name: 'SxprError', message: 'builtin: partition expects a list, got ab' });
  assert.throws(() => env.get('partition')([env.get('car'), true]), { name: 'SxprError', message: 'builtin: partition expects a list, got #t' });
  assert.throws(() => env.get('partition')([env.get('car'), new Vector([1, 2])]), { name: 'SxprError', message: 'builtin: partition expects a list, got #(1 2)' });
});

test('P7 arity errors', () => {
  assert.throws(() => env.get('partition')([]), { name: 'SxprError', message: 'builtin: partition expects 2 arguments, got 0' });
  assert.throws(() => env.get('partition')([env.get('car')]), { name: 'SxprError', message: 'builtin: partition expects 2 arguments, got 1' });
  assert.throws(() => env.get('partition')([env.get('car'), [1], 3]), { name: 'SxprError', message: 'builtin: partition expects 2 arguments, got 3' });
  assert.throws(() => runSource('(partition even?)'), { name: 'SxprError', message: 'builtin: partition expects 2 arguments, got 1' });
});

test('P8 f-error propagation', () => {
  const out = env.get('partition')([env.get('car'), [[1, 'a'], [2, 'b']]]);
  assert.strictEqual(format(out), '((1 2) ())');
  assert.throws(() => env.get('partition')([env.get('cdr'), [1]]), { name: 'SxprError', message: 'builtin: cdr expects a list, got 1' });
  assert.throws(() => runSource('(partition cdr (quote (1)))'), { name: 'SxprError', message: 'builtin: cdr expects a list, got 1' });
});

test('R1 n=3 Sym', () => {
  const a = new Sym('a');
  const out = env.get('replicate')([3, a]);
  assert.strictEqual(format(out), '(a a a)');
  assert.strictEqual(out[0], a);
  assert.strictEqual(out[1], a);
  assert.strictEqual(out[2], a);
  assert.strictEqual(run('(display (replicate 3 (quote a)))'), '(a a a)\n');
});

test('R2 n=0', () => {
  const out = env.get('replicate')([0, 5]);
  assert.strictEqual(format(out), '()');
  assert.deepStrictEqual(out, []);
  assert.strictEqual(run('(display (replicate 0 5))'), '()\n');
});

test('R3 n=2 list-value shared reference', () => {
  const x = [1];
  const out = env.get('replicate')([2, x]);
  assert.strictEqual(format(out), '((1) (1))');
  assert.strictEqual(out[0], x);
  assert.strictEqual(out[1], x);
  assert.strictEqual(out[0], out[1]);
});

test('R4 negative n error', () => {
  assert.throws(() => env.get('replicate')([-1, new Sym('a')]), { name: 'SxprError', message: 'builtin: replicate expects a non-negative integer, got -1' });
  assert.throws(() => runSource('(replicate -1 (quote a))'), { name: 'SxprError', message: 'builtin: replicate expects a non-negative integer, got -1' });
});

test('R5 non-integer n errors', () => {
  assert.throws(() => env.get('replicate')([1.5, new Sym('a')]), { name: 'SxprError', message: 'builtin: replicate expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('replicate')([NaN, 1]), { name: 'SxprError', message: 'builtin: replicate expects a non-negative integer, got NaN' });
  assert.throws(() => env.get('replicate')([Infinity, 1]), { name: 'SxprError', message: 'builtin: replicate expects a non-negative integer, got Infinity' });
});

test('R6 arity errors', () => {
  assert.throws(() => env.get('replicate')([]), { name: 'SxprError', message: 'builtin: replicate expects 2 arguments, got 0' });
  assert.throws(() => env.get('replicate')([1]), { name: 'SxprError', message: 'builtin: replicate expects 2 arguments, got 1' });
  assert.throws(() => env.get('replicate')([1, 2, 3]), { name: 'SxprError', message: 'builtin: replicate expects 2 arguments, got 3' });
  assert.throws(() => runSource('(replicate 2)'), { name: 'SxprError', message: 'builtin: replicate expects 2 arguments, got 1' });
});

test('R7 x-any-value', () => {
  const out = env.get('replicate')([1, new Vector([1, 2])]);
  assert.strictEqual(format(out), '(#(1 2))');
});
