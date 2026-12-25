// v0.21 §v0.21.1/§v0.21.2 — remove, dedupe
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('R1 numeric multi-removal', () => {
  const out = env.get('remove')([1, [1, 2, 1, 3]]);
  assert.strictEqual(format(out), '(2 3)');
  assert.deepStrictEqual(out, [2, 3]);
  assert.strictEqual(run('(display (remove 1 (quote (1 2 1 3))))'), '(2 3)\n');
});

test('R2 Sym removal', () => {
  const out = env.get('remove')([new Sym('a'), [new Sym('a'), new Sym('b'), new Sym('c')]]);
  assert.strictEqual(format(out), '(b c)');
  assert.deepStrictEqual(out, [new Sym('b'), new Sym('c')]);
  assert.strictEqual(run('(display (remove (quote a) (quote (a b c))))'), '(b c)\n');
});

test('R3 absent element returns a NEW equal list', () => {
  const lst = [1, 2, 3];
  const out = env.get('remove')([5, lst]);
  assert.notStrictEqual(out, lst);
  assert.deepStrictEqual(out, [1, 2, 3]);
  assert.strictEqual(format(out), '(1 2 3)');
});

test('R4 x-any-value', () => {
  const out = env.get('remove')([[1], [[1], [2], [1]]]);
  assert.strictEqual(format(out), '((2))');
  assert.deepStrictEqual(out, [[2]]);
  const s = env.get('remove')(['x', ['x', 'y']]);
  assert.strictEqual(format(s), '(y)');
  assert.deepStrictEqual(s, ['y']);
  const b = env.get('remove')([true, [true, false]]);
  assert.strictEqual(format(b), '(#f)');
  assert.deepStrictEqual(b, [false]);
  const v = env.get('remove')([new Vector([1]), [1, 2]]);
  assert.strictEqual(format(v), '(1 2)');
  assert.deepStrictEqual(v, [1, 2]);
});

test('R5 non-list lst errors', () => {
  assert.throws(() => env.get('remove')([1, 5]), { name: 'SxprError', message: 'builtin: remove expects a list, got 5' });
  assert.throws(() => env.get('remove')([1, 'ab']), { name: 'SxprError', message: 'builtin: remove expects a list, got ab' });
  assert.throws(() => env.get('remove')([1, true]), { name: 'SxprError', message: 'builtin: remove expects a list, got #t' });
  assert.throws(() => env.get('remove')([1, new Vector([1, 2])]), { name: 'SxprError', message: 'builtin: remove expects a list, got #(1 2)' });
  assert.throws(() => runSource('(remove 1 5)'), { name: 'SxprError', message: 'builtin: remove expects a list, got 5' });
});

test('R6 arity errors', () => {
  assert.throws(() => env.get('remove')([]), { name: 'SxprError', message: 'builtin: remove expects 2 arguments, got 0' });
  assert.throws(() => env.get('remove')([1]), { name: 'SxprError', message: 'builtin: remove expects 2 arguments, got 1' });
  assert.throws(() => env.get('remove')([1, [1, 2], 3]), { name: 'SxprError', message: 'builtin: remove expects 2 arguments, got 3' });
  assert.throws(() => runSource('(remove 1)'), { name: 'SxprError', message: 'builtin: remove expects 2 arguments, got 1' });
});

test('R7 input-never-mutated proof', () => {
  const lst = [1, 2, 1];
  const snapshot = lst.slice();
  env.get('remove')([1, lst]);
  assert.deepStrictEqual(lst, snapshot);
});

test('R8 empty lst', () => {
  const out = env.get('remove')([1, []]);
  assert.strictEqual(format(out), '()');
  assert.deepStrictEqual(out, []);
});

test('D1 numeric dedupe', () => {
  const out = env.get('dedupe')([[1, 2, 1, 3, 2]]);
  assert.strictEqual(format(out), '(1 2 3)');
  assert.deepStrictEqual(out, [1, 2, 3]);
  assert.strictEqual(run('(display (dedupe (quote (1 2 1 3 2))))'), '(1 2 3)\n');
});

test('D2 mixed dedupe', () => {
  const out = env.get('dedupe')([[new Sym('a'), new Sym('b'), new Sym('a'), [1], [1], new Sym('c')]]);
  assert.strictEqual(format(out), '(a b (1) c)');
  assert.deepStrictEqual(out, [new Sym('a'), new Sym('b'), [1], new Sym('c')]);
});

test('D3 empty dedupe', () => {
  const out = env.get('dedupe')([[]]);
  assert.strictEqual(format(out), '()');
  assert.deepStrictEqual(out, []);
  assert.strictEqual(run('(display (dedupe (quote ())))'), '()\n');
});

test('D4 non-list errors', () => {
  assert.throws(() => env.get('dedupe')(5), { name: 'SxprError', message: 'builtin: dedupe expects a list, got 5' });
  assert.throws(() => env.get('dedupe')('ab'), { name: 'SxprError', message: 'builtin: dedupe expects a list, got ab' });
  assert.throws(() => env.get('dedupe')(true), { name: 'SxprError', message: 'builtin: dedupe expects a list, got #t' });
  assert.throws(() => env.get('dedupe')(new Vector([1, 2])), { name: 'SxprError', message: 'builtin: dedupe expects a list, got #(1 2)' });
  assert.throws(() => runSource('(dedupe 5)'), { name: 'SxprError', message: 'builtin: dedupe expects a list, got 5' });
});

test('D5 arity errors', () => {
  assert.throws(() => env.get('dedupe')([]), { name: 'SxprError', message: 'builtin: dedupe expects 1 argument, got 0' });
  assert.throws(() => env.get('dedupe')([[1], [2]]), { name: 'SxprError', message: 'builtin: dedupe expects 1 argument, got 2' });
  assert.throws(() => runSource('(dedupe (quote (1)) (quote (2)))'), { name: 'SxprError', message: 'builtin: dedupe expects 1 argument, got 2' });
});

test('D6 first-occurrence order on a repeat-heavy list', () => {
  const out = env.get('dedupe')([[1, 1, 1]]);
  assert.strictEqual(format(out), '(1)');
  assert.deepStrictEqual(out, [1]);
});
