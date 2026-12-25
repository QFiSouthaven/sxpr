// v0.24 §v0.24.1/§v0.24.2 — number->binary, binary->number
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('number->binary VALUE rows', () => {
  assert.strictEqual(env.get('number->binary')([5]), '101');
  assert.strictEqual(run('(display (number->binary 5))'), '101\n');
  assert.strictEqual(env.get('number->binary')([0]), '0');
  assert.strictEqual(env.get('number->binary')([1]), '1');
  assert.strictEqual(env.get('number->binary')([255]), '11111111');
  assert.strictEqual(env.get('number->binary')([42]), '101010');
});

test('number->binary ERROR rows', () => {
  assert.throws(() => env.get('number->binary')([-1]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got -1' });
  assert.throws(() => env.get('number->binary')([1.5]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('number->binary')(['101']), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got 101' });
  assert.throws(() => env.get('number->binary')([NaN]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got NaN' });
  assert.throws(() => env.get('number->binary')([Infinity]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got Infinity' });
  assert.throws(() => env.get('number->binary')([new Sym('a')]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got a' });
  assert.throws(() => env.get('number->binary')([true]), { name: 'SxprError', message: 'builtin: number->binary expects a non-negative integer, got #t' });
  assert.throws(() => env.get('number->binary')([]), { name: 'SxprError', message: 'builtin: number->binary expects 1 argument, got 0' });
  assert.throws(() => env.get('number->binary')([1, 2]), { name: 'SxprError', message: 'builtin: number->binary expects 1 argument, got 2' });
  assert.throws(() => runSource('(number->binary 1 2)'), { name: 'SxprError', message: 'builtin: number->binary expects 1 argument, got 2' });
});

test('binary->number VALUE rows', () => {
  assert.strictEqual(env.get('binary->number')(['101']), 5);
  assert.strictEqual(run('(display (binary->number "101"))'), '5\n');
  assert.strictEqual(env.get('binary->number')(['0']), 0);
  assert.strictEqual(env.get('binary->number')(['1']), 1);
  assert.strictEqual(env.get('binary->number')(['11111111']), 255);
});

test('binary->number ERROR rows', () => {
  assert.throws(() => env.get('binary->number')(['102']), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got 102' });
  assert.throws(() => env.get('binary->number')(['0b101']), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got 0b101' });
  assert.throws(() => env.get('binary->number')(['']), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got ' });
  assert.throws(() => env.get('binary->number')([5]), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got 5' });
  assert.throws(() => env.get('binary->number')([new Sym('101')]), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got 101' });
  assert.throws(() => env.get('binary->number')([true]), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got #t' });
  assert.throws(() => env.get('binary->number')([[1]]), { name: 'SxprError', message: 'builtin: binary->number expects a binary string, got (1)' });
  assert.throws(() => env.get('binary->number')([]), { name: 'SxprError', message: 'builtin: binary->number expects 1 argument, got 0' });
  assert.throws(() => env.get('binary->number')(['101', '101']), { name: 'SxprError', message: 'builtin: binary->number expects 1 argument, got 2' });
  assert.throws(() => runSource('(binary->number "101" "101")'), { name: 'SxprError', message: 'builtin: binary->number expects 1 argument, got 2' });
});

test('ROUND-TRIP rows', () => {
  assert.strictEqual(env.get('binary->number')([env.get('number->binary')([42])]), 42);
  assert.strictEqual(run('(display (binary->number (number->binary 42)))'), '42\n');
  assert.strictEqual(env.get('number->binary')([env.get('binary->number')(['101'])]), '101');
  assert.strictEqual(run('(display (number->binary (binary->number "101")))'), '101\n');
});
