// v0.47 §v0.47.2–§v0.47.3 — void / void?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Void, VOID, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'eval') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('void VALUE rows', () => {
  // Singleton identity — voidFn = () => VOID ignores ALL arguments
  assert.strictEqual(env.get('void')([]), VOID);
  assert.strictEqual(env.get('void')([1, 2, 3]), VOID);
  assert.strictEqual(run('(display (void))'), '#<void>\n');
  assert.strictEqual(run('(display (void 1 2 3))'), '#<void>\n');
  assert.strictEqual(format(VOID), '#<void>');
});

test('void? VALUE rows', () => {
  assert.strictEqual(env.get('void?')([VOID]), true);
  assert.strictEqual(run('(display (void? (void)))'), '#t\n');
  assert.strictEqual(env.get('void?')([5]), false);
  assert.strictEqual(run('(display (void? 5))'), '#f\n');
  assert.strictEqual(env.get('void?')(['x']), false);
  assert.strictEqual(run('(display (void? "x"))'), '#f\n');
  assert.strictEqual(env.get('void?')([[]]), false);
  assert.strictEqual(run('(display (void? (quote ())))'), '#f\n');
  assert.strictEqual(env.get('void?')([true]), false);
  assert.strictEqual(run('(display (void? #t))'), '#f\n');
  // Cross-check — voidFn's result IS the VOID singleton
  assert.strictEqual(env.get('void?')([env.get('void')([])]), true);
});

test('void? ERROR rows', () => {
  throws(() => env.get('void?')([]), 'builtin: void? expects 1 argument, got 0', 'builtin');
  throws(() => runSource('(void?)'), 'builtin: void? expects 1 argument, got 0', 'builtin');
  throws(() => env.get('void?')([1, 2]), 'builtin: void? expects 1 argument, got 2', 'builtin');
  throws(() => runSource('(void? 1 2)'), 'builtin: void? expects 1 argument, got 2', 'builtin');
});
