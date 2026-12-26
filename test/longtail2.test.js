// v0.65 — exact?, inexact?, integer-sqrt (long-tail parity #2)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { VOID } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('exact? — value rows (§v0.65.1)', () => {
  const exactQFn = env.get('exact?');
  assert.strictEqual(exactQFn([5]), true);
  assert.strictEqual(exactQFn([5.5]), true);
  assert.strictEqual(exactQFn(["x"]), false);
  assert.strictEqual(exactQFn([VOID]), false);
});

test('exact? — arity rows (§v0.65.1)', () => {
  const exactQFn = env.get('exact?');
  throws(() => exactQFn([]), 'builtin: exact? expects 1 argument, got 0');
  throws(() => exactQFn([1, 2]), 'builtin: exact? expects 1 argument, got 2');
});

test('exact? — runSource rows (§v0.65.1)', () => {
  assert.strictEqual(run('(display (exact? 5))'), '#t\n');
  assert.strictEqual(run('(display (exact? 5.5))'), '#t\n');
  assert.strictEqual(run('(display (exact? "x"))'), '#f\n');
});

test('inexact? — value rows (§v0.65.1)', () => {
  const inexactQFn = env.get('inexact?');
  assert.strictEqual(inexactQFn([5]), true);
  assert.strictEqual(inexactQFn(["x"]), false);
  assert.strictEqual(inexactQFn([VOID]), false);
});

test('inexact? — arity rows (§v0.65.1)', () => {
  const inexactQFn = env.get('inexact?');
  throws(() => inexactQFn([]), 'builtin: inexact? expects 1 argument, got 0');
  throws(() => inexactQFn([1, 2]), 'builtin: inexact? expects 1 argument, got 2');
});

test('inexact? — runSource rows (§v0.65.1)', () => {
  assert.strictEqual(run('(display (inexact? 5))'), '#t\n');
  assert.strictEqual(run('(display (inexact? "x"))'), '#f\n');
});

test('integer-sqrt — value rows (§v0.65.1)', () => {
  const sqrtFn = env.get('integer-sqrt');
  assert.strictEqual(sqrtFn([25]), 5);
  assert.strictEqual(sqrtFn([26]), 5);
  assert.strictEqual(sqrtFn([0]), 0);
  assert.strictEqual(sqrtFn([100]), 10);
  assert.strictEqual(sqrtFn([2]), 1);
});

test('integer-sqrt — arity rows (§v0.65.1)', () => {
  const sqrtFn = env.get('integer-sqrt');
  throws(() => sqrtFn([]), 'builtin: integer-sqrt expects 1 argument, got 0');
  throws(() => sqrtFn([1, 2]), 'builtin: integer-sqrt expects 1 argument, got 2');
});

test('integer-sqrt — type/gate rows (§v0.65.1)', () => {
  const sqrtFn = env.get('integer-sqrt');
  throws(() => sqrtFn(['x']), 'builtin: integer-sqrt expects a number, got x');
  throws(() => sqrtFn([-1]), 'builtin: integer-sqrt expects a non-negative integer, got -1');
  throws(() => sqrtFn([4.5]), 'builtin: integer-sqrt expects a non-negative integer, got 4.5');
});

test('integer-sqrt — runSource rows (§v0.65.1)', () => {
  assert.strictEqual(run('(display (integer-sqrt 25))'), '5\n');
  assert.strictEqual(run('(display (integer-sqrt 26))'), '5\n');
  assert.strictEqual(run('(display (integer-sqrt 0))'), '0\n');
  assert.strictEqual(run('(display (integer-sqrt 100))'), '10\n');
  assert.strictEqual(run('(display (integer-sqrt 2))'), '1\n');
});

test('lattice relation — exact? ≡ number? ≡ inexact? (§v0.65.1)', () => {
  const values = [5, 5.5, 'x', VOID];
  const exactQFn = env.get('exact?');
  const numberQFn = env.get('number?');
  const inexactQFn = env.get('inexact?');

  for (const v of values) {
    assert.strictEqual(exactQFn([v]), numberQFn([v]));
    assert.strictEqual(inexactQFn([v]), numberQFn([v]));
  }
});
