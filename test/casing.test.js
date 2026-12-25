// v0.19 §v0.19.1/§v0.19.2 — string-upcase, string-downcase, number->string
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym } from '../src/index.js';
import { format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsCall = (name, args, message) => assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

const UP_VALUE = [[['HeLLo W4rld'], 'HELLO W4RLD'], [[''], '']];
for (const [args, expected] of UP_VALUE) {
  test(`casing: string-upcase(${JSON.stringify(args)})`, () => assert.strictEqual(env.get('string-upcase')(args), expected));
}
test('casing: string-upcase idempotence', () => assert.strictEqual(env.get('string-upcase')([env.get('string-upcase')(['HeLLo'])]), 'HELLO'));

const UP_ERRORS = [
  [[], 'builtin: string-upcase expects 1 argument, got 0'],
  [['a', 'b'], 'builtin: string-upcase expects 1 argument, got 2'],
  [[5], 'builtin: string-upcase expects a string, got 5'],
  [[new Sym('foo')], 'builtin: string-upcase expects a string, got foo'],
  [[['a']], 'builtin: string-upcase expects a string, got (a)']
];
for (const [args, message] of UP_ERRORS) {
  test(`casing: string-upcase(${JSON.stringify(args)}) error`, () => throwsCall('string-upcase', args, message));
}

const DOWN_VALUE = [[['HeLLo W4rld'], 'hello w4rld'], [[''], '']];
for (const [args, expected] of DOWN_VALUE) {
  test(`casing: string-downcase(${JSON.stringify(args)})`, () => assert.strictEqual(env.get('string-downcase')(args), expected));
}
test('casing: string-downcase idempotence', () => assert.strictEqual(env.get('string-downcase')([env.get('string-downcase')(['HeLLo'])]), 'hello'));

const DOWN_ERRORS = [
  [[], 'builtin: string-downcase expects 1 argument, got 0'],
  [['a', 'b'], 'builtin: string-downcase expects 1 argument, got 2'],
  [[5], 'builtin: string-downcase expects a string, got 5'],
  [[new Sym('foo')], 'builtin: string-downcase expects a string, got foo'],
  [[['a']], 'builtin: string-downcase expects a string, got (a)']
];
for (const [args, message] of DOWN_ERRORS) {
  test(`casing: string-downcase(${JSON.stringify(args)}) error`, () => throwsCall('string-downcase', args, message));
}

const N2S_VALUE = [[[42], '42'], [[-3.5], '-3.5'], [[0], '0']];
for (const [args, expected] of N2S_VALUE) {
  test(`casing: number->string(${JSON.stringify(args)})`, () => assert.strictEqual(env.get('number->string')(args), expected));
}
test('casing: number->string format parity', () => {
  for (const n of [42, -3.5, 0]) assert.strictEqual(env.get('number->string')([n]), format(n));
});

const N2S_ERRORS = [
  [[], 'builtin: number->string expects 1 argument, got 0'],
  [[1, 2], 'builtin: number->string expects 1 argument, got 2'],
  [['x'], 'builtin: number->string expects a number, got x'],
  [[new Sym('foo')], 'builtin: number->string expects a number, got foo'],
  [[[1]], 'builtin: number->string expects a number, got (1)']
];
for (const [args, message] of N2S_ERRORS) {
  test(`casing: number->string(${JSON.stringify(args)}) error`, () => throwsCall('number->string', args, message));
}

test('casing: display (display (string-upcase (quote "HeLLo W4rld")))', () => {
  const { capture } = run('(display (string-upcase (quote "HeLLo W4rld")))');
  assert.equal(capture, 'HELLO W4RLD\n');
});
test('casing: display (display (string-downcase (quote "HeLLo W4rld")))', () => {
  const { capture } = run('(display (string-downcase (quote "HeLLo W4rld")))');
  assert.equal(capture, 'hello w4rld\n');
});
test('casing: display (display (number->string 42))', () => {
  const { capture } = run('(display (number->string 42))');
  assert.equal(capture, '42\n');
});
test('casing: display (display (number->string -3.5))', () => {
  const { capture } = run('(display (number->string -3.5))');
  assert.equal(capture, '-3.5\n');
});
