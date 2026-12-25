// v0.30 §v0.30.1/§v0.30.2 — take-while, drop-while
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('take-while VALUE rows', () => {
  assert.deepStrictEqual(env.get('take-while')([env.get('number?'), [1, 2, 'a', 3]]), [1, 2]);
  assert.deepStrictEqual(env.get('take-while')([env.get('number?'), ['a', 'b']]), []);
  assert.deepStrictEqual(env.get('take-while')([env.get('number?'), []]), []);
  assert.deepStrictEqual(env.get('take-while')([env.get('number?'), [1, 2, 3]]), [1, 2, 3]);
  const lst = [1, 2, 3];
  const out = env.get('take-while')([env.get('number?'), lst]);
  assert.notStrictEqual(out, lst);
  assert.deepStrictEqual(lst, [1, 2, 3]);
  assert.strictEqual(run('(display (take-while number? (quote (1 2 a 3))))'), '(1 2)\n');
  assert.strictEqual(run('(display (take-while number? (quote (a b))))'), '()\n');
  assert.strictEqual(run('(display (take-while number? (quote ())))'), '()\n');
  assert.strictEqual(run('(display (take-while number? (quote (1 2 3))))'), '(1 2 3)\n');
});

test('take-while ERROR rows', () => {
  assert.throws(() => env.get('take-while')([]), { name: 'SxprError', message: 'builtin: take-while expects 2 arguments, got 0' });
  assert.throws(() => env.get('take-while')([env.get('number?'), [1], 5]), { name: 'SxprError', message: 'builtin: take-while expects 2 arguments, got 3' });
  assert.throws(() => env.get('take-while')([5, [1]]), { name: 'SxprError', message: 'builtin: take-while expects a function, got 5' });
  assert.throws(() => env.get('take-while')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: take-while expects a list, got 5' });
  assert.throws(() => env.get('take-while')([env.get('number?'), new Vector([1])]), { name: 'SxprError', message: 'builtin: take-while expects a list, got #(1)' });
  assert.throws(() => env.get('take-while')([5, 5]), { name: 'SxprError', message: 'builtin: take-while expects a function, got 5' });
  assert.throws(() => runSource('(take-while 5 (quote (1)))'), { name: 'SxprError', message: 'builtin: take-while expects a function, got 5' });
  assert.throws(() => runSource('(take-while number? 5)'), { name: 'SxprError', message: 'builtin: take-while expects a list, got 5' });
  assert.throws(() => runSource('(take-while number? (vector 1))'), { name: 'SxprError', message: 'builtin: take-while expects a list, got #(1)' });
});

test('drop-while VALUE rows', () => {
  assert.deepStrictEqual(env.get('drop-while')([env.get('number?'), [1, 2, 'a', 3]]), ['a', 3]);
  assert.deepStrictEqual(env.get('drop-while')([env.get('number?'), ['a', 'b']]), ['a', 'b']);
  assert.deepStrictEqual(env.get('drop-while')([env.get('number?'), [1, 2, 3]]), []);
  assert.strictEqual(run('(display (drop-while number? (quote (1 2 a 3))))'), '(a 3)\n');
});

test('drop-while ERROR rows', () => {
  assert.throws(() => env.get('drop-while')([]), { name: 'SxprError', message: 'builtin: drop-while expects 2 arguments, got 0' });
  assert.throws(() => env.get('drop-while')([env.get('number?'), [1], 5]), { name: 'SxprError', message: 'builtin: drop-while expects 2 arguments, got 3' });
  assert.throws(() => env.get('drop-while')([5, [1]]), { name: 'SxprError', message: 'builtin: drop-while expects a function, got 5' });
  assert.throws(() => env.get('drop-while')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: drop-while expects a list, got 5' });
  assert.throws(() => env.get('drop-while')([env.get('number?'), new Vector([1])]), { name: 'SxprError', message: 'builtin: drop-while expects a list, got #(1)' });
  assert.throws(() => env.get('drop-while')([5, 5]), { name: 'SxprError', message: 'builtin: drop-while expects a function, got 5' });
  assert.throws(() => runSource('(drop-while 5 (quote (1)))'), { name: 'SxprError', message: 'builtin: drop-while expects a function, got 5' });
  assert.throws(() => runSource('(drop-while number? 5)'), { name: 'SxprError', message: 'builtin: drop-while expects a list, got 5' });
  assert.throws(() => runSource('(drop-while number? (vector 1))'), { name: 'SxprError', message: 'builtin: drop-while expects a list, got #(1)' });
});
