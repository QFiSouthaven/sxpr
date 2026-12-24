import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, evaluate, Environment, Sym } from '../src/index.js';
import { HANDLERS } from '../src/builtins.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (fn, message) => { let err = null; try { fn(); } catch (e) { err = e; } assert.ok(err instanceof SxprError, `expected SxprError: ${message}`); assert.equal(err.message, message); };

test('handler: empty stack baseline', async () => {
  assert.equal(HANDLERS.length, 0);
  const r1 = run('(handler-count)');
  assert.equal(r1.results[0], 0);
  const r2 = run('(handler-pop!)');
  assert.equal(r2.results[0], false);
});

test('handler: push returns the handler value', async () => {
  const r = run('(define h (handler-push! display))\nh\n(handler-count)\n(handler-pop!)\n(handler-count)');
  assert.ok(typeof r.results[1] === 'function');
  assert.equal(r.results[2], 1);
  assert.equal(r.results[3], r.results[1]);
  assert.equal(r.results[4], 0);
});

test('handler: try invokes the handler', async () => {
  const a = run('(handler-push! display)\n(try (error "boom"))\n(handler-pop!)');
  assert.equal(a.capture, 'boom\n');
  assert.equal(a.results[1], 'boom');
  const r2 = run('(handler-push! display)');
  const w = run('(display (try (error "boom")))');
  assert.equal(w.capture, 'boom\nboom\n');
  assert.equal(w.results[0], 'boom');
  run('(handler-pop!)');
});

test('handler: a throwing handler propagates', async () => {
  throws(() => run('(handler-push! (lambda (x) (error "hb")))\n(try (error "boom"))'), 'user: hb');
  env.get('handler-pop!')([]);
});

test('handler: wrong-arity handler surfaces the apply arity error', async () => {
  throws(() => run('(handler-push! (lambda (x y) x))\n(try (error "boom"))'), 'eval: closure expects 2 argument(s), got 1');
  env.get('handler-pop!')([]);
});

test('handler: a successful try runs no handlers', async () => {
  const r = run('(handler-push! display)\n(try (+ 1 2))\n(handler-pop!)');
  assert.equal(r.capture, '');
  assert.equal(r.results[1], 3);
});

test('handler: nested try runs handlers exactly once', async () => {
  const r = run('(handler-push! display)\n(try (try (error "x")))\n(handler-pop!)');
  assert.equal(r.capture, 'x\n');
  assert.equal(r.results[1], 'x');
});

test('handler: a native JS error does not invoke handlers', async () => {
  const custom = new Environment(null);
  custom.define('jsboom', () => { throw new Error('js boom'); });
  const p = run('(handler-push! display)');
  assert.equal(evaluate([new Sym('try'), [new Sym('jsboom')]], custom), 'js boom');
  assert.equal(p.capture, '');
  run('(handler-pop!)');
});

test('handler: handler-push! argument errors', async () => {
  throws(() => env.get('handler-push!')([]), 'builtin: handler-push! expects 1 argument, got 0');
  throws(() => env.get('handler-push!')([env.get('display'), 2]), 'builtin: handler-push! expects 1 argument, got 2');
  throws(() => env.get('handler-push!')([5]), 'builtin: handler-push! expects a function, got 5');
  throws(() => env.get('handler-push!')([[1]]), 'builtin: handler-push! expects a function, got (1)');
  throws(() => run('(macro sq (x) (quote x))\n(handler-push! sq)'), 'builtin: handler-push! expects a function, got #<macro sq>');
  assert.equal(HANDLERS.length, 0);
});

test('handler: handler-pop! and handler-count arity errors', async () => {
  throws(() => env.get('handler-pop!')([1]), 'builtin: handler-pop! expects 0 arguments, got 1');
  throws(() => env.get('handler-pop!')([1, 2]), 'builtin: handler-pop! expects 0 arguments, got 2');
  throws(() => env.get('handler-count')([1]), 'builtin: handler-count expects 0 arguments, got 1');
  throws(() => env.get('handler-count')([1, 2]), 'builtin: handler-count expects 0 arguments, got 2');
});

test('handler: LIFO pop order', async () => {
  const r = run('(define f1 (lambda (x) x))\n(define f2 (lambda (x) x))\n(handler-push! f1)\n(handler-push! f2)\n(handler-pop!)\n(handler-pop!)');
  assert.equal(r.results[3], r.results[1]);
  assert.equal(r.results[4], r.results[0]);
  assert.equal(HANDLERS.length, 0);
});

test('handler: v0.5 regression — empty-stack try is byte-identical', async () => {
  const r1 = run('(try (parse-int "1.5"))');
  assert.equal(r1.results[0], 'builtin: parse-int: invalid integer: 1.5');
  const r2 = run('(try (error "boom"))');
  assert.equal(r2.results[0], 'boom');
});
