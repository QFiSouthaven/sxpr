// v0.32 §v0.32.2–§v0.32.3 — list-index, vector-index
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('list-index VALUE rows', () => {
  assert.strictEqual(env.get('list-index')([env.get('number?'), [new Sym('a'), 1, 2]]), 1);
  assert.strictEqual(env.get('list-index')([env.get('number?'), [1, 2]]), 0);
  assert.strictEqual(env.get('list-index')([env.get('number?'), [new Sym('a'), new Sym('b')]]), false);
  assert.strictEqual(env.get('list-index')([env.get('number?'), []]), false);
  assert.strictEqual(env.get('list-index')([env.get('even?'), [1, 3, 4, 5]]), 2);

  assert.strictEqual(run('(display (list-index number? (quote (a 1 2))))'), '1\n');
  assert.strictEqual(run('(display (list-index number? (quote (1 2))))'), '0\n');
  assert.strictEqual(run('(display (list-index number? (quote (a b))))'), '#f\n');
  assert.strictEqual(run('(display (list-index number? (quote ())))'), '#f\n');
  assert.strictEqual(run('(display (list-index even? (quote (1 3 4 5))))'), '2\n');
});

test('list-index ERROR rows', () => {
  assert.throws(() => env.get('list-index')([env.get('number?')]), { name: 'SxprError', message: 'builtin: list-index expects 2 arguments, got 1' });
  assert.throws(() => env.get('list-index')([env.get('number?'), [1], 5]), { name: 'SxprError', message: 'builtin: list-index expects 2 arguments, got 3' });
  assert.throws(() => env.get('list-index')([5, [1]]), { name: 'SxprError', message: 'builtin: list-index expects a function, got 5' });
  assert.throws(() => env.get('list-index')([5, 5]), { name: 'SxprError', message: 'builtin: list-index expects a function, got 5' });
  assert.throws(() => env.get('list-index')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: list-index expects a list, got 5' });
  assert.throws(() => env.get('list-index')([env.get('number?'), new Vector([1])]), { name: 'SxprError', message: 'builtin: list-index expects a list, got #(1)' });

  assert.throws(() => runSource('(list-index 5 (quote (1)))'), { name: 'SxprError', message: 'builtin: list-index expects a function, got 5' });
  assert.throws(() => runSource('(list-index 5 5)'), { name: 'SxprError', message: 'builtin: list-index expects a function, got 5' });
  assert.throws(() => runSource('(list-index number? 5)'), { name: 'SxprError', message: 'builtin: list-index expects a list, got 5' });
  assert.throws(() => runSource('(list-index number? (vector 1))'), { name: 'SxprError', message: 'builtin: list-index expects a list, got #(1)' });
});

test('vector-index VALUE rows', () => {
  assert.strictEqual(env.get('vector-index')([env.get('number?'), new Vector([new Sym('a'), 1])]), 1);
  assert.strictEqual(env.get('vector-index')([env.get('number?'), new Vector([1, 2])]), 0);
  assert.strictEqual(env.get('vector-index')([env.get('number?'), new Vector([new Sym('a')])]), false);
  assert.strictEqual(env.get('vector-index')([env.get('number?'), new Vector()]), false);
  assert.strictEqual(env.get('vector-index')([env.get('number?'), new Vector([1, new Sym('a'), 2])]), 0);

  assert.strictEqual(run('(display (vector-index number? (vector (quote a) 1)))'), '1\n');
  assert.strictEqual(run('(display (vector-index number? (vector 1 2)))'), '0\n');
  assert.strictEqual(run('(display (vector-index number? (vector (quote a))))'), '#f\n');
  assert.strictEqual(run('(display (vector-index number? (vector)))'), '#f\n');
  assert.strictEqual(run('(display (vector-index number? (vector 1 (quote a) 2)))'), '0\n');
});

test('vector-index ERROR rows', () => {
  assert.throws(() => env.get('vector-index')([env.get('number?')]), { name: 'SxprError', message: 'builtin: vector-index expects 2 arguments, got 1' });
  assert.throws(() => env.get('vector-index')([env.get('number?'), new Vector([1]), 5]), { name: 'SxprError', message: 'builtin: vector-index expects 2 arguments, got 3' });
  assert.throws(() => env.get('vector-index')([5, new Vector()]), { name: 'SxprError', message: 'builtin: vector-index expects a function, got 5' });
  assert.throws(() => env.get('vector-index')([5, 5]), { name: 'SxprError', message: 'builtin: vector-index expects a function, got 5' });
  assert.throws(() => env.get('vector-index')([env.get('number?'), 5]), { name: 'SxprError', message: 'builtin: vector-index expects a vector, got 5' });
  assert.throws(() => env.get('vector-index')([env.get('number?'), [1]]), { name: 'SxprError', message: 'builtin: vector-index expects a vector, got (1)' });

  assert.throws(() => runSource('(vector-index 5 (vector))'), { name: 'SxprError', message: 'builtin: vector-index expects a function, got 5' });
  assert.throws(() => runSource('(vector-index 5 5)'), { name: 'SxprError', message: 'builtin: vector-index expects a function, got 5' });
  assert.throws(() => runSource('(vector-index number? 5)'), { name: 'SxprError', message: 'builtin: vector-index expects a vector, got 5' });
  assert.throws(() => runSource('(vector-index number? (quote (1)))'), { name: 'SxprError', message: 'builtin: vector-index expects a vector, got (1)' });
});
