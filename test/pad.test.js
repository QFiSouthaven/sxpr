// v0.25 §v0.25.3 — string-pad
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, runSource } from '../src/index.js';
import { Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-pad VALUE rows', () => {
  assert.strictEqual(env.get('string-pad')(['ab', 5]), 'ab   ');
  assert.strictEqual(env.get('string-pad')(['ab', 2]), 'ab');
  assert.strictEqual(env.get('string-pad')(['abcdef', 4]), 'abcdef');
  assert.strictEqual(env.get('string-pad')(['ab', 7, '-*']), 'ab-*-*-');
  assert.strictEqual(env.get('string-pad')(['x', 4, '0']), 'x000');
  assert.strictEqual(env.get('string-pad')(['', 3]), '   ');
  assert.strictEqual(env.get('string-pad')(['', 0]), '');
  assert.strictEqual(env.get('string-pad')(['ab', 3, '']), 'ab');
  assert.strictEqual(run('(display (string-pad "ab" 5))'), 'ab   \n');
  assert.strictEqual(run('(display (string-pad "ab" 7 "-*"))'), 'ab-*-*-\n');
  assert.strictEqual(run('(display (string-pad "x" 4 "0"))'), 'x000\n');
});

test('string-pad ERROR rows', () => {
  assert.throws(() => env.get('string-pad')(['ab']), { name: 'SxprError', message: 'builtin: string-pad expects 2 to 3 arguments, got 1' });
  assert.throws(() => env.get('string-pad')(['ab', 5, '-', 'x']), { name: 'SxprError', message: 'builtin: string-pad expects 2 to 3 arguments, got 4' });
  assert.throws(() => runSource('(string-pad "ab")'), { name: 'SxprError', message: 'builtin: string-pad expects 2 to 3 arguments, got 1' });
  assert.throws(() => runSource('(string-pad "ab" 5 "-" "x")'), { name: 'SxprError', message: 'builtin: string-pad expects 2 to 3 arguments, got 4' });
  assert.throws(() => env.get('string-pad')([5, 3]), { name: 'SxprError', message: 'builtin: string-pad expects a string, got 5' });
  assert.throws(() => env.get('string-pad')([new Sym('a'), 3]), { name: 'SxprError', message: 'builtin: string-pad expects a string, got a' });
  assert.throws(() => env.get('string-pad')([true, 3]), { name: 'SxprError', message: 'builtin: string-pad expects a string, got #t' });
  assert.throws(() => runSource('(string-pad 5 3)'), { name: 'SxprError', message: 'builtin: string-pad expects a string, got 5' });
  assert.throws(() => env.get('string-pad')(['ab', -1]), { name: 'SxprError', message: 'builtin: string-pad expects a non-negative integer, got -1' });
  assert.throws(() => env.get('string-pad')(['ab', 1.5]), { name: 'SxprError', message: 'builtin: string-pad expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('string-pad')(['ab', NaN]), { name: 'SxprError', message: 'builtin: string-pad expects a non-negative integer, got NaN' });
  assert.throws(() => env.get('string-pad')(['ab', Infinity]), { name: 'SxprError', message: 'builtin: string-pad expects a non-negative integer, got Infinity' });
  assert.throws(() => env.get('string-pad')(['ab', 3, 5]), { name: 'SxprError', message: 'builtin: string-pad expects a string, got 5' });
  assert.throws(() => env.get('string-pad')(['ab', 3, new Sym('x')]), { name: 'SxprError', message: 'builtin: string-pad expects a string, got x' });
});
