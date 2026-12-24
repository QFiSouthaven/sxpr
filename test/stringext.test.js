import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => runSource(src, { write: () => {} });

const VALUE = [
  ['string-reverse', ['abc'], 'cba'],
  ['string-reverse', [''], ''],
  ['string-reverse', ['a😀b'], 'b😀a'],
  ['string-trim', ['  hi  '], 'hi'],
  ['string-trim', ['hi'], 'hi'],
  ['string-trim', ['\t\n hi \r\n'], 'hi'],
  ['string-trim', [''], ''],
  ['string-trim', ['   '], ''],
  ['string-split', ['a,b,c', ','], ['a', 'b', 'c']],
  ['string-split', ['a,,b', ','], ['a', '', 'b']],
  ['string-split', ['abc', ','], ['abc']],
  ['string-split', ['', ','], ['']],
  ['string-split', ['a--b--c', '--'], ['a', 'b', 'c']],
  ['string-join', [['a', 'b', 'c'], '-'], 'a-b-c'],
  ['string-join', [[], '-'], ''],
  ['string-join', [['a'], '-'], 'a'],
  ['string-join', [['a b', 'c d'], ', '], 'a b, c d'],
  ['string-indexof', ['hello', 'll'], 2],
  ['string-indexof', ['hello', 'z'], -1],
  ['string-indexof', ['hello', ''], 0],
  ['string-indexof', ['hello', 'hello'], 0],
  ['string-indexof', ['aaa', 'aa'], 0],
  ['string-replace', ['a-b-c', '-', '+'], 'a+b+c'],
  ['string-replace', ['a.b.c', '.', '-'], 'a-b-c'],
  ['string-replace', ['aaa', 'aa', 'b'], 'ba'],
  ['string-replace', ['abc', 'x', 'y'], 'abc'],
  ['string-replace', ['a--', '-', ''], 'a'],
  ['symbol->string', [new Sym('foo')], 'foo'],
  ['symbol->string', [new Sym('abc')], 'abc'],
  ['string->number', ['3.14'], 3.14],
  ['string->number', ['1e3'], 1000],
  ['string->number', ['0x10'], 16],
  ['string->number', [' 42 '], 42],
  ['string->number', ['+5'], 5],
  ['string->number', ['-7'], -7],
  ['string->number', ['1.5e-3'], 0.0015],
  ['string->number', ['Infinity'], Infinity]
];

for (const [name, args, expected] of VALUE) {
  test(`stringext: ${name}(${JSON.stringify(args)})`, () => {
    assert.deepEqual(env.get(name)(args), expected);
  });
}

