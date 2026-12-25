// v0.25 §v0.25.1 — pair?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Closure, Macro, HashMap, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('pair? VALUE rows', () => {
  assert.strictEqual(env.get('pair?')([['a', 'b']]), true);
  assert.strictEqual(env.get('pair?')([[]]), false);
  assert.strictEqual(env.get('pair?')([5]), false);
  assert.strictEqual(env.get('pair?')([new Sym('a')]), false);
  assert.strictEqual(env.get('pair?')([new Vector([1, 2])]), false);
  assert.strictEqual(env.get('pair?')([true]), false);
  assert.strictEqual(env.get('pair?')([false]), false);
  assert.strictEqual(env.get('pair?')([new Closure(['x'], [], env)]), false);
  assert.strictEqual(env.get('pair?')([new Macro('m', ['x'], [], env)]), false);
  assert.strictEqual(env.get('pair?')([new HashMap()]), false);
  assert.strictEqual(run('(display (pair? (quote (1 2))))'), '#t\n');
  assert.strictEqual(run('(display (pair? (quote ())))'), '#f\n');
  assert.strictEqual(run('(display (pair? 5))'), '#f\n');
});

test('pair? ERROR rows', () => {
  assert.throws(() => env.get('pair?')([]), { name: 'SxprError', message: 'builtin: pair? expects 1 argument, got 0' });
  assert.throws(() => env.get('pair?')([1, 2]), { name: 'SxprError', message: 'builtin: pair? expects 1 argument, got 2' });
  assert.throws(() => runSource('(pair? 1 2)'), { name: 'SxprError', message: 'builtin: pair? expects 1 argument, got 2' });
  assert.throws(() => runSource('(pair?)'), { name: 'SxprError', message: 'builtin: pair? expects 1 argument, got 0' });
});
