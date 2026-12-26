// v0.63 — math functions: sin cos tan asin acos atan log exp log2 log10 sinh cosh tanh cbrt hypot
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Vector, VOID } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('sin — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('sin')([0]), 0);
  assert.strictEqual(run('(display (sin 0))'), '0\n');
  assert.strictEqual(env.get('sin')([1]), Math.sin(1));
  throws(() => env.get('sin')([]), 'builtin: sin expects 1 argument, got 0');
  throws(() => env.get('sin')([1, 2]), 'builtin: sin expects 1 argument, got 2');
  throws(() => env.get('sin')(['x']), 'builtin: sin expects a number, got x');
});

test('cos — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('cos')([0]), 1);
  assert.strictEqual(run('(display (cos 0))'), '1\n');
  assert.strictEqual(env.get('cos')([1]), Math.cos(1));
  throws(() => env.get('cos')([]), 'builtin: cos expects 1 argument, got 0');
  throws(() => env.get('cos')([1, 2]), 'builtin: cos expects 1 argument, got 2');
  throws(() => env.get('cos')(['x']), 'builtin: cos expects a number, got x');
});

test('tan — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('tan')([0]), 0);
  assert.strictEqual(run('(display (tan 0))'), '0\n');
  assert.strictEqual(env.get('tan')([1]), Math.tan(1));
  throws(() => env.get('tan')([]), 'builtin: tan expects 1 argument, got 0');
  throws(() => env.get('tan')([1, 2]), 'builtin: tan expects 1 argument, got 2');
  throws(() => env.get('tan')(['x']), 'builtin: tan expects a number, got x');
});

test('asin — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('asin')([0]), 0);
  assert.strictEqual(run('(display (asin 0))'), '0\n');
  assert.strictEqual(env.get('asin')([1]), Math.asin(1));
  throws(() => env.get('asin')([]), 'builtin: asin expects 1 argument, got 0');
  throws(() => env.get('asin')([1, 2]), 'builtin: asin expects 1 argument, got 2');
  throws(() => env.get('asin')(['x']), 'builtin: asin expects a number, got x');
});

test('acos — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('acos')([1]), 0);
  assert.strictEqual(run('(display (acos 1))'), '0\n');
  assert.strictEqual(env.get('acos')([1]), Math.acos(1));
  throws(() => env.get('acos')([]), 'builtin: acos expects 1 argument, got 0');
  throws(() => env.get('acos')([1, 2]), 'builtin: acos expects 1 argument, got 2');
  throws(() => env.get('acos')(['x']), 'builtin: acos expects a number, got x');
});

test('exp — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('exp')([0]), 1);
  assert.strictEqual(run('(display (exp 0))'), '1\n');
  assert.strictEqual(env.get('exp')([1]), Math.exp(1));
  throws(() => env.get('exp')([]), 'builtin: exp expects 1 argument, got 0');
  throws(() => env.get('exp')([1, 2]), 'builtin: exp expects 1 argument, got 2');
  throws(() => env.get('exp')(['x']), 'builtin: exp expects a number, got x');
});

test('log2 — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('log2')([8]), 3);
  assert.strictEqual(run('(display (log2 8))'), '3\n');
  assert.strictEqual(env.get('log2')([1]), Math.log2(1));
  throws(() => env.get('log2')([]), 'builtin: log2 expects 1 argument, got 0');
  throws(() => env.get('log2')([1, 2]), 'builtin: log2 expects 1 argument, got 2');
  throws(() => env.get('log2')(['x']), 'builtin: log2 expects a number, got x');
});

test('log10 — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('log10')([1000]), 3);
  assert.strictEqual(run('(display (log10 1000))'), '3\n');
  assert.strictEqual(env.get('log10')([1]), Math.log10(1));
  throws(() => env.get('log10')([]), 'builtin: log10 expects 1 argument, got 0');
  throws(() => env.get('log10')([1, 2]), 'builtin: log10 expects 1 argument, got 2');
  throws(() => env.get('log10')(['x']), 'builtin: log10 expects a number, got x');
});

test('sinh — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('sinh')([0]), 0);
  assert.strictEqual(run('(display (sinh 0))'), '0\n');
  assert.strictEqual(env.get('sinh')([1]), Math.sinh(1));
  throws(() => env.get('sinh')([]), 'builtin: sinh expects 1 argument, got 0');
  throws(() => env.get('sinh')([1, 2]), 'builtin: sinh expects 1 argument, got 2');
  throws(() => env.get('sinh')(['x']), 'builtin: sinh expects a number, got x');
});

test('cosh — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('cosh')([0]), 1);
  assert.strictEqual(run('(display (cosh 0))'), '1\n');
  assert.strictEqual(env.get('cosh')([1]), Math.cosh(1));
  throws(() => env.get('cosh')([]), 'builtin: cosh expects 1 argument, got 0');
  throws(() => env.get('cosh')([1, 2]), 'builtin: cosh expects 1 argument, got 2');
  throws(() => env.get('cosh')(['x']), 'builtin: cosh expects a number, got x');
});

