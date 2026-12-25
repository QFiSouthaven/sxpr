import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('vector-copy', () => {
  const v1 = env.get('vector')([1, 2, 3]);
  const c1 = env.get('vector-copy')([v1]);
  assert.strictEqual(format(c1), '#(1 2 3)');
  assert.deepStrictEqual(c1.items, v1.items.map((x) => x));
  assert.strictEqual(run('(display (vector-copy (vector 1 2 3)))'), '#(1 2 3)\n');

  assert.notStrictEqual(c1, v1);

  env.get('vector-set!')([c1, 0, 9]);
  assert.strictEqual(format(c1), '#(9 2 3)');
  assert.strictEqual(format(v1), '#(1 2 3)');

  const nv1 = env.get('vector')([[1]]);
  const nc1 = env.get('vector-copy')([nv1]);
  assert.strictEqual(env.get('vector-ref')([nc1, 0]), env.get('vector-ref')([nv1, 0]));

  assert.strictEqual(format(env.get('vector-copy')([env.get('vector')([])])), '#()');

  assert.throws(() => env.get('vector-copy')([new Sym('a')]), { name: 'SxprError', message: 'builtin: vector-copy expects a vector, got a' });
  assert.throws(() => env.get('vector-copy')([5]), { name: 'SxprError', message: 'builtin: vector-copy expects a vector, got 5' });
  assert.throws(() => env.get('vector-copy')([['a', 'b']]), { name: 'SxprError', message: 'builtin: vector-copy expects a vector, got (a b)' });
  assert.throws(() => env.get('vector-copy')([true]), { name: 'SxprError', message: 'builtin: vector-copy expects a vector, got #t' });
  assert.throws(() => env.get('vector-copy')(['ab']), { name: 'SxprError', message: 'builtin: vector-copy expects a vector, got ab' });

  assert.throws(() => env.get('vector-copy')([]), { name: 'SxprError', message: 'builtin: vector-copy expects 1 argument, got 0' });
  assert.throws(() => env.get('vector-copy')([env.get('vector')([1]), env.get('vector')([2])]), { name: 'SxprError', message: 'builtin: vector-copy expects 1 argument, got 2' });

  assert.throws(() => env.get('vector-copy')([]), { name: 'SxprError', message: 'builtin: vector-copy expects 1 argument, got 0' });
  assert.throws(() => env.get('vector-copy')([5, 6]), { name: 'SxprError', message: 'builtin: vector-copy expects 1 argument, got 2' });
});

test('vector-fill!', () => {
  const v1 = env.get('vector')([1, 2, 3]);
  const r1 = env.get('vector-fill!')([v1, 0]);
  assert.strictEqual(format(r1), '#(0 0 0)');
  assert.strictEqual(run('(display (vector-fill! (vector 1 2 3) 0))'), '#(0 0 0)\n');

  assert.strictEqual(format(env.get('vector-fill!')([env.get('vector')([1, 2]), new Sym('z')])), '#(z z)');

  assert.strictEqual(format(env.get('vector-fill!')([env.get('vector')([new Sym('a')]), []])), '#(())');
  assert.strictEqual(run('(display (vector-fill! (vector (quote a)) (quote ())))'), '#(())\n');

  const v2 = env.get('vector')([1]);
  const r2 = env.get('vector-fill!')([v2, 7]);
  assert.strictEqual(r2, v2);
  assert.strictEqual(env.get('vector-ref')([v2, 0]), 7);

  const v3 = env.get('vector')([]);
  const r3 = env.get('vector-fill!')([v3, 5]);
  assert.strictEqual(r3, v3);
  assert.strictEqual(format(r3), '#()');

  assert.throws(() => env.get('vector-fill!')([new Sym('a'), 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got a' });
  assert.throws(() => env.get('vector-fill!')([5, 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got 5' });
  assert.throws(() => env.get('vector-fill!')([['a'], 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got (a)' });
  assert.throws(() => env.get('vector-fill!')([true, 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got #t' });
  assert.throws(() => env.get('vector-fill!')(['ab', 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got ab' });

  assert.throws(() => env.get('vector-fill!')([]), { name: 'SxprError', message: 'builtin: vector-fill! expects 2 arguments, got 0' });
  assert.throws(() => env.get('vector-fill!')([env.get('vector')([1])]), { name: 'SxprError', message: 'builtin: vector-fill! expects 2 arguments, got 1' });
  assert.throws(() => env.get('vector-fill!')([env.get('vector')([1]), 0, 0]), { name: 'SxprError', message: 'builtin: vector-fill! expects 2 arguments, got 3' });

  assert.throws(() => run('(vector-fill! 5 0)'), { name: 'SxprError', message: 'builtin: vector-fill! expects a vector, got 5' });
  assert.throws(() => run('(vector-fill! (vector 1))'), { name: 'SxprError', message: 'builtin: vector-fill! expects 2 arguments, got 1' });
  assert.throws(() => env.get('vector-fill!')([5]), { name: 'SxprError', message: 'builtin: vector-fill! expects 2 arguments, got 1' });
});
