import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message) => assert.throws(() => run(src), (err) => {
  assert.ok(err instanceof SxprError);
  assert.equal(err.message, message);
  return true;
});

// --- apply via builtin symbol -------------------------------------------------
test('apply: (apply + (list 1 2))', () => {
  assert.equal(run('(apply + (list 1 2))').results[0], 3);
});
test('apply: (apply * (list 2 3 4))', () => {
  assert.equal(run('(apply * (list 2 3 4))').results[0], 24);
});
test('apply: (apply - (list 10 3))', () => {
  assert.equal(run('(apply - (list 10 3))').results[0], 7);
});
test('apply: (apply + (list 1 2 3))', () => {
  assert.equal(run('(apply + (list 1 2 3))').results[0], 6);
});
test('apply: (apply str (list 42))', () => {
  assert.equal(run('(apply str (list 42))').results[0], '42');
});
test('apply: (apply list (list 1 2))', () => {
  assert.deepEqual(run('(apply list (list 1 2))').results[0], [1, 2]);
});

// --- apply via lambda literal -------------------------------------------------
test('apply: (apply (lambda (x y) (* x y)) (list 6 7))', () => {
  assert.equal(run('(apply (lambda (x y) (* x y)) (list 6 7))').results[0], 42);
});
test('apply: (apply (lambda (x) x) (list 5))', () => {
  assert.equal(run('(apply (lambda (x) x) (list 5))').results[0], 5);
});

// --- apply via defined closure ------------------------------------------------
test('apply: (define (f x) (* x x)) + (apply f (list 4))', () => {
  assert.equal(run('(define (f x) (* x x))\n(apply f (list 4))').results[1], 16);
});

// --- empty args on zero-param closure -----------------------------------------
test('apply: (apply (lambda () 42) (list))', () => {
  assert.equal(run('(apply (lambda () 42) (list))').results[0], 42);
});
test('apply: (define (answer) 42) + (apply answer (list))', () => {
  assert.equal(run('(define (answer) 42)\n(apply answer (list))').results[1], 42);
});

// --- arity error identical to the normal call ---------------------------------
test('apply: (apply f (list 1 2)) after (define (f x) x) — message identical to (f 1 2)', () => {
  throws('(define (f x) x)\n(apply f (list 1 2))', 'eval: f expects 1 argument(s), got 2');
});
test('apply: (apply (lambda (x) x) (list 1 2))', () => {
  throws('(apply (lambda (x) x) (list 1 2))', 'eval: closure expects 1 argument(s), got 2');
});
test('apply: (apply (lambda (x y) x) (list 1))', () => {
  throws('(apply (lambda (x y) x) (list 1))', 'eval: closure expects 2 argument(s), got 1');
});

// --- builtin arity error via dispatch ------------------------------------------
test('apply: (apply + (list)) — the builtin\'s own message via dispatch', () => {
  throws('(apply + (list))', 'eval: + expects at least 1 argument, got 0');
});

// --- non-function errors ---------------------------------------------------------
test('apply: (apply 5 (list 1))', () => {
  throws('(apply 5 (list 1))', 'eval: apply expects a function, got 5');
});
test('apply: (apply "x" (list))', () => {
  throws('(apply "x" (list))', 'eval: apply expects a function, got x');
});
test('apply: (apply (quote (1 2)) (list))', () => {
  throws('(apply (quote (1 2)) (list))', 'eval: apply expects a function, got (1 2)');
});
test('apply: (macro sq (x) (quote x)) + (apply sq (list 1))', () => {
  throws('(macro sq (x) (quote x))\n(apply sq (list 1))', 'eval: apply expects a function, got #<macro sq>');
});
test('apply: (apply bogus (list))', () => {
  throws('(apply bogus (list))', 'eval: unbound symbol: bogus');
});

// --- non-list args errors --------------------------------------------------------
test('apply: (apply + 5)', () => {
  throws('(apply + 5)', 'eval: apply expects a list of arguments, got 5');
});
test('apply: (apply + "ab")', () => {
  throws('(apply + "ab")', 'eval: apply expects a list of arguments, got ab');
});
test('apply: (apply + (quote 1))', () => {
  throws('(apply + (quote 1))', 'eval: apply expects a list of arguments, got 1');
});

// --- form arity --------------------------------------------------------------------
test('apply: (apply)', () => {
  throws('(apply)', 'eval: apply expects 2 arguments, got 0');
});
test('apply: (apply +)', () => {
  throws('(apply +)', 'eval: apply expects 2 arguments, got 1');
});
test('apply: (apply + (list 1) (list 2))', () => {
  throws('(apply + (list 1) (list 2))', 'eval: apply expects 2 arguments, got 3');
});

// --- args are NOT re-evaluated ------------------------------------------------------
test('apply: (apply car (list (quote (1 2)))) — args not re-evaluated', () => {
  assert.equal(run('(apply car (list (quote (1 2))))').results[0], 1);
});

// --- builtin symbol resolves through the table, not env ----------------------------
test('apply: (define + 5) + (apply + (list 1 2)) — table-first lookup ignores shadow', () => {
  assert.equal(run('(define + 5)\n(apply + (list 1 2))').results[1], 3);
});

// --- display capture ------------------------------------------------------------------
test('apply: (display (apply + (list 1 2)))', () => {
  const { results, capture } = run('(display (apply + (list 1 2)))');
  assert.equal(capture, '3\n');
  assert.equal(results[0], 3);
});
