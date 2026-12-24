import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, evaluate, Environment, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => { let err = null; try { run(src); } catch (e) { err = e; } assert.ok(err instanceof SxprError, `expected SxprError for ${src}`); assert.equal(err.message, message); };

test('error: (error "boom") raises phase user', () => {
  let err = null;
  try { run('(error "boom")'); } catch (e) { err = e; }
  assert.ok(err instanceof SxprError);
  assert.equal(err.phase, 'user');
  assert.equal(err.message, 'user: boom');
});

const ERROR_TABLE = [
  [[], 'builtin: error expects 1 argument, got 0'],
  [['a', 'b'], 'builtin: error expects 1 argument, got 2'],
  [[5], 'builtin: error expects a string, got 5'],
  [[true], 'builtin: error expects a string, got #t'],
  [[[1]], 'builtin: error expects a string, got (1)']
];

test('error: arity/type table', () => {
  for (const [args, message] of ERROR_TABLE) {
    assert.throws(() => env.get('error')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
});

test('try: success passthrough', () => {
  assert.equal(run('(try (+ 1 2))').results[0], 3);
  assert.equal(run('(try "hi")').results[0], 'hi');
  assert.deepEqual(run('(try (list 1 2))').results[0], [1, 2]);
  assert.equal(run('(try 42)').results[0], 42);
  assert.deepEqual(run('(try (define z 9))\nz').results, [9, 9]);
});

test('try: catches the error builtin (user: prefix stripped)', () => {
  assert.equal(run('(try (error "boom"))').results[0], 'boom');
});

test('try: catches a builtin error', () => {
  assert.equal(run('(try (parse-int "1.5"))').results[0], 'builtin: parse-int: invalid integer: 1.5');
  assert.equal(run('(try (parse-int 5))').results[0], 'builtin: parse-int expects a string, got 5');
});

test('try: arity error', () => {
  throws('(try)', 'eval: try expects exactly 1 argument, got 0');
  throws('(try 1 2)', 'eval: try expects exactly 1 argument, got 2');
});

test('try: catches an error raised inside a function body', () => {
  assert.equal(run('(define (guarded x) (try (if (> x 0) (str x) (error "neg"))))\n(guarded 5)').results[1], '5');
  assert.equal(run('(define (guarded x) (try (if (> x 0) (str x) (error "neg"))))\n(guarded -1)').results[1], 'neg');
  assert.equal(run('(define (bad) (bogus))\n(try (bad))').results[1], 'eval: unbound symbol: bogus');
});

test('try: catches eval-phase errors', () => {
  assert.equal(run('(try (bogus 1))').results[0], 'eval: unbound symbol: bogus');
  assert.equal(run('(try (unquote 5))').results[0], 'eval: unquote outside of quasiquote');
  assert.equal(run('(try (set! nope 1))').results[0], 'eval: set!: unbound symbol: nope');
});

test('try: catches a macro-phase error', () => {
  assert.equal(run('(macro loop (x) (loop x))\n(try (loop 1))').results[1], 'macro: macro expansion limit exceeded');
});

test('try: catches an apply error', () => {
  assert.equal(run('(try (apply 5 (list)))').results[0], 'eval: apply expects a function, got 5');
});

test('try: normalizes a native JS error', () => {
  const custom = new Environment(null);
  custom.define('jsboom', () => { throw new Error('js boom'); });
  assert.equal(evaluate([new Sym('try'), [new Sym('jsboom')]], custom), 'js boom');
});

test('try: nested try', () => {
  assert.equal(run('(try (try (error "x")))').results[0], 'x');
});

test('try: display capture', () => {
  const { results, capture } = run('(display (try (error "boom")))');
  assert.equal(capture, 'boom\n');
  assert.equal(results[0], 'boom');
});
