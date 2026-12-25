// v0.33 §v0.33.1 — string-contains?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-contains? VALUE rows', () => {
  assert.strictEqual(env.get('string-contains?')(['banana', 'nan']), true);
  assert.strictEqual(env.get('string-contains?')(['banana', 'xyz']), false);
  assert.strictEqual(env.get('string-contains?')(['', '']), true);
  assert.strictEqual(env.get('string-contains?')(['a', '']), true);
  assert.strictEqual(env.get('string-contains?')(['', 'a']), false);
  assert.strictEqual(env.get('string-contains?')(['HELLO', 'hello']), false);
  assert.strictEqual(env.get('string-contains?')(['HELLO', 'HELLO']), true);
  assert.strictEqual(env.get('string-contains?')(['a', 'a']), true);
  assert.strictEqual(run('(display (string-contains? "banana" "nan"))'), '#t\n');
  assert.strictEqual(run('(display (string-contains? "banana" "xyz"))'), '#f\n');
  assert.strictEqual(run('(display (string-contains? "" ""))'), '#t\n');
  assert.strictEqual(run('(display (string-contains? "a" ""))'), '#t\n');
  assert.strictEqual(run('(display (string-contains? "" "a"))'), '#f\n');
  assert.strictEqual(run('(display (string-contains? "HELLO" "hello"))'), '#f\n');
  assert.strictEqual(run('(display (string-contains? "HELLO" "HELLO"))'), '#t\n');
  assert.strictEqual(run('(display (string-contains? "a" "a"))'), '#t\n');
});

test('string-contains? ERROR rows', () => {
  assert.throws(() => env.get('string-contains?')([new Sym('a')]), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 1' });
  assert.throws(() => env.get('string-contains?')(['a', 'b', 'c']), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-contains?')([]), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 0' });
  assert.throws(() => env.get('string-contains?')([5, 'a']), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got 5' });
  assert.throws(() => env.get('string-contains?')(['a', 5]), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got 5' });
  assert.throws(() => env.get('string-contains?')([new Vector([1]), 'a']), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got #(1)' });
  assert.throws(() => runSource('(string-contains? 5 "a")'), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got 5' });
  assert.throws(() => runSource('(string-contains? "a" 5)'), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got 5' });
  assert.throws(() => runSource('(string-contains? (vector 1) "a")'), { name: 'SxprError', message: 'builtin: string-contains? expects two strings, got #(1)' });
  assert.throws(() => runSource('(string-contains? "a")'), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-contains? "a" "b" "c")'), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 3' });
  assert.throws(() => runSource('(string-contains?)'), { name: 'SxprError', message: 'builtin: string-contains? expects 2 arguments, got 0' });
});
