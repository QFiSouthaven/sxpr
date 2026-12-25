// v0.44 §v0.44.1–§v0.44.5 — caar, cdar, cadddr, cdddr
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('caar VALUE rows', () => {
  assert.strictEqual(env.get('caar')([[['a','b'],'c']]), 'a');
  assert.strictEqual(run('(display (caar (quote ((a b) c))))'), 'a\n');
  assert.strictEqual(env.get('caar')([[['a'],['b']]]), 'a');
  assert.strictEqual(run('(display (caar (quote ((a) (b)))))'), 'a\n');
});

test('caar ERROR rows', () => {
  throws(() => env.get('caar')([]), 'eval: caar: empty list');
  throws(() => runSource('(caar)'), 'eval: caar: empty list');
  throws(() => env.get('caar')([1,2]), 'eval: caar expects 1 argument, got 2');
  throws(() => runSource('(caar 1 2)'), 'eval: caar expects 1 argument, got 2');
  throws(() => env.get('caar')([5]), 'eval: caar expects a list, got 5');
  throws(() => runSource('(caar 5)'), 'eval: caar expects a list, got 5');
  throws(() => env.get('caar')(['ab']), 'eval: caar expects a list, got ab');
  throws(() => runSource('(caar "ab")'), 'eval: caar expects a list, got ab');
  throws(() => env.get('caar')([[]]), 'eval: caar: empty list');
  throws(() => runSource('(caar (quote ()))'), 'eval: caar: empty list');
  throws(() => env.get('caar')([[5,6]]), 'eval: caar expects a list, got 5');
  throws(() => runSource('(caar (quote (5 6)))'), 'eval: caar expects a list, got 5');
});

test('cdar VALUE rows', () => {
  assert.deepStrictEqual(env.get('cdar')([[['a','b'],'c']]), ['b']);
  assert.strictEqual(run('(display (cdar (quote ((a b) c))))'), '(b)\n');
  assert.deepStrictEqual(env.get('cdar')([[['a'],['b']]]), []);
  assert.strictEqual(run('(display (cdar (quote ((a) (b)))))'), '()\n');
});

test('cdar ERROR rows', () => {
  throws(() => env.get('cdar')([]), 'eval: cdar: empty list');
  throws(() => runSource('(cdar)'), 'eval: cdar: empty list');
  throws(() => env.get('cdar')([1,2]), 'eval: cdar expects 1 argument, got 2');
  throws(() => runSource('(cdar 1 2)'), 'eval: cdar expects 1 argument, got 2');
  throws(() => env.get('cdar')([5]), 'eval: cdar expects a list, got 5');
  throws(() => runSource('(cdar 5)'), 'eval: cdar expects a list, got 5');
  throws(() => env.get('cdar')(['ab']), 'eval: cdar expects a list, got ab');
  throws(() => runSource('(cdar "ab")'), 'eval: cdar expects a list, got ab');
  throws(() => env.get('cdar')([[]]), 'eval: cdar: empty list');
  throws(() => runSource('(cdar (quote ()))'), 'eval: cdar: empty list');
  throws(() => env.get('cdar')([[5,6]]), 'eval: cdar expects a list, got 5');
  throws(() => runSource('(cdar (quote (5 6)))'), 'eval: cdar expects a list, got 5');
});

test('cadddr VALUE rows', () => {
  assert.strictEqual(env.get('cadddr')([['a','b','c','d']]), 'd');
  assert.strictEqual(run('(display (cadddr (quote (a b c d))))'), 'd\n');
  assert.strictEqual(env.get('cadddr')([[1,2,3,4,5]]), 4);
  assert.strictEqual(run('(display (cadddr (quote (1 2 3 4 5))))'), '4\n');
});

test('cadddr ERROR rows', () => {
  throws(() => env.get('cadddr')([]), 'eval: cadddr: empty list');
  throws(() => runSource('(cadddr)'), 'eval: cadddr: empty list');
  throws(() => env.get('cadddr')([1,2]), 'eval: cadddr expects 1 argument, got 2');
  throws(() => runSource('(cadddr 1 2)'), 'eval: cadddr expects 1 argument, got 2');
  throws(() => env.get('cadddr')([5]), 'eval: cadddr expects a list, got 5');
  throws(() => runSource('(cadddr 5)'), 'eval: cadddr expects a list, got 5');
  throws(() => env.get('cadddr')(['ab']), 'eval: cadddr expects a list, got ab');
  throws(() => runSource('(cadddr "ab")'), 'eval: cadddr expects a list, got ab');
  throws(() => env.get('cadddr')([[]]), 'eval: cadddr: empty list');
  throws(() => runSource('(cadddr (quote ()))'), 'eval: cadddr: empty list');
  throws(() => env.get('cadddr')([['a']]), 'eval: cadddr: empty list');
  throws(() => runSource('(cadddr (quote (a)))'), 'eval: cadddr: empty list');
  throws(() => env.get('cadddr')([['a','b']]), 'eval: cadddr: empty list');
  throws(() => runSource('(cadddr (quote (a b)))'), 'eval: cadddr: empty list');
  throws(() => env.get('cadddr')([['a','b','c']]), 'eval: cadddr: empty list');
  throws(() => runSource('(cadddr (quote (a b c)))'), 'eval: cadddr: empty list');
});

test('cdddr VALUE rows', () => {
  assert.deepStrictEqual(env.get('cdddr')([['a','b','c','d']]), ['d']);
  assert.strictEqual(run('(display (cdddr (quote (a b c d))))'), '(d)\n');
  assert.deepStrictEqual(env.get('cdddr')([[1,2,3,4,5]]), [4,5]);
  assert.strictEqual(run('(display (cdddr (quote (1 2 3 4 5))))'), '(4 5)\n');
});

test('cdddr ERROR rows', () => {
  throws(() => env.get('cdddr')([]), 'eval: cdddr: empty list');
  throws(() => runSource('(cdddr)'), 'eval: cdddr: empty list');
  throws(() => env.get('cdddr')([1,2]), 'eval: cdddr expects 1 argument, got 2');
  throws(() => runSource('(cdddr 1 2)'), 'eval: cdddr expects 1 argument, got 2');
  throws(() => env.get('cdddr')([5]), 'eval: cdddr expects a list, got 5');
  throws(() => runSource('(cdddr 5)'), 'eval: cdddr expects a list, got 5');
  throws(() => env.get('cdddr')(['ab']), 'eval: cdddr expects a list, got ab');
  throws(() => runSource('(cdddr "ab")'), 'eval: cdddr expects a list, got ab');
  throws(() => env.get('cdddr')([[]]), 'eval: cdddr: empty list');
  throws(() => runSource('(cdddr (quote ()))'), 'eval: cdddr: empty list');
  throws(() => env.get('cdddr')([['a']]), 'eval: cdddr: empty list');
  throws(() => runSource('(cdddr (quote (a)))'), 'eval: cdddr: empty list');
  throws(() => env.get('cdddr')([['a','b']]), 'eval: cdddr: empty list');
  throws(() => runSource('(cdddr (quote (a b)))'), 'eval: cdddr: empty list');
  throws(() => env.get('cdddr')([['a','b','c']]), 'eval: cdddr: empty list');
  throws(() => runSource('(cdddr (quote (a b c)))'), 'eval: cdddr: empty list');
});
