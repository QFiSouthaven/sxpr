// v0.43 §v0.43.3 — string-titlecase
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'builtin'); assert.equal(err.message, message); return true; });
const throwsCall = (name, args, message) => assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'builtin'); assert.equal(err.message, message); return true; });

const VALUE = [
  [['hello world'], 'Hello World'],
  [['ABC'], 'Abc'],
  [['hELLO'], 'Hello'],
  [[''], '']
];

for (const [args, expected] of VALUE) {
  test(`titlecase: string-titlecase(${JSON.stringify(args)})`, () => {
    assert.strictEqual(env.get('string-titlecase')(args), expected);
  });
}

const ERRORS = [
  [[], 'builtin: string-titlecase expects 1 argument, got 0'],
  [['a', 'b'], 'builtin: string-titlecase expects 1 argument, got 2'],
  [[5], 'builtin: string-titlecase expects a string, got 5']
];

for (const [args, message] of ERRORS) {
  test(`titlecase: string-titlecase(${JSON.stringify(args)}) error`, () => {
    throwsCall('string-titlecase', args, message);
  });
}

test('titlecase: display (display (string-titlecase "hello world"))', () => {
  const { capture } = run('(display (string-titlecase "hello world"))');
  assert.equal(capture, 'Hello World\n');
});

test('titlecase: display (display (string-titlecase "ABC"))', () => {
  const { capture } = run('(display (string-titlecase "ABC"))');
  assert.equal(capture, 'Abc\n');
});

test('titlecase: display (display (string-titlecase ""))', () => {
  const { capture } = run('(display (string-titlecase ""))');
  assert.equal(capture, '\n');
});

test('titlecase: run (string-titlecase) error', () => {
  throws('(string-titlecase)', 'builtin: string-titlecase expects 1 argument, got 0');
});

test('titlecase: run (string-titlecase "a" "b") error', () => {
  throws('(string-titlecase "a" "b")', 'builtin: string-titlecase expects 1 argument, got 2');
});

test('titlecase: run (string-titlecase 5) error', () => {
  throws('(string-titlecase 5)', 'builtin: string-titlecase expects a string, got 5');
});
