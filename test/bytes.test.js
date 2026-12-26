// v0.61 §v0.61.2–§v0.61.11 — bytes family: bytes? / make-bytes / bytes-ref / bytes-set! / bytes-length / bytes-copy / bytes=? / string->bytes / bytes->string / bytes-append
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('bytes? — Bytes → #t, cross-type → #f, arity rows (§v0.61.2)', () => {
  const b = env.get('string->bytes')(['abc']);
  assert.strictEqual(env.get('bytes?')([b]), true);
  assert.strictEqual(env.get('bytes?')(['a']), false);
  assert.strictEqual(env.get('bytes?')([5]), false);
  assert.strictEqual(env.get('bytes?')([[]]), false);
  assert.strictEqual(env.get('bytes?')([env.get('vector')([1, 2])]), false);
  assert.strictEqual(run('(define b (string->bytes "abc")) (display (bytes? b))'), '#t\n');
  throws(() => env.get('bytes?')([]), 'builtin: bytes? expects 1 argument, got 0');
  throws(() => env.get('bytes?')([5, 6]), 'builtin: bytes? expects 1 argument, got 2');
});

test('make-bytes — fill rows, zero length, arity + length + fill error rows (§v0.61.3)', () => {
  assert.strictEqual(env.get('make-bytes')([3]).data.join(' '), '0 0 0');
  assert.strictEqual(env.get('make-bytes')([2, 97]).data.join(' '), '97 97');
  assert.strictEqual(env.get('make-bytes')([0]).data.join(' '), '');
  assert.strictEqual(run('(display (make-bytes 2 97))'), '#u(97 97)\n');
  throws(() => env.get('make-bytes')([]), 'builtin: make-bytes expects at least 1 argument, got 0');
  throws(() => env.get('make-bytes')([1, 2, 3]), 'builtin: make-bytes expects at most 2 arguments, got 3');
  throws(() => env.get('make-bytes')([-1]), 'builtin: make-bytes expects a non-negative integer length, got -1');
  throws(() => env.get('make-bytes')([1.5]), 'builtin: make-bytes expects a non-negative integer length, got 1.5');
  throws(() => env.get('make-bytes')(['a']), 'builtin: make-bytes expects a non-negative integer length, got a');
  throws(() => env.get('make-bytes')([2, 256]), 'builtin: make-bytes expects a byte value 0-255, got 256');
  throws(() => env.get('make-bytes')([2, -1]), 'builtin: make-bytes expects a byte value 0-255, got -1');
  throws(() => env.get('make-bytes')([2, 'a']), 'builtin: make-bytes expects a byte value 0-255, got a');
});

test('bytes-ref — valid index, non-bytes receiver raw, index rows, arity rows (§v0.61.4)', () => {
  const b = env.get('string->bytes')(['abc']);
  assert.strictEqual(env.get('bytes-ref')([b, 1]), 98);
  assert.strictEqual(run('(define b (string->bytes "abc")) (display (bytes-ref b 1))'), '98\n');
  throws(() => env.get('bytes-ref')([]), 'builtin: bytes-ref expects 2 arguments, got 0');
  throws(() => env.get('bytes-ref')([b]), 'builtin: bytes-ref expects 2 arguments, got 1');
  throws(() => env.get('bytes-ref')([b, 0, 9]), 'builtin: bytes-ref expects 2 arguments, got 3');
  throws(() => env.get('bytes-ref')(['x', 0]), 'builtin: bytes-ref expects bytes, got x');
  throws(() => env.get('bytes-ref')([b, 1.5]), 'builtin: bytes-ref expects an integer index, got 1.5');
  throws(() => env.get('bytes-ref')([b, 3]), 'builtin: bytes-ref: index out of range: 3');
  throws(() => env.get('bytes-ref')([b, -1]), 'builtin: bytes-ref: index out of range: -1');
});

