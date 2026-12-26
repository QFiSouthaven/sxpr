// v0.57 §v0.57.1–§v0.57.4 — regexp-match / regexp-replace / regexp-split / regexp-quote
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('regexp-match — value rows (§v0.57.1)', () => {
  assert.deepEqual(env.get('regexp-match')(['b','abc']), ['b']);
  assert.deepEqual(env.get('regexp-match')(['a(b)c','abc']), ['abc','b']);
  assert.equal(env.get('regexp-match')(['z','abc']), false);
  assert.deepEqual(env.get('regexp-match')(['a','aaa']), ['a']);
  assert.equal(run('(display (regexp-match "b" "abc"))'), '(b)\n');
  assert.equal(run('(display (regexp-match "z" "abc"))'), '#f\n');
  assert.equal(run('(display (regexp-match "a(b)c" "abc"))'), '(abc b)\n');
  assert.equal(run('(display (regexp-match "a" "aaa"))'), '(a)\n');
  assert.equal(run('(define m (regexp-match "b" "abc")) (display m)'), '(b)\n');
});

test('regexp-match — arity + checkString + invalid-pattern rows (§v0.57.1, §v0.57.6)', () => {
  throws(() => env.get('regexp-match')([]), 'builtin: regexp-match expects 2 arguments, got 0');
  throws(() => env.get('regexp-match')(['b']), 'builtin: regexp-match expects 2 arguments, got 1');
  throws(() => env.get('regexp-match')(['b','abc','x']), 'builtin: regexp-match expects 2 arguments, got 3');
  throws(() => env.get('regexp-match')([2,'abc']), 'builtin: regexp-match expects a string, got 2');
  throws(() => env.get('regexp-match')(['x',2]), 'builtin: regexp-match expects a string, got 2');
  throws(() => env.get('regexp-match')(['[','abc']), 'builtin: regexp-match expects a valid regular expression, got [');
  throws(() => env.get('regexp-match')(['[',2]), 'builtin: regexp-match expects a valid regular expression, got [');
  throws(() => run('(regexp-match)'), 'builtin: regexp-match expects 2 arguments, got 0');
  throws(() => run('(regexp-match "b")'), 'builtin: regexp-match expects 2 arguments, got 1');
});

test('regexp-replace — value rows (§v0.57.2)', () => {
  assert.equal(env.get('regexp-replace')(['abc','b','X']), 'aXc');
  assert.equal(env.get('regexp-replace')(['aaa','a','z']), 'zaa');
  assert.equal(run('(display (regexp-replace "abc" "b" "X"))'), 'aXc\n');
  assert.equal(run('(display (regexp-replace "aaa" "a" "z"))'), 'zaa\n');
  assert.equal(run('(define r (regexp-replace "abc" "b" "X")) (display r)'), 'aXc\n');
});

test('regexp-replace — arity + checkString order + invalid-pattern rows (§v0.57.2, §v0.57.6)', () => {
  throws(() => env.get('regexp-replace')([]), 'builtin: regexp-replace expects 3 arguments, got 0');
  throws(() => env.get('regexp-replace')(['abc']), 'builtin: regexp-replace expects 3 arguments, got 1');
  throws(() => env.get('regexp-replace')(['abc','b']), 'builtin: regexp-replace expects 3 arguments, got 2');
  throws(() => env.get('regexp-replace')(['abc','b','X','Y']), 'builtin: regexp-replace expects 3 arguments, got 4');
  throws(() => env.get('regexp-replace')([1,'b','X']), 'builtin: regexp-replace expects a string, got 1');
  throws(() => env.get('regexp-replace')(['abc',1,'X']), 'builtin: regexp-replace expects a string, got 1');
  throws(() => env.get('regexp-replace')(['abc','b',1]), 'builtin: regexp-replace expects a string, got 1');
  throws(() => env.get('regexp-replace')(['abc','[','X']), 'builtin: regexp-replace expects a valid regular expression, got [');
  throws(() => run('(regexp-replace)'), 'builtin: regexp-replace expects 3 arguments, got 0');
});

test('regexp-split — value rows (§v0.57.3)', () => {
  assert.deepEqual(env.get('regexp-split')(['a-b-c','-']), ['a','b','c']);
  assert.deepEqual(env.get('regexp-split')(['hello world',' ']), ['hello','world']);
  assert.equal(run('(display (regexp-split "a-b-c" "-"))'), '(a b c)\n');
  assert.equal(run('(display (regexp-split "hello world" " "))'), '(hello world)\n');
});

test('regexp-split — arity + checkString order + invalid-pattern rows (§v0.57.3, §v0.57.6)', () => {
  throws(() => env.get('regexp-split')([]), 'builtin: regexp-split expects 2 arguments, got 0');
  throws(() => env.get('regexp-split')(['a-b-c']), 'builtin: regexp-split expects 2 arguments, got 1');
  throws(() => env.get('regexp-split')(['a-b-c','-','x']), 'builtin: regexp-split expects 2 arguments, got 3');
  throws(() => env.get('regexp-split')([1,'-']), 'builtin: regexp-split expects a string, got 1');
  throws(() => env.get('regexp-split')(['a-b-c',1]), 'builtin: regexp-split expects a string, got 1');
  throws(() => env.get('regexp-split')(['a-b-c','[']), 'builtin: regexp-split expects a valid regular expression, got [');
  throws(() => run('(regexp-split)'), 'builtin: regexp-split expects 2 arguments, got 0');
});

test('regexp-quote — value rows (§v0.57.4)', () => {
  assert.equal(env.get('regexp-quote')(['a.b']), 'a\\.b');
  assert.equal(env.get('regexp-quote')(['a+b']), 'a\\+b');
  assert.equal(env.get('regexp-quote')(['[x]']), '\\[x\\]');
  assert.equal(run('(display (regexp-quote "a.b"))'), 'a\\.b\n');
  assert.equal(run('(display (regexp-quote "a+b"))'), 'a\\+b\n');
  assert.equal(run('(display (regexp-quote "[x]"))'), '\\[x\\]\n');
});

test('regexp-quote — arity + checkString rows (§v0.57.4, §v0.57.6)', () => {
  throws(() => env.get('regexp-quote')([]), 'builtin: regexp-quote expects 1 argument, got 0');
  throws(() => env.get('regexp-quote')(['a','b']), 'builtin: regexp-quote expects 1 argument, got 2');
  throws(() => env.get('regexp-quote')([1]), 'builtin: regexp-quote expects a string, got 1');
  throws(() => run('(regexp-quote)'), 'builtin: regexp-quote expects 1 argument, got 0');
});
