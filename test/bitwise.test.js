// v0.56 §v0.56.1–§v0.56.5 — bit-and / bit-or / bit-xor / bit-not / arithmetic-shift
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('bit-and — value rows (§v0.56.1)', () => {
  assert.equal(env.get('bit-and')([12, 10]), 8);
  assert.equal(env.get('bit-and')([4294967296, 4294967296]), 4294967296);
  assert.equal(env.get('bit-and')([0, 0]), 0);
  assert.equal(env.get('bit-and')([7, 7]), 7);
  assert.equal(env.get('bit-and')([6, 3]), 2);
  assert.equal(run('(display (bit-and 12 10))'), '8\n');
  assert.equal(run('(display (bit-and 4294967296 4294967296))'), '4294967296\n');
  assert.equal(run('(define x (bit-and 12 10)) (display x)'), '8\n');
});

test('bit-and — arity + non-negative rows (§v0.56.1)', () => {
  throws(() => env.get('bit-and')([]), 'builtin: bit-and expects 2 arguments, got 0');
  throws(() => env.get('bit-and')([1]), 'builtin: bit-and expects 2 arguments, got 1');
  throws(() => env.get('bit-and')([1, 2, 3]), 'builtin: bit-and expects 2 arguments, got 3');
  throws(() => env.get('bit-and')([-1, 2]), 'builtin: bit-and expects a non-negative integer, got -1');
  throws(() => env.get('bit-and')([1, -1]), 'builtin: bit-and expects a non-negative integer, got -1');
  throws(() => env.get('bit-and')([1.5, 2]), 'builtin: bit-and expects a non-negative integer, got 1.5');
  throws(() => env.get('bit-and')([1, 1.5]), 'builtin: bit-and expects a non-negative integer, got 1.5');
  throws(() => env.get('bit-and')(['x', 2]), 'builtin: bit-and expects a non-negative integer, got x');
  throws(() => run('(bit-and)'), 'builtin: bit-and expects 2 arguments, got 0');
  throws(() => run('(bit-and 1 -1)'), 'builtin: bit-and expects a non-negative integer, got -1');
});

test('bit-or — value rows (§v0.56.2)', () => {
  assert.equal(env.get('bit-or')([12, 10]), 14);
  assert.equal(env.get('bit-or')([4294967296, 1]), 4294967297);
  assert.equal(env.get('bit-or')([0, 0]), 0);
  assert.equal(env.get('bit-or')([6, 3]), 7);
  assert.equal(run('(display (bit-or 12 10))'), '14\n');
  assert.equal(run('(display (bit-or 4294967296 1))'), '4294967297\n');
});

test('bit-or — arity + non-negative rows (§v0.56.2)', () => {
  throws(() => env.get('bit-or')([]), 'builtin: bit-or expects 2 arguments, got 0');
  throws(() => env.get('bit-or')([1]), 'builtin: bit-or expects 2 arguments, got 1');
  throws(() => env.get('bit-or')([1, 2, 3]), 'builtin: bit-or expects 2 arguments, got 3');
  throws(() => env.get('bit-or')([-1, 2]), 'builtin: bit-or expects a non-negative integer, got -1');
  throws(() => env.get('bit-or')([1, -1]), 'builtin: bit-or expects a non-negative integer, got -1');
  throws(() => env.get('bit-or')([1, 1.5]), 'builtin: bit-or expects a non-negative integer, got 1.5');
  throws(() => run('(bit-or)'), 'builtin: bit-or expects 2 arguments, got 0');
  throws(() => run('(bit-or 1 -1)'), 'builtin: bit-or expects a non-negative integer, got -1');
});

test('bit-xor — value rows (§v0.56.3)', () => {
  assert.equal(env.get('bit-xor')([12, 10]), 6);
  assert.equal(env.get('bit-xor')([4294967296, 0]), 4294967296);
  assert.equal(env.get('bit-xor')([5, 5]), 0);
  assert.equal(env.get('bit-xor')([0, 7]), 7);
  assert.equal(run('(display (bit-xor 12 10))'), '6\n');
  assert.equal(run('(display (bit-xor 4294967296 0))'), '4294967296\n');
});

