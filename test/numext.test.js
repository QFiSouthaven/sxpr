import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });

const VALUE = [
  ['floor', [3.7], 3],
  ['floor', [-3.2], -4],
  ['floor', [5], 5],
  ['ceil', [3.2], 4],
  ['ceil', [-3.7], -3],
  ['ceil', [5], 5],
  ['round', [3.5], 4],
  ['round', [-3.5], -3],
  ['round', [3.4], 3],
  ['round', [-3.6], -4],
  ['sqrt', [9], 3],
  ['sqrt', [0], 0],
  ['sqrt', [2], Math.sqrt(2)],
  ['expt', [2, 10], 1024],
  ['expt', [2, -1], 0.5],
  ['expt', [0, 0], 1],
  ['expt', [3, 3], 27],
  ['even?', [4], true],
  ['even?', [-4], true],
  ['even?', [0], true],
  ['even?', [7], false],
  ['odd?', [7], true],
  ['odd?', [-3], true],
  ['odd?', [0], false],
  ['odd?', [4], false],
  ['zero?', [0], true],
  ['zero?', [1], false],
  ['zero?', [-0], true],
  ['positive?', [0], false],
  ['positive?', [3], true],
  ['positive?', [-3], false],
  ['negative?', [0], false],
  ['negative?', [-3], true],
  ['negative?', [3], false]
];

for (const [name, args, expected] of VALUE) {
  test(`numext: ${name}(${JSON.stringify(args)})`, () => {
    assert.deepEqual(env.get(name)(args), expected);
  });
}

const ERRORS = [
  ['floor', [], 'builtin: floor expects 1 argument, got 0'],
  ['floor', [1, 2], 'builtin: floor expects 1 argument, got 2'],
  ['ceil', [], 'builtin: ceil expects 1 argument, got 0'],
  ['ceil', [1, 2], 'builtin: ceil expects 1 argument, got 2'],
  ['round', [], 'builtin: round expects 1 argument, got 0'],
  ['round', [1, 2], 'builtin: round expects 1 argument, got 2'],
  ['sqrt', [], 'builtin: sqrt expects 1 argument, got 0'],
  ['sqrt', [1, 2], 'builtin: sqrt expects 1 argument, got 2'],
  ['even?', [], 'builtin: even? expects 1 argument, got 0'],
  ['even?', [1, 2], 'builtin: even? expects 1 argument, got 2'],
  ['odd?', [], 'builtin: odd? expects 1 argument, got 0'],
  ['odd?', [1, 2], 'builtin: odd? expects 1 argument, got 2'],
  ['zero?', [], 'builtin: zero? expects 1 argument, got 0'],
  ['zero?', [1, 2], 'builtin: zero? expects 1 argument, got 2'],
  ['positive?', [], 'builtin: positive? expects 1 argument, got 0'],
  ['positive?', [1, 2], 'builtin: positive? expects 1 argument, got 2'],
  ['negative?', [], 'builtin: negative? expects 1 argument, got 0'],
  ['negative?', [1, 2], 'builtin: negative? expects 1 argument, got 2'],
  ['expt', [1], 'builtin: expt expects 2 arguments, got 1'],
  ['expt', [1, 2, 3], 'builtin: expt expects 2 arguments, got 3'],
  ['floor', ['x'], 'builtin: floor expects a number, got x'],
  ['ceil', ['x'], 'builtin: ceil expects a number, got x'],
  ['round', ['x'], 'builtin: round expects a number, got x'],
  ['sqrt', ['x'], 'builtin: sqrt expects a number, got x'],
  ['zero?', ['x'], 'builtin: zero? expects a number, got x'],
  ['positive?', ['x'], 'builtin: positive? expects a number, got x'],
  ['negative?', ['x'], 'builtin: negative? expects a number, got x'],
  ['even?', [1.5], 'builtin: even? expects an integer, got 1.5'],
  ['even?', ['x'], 'builtin: even? expects an integer, got x'],
  ['odd?', [1.5], 'builtin: odd? expects an integer, got 1.5'],
  ['odd?', ['x'], 'builtin: odd? expects an integer, got x'],
  ['sqrt', [-9], 'builtin: sqrt: domain error: -9'],
  ['sqrt', [-0.5], 'builtin: sqrt: domain error: -0.5'],
  ['expt', ['a', 2], 'builtin: expt expects a number, got a'],
  ['expt', [2, 'b'], 'builtin: expt expects a number, got b']
];

for (const [name, badArgs, message] of ERRORS) {
  test(`numext: ${name}(${JSON.stringify(badArgs)}) error`, () => {
    assert.throws(() => env.get(name)(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  });
}

const run = (src) => runSource(src, { write: () => {} });

const RUN_TESTS = [
  ['(floor 3.7)', 3],
  ['(round -3.5)', -3],
  ['(sqrt 9)', 3],
  ['(expt 2 10)', 1024],
  ['(even? -4)', true],
  ['(odd? -3)', true],
  ['(zero? 0)', true],
  ['(positive? -3)', false],
  ['(negative? -3)', true]
];

for (const [src, expected] of RUN_TESTS) {
  test(`numext: run ${src}`, () => {
    assert.equal(run(src)[0], expected);
  });
}
