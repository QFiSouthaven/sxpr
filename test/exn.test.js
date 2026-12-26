// v0.69 — the exn family (exn, exn?, exn-message, raise)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Exn, VOID, format, Sym, Vector, Box, Bytes, Promise, Stream, Keyword, Date } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('exn — construction + format + non-string arg + arity (§v0.69.2)', () => {
  const e = env.get('exn')(['boom']);
  assert.ok(e instanceof Exn);
  assert.strictEqual(e.message, 'boom');
  assert.strictEqual(format(e), '#<exn boom>');
  assert.strictEqual(run('(define e (exn "boom")) (display e)'), '#<exn boom>\n');
  throws(() => env.get('exn')([]), 'builtin: exn expects 1 argument, got 0');
  throws(() => env.get('exn')(['a', 'b']), 'builtin: exn expects 1 argument, got 2');
  throws(() => env.get('exn')([5]), 'builtin: exn expects a string, got 5');
  throws(() => env.get('exn')([true]), 'builtin: exn expects a string, got #t');
  throws(() => env.get('exn')([[]]), 'builtin: exn expects a string, got ()');
  assert.strictEqual(format(new Exn('')), '#<exn >');
});

test('exn? — Exn → #t; every other type → #f; arity (§v0.69.3)', () => {
  const e = new Exn('boom');
  assert.strictEqual(env.get('exn?')([e]), true);
  assert.strictEqual(env.get('exn?')(['x']), false);
  assert.strictEqual(env.get('exn?')([5]), false);
  assert.strictEqual(env.get('exn?')([new Sym('a')]), false);
  assert.strictEqual(env.get('exn?')([VOID]), false);
  assert.strictEqual(env.get('exn?')([new Vector([])]), false);
  assert.strictEqual(env.get('exn?')([new Box(5)]), false);
  assert.strictEqual(env.get('exn?')([new Bytes(new Uint8Array([1, 2, 3]))]), false);
  assert.strictEqual(env.get('exn?')([new Promise(() => {})]), false);
  assert.strictEqual(env.get('exn?')([new Stream([])]), false);
  assert.strictEqual(env.get('exn?')([new Keyword('a')]), false);
  assert.strictEqual(env.get('exn?')([new Date(2024, 1, 15, 10, 30, 0, 1, 15, -300)]), false);
  assert.strictEqual(run('(define e (exn "boom")) (display (exn? e)) (display (exn? 5))'), '#t\n#f\n');
  throws(() => env.get('exn?')([]), 'builtin: exn? expects 1 argument, got 0');
  throws(() => env.get('exn?')([1, 2]), 'builtin: exn? expects 1 argument, got 2');
});

test('exn-message — value + raw display + non-exn error + arity (§v0.69.4)', () => {
  const e = env.get('exn')(['boom']);
  assert.strictEqual(env.get('exn-message')([e]), 'boom');
  assert.strictEqual(run('(define e (exn "boom")) (display (exn-message e))'), 'boom\n');
  throws(() => env.get('exn-message')([5]), 'builtin: exn-message expects an exn, got 5');
  throws(() => env.get('exn-message')(['x']), 'builtin: exn-message expects an exn, got x');
  throws(() => env.get('exn-message')([]), 'builtin: exn-message expects 1 argument, got 0');
  throws(() => env.get('exn-message')([e, 2]), 'builtin: exn-message expects 1 argument, got 2');
});

test('raise — Exn/number/string/() rows at phase user + arity (§v0.69.5)', () => {
  const e = env.get('exn')(['boom']);
  throws(() => env.get('raise')([e]), 'user: boom', 'user');
  throws(() => env.get('raise')([5]), 'user: 5', 'user');
  throws(() => env.get('raise')(['x']), 'user: x', 'user');
  throws(() => env.get('raise')([[]]), 'user: ()', 'user');
  throws(() => env.get('raise')([]), 'builtin: raise expects 1 argument, got 0');
  throws(() => env.get('raise')([1, 2]), 'builtin: raise expects 1 argument, got 2');
});

test('format — Exn branch (§v0.69.1)', () => {
  assert.strictEqual(format(new Exn('boom')), '#<exn boom>');
  assert.strictEqual(format(new Exn('')), '#<exn >');
  assert.strictEqual(run('(display (exn "boom"))'), '#<exn boom>\n');
});
