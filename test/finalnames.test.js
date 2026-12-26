// v0.48 §v0.48.1–§v0.48.5 — make-string, string-foldcase, eqv?, exact, inexact
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('make-string VALUE rows', () => {
  assert.strictEqual(env.get('make-string')([3, 'ab']), 'ababab'); assert.strictEqual(run('(display (make-string 3 "ab"))'), 'ababab\n');
  assert.strictEqual(env.get('make-string')([0, 'x']), ''); assert.strictEqual(run('(display (make-string 0 "x"))'), '\n');
  assert.strictEqual(env.get('make-string')([1, 'z']), 'z'); assert.strictEqual(run('(display (make-string 1 "z"))'), 'z\n');
  assert.strictEqual(env.get('make-string')([2, 'z']), 'zz'); assert.strictEqual(run('(display (make-string 2 "z"))'), 'zz\n');
});

test('string-foldcase VALUE rows', () => {
  assert.strictEqual(env.get('string-foldcase')(['Hello']), 'hello'); assert.strictEqual(run('(display (string-foldcase "Hello"))'), 'hello\n');
  assert.strictEqual(env.get('string-foldcase')(['ABC']), 'abc'); assert.strictEqual(run('(display (string-foldcase "ABC"))'), 'abc\n');
});

test('eqv? VALUE rows', () => {
  assert.strictEqual(env.get('eqv?')([1, 1]), true); assert.strictEqual(run('(display (eqv? 1 1))'), '#t\n');
  assert.strictEqual(env.get('eqv?')(['a', 'a']), true); assert.strictEqual(run('(display (eqv? "a" "a"))'), '#t\n');
  assert.strictEqual(env.get('eqv?')([1, 2]), false); assert.strictEqual(run('(display (eqv? 1 2))'), '#f\n');
});

test('exact VALUE rows', () => {
  assert.strictEqual(env.get('exact')([5]), 5); assert.strictEqual(run('(display (exact 5))'), '5\n');
  assert.strictEqual(env.get('exact')([-3.5]), -3.5); assert.strictEqual(run('(display (exact -3.5))'), '-3.5\n');
});

test('inexact VALUE rows', () => {
  assert.strictEqual(env.get('inexact')([5]), 5); assert.strictEqual(run('(display (inexact 5))'), '5\n');
});

test('make-string ERROR rows', () => {
  throws(() => env.get('make-string')([]), 'builtin: make-string expects 2 arguments, got 0', 'builtin'); throws(() => runSource('(make-string)'), 'builtin: make-string expects 2 arguments, got 0', 'builtin');
  throws(() => env.get('make-string')([1, 2, 3]), 'builtin: make-string expects 2 arguments, got 3', 'builtin'); throws(() => runSource('(make-string 1 2 3)'), 'builtin: make-string expects 2 arguments, got 3', 'builtin');
  throws(() => env.get('make-string')(['a', 1]), 'builtin: make-string expects a number, got a', 'builtin'); throws(() => runSource('(make-string "a" 1)'), 'builtin: make-string expects a number, got a', 'builtin');
  throws(() => env.get('make-string')([1, 5]), 'builtin: make-string expects a string, got 5', 'builtin'); throws(() => runSource('(make-string 1 5)'), 'builtin: make-string expects a string, got 5', 'builtin');
  throws(() => env.get('make-string')([1.5, 'a']), 'builtin: make-string expects a non-negative integer, got 1.5', 'builtin'); throws(() => runSource('(make-string 1.5 "a")'), 'builtin: make-string expects a non-negative integer, got 1.5', 'builtin');
  throws(() => env.get('make-string')([-1, 'a']), 'builtin: make-string expects a non-negative integer, got -1', 'builtin'); throws(() => runSource('(make-string -1 "a")'), 'builtin: make-string expects a non-negative integer, got -1', 'builtin');
});

test('string-foldcase ERROR rows', () => {
  throws(() => env.get('string-foldcase')([]), 'builtin: string-foldcase expects 1 argument, got 0', 'builtin'); throws(() => runSource('(string-foldcase)'), 'builtin: string-foldcase expects 1 argument, got 0', 'builtin');
  throws(() => env.get('string-foldcase')(['a', 'b']), 'builtin: string-foldcase expects 1 argument, got 2', 'builtin'); throws(() => runSource('(string-foldcase "a" "b")'), 'builtin: string-foldcase expects 1 argument, got 2', 'builtin');
  throws(() => env.get('string-foldcase')([5]), 'builtin: string-foldcase expects a string, got 5', 'builtin'); throws(() => runSource('(string-foldcase 5)'), 'builtin: string-foldcase expects a string, got 5', 'builtin');
});

test('eqv? ERROR rows', () => {
  throws(() => env.get('eqv?')([]), 'builtin: eqv? expects 2 arguments, got 0', 'builtin'); throws(() => runSource('(eqv?)'), 'builtin: eqv? expects 2 arguments, got 0', 'builtin');
  throws(() => env.get('eqv?')([1]), 'builtin: eqv? expects 2 arguments, got 1', 'builtin'); throws(() => runSource('(eqv? 1)'), 'builtin: eqv? expects 2 arguments, got 1', 'builtin');
  throws(() => env.get('eqv?')([1, 2, 3]), 'builtin: eqv? expects 2 arguments, got 3', 'builtin'); throws(() => runSource('(eqv? 1 2 3)'), 'builtin: eqv? expects 2 arguments, got 3', 'builtin');
});

test('exact ERROR rows', () => {
  throws(() => env.get('exact')([]), 'builtin: exact expects 1 argument, got 0', 'builtin'); throws(() => runSource('(exact)'), 'builtin: exact expects 1 argument, got 0', 'builtin');
  throws(() => env.get('exact')([1, 2]), 'builtin: exact expects 1 argument, got 2', 'builtin'); throws(() => runSource('(exact 1 2)'), 'builtin: exact expects 1 argument, got 2', 'builtin');
  throws(() => env.get('exact')(['a']), 'builtin: exact expects a number, got a', 'builtin'); throws(() => runSource('(exact "a")'), 'builtin: exact expects a number, got a', 'builtin');
});

test('inexact ERROR rows', () => {
  throws(() => env.get('inexact')([]), 'builtin: inexact expects 1 argument, got 0', 'builtin'); throws(() => runSource('(inexact)'), 'builtin: inexact expects 1 argument, got 0', 'builtin');
  throws(() => env.get('inexact')([1, 2]), 'builtin: inexact expects 1 argument, got 2', 'builtin'); throws(() => runSource('(inexact 1 2)'), 'builtin: inexact expects 1 argument, got 2', 'builtin');
  throws(() => env.get('inexact')(['a']), 'builtin: inexact expects a number, got a', 'builtin'); throws(() => runSource('(inexact "a")'), 'builtin: inexact expects a number, got a', 'builtin');
});

test('eqv? ≡ equal? cross-check', () => {
  const pairs = [[1, 1], [1, 2], ['a', 'a'], [[1, 2], [1, 2]]];
  for (const [x, y] of pairs) { assert.strictEqual(env.get('eqv?')([x, y]), env.get('equal?')([x, y])); }
});
