import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message, phase = 'eval') => assert.throws(() => run(src), (err) => {
  assert.ok(err instanceof SxprError);
  assert.equal(err.message, message);
  assert.equal(err.phase, phase);
  return true;
});

test('eval over a string, single form', () => {
  assert.equal(run('(eval "(+ 1 2)")').results[0], 3);
  assert.equal(run('(eval "(str 42)")').results[0], '42');
});

test('eval over a string, several forms — last-value semantics', () => {
  assert.equal(run('(eval "(+ 1 2) (* 3 4)")').results[0], 12);
  assert.equal(run('(eval "(define a 2) (* a a) (str a)")').results[0], '2');
});

test('eval over a quoted datum', () => {
  assert.equal(run('(eval (quote (* 6 7)))').results[0], 42);
  throws('(eval (quote (1 2)))', 'eval: not a function: 1');
});

test('eval over a number', () => {
  assert.equal(run('(eval 5)').results[0], 5);
});

test('eval empty program', () => {
  throws('(eval "")', 'eval: eval: empty program');
  throws('(eval "   ")', 'eval: eval: empty program');
});

test('eval inner error propagation', () => {
  throws('(eval "(bogus 1)")', 'eval: unbound symbol: bogus');
  throws('(eval "(1 2")', 'parse: unbalanced parentheses (line 1, col 1)', 'parse');
  throws('(eval "\\"abc")', 'lex: unterminated string (line 1, col 1)', 'lex');
});

test('eval sees env bindings defined before it', () => {
  assert.equal(run('(define zz 7)\n(eval "zz")').results[1], 7);
  assert.equal(run('(define (f y) (eval (str y)))\n(f 3)').results[1], 3);
});

test('eval form arity', () => {
  throws('(eval)', 'eval: eval expects 1 argument, got 0');
  throws('(eval 1 2)', 'eval: eval expects 1 argument, got 2');
});

test('eval display capture', () => {
  const { results, capture } = run('(display (eval "(+ 1 2)"))');
  assert.equal(capture, '3\n');
  assert.equal(results[0], 3);
});
