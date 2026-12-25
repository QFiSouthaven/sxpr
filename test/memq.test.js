// v0.32 §v0.32.1 — memq (eq?-based member)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('memq VALUE rows', () => {
  assert.deepStrictEqual(env.get('memq')([new Sym('b'), [new Sym('a'), new Sym('b'), new Sym('c'), new Sym('b')]]), [new Sym('b'), new Sym('c'), new Sym('b')]);
  assert.strictEqual(env.get('memq')([new Sym('z'), [new Sym('a'), new Sym('b'), new Sym('c')]]), false);
  assert.strictEqual(env.get('memq')([new Sym('a'), []]), false);
  assert.strictEqual(env.get('memq')(['a', [new Sym('a'), new Sym('b')]]), false);
  assert.deepStrictEqual(env.get('memq')([1, [1.5, 1]]), [1]);
  assert.deepStrictEqual(env.get('memq')([1, [1, 2]]), [1, 2]);
  assert.strictEqual(run('(display (memq (quote b) (quote (a b c b))))'), '(b c b)\n');
  assert.strictEqual(run('(display (memq (quote z) (quote (a b c))))'), '#f\n');
  assert.strictEqual(run('(display (memq (quote a) (quote ())))'), '#f\n');
  assert.strictEqual(run('(display (memq "a" (quote (a b))))'), '#f\n');
  assert.strictEqual(run('(display (memq 1 (quote (1.5 1))))'), '(1)\n');
  assert.strictEqual(run('(display (memq 1 (quote (1 2))))'), '(1 2)\n');
});

test('memq ERROR rows', () => {
  assert.throws(() => env.get('memq')([new Sym('b')]), { name: 'SxprError', message: 'builtin: memq expects 2 arguments, got 1' });
  assert.throws(() => env.get('memq')([new Sym('b'), [1], 5]), { name: 'SxprError', message: 'builtin: memq expects 2 arguments, got 3' });
  assert.throws(() => env.get('memq')([5, 5]), { name: 'SxprError', message: 'builtin: memq expects a list, got 5' });
  assert.throws(() => env.get('memq')([5, new Vector([1])]), { name: 'SxprError', message: 'builtin: memq expects a list, got #(1)' });
  assert.throws(() => runSource('(memq 5 5)'), { name: 'SxprError', message: 'builtin: memq expects a list, got 5' });
  assert.throws(() => runSource('(memq 5 (vector 1))'), { name: 'SxprError', message: 'builtin: memq expects a list, got #(1)' });
});
