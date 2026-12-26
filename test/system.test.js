// v0.59 §v0.59.1–§v0.59.4 — getenv / random / current-inexact-milliseconds / file-size
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('getenv — value + arity + checkString rows (§v0.59.1)', () => {
  assert.strictEqual(typeof env.get('getenv')(['PATH']), 'string');
  assert.strictEqual(env.get('getenv')(['SXPR_NO_SUCH_VAR_XYZ']), false);
  assert.strictEqual(run('(define g (getenv "PATH")) (display (string? g))'), '#t\n');
  throws(() => env.get('getenv')([]), 'builtin: getenv expects 1 argument, got 0');
  throws(() => env.get('getenv')([1, 2]), 'builtin: getenv expects 1 argument, got 2');
  throws(() => env.get('getenv')([1]), 'builtin: getenv expects a string, got 1');
  throws(() => run('(getenv)'), 'builtin: getenv expects 1 argument, got 0');
});

test('random — value + arity + non-negative-integer rows (§v0.59.2)', () => {
  assert.strictEqual(env.get('random')([1]), 0);
  assert.strictEqual(env.get('random')([0]), 0);
  const r10 = env.get('random')([10]);
  assert.ok(Number.isInteger(r10) && r10 >= 0 && r10 < 10);
  const r0 = env.get('random')([]);
  assert.ok(typeof r0 === 'number' && r0 >= 0 && r0 < 1);
  assert.strictEqual(run('(display (random 1))'), '0\n');
  throws(() => env.get('random')([1, 2]), 'builtin: random expects at most 1 argument, got 2');
  throws(() => env.get('random')([-1]), 'builtin: random expects a non-negative integer, got -1');
  throws(() => env.get('random')([1.5]), 'builtin: random expects a non-negative integer, got 1.5');
  throws(() => run('(random 1 2)'), 'builtin: random expects at most 1 argument, got 2');
});

test('current-inexact-milliseconds — value + arity rows (§v0.59.3)', () => {
  const ms = env.get('current-inexact-milliseconds')([]);
  assert.ok(typeof ms === 'number' && ms > 1.7e12);
  assert.strictEqual(run('(display (number? (current-inexact-milliseconds)))'), '#t\n');
  throws(() => env.get('current-inexact-milliseconds')([1]), 'builtin: current-inexact-milliseconds expects 0 arguments, got 1');
  throws(() => run('(current-inexact-milliseconds 1)'), 'builtin: current-inexact-milliseconds expects 0 arguments, got 1');
});

test('file-size — value + arity + checkString + ENOENT rows (§v0.59.4)', () => {
  const sz = env.get('file-size')(['package.json']);
  assert.ok(typeof sz === 'number' && sz > 0);
  assert.match(run('(display (file-size "package.json"))'), /^\d+\n$/);
  throws(() => env.get('file-size')(['no-such-file.xyz']), 'builtin: file-size: no such file: no-such-file.xyz');
  throws(() => env.get('file-size')([]), 'builtin: file-size expects 1 argument, got 0');
  throws(() => env.get('file-size')([1]), 'builtin: file-size expects a string, got 1');
  throws(() => run('(file-size "no-such-file.xyz")'), 'builtin: file-size: no such file: no-such-file.xyz');
});
