// v0.26 §v0.26.3 — string-lastindexof
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-lastindexof VALUE rows', () => {
  assert.strictEqual(env.get('string-lastindexof')(['ababab', 'b']), 5); // JS "ababab".lastIndexOf('b') === 5 — the brief's '3' corrected per SPEC §v0.26.5; the b's sit at indices 1, 3, 5
  assert.strictEqual(env.get('string-lastindexof')(['abc', 'z']), -1); // absent → -1, the string-indexof convention, NOT #f
  assert.strictEqual(env.get('string-lastindexof')(['aaa', 'aa']), 1);
  assert.strictEqual(env.get('string-lastindexof')(['abc', '']), 3); // JS lastIndexOf('') → length — the string-indexof '' → 0 precedent's right-side counterpart
  assert.strictEqual(env.get('string-lastindexof')(['', '']), 0);
  assert.strictEqual(env.get('string-lastindexof')(['a', 'a']), 0);
  assert.strictEqual(run('(display (string-lastindexof "ababab" "b"))'), '5\n');
  assert.strictEqual(run('(display (string-lastindexof "abc" "z"))'), '-1\n');
  assert.strictEqual(run('(display (string-lastindexof "aaa" "aa"))'), '1\n');
});

test('string-lastindexof ERROR rows', () => {
  assert.throws(() => env.get('string-lastindexof')(['abc']), { name: 'SxprError', message: 'builtin: string-lastindexof expects 2 arguments, got 1' });
  assert.throws(() => env.get('string-lastindexof')(['abc', 'a', 'b']), { name: 'SxprError', message: 'builtin: string-lastindexof expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-lastindexof')([5, 'a']), { name: 'SxprError', message: 'builtin: string-lastindexof expects a string, got 5' }); // s checked BEFORE sub — the order pinned from stringIndexofFn
  assert.throws(() => env.get('string-lastindexof')(['abc', 5]), { name: 'SxprError', message: 'builtin: string-lastindexof expects a string, got 5' });
  assert.throws(() => runSource('(string-lastindexof "abc")'), { name: 'SxprError', message: 'builtin: string-lastindexof expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-lastindexof 5 "a")'), { name: 'SxprError', message: 'builtin: string-lastindexof expects a string, got 5' });
});
