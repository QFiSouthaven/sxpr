// v0.76 — input ports — the §v0.76.4 battery
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { InputPort, Eof, format } from '../src/ast.js';
import { BUILTIN_TABLE } from '../src/builtins.js';

const env = installGlobals({ write: () => {} });
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });
const port = (s) => env.get('open-input-string')([s]);

test('open-input-string (§v0.76.4)', () => {
  const p = port('a\n\nb');
  assert.ok(p instanceof InputPort);
  assert.strictEqual(format(p), '#<input-port 0 4>');
  throws(() => env.get('open-input-string')([]), 'builtin: open-input-string expects 1 argument, got 0');
  throws(() => env.get('open-input-string')(['a', 'b']), 'builtin: open-input-string expects 1 argument, got 2');
  throws(() => env.get('open-input-string')([5]), 'builtin: open-input-string expects a string, got 5');
});

test('read-line hello/world/EOF (§v0.76.4)', () => {
  const p = port('hello\nworld');
  assert.strictEqual(env.get('read-line')([p]), 'hello');
  assert.strictEqual(env.get('read-line')([p]), 'world');
  assert.ok(env.get('read-line')([p]) instanceof Eof);
  throws(() => env.get('read-line')([5]), 'builtin: read-line expects a port, got 5');
  throws(() => env.get('read-line')([]), 'builtin: read-line expects 1 argument, got 0');
  throws(() => env.get('read-line')([p, 5]), 'builtin: read-line expects 1 argument, got 2');
});

test('read-line empty line + CRLF (§v0.76.4)', () => {
  const p = port('a\n\nb');
  assert.strictEqual(env.get('read-line')([p]), 'a');
  assert.strictEqual(env.get('read-line')([p]), '');
  assert.strictEqual(env.get('read-line')([p]), 'b');
  assert.ok(env.get('read-line')([p]) instanceof Eof);
  const c = port('hello\r\nworld');
  assert.strictEqual(env.get('read-line')([c]), 'hello');
  assert.strictEqual(env.get('read-line')([c]), 'world');
  assert.ok(env.get('read-line')([c]) instanceof Eof);
});

test('read-char (§v0.76.4)', () => {
  const p = port('ab');
  assert.strictEqual(env.get('read-char')([p]), 'a');
  assert.strictEqual(env.get('read-char')([p]), 'b');
  assert.ok(env.get('read-char')([p]) instanceof Eof);
  throws(() => env.get('read-char')([5]), 'builtin: read-char expects a port, got 5');
  throws(() => env.get('read-char')([]), 'builtin: read-char expects 1 argument, got 0');
  throws(() => env.get('read-char')([p, 5]), 'builtin: read-char expects 1 argument, got 2');
});

test('read-string (§v0.76.4)', () => {
  const p = port('abdef');
  assert.strictEqual(env.get('read-string')([0, p]), '');
  assert.strictEqual(env.get('read-string')([2, p]), 'ab');
  assert.strictEqual(env.get('read-string')([99, p]), 'def');
  assert.ok(env.get('read-string')([1, p]) instanceof Eof);
  const q = port('abcde');
  assert.strictEqual(env.get('read-string')([1.5, q]), 'a');
  assert.strictEqual(env.get('read-string')([-1, q]), 'abcde');
  throws(() => env.get('read-string')([5]), 'builtin: read-string expects 2 arguments, got 1');
  throws(() => env.get('read-string')([5, p, 5]), 'builtin: read-string expects 2 arguments, got 3');
  throws(() => env.get('read-string')(['x', 5]), 'builtin: read-string expects a number, got x');
  throws(() => env.get('read-string')([5, 5]), 'builtin: read-string expects a port, got 5');
});

test('eof / eof? (§v0.76.4)', () => {
  const e = env.get('eof')([]);
  assert.ok(e instanceof Eof);
  assert.strictEqual(format(e), '#<eof>');
  assert.strictEqual(env.get('eof?')([e]), true);
  assert.strictEqual(env.get('eof?')([5]), false);
  throws(() => env.get('eof')([5]), 'builtin: eof expects 0 arguments, got 1');
  throws(() => env.get('eof?')([]), 'builtin: eof? expects 1 argument, got 0');
  throws(() => env.get('eof?')([5, 6]), 'builtin: eof? expects 1 argument, got 2');
});

test('format rows (§v0.76.4)', () => {
  assert.strictEqual(format(port('abcdefg')), '#<input-port 0 7>');
  assert.strictEqual(format(env.get('eof')([])), '#<eof>');
});

test('define p via source (§v0.76.4)', () => {
  const results = runSource('(define p (open-input-string "a\\n\\nb")) (read-line p)');
  assert.strictEqual(results[1], 'a');
});

test('v0.75 parameter regression (§v0.76.4)', () => {
  assert.strictEqual(format(env.get('make-parameter')([5])), '#<parameter 5>');
});

test('table row (§v0.76.4)', () => {
  assert.strictEqual(Object.keys(BUILTIN_TABLE).length, 372);
});
