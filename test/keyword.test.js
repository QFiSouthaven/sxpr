// v0.66 — keyword?, keyword->string, string->keyword (the Keyword value type)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Keyword, VOID, Sym, Promise, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('string->keyword — value rows (§v0.66.4)', () => {
  const k = env.get('string->keyword')(['foo']);
  assert.ok(k instanceof Keyword);
  assert.strictEqual(k.name, 'foo');
  assert.strictEqual(format(k), '#:foo');
  const k2 = env.get('string->keyword')(['bar']);
  assert.ok(k2 instanceof Keyword);
  assert.strictEqual(format(k2), '#:bar');
  assert.strictEqual(run('(define k (string->keyword "foo")) (display k)'), '#:foo\n');
});

test('string->keyword — non-string rows (§v0.66.6)', () => {
  throws(() => env.get('string->keyword')([5]), 'builtin: string->keyword expects a string, got 5');
  throws(() => env.get('string->keyword')([true]), 'builtin: string->keyword expects a string, got #t');
  throws(() => run('(string->keyword 5)'), 'builtin: string->keyword expects a string, got 5');
});

test('string->keyword — arity rows (§v0.66.6)', () => {
  throws(() => env.get('string->keyword')([]), 'builtin: string->keyword expects 1 argument, got 0');
  throws(() => env.get('string->keyword')([1, 2]), 'builtin: string->keyword expects 1 argument, got 2');
});

test('keyword->string — value rows (§v0.66.3)', () => {
  const k = new Keyword('foo');
  assert.strictEqual(env.get('keyword->string')([k]), 'foo');
  assert.strictEqual(run('(define k (string->keyword "foo")) (display (keyword->string k))'), 'foo\n');
});

test('keyword->string — non-keyword rows (§v0.66.6)', () => {
  throws(() => env.get('keyword->string')(['foo']), 'builtin: keyword->string expects a keyword, got foo');
  throws(() => env.get('keyword->string')([5]), 'builtin: keyword->string expects a keyword, got 5');
  throws(() => env.get('keyword->string')([new Sym('foo')]), 'builtin: keyword->string expects a keyword, got foo');
  throws(() => run('(keyword->string "foo")'), 'builtin: keyword->string expects a keyword, got foo');
});

test('keyword->string — arity rows (§v0.66.6)', () => {
  throws(() => env.get('keyword->string')([]), 'builtin: keyword->string expects 1 argument, got 0');
  throws(() => env.get('keyword->string')([1, 2]), 'builtin: keyword->string expects 1 argument, got 2');
});

test('keyword? — value rows (§v0.66.2)', () => {
  assert.strictEqual(env.get('keyword?')([new Keyword('foo')]), true);
  assert.strictEqual(env.get('keyword?')(['foo']), false);
  assert.strictEqual(env.get('keyword?')([5]), false);
  assert.strictEqual(env.get('keyword?')([new Sym('foo')]), false);
  assert.strictEqual(env.get('keyword?')([VOID]), false);
  assert.strictEqual(env.get('keyword?')([env.get('vector')([1])]), false);
  assert.strictEqual(env.get('keyword?')([env.get('box')([1])]), false);
  assert.strictEqual(env.get('keyword?')([env.get('make-bytes')([1])]), false);
  assert.strictEqual(env.get('keyword?')([new Promise(() => 1)]), false);
  assert.strictEqual(run('(define k (string->keyword "foo")) (display (keyword? k))'), '#t\n');
  assert.strictEqual(run('(display (keyword? "foo"))'), '#f\n');
  assert.strictEqual(run('(display (keyword? (quote foo)))'), '#f\n');
});

test('keyword? — arity rows (§v0.66.6)', () => {
  throws(() => env.get('keyword?')([]), 'builtin: keyword? expects 1 argument, got 0');
  throws(() => env.get('keyword?')([1, 2]), 'builtin: keyword? expects 1 argument, got 2');
});

test('format — Keyword rows (§v0.66.1)', () => {
  assert.strictEqual(format(new Keyword('foo')), '#:foo');
  assert.strictEqual(format(new Keyword('bar')), '#:bar');
  assert.strictEqual(run('(define k (string->keyword "foo")) (display k)'), '#:foo\n');
});
