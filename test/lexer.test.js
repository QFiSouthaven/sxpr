import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, TOKEN, SxprError } from '../src/index.js';

test('full expression', () => {
  const src = '(define (square x) (* x x))';
  const expected = [
    { type: TOKEN.LPAREN, value: '(', line: 1, col: 1 },
    { type: TOKEN.SYM, value: 'define', line: 1, col: 2 },
    { type: TOKEN.LPAREN, value: '(', line: 1, col: 9 },
    { type: TOKEN.SYM, value: 'square', line: 1, col: 10 },
    { type: TOKEN.SYM, value: 'x', line: 1, col: 17 },
    { type: TOKEN.RPAREN, value: ')', line: 1, col: 18 },
    { type: TOKEN.LPAREN, value: '(', line: 1, col: 20 },
    { type: TOKEN.SYM, value: '*', line: 1, col: 21 },
    { type: TOKEN.SYM, value: 'x', line: 1, col: 23 },
    { type: TOKEN.SYM, value: 'x', line: 1, col: 25 },
    { type: TOKEN.RPAREN, value: ')', line: 1, col: 26 },
    { type: TOKEN.RPAREN, value: ')', line: 1, col: 27 }
  ];
  assert.deepStrictEqual(tokenize(src), expected);
});

test('integer', () => {
  assert.deepStrictEqual(tokenize('42'), [{ type: TOKEN.NUM, value: 42, line: 1, col: 1 }]);
});

test('float', () => {
  assert.deepStrictEqual(tokenize('-3.5'), [{ type: TOKEN.NUM, value: -3.5, line: 1, col: 1 }]);
});

test('string', () => {
  assert.deepStrictEqual(tokenize('"hi"'), [{ type: TOKEN.STR, value: 'hi', line: 1, col: 1 }]);
});

test('string escape newline', () => {
  assert.deepStrictEqual(tokenize('"a\\nb"'), [{ type: TOKEN.STR, value: 'a\nb', line: 1, col: 1 }]);
});

test('invalid escape', () => {
  assert.throws(() => tokenize('"a\\x"'), (err) => {
    assert.ok(err instanceof SxprError);
    assert.strictEqual(err.phase, 'lex');
    assert.ok(err.message.includes('invalid escape sequence'));
    return true;
  });
});

test('comment', () => {
  assert.deepStrictEqual(tokenize('; comment'), []);
});

test('booleans', () => {
  assert.deepStrictEqual(tokenize('#t'), [{ type: TOKEN.SYM, value: '#t', line: 1, col: 1 }]);
  assert.deepStrictEqual(tokenize('#f'), [{ type: TOKEN.SYM, value: '#f', line: 1, col: 1 }]);
});

test('unterminated string', () => {
  assert.throws(() => tokenize('"abc'), (err) => {
    assert.ok(err instanceof SxprError);
    assert.strictEqual(err.phase, 'lex');
    assert.strictEqual(err.line, 1);
    assert.strictEqual(err.col, 1);
    return true;
  });
});

test('multi-line', () => {
  const src = '(define x\n 42)';
  const expected = [
    { type: TOKEN.LPAREN, value: '(', line: 1, col: 1 },
    { type: TOKEN.SYM, value: 'define', line: 1, col: 2 },
    { type: TOKEN.SYM, value: 'x', line: 1, col: 9 },
    { type: TOKEN.NUM, value: 42, line: 2, col: 2 },
    { type: TOKEN.RPAREN, value: ')', line: 2, col: 4 }
  ];
  assert.deepStrictEqual(tokenize(src), expected);
});
