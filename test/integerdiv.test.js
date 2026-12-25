// v0.40 §v0.40.1–§v0.40.4 — quotient, remainder, modulo
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('quotient VALUE rows', async () => {
  assert.strictEqual(env.get('quotient')([7, 2]), 3);
  assert.strictEqual(run('(display (quotient 7 2))'), '3\n');
  assert.strictEqual(env.get('quotient')([-7, 2]), -3);
  assert.strictEqual(run('(display (quotient -7 2))'), '-3\n');
  assert.strictEqual(env.get('quotient')([6, 3]), 2);
  assert.strictEqual(run('(display (quotient 6 3))'), '2\n');
  assert.strictEqual(env.get('quotient')([10, 3]), 3);
  assert.strictEqual(run('(display (quotient 10 3))'), '3\n');
  assert.strictEqual(env.get('quotient')([1, 0]), Infinity);
  assert.strictEqual(run('(display (quotient 1 0))'), 'Infinity\n');
});

test('quotient ERROR rows', async () => {
  assert.throws(() => env.get('quotient')([7]), { name: 'SxprError', message: 'builtin: quotient expects 2 arguments, got 1' });
  assert.throws(() => runSource('(quotient 7)'), { name: 'SxprError', message: 'builtin: quotient expects 2 arguments, got 1' });
  assert.throws(() => env.get('quotient')([7, 2, 3]), { name: 'SxprError', message: 'builtin: quotient expects 2 arguments, got 3' });
  assert.throws(() => runSource('(quotient 7 2 3)'), { name: 'SxprError', message: 'builtin: quotient expects 2 arguments, got 3' });
  assert.throws(() => env.get('quotient')([7, "a"]), { name: 'SxprError', message: 'builtin: quotient expects numbers, got "a"' });
  assert.throws(() => runSource('(quotient 7 "a")'), { name: 'SxprError', message: 'builtin: quotient expects numbers, got "a"' });
  assert.throws(() => env.get('quotient')(["a", 1]), { name: 'SxprError', message: 'builtin: quotient expects numbers, got "a"' });
  assert.throws(() => runSource('(quotient "a" 1)'), { name: 'SxprError', message: 'builtin: quotient expects numbers, got "a"' });
});

test('remainder VALUE rows', async () => {
  assert.strictEqual(env.get('remainder')([7, 2]), 1);
  assert.strictEqual(run('(display (remainder 7 2))'), '1\n');
  assert.strictEqual(env.get('remainder')([-7, 2]), -1);
  assert.strictEqual(run('(display (remainder -7 2))'), '-1\n');
  assert.strictEqual(env.get('remainder')([7, -2]), 1);
  assert.strictEqual(run('(display (remainder 7 -2))'), '1\n');
  assert.strictEqual(env.get('remainder')([-7, -2]), -1);
  assert.strictEqual(run('(display (remainder -7 -2))'), '-1\n');
  assert.strictEqual(env.get('remainder')([1, 0]), NaN);
  assert.strictEqual(run('(display (remainder 1 0))'), 'NaN\n');

  assert.strictEqual(env.get('remainder')([7, 2]), env.get('mod')([7, 2]));
  assert.strictEqual(env.get('remainder')([-7, 2]), env.get('mod')([-7, 2]));
  assert.strictEqual(env.get('remainder')([7, -2]), env.get('mod')([7, -2]));
  assert.strictEqual(env.get('remainder')([-7, -2]), env.get('mod')([-7, -2]));
  assert.strictEqual(env.get('remainder')([1, 0]), env.get('mod')([1, 0]));
});

test('remainder ERROR rows', async () => {
  assert.throws(() => env.get('remainder')([7]), { name: 'SxprError', message: 'builtin: remainder expects 2 arguments, got 1' });
  assert.throws(() => runSource('(remainder 7)'), { name: 'SxprError', message: 'builtin: remainder expects 2 arguments, got 1' });
  assert.throws(() => env.get('remainder')([7, 2, 3]), { name: 'SxprError', message: 'builtin: remainder expects 2 arguments, got 3' });
  assert.throws(() => runSource('(remainder 7 2 3)'), { name: 'SxprError', message: 'builtin: remainder expects 2 arguments, got 3' });
  assert.throws(() => env.get('remainder')([1, "a"]), { name: 'SxprError', message: 'builtin: remainder expects numbers, got "a"' });
  assert.throws(() => runSource('(remainder 1 "a")'), { name: 'SxprError', message: 'builtin: remainder expects numbers, got "a"' });
});

test('modulo VALUE rows', async () => {
  assert.strictEqual(env.get('modulo')([-7, 2]), 1);
  assert.strictEqual(run('(display (modulo -7 2))'), '1\n');
  assert.strictEqual(env.get('modulo')([7, 2]), 1);
  assert.strictEqual(run('(display (modulo 7 2))'), '1\n');
  assert.strictEqual(env.get('modulo')([7, -2]), -1);
  assert.strictEqual(run('(display (modulo 7 -2))'), '-1\n');
  assert.strictEqual(env.get('modulo')([-7, -2]), -1);
  assert.strictEqual(run('(display (modulo -7 -2))'), '-1\n');
  assert.strictEqual(env.get('modulo')([1, 0]), NaN);
  assert.strictEqual(run('(display (modulo 1 0))'), 'NaN\n');
});

test('modulo ERROR rows', async () => {
  assert.throws(() => env.get('modulo')([7]), { name: 'SxprError', message: 'builtin: modulo expects 2 arguments, got 1' });
  assert.throws(() => runSource('(modulo 7)'), { name: 'SxprError', message: 'builtin: modulo expects 2 arguments, got 1' });
  assert.throws(() => env.get('modulo')([7, 2, 3]), { name: 'SxprError', message: 'builtin: modulo expects 2 arguments, got 3' });
  assert.throws(() => runSource('(modulo 7 2 3)'), { name: 'SxprError', message: 'builtin: modulo expects 2 arguments, got 3' });
  assert.throws(() => env.get('modulo')([1, "a"]), { name: 'SxprError', message: 'builtin: modulo expects numbers, got "a"' });
  assert.throws(() => runSource('(modulo 1 "a")'), { name: 'SxprError', message: 'builtin: modulo expects numbers, got "a"' });
});
