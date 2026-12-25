// v0.34 §v0.34.1 — vector-append
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('vector-append VALUE rows', () => {
  assert.strictEqual(format(env.get('vector-append')([new Vector([1]), new Vector([2])])), '#(1 2)');
  assert.strictEqual(run('(display (vector-append (vector 1) (vector 2)))'), '#(1 2)\n');
  assert.strictEqual(format(env.get('vector-append')([new Vector([1]), new Vector()])), '#(1)');
  assert.strictEqual(run('(display (vector-append (vector 1) (vector)))'), '#(1)\n');
  assert.strictEqual(format(env.get('vector-append')([new Vector(), new Vector()])), '#()');
  assert.strictEqual(run('(display (vector-append (vector) (vector)))'), '#()\n');
  assert.strictEqual(format(env.get('vector-append')([new Vector([1]), new Vector([2]), new Vector([3])])), '#(1 2 3)');
  assert.strictEqual(run('(display (vector-append (vector 1) (vector 2) (vector 3)))'), '#(1 2 3)\n');
  assert.strictEqual(format(env.get('vector-append')([])), '#()');
  assert.strictEqual(run('(display (vector-append))'), '#()\n');
  assert.strictEqual(format(env.get('vector-append')([new Vector([new Sym('a')]), new Vector([new Sym('b')])])), '#(a b)');
  assert.strictEqual(run('(display (vector-append (vector (quote a)) (vector (quote b))))'), '#(a b)\n');
});

test('vector-append ERROR rows', () => {
  assert.throws(() => env.get('vector-append')([new Vector([1]), 5]), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
  assert.throws(() => runSource('(vector-append (vector 1) 5)'), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
  assert.throws(() => env.get('vector-append')([5, new Vector([1])]), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
  assert.throws(() => runSource('(vector-append 5 (vector 1))'), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
  assert.throws(() => env.get('vector-append')([new Vector([1]), [1]]), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got (1)' });
  assert.throws(() => runSource('(vector-append (vector 1) (quote (1)))'), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got (1)' });
  assert.throws(() => env.get('vector-append')([5, 5]), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
  assert.throws(() => runSource('(vector-append 5 5)'), { name: 'SxprError', message: 'builtin: vector-append expects vectors, got 5' });
});
