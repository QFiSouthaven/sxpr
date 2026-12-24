import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, evaluate, Environment, installGlobals, SxprError } from '../src/index.js';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const squareSrc = `(define (square x) (* x x))
(define (hyp a b) (+ (square a) (square b)))
(display (square 7))
(display (hyp 3 4))
(display (if (> (square 5) 20) "yes" "no"))
(display (car (quote (8 9 10))))`;

const fibSrc = `(define (fib n)
  (if (< n 2)
      n
      (+ (fib (- n 1)) (fib (- n 2)))))
(display (fib 15))`;

test('define returns the closure; a bare call returns 49 and prints nothing', () => {
  const { results, capture } = run('(define (square x) (* x x))\n(square 7)');
  assert.equal(results.length, 2);
  assert.equal(results[0].constructor.name, 'Closure');
  assert.deepEqual(results[0].params, ['x']);
  assert.equal(results[1], 49);
  assert.equal(capture, '');
});

test('variadic and unary arithmetic', () => {
  assert.equal(run('(+ 1 2 3)').results[0], 6);
  assert.equal(run('(/ 10 4)').results[0], 2.5);
  assert.equal(run('(- 10)').results[0], -10);
  assert.equal(run('(/ 8)').results[0], 0.125);
});

test('if semantics: only #f is falsy; missing else yields false', () => {
  assert.equal(run('(if (> 3 2) "yes" "no")').results[0], 'yes');
  assert.equal(run('(if #f 1)').results[0], false);
  assert.equal(run('(if 0 "yes" "no")').results[0], 'yes');
});

test('code-as-data: car, cons, str over quoted lists', () => {
  assert.equal(run('(car (quote (8 9 10)))').results[0], 8);
  assert.deepEqual(run('(cons 1 (quote (2 3)))').results[0], [1, 2, 3]);
  assert.equal(run('(str (quote (1 2)))').results[0], '(1 2)');
});

test('lambda application and closure capture', () => {
  assert.equal(run('((lambda (x) (* x x)) 5)').results[0], 25);
  const { results } = run('(define f (lambda (x) (lambda (y) (+ x y))))\n((f 2) 3)');
  assert.equal(results[0].constructor.name, 'Closure');
  assert.equal(results[1], 5);
});

test('unbound symbol error', () => {
  assert.throws(
    () => run('(bogus 1)'),
    (err) => err instanceof SxprError && err.message === 'eval: unbound symbol: bogus',
  );
});

test('arity error names the operator', () => {
  assert.throws(
    () => run('(define (square x) (* x x))\n(square)'),
    (err) => err instanceof SxprError && err.message === 'eval: square expects 1 argument(s), got 0',
  );
});

test('recursion guard throws SxprError, not RangeError', () => {
  assert.throws(
    () => run('(define (boom n) (boom (+ n 1)))\n(boom 0)'),
    (err) =>
      err instanceof SxprError &&
      err.message === 'eval: maximum recursion depth exceeded' &&
      !(err instanceof RangeError),
  );
});

test('display writes through the injectable sink and returns its argument', () => {
  const { results, capture } = run('(display 42)');
  assert.equal(results[0], 42);
  assert.equal(capture, '42\n');
});

test('examples/square.sxpr produces its pinned capture', () => {
  const { capture } = run(squareSrc);
  assert.equal(capture, '49\n25\nyes\n8\n');
});

test('examples/fib.sxpr produces its pinned capture', () => {
  const { capture } = run(fibSrc);
  assert.equal(capture, '610\n');
});
