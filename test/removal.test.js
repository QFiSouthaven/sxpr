// v0.53 §v0.53.6–§v0.53.7 — remv, remq

import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('remv — value rows (§v0.53.6)', () => {
  const out = env.get('remv')([2, [1, 2, 3, 2]]);
  assert.strictEqual(format(out), '(1 3)');
  assert.deepStrictEqual(out, [1, 3]);
  assert.strictEqual(run('(display (remv 2 (quote (1 2 3 2))))'), '(1 3)\n');
  const s = env.get('remv')(['ab', ['ab', 'cd']]);
  assert.strictEqual(format(s), '(cd)');
  const a = env.get('remv')([new Sym('a'), [new Sym('a'), new Sym('b')]]);
  assert.strictEqual(format(a), '(b)');
  const empty = env.get('remv')([1, []]);
  assert.strictEqual(format(empty), '()');
  // input never mutated (the removeFn NEW-array precedent)
  const lst = [1, 2, 1];
  const snapshot = lst.slice();
  env.get('remv')([1, lst]);
  assert.deepStrictEqual(lst, snapshot);
});

test('remv ≡ remove cross-check (§v0.53.6)', () => {
  const pairs = [
    [2, [1, 2, 3, 2]],
    ['ab', ['ab', 'cd']],
    [new Sym('a'), [new Sym('a'), new Sym('b'), new Sym('a')]],
    [[1], [1, [1], [1], 2]],
    [5, []],
    [true, [true, false, true]],
  ];
  for (const [x, lst] of pairs) {
    assert.deepStrictEqual(env.get('remv')([x, lst]), env.get('remove')([x, lst]));
  }
});

test('remq — value rows (§v0.53.7)', () => {
  const out = env.get('remq')([2, [1, 2, 3]]);
  assert.strictEqual(format(out), '(1 3)');
  assert.strictEqual(run('(display (remq 2 (quote (1 2 3))))'), '(1 3)\n');
  // string row — eqValues matches strings by ===
  const s = env.get('remq')(['ab', ['ab', 'cd']]);
  assert.strictEqual(format(s), '(cd)');
  assert.strictEqual(run('(display (remq "ab" (quote ("ab" "cd"))))'), '(cd)\n');
  // symbol row — eqValues matches Sym by name
  const a = env.get('remq')([new Sym('a'), [new Sym('a'), new Sym('b'), new Sym('a')]]);
  assert.strictEqual(format(a), '(b)');
});

test('remv/remq — the headline eq?/equal? divergence row (§v0.53.7)', () => {
  const x = [new Sym('a')]; // (quote (a)) — a LIST, not a symbol
  const lst = [1, [new Sym('a')], 2]; // (quote (1 (a) 2)) — the inner (a) is a DISTINCT array
  const viaRemv = env.get('remv')([x, lst]);
  const viaRemq = env.get('remq')([x, lst]);
  assert.strictEqual(format(viaRemv), '(1 2)'); // deepEqual matches the inner (a) — dropped
  assert.strictEqual(format(viaRemq), '(1 (a) 2)'); // two distinct arrays are never eqValues-equal — kept
  assert.strictEqual(run('(display (remv (quote (a)) (quote (1 (a) 2))))'), '(1 2)\n');
  assert.strictEqual(run('(display (remq (quote (a)) (quote (1 (a) 2))))'), '(1 (a) 2)\n');
});

test('ERROR rows — §v0.53.9 exact table (remv, remq)', () => {
  for (const N of ['remv', 'remq']) {
    throws(() => env.get(N)([]), `builtin: ${N} expects 2 arguments, got 0`);
    throws(() => run(`(${N})`), `builtin: ${N} expects 2 arguments, got 0`);
    throws(() => env.get(N)([1]), `builtin: ${N} expects 2 arguments, got 1`);
    throws(() => run(`(${N} 1)`), `builtin: ${N} expects 2 arguments, got 1`);
    throws(() => env.get(N)([1, [1], 3]), `builtin: ${N} expects 2 arguments, got 3`);
    throws(() => run(`(${N} 1 (quote (1)) 3)`), `builtin: ${N} expects 2 arguments, got 3`);
    throws(() => env.get(N)([1, 5]), `builtin: ${N} expects a list, got 5`);
    throws(() => run(`(${N} 1 5)`), `builtin: ${N} expects a list, got 5`);
    throws(() => env.get(N)([1, 'ab']), `builtin: ${N} expects a list, got ab`);
    throws(() => run(`(${N} 1 "ab")`), `builtin: ${N} expects a list, got ab`);
    throws(() => env.get(N)([1, true]), `builtin: ${N} expects a list, got #t`);
    throws(() => run(`(${N} 1 #t)`), `builtin: ${N} expects a list, got #t`);
    throws(() => env.get(N)([1, env.get('void')([])]), `builtin: ${N} expects a list, got #<void>`);
    throws(() => run(`(${N} 1 (void))`), `builtin: ${N} expects a list, got #<void>`);
  }
});

export {};
