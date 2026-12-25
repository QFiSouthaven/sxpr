// v0.27 §v0.27.1/§v0.27.2 — string-starts-with?, string-ends-with?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-starts-with? VALUE rows', () => {
  assert.strictEqual(env.get('string-starts-with?')(['hello', 'he']), true);
  assert.strictEqual(env.get('string-starts-with?')(['hello', 'el']), false);
  assert.strictEqual(env.get('string-starts-with?')(['hello', '']), true);
  assert.strictEqual(env.get('string-starts-with?')(['', '']), true);
  assert.strictEqual(env.get('string-starts-with?')(['HELLO', 'hello']), false);
  assert.strictEqual(env.get('string-starts-with?')(['a', 'ab']), false);
  assert.strictEqual(run('(display (string-starts-with? "hello" "he"))'), '#t\n');
  assert.strictEqual(run('(display (string-starts-with? "hello" "el"))'), '#f\n');
  assert.strictEqual(run('(display (string-starts-with? "hello" ""))'), '#t\n');
});

test('string-starts-with? ERROR rows', () => {
  assert.throws(() => env.get('string-starts-with?')([]), { name: 'SxprError', message: 'builtin: string-starts-with? expects 2 arguments, got 0' });
  assert.throws(() => env.get('string-starts-with?')(['a', 'b', 'c']), { name: 'SxprError', message: 'builtin: string-starts-with? expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-starts-with?')([5, 'a']), { name: 'SxprError', message: 'builtin: string-starts-with? expects two strings, got 5' });
  assert.throws(() => env.get('string-starts-with?')(['a', 5]), { name: 'SxprError', message: 'builtin: string-starts-with? expects two strings, got 5' });
  assert.throws(() => runSource('(string-starts-with? "a")'), { name: 'SxprError', message: 'builtin: string-starts-with? expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-starts-with? 5 "a")'), { name: 'SxprError', message: 'builtin: string-starts-with? expects two strings, got 5' });
});

test('string-ends-with? VALUE rows', () => {
  assert.strictEqual(env.get('string-ends-with?')(['hello', 'lo']), true);
  assert.strictEqual(env.get('string-ends-with?')(['hello', 'ol']), false);
  assert.strictEqual(env.get('string-ends-with?')(['hello', '']), true);
  assert.strictEqual(env.get('string-ends-with?')(['', '']), true);
  assert.strictEqual(env.get('string-ends-with?')(['HELLO', 'LO']), true);
  assert.strictEqual(env.get('string-ends-with?')(['ab', 'b']), true);
  assert.strictEqual(run('(display (string-ends-with? "hello" "lo"))'), '#t\n');
  assert.strictEqual(run('(display (string-ends-with? "hello" "ol"))'), '#f\n');
});

test('string-ends-with? ERROR rows', () => {
  assert.throws(() => env.get('string-ends-with?')([]), { name: 'SxprError', message: 'builtin: string-ends-with? expects 2 arguments, got 0' });
  assert.throws(() => env.get('string-ends-with?')(['a', 'b', 'c']), { name: 'SxprError', message: 'builtin: string-ends-with? expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-ends-with?')([5, 'a']), { name: 'SxprError', message: 'builtin: string-ends-with? expects two strings, got 5' });
  assert.throws(() => env.get('string-ends-with?')(['a', 5]), { name: 'SxprError', message: 'builtin: string-ends-with? expects two strings, got 5' });
  assert.throws(() => runSource('(string-ends-with? "a")'), { name: 'SxprError', message: 'builtin: string-ends-with? expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-ends-with? 5 "a")'), { name: 'SxprError', message: 'builtin: string-ends-with? expects two strings, got 5' });
});
