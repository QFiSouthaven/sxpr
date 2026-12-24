import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; }; // runSource returns an array of per-form results; index with results[i]
const throws = (fn, message) => { let err = null; try { fn(); } catch (e) { err = e; } assert.ok(err instanceof SxprError, `expected SxprError: ${message}`); assert.equal(err.message, message); };

test('higher: exists? hit/miss/empty rows', () => {
  assert.strictEqual(run('(exists? (lambda (x) (> x 3)) (quote (1 2 3)))').results[0], false);
  assert.strictEqual(run('(exists? (lambda (x) (> x 3)) (quote (1 4)))').results[0], true);
  assert.strictEqual(run('(exists? (lambda (x) (> x 3)) (quote (4 1)))').results[0], true);
  assert.strictEqual(run('(exists? (lambda (x) #f) (quote ()))').results[0], false);
  assert.strictEqual(run('(exists? car (quote ((1) (2))))').results[0], true);
});

test('higher: all? hit/miss/empty rows', () => {
  assert.strictEqual(run('(all? (lambda (x) (> x 0)) (quote (1 2 3)))').results[0], true);
  assert.strictEqual(run('(all? (lambda (x) (> x 0)) (quote (1 -1)))').results[0], false);
  assert.strictEqual(run('(all? (lambda (x) #t) (quote ()))').results[0], true);
  assert.strictEqual(run('(all? (lambda (x) #f) (quote ()))').results[0], true);
});

test('higher: find hit/miss/empty rows', () => {
  assert.strictEqual(run('(find (lambda (x) (> x 2)) (quote (1 2 3 4)))').results[0], 3);
  assert.strictEqual(run('(find (lambda (x) (> x 9)) (quote (1 2)))').results[0], false);
  assert.strictEqual(run('(find (lambda (x) #f) (quote ()))').results[0], false);
  assert.strictEqual(run('(find (lambda (x) #t) (quote (7 8)))').results[0], 7);
  assert.deepStrictEqual(run('(find car (quote ((1 2) (3 4))))').results[0], [1, 2]);
});

test('higher: count rows', () => {
  assert.strictEqual(run('(count (lambda (x) (> x 1)) (quote (1 2 3)))').results[0], 2);
  assert.strictEqual(run('(count (lambda (x) (> x 9)) (quote ()))').results[0], 0);
  assert.strictEqual(run('(count (lambda (x) #t) (quote (1 2 3)))').results[0], 3);
  assert.strictEqual(run('(count (lambda (x) #f) (quote (1 2 3)))').results[0], 0);
  assert.strictEqual(run('(count car (quote ((1 2) (3 4))))').results[0], 2);
});

test('higher: short-circuit proofs', () => {
  assert.strictEqual(run('(exists? (lambda (x) (if (= x 1) #t (error "boom"))) (quote (1 2)))').results[0], true);
  assert.strictEqual(run('(all? (lambda (x) (if (= x 1) #f (error "boom"))) (quote (1 2)))').results[0], false);
  assert.strictEqual(run('(find (lambda (x) (if (= x 1) #t (error "boom"))) (quote (1 2)))').results[0], 1);
});

test('higher: f-throws propagation when unshort-circuited', () => {
  throws(() => run('(count (lambda (x) (if (= x 1) #t (error "boom"))) (quote (1 2)))'), 'user: boom');
  throws(() => run('(exists? (lambda (x) (error "boom")) (quote (1)))'), 'user: boom');
  throws(() => run('(all? (lambda (x) (if (= x 1) #t (error "boom"))) (quote (1 2)))'), 'user: boom');
  assert.strictEqual(run('(count (lambda (x) (error "boom")) (quote ()))').results[0], 0);
  throws(() => run('(exists? (lambda (x y) x) (quote (1)))'), 'eval: closure expects 2 argument(s), got 1');
});

test('higher: f-before-lst check order and value-shape rows', () => {
  throws(() => run('(exists? 5 (quote (1)))'), 'builtin: exists? expects a function, got 5');
  throws(() => run('(exists? car 5)'), 'builtin: exists? expects a list, got 5');
  throws(() => run('(exists? 5 5)'), 'builtin: exists? expects a function, got 5');
  throws(() => run('(all? 5 (quote (1)))'), 'builtin: all? expects a function, got 5');
  throws(() => run('(all? car 5)'), 'builtin: all? expects a list, got 5');
  throws(() => run('(find 5 (quote (1)))'), 'builtin: find expects a function, got 5');
  throws(() => run('(find car 5)'), 'builtin: find expects a list, got 5');
  throws(() => run('(count 5 (quote (1)))'), 'builtin: count expects a function, got 5');
  throws(() => run('(count car 5)'), 'builtin: count expects a list, got 5');
  throws(() => run('(exists? "a" (quote (1)))'), 'builtin: exists? expects a function, got a');
  throws(() => run('(exists? (quote a) (quote (1)))'), 'builtin: exists? expects a function, got a');
  throws(() => run('(exists? (vector 1) (quote (1)))'), 'builtin: exists? expects a function, got #(1)');
  throws(() => run('(exists? (hash) (quote (1)))'), 'builtin: exists? expects a function, got #<hashmap 0>');
  throws(() => run('(macro m (x) (quote x))\n(exists? m (quote (1)))'), 'builtin: exists? expects a function, got #<macro m>');
  throws(() => run('(exists? car (vector 1))'), 'builtin: exists? expects a list, got #(1)');
});

test('higher: arity errors for all four names', () => {
  const names = ['exists?', 'all?', 'find', 'count'];
  for (const N of names) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 2 arguments, got 0`);
    throws(() => env.get(N)([env.get('car')]), `builtin: ${N} expects 2 arguments, got 1`);
    throws(() => env.get(N)([env.get('car'), [1], 2]), `builtin: ${N} expects 2 arguments, got 3`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 2 arguments, got 0`);
    throws(() => run(`(${N} car)`), `builtin: ${N} expects 2 arguments, got 1`);
    throws(() => run(`(${N} car (quote (1)) 2)`), `builtin: ${N} expects 2 arguments, got 3`);
  }
});

test('higher: truthiness rows (filter !== false rule)', () => {
  assert.strictEqual(run('(count (lambda (x) 0) (quote (1)))').results[0], 1);
  assert.strictEqual(run('(all? (lambda (x) 0) (quote (1 2)))').results[0], true);
  assert.strictEqual(run('(exists? (lambda (x) "") (quote (1)))').results[0], true);
});
