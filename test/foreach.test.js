import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};
const throws = (fn, message) => assert.throws(fn, { name: 'SxprError', message });

test('for-each: call order via with-output-to-string capture', () => {
  const { results } = run('(str (with-output-to-string (for-each display (list "a" "b" "c"))))');
  assert.equal(results[0], 'a\nb\nc\n');
});

test('for-each: call order via set! accumulator', () => {
  const { results } = run('(define acc (quote ())) (for-each (lambda (x) (set! acc (cons x acc))) (quote (1 2 3))) (str acc)');
  assert.equal(results[2], '(3 2 1)');
});

test('for-each: returns #f', () => {
  const { results } = run('(str (for-each (lambda (x) x) (quote (1 2))))');
  assert.equal(results[0], '#f');
});

test('for-each: empty list returns #f with zero calls', () => {
  const { results } = run('(str (with-output-to-string (for-each display (quote ()))))');
  assert.equal(results[0], '');
});

test('for-each: non-function errors', () => {
  throws(() => env.get('for-each')([5, []]), 'builtin: for-each expects a function, got 5');
  throws(() => env.get('for-each')([[1], []]), 'builtin: for-each expects a function, got (1)');
  const [macro] = runSource('(macro m (x) x)', { write: () => {} });
  throws(() => env.get('for-each')([macro, []]), 'builtin: for-each expects a function, got #<macro m>');
});

test('for-each: non-list errors', () => {
  throws(() => env.get('for-each')([env.get('car'), 5]), 'builtin: for-each expects a list, got 5');
  throws(() => env.get('for-each')([env.get('car'), 'ab']), 'builtin: for-each expects a list, got ab');
});

test('for-each: arity errors', () => {
  throws(() => env.get('for-each')([env.get('car')]), 'builtin: for-each expects 2 arguments, got 1');
  throws(() => env.get('for-each')([env.get('car'), [], 1]), 'builtin: for-each expects 2 arguments, got 3');
});

test('for-each: error from f propagates', () => {
  throws(() => runSource('(for-each (lambda (x) (error "boom")) (quote (1 2)))', { write: () => {} }), 'user: boom');
});

test('for-each: closure-arity error surfaces from apply', () => {
  throws(() => runSource('(for-each (lambda (x y) x) (quote (1)))', { write: () => {} }), 'eval: closure expects 2 argument(s), got 1');
});
