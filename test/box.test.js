// v0.50 §v0.50.1–§v0.50.5 — box / box-immutable / unbox / set-box! / box?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Box, Sym, VOID, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('box VALUE rows', () => {
  const b5 = env.get('box')([5]); assert.ok(b5 instanceof Box); assert.strictEqual(b5.value, 5); assert.strictEqual(b5.mutable, true);
  assert.strictEqual(format(b5), '#<box 5>');
  assert.strictEqual(format(env.get('box')(['hi'])), '#<box hi>');
  assert.strictEqual(format(env.get('box')([[1, 2]])), '#<box (1 2)>');
  assert.strictEqual(format(env.get('box')([VOID])), '#<box #<void>>');
  assert.strictEqual(format(env.get('box')([true])), '#<box #t>');
  assert.strictEqual(run('(display (box 5))'), '#<box 5>\n');
});

test('unbox VALUE rows — roundtrip', () => {
  assert.strictEqual(env.get('unbox')([env.get('box')([5])]), 5);
  assert.strictEqual(env.get('unbox')([env.get('box')(['hi'])]), 'hi');
  assert.strictEqual(env.get('unbox')([env.get('box')([true])]), true);
  assert.strictEqual(env.get('unbox')([env.get('box')([VOID])]), VOID);
  const lv = [1, 2]; assert.strictEqual(env.get('unbox')([env.get('box')([lv])]), lv);
  assert.strictEqual(run('(display (unbox (box "hi")))'), 'hi\n');
  assert.strictEqual(run('(display (unbox (box (quote (1 2)))))'), '(1 2)\n');
  assert.strictEqual(run('(display (unbox (box (void))))'), '#<void>\n');
});

test('set-box! VALUE rows — mutation + VOID return', () => {
  const b = env.get('box')([1]); const r = env.get('set-box!')([b, 2]);
  assert.strictEqual(r, VOID); assert.strictEqual(b.value, 2); assert.strictEqual(env.get('unbox')([b]), 2);
  assert.strictEqual(env.get('void?')([r]), true);
  assert.strictEqual(run('(define b (box 1)) (set-box! b 2) (display (unbox b))'), '2\n');
  assert.strictEqual(run('(define b (box 1)) (display (void? (set-box! b 2)))'), '#t\n');
  const bv = env.get('box')([1]); env.get('set-box!')([bv, VOID]); assert.strictEqual(bv.value, VOID);
});

test('box-immutable VALUE rows', () => {
  const ib = env.get('box-immutable')([7]); assert.ok(ib instanceof Box); assert.strictEqual(ib.value, 7); assert.strictEqual(ib.mutable, false);
  assert.strictEqual(format(ib), '#<box-immutable 7>');
  assert.strictEqual(env.get('unbox')([ib]), 7);
  assert.strictEqual(run('(display (box-immutable 7))'), '#<box-immutable 7>\n');
  throws(() => env.get('set-box!')([ib, 1]), 'builtin: set-box!: box is immutable');
  throws(() => runSource('(set-box! (box-immutable 7) 1)'), 'builtin: set-box!: box is immutable');
});

test('box? VALUE rows', () => {
  assert.strictEqual(env.get('box?')([env.get('box')([5])]), true);
  assert.strictEqual(env.get('box?')([env.get('box-immutable')([7])]), true);
  assert.strictEqual(env.get('box?')([5]), false);
  assert.strictEqual(env.get('box?')(['x']), false);
  assert.strictEqual(env.get('box?')([[]]), false);
  assert.strictEqual(env.get('box?')([new Sym('a')]), false);
  assert.strictEqual(env.get('box?')([true]), false);
  assert.strictEqual(env.get('box?')([VOID]), false);
  assert.strictEqual(run('(display (box? (box 5)))'), '#t\n');
  assert.strictEqual(run('(display (box? (quote a)))'), '#f\n');
});

