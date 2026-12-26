// v0.62 §v0.62.1–§v0.62.9 — long-tail parity #1: cube / memv / remv* / remq* / remove* / box-cas! / current-seconds / current-inexact-monotonic-milliseconds / bytes<?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Vector, VOID } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('cube — value rows + arity/non-number rows (§v0.62.1)', () => {
  assert.strictEqual(env.get('cube')([3]), 27);
  assert.strictEqual(env.get('cube')([-2]), -8);
  assert.strictEqual(env.get('cube')([1.5]), 3.375);
  assert.strictEqual(run('(display (cube 3))'), '27\n');
  assert.strictEqual(run('(display (cube -2))'), '-8\n');
  assert.strictEqual(run('(display (cube 1.5))'), '3.375\n');
  throws(() => env.get('cube')([]), 'builtin: cube expects 1 argument, got 0');
  throws(() => env.get('cube')([1, 2]), 'builtin: cube expects 1 argument, got 2');
  throws(() => env.get('cube')([1, 2, 3]), 'builtin: cube expects 1 argument, got 3');
  throws(() => env.get('cube')(['x']), 'builtin: cube expects a number, got x');
  throws(() => env.get('cube')([new Sym('a')]), 'builtin: cube expects a number, got a');
  throws(() => env.get('cube')([[]]), 'builtin: cube expects a number, got ()');
  throws(() => env.get('cube')([true]), 'builtin: cube expects a number, got #t');
  throws(() => env.get('cube')([VOID]), 'builtin: cube expects a number, got #<void>');
});

test('memv — value rows + memq arity/list rows name-swapped (§v0.62.2)', () => {
  assert.deepStrictEqual(env.get('memv')([1, [1, 2, 3]]), [1, 2, 3]);
  assert.strictEqual(env.get('memv')([9, [1, 2, 3]]), false);
  assert.strictEqual(env.get('memv')(['a', [new Sym('a'), new Sym('b')]]), false);
  assert.deepStrictEqual(env.get('memv')([1, [1.5, 1]]), [1]);
  assert.strictEqual(run('(display (memv 1 (quote (1 2 3))))'), '(1 2 3)\n');
  assert.strictEqual(run('(display (memv 9 (quote (1 2 3))))'), '#f\n');
  assert.strictEqual(run('(display (memv "a" (quote (a b))))'), '#f\n');
  assert.strictEqual(run('(display (memv 1 (quote (1.5 1))))'), '(1)\n');
  throws(() => env.get('memv')([]), 'builtin: memv expects 2 arguments, got 0');
  throws(() => env.get('memv')([1]), 'builtin: memv expects 2 arguments, got 1');
  throws(() => env.get('memv')([1, [1], 5]), 'builtin: memv expects 2 arguments, got 3');
  throws(() => env.get('memv')([5, 5]), 'builtin: memv expects a list, got 5');
  throws(() => env.get('memv')([5, new Vector([1])]), 'builtin: memv expects a list, got #(1)');
});

test('remv* — value rows + arity/items/lst rows (§v0.62.3)', () => {
  assert.deepStrictEqual(env.get('remv*')([[1, 2], [1, 2, 3, 4]]), [3, 4]);
  assert.strictEqual(run('(display (remv* (quote (1 2)) (quote (1 2 3 4))))'), '(3 4)\n');
  throws(() => env.get('remv*')([]), 'builtin: remv* expects 2 arguments, got 0');
  throws(() => env.get('remv*')([[1]]), 'builtin: remv* expects 2 arguments, got 1');
  throws(() => env.get('remv*')([[1], [1], 5]), 'builtin: remv* expects 2 arguments, got 3');
  throws(() => env.get('remv*')([5, [1]]), 'builtin: remv* expects a list of items, got 5');
  throws(() => env.get('remv*')(['x', [1]]), 'builtin: remv* expects a list of items, got x');
  throws(() => env.get('remv*')([[1], 5]), 'builtin: remv* expects a list, got 5');
  throws(() => env.get('remv*')([[1], new Vector([1])]), 'builtin: remv* expects a list, got #(1)');
});

test('remq* — value rows + arity/items/lst rows (§v0.62.4)', () => {
  assert.deepStrictEqual(env.get('remq*')([[new Sym('a')], [new Sym('a'), new Sym('b'), new Sym('c')]]), [new Sym('b'), new Sym('c')]);
  assert.strictEqual(run('(display (remq* (quote (a)) (quote (a b c))))'), '(b c)\n');
  throws(() => env.get('remq*')([]), 'builtin: remq* expects 2 arguments, got 0');
  throws(() => env.get('remq*')([[new Sym('a')]]), 'builtin: remq* expects 2 arguments, got 1');
  throws(() => env.get('remq*')([[new Sym('a')], [new Sym('a')], 5]), 'builtin: remq* expects 2 arguments, got 3');
  throws(() => env.get('remq*')([5, [new Sym('a')]]), 'builtin: remq* expects a list of items, got 5');
  throws(() => env.get('remq*')(['x', [new Sym('a')]]), 'builtin: remq* expects a list of items, got x');
  throws(() => env.get('remq*')([[new Sym('a')], 5]), 'builtin: remq* expects a list, got 5');
  throws(() => env.get('remq*')([[new Sym('a')], new Vector([1])]), 'builtin: remq* expects a list, got #(1)');
});

