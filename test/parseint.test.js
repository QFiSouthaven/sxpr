import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });

const VALUE = [
  ['42', 42], ['-7', -7], ['+3', 3], ['0', 0], ['007', 7], ['-0', 0], ['9007199254740991', 9007199254740991]
];

for (const [arg, expected] of VALUE) {
  test(`parseint: parse-int(${JSON.stringify(arg)})`, () => {
    assert.equal(env.get('parse-int')([arg]), expected);
  });
}

const ERRORS = [
  [[], 'builtin: parse-int expects 1 argument, got 0'],
  [['1', '2'], 'builtin: parse-int expects 1 argument, got 2'],
  [[5], 'builtin: parse-int expects a string, got 5'],
  [[true], 'builtin: parse-int expects a string, got #t'],
  [[[1]], 'builtin: parse-int expects a string, got (1)'],
  [['1.5'], 'builtin: parse-int: invalid integer: 1.5'],
  [['abc'], 'builtin: parse-int: invalid integer: abc'],
  [[''], 'builtin: parse-int: invalid integer: '],
  [[' 12'], 'builtin: parse-int: invalid integer:  12'],
  [['0x10'], 'builtin: parse-int: invalid integer: 0x10'],
  [['+'], 'builtin: parse-int: invalid integer: +'],
  [['-'], 'builtin: parse-int: invalid integer: -'],
  [['1 2'], 'builtin: parse-int: invalid integer: 1 2']
];

for (const [badArgs, message] of ERRORS) {
  test(`parseint: parse-int(${JSON.stringify(badArgs)}) error`, () => {
    assert.throws(() => env.get('parse-int')(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  });
}

const run = (src) => runSource(src, { write: () => {} });

test('parseint: run (parse-int "42")', () => {
  assert.equal(run('(parse-int "42")')[0], 42);
});
test('parseint: run (parse-int "-7")', () => {
  assert.equal(run('(parse-int "-7")')[0], -7);
});
test('parseint: run (parse-int (str 42))', () => {
  assert.equal(run('(parse-int (str 42))')[0], 42);
});
test('parseint: run (display (parse-int "+3"))', () => {
  const out = [];
  const results = runSource('(display (parse-int "+3"))', { write: (s) => out.push(s) });
  assert.equal(out.join(''), '3\n');
  assert.equal(results[0], 3);
});
