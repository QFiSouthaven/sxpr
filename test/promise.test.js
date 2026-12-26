// v0.64 — delay, force, promise? (the Promise value type)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Environment } from '../src/index.js';
import { Promise, Closure, VOID, Sym, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('delay — Closure thunk + table-function thunk (§v0.64.2)', () => {
  const f = new Closure([], [42], env); // (lambda () 42) — built via direct API (runSource creates a fresh env per call, so a define there never reaches this env — the v0.63 harness shape)
  const p = env.get('delay')([f]);
  assert.ok(p instanceof Promise);
  assert.strictEqual(p.forced, false);
  assert.strictEqual(p.value, VOID);
  assert.strictEqual(format(p), '#<promise>');
  const p2 = env.get('delay')([env.get('first')]);
  assert.ok(p2 instanceof Promise);
  assert.strictEqual(format(p2), '#<promise>');
  assert.strictEqual(run('(define f (lambda () 42)) (display (delay f))'), '#<promise>\n');
});

test('delay — non-callable rows (§v0.64.6)', () => {
  throws(() => env.get('delay')(['x']), 'builtin: delay expects a function, got x');
  throws(() => env.get('delay')([5]), 'builtin: delay expects a function, got 5');
  throws(() => env.get('delay')([[new Sym('a')]]), 'builtin: delay expects a function, got (a)');
  throws(() => run('(delay 5)'), 'builtin: delay expects a function, got 5');
  throws(() => run('(delay (quote (a)))'), 'builtin: delay expects a function, got (a)');
});

test('delay — arity rows (§v0.64.6)', () => {
  throws(() => env.get('delay')([]), 'builtin: delay expects 1 argument, got 0');
  throws(() => env.get('delay')([env.get('first'), env.get('first')]), 'builtin: delay expects 1 argument, got 2');
});

test('force — v64 memoization (§v0.64.3)', () => {
  const b = env.get('box')([0]);
  const scope = new Environment(env);
  scope.define('b', b); // (define b (box 0)) — direct API (runSource creates a fresh env per call, so a define there never reaches this env)
  const thunk = new Closure([], [[new Sym('set-box!'), new Sym('b'), [new Sym('+'), [new Sym('unbox'), new Sym('b')], 1]], [new Sym('unbox'), new Sym('b')]], scope); // (lambda () (set-box! b (+ (unbox b) 1)) (unbox b))
  const p = env.get('delay')([thunk]);
  assert.strictEqual(env.get('force')([p]), 1);
  assert.strictEqual(env.get('force')([p]), 1);
  assert.strictEqual(env.get('unbox')([b]), 1);
  assert.strictEqual(run('(define b (box 0)) (define p (delay (lambda () (set-box! b (+ (unbox b) 1)) (unbox b)))) (display (force p)) (display (force p)) (display (unbox b))'), '1\n1\n1\n');
});

test('force — passthrough rows (§v0.64.3)', () => {
  assert.strictEqual(env.get('force')([5]), 5);
  assert.strictEqual(env.get('force')(['x']), 'x');
  assert.deepStrictEqual(env.get('force')([[]]), []);
  assert.strictEqual(env.get('force')([VOID]), VOID);
  assert.strictEqual(run('(display (force 5))'), '5\n');
  assert.strictEqual(run('(display (force (quote ())))'), '()\n');
  assert.strictEqual(run('(display (force (void)))'), '#<void>\n');
});

test('force — VOID-returning thunk memoizes VOID (§v0.64.3)', () => {
  const p = new Promise(() => VOID);
  assert.strictEqual(env.get('force')([p]), VOID);
  assert.strictEqual(p.forced, true);
  assert.strictEqual(p.value, VOID);
  assert.strictEqual(env.get('force')([p]), VOID);
});

test('force — arity rows (§v0.64.6)', () => {
  throws(() => env.get('force')([]), 'builtin: force expects 1 argument, got 0');
  throws(() => env.get('force')([1, 2]), 'builtin: force expects 1 argument, got 2');
});

test('promise? — value rows (§v0.64.4)', () => {
  assert.strictEqual(env.get('promise?')([new Promise(() => 1)]), true);
  assert.strictEqual(env.get('promise?')([5]), false);
  assert.strictEqual(env.get('promise?')(['x']), false);
  assert.strictEqual(env.get('promise?')([[]]), false);
  assert.strictEqual(env.get('promise?')([env.get('vector')([1])]), false);
  assert.strictEqual(env.get('promise?')([env.get('box')([1])]), false);
  assert.strictEqual(env.get('promise?')([env.get('make-bytes')([1])]), false);
  assert.strictEqual(run('(define f (lambda () 42)) (define p (delay f)) (display (promise? p))'), '#t\n');
  assert.strictEqual(run('(display (promise? 5))'), '#f\n');
});

test('promise? — arity rows (§v0.64.6)', () => {
  throws(() => env.get('promise?')([]), 'builtin: promise? expects 1 argument, got 0');
  throws(() => env.get('promise?')([1, 2]), 'builtin: promise? expects 1 argument, got 2');
});

test('format — Promise rows (§v0.64.1)', () => {
  const p = new Promise(() => 5);
  assert.strictEqual(format(p), '#<promise>');
  env.get('force')([p]);
  assert.strictEqual(format(p), '#<promise>');
  assert.strictEqual(run('(define f (lambda () 42)) (display (delay f))'), '#<promise>\n');
});
