// v0.28 §v0.28.3/§v0.28.4 — string-empty?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-empty? VALUE rows', () => {
  assert.strictEqual(env.get('string-empty?')(['']), true);
  assert.strictEqual(env.get('string-empty?')(['x']), false);
  assert.strictEqual(env.get('string-empty?')([' ']), false);
  assert.strictEqual(env.get('string-empty?')(['ab']), false);
  assert.strictEqual(run('(display (string-empty? ""))'), '#t\n');
  assert.strictEqual(run('(display (string-empty? "x"))'), '#f\n');
});

test('string-empty? ERROR rows', () => {
  assert.throws(() => env.get('string-empty?')([5]), { name: 'SxprError', message: 'builtin: string-empty? expects a string, got 5' });
  assert.throws(() => env.get('string-empty?')([]), { name: 'SxprError', message: 'builtin: string-empty? expects 1 argument, got 0' });
  assert.throws(() => env.get('string-empty?')(['', '']), { name: 'SxprError', message: 'builtin: string-empty? expects 1 argument, got 2' });
  assert.throws(() => runSource('(string-empty? 5)'), { name: 'SxprError', message: 'builtin: string-empty? expects a string, got 5' });
});
