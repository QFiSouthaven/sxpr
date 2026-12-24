import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('set-car!: basic', () => {
  assert.deepEqual(run('(define x (list 1 2))\n(set-car! x 9)').results[1], [9, 2]);
});

test('set-car!: return value is the same array instance', () => {
  const r = run('(define x (list 1 2))\n(set-car! x 9)');
  assert.equal(r.results[1], r.results[0]);
});

test('set-car!: aliasing via nested list', () => {
  const { capture } = run('(define b (list 1 2))\n(define a (list b b))\n(set-car! b 9)\n(display a)');
  assert.equal(capture, '((9 2) (9 2))\n');
});

test('set-car!: empty list error', () => {
  throws('(set-car! (quote ()) 1)', 'builtin: set-car!: cannot set car of an empty list');
});

test('set-car!: non-list error', () => {
  throws('(set-car! 5 1)', 'builtin: set-car! expects a list, got 5');
  throws('(set-car! "ab" 1)', 'builtin: set-car! expects a list, got ab');
  throws('(set-car! #t 1)', 'builtin: set-car! expects a list, got #t');
});

test('set-car!: arity error', () => {
  throws('(set-car!)', 'builtin: set-car! expects 2 arguments, got 0');
  throws('(set-car! (list 1))', 'builtin: set-car! expects 2 arguments, got 1');
  throws('(set-car! (list 1) 2 3)', 'builtin: set-car! expects 2 arguments, got 3');
});

test('set-cdr!: tail replacement', () => {
  assert.deepEqual(run('(define x (list 1 2 3))\n(set-cdr! x (list 4))').results[1], [1, 4]);
  assert.deepEqual(run('(set-cdr! (list 1 2 3) (list 4))').results[0], [1, 4]);
  assert.deepEqual(run('(set-cdr! (list 1 2 3) (list))').results[0], [1]);
});

test('set-cdr!: aliasing / same instance', () => {
  const r = run('(define x (list 1 2 3))\n(set-cdr! x (list 4))');
  assert.equal(r.results[1], r.results[0]);
  const { capture } = run('(define b (list 1 2))\n(define a (list b b))\n(set-cdr! b (list 9))\n(display a)');
  assert.equal(capture, '((1 9) (1 9))\n');
});

test('set-cdr!: non-list value error', () => {
  throws('(set-cdr! (list 1 2) 5)', 'builtin: set-cdr! expects a list value, got 5');
  throws('(set-cdr! (list 1 2) "ab")', 'builtin: set-cdr! expects a list value, got ab');
  throws('(set-cdr! (list 1 2) #t)', 'builtin: set-cdr! expects a list value, got #t');
});

test('set-cdr!: empty list error', () => {
  throws('(set-cdr! (quote ()) (list 1))', 'builtin: set-cdr!: cannot set cdr of an empty list');
});

test('set-cdr!: arity error', () => {
  throws('(set-cdr!)', 'builtin: set-cdr! expects 2 arguments, got 0');
  throws('(set-cdr! (list 1))', 'builtin: set-cdr! expects 2 arguments, got 1');
  throws('(set-cdr! (list 1) (list 2) 3)', 'builtin: set-cdr! expects 2 arguments, got 3');
});