test('tanh — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('tanh')([0]), 0);
  assert.strictEqual(run('(display (tanh 0))'), '0\n');
  assert.strictEqual(env.get('tanh')([1]), Math.tanh(1));
  throws(() => env.get('tanh')([]), 'builtin: tanh expects 1 argument, got 0');
  throws(() => env.get('tanh')([1, 2]), 'builtin: tanh expects 1 argument, got 2');
  throws(() => env.get('tanh')(['x']), 'builtin: tanh expects a number, got x');
});

test('cbrt — value rows + arity/non-number rows (§v0.63.1)', () => {
  assert.strictEqual(env.get('cbrt')([8]), 2);
  assert.strictEqual(run('(display (cbrt 8))'), '2\n');
  assert.strictEqual(env.get('cbrt')([1]), Math.cbrt(1));
  throws(() => env.get('cbrt')([]), 'builtin: cbrt expects 1 argument, got 0');
  throws(() => env.get('cbrt')([1, 2]), 'builtin: cbrt expects 1 argument, got 2');
  throws(() => env.get('cbrt')(['x']), 'builtin: cbrt expects a number, got x');
});

test('atan — 1-arg/2-arg rows + arity rows (§v0.63.2)', () => {
  assert.strictEqual(env.get('atan')([0]), 0);
  assert.strictEqual(env.get('atan')([1]), Math.atan(1));
  assert.strictEqual(env.get('atan')([1, 1]), Math.atan2(1, 1));
  assert.strictEqual(run('(display (atan 0))'), '0\n');
  assert.strictEqual(run('(display (atan 1 1))'), '0.7853981633974483\n');
  throws(() => env.get('atan')([]), 'builtin: atan expects at least 1 argument, got 0');
  throws(() => env.get('atan')([1, 1, 1]), 'builtin: atan expects at most 2 arguments, got 3');
  throws(() => env.get('atan')(['x', 1]), 'builtin: atan expects a number, got x');
  throws(() => env.get('atan')([1, 'x']), 'builtin: atan expects a number, got x');
});

test('log — 1-arg/2-arg rows + arity rows (§v0.63.3)', () => {
  assert.strictEqual(env.get('log')([1]), 0);
  assert.strictEqual(env.get('log')([8, 2]), Math.log(8) / Math.log(2));
  assert.strictEqual(env.get('log')([8, 2]), 3);
  assert.strictEqual(run('(display (log 1))'), '0\n');
  assert.strictEqual(run('(display (log 8 2))'), '3\n');
  throws(() => env.get('log')([]), 'builtin: log expects at least 1 argument, got 0');
  throws(() => env.get('log')([1, 2, 3]), 'builtin: log expects at most 2 arguments, got 3');
  throws(() => env.get('log')(['x', 2]), 'builtin: log expects a number, got x');
  throws(() => env.get('log')([1, 'x']), 'builtin: log expects a number, got x');
});

test('hypot — value rows + arity rows (§v0.63.4)', () => {
  assert.strictEqual(env.get('hypot')([3, 4]), 5);
  assert.strictEqual(env.get('hypot')([3, 4, 12]), Math.hypot(3, 4, 12));
  assert.strictEqual(env.get('hypot')([3, 4, 12]), 13);
  assert.strictEqual(run('(display (hypot 3 4))'), '5\n');
  assert.strictEqual(run('(display (hypot 3 4 12))'), '13\n');
  throws(() => env.get('hypot')([]), 'builtin: hypot expects at least 2 arguments, got 0');
  throws(() => env.get('hypot')([3]), 'builtin: hypot expects at least 2 arguments, got 1');
  throws(() => env.get('hypot')(['x', 3]), 'builtin: hypot expects a number, got x');
  throws(() => env.get('hypot')([3, 'x']), 'builtin: hypot expects a number, got x');
});

test('domain divergence — v0.53 predicates recognize NaN/-Infinity (§v0.63.5)', () => {
  assert.strictEqual(env.get('nan?')([env.get('asin')([2])]), true);
  assert.strictEqual(run('(display (nan? (asin 2)))'), '#t\n');
  assert.strictEqual(env.get('nan?')([env.get('acos')([2])]), true);
  assert.strictEqual(run('(display (nan? (acos 2)))'), '#t\n');
  assert.strictEqual(env.get('nan?')([env.get('log')([-1])]), true);
  assert.strictEqual(run('(display (nan? (log -1)))'), '#t\n');
  assert.strictEqual(env.get('infinite?')([env.get('log')([0])]), true);
  assert.strictEqual(run('(display (infinite? (log 0)))'), '#t\n');
});