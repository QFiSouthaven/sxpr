// v0.24 §v0.24.3/§v0.24.4 — number->octal, octal->number
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, Sym, installGlobals, format, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('number->octal VALUE rows', () => {
  assert.strictEqual(env.get('number->octal')([8]), '10');
  assert.strictEqual(run('(display (number->octal 8))'), '10\n');
  assert.strictEqual(env.get('number->octal')([0]), '0');
  assert.strictEqual(env.get('number->octal')([1]), '1');
  assert.strictEqual(env.get('number->octal')([7]), '7');
  assert.strictEqual(env.get('number->octal')([255]), '377');
});

test('number->octal ERROR rows', () => {
  assert.throws(() => env.get('number->octal')([-1]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got -1' });
  assert.throws(() => env.get('number->octal')([1.5]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('number->octal')(['17']), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got 17' });
  assert.throws(() => env.get('number->octal')([NaN]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got NaN' });
  assert.throws(() => env.get('number->octal')([Infinity]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got Infinity' });
  assert.throws(() => env.get('number->octal')([new Sym('a')]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got a' });
  assert.throws(() => env.get('number->octal')([true]), { name: 'SxprError', message: 'builtin: number->octal expects a non-negative integer, got #t' });
  assert.throws(() => env.get('number->octal')([]), { name: 'SxprError', message: 'builtin: number->octal expects 1 argument, got 0' });
  assert.throws(() => env.get('number->octal')([1, 2]), { name: 'SxprError', message: 'builtin: number->octal expects 1 argument, got 2' });
  assert.throws(() => runSource('(number->octal 1 2)'), { name: 'SxprError', message: 'builtin: number->octal expects 1 argument, got 2' });
});

test('octal->number VALUE rows', () => {
  assert.strictEqual(env.get('octal->number')(['10']), 8);
  assert.strictEqual(run('(display (octal->number "10"))'), '8\n');
  assert.strictEqual(env.get('octal->number')(['0']), 0);
  assert.strictEqual(env.get('octal->number')(['7']), 7);
  assert.strictEqual(env.get('octal->number')(['377']), 255);
});

test('octal->number ERROR rows', () => {
  assert.throws(() => env.get('octal->number')(['8']), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got 8' });
  assert.throws(() => env.get('octal->number')(['0o17']), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got 0o17' });
  assert.throws(() => env.get('octal->number')(['']), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got ' });
  assert.throws(() => env.get('octal->number')([5]), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got 5' });
  assert.throws(() => env.get('octal->number')([new Sym('17')]), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got 17' });
  assert.throws(() => env.get('octal->number')([true]), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got #t' });
  assert.throws(() => env.get('octal->number')([[1]]), { name: 'SxprError', message: 'builtin: octal->number expects an octal string, got (1)' });
  assert.throws(() => env.get('octal->number')([]), { name: 'SxprError', message: 'builtin: octal->number expects 1 argument, got 0' });
  assert.throws(() => env.get('octal->number')(['17', '17']), { name: 'SxprError', message: 'builtin: octal->number expects 1 argument, got 2' });
  assert.throws(() => runSource('(octal->number "17" "17")'), { name: 'SxprError', message: 'builtin: octal->number expects 1 argument, got 2' });
});

test('ROUND-TRIP rows', () => {
  assert.strictEqual(env.get('octal->number')([env.get('number->octal')([255])]), 255);
  assert.strictEqual(run('(display (octal->number (number->octal 255)))'), '255\n');
  assert.strictEqual(env.get('number->octal')([env.get('octal->number')(['377'])]), '377');
  assert.strictEqual(run('(display (number->octal (octal->number "377")))'), '377\n');
});
