// v0.43 §v0.43.1–§v0.43.2 — add1 + sub1 (Racket's numeric successor and predecessor)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('add1 VALUE rows', () => {
  assert.strictEqual(env.get('add1')([5]), 6); assert.strictEqual(run('(display (add1 5))'), '6\n');
  assert.strictEqual(env.get('add1')([-3]), -2); assert.strictEqual(run('(display (add1 -3))'), '-2\n');
  assert.strictEqual(env.get('add1')([0]), 1); assert.strictEqual(run('(display (add1 0))'), '1\n');
});

test('add1 ERROR rows', () => {
  throws(() => env.get('add1')([]), 'builtin: add1 expects 1 argument, got 0'); throws(() => runSource('(add1)'), 'builtin: add1 expects 1 argument, got 0');
  throws(() => env.get('add1')([1, 2]), 'builtin: add1 expects 1 argument, got 2'); throws(() => runSource('(add1 1 2)'), 'builtin: add1 expects 1 argument, got 2');
  throws(() => env.get('add1')(["a"]), 'builtin: add1 expects a number, got a'); throws(() => runSource('(add1 "a")'), 'builtin: add1 expects a number, got a');
});

test('sub1 VALUE rows', () => {
  assert.strictEqual(env.get('sub1')([5]), 4); assert.strictEqual(run('(display (sub1 5))'), '4\n');
  assert.strictEqual(env.get('sub1')([-3]), -4); assert.strictEqual(run('(display (sub1 -3))'), '-4\n');
  assert.strictEqual(env.get('sub1')([0]), -1); assert.strictEqual(run('(display (sub1 0))'), '-1\n');
});

test('sub1 ERROR rows', () => {
  throws(() => env.get('sub1')([]), 'builtin: sub1 expects 1 argument, got 0'); throws(() => runSource('(sub1)'), 'builtin: sub1 expects 1 argument, got 0');
  throws(() => env.get('sub1')([1, 2]), 'builtin: sub1 expects 1 argument, got 2'); throws(() => runSource('(sub1 1 2)'), 'builtin: sub1 expects 1 argument, got 2');
  throws(() => env.get('sub1')(["a"]), 'builtin: sub1 expects a number, got a'); throws(() => runSource('(sub1 "a")'), 'builtin: sub1 expects a number, got a');
});