const ERRORS = [
  ['string-reverse', [], 'builtin: string-reverse expects 1 argument, got 0'],
  ['string-reverse', ['a', 'b'], 'builtin: string-reverse expects 1 argument, got 2'],
  ['string-reverse', [5], 'builtin: string-reverse expects a string, got 5'],
  ['string-reverse', [new Sym('foo')], 'builtin: string-reverse expects a string, got foo'],
  ['string-trim', [], 'builtin: string-trim expects 1 argument, got 0'],
  ['string-trim', ['a', 'b'], 'builtin: string-trim expects 1 argument, got 2'],
  ['string-trim', [5], 'builtin: string-trim expects a string, got 5'],
  ['string-trim', [new Vector(['a'])], 'builtin: string-trim expects a string, got #(a)'],
  ['string-split', [], 'builtin: string-split expects 2 arguments, got 0'],
  ['string-split', ['a'], 'builtin: string-split expects 2 arguments, got 1'],
  ['string-split', ['a', ',', 'x'], 'builtin: string-split expects 2 arguments, got 3'],
  ['string-split', [5, ','], 'builtin: string-split expects a string, got 5'],
  ['string-split', ['a', 5], 'builtin: string-split expects a string, got 5'],
  ['string-split', ['a', ''], 'builtin: string-split: separator must be non-empty'],
  ['string-join', [], 'builtin: string-join expects 2 arguments, got 0'],
  ['string-join', [['a']], 'builtin: string-join expects 2 arguments, got 1'],
  ['string-join', [['a'], '-', 'x'], 'builtin: string-join expects 2 arguments, got 3'],
  ['string-join', [5, '-'], 'builtin: string-join expects a list, got 5'],
  ['string-join', [new Vector(['a']), '-'], 'builtin: string-join expects a list, got #(a)'],
  ['string-join', [['a', 1], '-'], 'builtin: string-join expects strings, got 1'],
  ['string-join', [['a', 'b'], 5], 'builtin: string-join expects a string separator, got 5'],
  ['string-join', [['a', 1], 5], 'builtin: string-join expects strings, got 1'],
  ['string-join', [[], 5], 'builtin: string-join expects a string separator, got 5'],
  ['string-indexof', [], 'builtin: string-indexof expects 2 arguments, got 0'],
  ['string-indexof', ['a'], 'builtin: string-indexof expects 2 arguments, got 1'],
  ['string-indexof', ['a', 'b', 'c'], 'builtin: string-indexof expects 2 arguments, got 3'],
  ['string-indexof', [5, 'a'], 'builtin: string-indexof expects a string, got 5'],
  ['string-indexof', ['a', 5], 'builtin: string-indexof expects a string, got 5'],
  ['string-replace', [], 'builtin: string-replace expects 3 arguments, got 0'],
  ['string-replace', ['a', '-'], 'builtin: string-replace expects 3 arguments, got 2'],
  ['string-replace', ['a', '-', '+', 'x'], 'builtin: string-replace expects 3 arguments, got 4'],
  ['string-replace', [5, '-', '+'], 'builtin: string-replace expects a string, got 5'],
  ['string-replace', ['a', 5, '+'], 'builtin: string-replace expects a string, got 5'],
  ['string-replace', ['a', '-', 5], 'builtin: string-replace expects a string, got 5'],
  ['string-replace', ['a', '', '+'], 'builtin: string-replace: search must be non-empty'],
  ['symbol->string', [], 'builtin: symbol->string expects 1 argument, got 0'],
  ['symbol->string', [new Sym('a'), new Sym('b')], 'builtin: symbol->string expects 1 argument, got 2'],
  ['symbol->string', ['abc'], 'builtin: symbol->string expects a symbol, got abc'],
  ['symbol->string', [5], 'builtin: symbol->string expects a symbol, got 5'],
  ['string->number', [], 'builtin: string->number expects 1 argument, got 0'],
  ['string->number', ['1', '2'], 'builtin: string->number expects 1 argument, got 2'],
  ['string->number', [5], 'builtin: string->number expects a string, got 5'],
  ['string->number', [''], 'builtin: string->number: not a number: '],
  ['string->number', ['   '], 'builtin: string->number: not a number:    '],
  ['string->number', ['abc'], 'builtin: string->number: not a number: abc'],
  ['string->number', ['12abc'], 'builtin: string->number: not a number: 12abc'],
  ['string->number', [' abc '], 'builtin: string->number: not a number:  abc ']
];

for (const [name, badArgs, message] of ERRORS) {
  test(`stringext: ${name}(${JSON.stringify(badArgs)}) error`, () => {
    assert.throws(() => env.get(name)(badArgs), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  });
}

const RUN_TESTS = [
  ['(string-reverse "abc")', 'cba'],
  ['(string-trim "  hi  ")', 'hi'],
  ['(string-split "a,b,c" ",")', ['a', 'b', 'c']],
  ['(string-join (quote (a b c)) "-")', 'a-b-c'],
  ['(string-join (quote ()) "-")', ''],
  ['(string-indexof "hello" "ll")', 2],
  ['(string-indexof "hello" "z")', -1],
  ['(string-replace "a-b-c" "-" "+")', 'a+b+c'],
  ['(symbol->string (quote foo))', 'foo'],
  ['(string->number "3.14")', 3.14],
  ['(string->number "1e3")', 1000],
  ['(string->number (number->string 42))', 42]
];

for (const [src, expected] of RUN_TESTS) {
  test(`stringext: run ${src}`, () => {
    if (Array.isArray(expected)) {
      assert.deepEqual(run(src)[0], expected);
    } else {
      assert.equal(run(src)[0], expected);
    }
  });
}
