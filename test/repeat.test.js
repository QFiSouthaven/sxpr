// v0.23 §v0.23.1 — str-repeat
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('R1 value rows', () => {
  assert.strictEqual(env.get('str-repeat')(['ab', 3]), 'ababab');
  assert.strictEqual(run('(display (str-repeat "ab" 3))'), 'ababab\n');
  assert.strictEqual(env.get('str-repeat')(['x', 0]), '');

  assert.strictEqual(run('(display (str-repeat "x" 0))'), '\n');

  assert.strictEqual(env.get('str-repeat')(['', 3]), '');
  assert.strictEqual(env.get('str-repeat')(['ha', 2]), 'haha');
  assert.strictEqual(run('(display (str-repeat "ha" 2))'), 'haha\n');
});

test('R2 s-type rows — s is checked BEFORE n', () => {
  assert.throws(() => env.get('str-repeat')([5, 3]), { name: 'SxprError', message: 'builtin: str-repeat expects a string, got 5' });
  assert.throws(() => env.get('str-repeat')([new Sym('a'), 3]), { name: 'SxprError', message: 'builtin: str-repeat expects a string, got a' });
  assert.throws(() => env.get('str-repeat')([[1, 2], 3]), { name: 'SxprError', message: 'builtin: str-repeat expects a string, got (1 2)' });
  assert.throws(() => env.get('str-repeat')([5, -1]), { name: 'SxprError', message: 'builtin: str-repeat expects a string, got 5' });
});

test('R3 n error rows — -1 and 1.5 share one message shape', () => {
  assert.throws(() => env.get('str-repeat')(['ab', -1]), { name: 'SxprError', message: 'builtin: str-repeat expects a non-negative integer, got -1' });
  assert.throws(() => env.get('str-repeat')(['ab', 1.5]), { name: 'SxprError', message: 'builtin: str-repeat expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('str-repeat')(['ab', NaN]), { name: 'SxprError', message: 'builtin: str-repeat expects a non-negative integer, got NaN' });
  assert.throws(() => env.get('str-repeat')(['ab', Infinity]), { name: 'SxprError', message: 'builtin: str-repeat expects a non-negative integer, got Infinity' });
  assert.throws(() => env.get('str-repeat')(['ab', '3']), { name: 'SxprError', message: 'builtin: str-repeat expects a non-negative integer, got 3' });
});

test('R4 arity errors (0/1/3 args)', () => {
  assert.throws(() => env.get('str-repeat')([]), { name: 'SxprError', message: 'builtin: str-repeat expects 2 arguments, got 0' });
  assert.throws(() => env.get('str-repeat')(['ab']), { name: 'SxprError', message: 'builtin: str-repeat expects 2 arguments, got 1' });
  assert.throws(() => env.get('str-repeat')(['ab', 3, 9]), { name: 'SxprError', message: 'builtin: str-repeat expects 2 arguments, got 3' });
  assert.throws(() => runSource('(str-repeat "ab")'), { name: 'SxprError', message: 'builtin: str-repeat expects 2 arguments, got 1' });
});
