// v0.53 §v0.53.1–§v0.53.5 — real?, rational?, nan?, infinite?, finite?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('real? — value rows (§v0.53.1)', () => {
  assert.strictEqual(env.get('real?')([5]), true);
  assert.strictEqual(env.get('real?')([-3.5]), true);
  assert.strictEqual(env.get('real?')([0]), true);
  assert.strictEqual(env.get('real?')([NaN]), true);
  assert.strictEqual(env.get('real?')([Infinity]), true);
  assert.strictEqual(env.get('real?')([-Infinity]), true);
  assert.strictEqual(env.get('real?')(['five']), false);
  assert.strictEqual(env.get('real?')([true]), false);
  assert.strictEqual(env.get('real?')([[]]), false);
  assert.strictEqual(env.get('real?')([env.get('void')([])]), false);
  assert.strictEqual(run('(display (real? 5))'), '#t\n');
  assert.strictEqual(run('(display (real? "five"))'), '#f\n');
  assert.strictEqual(run('(display (real? (/ 0 0)))'), '#t\n');
});

test('rational? — value rows (§v0.53.2)', () => {
  assert.strictEqual(env.get('rational?')([3.5]), true);
  assert.strictEqual(env.get('rational?')([5]), true);
  assert.strictEqual(env.get('rational?')([0]), true);
  assert.strictEqual(env.get('rational?')([-3.5]), true);
  assert.strictEqual(env.get('rational?')([NaN]), false);
  assert.strictEqual(env.get('rational?')([Infinity]), false);
  assert.strictEqual(env.get('rational?')([-Infinity]), false);
  assert.strictEqual(env.get('rational?')(['x']), false);
  assert.strictEqual(env.get('rational?')([true]), false);
  assert.strictEqual(run('(display (rational? 3.5))'), '#t\n');
  assert.strictEqual(run('(display (rational? (/ 0 0)))'), '#f\n');
});

test('nan? — value rows (§v0.53.3)', () => {
  assert.strictEqual(env.get('nan?')([NaN]), true);
  assert.strictEqual(env.get('nan?')([5]), false);
  assert.strictEqual(env.get('nan?')([Infinity]), false);
  assert.strictEqual(env.get('nan?')([-Infinity]), false);
  assert.strictEqual(env.get('nan?')([0]), false);
  assert.strictEqual(run('(display (nan? (/ 0 0)))'), '#t\n');
  assert.strictEqual(run('(display (nan? 5))'), '#f\n');
});

test('infinite? — value rows (§v0.53.4)', () => {
  assert.strictEqual(env.get('infinite?')([Infinity]), true);
  assert.strictEqual(env.get('infinite?')([-Infinity]), true);
  assert.strictEqual(env.get('infinite?')([NaN]), false);
  assert.strictEqual(env.get('infinite?')([5]), false);
  assert.strictEqual(env.get('infinite?')([0]), false);
  assert.strictEqual(run('(display (infinite? (string->number "Infinity")))'), '#t\n');
  assert.strictEqual(run('(display (infinite? (string->number "-Infinity")))'), '#t\n');
});

test('finite? — value rows (§v0.53.5)', () => {
  assert.strictEqual(env.get('finite?')([5]), true);
  assert.strictEqual(env.get('finite?')([3.5]), true);
  assert.strictEqual(env.get('finite?')([0]), true);
  assert.strictEqual(env.get('finite?')([NaN]), false);
  assert.strictEqual(env.get('finite?')([Infinity]), false);
  assert.strictEqual(env.get('finite?')([-Infinity]), false);
  assert.strictEqual(run('(display (finite? (string->number "Infinity")))'), '#f\n');
  assert.strictEqual(run('(display (finite? 5))'), '#t\n');
});

test('real? ≡ number? cross-check (§v0.53.1)', () => {
  const values = [5, -3.5, 0, NaN, Infinity, -Infinity, 'x', '', true, false, [], env.get('void')([])];
  for (const v of values) {
    assert.strictEqual(env.get('real?')([v]), env.get('number?')([v]));
  }
});

test('rational? ≡ finite? cross-check (§v0.53.2/§v0.53.5 lattice relation)', () => {
  const values = [5, -3.5, 0, NaN, Infinity, -Infinity];
  for (const v of values) {
    assert.strictEqual(env.get('rational?')([v]), env.get('finite?')([v]));
  }
});

test('ERROR rows — §v0.53.8 exact table (five predicates)', () => {
  for (const N of ['real?', 'rational?']) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => env.get(N)([1, 2]), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => run(`(${N} 1 2)`), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => env.get(N)([1, 2, 3]), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => run(`(${N} 1 2 3)`), `builtin: ${N} expects 1 argument, got 3`);
  }
  for (const N of ['nan?', 'infinite?', 'finite?']) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 1 argument, got 0`);
    throws(() => env.get(N)([1, 2]), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => run(`(${N} 1 2)`), `builtin: ${N} expects 1 argument, got 2`);
    throws(() => env.get(N)([1, 2, 3]), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => run(`(${N} 1 2 3)`), `builtin: ${N} expects 1 argument, got 3`);
    throws(() => env.get(N)(['x']), `builtin: ${N} expects a number, got x`);
    throws(() => run(`(${N} "x")`), `builtin: ${N} expects a number, got x`);
    throws(() => env.get(N)(['a']), `builtin: ${N} expects a number, got a`);
    throws(() => run(`(${N} (quote a))`), `builtin: ${N} expects a number, got a`);
    throws(() => env.get(N)([[]]), `builtin: ${N} expects a number, got ()`);
    throws(() => run(`(${N} (quote ()))`), `builtin: ${N} expects a number, got ()`);
    throws(() => env.get(N)([true]), `builtin: ${N} expects a number, got #t`);
    throws(() => run(`(${N} #t)`), `builtin: ${N} expects a number, got #t`);
    throws(() => env.get(N)([env.get('void')([])]), `builtin: ${N} expects a number, got #<void>`);
    throws(() => run(`(${N} (void))`), `builtin: ${N} expects a number, got #<void>`);
  }
});
