import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError, Sym } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

const NUM2STR = [['(number->string 42)', '42'], ['(number->string -7)', '-7'], ['(number->string 3.5)', '3.5']];
for (const [src, expected] of NUM2STR) {
  test(`number->string: ${src}`, () => {
    assert.equal(run(src).results[0], expected);
  });
}

test('string->symbol: display', () => {
  const { results, capture } = run('(display (string->symbol "foo"))');
  assert.ok(results[0] instanceof Sym);
  assert.equal(results[0].name, 'foo');
  assert.equal(capture, 'foo\n');
});

test('string->symbol: two same-name results are deepEqual but distinct instances', () => {
  const r = run('(define a (string->symbol "foo"))\n(define b (string->symbol "foo"))');
  assert.deepEqual(r.results[0], r.results[1]);
  assert.notEqual(r.results[0], r.results[1]);
});

test('number->string: arity errors', () => {
  throws('(number->string)', 'builtin: number->string expects 1 argument, got 0');
  throws('(number->string 1 2)', 'builtin: number->string expects 1 argument, got 2');
});

test('number->string: type errors', () => {
  throws('(number->string "x")', 'builtin: number->string expects a number, got x');
  throws('(number->string #t)', 'builtin: number->string expects a number, got #t');
  throws('(number->string (quote (1)))', 'builtin: number->string expects a number, got (1)');
});

test('string->symbol: arity errors', () => {
  throws('(string->symbol)', 'builtin: string->symbol expects 1 argument, got 0');
  throws('(string->symbol "a" "b")', 'builtin: string->symbol expects 1 argument, got 2');
});

test('string->symbol: type errors', () => {
  throws('(string->symbol 5)', 'builtin: string->symbol expects a string, got 5');
  throws('(string->symbol #t)', 'builtin: string->symbol expects a string, got #t');
  throws('(string->symbol (quote (1)))', 'builtin: string->symbol expects a string, got (1)');
});
