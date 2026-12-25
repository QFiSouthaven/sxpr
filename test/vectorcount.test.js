// v0.35 §v0.35.1–§v0.35.2 — vector-count, vector-member
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('vector-count VALUE rows', () => {
  assert.strictEqual(env.get('vector-count')([env.get('number?'), new Vector([1, new Sym('a'), 2])]), 2);
  assert.strictEqual(run('(display (vector-count number? (vector 1 (quote a) 2)))'), '2\n');

  assert.strictEqual(env.get('vector-count')([env.get('number?'), new Vector()]), 0);
  assert.strictEqual(run('(display (vector-count number? (vector)))'), '0\n');

  assert.strictEqual(env.get('vector-count')([env.get('number?'), new Vector([new Sym('a')])]), 0);
  assert.strictEqual(run('(display (vector-count number? (vector (quote a))))'), '0\n');

  assert.strictEqual(env.get('vector-count')([env.get('even?'), new Vector([1, 2, 3, 4])]), 2);
  assert.strictEqual(run('(display (vector-count even? (vector 1 2 3 4)))'), '2\n');
});

test('vector-count ERROR rows', () => {
  assert.throws(() => env.get('vector-count')([env.get('number?')]), { name: 'SxprError', message: 'builtin: vector-count expects 2 arguments, got 1' });
  assert.throws(() => runSource('(vector-count number?)'), { name: 'SxprError', message: 'builtin: vector-count expects 2 arguments, got 1' });

  assert.throws(() => env.get('vector-count')([5, new Vector()]), { name: 'SxprError', message: 'builtin: vector-count expects a function, got 5' });
  assert.throws(() => runSource('(vector-count 5 (vector))'), { name: 'SxprError', message: 'builtin: vector-count expects a function, got 5' });

  assert.throws(() => env.get('vector-count')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: vector-count expects a vector, got 5' });
  assert.throws(() => runSource('(vector-count number? 5)'), { name: 'SxprError', message: 'builtin: vector-count expects a vector, got 5' });

  assert.throws(() => env.get('vector-count')([env.get('number?'), [1]]), { name: 'SxprError', message: 'builtin: vector-count expects a vector, got (1)' });
  assert.throws(() => runSource('(vector-count number? (quote (1)))'), { name: 'SxprError', message: 'builtin: vector-count expects a vector, got (1)' });
});

test('vector-member VALUE rows', () => {
  assert.strictEqual(env.get('vector-member')([new Sym('b'), new Vector([new Sym('a'), new Sym('b'), new Sym('c')])]), 1);
  assert.strictEqual(run('(display (vector-member (quote b) (vector (quote a) (quote b) (quote c))))'), '1\n');

  assert.strictEqual(env.get('vector-member')([new Sym('z'), new Vector([new Sym('a')])]), false);
  assert.strictEqual(run('(display (vector-member (quote z) (vector (quote a))))'), '#f\n');

  assert.strictEqual(env.get('vector-member')([1, new Vector([1, 1])]), 0);
  assert.strictEqual(run('(display (vector-member 1 (vector 1 1)))'), '0\n');

  assert.strictEqual(env.get('vector-member')(['a', new Vector([new Sym('a')])]), false);
  assert.strictEqual(run('(display (vector-member "a" (vector (quote a))))'), '#f\n');

  assert.strictEqual(env.get('vector-member')([new Sym('a'), new Vector()]), false);
  assert.strictEqual(run('(display (vector-member (quote a) (vector)))'), '#f\n');
});

test('vector-member ERROR rows', () => {
  assert.throws(() => env.get('vector-member')([new Sym('a')]), { name: 'SxprError', message: 'builtin: vector-member expects 2 arguments, got 1' });
  assert.throws(() => runSource('(vector-member (quote a))'), { name: 'SxprError', message: 'builtin: vector-member expects 2 arguments, got 1' });

  assert.throws(() => env.get('vector-member')([new Sym('a'), 5]), { name: 'SxprError', message: 'builtin: vector-member expects a vector, got 5' });
  assert.throws(() => runSource('(vector-member (quote a) 5)'), { name: 'SxprError', message: 'builtin: vector-member expects a vector, got 5' });

  assert.throws(() => env.get('vector-member')([new Sym('a'), [new Sym('a')]]), { name: 'SxprError', message: 'builtin: vector-member expects a vector, got (a)' });
  assert.throws(() => runSource('(vector-member (quote a) (quote (a)))'), { name: 'SxprError', message: 'builtin: vector-member expects a vector, got (a)' });
});
