import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });

const VALUE = [
  ['min', [3, 1, 2], 1], ['min', [7], 7], ['min', [-1, -2], -2], ['min', [0.5, 0.25], 0.25],
  ['max', [3, 1, 2], 3], ['max', [7], 7], ['max', [-1, -2], -1], ['max', [0.5, 0.25], 0.5],
  ['mod', [7, 2], 1], ['mod', [-7, 2], -1], ['mod', [7, -2], 1], ['mod', [6, 3], 0],
  ['abs', [-5], 5], ['abs', [5], 5], ['abs', [0], 0], ['abs', [-3.5], 3.5]
];

for (const [name, args, expected] of VALUE) {
  test(`numlib: ${name}(${JSON.stringify(args)})`, () => {
    assert.deepEqual(env.get(name)(args), expected);
  });
}

test('numlib: mod([7, 0]) is NaN', () => {
  assert.ok(Number.isNaN(env.get('mod')([7, 0])));
});

const ERRORS = [
  ['min', [], 'builtin: min expects at least 1 argument, got 0'],
  ['min', ['x'], 'builtin: min expects numbers, got "x"'],
  ['min', [1, 'x'], 'builtin: min expects numbers, got "x"'],
  ['min', [1, true], 'builtin: min expects numbers, got #t'],
  ['max', [], 'builtin: max expects at least 1 argument, got 0'],
  ['max', ['x'], 'builtin: max expects numbers, got "x"'],
  ['max', [1, [2]], 'builtin: max expects numbers, got (2)'],
  ['mod', [1], 'builtin: mod expects 2 arguments, got 1'],
  ['mod', [1, 2, 3], 'builtin: mod expects 2 arguments, got 3'],
  ['mod', ['a', 2], 'builtin: mod expects numbers, got "a"'],
  ['mod', [1, 'b'], 'builtin: mod expects numbers, got "b"'],
  ['abs', [], 'builtin: abs expects 1 argument, got 0'],
  ['abs', [1, 2], 'builtin: abs expects 1 argument, got 2'],
  ['abs', ['z'], 'builtin: abs expects numbers, got "z"']
];

for (const [name, badArgs, message] of ERRORS) {
  test(`numlib: ${name}(${JSON.stringify(badArgs)}) error`, () => {
    assert.throws(() => env.get(name)(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  });
}

const run = (src) => runSource(src, { write: () => {} });

test('numlib: run (min 3 1 2)', () => {
  assert.equal(run('(min 3 1 2)')[0], 1);
});
test('numlib: run (max 3 1 2)', () => {
  assert.equal(run('(max 3 1 2)')[0], 3);
});
test('numlib: run (mod -7 2)', () => {
  assert.equal(run('(mod -7 2)')[0], -1);
});
test('numlib: run (abs -5)', () => {
  assert.equal(run('(abs -5)')[0], 5);
});