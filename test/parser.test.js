import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAll, parse, Sym, SxprError } from '../src/index.js';

const T = (type, value, line, col) => ({ type, value, line, col });

test('parseAll([]) returns []', () => {
  assert.deepEqual(parseAll([]), []);
});

test('(square 7) parses to [Sym("square"), 7]', () => {
  const tokens = [
    T('lparen', '(', 1, 1),
    T('sym', 'square', 1, 2),
    T('num', 7, 1, 9),
    T('rparen', ')', 1, 10),
  ];
  assert.deepEqual(parseAll(tokens), [[new Sym('square'), 7]]);
});

test('(define (square x) (* x x)) parses to the nested AST', () => {
  const tokens = [
    T('lparen', '(', 1, 1),
    T('sym', 'define', 1, 2),
    T('lparen', '(', 1, 9),
    T('sym', 'square', 1, 10),
    T('sym', 'x', 1, 17),
    T('rparen', ')', 1, 18),
    T('lparen', '(', 1, 20),
    T('sym', '*', 1, 21),
    T('sym', 'x', 1, 23),
    T('sym', 'x', 1, 25),
    T('rparen', ')', 1, 26),
    T('rparen', ')', 1, 27),
  ];
  assert.deepEqual(parseAll(tokens), [[
    new Sym('define'),
    [new Sym('square'), new Sym('x')],
    [new Sym('*'), new Sym('x'), new Sym('x')],
  ]]);
});

test('atom forms parse to their values', () => {
  assert.deepEqual(parseAll([T('num', 42, 1, 1)]), [42]);
  assert.deepEqual(parseAll([T('str', 'hi', 1, 1)]), ['hi']);
  assert.deepEqual(parseAll([T('sym', '#t', 1, 1)]), [true]);
  assert.deepEqual(parseAll([T('sym', '#f', 1, 1)]), [false]);
});

test('(1 2 throws unbalanced parentheses at the open paren position', () => {
  const tokens = [T('lparen', '(', 1, 1), T('num', 1, 1, 2), T('num', 2, 1, 4)];
  assert.throws(
    () => parseAll(tokens),
    (err) =>
      err instanceof SxprError &&
      err.message === 'parse: unbalanced parentheses (line 1, col 1)',
  );
});

test('stray top-level ) throws unexpected )', () => {
  assert.throws(
    () => parseAll([T('rparen', ')', 1, 1)]),
    (err) => err instanceof SxprError && /^parse: unexpected \)/.test(err.message),
  );
});

test('parse(tokens, pos) returns [value, nextPos]', () => {
  assert.deepEqual(parse([T('num', 42, 1, 1)], 0), [42, 1]);
});

test('parse past end of input throws unexpected end of input', () => {
  assert.throws(
    () => parse([], 0),
    (err) => err instanceof SxprError && err.message === 'parse: unexpected end of input',
  );
});
