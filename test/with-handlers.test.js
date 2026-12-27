// v0.71 — with-handlers (the catch story)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Exn } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('with-handlers — no error: body value returned, handler never runs (§v0.71.5)', () => {
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #t) (lambda (e) (display "H")))) (+ 1 2)))'), '3\n');
});

test('with-handlers — matching handler: handler result is the form value (§v0.71.5)', () => {
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #t) (lambda (e) "handled"))) (error "boom")))'), 'handled\n');
});

test('with-handlers — raised-value rows: error and raise carry their value (§v0.71.5)', () => {
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #t) (lambda (e) (exn-message e)))) (error "boom")))'), 'boom\n');
  assert.strictEqual(run('(define target (exn "kaboom")) (display (with-handlers (((lambda (e) #t) (lambda (e) (eq? e target)))) (raise target)))'), '#t\n');
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #t) (lambda (e) (exn? e)))) (raise 5)))'), '#f\n');
});

test('with-handlers — builtin gate row: err.value undefined → Exn of the composed message (§v0.71.5)', () => {
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #t) (lambda (e) (exn-message e)))) (quotient 1)))'), 'builtin: quotient expects 2 arguments, got 1\n');
});

test('with-handlers — non-matching pred rethrows the original error (§v0.71.5)', () => {
  throws(() => run('(with-handlers (((lambda (e) #f) (lambda (e) 1))) (error "boom"))'), 'user: boom', 'user');
});

test('with-handlers — first-match order: false pred skipped, second clause runs (§v0.71.5)', () => {
  assert.strictEqual(run('(display (with-handlers (((lambda (e) #f) (lambda (e) "first")) ((lambda (e) #t) (lambda (e) "second"))) (error "boom")))'), 'second\n');
});

test('with-handlers — clause validation rows, phase eval (§v0.71.5)', () => {
  throws(() => run('(with-handlers 5 (error "boom"))'), 'eval: with-handlers clause must be a (predicate handler) pair, got 5', 'eval');
  throws(() => run('(with-handlers (((lambda (e) #t) (lambda (e) 1) 5)) (error "boom"))'), 'eval: with-handlers clause must be a (predicate handler) pair, got ((lambda (e) #t) (lambda (e) 1) 5)', 'eval');
});

test('with-handlers — missing body row, phase eval (§v0.71.5)', () => {
  throws(() => run('(with-handlers (((lambda (e) #t) (lambda (e) 1))))'), 'eval: with-handlers expected a body expression', 'eval');
});

test('with-handlers — pred and handler errors propagate (§v0.71.3g)', () => {
  throws(() => run('(with-handlers (((lambda (e) #t) (lambda (e) (error "handler-boom")))) (error "boom"))'), 'user: handler-boom', 'user');
  throws(() => run('(with-handlers (((error "pred-boom") (lambda (e) 1))) (error "boom"))'), 'user: pred-boom', 'user');
});

test('SxprError — value param rows (§v0.71.1)', () => {
  const a = new SxprError('user', 'x');
  assert.strictEqual(a.value, undefined);
  assert.strictEqual(a.message, 'user: x');
  const v = new Exn('v');
  const b = new SxprError('user', 'x', v);
  assert.strictEqual(b.value, v);
  assert.strictEqual(b.message, 'user: x');
  const c = new SxprError('user', 'x', { value: 5 });
  assert.strictEqual(c.value, 5);
  assert.strictEqual(c.message, 'user: x');
  const d = new SxprError('lex', 'unterminated string', { line: 3, col: 5 });
  assert.strictEqual(d.value, undefined);
  assert.strictEqual(d.message, 'lex: unterminated string (line 3, col 5)');
});
