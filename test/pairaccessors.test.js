// v0.41 §v0.41.1–§v0.41.4 — cadr, cddr, caddr
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('cadr VALUE rows', () => {
  assert.strictEqual(env.get('cadr')([['a','b','c']]), 'b'); assert.strictEqual(run('(display (cadr (quote (a b c))))'), 'b\n');
  assert.strictEqual(env.get('cadr')([[1,2]]), 2); assert.strictEqual(run('(display (cadr (quote (1 2))))'), '2\n');
});

test('cadr ERROR rows', () => {
  throws(() => env.get('cadr')([]), 'eval: cadr: empty list');
  throws(() => runSource('(cadr)'), 'eval: cadr: empty list');
  throws(() => env.get('cadr')([1,2]), 'eval: cadr expects 1 argument, got 2');
  throws(() => runSource('(cadr 1 2)'), 'eval: cadr expects 1 argument, got 2');
  throws(() => env.get('cadr')([5]), 'eval: cadr expects a list, got 5');
  throws(() => runSource('(cadr 5)'), 'eval: cadr expects a list, got 5');
  throws(() => env.get('cadr')(['ab']), 'eval: cadr expects a list, got ab');
  throws(() => runSource('(cadr "ab")'), 'eval: cadr expects a list, got ab');
  throws(() => env.get('cadr')([[]]), 'eval: cadr: empty list');
  throws(() => runSource('(cadr (quote ()))'), 'eval: cadr: empty list');
  throws(() => env.get('cadr')([['a']]), 'eval: cadr: empty list');
  throws(() => runSource('(cadr (quote (a)))'), 'eval: cadr: empty list');
});

test('cddr VALUE rows', () => {
  assert.deepStrictEqual(env.get('cddr')([['a','b','c']]), ['c']); assert.strictEqual(run('(display (cddr (quote (a b c))))'), '(c)\n');
  assert.deepStrictEqual(env.get('cddr')([['a','b']]), []); assert.strictEqual(run('(display (cddr (quote (a b))))'), '()\n');
  assert.deepStrictEqual(env.get('cddr')([['a','b','c','d']]), ['c','d']); assert.strictEqual(run('(display (cddr (quote (a b c d))))'), '(c d)\n');
});

test('cddr ERROR rows', () => {
  throws(() => env.get('cddr')([]), 'eval: cddr: empty list');
  throws(() => runSource('(cddr)'), 'eval: cddr: empty list');
  throws(() => env.get('cddr')([1,2]), 'eval: cddr expects 1 argument, got 2');
  throws(() => runSource('(cddr 1 2)'), 'eval: cddr expects 1 argument, got 2');
  throws(() => env.get('cddr')([5]), 'eval: cddr expects a list, got 5');
  throws(() => runSource('(cddr 5)'), 'eval: cddr expects a list, got 5');
  throws(() => env.get('cddr')(['ab']), 'eval: cddr expects a list, got ab');
  throws(() => runSource('(cddr "ab")'), 'eval: cddr expects a list, got ab');
  throws(() => env.get('cddr')([[]]), 'eval: cddr: empty list');
  throws(() => runSource('(cddr (quote ()))'), 'eval: cddr: empty list');
  throws(() => env.get('cddr')([['a']]), 'eval: cddr: empty list');
  throws(() => runSource('(cddr (quote (a)))'), 'eval: cddr: empty list');
});

test('caddr VALUE rows', () => {
  assert.strictEqual(env.get('caddr')([['a','b','c']]), 'c'); assert.strictEqual(run('(display (caddr (quote (a b c))))'), 'c\n');
  assert.strictEqual(env.get('caddr')([[1,2,3,4]]), 3); assert.strictEqual(run('(display (caddr (quote (1 2 3 4))))'), '3\n');
});

test('caddr ERROR rows', () => {
  throws(() => env.get('caddr')([]), 'eval: caddr: empty list');
  throws(() => runSource('(caddr)'), 'eval: caddr: empty list');
  throws(() => env.get('caddr')([1,2]), 'eval: caddr expects 1 argument, got 2');
  throws(() => runSource('(caddr 1 2)'), 'eval: caddr expects 1 argument, got 2');
  throws(() => env.get('caddr')([5]), 'eval: caddr expects a list, got 5');
  throws(() => runSource('(caddr 5)'), 'eval: caddr expects a list, got 5');
  throws(() => env.get('caddr')(['ab']), 'eval: caddr expects a list, got ab');
  throws(() => runSource('(caddr "ab")'), 'eval: caddr expects a list, got ab');
  throws(() => env.get('caddr')([[]]), 'eval: caddr: empty list');
  throws(() => runSource('(caddr (quote ()))'), 'eval: caddr: empty list');
  throws(() => env.get('caddr')([['a']]), 'eval: caddr: empty list');
  throws(() => runSource('(caddr (quote (a)))'), 'eval: caddr: empty list');
  throws(() => env.get('caddr')([['a','b']]), 'eval: caddr: empty list');
  throws(() => runSource('(caddr (quote (a b)))'), 'eval: caddr: empty list');
});
