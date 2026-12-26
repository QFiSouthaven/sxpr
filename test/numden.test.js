// v0.54 §v0.54.1–§v0.54.2 — numerator, denominator
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('numerator — value rows (§v0.54.1)', () => {
  assert.strictEqual(env.get('numerator')([3.5]), 7);
  assert.strictEqual(env.get('numerator')([-3.5]), -7);
  assert.strictEqual(env.get('numerator')([5]), 5);
  assert.strictEqual(env.get('numerator')([0]), 0);
  assert.strictEqual(env.get('numerator')([0.1]), 1);
  assert.strictEqual(env.get('numerator')([2.25]), 9);
  assert.strictEqual(env.get('numerator')([1e-7]), 1);
  assert.strictEqual(run('(display (numerator -0))'), '0\n');
  assert.strictEqual(run('(display (numerator 3.5))'), '7\n');
  assert.strictEqual(run('(display (numerator -3.5))'), '-7\n');
  assert.strictEqual(run('(display (numerator 5))'), '5\n');
  assert.strictEqual(run('(display (numerator 0.1))'), '1\n');
  assert.strictEqual(run('(display (numerator 2.25))'), '9\n');
});

test('denominator — value rows (§v0.54.2)', () => {
  assert.strictEqual(env.get('denominator')([3.5]), 2);
  assert.strictEqual(env.get('denominator')([-3.5]), 2);
  assert.strictEqual(env.get('denominator')([5]), 1);
  assert.strictEqual(env.get('denominator')([0]), 1);
  assert.strictEqual(env.get('denominator')([0.1]), 10);
  assert.strictEqual(env.get('denominator')([2.25]), 4);
  assert.strictEqual(env.get('denominator')([1e-7]), 10000000);
  assert.strictEqual(run('(display (denominator 3.5))'), '2\n');
  assert.strictEqual(run('(display (denominator -3.5))'), '2\n');
  assert.strictEqual(run('(display (denominator 5))'), '1\n');
  assert.strictEqual(run('(display (denominator 0.1))'), '10\n');
  assert.strictEqual(run('(display (denominator 2.25))'), '4\n');
});

test('ERROR rows — §v0.54.6 exact table (numerator, denominator)', () => {
  for (const N of ['numerator', 'denominator']) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => env.get(N)([1, 2]), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => run(`(${N} 1 2)`), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => env.get(N)([1, 2, 3]), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => run(`(${N} 1 2 3)`), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => env.get(N)(['x']), `builtin: ${N} expects a finite number, got x`);
    throws(() => run(`(${N} "x")`), `builtin: ${N} expects a finite number, got x`);
    throws(() => env.get(N)(['a']), `builtin: ${N} expects a finite number, got a`);
    throws(() => run(`(${N} (quote a))`), `builtin: ${N} expects a finite number, got a`);
    throws(() => env.get(N)([[]]), `builtin: ${N} expects a finite number, got ()`);
    throws(() => run(`(${N} (quote ()))`), `builtin: ${N} expects a finite number, got ()`);
    throws(() => env.get(N)([true]), `builtin: ${N} expects a finite number, got #t`);
    throws(() => run(`(${N} #t)`), `builtin: ${N} expects a finite number, got #t`);
    throws(() => env.get(N)([env.get('void')([])]), `builtin: ${N} expects a finite number, got #<void>`);
    throws(() => run(`(${N} (void))`), `builtin: ${N} expects a finite number, got #<void>`);
    throws(() => env.get(N)([NaN]), `builtin: ${N} expects a finite number, got NaN`);
    throws(() => run(`(${N} (string->number "NaN"))`), 'builtin: string->number: not a number: NaN'); // v0.13 contract — string->number's NaN guard (src/builtins.js:507) throws before the destructor runs, so the composed call surfaces string->number's message; the destructor's own NaN row is the direct call above
    throws(() => env.get(N)([Infinity]), `builtin: ${N} expects a finite number, got Infinity`);
    throws(() => run(`(${N} (string->number "Infinity"))`), `builtin: ${N} expects a finite number, got Infinity`);
    throws(() => env.get(N)([-Infinity]), `builtin: ${N} expects a finite number, got -Infinity`);
    throws(() => run(`(${N} (string->number "-Infinity"))`), `builtin: ${N} expects a finite number, got -Infinity`);
  }
});
