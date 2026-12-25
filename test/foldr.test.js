// v0.36 §v0.36.1 — foldr (the right fold)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('foldr VALUE rows', () => {
  assert.deepStrictEqual(env.get('foldr')([env.get('cons'), [], [new Sym('a'), new Sym('b'), new Sym('c')]]), [new Sym('a'), new Sym('b'), new Sym('c')]);
  assert.strictEqual(env.get('foldr')([env.get('+'), 0, [1, 2, 3]]), 6);
  assert.strictEqual(env.get('foldr')([env.get('-'), 0, [1, 2, 3]]), 2);
  assert.deepStrictEqual(env.get('foldr')([env.get('cons'), [], []]), []);
  assert.strictEqual(env.get('foldr')([env.get('+'), 5, [1, 2]]), 8);
  assert.strictEqual(env.get('foldr')([env.get('cons'), 0, []]), 0);
  assert.strictEqual(env.get('fold')([env.get('-'), 0, [1, 2, 3]]), 2);
  assert.deepStrictEqual(env.get('fold')([env.get('cons'), [], [new Sym('a'), new Sym('b'), new Sym('c')]]), [new Sym('c'), new Sym('b'), new Sym('a')]);

  const abc = runSource('(define abc (quote (a b c)))')[0];
  assert.deepStrictEqual(env.get('foldr')([env.get('cons'), [], abc]), [new Sym('a'), new Sym('b'), new Sym('c')]);

  assert.strictEqual(run('(display (foldr cons (quote ()) (quote (a b c))))'), '(a b c)\n');
  assert.strictEqual(run('(display (foldr + 0 (quote (1 2 3))))'), '6\n');
  assert.strictEqual(run('(display (foldr - 0 (quote (1 2 3))))'), '2\n');
  assert.strictEqual(run('(display (foldr cons (quote ()) (quote ())))'), '()\n');
  assert.strictEqual(run('(display (foldr + 5 (quote (1 2))))'), '8\n');
  assert.strictEqual(run('(display (foldr cons 0 (quote ())))'), '0\n');
  assert.strictEqual(run('(display (fold cons (quote ()) (quote (a b c))))'), '(c b a)\n');
});

test('foldr ERROR rows', () => {
  assert.throws(() => env.get('foldr')([]), { name: 'SxprError', message: 'builtin: foldr expects 3 arguments, got 0' });
  assert.throws(() => env.get('foldr')([env.get('cons'), []]), { name: 'SxprError', message: 'builtin: foldr expects 3 arguments, got 2' });
  assert.throws(() => env.get('foldr')([env.get('cons'), [], [], 5]), { name: 'SxprError', message: 'builtin: foldr expects 3 arguments, got 4' });
  assert.throws(() => env.get('foldr')([5, [], []]), { name: 'SxprError', message: 'builtin: foldr expects a function as its first argument, got 5' });
  assert.throws(() => env.get('foldr')([5, 5, 5]), { name: 'SxprError', message: 'builtin: foldr expects a function as its first argument, got 5' });
  assert.throws(() => env.get('foldr')([env.get('cons'), [], 5]), { name: 'SxprError', message: 'builtin: foldr expects a list as its third argument, got 5' });

  assert.throws(() => runSource('(foldr cons (quote ()))'), { name: 'SxprError', message: 'builtin: foldr expects 3 arguments, got 2' });
  assert.throws(() => runSource('(foldr cons (quote ()) (quote ()) 5)'), { name: 'SxprError', message: 'builtin: foldr expects 3 arguments, got 4' });
  assert.throws(() => runSource('(foldr 5 (quote ()) (quote ()))'), { name: 'SxprError', message: 'builtin: foldr expects a function as its first argument, got 5' });
  assert.throws(() => runSource('(foldr cons (quote ()) 5)'), { name: 'SxprError', message: 'builtin: foldr expects a list as its third argument, got 5' });
});
