// v0.55 §v0.55.4–§v0.55.7 — complex?, integer?, exact-integer?, exact-nonnegative-integer?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('complex? — value rows (§v0.55.4)', () => {
  assert.strictEqual(env.get('complex?')([5]), true);
  assert.strictEqual(env.get('complex?')(['x']), false);
  assert.strictEqual(env.get('complex?')([NaN]), true);
  assert.strictEqual(env.get('complex?')([Infinity]), true);
  assert.strictEqual(env.get('complex?')([env.get('void')([])]), false);
  assert.strictEqual(run('(display (complex? 5))'), '#t\n');
  assert.strictEqual(run('(display (complex? "x"))'), '#f\n');
  assert.strictEqual(run('(display (complex? (/ 0 0)))'), '#t\n');
  assert.strictEqual(run('(display (complex? (string->number "Infinity")))'), '#t\n');
});

test('complex? ≡ number? cross-check (§v0.55.4)', () => {
  const values = [5, 5.5, -3, 0, -0, 3.5, NaN, Infinity, -Infinity, 2.25, 'x', true, [], env.get('void')([])];
  for (const v of values) assert.strictEqual(env.get('complex?')([v]), env.get('number?')([v]));
});

test('integer? — value rows (§v0.55.5)', () => {
  assert.strictEqual(env.get('integer?')([5]), true);
  assert.strictEqual(env.get('integer?')([5.5]), false);
  assert.strictEqual(env.get('integer?')([-0]), true);
  assert.strictEqual(env.get('integer?')([Infinity]), false);
  assert.strictEqual(env.get('integer?')([NaN]), false);
  assert.strictEqual(run('(define n55 (integer? 5)) (display n55)'), '#t\n');
  assert.strictEqual(run('(display (integer? 5.5))'), '#f\n');
  assert.strictEqual(run('(display (integer? (string->number "Infinity")))'), '#f\n');
  assert.strictEqual(run('(display (integer? (/ 0 0)))'), '#f\n');
  throws(() => env.get('integer?')(['x']), 'builtin: integer? expects a number, got x');
  throws(() => run('(integer? "x")'), 'builtin: integer? expects a number, got x');
  throws(() => env.get('integer?')(['a']), 'builtin: integer? expects a number, got a');
  throws(() => run('(integer? (quote a))'), 'builtin: integer? expects a number, got a');
  throws(() => env.get('integer?')([true]), 'builtin: integer? expects a number, got #t');
  throws(() => run('(integer? #t)'), 'builtin: integer? expects a number, got #t');
  throws(() => env.get('integer?')([env.get('void')([])]), 'builtin: integer? expects a number, got #<void>');
  throws(() => run('(integer? (void))'), 'builtin: integer? expects a number, got #<void>');
});

test('integer? ≡ exact-integer? cross-check (§v0.55.5/§v0.55.6)', () => {
  const values = [5, 5.5, -3, 0, -0, 3.5, NaN, Infinity, -Infinity, 2.25];
  for (const v of values) assert.strictEqual(env.get('integer?')([v]), env.get('exact-integer?')([v]));
});

test('exact-integer? — value rows (§v0.55.6)', () => {
  assert.strictEqual(env.get('exact-integer?')([-3]), true);
  assert.strictEqual(env.get('exact-integer?')([5]), true);
  assert.strictEqual(env.get('exact-integer?')([5.5]), false);
  assert.strictEqual(env.get('exact-integer?')([-0]), true);
  assert.strictEqual(env.get('exact-integer?')([Infinity]), false);
  assert.strictEqual(env.get('exact-integer?')([NaN]), false);
  assert.strictEqual(run('(display (exact-integer? -3))'), '#t\n');
  assert.strictEqual(run('(display (exact-integer? 5.5))'), '#f\n');
  assert.strictEqual(run('(display (exact-integer? (/ 0 0)))'), '#f\n');
  assert.strictEqual(run('(display (exact-integer? (string->number "Infinity")))'), '#f\n');
});

test('exact-nonnegative-integer? — value rows (§v0.55.7)', () => {
  assert.strictEqual(env.get('exact-nonnegative-integer?')([3]), true);
  assert.strictEqual(env.get('exact-nonnegative-integer?')([-3]), false);
  assert.strictEqual(env.get('exact-nonnegative-integer?')([0]), true);
  assert.strictEqual(env.get('exact-nonnegative-integer?')([3.5]), false);
  assert.strictEqual(env.get('exact-nonnegative-integer?')([-0]), true);
  assert.strictEqual(run('(display (exact-nonnegative-integer? 3))'), '#t\n');
  assert.strictEqual(run('(display (exact-nonnegative-integer? -3))'), '#f\n');
  assert.strictEqual(run('(display (exact-nonnegative-integer? 3.5))'), '#f\n');
  assert.strictEqual(run('(display (exact-nonnegative-integer? (/ 0 0)))'), '#f\n');
});

test('ERROR rows — §v0.55.9 exact table (arity, four predicates)', () => {
  for (const N of ['complex?', 'integer?', 'exact-integer?', 'exact-nonnegative-integer?']) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => env.get(N)([1, 2]), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => run(`(${N} 1 2)`), `builtin: ${N} expects 1 argument, got 2`);
  }
});
