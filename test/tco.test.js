import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';
import { readFileSync } from 'node:fs';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message) =>
  assert.throws(() => run(src), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, message);
    return true;
  });

test('TCO: deep self-tail recursion returns without guard error', () => {
  const { results } = run('(define (down n) (if (= n 0) 0 (down (- n 1))))\n(down 20000)');
  assert.equal(results[1], 0);
});

test('TCO: mutual tail recursion', () => {
  const odd = run(
    '(define (even? n) (if (= n 0) #t (odd? (- n 1))))\n(define (odd? n) (if (= n 0) #f (even? (- n 1))))\n(even? 10001)',
  );
  assert.equal(odd.results[2], false);
  const even = run(
    '(define (even? n) (if (= n 0) #t (odd? (- n 1))))\n(define (odd? n) (if (= n 0) #f (even? (- n 1))))\n(even? 10000)',
  );
  assert.equal(even.results[2], true);
});

test('TCO: tail call in a multi-expression body', () => {
  const { results } = run('(define (g n) (+ 0 0) (if (= n 0) 0 (g (- n 1))))\n(g 5000)');
  assert.equal(results[1], 0);
});

test('non-tail runaway still throws the v0.1 guard error (MAX_TAIL_ITERATIONS)', () => {
  throws('(define (boom n) (boom (+ n 1)))\n(boom 0)', 'eval: maximum recursion depth exceeded');
  assert.throws(
    () => run('(define (boom n) (boom (+ n 1)))\n(boom 0)'),
    (err) =>
      err instanceof SxprError &&
      err.message === 'eval: maximum recursion depth exceeded' &&
      !(err instanceof RangeError),
  );
});

test('non-tail nesting beyond MAX_DEPTH throws', () => {
  throws(
    '(define (f x) x)\n' + '('.repeat(1001) + 'f 0' + ')'.repeat(1001),
    'eval: maximum recursion depth exceeded',
  );
  const { results } = run('(define (f x) x)\n' + '('.repeat(1000) + 'f 0' + ')'.repeat(1000));
  assert.equal(results[1], 0);
});

test('set! errors', () => {
  throws('(set! missing 1)', 'eval: set!: unbound symbol: missing');
  throws('(set! 5 1)', 'eval: set! expects a symbol as its first argument, got 5');
  throws('(define x 1)\n(set! x)', 'eval: set! expects 2 arguments, got 1');
});

test('set! mutates the owning outer frame and returns the new value', () => {
  const { results } = run('(define x 1)\n(define (bump) (set! x (+ x 1)))\n(bump)\nx');
  assert.equal(results[2], 2);
  assert.equal(results[3], 2);
  const direct = run('(define y 1)\n(set! y 2)\ny');
  assert.equal(direct.results[1], 2);
  assert.equal(direct.results[2], 2);
});

test('let scoping: parallel, new scope, last value', () => {
  const shadow = run('(define x 1)\n(let ((x 2)) x)\nx');
  assert.equal(shadow.results[0], 1);
  assert.equal(shadow.results[1], 2);
  assert.equal(shadow.results[2], 1);
  assert.equal(run('(define x 1)\n(let ((x 2) (y x)) y)').results[1], 1);
  assert.equal(run('(let ((a 1) (b 2)) (+ a b) (* a b))').results[0], 2);
  assert.equal(run('(let ((a 1)))').results[0], false);
  assert.equal(run('(define (f x) (let ((x (* x 2))) x))\n(f 3)').results[1], 6);
});

test('let errors', () => {
  throws('(let)', 'eval: let expects at least 2 arguments, got 0');
  throws('(let x 1)', 'eval: let expects a list of bindings, got x');
  throws('(let ((1 2)) 3)', 'eval: let binding must be a (symbol expr) pair, got (1 2)');
});

test('cond: first truthy clause, else-last, truthiness', () => {
  assert.equal(run('(cond (#f 1) ((> 2 1) 2 3) (else 4))').results[0], 3);
  assert.equal(run('(cond (#f 1))').results[0], false);
  assert.equal(run('(cond (else "fallback"))').results[0], 'fallback');
  assert.equal(run('(cond (0 "zero-is-truthy"))').results[0], 'zero-is-truthy');
  throws('(cond)', 'eval: cond expects at least 1 argument, got 0');
  throws('(cond 5)', 'eval: cond clause must be a list, got 5');
  throws('(cond (else 1) (#f 2))', 'eval: cond: else clause must be last');
});

test('when/unless', () => {
  assert.equal(run('(when #t 1 2)').results[0], 2);
  assert.deepEqual(run('(when #f 1)').results[0], []);
  assert.equal(run('(unless #f 1 2)').results[0], 2);
  assert.deepEqual(run('(unless #t)').results[0], []);
  throws('(when)', 'eval: when expects at least 1 argument, got 0');
  throws('(unless)', 'eval: unless expects at least 1 argument, got 0');
});

test('begin', () => {
  assert.equal(run('(begin 1 2 3)').results[0], 3);
  assert.equal(run('(begin)').results[0], false);
  assert.equal(run('(define x 1)\n(begin (set! x 2) x)').results[1], 2);
});

test('examples/v02.sxpr produces its pinned capture', () => {
  const src = readFileSync(new URL('../examples/v02.sxpr', import.meta.url), 'utf8');
  assert.equal(
    run(src).capture,
    '0\n1\n1\n5\n5\n3\n10\nbig\nfallback\nyes\n()\n5\nfoobar\n\ne\nell\nlo\nMIXED\nmixed\n3\nb\n(3 2 1)\n(1 4 9)\n(3 4)\n10\n3\n',
  );
});
