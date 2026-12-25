// v0.33 §v0.33.2–§v0.33.3 — vector-map, vector-for-each
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('vector-map VALUE rows', () => {
  assert.strictEqual(format(env.get('vector-map')([env.get('abs'), new Vector([-1, -2])])), '#(1 2)');
  assert.strictEqual(format(env.get('vector-map')([env.get('abs'), new Vector()])), '#()');
  assert.strictEqual(format(env.get('vector-map')([env.get('str'), new Vector([1, new Sym('a')])])), '#(1 a)');
  assert.strictEqual(format(env.get('vector-map')([env.get('number?'), new Vector([1, new Sym('a')])])), '#(#t #f)');

  assert.strictEqual(run('(display (vector-map abs (vector -1 -2)))'), '#(1 2)\n');
  assert.strictEqual(run('(display (vector-map abs (vector)))'), '#()\n');
  assert.strictEqual(run('(display (vector-map str (vector 1 (quote a))))'), '#(1 a)\n');
  assert.strictEqual(run('(display (vector-map number? (vector 1 (quote a))))'), '#(#t #f)\n');
});

test('vector-map ERROR rows', () => {
  assert.throws(() => env.get('vector-map')([env.get('abs')]), { name: 'SxprError', message: 'builtin: vector-map expects 2 arguments, got 1' });
  assert.throws(() => env.get('vector-map')([env.get('abs'), new Vector([1]), 5]), { name: 'SxprError', message: 'builtin: vector-map expects 2 arguments, got 3' });
  assert.throws(() => env.get('vector-map')([]), { name: 'SxprError', message: 'builtin: vector-map expects 2 arguments, got 0' });
  assert.throws(() => env.get('vector-map')([5, new Vector([1])]), { name: 'SxprError', message: 'builtin: vector-map expects a function, got 5' });
  assert.throws(() => env.get('vector-map')([5, 5]), { name: 'SxprError', message: 'builtin: vector-map expects a function, got 5' });
  assert.throws(() => env.get('vector-map')([env.get('abs'), 5]), { name: 'SxprError', message: 'builtin: vector-map expects a vector, got 5' });
  assert.throws(() => env.get('vector-map')([env.get('abs'), [1]]), { name: 'SxprError', message: 'builtin: vector-map expects a vector, got (1)' });

  assert.throws(() => runSource('(vector-map 5 (vector 1))'), { name: 'SxprError', message: 'builtin: vector-map expects a function, got 5' });
  assert.throws(() => runSource('(vector-map abs 5)'), { name: 'SxprError', message: 'builtin: vector-map expects a vector, got 5' });
  assert.throws(() => runSource('(vector-map abs (quote (1)))'), { name: 'SxprError', message: 'builtin: vector-map expects a vector, got (1)' });
});

test('vector-for-each VALUE rows', () => {
  assert.strictEqual(env.get('vector-for-each')([env.get('number?'), new Vector([1, 2])]), false);
  assert.strictEqual(env.get('vector-for-each')([env.get('number?'), new Vector()]), false);

  assert.strictEqual(run('(display (vector-for-each display (vector 1 2)))'), '1\n2\n#f\n');
  assert.strictEqual(run('(display (vector-for-each number? (vector)))'), '#f\n');
});

test('vector-for-each ERROR rows', () => {
  assert.throws(() => env.get('vector-for-each')([env.get('number?')]), { name: 'SxprError', message: 'builtin: vector-for-each expects 2 arguments, got 1' });
  assert.throws(() => env.get('vector-for-each')([env.get('number?'), new Vector([1]), 5]), { name: 'SxprError', message: 'builtin: vector-for-each expects 2 arguments, got 3' });
  assert.throws(() => env.get('vector-for-each')([]), { name: 'SxprError', message: 'builtin: vector-for-each expects 2 arguments, got 0' });
  assert.throws(() => env.get('vector-for-each')([5, new Vector()]), { name: 'SxprError', message: 'builtin: vector-for-each expects a function, got 5' });
  assert.throws(() => env.get('vector-for-each')([5, 5]), { name: 'SxprError', message: 'builtin: vector-for-each expects a function, got 5' });
  assert.throws(() => env.get('vector-for-each')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: vector-for-each expects a vector, got 5' });
  assert.throws(() => env.get('vector-for-each')([env.get('number?'), [1]]), { name: 'SxprError', message: 'builtin: vector-for-each expects a vector, got (1)' });

  assert.throws(() => runSource('(vector-for-each 5 (vector))'), { name: 'SxprError', message: 'builtin: vector-for-each expects a function, got 5' });
  assert.throws(() => runSource('(vector-for-each number? 5)'), { name: 'SxprError', message: 'builtin: vector-for-each expects a vector, got 5' });
  assert.throws(() => runSource('(vector-for-each number? (quote (1)))'), { name: 'SxprError', message: 'builtin: vector-for-each expects a vector, got (1)' });
});
