import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, SxprError } from '../src/index.js';

const out = [];
const env = installGlobals({ write: (s) => { out.push(s); } });
const capture = () => out.join('');

// [name, args, expected] — every non-display builtin called directly (SPEC §3.10)
const OK = [
  ['+', [1, 2, 3], 6],
  ['-', [10, 4], 6],
  ['-', [10], -10],
  ['*', [2, 3, 4], 24],
  ['/', [10, 4], 2.5],
  ['/', [8], 0.125],
  ['=', [3, 3], true],
  ['=', [3, 4], false],
  ['<', [2, 3], true],
  ['<', [3, 2], false],
  ['>', [2, 3], false],
  ['>', [3, 2], true],
  ['<=', [3, 3], true],
  ['<=', [4, 3], false],
  ['>=', [4, 3], true],
  ['>=', [3, 4], false],
  ['not', [false], true],
  ['not', [0], false],
  ['not', [true], false],
  ['cons', [1, [2, 3]], [1, 2, 3]],
  ['cons', [1, []], [1]],
  ['car', [[7, 8]], 7],
  ['cdr', [[7, 8]], [8]],
  ['list', [1, 2], [1, 2]],
  ['list', [], []],
  ['null?', [[]], true],
  ['null?', [1], false],
  ['str', [42], '42'],
  ['str', [true], '#t'],
  ['str', [[1, 2]], '(1 2)'],
  ['str', ['hi'], 'hi'],
];

// [args, expectedReturn, expectedCapture] — display writes through the injectable sink
const DISPLAY = [
  [[42], 42, '42\n'],
  [['hi'], 'hi', 'hi\n'],
  [[[1, 2]], [1, 2], '(1 2)\n'],
];

// [name, badArgs, expectedMessage] — every §3.10 arity/type error string, verbatim
const ERRORS = [
  ['+', [], 'eval: + expects at least 1 argument, got 0'],
  ['-', [], 'eval: - expects at least 1 argument, got 0'],
  ['*', [], 'eval: * expects at least 1 argument, got 0'],
  ['/', [], 'eval: / expects at least 1 argument, got 0'],
  ['+', ['x'], 'eval: + expects a number, got x'],
  ['-', ['x'], 'eval: - expects a number, got x'],
  ['*', ['x'], 'eval: * expects a number, got x'],
  ['/', ['x'], 'eval: / expects a number, got x'],
  ['=', [1], 'eval: = expects 2 arguments, got 1'],
  ['=', [1, 2, 3], 'eval: = expects 2 arguments, got 3'],
  ['=', [1, 'x'], 'eval: = expects a number, got x'],
  ['<', [1], 'eval: < expects 2 arguments, got 1'],
  ['<', [1, 'x'], 'eval: < expects a number, got x'],
  ['>', [1], 'eval: > expects 2 arguments, got 1'],
  ['>', ['x', 1], 'eval: > expects a number, got x'],
  ['<=', [1], 'eval: <= expects 2 arguments, got 1'],
  ['<=', [1, 'x'], 'eval: <= expects a number, got x'],
  ['>=', [1], 'eval: >= expects 2 arguments, got 1'],
  ['>=', [1, 'x'], 'eval: >= expects a number, got x'],
  ['not', [], 'eval: not expects 1 argument, got 0'],
  ['not', [1, 2], 'eval: not expects 1 argument, got 2'],
  ['cons', [1], 'eval: cons expects 2 arguments, got 1'],
  ['cons', [1, [2]], 'eval: cons expects a list as its second argument, got 1'],
  ['cons', [1, 2], 'eval: cons expects a list as its second argument, got 2'],
  ['car', [], 'eval: car: empty list'],
  ['car', [1, [2]], 'eval: car expects 1 argument, got 2'],
  ['car', [1], 'eval: car expects a list, got 1'],
  ['cdr', [], 'eval: cdr: empty list'],
  ['cdr', [1, [2]], 'eval: cdr expects 1 argument, got 2'],
  ['cdr', [1], 'eval: cdr expects a list, got 1'],
  ['null?', [], 'eval: null? expects 1 argument, got 0'],
  ['null?', [1, 2], 'eval: null? expects 1 argument, got 2'],
  ['display', [], 'eval: display expects 1 argument, got 0'],
  ['display', [1, 2], 'eval: display expects 1 argument, got 2'],
  ['str', [], 'eval: str expects 1 argument, got 0'],
  ['str', [1, 2], 'eval: str expects 1 argument, got 2'],
];

for (const [name, args, expected] of OK) {
  test(`builtins: ${name}(${JSON.stringify(args)})`, () => {
    assert.deepEqual(env.get(name)(args), expected);
  });
}

for (const [args, expectedReturn, expectedCapture] of DISPLAY) {
  test(`builtins: display(${JSON.stringify(args)})`, () => {
    const before = capture();
    const result = env.get('display')(args);
    assert.deepEqual(result, expectedReturn);
    assert.equal(capture(), before + expectedCapture);
  });
}

for (const [name, badArgs, message] of ERRORS) {
  test(`builtins: ${name}(${JSON.stringify(badArgs)}) error`, () => {
    assert.throws(() => env.get(name)(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, message);
      return true;
    });
  });
}
