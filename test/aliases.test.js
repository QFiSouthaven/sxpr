// v0.51 §v0.51.1–§v0.51.6 — andmap, ormap, foldl, compose1, exact->inexact, inexact->exact
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('andmap', async (t) => {
  assert.strictEqual(env.get('andmap')([env.get('odd?'), [1, 3, 5]]), true);
  assert.strictEqual(env.get('andmap')([env.get('odd?'), []]), true);
  assert.strictEqual(env.get('andmap')([env.get('odd?'), [1, 2]]), false);
  assert.strictEqual(run('(display (andmap odd? (quote (1 3 5))))'), '#t\n');
  assert.strictEqual(run('(display (andmap odd? (quote ())))'), '#t\n');
  assert.strictEqual(run('(display (andmap odd? (quote (1 2))))'), '#f\n');
});

test('ormap', async (t) => {
  assert.strictEqual(env.get('ormap')([env.get('odd?'), [2, 4, 3]]), true);
  assert.strictEqual(env.get('ormap')([env.get('odd?'), [2, 4]]), false);
  assert.strictEqual(env.get('ormap')([env.get('odd?'), []]), false);
  assert.strictEqual(run('(display (ormap odd? (quote (2 4 3))))'), '#t\n');
  assert.strictEqual(run('(display (ormap odd? (quote (2 4))))'), '#f\n');
  assert.strictEqual(run('(display (ormap odd? (quote ())))'), '#f\n');
});

test('foldl', async (t) => {
  assert.strictEqual(env.get('foldl')([env.get('+'), 0, [1, 2, 3]]), 6);
  assert.strictEqual(env.get('foldl')([env.get('cons'), 0, []]), 0);
  assert.strictEqual(env.get('foldl')([env.get('*'), 1, [2, 3, 4]]), 24);
  assert.strictEqual(run('(display (foldl + 0 (quote (1 2 3))))'), '6\n');
  assert.strictEqual(run('(display (foldl cons 0 (quote ())))'), '0\n');
});

test('compose1', async (t) => {
  const c = env.get('compose1')([env.get('abs'), env.get('-')]);
  assert.ok(typeof c === 'function');
  assert.strictEqual(c([5]), 5);
  assert.strictEqual(format(c), '#<builtin>');
  assert.strictEqual(run('(define v51 (compose1 abs -)) (display v51)'), '#<builtin>\n');
  assert.strictEqual(run('(display (compose1 abs -))'), '#<builtin>\n');
});

test('exact->inexact / inexact->exact', async (t) => {
  assert.strictEqual(env.get('exact->inexact')([5]), 5);
  assert.strictEqual(env.get('exact->inexact')([-3.5]), -3.5);
  assert.strictEqual(env.get('inexact->exact')([5]), 5);
  assert.strictEqual(env.get('inexact->exact')([-3.5]), -3.5);
  assert.strictEqual(run('(display (exact->inexact 5))'), '5\n');
  assert.strictEqual(run('(display (inexact->exact -3.5))'), '-3.5\n');
});

test('andmap ≡ all? cross-check', async (t) => {
  for (const xs of [[1, 3, 5], [], [1, 2]]) {
    assert.strictEqual(env.get('andmap')([env.get('odd?'), xs]), env.get('all?')([env.get('odd?'), xs]));
  }
});

test('ormap ≡ exists? cross-check', async (t) => {
  for (const xs of [[2, 4, 3], [2, 4], []]) {
    assert.strictEqual(env.get('ormap')([env.get('odd?'), xs]), env.get('exists?')([env.get('odd?'), xs]));
  }
});

test('foldl ≡ fold cross-check', async (t) => {
  assert.strictEqual(env.get('foldl')([env.get('+'), 0, [1, 2, 3]]), env.get('fold')([env.get('+'), 0, [1, 2, 3]]));
  assert.strictEqual(env.get('foldl')([env.get('cons'), 0, []]), env.get('fold')([env.get('cons'), 0, []]));
  assert.strictEqual(env.get('foldl')([env.get('*'), 1, [2, 3, 4]]), env.get('fold')([env.get('*'), 1, [2, 3, 4]]));
});

