import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('list-set!: basic mutation returns the same array instance', () => {
  const r = run('(define l (quote (1 2 3)))\n(list-set! l 1 9)');
  assert.deepEqual(r.results[1], [1, 9, 3]);
  assert.strictEqual(r.results[1], r.results[0]);
});

test('list-set!: first index', () => {
  assert.deepEqual(run('(define l (quote (1 2 3)))\n(list-set! l 0 7)').results[1], [7, 2, 3]);
});

test('list-set!: last index', () => {
  assert.deepEqual(run('(define l (quote (1 2 3)))\n(list-set! l 2 7)').results[1], [1, 2, 7]);
});

test('list-set!: aliasing via nested list', () => {
  const { capture } = run('(define b (quote (1 2)))\n(define a (list b b))\n(list-set! b 0 9)\n(display a)');
  assert.equal(capture, '((9 2) (9 2))\n');
});

test('list-set!: index out of range (high and negative)', () => {
  throws('(list-set! (quote (1 2)) 2 3)', 'builtin: list-set!: index out of range: 2');
  throws('(list-set! (quote (1 2)) -1 3)', 'builtin: list-set!: index out of range: -1');
});

test('list-set!: non-integer index', () => {
  throws('(list-set! (quote (1)) 1.5 2)', 'builtin: list-set! expects an integer index, got 1.5');
  throws('(list-set! (quote (1)) "0" 2)', 'builtin: list-set! expects an integer index, got 0');
});

test('list-set!: non-list receiver', () => {
  throws('(list-set! 5 0 1)', 'builtin: list-set! expects a list, got 5');
  throws('(list-set! (vector 1) 0 1)', 'builtin: list-set! expects a list, got #(1)');
});

test('list-set!: list check precedes index check', () => {
  throws('(list-set! 5 "x" 1)', 'builtin: list-set! expects a list, got 5');
});

test('list-set!: arity error', () => {
  throws('(list-set! (quote (1)) 0)', 'builtin: list-set! expects 3 arguments, got 2');
  throws('(list-set! (quote (1)) 0 1 2)', 'builtin: list-set! expects 3 arguments, got 4');
});

test('list-copy: equal but not the same reference', () => {
  const r = run('(define l (quote (1 2 3)))\n(list-copy l)');
  assert.deepEqual(r.results[1], [1, 2, 3]);
  assert.notEqual(r.results[1], r.results[0]);
});

test('list-copy: mutation independence both directions', () => {
  const r1 = run('(define l (quote (1 2 3)))\n(define c (list-copy l))\n(list-set! c 0 9)\n(display l)');
  assert.deepEqual(r1.results[2], [9, 2, 3]);
  assert.equal(r1.capture, '(1 2 3)\n');
  const r2 = run('(define l (quote (1 2 3)))\n(define c (list-copy l))\n(list-set! l 0 9)\n(display c)');
  assert.deepEqual(r2.results[2], [9, 2, 3]);
  assert.equal(r2.capture, '(1 2 3)\n');
});

test('list-copy: empty list copy is a new reference', () => {
  const r = run('(define e (quote ()))\n(list-copy e)');
  assert.deepEqual(r.results[1], []);
  assert.notEqual(r.results[1], r.results[0]);
});

test('list-copy: non-list errors', () => {
  throws('(list-copy 5)', 'builtin: list-copy expects a list, got 5');
  throws('(list-copy (vector 1))', 'builtin: list-copy expects a list, got #(1)');
  throws('(list-copy (hash))', 'builtin: list-copy expects a list, got #<hashmap 0>');
});

test('list-copy: arity error', () => {
  throws('(list-copy)', 'builtin: list-copy expects 1 argument, got 0');
  throws('(list-copy (quote (1)) (quote (2)))', 'builtin: list-copy expects 1 argument, got 2');
});
