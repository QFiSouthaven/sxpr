import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, format } from '../src/index.js';
import { Sym, Closure, Vector, HashMap, Fiber } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throwsDirect = (name, args, message) => assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsRun = (src, message) => assert.throws(() => runSource(src, {}), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('sort-by: string-key sort', () => {
  const r = run('(sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc")))');
  assert.deepStrictEqual(r.results[0], ['a', 'bb', 'ccc']);
  assert.strictEqual(format(r.results[0]), '(a bb ccc)');
});

test('sort-by: identity numeric sort', () => {
  assert.deepStrictEqual(run('(sort-by identity (quote (3 1 2)))').results[0], [1, 2, 3]);
});

test('sort-by: key function via compose', () => {
  const r = run('(sort-by (compose car identity) (quote ((2 b) (1 a))))');
  assert.deepStrictEqual(r.results[0], [[1, 'a'], [2, 'b']]);
  assert.strictEqual(format(r.results[0]), '((1 a) (2 b))');
});

test('sort-by: non-destructive', () => {
  const r = run('(define l (quote (3 1 2))) (sort-by identity l) (str l)');
  assert.deepStrictEqual(r.results[1], [1, 2, 3]);
  assert.strictEqual(r.results[2], '(3 1 2)');
  assert.strictEqual(run('(define l (quote (3 1 2))) (eq? (sort-by identity l) l)').results[1], false);
});

test('sort-by: stability', () => {
  const r = run('(sort-by (lambda (x) (if (< x 2) 0 1)) (quote (3 1 2)))');
  assert.deepStrictEqual(r.results[0], [1, 3, 2]);
  assert.strictEqual(format(r.results[0]), '(1 3 2)');
});

test('sort-by: empty list', () => {
  const r = run('(sort-by identity (quote ()))');
  assert.deepStrictEqual(r.results[0], []);
  assert.strictEqual(format(r.results[0]), '()');
});

test('sort-by: non-callable f', () => {
  throwsDirect('sort-by', [5, []], 'builtin: sort-by expects a function, got 5');
  throwsRun('(sort-by 5 6)', 'builtin: sort-by expects a function, got 5');
  throwsRun('(macro m (x) x) (sort-by m (quote ()))', 'builtin: sort-by expects a function, got #<macro m>');
});

test('sort-by: non-list lst', () => {
  throwsRun('(sort-by identity 5)', 'builtin: sort-by expects a list, got 5');
  throwsRun('(sort-by identity (vector 1))', 'builtin: sort-by expects a list, got #(1)');
});

test('sort-by: non-number/string key', () => {
  throwsRun('(sort-by car (quote (((1) a) ((2) b))))', 'builtin: sort-by: key must be number or string, got (1)');
  throwsRun('(sort-by identity (quote (1 a)))', 'builtin: sort-by: key must be number or string, got a');
  throwsRun('(sort-by identity (quote (1 #t)))', 'builtin: sort-by: key must be number or string, got #t');
  throwsRun('(sort-by identity (quote (1 (vector 2))))', 'builtin: sort-by: key must be number or string, got #(2)');
});

test('sort-by: arity', () => {
  throwsDirect('sort-by', [], 'builtin: sort-by expects 2 arguments, got 0');
  throwsDirect('sort-by', [env.get('identity')], 'builtin: sort-by expects 2 arguments, got 1');
  throwsDirect('sort-by', [env.get('identity'), [], 1], 'builtin: sort-by expects 2 arguments, got 3');
  throwsRun('(sort-by)', 'builtin: sort-by expects 2 arguments, got 0');
  throwsRun('(sort-by car)', 'builtin: sort-by expects 2 arguments, got 1');
  throwsRun('(sort-by car (quote ()) 1)', 'builtin: sort-by expects 2 arguments, got 3');
});

test('sort-by: f-throws', () => {
  throwsRun('(sort-by (lambda (x) (error "k")) (quote (1)))', 'user: k');
  throwsRun('(sort-by (lambda (x y) x) (quote (1)))', 'eval: closure expects 2 argument(s), got 1');
});

test('group-by: even/odd partition', () => {
  const r = run('(group-by (lambda (x) (if (even? x) (quote even) (quote odd))) (quote (1 2 3 4 5 6)))');
  assert.strictEqual(format(r.results[0]), '((odd (1 3 5)) (even (2 4 6)))');
});

test('group-by: single group', () => {
  assert.strictEqual(format(run('(group-by identity (quote (7 7 7)))').results[0]), '((7 (7 7 7)))');
});

test('group-by: empty', () => {
  assert.deepStrictEqual(run('(group-by identity (quote ()))').results[0], []);
});

test('group-by: first-seen key order', () => {
  assert.strictEqual(format(run('(group-by identity (quote (2 1 2)))').results[0]), '((2 (2 2)) (1 (1)))');
});

test('group-by: any-value key', () => {
  assert.strictEqual(format(run('(group-by car (quote (((a) 1) ((a) 2) ((b) 3))))').results[0]), '(((a) (1 2)) ((b) (3)))');
});

test('group-by: compose key function', () => {
  assert.strictEqual(format(run('(group-by (compose car identity) (quote ((1 a) (1 b) (2 c))))').results[0]), '(((1) (a b)) ((2) (c)))');
});

test('group-by: non-callable f', () => {
  throwsDirect('group-by', [5, []], 'builtin: group-by expects a function, got 5');
  throwsRun('(group-by 5 6)', 'builtin: group-by expects a function, got 5');
  throwsRun('(macro m (x) x) (group-by m (quote ()))', 'builtin: group-by expects a function, got #<macro m>');
});

test('group-by: non-list', () => {
  throwsRun('(group-by identity 5)', 'builtin: group-by expects a list, got 5');
  throwsRun('(group-by identity (vector 1))', 'builtin: group-by expects a list, got #(1)');
});

test('group-by: arity', () => {
  throwsDirect('group-by', [], 'builtin: group-by expects 2 arguments, got 0');
  throwsDirect('group-by', [env.get('identity')], 'builtin: group-by expects 2 arguments, got 1');
  throwsDirect('group-by', [env.get('identity'), [], 1], 'builtin: group-by expects 2 arguments, got 3');
  throwsRun('(group-by)', 'builtin: group-by expects 2 arguments, got 0');
  throwsRun('(group-by car)', 'builtin: group-by expects 2 arguments, got 1');
  throwsRun('(group-by car (quote ()) 1)', 'builtin: group-by expects 2 arguments, got 3');
});

test('group-by: f-throws', () => {
  throwsRun('(group-by (lambda (x) (error "k")) (quote (1)))', 'user: k');
  throwsRun('(group-by (lambda (x y) x) (quote (1)))', 'eval: closure expects 2 argument(s), got 1');
});

test('deep-copy: primitives pass-through (direct)', () => {
  assert.strictEqual(env.get('deep-copy')([5]), 5);
  assert.strictEqual(env.get('deep-copy')(['ab']), 'ab');
  assert.strictEqual(env.get('deep-copy')([true]), true);
  const s = new Sym('a');
  assert.strictEqual(env.get('deep-copy')([s]), s);
});

test('deep-copy: primitives pass-through (runSource)', () => {
  assert.strictEqual(run('(deep-copy 5)').results[0], 5);
  assert.strictEqual(run('(deep-copy "ab")').results[0], 'ab');
  assert.strictEqual(run('(deep-copy #t)').results[0], true);
  const s = run('(deep-copy (quote a))').results[0];
  assert.ok(s instanceof Sym);
  assert.strictEqual(s.name, 'a');
});

test('deep-copy: nested-list aliasing broken', () => {
  const r = run('(define l (quote ((1 2) (3)))) (define c (deep-copy l)) (list-set! (car c) 0 9) (car l)');
  assert.deepStrictEqual(r.results[2], [9, 2]);
  assert.deepStrictEqual(r.results[3], [1, 2]);
  assert.strictEqual(run('(define l (quote ((1 2) (3)))) (define c (deep-copy l)) (eq? c l)').results[2], false);
  assert.strictEqual(run('(define l (quote ((1 2) (3)))) (define c (deep-copy l)) (eq? (car c) (car l))').results[2], false);
});

test('deep-copy: vector copy', () => {
  const r = run('(define v (vector (quote (1 2)) 3)) (define c (deep-copy v))');
  assert.ok(r.results[1] instanceof Vector);
  assert.notStrictEqual(r.results[1], r.results[0]);
  const ref = run('(define v (vector (quote (1 2)) 3)) (define c (deep-copy v)) (vector-ref c 0)');
  assert.deepStrictEqual(ref.results[2], [1, 2]);
  const mut = run('(define v (vector (quote (1 2)) 3)) (define c (deep-copy v)) (vector-set! c 0 9) (vector-ref v 0)');
  assert.deepStrictEqual(mut.results[3], [1, 2]);
});

test('deep-copy: hashmap copy', () => {
  const r = run('(define h (hash)) (hash-set! h (quote a) (quote (1 2))) (define c (deep-copy h)) (hash-ref c (quote a)) (hash-keys c)');
  assert.deepStrictEqual(r.results[3], [1, 2]);
  assert.strictEqual(format(r.results[4]), '(a)');
  const m = run('(define h (hash)) (hash-set! h (quote a) (quote (1 2))) (define c (deep-copy h)) (list-set! (hash-ref h (quote a)) 0 9) (hash-ref c (quote a))');
  assert.deepStrictEqual(m.results[4], [1, 2]);
});

test('deep-copy: closure/fiber pass-through by reference', () => {
  const f = run('(define f (fiber (yield 1)))').results[0];
  assert.strictEqual(env.get('deep-copy')([f]), f);
  const cl = new Closure(['x'], [new Sym('x')], env);
  assert.strictEqual(env.get('deep-copy')([cl]), cl);
});

test('deep-copy: arity', () => {
  throwsDirect('deep-copy', [], 'builtin: deep-copy expects 1 argument, got 0');
  throwsDirect('deep-copy', [1, 2], 'builtin: deep-copy expects 1 argument, got 2');
  throwsDirect('deep-copy', [1, 2, 3], 'builtin: deep-copy expects 1 argument, got 3');
  throwsRun('(deep-copy)', 'builtin: deep-copy expects 1 argument, got 0');
  throwsRun('(deep-copy 1 2)', 'builtin: deep-copy expects 1 argument, got 2');
  throwsRun('(deep-copy 1 2 3)', 'builtin: deep-copy expects 1 argument, got 3');
});

test('curry: ((curry + 2) 5)', () => {
  assert.strictEqual(run('((curry + 2) 5)').results[0], 7);
});

test('curry: ((curry list 1 2) 3)', () => {
  const r = run('((curry list 1 2) 3)');
  assert.deepStrictEqual(r.results[0], [1, 2, 3]);
  assert.strictEqual(format(r.results[0]), '(1 2 3)');
});

test('curry: ((curry list 1 2))', () => {
  const r = run('((curry list 1 2))');
  assert.deepStrictEqual(r.results[0], [1, 2]);
  assert.strictEqual(format(r.results[0]), '(1 2)');
});

test('curry: curry-of-compose', () => {
  assert.strictEqual(run('(define f (curry (compose car cdr) (quote (1 2 3)))) (f)').results[1], 2);
});

test('curry: non-callable f', () => {
  throwsDirect('curry', [5], 'builtin: curry expects a function, got 5');
  throwsRun('(curry 5 6)', 'builtin: curry expects a function, got 5');
  throwsRun('(macro m (x) x) (curry m)', 'builtin: curry expects a function, got #<macro m>');
});

test('curry: zero-arg error', () => {
  throwsDirect('curry', [], 'builtin: curry expects at least 1 argument, got 0');
  throwsRun('(curry)', 'builtin: curry expects at least 1 argument, got 0');
});

test('curry: f-throws propagation', () => {
  throwsRun('((curry (lambda (x) (error "k")) 1))', 'user: k');
});

test('curry: f-arity at call time', () => {
  throwsRun('((curry car (quote (1)) 2))', 'eval: car expects 1 argument, got 2');
});

test('curry: type-of, procedure?, format, handler-push!', () => {
  const c = env.get('curry')([env.get('list'), 1, 2]);
  assert.strictEqual(env.get('type-of')([c]), 'builtin');
  assert.strictEqual(env.get('procedure?')([c]), true);
  assert.strictEqual(format(c), '#<builtin>');
  assert.strictEqual(env.get('handler-push!')([c]), c);
  env.get('handler-pop!')([]);
});
