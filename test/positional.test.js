// v0.46 §v0.46.1–§v0.46.6 — first, second, third, fourth, fifth, cddddr
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('first VALUE rows', () => {
  assert.strictEqual(env.get('first')([['a','b','c']]), 'a');
  assert.strictEqual(run('(display (first (quote (a b c))))'), 'a\n');
  assert.deepStrictEqual(env.get('first')([[['x','y'],'z']]), ['x','y']);
  assert.strictEqual(run('(display (first (quote ((x y) z))))'), '(x y)\n');
});

test('second VALUE rows', () => {
  assert.strictEqual(env.get('second')([['a','b','c']]), 'b');
  assert.strictEqual(run('(display (second (quote (a b c))))'), 'b\n');
  assert.strictEqual(env.get('second')([['p','q']]), 'q');
  assert.strictEqual(run('(display (second (quote (p q))))'), 'q\n');
});

test('third VALUE rows', () => {
  assert.strictEqual(env.get('third')([['a','b','c']]), 'c');
  assert.strictEqual(run('(display (third (quote (a b c))))'), 'c\n');
});

test('fourth VALUE rows', () => {
  assert.strictEqual(env.get('fourth')([['a','b','c','d']]), 'd');
  assert.strictEqual(run('(display (fourth (quote (a b c d))))'), 'd\n');
});

test('fifth VALUE rows', () => {
  assert.strictEqual(env.get('fifth')([[1,2,3,4,5]]), 5);
  assert.strictEqual(run('(display (fifth (quote (1 2 3 4 5))))'), '5\n');
});

test('cddddr VALUE rows', () => {
  assert.deepStrictEqual(env.get('cddddr')([[1,2,3,4,5]]), [5]);
  assert.strictEqual(run('(display (cddddr (quote (1 2 3 4 5))))'), '(5)\n');
  assert.deepStrictEqual(env.get('cddddr')([['a','b','c','d','e','f']]), ['e','f']);
  assert.strictEqual(run('(display (cddddr (quote (a b c d e f))))'), '(e f)\n');
});

test('first ERROR rows', () => {
  throws(() => env.get('first')([]), 'eval: first: empty list');
  throws(() => runSource('(first)'), 'eval: first: empty list');
  throws(() => env.get('first')([1,2]), 'eval: first expects 1 argument, got 2');
  throws(() => runSource('(first 1 2)'), 'eval: first expects 1 argument, got 2');
  throws(() => env.get('first')([5]), 'eval: first expects a list, got 5');
  throws(() => runSource('(first 5)'), 'eval: first expects a list, got 5');
  throws(() => env.get('first')(['ab']), 'eval: first expects a list, got ab');
  throws(() => runSource('(first "ab")'), 'eval: first expects a list, got ab');
  throws(() => env.get('first')([[]]), 'eval: first: empty list');
  throws(() => runSource('(first (quote ()))'), 'eval: first: empty list');
});

test('second ERROR rows', () => {
  throws(() => env.get('second')([]), 'eval: second: empty list');
  throws(() => runSource('(second)'), 'eval: second: empty list');
  throws(() => env.get('second')([1,2]), 'eval: second expects 1 argument, got 2');
  throws(() => runSource('(second 1 2)'), 'eval: second expects 1 argument, got 2');
  throws(() => env.get('second')([5]), 'eval: second expects a list, got 5');
  throws(() => runSource('(second 5)'), 'eval: second expects a list, got 5');
  throws(() => env.get('second')(['ab']), 'eval: second expects a list, got ab');
  throws(() => runSource('(second "ab")'), 'eval: second expects a list, got ab');
  throws(() => env.get('second')([[]]), 'eval: second: empty list');
  throws(() => runSource('(second (quote ()))'), 'eval: second: empty list');
  throws(() => env.get('second')([['a']]), 'eval: second: empty list');
  throws(() => runSource('(second (quote (a)))'), 'eval: second: empty list');
});