test('remove* — value rows + arity/items/lst rows (§v0.62.5)', () => {
  assert.deepStrictEqual(env.get('remove*')([['x'], ['x', 'y']]), ['y']);
  assert.strictEqual(run('(display (remove* (quote ("x")) (quote ("x" "y"))))'), '(y)\n');
  throws(() => env.get('remove*')([]), 'builtin: remove* expects 2 arguments, got 0');
  throws(() => env.get('remove*')([['x']]), 'builtin: remove* expects 2 arguments, got 1');
  throws(() => env.get('remove*')([['x'], ['x'], 5]), 'builtin: remove* expects 2 arguments, got 3');
  throws(() => env.get('remove*')([5, ['x']]), 'builtin: remove* expects a list of items, got 5');
  throws(() => env.get('remove*')(['x', ['x']]), 'builtin: remove* expects a list of items, got x');
  throws(() => env.get('remove*')([['x'], 5]), 'builtin: remove* expects a list, got 5');
  throws(() => env.get('remove*')([['x'], new Vector([1])]), 'builtin: remove* expects a list, got #(1)');
});

test('box-cas! — success/failure rows + arity/receiver/immutable rows (§v0.62.6)', () => {
  const b = env.get('box')([5]);
  assert.strictEqual(env.get('box-cas!')([b, 5, 6]), true);
  assert.strictEqual(env.get('unbox')([b]), 6);
  assert.strictEqual(env.get('box-cas!')([b, 5, 7]), false);
  assert.strictEqual(env.get('unbox')([b]), 6);
  assert.strictEqual(run('(define b (box 5)) (display (box-cas! b 5 6)) (display (unbox b)) (display (box-cas! b 5 7)) (display (unbox b))'), '#t\n6\n#f\n6\n');
  throws(() => env.get('box-cas!')([]), 'builtin: box-cas! expects 3 arguments, got 0');
  throws(() => env.get('box-cas!')([b]), 'builtin: box-cas! expects 3 arguments, got 1');
  throws(() => env.get('box-cas!')([b, 5]), 'builtin: box-cas! expects 3 arguments, got 2');
  throws(() => env.get('box-cas!')([b, 5, 6, 7]), 'builtin: box-cas! expects 3 arguments, got 4');
  throws(() => env.get('box-cas!')([5, 5, 6]), 'builtin: box-cas! expects a box, got 5');
  throws(() => env.get('box-cas!')(['x', 5, 6]), 'builtin: box-cas! expects a box, got x');
  throws(() => env.get('box-cas!')([[], 5, 6]), 'builtin: box-cas! expects a box, got ()');
  throws(() => env.get('box-cas!')([true, 5, 6]), 'builtin: box-cas! expects a box, got #t');
  throws(() => env.get('box-cas!')([VOID, 5, 6]), 'builtin: box-cas! expects a box, got #<void>');
  throws(() => env.get('box-cas!')([env.get('box-immutable')([5]), 5, 6]), 'builtin: box-cas!: box is immutable');
});

test('current-seconds — number? pin + arity rows (§v0.62.7)', () => {
  assert.strictEqual(typeof env.get('current-seconds')([]), 'number');
  assert.strictEqual(run('(display (number? (current-seconds)))'), '#t\n');
  throws(() => env.get('current-seconds')([1]), 'builtin: current-seconds expects 0 arguments, got 1');
  throws(() => env.get('current-seconds')([1, 2]), 'builtin: current-seconds expects 0 arguments, got 2');
});

test('current-inexact-monotonic-milliseconds — number? pin + arity rows (§v0.62.8)', () => {
  assert.strictEqual(typeof env.get('current-inexact-monotonic-milliseconds')([]), 'number');
  assert.strictEqual(run('(display (number? (current-inexact-monotonic-milliseconds)))'), '#t\n');
  throws(() => env.get('current-inexact-monotonic-milliseconds')([1]), 'builtin: current-inexact-monotonic-milliseconds expects 0 arguments, got 1');
  throws(() => env.get('current-inexact-monotonic-milliseconds')([1, 2]), 'builtin: current-inexact-monotonic-milliseconds expects 0 arguments, got 2');
});

test('bytes<? — lexicographic rows + arity/type rows (§v0.62.9)', () => {
  const B = (s) => env.get('string->bytes')([s]);
  assert.strictEqual(env.get('bytes<?')([B('ab'), B('ac')]), true);
  assert.strictEqual(env.get('bytes<?')([B('ab'), B('ab')]), false);
  assert.strictEqual(env.get('bytes<?')([B('ab'), B('a')]), false);
  assert.strictEqual(env.get('bytes<?')([B('a'), B('ab')]), true);
  assert.strictEqual(run('(display (bytes<? (string->bytes "ab") (string->bytes "ac")))'), '#t\n');
  throws(() => env.get('bytes<?')([]), 'builtin: bytes<? expects 2 arguments, got 0');
  throws(() => env.get('bytes<?')([B('a')]), 'builtin: bytes<? expects 2 arguments, got 1');
  throws(() => env.get('bytes<?')([B('a'), B('a'), B('a')]), 'builtin: bytes<? expects 2 arguments, got 3');
  throws(() => env.get('bytes<?')(['a', B('a')]), 'builtin: bytes<? expects bytes, got a');
  throws(() => env.get('bytes<?')([B('a'), 'a']), 'builtin: bytes<? expects bytes, got a');
  throws(() => env.get('bytes<?')([5, B('a')]), 'builtin: bytes<? expects bytes, got 5');
  throws(() => env.get('bytes<?')([B('a'), 5]), 'builtin: bytes<? expects bytes, got 5');
});
