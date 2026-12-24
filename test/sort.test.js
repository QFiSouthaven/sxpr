import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

const throws = (src, message) => assert.throws(() => runSource(src, { write: () => {} }), (err) => err instanceof SxprError && err.message === message);
const throwsDirect = (args, message) => assert.throws(() => env.get('sort')(args), (err) => err instanceof SxprError && err.message === message);

test('sort: numbers with builtin comparator', () => {
  assert.deepEqual(env.get('sort')([[3, 1, 2], env.get('<')]), [1, 2, 3]);
  assert.deepEqual(env.get('sort')([[3, 1, 2], env.get('>')]), [3, 2, 1]);
  const r1 = run('(sort (list 3 1 2) <)');
  assert.deepEqual(r1.results[0], [1, 2, 3]);
  const r2 = run('(sort (list 3 1 2) >)');
  assert.deepEqual(r2.results[0], [3, 2, 1]);
});

test('sort: custom lambda comparator', () => {
  const r = run('(sort (list (list 2 "b") (list 1 "a")) (lambda (a b) (< (car a) (car b))))');
  assert.deepEqual(r.results[0], [[1, 'a'], [2, 'b']]);
});

test('sort: stability', () => {
  const r1 = run('(sort (list (list 1 "a") (list 1 "b") (list 0 "z")) (lambda (a b) (< (car a) (car b))))');
  assert.deepEqual(r1.results[0], [[0, 'z'], [1, 'a'], [1, 'b']]);
  const cfSource = '(define (cf a b) #f)';
  const cf = runSource(cfSource, { write: () => {} })[0];
  assert.deepEqual(env.get('sort')([[3, 1, 2], cf]), [3, 1, 2]);
});

test('sort: empty list', () => {
  const r = run('(sort (list) <)');
  assert.deepEqual(r.results[0], []);
  assert.deepEqual(env.get('sort')([[], env.get('<')]), []);
});

test('sort: single element', () => {
  const r = run('(sort (list 1) <)');
  assert.deepEqual(r.results[0], [1]);
});

test('sort: input not mutated', () => {
  const input = [3, 1, 2];
  const out = env.get('sort')([input, env.get('<')]);
  assert.notEqual(out, input);
  assert.deepEqual(input, [3, 1, 2]);
  assert.deepEqual(out, [1, 2, 3]);
});

test('sort: non-list errors', () => {
  throwsDirect([5, env.get('<')], 'builtin: sort expects a list, got 5');
  throwsDirect([true, env.get('<')], 'builtin: sort expects a list, got #t');
  throwsDirect(['ab', env.get('<')], 'builtin: sort expects a list, got ab');
});

test('sort: non-comparator errors', () => {
  throwsDirect([[], 5], 'builtin: sort expects a comparator function, got 5');
  throwsDirect([[], [1]], 'builtin: sort expects a comparator function, got (1)');
  throws('(macro sq (x) (quote x))\n(sort (list 1) sq)', 'builtin: sort expects a comparator function, got #<macro sq>');
});

test('sort: arity errors', () => {
  throwsDirect([[]], 'builtin: sort expects 2 arguments, got 1');
  throwsDirect([[], env.get('<'), 1], 'builtin: sort expects 2 arguments, got 3');
  throwsDirect([], 'builtin: sort expects 2 arguments, got 0');
});

test('sort: comparator error propagation', () => {
  throws('(sort (list 1 2) (lambda (a b) (error "cmp")))', 'user: cmp');
  throws('(sort (list 1 2) (lambda (a) #f))', 'eval: closure expects 1 argument(s), got 2');
  const r = run('(try (sort (list 1 2) (lambda (a b) (bogus))))');
  assert.strictEqual(r.results[0], 'eval: unbound symbol: bogus');
});

test('sort: lambda comparator via apply', () => {
  const r = run('(sort (list 3 1 2) (lambda (a b) (< a b)))');
  assert.deepEqual(r.results[0], [1, 2, 3]);
});

test('sort: display capture', () => {
  const r = run('(display (sort (list 3 1 2) <))');
  assert.strictEqual(r.capture, '(1 2 3)\n');
});
