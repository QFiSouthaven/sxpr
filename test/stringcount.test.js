// v0.30 §v0.30.3 — string-count
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-count VALUE rows', () => {
  assert.strictEqual(env.get('string-count')(['banana', 'a']), 3);
  assert.strictEqual(env.get('string-count')(['banana', 'na']), 2);
  assert.strictEqual(env.get('string-count')(['aaa', 'aa']), 1);
  assert.strictEqual(env.get('string-count')(['abc', 'z']), 0);
  assert.strictEqual(env.get('string-count')(['', 'a']), 0);
  assert.strictEqual(env.get('string-count')(['abc', '']), 2);

  assert.strictEqual(run('(display (string-count "banana" "a"))'), '3\n');
  assert.strictEqual(run('(display (string-count "banana" "na"))'), '2\n');
  assert.strictEqual(run('(display (string-count "abc" "z"))'), '0\n');
});

test('string-count ERROR rows', () => {
  assert.throws(() => env.get('string-count')([]), { name: 'SxprError', message: 'builtin: string-count expects 2 arguments, got 0' });
  assert.throws(() => env.get('string-count')(['a', 'b', 'c']), { name: 'SxprError', message: 'builtin: string-count expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-count')([5, 'a']), { name: 'SxprError', message: 'builtin: string-count expects a string, got 5' });
  assert.throws(() => env.get('string-count')(['a', 5]), { name: 'SxprError', message: 'builtin: string-count expects a string, got 5' });

  assert.throws(() => runSource('(string-count 5 "a")'), { name: 'SxprError', message: 'builtin: string-count expects a string, got 5' });
  assert.throws(() => runSource('(string-count "a" 5)'), { name: 'SxprError', message: 'builtin: string-count expects a string, got 5' });
});
