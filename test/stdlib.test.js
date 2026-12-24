// test/stdlib.test.js — Sxpr v0.2 string + list stdlib tests (SPEC.md §v0.2.6–§v0.2.7)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';

const out = [];
const env = installGlobals({ write: (s) => { out.push(s); } });
const capture = () => out.join('');
const sq = runSource('(define (sq x) (* x x))')[0];
const sq2 = runSource('(define (sq2 x y) x)')[0];
const gt2 = runSource('(define (gt2 x) (> x 2))')[0];

void capture;

const OK = [
  ['strlen', ['hello'], 5],
  ['strlen', [''], 0],
  ['strlen', ['a\nb'], 3],
  ['str-append', [], ''],
  ['str-append', ['a'], 'a'],
  ['str-append', ['a', 'b'], 'ab'],
  ['str-append', ['a', 'b', 'c', 'd'], 'abcd'],
  ['str-ref', ['hello', 0], 'h'],
  ['str-ref', ['hello', 4], 'o'],
  ['str-ref', ['abc', 2], 'c'],
  ['str-substr', ['hello', 1, 4], 'ell'],
  ['str-substr', ['hello', 0, 5], 'hello'],
  ['str-substr', ['hello', 3, 99], 'lo'],
  ['str-substr', ['hello', 2, 2], ''],
  ['str-substr', ['hello', 1, 0], ''],
  ['str-substr', ['hello', 5, 5], ''],
  ['str-upcase', ['MiXeD'], 'MIXED'],
  ['str-upcase', [''], ''],
  ['str-upcase', ['café'], 'CAFÉ'],
  ['str-downcase', ['MiXeD'], 'mixed'],
  ['str-downcase', [''], ''],
  ['length', [[1, 2, 3]], 3],
  ['length', [[]], 0],
  ['length', [['a']], 1],
  ['list-ref', [[1, 2, 3], 1], 2],
  ['list-ref', [['a', 'b'], 0], 'a'],
  ['list-ref', [[1, 2, 3], 2], 3],
  ['reverse', [[1, 2, 3]], [3, 2, 1]],
  ['reverse', [[]], []],
  ['map', [env.get('str'), [1, 2, 3]], ['1', '2', '3']],
  ['map', [sq, [1, 2, 3]], [1, 4, 9]],
  ['map', [sq, []], []],
  ['filter', [env.get('not'), [true, false, true]], [false]],
  ['filter', [gt2, [1, 2, 3, 4]], [3, 4]],
  ['filter', [env.get('not'), []], []],
  ['fold', [env.get('+'), 0, [1, 2, 3, 4]], 10],
  ['fold', [env.get('cons'), [], [1, 2, 3]], [3, 2, 1]],
  ['fold', [env.get('+'), 0, []], 0],
  ['fold', [env.get('+'), 7, []], 7],
];

