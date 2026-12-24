import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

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

test('for: zero iterations', () => {
  assert.equal(run('(for (i 3 3) i)').results[0], false);
  assert.equal(run('(for (i 5 3) i)').results[0], false);
});

test('for: one iteration', () => {
  assert.equal(run('(for (i 0 1) i)').results[0], 0);
});

test('for: many iterations (half-open range)', () => {
  assert.equal(run('(for (i 0 5) i)').results[0], 4);
  assert.equal(run('(for (i -2 2) i)').results[0], 1);
});

test('for: result is last body value of final pass', () => {
  assert.equal(run('(for (i 1 4) (* i i))').results[0], 9);
  const { results, capture } = run('(for (i 0 3) (display i) (+ i 100))');
  assert.equal(results[0], 102);
  assert.equal(capture, '0\n1\n2\n');
});

test('for: loop variable is invisible after the loop', () => {
  throws('(for (i 0 2) i)\ni', 'eval: unbound symbol: i');
});

test('for: non-integer bounds', () => {
  throws('(for (i 0.5 2) 1)', 'eval: for expects integer bounds');
  throws('(for (i 0 2.5) 1)', 'eval: for expects integer bounds');
});

test('for: arity and shape errors', () => {
  throws('(for)', 'eval: for expects at least 2 arguments, got 0');
  throws('(for 5 1)', 'eval: for expects a (symbol start end) binding list, got 5');
  throws('(for (i 0) 1)', 'eval: for expects a (symbol start end) binding list, got (i 0)');
});

test('for: empty body with iterations', () => {
  assert.equal(run('(for (i 0 5))').results[0], false);
});

test('while: zero passes', () => {
  assert.equal(run('(while #f 1)').results[0], false);
});

test('while: many passes and result value', () => {
  assert.equal(run('(define n 0)\n(while (< n 3) (set! n (+ n 1)))').results[1], 3);
  const r2 = run('(define n 0)\n(while (< n 3) (set! n (+ n 1))\nn)').results;
  assert.equal(r2[1], 3);
});

test('while: multi-body', () => {
  const { results, capture } = run('(define k 0)\n(while (< k 2) (display k) (set! k (+ k 1)))');
  assert.equal(capture, '0\n1\n');
  assert.equal(results[1], 2);
});

test('while: #t guard at MAX_WHILE_ITERATIONS', () => {
  assert.throws(
    () => run('(while #t)'),
    (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, 'eval: while exceeded 1000000 iterations');
      assert.equal(err.phase, 'eval');
      return true;
    },
  );
});

test('while: arity', () => {
  throws('(while)', 'eval: while expects at least 1 argument, got 0');
});