test('box family ERROR rows — §v0.50.8 exact table', () => {
  throws(() => env.get('box')([]), 'builtin: box expects 1 argument, got 0');
  throws(() => runSource('(box)'), 'builtin: box expects 1 argument, got 0');
  throws(() => env.get('box')([1, 2]), 'builtin: box expects 1 argument, got 2');
  throws(() => runSource('(box 1 2)'), 'builtin: box expects 1 argument, got 2');
  throws(() => env.get('box')([1, 2, 3]), 'builtin: box expects 1 argument, got 3');
  throws(() => runSource('(box 1 2 3)'), 'builtin: box expects 1 argument, got 3');

  throws(() => env.get('box-immutable')([]), 'builtin: box-immutable expects 1 argument, got 0');
  throws(() => runSource('(box-immutable)'), 'builtin: box-immutable expects 1 argument, got 0');
  throws(() => env.get('box-immutable')([1, 2]), 'builtin: box-immutable expects 1 argument, got 2');
  throws(() => runSource('(box-immutable 1 2)'), 'builtin: box-immutable expects 1 argument, got 2');
  throws(() => env.get('box-immutable')([1, 2, 3]), 'builtin: box-immutable expects 1 argument, got 3');
  throws(() => runSource('(box-immutable 1 2 3)'), 'builtin: box-immutable expects 1 argument, got 3');

  throws(() => env.get('unbox')([]), 'builtin: unbox expects 1 argument, got 0');
  throws(() => runSource('(unbox)'), 'builtin: unbox expects 1 argument, got 0');
  throws(() => env.get('unbox')([1, 2]), 'builtin: unbox expects 1 argument, got 2');
  throws(() => runSource('(unbox 1 2)'), 'builtin: unbox expects 1 argument, got 2');
  throws(() => env.get('unbox')([1, 2, 3]), 'builtin: unbox expects 1 argument, got 3');
  throws(() => runSource('(unbox 1 2 3)'), 'builtin: unbox expects 1 argument, got 3');

  throws(() => env.get('unbox')([5]), 'builtin: unbox expects a box, got 5');
  throws(() => runSource('(unbox 5)'), 'builtin: unbox expects a box, got 5');
  throws(() => env.get('unbox')(['x']), 'builtin: unbox expects a box, got x');
  throws(() => runSource('(unbox "x")'), 'builtin: unbox expects a box, got x');
  throws(() => env.get('unbox')([[]]), 'builtin: unbox expects a box, got ()');
  throws(() => runSource('(unbox (quote ()))'), 'builtin: unbox expects a box, got ()');
  throws(() => env.get('unbox')([new Sym('a')]), 'builtin: unbox expects a box, got a');
  throws(() => runSource('(unbox (quote a))'), 'builtin: unbox expects a box, got a');
  throws(() => env.get('unbox')([true]), 'builtin: unbox expects a box, got #t');
  throws(() => runSource('(unbox #t)'), 'builtin: unbox expects a box, got #t');
  throws(() => env.get('unbox')([VOID]), 'builtin: unbox expects a box, got #<void>');
  throws(() => runSource('(unbox (void))'), 'builtin: unbox expects a box, got #<void>');

  throws(() => env.get('set-box!')([]), 'builtin: set-box! expects 2 arguments, got 0');
  throws(() => runSource('(set-box!)'), 'builtin: set-box! expects 2 arguments, got 0');
  const b_err = env.get('box')([1]);
  throws(() => env.get('set-box!')([b_err]), 'builtin: set-box! expects 2 arguments, got 1');
  throws(() => runSource('(define b (box 1)) (set-box! b)'), 'builtin: set-box! expects 2 arguments, got 1');
  throws(() => env.get('set-box!')([b_err, 1, 2]), 'builtin: set-box! expects 2 arguments, got 3');
  throws(() => runSource('(define b (box 1)) (set-box! b 1 2)'), 'builtin: set-box! expects 2 arguments, got 3');

  throws(() => env.get('set-box!')([5, 1]), 'builtin: set-box! expects a box, got 5');
  throws(() => runSource('(set-box! 5 1)'), 'builtin: set-box! expects a box, got 5');
  throws(() => env.get('set-box!')(['x', 1]), 'builtin: set-box! expects a box, got x');
  throws(() => runSource('(set-box! "x" 1)'), 'builtin: set-box! expects a box, got x');
  throws(() => env.get('set-box!')([[], 1]), 'builtin: set-box! expects a box, got ()');
  throws(() => runSource('(set-box! (quote ()) 1)'), 'builtin: set-box! expects a box, got ()');
  throws(() => env.get('set-box!')([true, 1]), 'builtin: set-box! expects a box, got #t');
  throws(() => runSource('(set-box! #t 1)'), 'builtin: set-box! expects a box, got #t');
  throws(() => env.get('set-box!')([VOID, 1]), 'builtin: set-box! expects a box, got #<void>');
  throws(() => runSource('(set-box! (void) 1)'), 'builtin: set-box! expects a box, got #<void>');

  throws(() => env.get('box?')([]), 'builtin: box? expects 1 argument, got 0');
  throws(() => runSource('(box?)'), 'builtin: box? expects 1 argument, got 0');
  throws(() => env.get('box?')([1, 2]), 'builtin: box? expects 1 argument, got 2');
  throws(() => runSource('(box? 1 2)'), 'builtin: box? expects 1 argument, got 2');
  throws(() => env.get('box?')([1, 2, 3]), 'builtin: box? expects 1 argument, got 3');
  throws(() => runSource('(box? 1 2 3)'), 'builtin: box? expects 1 argument, got 3');
});
