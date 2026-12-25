// v0.38 §v0.38.2–§v0.38.3 — string-copy, substring
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-copy VALUE rows', () => {
  assert.strictEqual(env.get('string-copy')(['abc']), 'abc');
  assert.strictEqual(env.get('string-copy')(['']), '');
  assert.strictEqual(env.get('string-copy')(['hello world']), 'hello world');
  assert.strictEqual(run('(display (string-copy "abc"))'), 'abc\n');
  assert.strictEqual(run('(display (string-copy ""))'), '\n');
  assert.strictEqual(run('(display (string-copy "hello world"))'), 'hello world\n');
});

test('string-copy ERROR rows', () => {
  assert.throws(() => env.get('string-copy')([]), { name: 'SxprError', message: 'builtin: string-copy expects 1 argument, got 0' });
  assert.throws(() => env.get('string-copy')([5]), { name: 'SxprError', message: 'builtin: string-copy expects a string, got 5' });
  assert.throws(() => env.get('string-copy')(['a', 'b']), { name: 'SxprError', message: 'builtin: string-copy expects 1 argument, got 2' });
  assert.throws(() => runSource('(string-copy)'), { name: 'SxprError', message: 'builtin: string-copy expects 1 argument, got 0' });
  assert.throws(() => runSource('(string-copy 5)'), { name: 'SxprError', message: 'builtin: string-copy expects a string, got 5' });
  assert.throws(() => runSource('(string-copy "a" "b")'), { name: 'SxprError', message: 'builtin: string-copy expects 1 argument, got 2' });
});

test('substring VALUE rows', () => {
  assert.strictEqual(env.get('substring')(['abcdef', 1, 3]), 'bc');
  assert.strictEqual(env.get('substring')(['abcdef', 0, 6]), 'abcdef');
  assert.strictEqual(env.get('substring')(['hello', 3, 5]), 'lo');
  assert.strictEqual(env.get('substring')(['abc', 0, 99]), 'abc');
  assert.strictEqual(env.get('substring')(['abc', 0, 0]), '');
  assert.strictEqual(run('(display (substring "abcdef" 1 3))'), 'bc\n');
  assert.strictEqual(run('(display (substring "abcdef" 0 6))'), 'abcdef\n');
  assert.strictEqual(run('(display (substring "hello" 3 5))'), 'lo\n');
  assert.strictEqual(run('(display (substring "abc" 0 99))'), 'abc\n');
  assert.strictEqual(run('(display (substring "abc" 0 0))'), '\n');
});

test('substring ERROR rows', () => {
  assert.throws(() => env.get('substring')(['abc', 1]), { name: 'SxprError', message: 'builtin: substring expects 2 arguments, got 2' });
  assert.throws(() => runSource('(substring "abc" 1)'), { name: 'SxprError', message: 'builtin: substring expects 2 arguments, got 2' });
  assert.throws(() => env.get('substring')([5, 0, 1]), { name: 'SxprError', message: 'builtin: substring expects a string as its first argument, got 5' });
  assert.throws(() => runSource('(substring 5 0 1)'), { name: 'SxprError', message: 'builtin: substring expects a string as its first argument, got 5' });
  assert.throws(() => env.get('substring')(['abc', 'x', 1]), { name: 'SxprError', message: 'builtin: substring expects a number as its second argument, got x' });
  assert.throws(() => runSource('(substring "abc" "x" 1)'), { name: 'SxprError', message: 'builtin: substring expects a number as its second argument, got x' });
  assert.throws(() => env.get('substring')(['abc', 5, 6]), { name: 'SxprError', message: 'builtin: substring: from 5 out of range for string of length 3' });
  assert.throws(() => runSource('(substring "abc" 5 6)'), { name: 'SxprError', message: 'builtin: substring: from 5 out of range for string of length 3' });
  assert.throws(() => env.get('substring')(['abc', 0, 1.5]), { name: 'SxprError', message: 'builtin: substring: to must be an integer, got 1.5' });
  assert.throws(() => runSource('(substring "abc" 0 1.5)'), { name: 'SxprError', message: 'builtin: substring: to must be an integer, got 1.5' });
});
