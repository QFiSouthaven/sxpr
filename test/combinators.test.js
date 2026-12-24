import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, format } from '../src/index.js';
import { Sym, Closure, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throwsDirect = (name, args, message) => assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsRun = (src, message) => assert.throws(() => runSource(src, {}), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('identity: value rows (direct)', () => {
  assert.strictEqual(env.get('identity')([5]), 5);
  assert.strictEqual(env.get('identity')(['a']), 'a');
  const s = new Sym('a'); assert.strictEqual(env.get('identity')([s]), s);
  assert.deepStrictEqual(env.get('identity')([[1, 2]]), [1, 2]);
  const v = new Vector([1, 2]); assert.strictEqual(env.get('identity')([v]), v);
});

test('identity: value rows (runSource)', () => {
  assert.strictEqual(run('(identity 5)').results[0], 5);
  assert.deepStrictEqual(run('(identity (quote (1 2)))').results[0], [1, 2]);
  assert.ok(run('(identity (vector 1 2))').results[0] instanceof Vector);
});

test('identity: arity errors', () => {
  throwsDirect('identity', [], 'builtin: identity expects 1 argument, got 0');
  throwsDirect('identity', [1, 2], 'builtin: identity expects 1 argument, got 2');
  throwsDirect('identity', [1, 2, 3], 'builtin: identity expects 1 argument, got 3');
  throwsRun('(identity)', 'builtin: identity expects 1 argument, got 0');
  throwsRun('(identity 1 2)', 'builtin: identity expects 1 argument, got 2');
  throwsRun('(identity 1 2 3)', 'builtin: identity expects 1 argument, got 3');
});

test('compose: (compose car cdr) over (quote (1 2 3))', () => {
  assert.strictEqual(run('(define f (compose car cdr)) (f (quote (1 2 3)))').results[1], 2);
  const f = env.get('compose')([env.get('car'), env.get('cdr')]);
  assert.strictEqual(f([[1, 2, 3]]), 2);
});

test('compose: Closure f + builtin g', () => {
  assert.strictEqual(run('(define f (compose (lambda (x) (car x)) cdr)) (f (quote (1 2 3)))').results[1], 2);
  const f = new Closure(['x'], [new Sym('x')], env);
  const composed = env.get('compose')([f, env.get('cdr')]);
  assert.deepStrictEqual(composed([[1, 2, 3]]), [2, 3]);
});

test('compose: double application — g gets all args, f gets g result', () => {
  const r = run('(define f (compose car (lambda (a b) (cons a b)))) (f (quote (1 2)) (quote (3 4)))');
  assert.deepStrictEqual(r.results[1], [1, 2]);
  assert.strictEqual(format([1, 2]), '(1 2)');
  throwsRun('((compose car cdr) (quote (1 2)) (quote (3 4)))', 'eval: cdr expects 1 argument, got 2');
});

test('compose: non-callable f error (f checked before g)', () => {
  throwsDirect('compose', [5, env.get('cdr')], 'builtin: compose expects a function, got 5');
  throwsRun('(compose 5 6)', 'builtin: compose expects a function, got 5');
  throwsRun('(macro m (x) x) (compose m cdr)', 'builtin: compose expects a function, got #<macro m>');
});

test('compose: non-callable g error', () => {
  throwsDirect('compose', [env.get('car'), 5], 'builtin: compose expects a function, got 5');
});

test('compose: arity errors', () => {
  throwsDirect('compose', [], 'builtin: compose expects 2 arguments, got 0');
  throwsDirect('compose', [env.get('car')], 'builtin: compose expects 2 arguments, got 1');
  throwsDirect('compose', [env.get('car'), env.get('cdr'), env.get('cdr')], 'builtin: compose expects 2 arguments, got 3');
  throwsRun('(compose)', 'builtin: compose expects 2 arguments, got 0');
  throwsRun('(compose car)', 'builtin: compose expects 2 arguments, got 1');
  throwsRun('(compose car cdr cdr)', 'builtin: compose expects 2 arguments, got 3');
});

test('compose: f-throws and g-throws propagate at call time', () => {
  throwsRun('(define f (compose car (lambda (x) (+ x 1)))) (f 5)', 'eval: car expects a list, got 6');
  throwsRun('((compose car cdr) 5)', 'eval: cdr expects a list, got 5');
});

test('compose/const results: type-of, procedure?, handler-push!', () => {
  const composed = env.get('compose')([env.get('car'), env.get('cdr')]);
  assert.strictEqual(env.get('type-of')([composed]), 'builtin');
  assert.strictEqual(env.get('procedure?')([composed]), true);
  const c = env.get('const')([7]);
  assert.strictEqual(env.get('type-of')([c]), 'builtin');
  assert.strictEqual(env.get('procedure?')([c]), true);
  const pushed = env.get('handler-push!')([composed]);
  assert.strictEqual(pushed, composed);
  assert.strictEqual(format(pushed), '#<builtin>');
  env.get('handler-pop!')([]);
});

test('const: runSource + direct', () => {
  assert.strictEqual(runSource('((const 7) 1 2 3)', {})[0], 7);
  assert.strictEqual(runSource('((const 7))', {})[0], 7);
  const c = env.get('const')([7]);
  assert.strictEqual(c([1, 2, 3]), 7);
  assert.strictEqual(c([]), 7);
  assert.deepStrictEqual(run('(define c (const (quote (1 2)))) (c)').results[1], [1, 2]);
  assert.deepStrictEqual(run('(define c (const (quote (1 2)))) (c 9 9)').results[1], [1, 2]);
});

test('const: arity errors', () => {
  throwsDirect('const', [], 'builtin: const expects 1 argument, got 0');
  throwsDirect('const', [1, 2], 'builtin: const expects 1 argument, got 2');
  throwsDirect('const', [1, 2, 3], 'builtin: const expects 1 argument, got 3');
  throwsRun('(const)', 'builtin: const expects 1 argument, got 0');
  throwsRun('(const 1 2)', 'builtin: const expects 1 argument, got 2');
  throwsRun('(const 1 2 3)', 'builtin: const expects 1 argument, got 3');
});
