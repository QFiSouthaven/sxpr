// v0.23 §v0.23.2/§v0.23.3 — number->hex, hex->number
import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('number->hex VALUE rows', () => {
  assert.strictEqual(env.get('number->hex')([255]), 'ff');
  assert.strictEqual(run('(display (number->hex 255))'), 'ff\n');
  assert.strictEqual(env.get('number->hex')([16]), '10');
  assert.strictEqual(env.get('number->hex')([0]), '0');
  assert.strictEqual(env.get('number->hex')([1]), '1');
  assert.strictEqual(env.get('number->hex')([4096]), '1000');
});

test('number->hex ERROR rows', () => {
  assert.throws(() => env.get('number->hex')([-1]), { name: 'SxprError', message: 'builtin: number->hex expects a non-negative integer, got -1' });
  assert.throws(() => env.get('number->hex')([1.5]), { name: 'SxprError', message: 'builtin: number->hex expects a non-negative integer, got 1.5' });
  assert.throws(() => env.get('number->hex')(['ff']), { name: 'SxprError', message: 'builtin: number->hex expects a non-negative integer, got ff' });
  assert.throws(() => env.get('number->hex')([]), { name: 'SxprError', message: 'builtin: number->hex expects 1 argument, got 0' });
  assert.throws(() => env.get('number->hex')([1, 2]), { name: 'SxprError', message: 'builtin: number->hex expects 1 argument, got 2' });
  assert.throws(() => runSource('(number->hex 1 2)'), { name: 'SxprError', message: 'builtin: number->hex expects 1 argument, got 2' });
});

test('hex->number VALUE rows', () => {
  assert.strictEqual(env.get('hex->number')(['ff']), 255);
  assert.strictEqual(run('(display (hex->number "ff"))'), '255\n');
  assert.strictEqual(env.get('hex->number')(['FF']), 255);
  assert.strictEqual(env.get('hex->number')(['0']), 0);
  assert.strictEqual(env.get('hex->number')(['10']), 16);
  assert.strictEqual(env.get('hex->number')(['deadbeef']), 3735928559);
});

test('hex->number ERROR rows', () => {
  assert.throws(() => env.get('hex->number')(['zz']), { name: 'SxprError', message: 'builtin: hex->number expects a hex string, got zz' });
  assert.throws(() => env.get('hex->number')(['0x10']), { name: 'SxprError', message: 'builtin: hex->number expects a hex string, got 0x10' });
  assert.throws(() => env.get('hex->number')([5]), { name: 'SxprError', message: 'builtin: hex->number expects a hex string, got 5' });
  assert.throws(() => env.get('hex->number')([]), { name: 'SxprError', message: 'builtin: hex->number expects 1 argument, got 0' });
  assert.throws(() => env.get('hex->number')(['ff', 'ff']), { name: 'SxprError', message: 'builtin: hex->number expects 1 argument, got 2' });
  assert.throws(() => runSource('(hex->number "ff" "ff")'), { name: 'SxprError', message: 'builtin: hex->number expects 1 argument, got 2' });
});

test('ROUND-TRIP rows', () => {
  assert.strictEqual(env.get('hex->number')([env.get('number->hex')([255])]), 255);
  assert.strictEqual(run('(display (hex->number (number->hex 255)))'), '255\n');
  assert.strictEqual(env.get('number->hex')([env.get('hex->number')(['ff'])]), 'ff');
  assert.strictEqual(run('(display (number->hex (hex->number "ff")))'), 'ff\n');
});