const ERRORS = [
  ['strlen', [], 'builtin: strlen expects 1 argument, got 0'],
  ['strlen', ['a', 'b'], 'builtin: strlen expects 1 argument, got 2'],
  ['strlen', [42], 'builtin: strlen expects a string, got 42'],
  ['strlen', [true], 'builtin: strlen expects a string, got #t'],
  ['str-append', [42], 'builtin: str-append expects a string, got 42'],
  ['str-append', ['a', true], 'builtin: str-append expects a string, got #t'],
  ['str-append', ['a', [1]], 'builtin: str-append expects a string, got (1)'],
  ['str-ref', ['ab'], 'builtin: str-ref expects 2 arguments, got 1'],
  ['str-ref', [42, 0], 'builtin: str-ref expects a string as its first argument, got 42'],
  ['str-ref', ['ab', 'x'], 'builtin: str-ref expects a number as its second argument, got x'],
  ['str-ref', ['ab', 5], 'builtin: str-ref: index 5 out of range for string of length 2'],
  ['str-ref', ['ab', -1], 'builtin: str-ref: index -1 out of range for string of length 2'],
  ['str-ref', ['ab', 1.5], 'builtin: str-ref: index 1.5 out of range for string of length 2'],
  ['str-substr', ['ab'], 'builtin: str-substr expects 2 arguments, got 1'],
  ['str-substr', [42, 0, 1], 'builtin: str-substr expects a string as its first argument, got 42'],
  ['str-substr', ['ab', 'x', 1], 'builtin: str-substr expects a number as its second argument, got x'],
  ['str-substr', ['ab', 0, 'x'], 'builtin: str-substr expects a number as its third argument, got x'],
  ['str-substr', ['ab', 5, 6], 'builtin: str-substr: from 5 out of range for string of length 2'],
  ['str-substr', ['ab', -1, 1], 'builtin: str-substr: from -1 out of range for string of length 2'],
  ['str-substr', ['ab', 0, 1.5], 'builtin: str-substr: to must be an integer, got 1.5'],
  ['str-upcase', [], 'builtin: str-upcase expects 1 argument, got 0'],
  ['str-upcase', [42], 'builtin: str-upcase expects a string, got 42'],
  ['str-downcase', [], 'builtin: str-downcase expects 1 argument, got 0'],
  ['str-downcase', [true], 'builtin: str-downcase expects a string, got #t'],
  ['length', [], 'builtin: length expects 1 argument, got 0'],
  ['length', [[1], [2]], 'builtin: length expects 1 argument, got 2'],
  ['length', ['abc'], 'builtin: length expects a list, got abc'],
  ['list-ref', [[1]], 'builtin: list-ref expects 2 arguments, got 1'],
  ['list-ref', [42, 0], 'builtin: list-ref expects a list as its first argument, got 42'],
  ['list-ref', [[1], 'x'], 'builtin: list-ref expects a number as its second argument, got x'],
  ['list-ref', [[1], 1], 'builtin: list-ref: index 1 out of range for list of length 1'],
  ['list-ref', [[], 0], 'builtin: list-ref: index 0 out of range for list of length 0'],
  ['reverse', [], 'builtin: reverse expects 1 argument, got 0'],
  ['reverse', [42], 'builtin: reverse expects a list, got 42'],
  ['map', [env.get('str')], 'builtin: map expects 2 arguments, got 1'],
  ['map', [42, [1]], 'builtin: map expects a function as its first argument, got 42'],
  ['map', [true, [1]], 'builtin: map expects a function as its first argument, got #t'],
  ['map', [env.get('str'), 42], 'builtin: map expects a list as its second argument, got 42'],
  ['map', [sq2, [1]], 'eval: closure expects 2 argument(s), got 1'],
  ['filter', [env.get('not')], 'builtin: filter expects 2 arguments, got 1'],
  ['filter', [42, [1]], 'builtin: filter expects a function as its first argument, got 42'],
  ['filter', [env.get('not'), 42], 'builtin: filter expects a list as its second argument, got 42'],
  ['fold', [env.get('+'), 0], 'builtin: fold expects 3 arguments, got 2'],
  ['fold', [42, 0, [1]], 'builtin: fold expects a function as its first argument, got 42'],
  ['fold', [env.get('+'), 0, 42], 'builtin: fold expects a list as its third argument, got 42'],
  ['fold', [sq, 0, [1]], 'eval: closure expects 1 argument(s), got 2'],
];

for (const [name, args, expected] of OK) {
  test(`ok ${name}`, () => {
    assert.deepEqual(env.get(name)(args), expected);
  });
}

for (const [name, badArgs, message] of ERRORS) {
  test(`err ${name}`, () => {
    assert.throws(() => env.get(name)(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, message);
      return true;
    });
  });
}

test('reverse does not mutate its input', () => {
  const l = [1, 2, 3];
  env.get('reverse')([l]);
  assert.deepEqual(l, [1, 2, 3]);
});
