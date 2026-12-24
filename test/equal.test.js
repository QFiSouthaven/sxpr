import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, Sym } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throwsDirect = (args, message) => assert.throws(() => env.get('equal?')(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('equal?: Numbers', () => {
  const res1 = run('(equal? 1 1)').results[0];
  assert.strictEqual(res1, true);
  const res2 = run('(equal? 1 2)').results[0];
  assert.strictEqual(res2, false);
  assert.strictEqual(env.get('equal?')([1, 1]), true);
  assert.strictEqual(env.get('equal?')([1, 2]), false);
});

test('equal?: Strings', () => {
  const res1 = run('(equal? "a" "a")').results[0];
  assert.strictEqual(res1, true);
  const res2 = run('(equal? "a" "b")').results[0];
  assert.strictEqual(res2, false);
  assert.strictEqual(env.get('equal?')(['a', 'a']), true);
});

test('equal?: Booleans and cross-type', () => {
  assert.strictEqual(run('(equal? #t #t)').results[0], true);
  assert.strictEqual(run('(equal? #f #f)').results[0], true);
  assert.strictEqual(run('(equal? #t #f)').results[0], false);
  assert.strictEqual(run('(equal? 1 "a")').results[0], false);
  assert.strictEqual(run('(equal? "a" 1)').results[0], false);
  assert.strictEqual(run('(equal? #t 1)').results[0], false);
});

test('equal?: Symbols', () => {
  assert.strictEqual(run('(equal? (quote a) (quote a))').results[0], true);
  assert.strictEqual(run('(equal? (quote a) (quote b))').results[0], false);
  assert.strictEqual(env.get('equal?')([new Sym('a'), new Sym('a')]), true);
  assert.strictEqual(env.get('equal?')([new Sym('a'), new Sym('b')]), false);
});

test('equal?: Lists', () => {
  assert.strictEqual(run('(equal? (quote (1 2)) (quote (1 2)))').results[0], true);
  assert.strictEqual(run('(equal? (quote (1 2)) (quote (1 3)))').results[0], false);
  assert.strictEqual(run('(equal? (quote (1 2)) (quote (1)))').results[0], false);
  assert.strictEqual(run('(equal? (quote ((1) (2))) (quote ((1) (2))))').results[0], true);
  assert.strictEqual(env.get('equal?')([[1, 2], [1, 2]]), true);
});

test('equal?: Vectors', () => {
  assert.strictEqual(run('(equal? (vector 1 2) (vector 1 2))').results[0], true);
  assert.strictEqual(run('(equal? (vector 1 2) (vector 1 3))').results[0], false);
  assert.strictEqual(run('(equal? (vector 1 2) (vector 1))').results[0], false);
  const v = run('(vector 1 2)').results[0];
  assert.strictEqual(env.get('equal?')([v, v]), true);
  assert.strictEqual(env.get('equal?')([new Vector([1, 2]), new Vector([1, 2])]), true);
  assert.strictEqual(env.get('equal?')([new Vector([1, 2]), new Vector([1, 3])]), false);
});

test('equal?: Vector-vs-list cross-type BOTH directions', () => {
  assert.strictEqual(run('(equal? (vector 1 2) (quote (1 2)))').results[0], false);
  assert.strictEqual(run('(equal? (quote (1 2)) (vector 1 2))').results[0], false);
  assert.strictEqual(env.get('equal?')([new Vector([1, 2]), [1, 2]]), false);
  assert.strictEqual(env.get('equal?')([[1, 2], new Vector([1, 2])]), false);
});

test('equal?: Arity errors', () => {
  throwsDirect([], 'builtin: equal? expects 2 arguments, got 0');
  throwsDirect([1], 'builtin: equal? expects 2 arguments, got 1');
  throwsDirect([1, 2, 3], 'builtin: equal? expects 2 arguments, got 3');

  assert.throws(() => runSource('(equal?)', {}), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, 'builtin: equal? expects 2 arguments, got 0');
    return true;
  });
  assert.throws(() => runSource('(equal? 1)', {}), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, 'builtin: equal? expects 2 arguments, got 1');
    return true;
  });
  assert.throws(() => runSource('(equal? 1 2 3)', {}), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, 'builtin: equal? expects 2 arguments, got 3');
    return true;
  });
});
