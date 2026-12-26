// v0.60 §v0.60.1–§v0.60.5 — hash-set*! / hash-keys / hash-values / hash-copy / hash-clear!
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('hash-set*! — multi-pair set, zero-pair row, arity + pair + receiver errors (§v0.60.1)', () => {
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (display (hash-ref h (quote a)))'), '1\n');
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (display (hash-ref h (quote b)))'), '2\n');
  const h = env.get('make-hash')([]); const r = env.get('hash-set*!')([h, 'a', 1, 'b', 2]); assert.strictEqual(r, h); assert.strictEqual(env.get('hash-size')([h]), 2); assert.strictEqual(env.get('hash-ref')([h, 'a']), 1); assert.strictEqual(env.get('hash-ref')([h, 'b']), 2);
  const h2 = env.get('make-hash')([]); env.get('hash-set!')([h2, 'x', 9]); const r2 = env.get('hash-set*!')([h2]); assert.strictEqual(r2, h2); assert.strictEqual(env.get('hash-size')([h2]), 1); assert.strictEqual(env.get('hash-ref')([h2, 'x']), 9);
  throws(() => env.get('hash-set*!')([]), 'builtin: hash-set*! expects at least 1 argument, got 0');
  throws(() => env.get('hash-set*!')([h, 'a']), 'builtin: hash-set*! expects key/value pairs after the hash, got 1 trailing arguments');
  throws(() => env.get('hash-set*!')([5, 'a', 1]), 'builtin: hash-set*! expects a hash map, got 5');
  throws(() => run('(hash-set*!)'), 'builtin: hash-set*! expects at least 1 argument, got 0');
});

test('hash-keys — empty, after set*!, arity + receiver errors (§v0.60.2)', () => {
  assert.strictEqual(run('(define h (make-hash)) (display (hash-keys h))'), '()\n');
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (display (hash-keys h))'), '(a b)\n');
  const h = env.get('make-hash')([]); env.get('hash-set*!')([h, 'a', 1, 'b', 2]); assert.deepStrictEqual(env.get('hash-keys')([h]), ['a', 'b']);
  throws(() => env.get('hash-keys')([]), 'builtin: hash-keys expects 1 argument, got 0');
  throws(() => env.get('hash-keys')([5]), 'builtin: hash-keys expects a hash map, got 5');
});

test('hash-values — empty, after set*!, arity + receiver errors (§v0.60.3)', () => {
  assert.strictEqual(run('(define h (make-hash)) (display (hash-values h))'), '()\n');
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (display (hash-values h))'), '(1 2)\n');
  const h = env.get('make-hash')([]); env.get('hash-set*!')([h, 'a', 1, 'b', 2]); assert.deepStrictEqual(env.get('hash-values')([h]), [1, 2]);
  throws(() => env.get('hash-values')([]), 'builtin: hash-values expects 1 argument, got 0');
  throws(() => env.get('hash-values')([5]), 'builtin: hash-values expects a hash map, got 5');
});

test('hash-copy — same size, mutation independence, arity + receiver errors (§v0.60.4)', () => {
  const h = env.get('make-hash')([]); env.get('hash-set*!')([h, 'a', 1, 'b', 2]); const copy = env.get('hash-copy')([h]); assert.notStrictEqual(copy, h); assert.strictEqual(env.get('hash-size')([copy]), 2);
  env.get('hash-set!')([copy, 'z', 9]); assert.strictEqual(env.get('hash-size')([h]), 2); assert.strictEqual(env.get('hash-ref')([h, 'z']), false); assert.strictEqual(env.get('hash-ref')([copy, 'z']), 9);
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (define h3 (hash-copy h)) (display (hash-size h3))'), '2\n');
  throws(() => env.get('hash-copy')([]), 'builtin: hash-copy expects 1 argument, got 0');
  throws(() => env.get('hash-copy')([5]), 'builtin: hash-copy expects a hash map, got 5');
});

test('hash-clear! — size 0, original emptied, arity + receiver errors (§v0.60.5)', () => {
  const h = env.get('make-hash')([]); env.get('hash-set*!')([h, 'a', 1, 'b', 2]); const r = env.get('hash-clear!')([h]); assert.strictEqual(r, h); assert.strictEqual(env.get('hash-size')([h]), 0); assert.deepStrictEqual(env.get('hash-keys')([h]), []);
  assert.strictEqual(run('(define h (make-hash)) (hash-set*! h (quote a) 1 (quote b) 2) (define h4 (hash-clear! h)) (display (hash-size h))'), '0\n');
  throws(() => env.get('hash-clear!')([]), 'builtin: hash-clear! expects 1 argument, got 0');
  throws(() => env.get('hash-clear!')([5]), 'builtin: hash-clear! expects a hash map, got 5');
});
