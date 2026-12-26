// v0.67 — the stream family (stream, stream-null, stream-null?, stream-cons, stream-car, stream-cdr, stream-ref, stream->list, stream-length, stream-take, stream-drop, stream-map, stream-filter, stream-append, stream-reverse)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Stream, VOID, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('stream — variadic construction + empty identity (§v0.67.2)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.ok(s instanceof Stream);
  assert.strictEqual(format(s), '#<stream 1 2 3 4>');
  assert.strictEqual(format(env.get('stream')([1])), '#<stream 1>');
  assert.strictEqual(format(env.get('stream')([])), '#<stream>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display s)'), '#<stream 1 2 3 4>\n');
  assert.strictEqual(env.get('eq?')([env.get('stream')([]), env.get('stream-null')([])]), true);
});

test('stream-null — 0-arg + arity (§v0.67.3)', () => {
  const e = env.get('stream-null')([]);
  assert.ok(e instanceof Stream);
  assert.strictEqual(format(e), '#<stream>');
  assert.strictEqual(run('(display (stream-null))'), '#<stream>\n');
  throws(() => env.get('stream-null')([1]), 'builtin: stream-null expects 0 arguments, got 1');
  throws(() => env.get('stream-null')([1, 2]), 'builtin: stream-null expects 0 arguments, got 2');
});

test('stream-null? — empty/non-empty/non-stream/arity (§v0.67.4)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(env.get('stream-null?')([env.get('stream-null')([])]), true);
  assert.strictEqual(env.get('stream-null?')([s]), false);
  assert.strictEqual(env.get('stream-null?')([5]), false);
  assert.strictEqual(env.get('stream-null?')([VOID]), false);
  assert.strictEqual(env.get('stream-null?')([env.get('vector')([1])]), false);
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream-null? s))'), '#f\n');
  throws(() => env.get('stream-null?')([]), 'builtin: stream-null? expects 1 argument, got 0');
  throws(() => env.get('stream-null?')([1, 2]), 'builtin: stream-null? expects 1 argument, got 2');
});

test('stream-cons — value + stream, non-stream tail, arity (§v0.67.5)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-cons')([0, s])), '#<stream 0 1 2 3 4>');
  assert.strictEqual(format(env.get('stream-cons')([1, env.get('stream-null')([])])), '#<stream 1>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list (stream-cons 0 s)))'), '(0 1 2 3 4)\n');
  throws(() => env.get('stream-cons')([1, 5]), 'builtin: stream-cons expects a stream, got 5');
  throws(() => env.get('stream-cons')([1, 'x']), 'builtin: stream-cons expects a stream, got x');
  throws(() => env.get('stream-cons')([1, [1, 2]]), 'builtin: stream-cons expects a stream, got (1 2)');
  throws(() => env.get('stream-cons')([1]), 'builtin: stream-cons expects 2 arguments, got 1');
  throws(() => env.get('stream-cons')([1, 2, 3]), 'builtin: stream-cons expects 2 arguments, got 3');
});

test('stream-car / stream-cdr — values + non-empty error + arity (§v0.67.6–7)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(env.get('stream-car')([s]), 1);
  assert.strictEqual(format(env.get('stream-cdr')([s])), '#<stream 2 3 4>');
  assert.strictEqual(format(env.get('stream-cdr')([env.get('stream-cons')([1, env.get('stream-null')([])])])), '#<stream>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream-car s)) (display (stream-cdr s))'), '1\n#<stream 2 3 4>\n');
  throws(() => env.get('stream-car')([5]), 'builtin: stream-car expects a non-empty stream, got 5');
  throws(() => env.get('stream-car')([VOID]), 'builtin: stream-car expects a non-empty stream, got #<void>');
  throws(() => env.get('stream-car')([[1]]), 'builtin: stream-car expects a non-empty stream, got (1)');
  throws(() => env.get('stream-car')([env.get('stream-null')([])]), 'builtin: stream-car expects a non-empty stream, got #<stream>');
  throws(() => env.get('stream-car')([]), 'builtin: stream-car expects 1 argument, got 0');
  throws(() => env.get('stream-car')([1, 2]), 'builtin: stream-car expects 1 argument, got 2');
  throws(() => env.get('stream-cdr')([5]), 'builtin: stream-cdr expects a non-empty stream, got 5');
  throws(() => env.get('stream-cdr')([env.get('stream-null')([])]), 'builtin: stream-cdr expects a non-empty stream, got #<stream>');
  throws(() => env.get('stream-cdr')([]), 'builtin: stream-cdr expects 1 argument, got 0');
  throws(() => env.get('stream-cdr')([1, 2]), 'builtin: stream-cdr expects 1 argument, got 2');
});