test('third ERROR rows', () => {
  throws(() => env.get('third')([]), 'eval: third: empty list');
  throws(() => runSource('(third)'), 'eval: third: empty list');
  throws(() => env.get('third')([1,2]), 'eval: third expects 1 argument, got 2');
  throws(() => runSource('(third 1 2)'), 'eval: third expects 1 argument, got 2');
  throws(() => env.get('third')([5]), 'eval: third expects a list, got 5');
  throws(() => runSource('(third 5)'), 'eval: third expects a list, got 5');
  throws(() => env.get('third')(['ab']), 'eval: third expects a list, got ab');
  throws(() => runSource('(third "ab")'), 'eval: third expects a list, got ab');
  throws(() => env.get('third')([[]]), 'eval: third: empty list');
  throws(() => runSource('(third (quote ()))'), 'eval: third: empty list');
  throws(() => env.get('third')([['a']]), 'eval: third: empty list');
  throws(() => runSource('(third (quote (a)))'), 'eval: third: empty list');
  throws(() => env.get('third')([['a','b']]), 'eval: third: empty list');
  throws(() => runSource('(third (quote (a b)))'), 'eval: third: empty list');
});

test('fourth ERROR rows', () => {
  throws(() => env.get('fourth')([]), 'eval: fourth: empty list');
  throws(() => runSource('(fourth)'), 'eval: fourth: empty list');
  throws(() => env.get('fourth')([1,2]), 'eval: fourth expects 1 argument, got 2');
  throws(() => runSource('(fourth 1 2)'), 'eval: fourth expects 1 argument, got 2');
  throws(() => env.get('fourth')([5]), 'eval: fourth expects a list, got 5');
  throws(() => runSource('(fourth 5)'), 'eval: fourth expects a list, got 5');
  throws(() => env.get('fourth')(['ab']), 'eval: fourth expects a list, got ab');
  throws(() => runSource('(fourth "ab")'), 'eval: fourth expects a list, got ab');
  throws(() => env.get('fourth')([[]]), 'eval: fourth: empty list');
  throws(() => runSource('(fourth (quote ()))'), 'eval: fourth: empty list');
  throws(() => env.get('fourth')([['a']]), 'eval: fourth: empty list');
  throws(() => runSource('(fourth (quote (a)))'), 'eval: fourth: empty list');
  throws(() => env.get('fourth')([['a','b']]), 'eval: fourth: empty list');
  throws(() => runSource('(fourth (quote (a b)))'), 'eval: fourth: empty list');
  throws(() => env.get('fourth')([['a','b','c']]), 'eval: fourth: empty list');
  throws(() => runSource('(fourth (quote (a b c)))'), 'eval: fourth: empty list');
});