test('compose1 ≡ compose cross-check', async (t) => {
  const a = env.get('compose1')([env.get('abs'), env.get('-')]);
  const b = env.get('compose')([env.get('abs'), env.get('-')]);
  assert.strictEqual(a([5]), b([5]));
  assert.strictEqual(format(a), format(b));
});

test('exact->inexact ≡ exact cross-check', async (t) => {
  for (const n of [5, -3.5]) {
    assert.strictEqual(env.get('exact->inexact')([n]), env.get('exact')([n]));
  }
});

test('inexact->exact ≡ inexact cross-check', async (t) => {
  for (const n of [5, -3.5]) {
    assert.strictEqual(env.get('inexact->exact')([n]), env.get('inexact')([n]));
  }
});

test('ERROR rows — §v0.51.8 exact table (68 rows)', async (t) => {
  throws(() => env.get('andmap')([]), 'builtin: andmap expects 2 arguments, got 0');
  throws(() => run('(andmap)'), 'builtin: andmap expects 2 arguments, got 0');
  throws(() => env.get('andmap')([env.get('odd?')]), 'builtin: andmap expects 2 arguments, got 1');
  throws(() => run('(andmap odd?)'), 'builtin: andmap expects 2 arguments, got 1');
  throws(() => env.get('andmap')([env.get('odd?'), [], 2]), 'builtin: andmap expects 2 arguments, got 3');
  throws(() => run('(andmap odd? (quote ()) 2)'), 'builtin: andmap expects 2 arguments, got 3');
  throws(() => env.get('andmap')([5, []]), 'builtin: andmap expects a function, got 5');
  throws(() => run('(andmap 5 (quote ()))'), 'builtin: andmap expects a function, got 5');
  throws(() => env.get('andmap')(['x', []]), 'builtin: andmap expects a function, got x');
  throws(() => run('(andmap "x" (quote ()))'), 'builtin: andmap expects a function, got x');
  throws(() => env.get('andmap')(['a', []]), 'builtin: andmap expects a function, got a');
  throws(() => run('(andmap (quote a) (quote ()))'), 'builtin: andmap expects a function, got a');
  throws(() => env.get('andmap')([true, []]), 'builtin: andmap expects a function, got #t');
  throws(() => run('(andmap #t (quote ()))'), 'builtin: andmap expects a function, got #t');
  throws(() => env.get('andmap')([env.get('void')([]), []]), 'builtin: andmap expects a function, got #<void>');
  throws(() => run('(andmap (void) (quote ()))'), 'builtin: andmap expects a function, got #<void>');
  throws(() => env.get('andmap')([env.get('odd?'), 5]), 'builtin: andmap expects a list, got 5');
  throws(() => run('(andmap odd? 5)'), 'builtin: andmap expects a list, got 5');
  throws(() => env.get('andmap')([env.get('odd?'), 'x']), 'builtin: andmap expects a list, got x');
  throws(() => run('(andmap odd? "x")'), 'builtin: andmap expects a list, got x');
  throws(() => env.get('andmap')([env.get('odd?'), 'a']), 'builtin: andmap expects a list, got a');
  throws(() => run('(andmap odd? (quote a))'), 'builtin: andmap expects a list, got a');
  throws(() => env.get('andmap')([env.get('odd?'), true]), 'builtin: andmap expects a list, got #t');
  throws(() => run('(andmap odd? #t)'), 'builtin: andmap expects a list, got #t');
  throws(() => env.get('andmap')([env.get('odd?'), env.get('void')([])]), 'builtin: andmap expects a list, got #<void>');
  throws(() => run('(andmap odd? (void))'), 'builtin: andmap expects a list, got #<void>');

  throws(() => env.get('ormap')([]), 'builtin: ormap expects 2 arguments, got 0');
  throws(() => run('(ormap)'), 'builtin: ormap expects 2 arguments, got 0');
  throws(() => env.get('ormap')([env.get('odd?')]), 'builtin: ormap expects 2 arguments, got 1');
  throws(() => run('(ormap odd?)'), 'builtin: ormap expects 2 arguments, got 1');
  throws(() => env.get('ormap')([env.get('odd?'), [], 2]), 'builtin: ormap expects 2 arguments, got 3');
  throws(() => run('(ormap odd? (quote ()) 2)'), 'builtin: ormap expects 2 arguments, got 3');
  throws(() => env.get('ormap')([5, []]), 'builtin: ormap expects a function, got 5');
  throws(() => run('(ormap 5 (quote ()))'), 'builtin: ormap expects a function, got 5');
  throws(() => env.get('ormap')(['x', []]), 'builtin: ormap expects a function, got x');
  throws(() => run('(ormap "x" (quote ()))'), 'builtin: ormap expects a function, got x');
  throws(() => env.get('ormap')(['a', []]), 'builtin: ormap expects a function, got a');
  throws(() => run('(ormap (quote a) (quote ()))'), 'builtin: ormap expects a function, got a');
  throws(() => env.get('ormap')([true, []]), 'builtin: ormap expects a function, got #t');
  throws(() => run('(ormap #t (quote ()))'), 'builtin: ormap expects a function, got #t');
  throws(() => env.get('ormap')([env.get('void')([]), []]), 'builtin: ormap expects a function, got #<void>');
  throws(() => run('(ormap (void) (quote ()))'), 'builtin: ormap expects a function, got #<void>');
  throws(() => env.get('ormap')([env.get('odd?'), 5]), 'builtin: ormap expects a list, got 5');
  throws(() => run('(ormap odd? 5)'), 'builtin: ormap expects a list, got 5');
  throws(() => env.get('ormap')([env.get('odd?'), 'x']), 'builtin: ormap expects a list, got x');
  throws(() => run('(ormap odd? "x")'), 'builtin: ormap expects a list, got x');
  throws(() => env.get('ormap')([env.get('odd?'), 'a']), 'builtin: ormap expects a list, got a');
  throws(() => run('(ormap odd? (quote a))'), 'builtin: ormap expects a list, got a');
  throws(() => env.get('ormap')([env.get('odd?'), true]), 'builtin: ormap expects a list, got #t');
  throws(() => run('(ormap odd? #t)'), 'builtin: ormap expects a list, got #t');
  throws(() => env.get('ormap')([env.get('odd?'), env.get('void')([])]), 'builtin: ormap expects a list, got #<void>');
  throws(() => run('(ormap odd? (void))'), 'builtin: ormap expects a list, got #<void>');

  throws(() => env.get('foldl')([]), 'builtin: foldl expects 3 arguments, got 0');
  throws(() => run('(foldl)'), 'builtin: foldl expects 3 arguments, got 0');
  throws(() => env.get('foldl')([env.get('+'), 0]), 'builtin: foldl expects 3 arguments, got 2');
  throws(() => run('(foldl + 0)'), 'builtin: foldl expects 3 arguments, got 2');
  throws(() => env.get('foldl')([env.get('+'), 0, [], 4]), 'builtin: foldl expects 3 arguments, got 4');
  throws(() => run('(foldl + 0 (quote ()) 4)'), 'builtin: foldl expects 3 arguments, got 4');
  throws(() => env.get('foldl')([5, 0, []]), 'builtin: foldl expects a function as its first argument, got 5');
  throws(() => run('(foldl 5 0 (quote ()))'), 'builtin: foldl expects a function as its first argument, got 5');
  throws(() => env.get('foldl')(['x', 0, []]), 'builtin: foldl expects a function as its first argument, got x');
  throws(() => run('(foldl "x" 0 (quote ()))'), 'builtin: foldl expects a function as its first argument, got x');
  throws(() => env.get('foldl')(['a', 0, []]), 'builtin: foldl expects a function as its first argument, got a');
  throws(() => run('(foldl (quote a) 0 (quote ()))'), 'builtin: foldl expects a function as its first argument, got a');
  throws(() => env.get('foldl')([true, 0, []]), 'builtin: foldl expects a function as its first argument, got #t');
  throws(() => run('(foldl #t 0 (quote ()))'), 'builtin: foldl expects a function as its first argument, got #t');
  throws(() => env.get('foldl')([env.get('void')([]), 0, []]), 'builtin: foldl expects a function as its first argument, got #<void>');
  throws(() => run('(foldl (void) 0 (quote ()))'), 'builtin: foldl expects a function as its first argument, got #<void>');
  throws(() => env.get('foldl')([env.get('+'), 0, 5]), 'builtin: foldl expects a list as its third argument, got 5');
  throws(() => run('(foldl + 0 5)'), 'builtin: foldl expects a list as its third argument, got 5');
  throws(() => env.get('foldl')([env.get('+'), 0, 'x']), 'builtin: foldl expects a list as its third argument, got x');
  throws(() => run('(foldl + 0 "x")'), 'builtin: foldl expects a list as its third argument, got x');
  throws(() => env.get('foldl')([env.get('+'), 0, 'a']), 'builtin: foldl expects a list as its third argument, got a');
  throws(() => run('(foldl + 0 (quote a))'), 'builtin: foldl expects a list as its third argument, got a');
  throws(() => env.get('foldl')([env.get('+'), 0, true]), 'builtin: foldl expects a list as its third argument, got #t');
  throws(() => run('(foldl + 0 #t)'), 'builtin: foldl expects a list as its third argument, got #t');
  throws(() => env.get('foldl')([env.get('+'), 0, env.get('void')([])]), 'builtin: foldl expects a list as its third argument, got #<void>');
  throws(() => run('(foldl + 0 (void))'), 'builtin: foldl expects a list as its third argument, got #<void>');

  throws(() => env.get('compose1')([]), 'builtin: compose1 expects 2 arguments, got 0');
  throws(() => run('(compose1)'), 'builtin: compose1 expects 2 arguments, got 0');
  throws(() => env.get('compose1')([env.get('abs')]), 'builtin: compose1 expects 2 arguments, got 1');
  throws(() => run('(compose1 abs)'), 'builtin: compose1 expects 2 arguments, got 1');
  throws(() => env.get('compose1')([env.get('abs'), env.get('-'), env.get('+')]), 'builtin: compose1 expects 2 arguments, got 3');
  throws(() => run('(compose1 abs - +)'), 'builtin: compose1 expects 2 arguments, got 3');
  throws(() => env.get('compose1')([5, env.get('-')]), 'builtin: compose1 expects a function, got 5');
  throws(() => run('(compose1 5 -)'), 'builtin: compose1 expects a function, got 5');
  throws(() => env.get('compose1')(['x', env.get('-')]), 'builtin: compose1 expects a function, got x');
  throws(() => run('(compose1 "x" -)'), 'builtin: compose1 expects a function, got x');
  throws(() => env.get('compose1')(['a', env.get('-')]), 'builtin: compose1 expects a function, got a');
  throws(() => run('(compose1 (quote a) -)'), 'builtin: compose1 expects a function, got a');
  throws(() => env.get('compose1')([true, env.get('-')]), 'builtin: compose1 expects a function, got #t');
  throws(() => run('(compose1 #t -)'), 'builtin: compose1 expects a function, got #t');
  throws(() => env.get('compose1')([env.get('void')([]), env.get('-')]), 'builtin: compose1 expects a function, got #<void>');
  throws(() => run('(compose1 (void) -)'), 'builtin: compose1 expects a function, got #<void>');
  throws(() => env.get('compose1')([env.get('abs'), 5]), 'builtin: compose1 expects a function, got 5');
  throws(() => run('(compose1 abs 5)'), 'builtin: compose1 expects a function, got 5');
  throws(() => env.get('compose1')([env.get('abs'), 'x']), 'builtin: compose1 expects a function, got x');
  throws(() => run('(compose1 abs "x")'), 'builtin: compose1 expects a function, got x');
  throws(() => env.get('compose1')([env.get('abs'), 'a']), 'builtin: compose1 expects a function, got a');
  throws(() => run('(compose1 abs (quote a))'), 'builtin: compose1 expects a function, got a');
  throws(() => env.get('compose1')([env.get('abs'), true]), 'builtin: compose1 expects a function, got #t');
  throws(() => run('(compose1 abs #t)'), 'builtin: compose1 expects a function, got #t');
  throws(() => env.get('compose1')([env.get('abs'), env.get('void')([])]), 'builtin: compose1 expects a function, got #<void>');
  throws(() => run('(compose1 abs (void))'), 'builtin: compose1 expects a function, got #<void>');

  throws(() => env.get('exact->inexact')([]), 'builtin: exact->inexact expects 1 argument, got 0');
  throws(() => run('(exact->inexact)'), 'builtin: exact->inexact expects 1 argument, got 0');
  throws(() => env.get('exact->inexact')([1, 2]), 'builtin: exact->inexact expects 1 argument, got 2');
  throws(() => run('(exact->inexact 1 2)'), 'builtin: exact->inexact expects 1 argument, got 2');
  throws(() => env.get('exact->inexact')([1, 2, 3]), 'builtin: exact->inexact expects 1 argument, got 3');
  throws(() => run('(exact->inexact 1 2 3)'), 'builtin: exact->inexact expects 1 argument, got 3');
  throws(() => env.get('exact->inexact')(['x']), 'builtin: exact->inexact expects a number, got x');
  throws(() => run('(exact->inexact "x")'), 'builtin: exact->inexact expects a number, got x');
  throws(() => env.get('exact->inexact')(['a']), 'builtin: exact->inexact expects a number, got a');
  throws(() => run('(exact->inexact (quote a))'), 'builtin: exact->inexact expects a number, got a');
  throws(() => env.get('exact->inexact')([[]]), 'builtin: exact->inexact expects a number, got ()');
  throws(() => run('(exact->inexact (quote ()))'), 'builtin: exact->inexact expects a number, got ()');
  throws(() => env.get('exact->inexact')([true]), 'builtin: exact->inexact expects a number, got #t');
  throws(() => run('(exact->inexact #t)'), 'builtin: exact->inexact expects a number, got #t');
  throws(() => env.get('exact->inexact')([env.get('void')([])]), 'builtin: exact->inexact expects a number, got #<void>');
  throws(() => run('(exact->inexact (void))'), 'builtin: exact->inexact expects a number, got #<void>');

  throws(() => env.get('inexact->exact')([]), 'builtin: inexact->exact expects 1 argument, got 0');
  throws(() => run('(inexact->exact)'), 'builtin: inexact->exact expects 1 argument, got 0');
  throws(() => env.get('inexact->exact')([1, 2]), 'builtin: inexact->exact expects 1 argument, got 2');
  throws(() => run('(inexact->exact 1 2)'), 'builtin: inexact->exact expects 1 argument, got 2');
  throws(() => env.get('inexact->exact')([1, 2, 3]), 'builtin: inexact->exact expects 1 argument, got 3');
  throws(() => run('(inexact->exact 1 2 3)'), 'builtin: inexact->exact expects 1 argument, got 3');
  throws(() => env.get('inexact->exact')(['x']), 'builtin: inexact->exact expects a number, got x');
  throws(() => run('(inexact->exact "x")'), 'builtin: inexact->exact expects a number, got x');
  throws(() => env.get('inexact->exact')(['a']), 'builtin: inexact->exact expects a number, got a');
  throws(() => run('(inexact->exact (quote a))'), 'builtin: inexact->exact expects a number, got a');
  throws(() => env.get('inexact->exact')([[]]), 'builtin: inexact->exact expects a number, got ()');
  throws(() => run('(inexact->exact (quote ()))'), 'builtin: inexact->exact expects a number, got ()');
  throws(() => env.get('inexact->exact')([true]), 'builtin: inexact->exact expects a number, got #t');
  throws(() => run('(inexact->exact #t)'), 'builtin: inexact->exact expects a number, got #t');
  throws(() => env.get('inexact->exact')([env.get('void')([])]), 'builtin: inexact->exact expects a number, got #<void>');
  throws(() => run('(inexact->exact (void))'), 'builtin: inexact->exact expects a number, got #<void>');
});
