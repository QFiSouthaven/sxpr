// v0.22 §v0.22.1 — flatten
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { Vector, HashMap, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('F1 multi-level nesting', () => {
  const out = env.get('flatten')([[1, [2, [3, 4]], 5]]);
  assert.strictEqual(format(out), '(1 2 3 4 5)');
  assert.deepStrictEqual(out, [1, 2, 3, 4, 5]);
  assert.strictEqual(run('(display (flatten (quote (1 (2 (3 4)) 5))))'), '(1 2 3 4 5)\n');
});

test('F2 one-level nesting', () => {
  const out = env.get('flatten')([[1, [2, 3], 4]]);
  assert.strictEqual(format(out), '(1 2 3 4)');
  assert.deepStrictEqual(out, [1, 2, 3, 4]);
});

test('F3 empty list', () => {
  const out = env.get('flatten')([[]]);
  assert.strictEqual(format(out), '()');
  assert.deepStrictEqual(out, []);
  assert.strictEqual(run('(display (flatten (quote ())))'), '()\n');
});

test('F4 atom-only list', () => {
  const out = env.get('flatten')([[new Sym('a')]]);
  assert.strictEqual(format(out), '(a)');
  assert.deepStrictEqual(out, [new Sym('a')]);
  assert.strictEqual(run('(display (flatten (quote (a))))'), '(a)\n');
});

test('F5 empty nested list contributes nothing', () => {
  const out = env.get('flatten')([[[1], []]]);
  assert.strictEqual(format(out), '(1)');
  assert.deepStrictEqual(out, [1]);
});

test('F6 Vector-as-atom', () => {
  const out = env.get('flatten')([[new Vector([1, 2]), [3]]]);
  assert.strictEqual(format(out), '(#(1 2) 3)');
  assert.strictEqual(run('(display (flatten (list (vector 1 2) (quote (3)))))'), '(#(1 2) 3)\n');
});

test('F7 HashMap-as-atom', () => {
  const out = env.get('flatten')([[new HashMap(), [3]]]);
  assert.strictEqual(format(out), '(#<hashmap 0> 3)');
});

test('F8 non-list errors', () => {
  assert.throws(() => env.get('flatten')(5), { name: 'SxprError', message: 'builtin: flatten expects a list, got 5' });
  assert.throws(() => env.get('flatten')('ab'), { name: 'SxprError', message: 'builtin: flatten expects a list, got ab' });
  assert.throws(() => env.get('flatten')(true), { name: 'SxprError', message: 'builtin: flatten expects a list, got #t' });
  assert.throws(() => env.get('flatten')(new Sym('a')), { name: 'SxprError', message: 'builtin: flatten expects a list, got a' });
  assert.throws(() => env.get('flatten')(new Vector([1, 2])), { name: 'SxprError', message: 'builtin: flatten expects a list, got #(1 2)' });
  assert.throws(() => runSource('(flatten 5)'), { name: 'SxprError', message: 'builtin: flatten expects a list, got 5' });
});

test('F9 arity errors', () => {
  assert.throws(() => env.get('flatten')([]), { name: 'SxprError', message: 'builtin: flatten expects 1 argument, got 0' });
  assert.throws(() => env.get('flatten')([[1], [2]]), { name: 'SxprError', message: 'builtin: flatten expects 1 argument, got 2' });
  assert.throws(() => runSource('(flatten (quote (1)) (quote (2)))'), { name: 'SxprError', message: 'builtin: flatten expects 1 argument, got 2' });
});

test('F10 input-never-mutated proof', () => {
  const lst = [1, [2, [3, 4]], 5];
  const before = format(lst);
  const out = env.get('flatten')([lst]);
  assert.notStrictEqual(out, lst);
  assert.strictEqual(format(lst), before);
});
