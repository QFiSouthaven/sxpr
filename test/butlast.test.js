// v0.25 §v0.25.2 — butlast
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('butlast VALUE rows', () => {
  assert.deepStrictEqual(env.get('butlast')([['a','b','c']]), ['a','b']);
  assert.deepStrictEqual(env.get('butlast')([['a']]), []);
  assert.deepStrictEqual(env.get('butlast')([[]]), []); // NO empty-list error — the documented last-divergence: last throws 'last: empty list', butlast's empty result is well-defined
  assert.deepStrictEqual(env.get('butlast')([[1,2,3,4]]), [1,2,3]);
  const lst = ['a','b','c']; const out = env.get('butlast')([lst]); assert.notStrictEqual(out, lst); assert.deepStrictEqual(lst, ['a','b','c']); // input never mutated — the §v021 remove/list-copy precedent
  assert.strictEqual(run('(display (butlast (quote (a b c))))'), '(a b)\n');
  assert.strictEqual(run('(display (butlast (quote ())))'), '()\n');
  assert.strictEqual(run('(display (butlast (quote (a))))'), '()\n');
});

test('butlast ERROR rows', () => {
  assert.throws(() => env.get('butlast')([5]), { name: 'SxprError', message: 'builtin: butlast expects a list, got 5' });
  assert.throws(() => env.get('butlast')([new Vector([1,2])]), { name: 'SxprError', message: 'builtin: butlast expects a list, got #(1 2)' });
  assert.throws(() => env.get('butlast')([new Sym('a')]), { name: 'SxprError', message: 'builtin: butlast expects a list, got a' });
  assert.throws(() => env.get('butlast')([true]), { name: 'SxprError', message: 'builtin: butlast expects a list, got #t' });
  assert.throws(() => env.get('butlast')([['a','b'], ['c']]), { name: 'SxprError', message: 'builtin: butlast expects 1 argument, got 2' });
  assert.throws(() => env.get('butlast')([]), { name: 'SxprError', message: 'builtin: butlast expects 1 argument, got 0' });
  assert.throws(() => runSource('(butlast 1 2)'), { name: 'SxprError', message: 'builtin: butlast expects 1 argument, got 2' });
  assert.throws(() => runSource('(butlast 5)'), { name: 'SxprError', message: 'builtin: butlast expects a list, got 5' });
});