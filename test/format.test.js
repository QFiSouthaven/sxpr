// v0.45 §v0.45.1–§v0.45.2 — format
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('format VALUE rows', () => {
  assert.strictEqual(env.get('format')(['hello ~a', 'world']), 'hello world');
  assert.strictEqual(run('(display (format "hello ~a" "world"))'), 'hello world\n');

  assert.strictEqual(env.get('format')(['~a + ~a = ~a', 1, 2, 3]), '1 + 2 = 3');
  assert.strictEqual(run('(display (format "~a + ~a = ~a" 1 2 3))'), '1 + 2 = 3\n');

  assert.strictEqual(env.get('format')(['~s says ~a', 'hi', 42]), '"hi" says 42');
  assert.strictEqual(run('(display (format "~s says ~a" "hi" 42))'), '"hi" says 42\n');

  assert.strictEqual(env.get('format')(['100~~']), '100~');
  assert.strictEqual(run('(display (format "100~~"))'), '100~\n');

  assert.strictEqual(env.get('format')(['no directives here']), 'no directives here');
  assert.strictEqual(run('(display (format "no directives here"))'), 'no directives here\n');

  assert.strictEqual(env.get('format')(['~a~a~a', 'a', 'b', 'c']), 'abc');
  assert.strictEqual(run('(display (format "~a~a~a" "a" "b" "c"))'), 'abc\n');

  assert.strictEqual(env.get('format')(['~a items', [1, 2]]), '(1 2) items');
  assert.strictEqual(run('(display (format "~a items" (quote (1 2))))'), '(1 2) items\n');

  assert.strictEqual(env.get('format')(['']), '');
  assert.strictEqual(run('(display (format ""))'), '\n');

  assert.strictEqual(env.get('format')(['~n']), '\n');
  assert.strictEqual(run('(display (format "~n"))'), '\n\n');

  assert.strictEqual(env.get('format')(['~~']), '~');
  assert.strictEqual(run('(display (format "~~"))'), '~\n');

  assert.strictEqual(env.get('format')(['~s', 42]), '42');
  assert.strictEqual(run('(display (format "~s" 42))'), '42\n');

  assert.strictEqual(env.get('format')(['~a', [1, 2]]), '(1 2)');
  assert.strictEqual(run('(display (format "~a" (quote (1 2))))'), '(1 2)\n');

  assert.strictEqual(env.get('format')(['~a~s~n', 1, 2]), '12\n');
  assert.strictEqual(run('(display (format "~a~s~n" 1 2))'), '12\n\n');
});

test('format ERROR rows', () => {
  throws(() => env.get('format')([]), 'builtin: format expects at least 1 argument, got 0', 'builtin');
  throws(() => runSource('(format)'), 'builtin: format expects at least 1 argument, got 0', 'builtin');

  throws(() => env.get('format')([5]), 'builtin: format expects a string, got 5', 'builtin');
  throws(() => runSource('(format 5)'), 'builtin: format expects a string, got 5', 'builtin');

  throws(() => env.get('format')(['ab', 1]), 'builtin: format: too many arguments', 'builtin');
  throws(() => runSource('(format "ab" 1)'), 'builtin: format: too many arguments', 'builtin');

  throws(() => env.get('format')(['~a']), 'builtin: format: too few arguments', 'builtin');
  throws(() => runSource('(format "~a")'), 'builtin: format: too few arguments', 'builtin');

  throws(() => env.get('format')(['~x', 1]), 'builtin: format: unknown directive ~x', 'builtin');
  throws(() => runSource('(format "~x" 1)'), 'builtin: format: unknown directive ~x', 'builtin');

  throws(() => env.get('format')(['~a~a', 1]), 'builtin: format: too few arguments', 'builtin');
  throws(() => runSource('(format "~a~a" 1)'), 'builtin: format: too few arguments', 'builtin');
});
