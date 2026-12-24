import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError, Sym, format, tokenize, parseAll, installGlobals, evaluate } from '../src/index.js';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message) =>
  assert.throws(() => run(src), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, message);
    return true;
  });

test('lexer: backtick and comma prefix tokens', () => {
  assert.deepEqual(tokenize('`x'), [
    { type: 'backtick', value: '`', line: 1, col: 1 },
    { type: 'sym', value: 'x', line: 1, col: 2 },
  ]);
  assert.deepEqual(tokenize(',5'), [
    { type: 'comma', value: ',', line: 1, col: 1 },
    { type: 'num', value: 5, line: 1, col: 2 },
  ]);
  assert.deepEqual(tokenize('a,b'), [
    { type: 'sym', value: 'a', line: 1, col: 1 },
    { type: 'comma', value: ',', line: 1, col: 2 },
    { type: 'sym', value: 'b', line: 1, col: 3 },
  ]);
  // backtick check precedes the number rule
  assert.deepEqual(tokenize('`42'), [
    { type: 'backtick', value: '`', line: 1, col: 1 },
    { type: 'num', value: 42, line: 1, col: 2 },
  ]);
});

test('lexer: v0.1 token sequence regression', () => {
  // Canonical v0.1 capture (test/lexer.test.js): 12 tokens — the v0.4 spec's
  // "11-token" wording in §6.1 was transcribed for `(* x)`; the source string
  // here is `(* x x)`, whose second `x` sits at col 23 and rparens at 26/27.
  assert.deepEqual(tokenize('(define (square x) (* x x))'), [
    { type: 'lparen', value: '(', line: 1, col: 1 },
    { type: 'sym', value: 'define', line: 1, col: 2 },
    { type: 'lparen', value: '(', line: 1, col: 9 },
    { type: 'sym', value: 'square', line: 1, col: 10 },
    { type: 'sym', value: 'x', line: 1, col: 17 },
    { type: 'rparen', value: ')', line: 1, col: 18 },
    { type: 'lparen', value: '(', line: 1, col: 20 },
    { type: 'sym', value: '*', line: 1, col: 21 },
    { type: 'sym', value: 'x', line: 1, col: 23 },
    { type: 'sym', value: 'x', line: 1, col: 25 },
    { type: 'rparen', value: ')', line: 1, col: 26 },
    { type: 'rparen', value: ')', line: 1, col: 27 },
  ]);
});

test('parser: backtick wraps the next datum in quasiquote', () => {
  assert.deepEqual(parseAll(tokenize('`(1 2 3)')), [[new Sym('quasiquote'), [1, 2, 3]]]);
  assert.deepEqual(parseAll(tokenize('`(+ 1 ,x)')), [
    [new Sym('quasiquote'), [new Sym('+'), 1, [new Sym('unquote'), new Sym('x')]]],
  ]);
  assert.deepEqual(parseAll(tokenize('(a `b)')), [
    [new Sym('a'), [new Sym('quasiquote'), new Sym('b')]],
  ]);
});

test('parser: comma wraps the next datum in unquote', () => {
  assert.deepEqual(parseAll(tokenize(',5')), [[new Sym('unquote'), 5]]);
});

test('parser: prefix token at end of input', () => {
  throws('`', 'parse: unexpected end of input');
  throws(',', 'parse: unexpected end of input');
});

test('eval: template self-evaluation', () => {
  const a = run('`(1 2 3)');
  assert.deepEqual(a.results[0], [1, 2, 3]);
  const b = run('(define x 7)\n`x');
  assert.deepEqual(b.results[1], new Sym('x')); // symbol self-evaluates, NOT looked up
});

test('eval: quasiquote rebuilds a NEW array', () => {
  const v = parseAll(tokenize('`(1 2 3)'))[0];
  const r = evaluate(v, installGlobals({ write: () => {} }));
  assert.notEqual(r, v[1]);
  assert.deepEqual(r, v[1]);
});

test('eval: unquote at one level', () => {
  assert.deepEqual(run('(define x 7)\n`(+ 1 ,x)').results[1], [new Sym('+'), 1, 7]);
  assert.deepEqual(run('(let ((x 7)) `(+ 1 ,x))').results[0], [new Sym('+'), 1, 7]);
});

test('eval: nested quasiquote/unquote', () => {
  // inner quasiquote rebuilt with its unquote resolved
  assert.deepEqual(run('(define x 7)\n`(a `(b ,x))').results[1], [
    new Sym('a'),
    [new Sym('quasiquote'), [new Sym('b'), 7]],
  ]);
  // unquote binds to the nearest enclosing quasiquote — the outer one consumes the inner as its expression.
  // SPEC §v0.4.3 pins `(a ,`b) → [a, b]: the inner quasiquote `` `x `` resolves to the SYMBOL x
  // (atoms self-evaluate, symbols are not looked up), not to x's value 7.
  assert.deepEqual(run('(define x 7)\n`(a ,`x)').results[1], [new Sym('a'), new Sym('x')]);
});

test('eval: unquote outside of quasiquote', () => {
  throws('(unquote 5)', 'eval: unquote outside of quasiquote');
  throws('(unquote)', 'eval: unquote outside of quasiquote');
});

test('eval: quasiquote arity', () => {
  throws('(quasiquote)', 'eval: quasiquote expects exactly one datum, got 0');
});

test('macro with quasiquote body (flagship)', () => {
  assert.equal(run('(macro twice (x) `(* 2 ,x))\n(twice 21)').results[1], 42);
  assert.equal(run('(macro twice (x) `(* 2 ,x))\n(display (twice 21))').capture, '42\n');
  const m = run('(macro inc (x) `(+ 1 ,x))\n(display (inc 4))');
  assert.equal(m.results[1], 5);
  assert.equal(m.capture, '5\n');
});