test('stream-ref — in-range + out-of-range + arity (§v0.67.8)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(env.get('stream-ref')([s, 0]), 1);
  assert.strictEqual(env.get('stream-ref')([s, 2]), 3);
  assert.strictEqual(env.get('stream-ref')([s, 3]), 4);
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream-ref s 2))'), '3\n');
  throws(() => env.get('stream-ref')([s, 4]), 'builtin: stream-ref: index out of range: 4');
  throws(() => env.get('stream-ref')([s, -1]), 'builtin: stream-ref: index out of range: -1');
  throws(() => env.get('stream-ref')([env.get('stream-null')([]), 0]), 'builtin: stream-ref: index out of range: 0');
  throws(() => env.get('stream-ref')([s, 1.5]), 'builtin: stream-ref expects an integer index, got 1.5');
  throws(() => env.get('stream-ref')([s, 'x']), 'builtin: stream-ref expects an integer index, got x');
  throws(() => env.get('stream-ref')([5, 0]), 'builtin: stream-ref expects a stream, got 5');
  throws(() => env.get('stream-ref')([s]), 'builtin: stream-ref expects 2 arguments, got 1');
  throws(() => env.get('stream-ref')([s, 1, 2]), 'builtin: stream-ref expects 2 arguments, got 3');
});

test('stream->list — fresh copy + arity (§v0.67.9)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  const l = env.get('stream->list')([s]);
  assert.deepEqual(l, [1, 2, 3, 4]);
  l.push(5);
  assert.strictEqual(s.items.length, 4);
  assert.strictEqual(format(env.get('stream->list')([env.get('stream-null')([])])), '()');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list s))'), '(1 2 3 4)\n');
  throws(() => env.get('stream->list')([]), 'builtin: stream->list expects 1 argument, got 0');
  throws(() => env.get('stream->list')([s, 2]), 'builtin: stream->list expects 1 argument, got 2');
  throws(() => env.get('stream->list')([5]), 'builtin: stream->list expects a stream, got 5');
});

test('stream-length — values + arity (§v0.67.10)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(env.get('stream-length')([s]), 4);
  assert.strictEqual(env.get('stream-length')([env.get('stream-null')([])]), 0);
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream-length s))'), '4\n');
  throws(() => env.get('stream-length')([]), 'builtin: stream-length expects 1 argument, got 0');
  throws(() => env.get('stream-length')([s, 2]), 'builtin: stream-length expects 1 argument, got 2');
  throws(() => env.get('stream-length')([5]), 'builtin: stream-length expects a stream, got 5');
});

test('stream-take / stream-drop — short streams + count errors + arity (§v0.67.11–12)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-take')([s, 2])), '#<stream 1 2>');
  assert.strictEqual(format(env.get('stream-take')([s, 0])), '#<stream>');
  assert.strictEqual(format(env.get('stream-take')([s, 10])), '#<stream 1 2 3 4>');
  assert.strictEqual(format(env.get('stream-drop')([s, 2])), '#<stream 3 4>');
  assert.strictEqual(format(env.get('stream-drop')([s, 0])), '#<stream 1 2 3 4>');
  assert.strictEqual(format(env.get('stream-drop')([s, 4])), '#<stream>');
  assert.strictEqual(format(env.get('stream-drop')([s, 10])), '#<stream>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list (stream-take s 2))) (display (stream->list (stream-drop s 2)))'), '(1 2)\n(3 4)\n');
  throws(() => env.get('stream-take')([s, 1.5]), 'builtin: stream-take expects an integer, got 1.5');
  throws(() => env.get('stream-take')([s, -1]), 'builtin: stream-take: count must be non-negative, got -1');
  throws(() => env.get('stream-take')([5, 1]), 'builtin: stream-take expects a stream, got 5');
  throws(() => env.get('stream-take')([s]), 'builtin: stream-take expects 2 arguments, got 1');
  throws(() => env.get('stream-take')([s, 1, 2]), 'builtin: stream-take expects 2 arguments, got 3');
  throws(() => env.get('stream-drop')([s, 1.5]), 'builtin: stream-drop expects an integer, got 1.5');
  throws(() => env.get('stream-drop')([s, -1]), 'builtin: stream-drop: count must be non-negative, got -1');
  throws(() => env.get('stream-drop')([5, 1]), 'builtin: stream-drop expects a stream, got 5');
  throws(() => env.get('stream-drop')([s]), 'builtin: stream-drop expects 2 arguments, got 1');
  throws(() => env.get('stream-drop')([s, 1, 2]), 'builtin: stream-drop expects 2 arguments, got 3');
});

