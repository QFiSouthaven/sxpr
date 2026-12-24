import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError } from '../src/index.js';
import { Sym, Closure, Vector, HashMap, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throwsRun = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsEq = (args, message) => assert.throws(() => env.get('eq?')(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsMember = (args, message) => assert.throws(() => env.get('member')(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsAssq = (args, message) => assert.throws(() => env.get('assq')(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('eq?: Numbers', () => {
  assert.strictEqual(run('(eq? 1 1)').results[0], true);
  assert.strictEqual(run('(eq? 1 2)').results[0], false);
  assert.strictEqual(env.get('eq?')([1, 1]), true);
  assert.strictEqual(env.get('eq?')([1, 2]), false);
});

test('eq?: Strings', () => {
  assert.strictEqual(run('(eq? "a" "a")').results[0], true);
  assert.strictEqual(run('(eq? "a" "b")').results[0], false);
  assert.strictEqual(env.get('eq?')(['a', 'a']), true);
});

test('eq?: Booleans', () => {
  assert.strictEqual(run('(eq? #t #t)').results[0], true);
  assert.strictEqual(run('(eq? #f #f)').results[0], true);
  assert.strictEqual(run('(eq? #t #f)').results[0], false);
});

test('eq?: Symbols', () => {
  assert.strictEqual(env.get('eq?')([new Sym('a'), new Sym('a')]), true);
  assert.strictEqual(env.get('eq?')([new Sym('a'), new Sym('b')]), false);
  assert.strictEqual(run('(eq? (quote a) (quote a))').results[0], true);
  assert.strictEqual(run('(eq? (quote a) (quote b))').results[0], false);
});

test('eq?: Array reference identity', () => {
  assert.strictEqual(run('(define l (quote (1 2))) (eq? l l)').results[1], true);
  assert.strictEqual(run('(eq? (quote (1 2)) (quote (1 2)))').results[0], false);
  assert.strictEqual(env.get('equal?')([[1, 2], [1, 2]]), true);
});

test('eq?: direct reference rows', () => {
  const v = new Vector([1, 2]);
  assert.strictEqual(env.get('eq?')([v, v]), true);
  assert.strictEqual(env.get('eq?')([v, new Vector([1, 2])]), false);
  assert.strictEqual(env.get('equal?')([v, new Vector([1, 2])]), true);
  const h = env.get('hash')([]);
  assert.strictEqual(env.get('eq?')([h, h]), true);
  assert.strictEqual(env.get('eq?')([h, env.get('hash')([])]), false);
  const c = new Closure(['x'], [], env);
  assert.strictEqual(env.get('eq?')([c, c]), true);
  assert.strictEqual(env.get('eq?')([c, new Closure(['x'], [], env)]), false);
});

test('eq?: cross-type', () => {
  assert.strictEqual(run('(eq? 1 "a")').results[0], false);
  assert.strictEqual(run('(eq? "a" 1)').results[0], false);
  assert.strictEqual(run('(eq? #t 1)').results[0], false);
  assert.strictEqual(run('(eq? (quote a) 1)').results[0], false);
  assert.strictEqual(run('(eq? (quote (1)) (vector 1))').results[0], false);
});

test('eq?: arity', () => {
  throwsEq([], 'builtin: eq? expects 2 arguments, got 0');
  throwsEq([1], 'builtin: eq? expects 2 arguments, got 1');
  throwsEq([1, 2, 3], 'builtin: eq? expects 2 arguments, got 3');
  throwsRun('(eq?)', 'builtin: eq? expects 2 arguments, got 0');
  throwsRun('(eq? 1)', 'builtin: eq? expects 2 arguments, got 1');
  throwsRun('(eq? 1 2 3)', 'builtin: eq? expects 2 arguments, got 3');
});

test('member: hits', () => {
  const res1 = run('(member (quote a) (quote (a b c)))').results[0];
  assert.deepStrictEqual(res1, [new Sym('a'), new Sym('b'), new Sym('c')]);
  assert.equal(format(res1), '(a b c)');
  const res2 = run('(member (quote b) (quote (a b c)))').results[0];
  assert.deepStrictEqual(res2, [new Sym('b'), new Sym('c')]);
  assert.equal(format(res2), '(b c)');
  const res3 = run('(member (quote c) (quote (a b c)))').results[0];
  assert.deepStrictEqual(res3, [new Sym('c')]);
  assert.equal(format(res3), '(c)');
  assert.strictEqual(run('(member (quote z) (quote (a b c)))').results[0], false);
  assert.strictEqual(run('(member 1 (quote ()))').results[0], false);
  const res4 = run('(member (quote (1 2)) (quote ((a) (1 2))))').results[0];
  assert.deepStrictEqual(res4, [[1, 2]]);
  assert.equal(format(res4), '((1 2))');
});

test('member: non-list receiver', () => {
  throwsMember([new Sym('a'), 5], 'builtin: member expects a list, got 5');
  throwsMember([new Sym('a'), new Vector([1])], 'builtin: member expects a list, got #(1)');
  throwsMember([5, 'ab'], 'builtin: member expects a list, got ab');
  throwsRun('(member (quote a) 5)', 'builtin: member expects a list, got 5');
});

test('member: arity', () => {
  throwsMember([], 'builtin: member expects 2 arguments, got 0');
  throwsMember([new Sym('a')], 'builtin: member expects 2 arguments, got 1');
  throwsMember([new Sym('a'), [new Sym('b')], 1], 'builtin: member expects 2 arguments, got 3');
  throwsRun('(member)', 'builtin: member expects 2 arguments, got 0');
  throwsRun('(member (quote a))', 'builtin: member expects 2 arguments, got 1');
  throwsRun('(member (quote a) (quote (b)) 1)', 'builtin: member expects 2 arguments, got 3');
});

test('assq: hit and first-match-wins', () => {
  const res1 = run('(assq (quote b) (quote ((a 1) (b 2))))').results[0];
  assert.deepStrictEqual(res1, [new Sym('b'), 2]);
  assert.equal(format(res1), '(b 2)');
  const res2 = run('(assq (quote a) (quote ((a 1) (a 2))))').results[0];
  assert.deepStrictEqual(res2, [new Sym('a'), 1]);
  assert.equal(format(res2), '(a 1)');
});

test('assq: number keys and skipped entries', () => {
  const res1 = run('(assq 1 (quote ((1 one) (2 two))))').results[0];
  assert.deepStrictEqual(res1, [1, new Sym('one')]);
  assert.equal(format(res1), '(1 one)');
  assert.strictEqual(run('(assq 1 (quote ((2 3))))').results[0], false);
  const res2 = run('(assq (quote a) (quote (b (a 1))))').results[0];
  assert.deepStrictEqual(res2, [new Sym('a'), 1]);
});

test('assq: non-list receiver', () => {
  throwsAssq([new Sym('a'), 5], 'builtin: assq expects a list, got 5');
  throwsAssq([new Sym('a'), new Vector([1])], 'builtin: assq expects a list, got #(1)');
  throwsRun('(assq (quote a) 5)', 'builtin: assq expects a list, got 5');
});

test('assq: arity', () => {
  throwsAssq([], 'builtin: assq expects 2 arguments, got 0');
  throwsAssq([new Sym('a')], 'builtin: assq expects 2 arguments, got 1');
  throwsAssq([new Sym('a'), [], 1], 'builtin: assq expects 2 arguments, got 3');
  throwsRun('(assq)', 'builtin: assq expects 2 arguments, got 0');
  throwsRun('(assq (quote a))', 'builtin: assq expects 2 arguments, got 1');
  throwsRun('(assq (quote a) (quote ()) 1)', 'builtin: assq expects 2 arguments, got 3');
});

test('assq vs assoc', () => {
  const data = '(((1 2) x) ((3 4) y))';
  const resAssoc = run('(assoc (quote (1 2)) (quote (((1 2) x) ((3 4) y))))').results[0];
  assert.deepStrictEqual(resAssoc, [[1, 2], new Sym('x')]);
  assert.equal(format(resAssoc), '((1 2) x)');
  assert.strictEqual(run('(assq (quote (1 2)) (quote (((1 2) x) ((3 4) y))))').results[0], false);
  const data2 = '((a 1) (b 2))';
  const res2 = run('(assoc (quote b) (quote ((a 1) (b 2))))').results[0];
  assert.deepStrictEqual(res2, [new Sym('b'), 2]);
  assert.deepStrictEqual(run('(assq (quote b) (quote ((a 1) (b 2))))').results[0], [new Sym('b'), 2]);
});
