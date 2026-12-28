// v0.78 — port close — the §v0.78.4 battery
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { InputPort, OutputPort, format } from '../src/ast.js';
import { BUILTIN_TABLE } from '../src/builtins.js';

const env = installGlobals({ write: () => {} });
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });
const inPort = () => env.get('open-input-string')(['ab']);
const outPort = () => env.get('open-output-string')([]);

test('close-input-port (§v0.78.4)', () => {
  const p = inPort();
  assert.strictEqual(format(env.get('close-input-port')([p])), '#<void>');
  assert.strictEqual(p.closed, true);
  assert.strictEqual(format(p), '#<input-port 0 2>');
  throws(() => env.get('close-input-port')([p]), 'builtin: close-input-port: port is already closed');
  throws(() => env.get('close-input-port')([5]), 'builtin: close-input-port expects an input port, got 5');
  throws(() => env.get('close-input-port')([outPort()]), 'builtin: close-input-port expects an input port, got #<output-port 0>');
  throws(() => env.get('close-input-port')([]), 'builtin: close-input-port expects 1 argument, got 0');
  throws(() => env.get('close-input-port')([inPort(), 5]), 'builtin: close-input-port expects 1 argument, got 2');
});
test('close-output-port (§v0.78.4)', () => {
  const p = outPort();
  env.get('write-string')(['hi', p]);
  assert.strictEqual(format(env.get('close-output-port')([p])), '#<void>');
  assert.strictEqual(p.closed, true);
  assert.strictEqual(format(p), '#<output-port 2>');
  throws(() => env.get('close-output-port')([p]), 'builtin: close-output-port: port is already closed');
  throws(() => env.get('close-output-port')([5]), 'builtin: close-output-port expects an output port, got 5');
  throws(() => env.get('close-output-port')([inPort()]), 'builtin: close-output-port expects an output port, got #<input-port 0 2>');
  throws(() => env.get('close-output-port')([]), 'builtin: close-output-port expects 1 argument, got 0');
  throws(() => env.get('close-output-port')([outPort(), 5]), 'builtin: close-output-port expects 1 argument, got 2');
});
test('port? (§v0.78.4)', () => {
  assert.strictEqual(env.get('port?')([outPort()]), true);
  assert.strictEqual(env.get('port?')([inPort()]), true);
  assert.strictEqual(env.get('port?')([5]), false);
  assert.strictEqual(env.get('port?')([env.get('void')([])]), false);
  assert.strictEqual(env.get('port?')([env.get('eof')([])]), false);
  throws(() => env.get('port?')([]), 'builtin: port? expects 1 argument, got 0');
  throws(() => env.get('port?')([5, 6]), 'builtin: port? expects 1 argument, got 2');
});
test('closed consumers (§v0.78.4)', () => {
  const ci = inPort();
  env.get('close-input-port')([ci]);
  throws(() => env.get('read-line')([ci]), 'builtin: read-line: port is closed');
  throws(() => env.get('read-char')([ci]), 'builtin: read-char: port is closed');
  throws(() => env.get('read-string')([1, ci]), 'builtin: read-string: port is closed');
  throws(() => env.get('read-string')([0, ci]), 'builtin: read-string: port is closed');
  const co = outPort();
  env.get('close-output-port')([co]);
  throws(() => env.get('display-to-port')(['x', co]), 'builtin: display-to-port: port is closed');
  throws(() => env.get('write-string')(['x', co]), 'builtin: write-string: port is closed');
  throws(() => env.get('write-char')(['x', co]), 'builtin: write-char: port is closed');
});
test('exempt consumers (§v0.78.4)', () => {
  const co = outPort();
  env.get('write-string')(['hi', co]);
  env.get('close-output-port')([co]);
  assert.strictEqual(env.get('get-output-string')([co]), 'hi');
  assert.strictEqual(format(env.get('newline')([co])), '#<void>');
  assert.strictEqual(env.get('get-output-string')([co]), 'hi\n');
});
test('format rows (§v0.78.4)', () => {
  const ci = inPort();
  env.get('close-input-port')([ci]);
  const co = outPort();
  env.get('write-string')(['hi', co]);
  env.get('close-output-port')([co]);
  assert.strictEqual(format(ci), '#<input-port 0 2>');
  assert.strictEqual(format(co), '#<output-port 2>');
});
test('define p via source (§v0.78.4)', () => {
  const sink = [];
  runSource('(define p (open-output-string)) (write-string "hi" p) (close-output-port p)', { write: (s) => sink.push(s) });
  assert.strictEqual(sink.join(''), '');
});
test('v0.77 regression (§v0.78.4)', () => {
  assert.strictEqual(format(env.get('open-output-string')([])), '#<output-port 0>');
});
test('v0.76 regression (§v0.78.4)', () => {
  assert.strictEqual(format(env.get('open-input-string')(['abc'])), '#<input-port 0 3>');
});
test('table row (§v0.78.4)', () => {
  assert.strictEqual(Object.keys(BUILTIN_TABLE).length, 375);
});