test('stream-map — f-before-stream order + arity (§v0.67.13)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-map')([env.get('abs'), s])), '#<stream 1 2 3 4>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream-map (lambda (x) (* x x)) s))'), '#<stream 1 4 9 16>\n');
  assert.strictEqual(run('(display (stream-map odd? (stream 1 2 3)))'), '#<stream #t #f #t>\n');
  throws(() => env.get('stream-map')([5, s]), 'builtin: stream-map expects a function, got 5');
  throws(() => env.get('stream-map')([5, 5]), 'builtin: stream-map expects a function, got 5');
  throws(() => env.get('stream-map')([env.get('abs'), 5]), 'builtin: stream-map expects a stream, got 5');
  throws(() => env.get('stream-map')([env.get('abs')]), 'builtin: stream-map expects 2 arguments, got 1');
  throws(() => env.get('stream-map')([env.get('abs'), s, 2]), 'builtin: stream-map expects 2 arguments, got 3');
  throws(() => env.get('stream-map')([env.get('car'), s]), 'eval: car expects a list, got 1', 'eval');
});

test('stream-filter — truthiness convention + arity (§v0.67.14)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-filter')([env.get('odd?'), s])), '#<stream 1 3>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list (stream-filter odd? s)))'), '(1 3)\n');
  assert.strictEqual(run('(define f (lambda (x) 0)) (display (stream->list (stream-filter f (stream 1 2))))'), '(1 2)\n');
  assert.strictEqual(run('(define f (lambda (x) #f)) (display (stream->list (stream-filter f (stream 1 2))))'), '()\n');
  throws(() => env.get('stream-filter')([5, s]), 'builtin: stream-filter expects a function, got 5');
  throws(() => env.get('stream-filter')([5, 5]), 'builtin: stream-filter expects a function, got 5');
  throws(() => env.get('stream-filter')([env.get('odd?'), 5]), 'builtin: stream-filter expects a stream, got 5');
  throws(() => env.get('stream-filter')([env.get('odd?')]), 'builtin: stream-filter expects 2 arguments, got 1');
  throws(() => env.get('stream-filter')([env.get('odd?'), s, 2]), 'builtin: stream-filter expects 2 arguments, got 3');
});

test('stream-append — multi-arg + zero-arg + per-arg error, no arity error (§v0.67.15)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-append')([s, s])), '#<stream 1 2 3 4 1 2 3 4>');
  assert.strictEqual(format(env.get('stream-append')([s, env.get('stream-null')([])])), '#<stream 1 2 3 4>');
  const e = env.get('stream-append')([]);
  assert.strictEqual(format(e), '#<stream>');
  assert.strictEqual(env.get('eq?')([e, env.get('stream-null')([])]), true);
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list (stream-append s s)))'), '(1 2 3 4 1 2 3 4)\n');
  throws(() => env.get('stream-append')([5]), 'builtin: stream-append expects a stream, got 5');
  throws(() => env.get('stream-append')([s, 5]), 'builtin: stream-append expects a stream, got 5');
  throws(() => env.get('stream-append')([[1]]), 'builtin: stream-append expects a stream, got (1)');
});

test('stream-reverse — value + arity (§v0.67.16)', () => {
  const s = env.get('stream')([1, 2, 3, 4]);
  assert.strictEqual(format(env.get('stream-reverse')([s])), '#<stream 4 3 2 1>');
  assert.strictEqual(format(env.get('stream-reverse')([env.get('stream-null')([])])), '#<stream>');
  assert.strictEqual(run('(define s (stream 1 2 3 4)) (display (stream->list (stream-reverse s)))'), '(4 3 2 1)\n');
  throws(() => env.get('stream-reverse')([]), 'builtin: stream-reverse expects 1 argument, got 0');
  throws(() => env.get('stream-reverse')([s, 2]), 'builtin: stream-reverse expects 1 argument, got 2');
  throws(() => env.get('stream-reverse')([5]), 'builtin: stream-reverse expects a stream, got 5');
});

test('format — Stream branch (§v0.67.1)', () => {
  assert.strictEqual(format(new Stream([1, 2, 3])), '#<stream 1 2 3>');
  assert.strictEqual(format(new Stream([1])), '#<stream 1>');
  assert.strictEqual(format(new Stream([])), '#<stream>');
  assert.strictEqual(run('(display (stream 1 2 3))'), '#<stream 1 2 3>\n');
  assert.strictEqual(run('(display (stream))'), '#<stream>\n');
});