test('bit-xor — arity + non-negative rows (§v0.56.3)', () => {
  throws(() => env.get('bit-xor')([]), 'builtin: bit-xor expects 2 arguments, got 0');
  throws(() => env.get('bit-xor')([1]), 'builtin: bit-xor expects 2 arguments, got 1');
  throws(() => env.get('bit-xor')([1, 2, 3]), 'builtin: bit-xor expects 2 arguments, got 3');
  throws(() => env.get('bit-xor')([-1, 2]), 'builtin: bit-xor expects a non-negative integer, got -1');
  throws(() => env.get('bit-xor')([1, -1]), 'builtin: bit-xor expects a non-negative integer, got -1');
  throws(() => env.get('bit-xor')([1, 1.5]), 'builtin: bit-xor expects a non-negative integer, got 1.5');
  throws(() => run('(bit-xor)'), 'builtin: bit-xor expects 2 arguments, got 0');
  throws(() => run('(bit-xor 1 -1)'), 'builtin: bit-xor expects a non-negative integer, got -1');
});

test('bit-not — value rows (§v0.56.4)', () => {
  assert.equal(env.get('bit-not')([5]), -6);
  assert.equal(env.get('bit-not')([0]), -1);
  assert.equal(env.get('bit-not')([7]), -8);
  assert.equal(env.get('bit-not')([4294967296]), -4294967297);
  assert.equal(run('(display (bit-not 5))'), '-6\n');
  assert.equal(run('(display (bit-not 0))'), '-1\n');
  assert.equal(run('(define y (bit-not 5)) (display y)'), '-6\n');
});

test('bit-not — arity + non-negative rows (§v0.56.4)', () => {
  throws(() => env.get('bit-not')([]), 'builtin: bit-not expects 1 argument, got 0');
  throws(() => env.get('bit-not')([1, 2]), 'builtin: bit-not expects 1 argument, got 2');
  throws(() => env.get('bit-not')([-1]), 'builtin: bit-not expects a non-negative integer, got -1');
  throws(() => env.get('bit-not')([1.5]), 'builtin: bit-not expects a non-negative integer, got 1.5');
  throws(() => env.get('bit-not')(['x']), 'builtin: bit-not expects a non-negative integer, got x');
  throws(() => run('(bit-not)'), 'builtin: bit-not expects 1 argument, got 0');
  throws(() => run('(bit-not -1)'), 'builtin: bit-not expects a non-negative integer, got -1');
});

test('arithmetic-shift — value rows (§v0.56.5)', () => {
  assert.equal(env.get('arithmetic-shift')([1, 3]), 8);
  assert.equal(env.get('arithmetic-shift')([8, -2]), 2);
  assert.equal(env.get('arithmetic-shift')([3, -1]), 1);
  assert.equal(env.get('arithmetic-shift')([5, 0]), 5);
  assert.equal(env.get('arithmetic-shift')([4294967296, 1]), 8589934592);
  assert.equal(run('(display (arithmetic-shift 1 3))'), '8\n');
  assert.equal(run('(display (arithmetic-shift 8 -2))'), '2\n');
  assert.equal(run('(display (arithmetic-shift 3 -1))'), '1\n');
  assert.equal(run('(display (arithmetic-shift 5 0))'), '5\n');
  assert.equal(run('(define shifted (arithmetic-shift 1 3)) (display shifted)'), '8\n');
});

test('arithmetic-shift — arity + non-negative + checkIntegerB rows (§v0.56.5)', () => {
  throws(() => env.get('arithmetic-shift')([]), 'builtin: arithmetic-shift expects 2 arguments, got 0');
  throws(() => env.get('arithmetic-shift')([1]), 'builtin: arithmetic-shift expects 2 arguments, got 1');
  throws(() => env.get('arithmetic-shift')([1, 2, 3]), 'builtin: arithmetic-shift expects 2 arguments, got 3');
  throws(() => env.get('arithmetic-shift')([-1, 2]), 'builtin: arithmetic-shift expects a non-negative integer, got -1');
  throws(() => env.get('arithmetic-shift')([-1.5, 2]), 'builtin: arithmetic-shift expects a non-negative integer, got -1.5');
  throws(() => env.get('arithmetic-shift')(['x', 2]), 'builtin: arithmetic-shift expects a non-negative integer, got x');
  throws(() => env.get('arithmetic-shift')([1, 1.5]), 'builtin: arithmetic-shift expects an integer, got 1.5');
  throws(() => run('(arithmetic-shift 1)'), 'builtin: arithmetic-shift expects 2 arguments, got 1');
  throws(() => run('(arithmetic-shift 1 1.5)'), 'builtin: arithmetic-shift expects an integer, got 1.5');
});