test('fifth ERROR rows', () => {
  throws(() => env.get('fifth')([]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth)'), 'eval: fifth: empty list');
  throws(() => env.get('fifth')([1,2]), 'eval: fifth expects 1 argument, got 2');
  throws(() => runSource('(fifth 1 2)'), 'eval: fifth expects 1 argument, got 2');
  throws(() => env.get('fifth')([5]), 'eval: fifth expects a list, got 5');
  throws(() => runSource('(fifth 5)'), 'eval: fifth expects a list, got 5');
  throws(() => env.get('fifth')(['ab']), 'eval: fifth expects a list, got ab');
  throws(() => runSource('(fifth "ab")'), 'eval: fifth expects a list, got ab');
  throws(() => env.get('fifth')([[]]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth (quote ()))'), 'eval: fifth: empty list');
  throws(() => env.get('fifth')([['a']]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth (quote (a)))'), 'eval: fifth: empty list');
  throws(() => env.get('fifth')([['a','b']]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth (quote (a b)))'), 'eval: fifth: empty list');
  throws(() => env.get('fifth')([['a','b','c']]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth (quote (a b c)))'), 'eval: fifth: empty list');
  throws(() => env.get('fifth')([['a','b','c','d']]), 'eval: fifth: empty list');
  throws(() => runSource('(fifth (quote (a b c d)))'), 'eval: fifth: empty list');
});

test('cddddr ERROR rows', () => {
  throws(() => env.get('cddddr')([]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr)'), 'eval: cddddr: empty list');
  throws(() => env.get('cddddr')([1,2]), 'eval: cddddr expects 1 argument, got 2');
  throws(() => runSource('(cddddr 1 2)'), 'eval: cddddr expects 1 argument, got 2');
  throws(() => env.get('cddddr')([5]), 'eval: cddddr expects a list, got 5');
  throws(() => runSource('(cddddr 5)'), 'eval: cddddr expects a list, got 5');
  throws(() => env.get('cddddr')(['ab']), 'eval: cddddr expects a list, got ab');
  throws(() => runSource('(cddddr "ab")'), 'eval: cddddr expects a list, got ab');
  throws(() => env.get('cddddr')([[]]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr (quote ()))'), 'eval: cddddr: empty list');
  throws(() => env.get('cddddr')([['a']]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr (quote (a)))'), 'eval: cddddr: empty list');
  throws(() => env.get('cddddr')([['a','b']]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr (quote (a b)))'), 'eval: cddddr: empty list');
  throws(() => env.get('cddddr')([['a','b','c']]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr (quote (a b c)))'), 'eval: cddddr: empty list');
  throws(() => env.get('cddddr')([['a','b','c','d']]), 'eval: cddddr: empty list');
  throws(() => runSource('(cddddr (quote (a b c d)))'), 'eval: cddddr: empty list');
});

test('first ≡ car cross-check', () => {
  assert.strictEqual(format(env.get('first')([['a','b','c']])), format(env.get('car')([['a','b','c']])));
  assert.strictEqual(format(env.get('first')([[['x','y'],'z']])), format(env.get('car')([[['x','y'],'z']])));
  throws(() => env.get('first')([5]), 'eval: first expects a list, got 5');
  throws(() => env.get('car')([5]), 'eval: car expects a list, got 5');
  throws(() => env.get('first')([]), 'eval: first: empty list');
  throws(() => env.get('car')([]), 'eval: car: empty list');
  throws(() => env.get('first')([[]]), 'eval: first: empty list');
  throws(() => env.get('car')([[]]), 'eval: car: empty list');
});

test('second ≡ cadr cross-check', () => {
  assert.strictEqual(format(env.get('second')([['a','b','c']])), format(env.get('cadr')([['a','b','c']])));
  assert.strictEqual(format(env.get('second')([['p','q']])), format(env.get('cadr')([['p','q']])));
  assert.strictEqual(format(env.get('second')([[1,2,3]])), format(env.get('cadr')([[1,2,3]])));
  throws(() => env.get('second')([[]]), 'eval: second: empty list');
  throws(() => env.get('cadr')([[]]), 'eval: cadr: empty list');
  throws(() => env.get('second')([[5]]), 'eval: second: empty list');
  throws(() => env.get('cadr')([[5]]), 'eval: cadr: empty list');
});

test('third ≡ caddr cross-check', () => {
  assert.strictEqual(format(env.get('third')([['a','b','c']])), format(env.get('caddr')([['a','b','c']])));
  assert.strictEqual(format(env.get('third')([[1,2,3]])), format(env.get('caddr')([[1,2,3]])));
  throws(() => env.get('third')([[]]), 'eval: third: empty list');
  throws(() => env.get('caddr')([[]]), 'eval: caddr: empty list');
  throws(() => env.get('third')([[5]]), 'eval: third: empty list');
  throws(() => env.get('caddr')([[5]]), 'eval: caddr: empty list');
  throws(() => env.get('third')([['a','b']]), 'eval: third: empty list');
  throws(() => env.get('caddr')([['a','b']]), 'eval: caddr: empty list');
});

test('fourth ≡ cadddr cross-check', () => {
  assert.strictEqual(format(env.get('fourth')([['a','b','c','d']])), format(env.get('cadddr')([['a','b','c','d']])));
  assert.strictEqual(format(env.get('fourth')([[1,2,3,4]])), format(env.get('cadddr')([[1,2,3,4]])));
  throws(() => env.get('fourth')([[]]), 'eval: fourth: empty list');
  throws(() => env.get('cadddr')([[]]), 'eval: cadddr: empty list');
  throws(() => env.get('fourth')([[5]]), 'eval: fourth: empty list');
  throws(() => env.get('cadddr')([[5]]), 'eval: cadddr: empty list');
  throws(() => env.get('fourth')([['a','b']]), 'eval: fourth: empty list');
  throws(() => env.get('cadddr')([['a','b']]), 'eval: cadddr: empty list');
  throws(() => env.get('fourth')([['a','b','c']]), 'eval: fourth: empty list');
  throws(() => env.get('cadddr')([['a','b','c']]), 'eval: cadddr: empty list');
});