test('bytes-set! — returns b, read-back, receiver/index/byte-value rows, arity rows (§v0.61.5)', () => {
  const b = env.get('string->bytes')(['abc']);
  const b2 = env.get('bytes-copy')([b]);
  const r = env.get('bytes-set!')([b2, 0, 98]);
  assert.strictEqual(r, b2);
  assert.strictEqual(env.get('bytes-ref')([b2, 0]), 98);
  assert.strictEqual(run('(define b (string->bytes "abc")) (define b2 (bytes-copy b)) (display (bytes-set! b2 0 98))'), '#u(98 98 99)\n');
  throws(() => env.get('bytes-set!')([]), 'builtin: bytes-set! expects 3 arguments, got 0');
  throws(() => env.get('bytes-set!')([b, 0]), 'builtin: bytes-set! expects 3 arguments, got 2');
  throws(() => env.get('bytes-set!')([b, 0, 97, 98]), 'builtin: bytes-set! expects 3 arguments, got 4');
  throws(() => env.get('bytes-set!')(['x', 0, 97]), 'builtin: bytes-set! expects bytes, got x');
  throws(() => env.get('bytes-set!')([b, 1.5, 97]), 'builtin: bytes-set! expects an integer index, got 1.5');
  throws(() => env.get('bytes-set!')([b, 3, 97]), 'builtin: bytes-set!: index out of range: 3');
  throws(() => env.get('bytes-set!')([b, -1, 97]), 'builtin: bytes-set!: index out of range: -1');
  throws(() => env.get('bytes-set!')([b, 0, 256]), 'builtin: bytes-set! expects a byte value 0-255, got 256');
  throws(() => env.get('bytes-set!')([b, 0, -1]), 'builtin: bytes-set! expects a byte value 0-255, got -1');
  throws(() => env.get('bytes-set!')([b, 0, 'a']), 'builtin: bytes-set! expects a byte value 0-255, got a');
  throws(() => env.get('bytes-set!')([b, 0, 1.5]), 'builtin: bytes-set! expects a byte value 0-255, got 1.5');
});

test('bytes-length — empty → 0, abc → 3, arity + type rows (§v0.61.6)', () => {
  const b = env.get('string->bytes')(['abc']);
  assert.strictEqual(env.get('bytes-length')([env.get('make-bytes')([0])]), 0);
  assert.strictEqual(env.get('bytes-length')([b]), 3);
  assert.strictEqual(run('(display (bytes-length (string->bytes "abc")))'), '3\n');
  throws(() => env.get('bytes-length')([]), 'builtin: bytes-length expects 1 argument, got 0');
  throws(() => env.get('bytes-length')([b, b]), 'builtin: bytes-length expects 1 argument, got 2');
  throws(() => env.get('bytes-length')([5]), 'builtin: bytes-length expects bytes, got 5');
  throws(() => env.get('bytes-length')(['abc']), 'builtin: bytes-length expects bytes, got abc');
});

test('bytes-copy — equal content, mutation independence, arity + type rows (§v0.61.7)', () => {
  const b = env.get('string->bytes')(['abc']);
  const c = env.get('bytes-copy')([b]);
  assert.notStrictEqual(c, b);
  assert.strictEqual(c.data.join(' '), '97 98 99');
  env.get('bytes-set!')([c, 0, 98]);
  assert.strictEqual(c.data.join(' '), '98 98 99');
  assert.strictEqual(b.data.join(' '), '97 98 99'); // the original is untouched — the copy shares nothing
  assert.strictEqual(run('(define b (string->bytes "abc")) (define c (bytes-copy b)) (display (bytes-length c))'), '3\n');
  throws(() => env.get('bytes-copy')([]), 'builtin: bytes-copy expects 1 argument, got 0');
  throws(() => env.get('bytes-copy')([b, b]), 'builtin: bytes-copy expects 1 argument, got 2');
  throws(() => env.get('bytes-copy')([5]), 'builtin: bytes-copy expects bytes, got 5');
});

