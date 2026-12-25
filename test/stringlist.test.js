// v0.28 §v0.28.1/§v0.28.2 — string->list, list->string
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Vector, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string->list VALUE rows', () => {
  assert.deepStrictEqual(env.get('string->list')(['abc']), ['a', 'b', 'c']);
  assert.strictEqual(format(env.get('string->list')(['abc'])), '(a b c)');
  assert.deepStrictEqual(env.get('string->list')(['']), []);
  assert.strictEqual(format(env.get('string->list')([''])), '()');
  assert.strictEqual(format(env.get('string->list')(['a b'])), '(a   b)');
  assert.strictEqual(format(env.get('string->list')(['x'])), '(x)');
  assert.strictEqual(run('(display (string->list "abc"))'), '(a b c)\n');
  assert.strictEqual(run('(display (string->list ""))'), '()\n');
  assert.strictEqual(run('(display (string->list "a b"))'), '(a   b)\n');
  assert.strictEqual(run('(display (string->list "x"))'), '(x)\n');
});

test('string->list ERROR rows', () => {
  assert.throws(() => env.get('string->list')([]), { name: 'SxprError', message: 'builtin: string->list expects 1 argument, got 0' });
  assert.throws(() => env.get('string->list')(['a', 'b']), { name: 'SxprError', message: 'builtin: string->list expects 1 argument, got 2' });
  assert.throws(() => env.get('string->list')([5]), { name: 'SxprError', message: 'builtin: string->list expects a string, got 5' });
  assert.throws(() => runSource('(string->list)'), { name: 'SxprError', message: 'builtin: string->list expects 1 argument, got 0' });
  assert.throws(() => runSource('(string->list "a" "b")'), { name: 'SxprError', message: 'builtin: string->list expects 1 argument, got 2' });
  assert.throws(() => runSource('(string->list 5)'), { name: 'SxprError', message: 'builtin: string->list expects a string, got 5' });
});

test('list->string VALUE rows', () => {
  assert.strictEqual(env.get('list->string')([[new Sym('a'), new Sym('b'), new Sym('c')]]), 'abc');
  assert.strictEqual(env.get('list->string')([[]]), '');
  assert.strictEqual(env.get('list->string')([['hi', 'there']]), 'hithere');
  assert.strictEqual(env.get('list->string')([['a', new Sym('b')]]), 'ab');
  assert.strictEqual(run('(display (list->string (quote (a b c))))'), 'abc\n');
  assert.strictEqual(run('(display (list->string (quote ())))'), '\n');
  assert.strictEqual(run('(display (list->string (list "hi" "there")))'), 'hithere\n');
  assert.strictEqual(run('(display (list->string (list "a" (quote b))))'), 'ab\n');
});

test('list->string ERROR rows', () => {
  assert.throws(() => env.get('list->string')([['a', 5]]), { name: 'SxprError', message: 'builtin: list->string expects strings, got 5' });
  assert.throws(() => env.get('list->string')([[5, 'a']]), { name: 'SxprError', message: 'builtin: list->string expects strings, got 5' });
  assert.throws(() => env.get('list->string')([new Vector([1, 2])]), { name: 'SxprError', message: 'builtin: list->string expects a list, got #(1 2)' });
  assert.throws(() => env.get('list->string')([]), { name: 'SxprError', message: 'builtin: list->string expects 1 argument, got 0' });
  assert.throws(() => env.get('list->string')([['a'], ['b']]), { name: 'SxprError', message: 'builtin: list->string expects 1 argument, got 2' });
  assert.throws(() => runSource('(list->string)'), { name: 'SxprError', message: 'builtin: list->string expects 1 argument, got 0' });
  assert.throws(() => runSource('(list->string (list "a") (list "b"))'), { name: 'SxprError', message: 'builtin: list->string expects 1 argument, got 2' });
  assert.throws(() => runSource('(list->string 5)'), { name: 'SxprError', message: 'builtin: list->string expects a list, got 5' });
  assert.throws(() => runSource('(list->string (vector 1 2))'), { name: 'SxprError', message: 'builtin: list->string expects a list, got #(1 2)' });
});