test('bytes=? — equal → #t, one-byte diff → #f, length mismatch → #f, type + arity rows (§v0.61.8)', () => {
  const b = env.get('string->bytes')(['abc']);
  const a1 = env.get('make-bytes')([2, 97]);
  const a2 = env.get('make-bytes')([2, 97]);
  const a3 = env.get('make-bytes')([2, 98]);
  const a4 = env.get('make-bytes')([1, 97]);
  assert.strictEqual(env.get('bytes=?')([a1, a2]), true);
  assert.strictEqual(env.get('bytes=?')([a1, a3]), false);
  assert.strictEqual(env.get('bytes=?')([a1, a4]), false);
  assert.strictEqual(run('(display (bytes=? (string->bytes "abc") (bytes-copy (string->bytes "abc"))))'), '#t\n');
  throws(() => env.get('bytes=?')([]), 'builtin: bytes=? expects 2 arguments, got 0');
  throws(() => env.get('bytes=?')([b]), 'builtin: bytes=? expects 2 arguments, got 1');
  throws(() => env.get('bytes=?')([b, b, b]), 'builtin: bytes=? expects 2 arguments, got 3');
  throws(() => env.get('bytes=?')(['a', b]), 'builtin: bytes=? expects bytes, got a'); // a's check precedes b's
  throws(() => env.get('bytes=?')([b, 'a']), 'builtin: bytes=? expects bytes, got a');
});

test('string->bytes — ascii, two-byte UTF-8, empty, type + arity rows (§v0.61.9)', () => {
  assert.strictEqual(env.get('string->bytes')(['abc']).data.join(' '), '97 98 99');
  assert.strictEqual(env.get('string->bytes')(['é']).data.join(' '), '195 169');
  assert.strictEqual(env.get('string->bytes')(['']).data.join(' '), '');
  assert.strictEqual(run('(display (string->bytes "abc"))'), '#u(97 98 99)\n');
  throws(() => env.get('string->bytes')([]), 'builtin: string->bytes expects 1 argument, got 0');
  throws(() => env.get('string->bytes')(['a', 'b']), 'builtin: string->bytes expects 1 argument, got 2');
  throws(() => env.get('string->bytes')([5]), 'builtin: string->bytes expects a string, got 5');
});

test('bytes->string — round-trip, empty, type + arity rows (§v0.61.10)', () => {
  const b = env.get('string->bytes')(['abc']);
  assert.strictEqual(env.get('bytes->string')([b]), 'abc');
  assert.strictEqual(env.get('bytes->string')([env.get('make-bytes')([0])]), '');
  assert.strictEqual(run('(define b (string->bytes "abc")) (display (bytes->string b))'), 'abc\n');
  throws(() => env.get('bytes->string')([]), 'builtin: bytes->string expects 1 argument, got 0');
  throws(() => env.get('bytes->string')([b, b]), 'builtin: bytes->string expects 1 argument, got 2');
  throws(() => env.get('bytes->string')([5]), 'builtin: bytes->string expects bytes, got 5');
  throws(() => env.get('bytes->string')(['abc']), 'builtin: bytes->string expects bytes, got abc');
});

test('bytes-append — two args, zero args → #u(), non-bytes arg rows (§v0.61.11)', () => {
  const b = env.get('string->bytes')(['abc']);
  assert.strictEqual(env.get('bytes-append')([b, env.get('string->bytes')(['d'])]).data.join(' '), '97 98 99 100');
  assert.strictEqual(env.get('bytes-append')([]).data.join(' '), ''); // variadic — zero args is the valid #u() row
  assert.strictEqual(run('(define b (string->bytes "abc")) (define b3 (bytes-append b (string->bytes "d"))) (display b3)'), '#u(97 98 99 100)\n');
  throws(() => env.get('bytes-append')([5]), 'builtin: bytes-append expects bytes, got 5');
  throws(() => env.get('bytes-append')([b, 5]), 'builtin: bytes-append expects bytes, got 5'); // the loop checks args in order
  throws(() => env.get('bytes-append')(['a']), 'builtin: bytes-append expects bytes, got a');
});
