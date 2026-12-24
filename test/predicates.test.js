// v0.14 §v0.14.1 — predicate set
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => runSource(src, { write: () => {} });

const throwsBuiltin = (name, args, message) => {
  assert.throws(() => env.get(name)(args), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'builtin');
    assert.equal(err.message, message);
    return true;
  });
};

test('number?', () => {
  assert.strictEqual(env.get('number?')([1]), true);
  assert.strictEqual(env.get('number?')([1.5]), true);
  assert.strictEqual(env.get('number?')(['a']), false);
  assert.strictEqual(env.get('number?')([true]), false);
  assert.strictEqual(env.get('number?')([new Sym('x')]), false);
  assert.strictEqual(env.get('number?')([[]]), false);
  assert.strictEqual(env.get('number?')([new Vector([1])]), false);
  assert.strictEqual(env.get('number?')([env.get('car')]), false);
  assert.strictEqual(run('(number? 1)')[0], true);
  assert.strictEqual(run('(number? "a")')[0], false);
});

test('string?', () => {
  assert.strictEqual(env.get('string?')(['a']), true);
  assert.strictEqual(env.get('string?')(['']), true);
  assert.strictEqual(env.get('string?')([1]), false);
  assert.strictEqual(env.get('string?')([new Sym('x')]), false);
  assert.strictEqual(run('(string? "a")')[0], true);
  assert.strictEqual(run('(string? 1)')[0], false);
});

test('boolean?', () => {
  assert.strictEqual(env.get('boolean?')([true]), true);
  assert.strictEqual(env.get('boolean?')([false]), true);
  assert.strictEqual(env.get('boolean?')([0]), false);
  assert.strictEqual(env.get('boolean?')([1]), false);
  assert.strictEqual(env.get('boolean?')(['']), false);
  assert.strictEqual(env.get('boolean?')([new Sym('x')]), false);
  assert.strictEqual(run('(boolean? #t)')[0], true);
  assert.strictEqual(run('(boolean? #f)')[0], true);
  assert.strictEqual(run('(boolean? 1)')[0], false);
});

test('symbol?', () => {
  assert.strictEqual(env.get('symbol?')([new Sym('x')]), true);
  assert.strictEqual(env.get('symbol?')(['x']), false);
  assert.strictEqual(env.get('symbol?')([1]), false);
  assert.strictEqual(run('(symbol? (quote a))')[0], true);
  assert.strictEqual(run('(symbol? "a")')[0], false);
});

test('list?', () => {
  assert.strictEqual(env.get('list?')([[]]), true);
  assert.strictEqual(env.get('list?')([[1, 2]]), true);
  assert.strictEqual(env.get('list?')([new Vector([1])]), false);
  assert.strictEqual(env.get('list?')([5]), false);
  assert.strictEqual(env.get('list?')([new HashMap()]), false);
  assert.strictEqual(run('(list? (quote (1)))')[0], true);
  assert.strictEqual(run('(list? (quote ()))')[0], true);
  assert.strictEqual(run('(list? (vector 1))')[0], false);
});

test('closure?', () => {
  assert.strictEqual(env.get('closure?')([new Closure(['x'], [], env)]), true);
  assert.strictEqual(env.get('closure?')([env.get('car')]), false);
  assert.strictEqual(env.get('closure?')([new Macro('m', ['x'], [], env)]), false);
  assert.strictEqual(env.get('closure?')([new Vector([1])]), false);
  assert.strictEqual(run('(closure? car)')[0], false);
  assert.strictEqual(run('(define f (lambda (x) x))\n(closure? f)')[1], true);
});

test('macro?', () => {
  assert.strictEqual(env.get('macro?')([new Macro('m', ['x'], [], env)]), true);
  assert.strictEqual(env.get('macro?')([new Closure(['x'], [], env)]), false);
  assert.strictEqual(env.get('macro?')([env.get('car')]), false);
  assert.strictEqual(run('(macro m (x) (quote x))\n(macro? m)')[1], true);
  assert.strictEqual(run('(macro? car)')[0], false);
});

test('hash?', () => {
  assert.strictEqual(env.get('hash?')([new HashMap()]), true);
  assert.strictEqual(env.get('hash?')([new Vector([1])]), false);
  assert.strictEqual(env.get('hash?')([new Sym('x')]), false);
  assert.strictEqual(run('(hash? (hash))')[0], true);
  assert.strictEqual(run('(hash? (vector 1))')[0], false);
});

test('fiber?', () => {
  assert.strictEqual(env.get('fiber?')([new Fiber([], env, null)]), true);
  assert.strictEqual(env.get('fiber?')([new Watcher('p', null)]), false);
  assert.strictEqual(env.get('fiber?')([new HashMap()]), false);
  assert.strictEqual(run('(define fb (fiber 1))\n(fiber? fb)')[1], true);
  assert.strictEqual(run('(fiber? (hash))')[0], false);
});

test('watcher?', () => {
  assert.strictEqual(env.get('watcher?')([new Watcher('p', null)]), true);
  assert.strictEqual(env.get('watcher?')([new Fiber([], env, null)]), false);
  assert.strictEqual(env.get('watcher?')([new HashMap()]), false);
  assert.strictEqual(run('(watcher? (hash))')[0], false);
});

test('procedure?', () => {
  assert.strictEqual(env.get('procedure?')([env.get('car')]), true);
  assert.strictEqual(env.get('procedure?')([env.get('display')]), true);
  assert.strictEqual(env.get('procedure?')([new Closure(['x'], [], env)]), true);
  assert.strictEqual(env.get('procedure?')([new Macro('m', ['x'], [], env)]), false);
  assert.strictEqual(env.get('procedure?')([new Vector([1])]), false);
  assert.strictEqual(env.get('procedure?')([new Fiber([], env, null)]), false);
  assert.strictEqual(env.get('procedure?')([new Watcher('p', null)]), false);
  assert.strictEqual(env.get('procedure?')([new HashMap()]), false);
  assert.strictEqual(env.get('procedure?')([1]), false);
  assert.strictEqual(env.get('procedure?')(['a']), false);
  assert.strictEqual(env.get('procedure?')([true]), false);
  assert.strictEqual(env.get('procedure?')([new Sym('x')]), false);
  assert.strictEqual(env.get('procedure?')([[]]), false);
  assert.strictEqual(run('(procedure? car)')[0], true);
  assert.strictEqual(run('(define f (lambda (x) x))\n(procedure? f)')[1], true);
  assert.strictEqual(run('(macro m (x) (quote x))\n(procedure? m)')[1], false);
  assert.strictEqual(run('(procedure? (quote a))')[0], false);
  assert.strictEqual(run('(procedure? (vector 1))')[0], false);
});

test('predicate arity errors', () => {
  const predicates = ['number?', 'string?', 'boolean?', 'symbol?', 'list?', 'closure?', 'macro?', 'hash?', 'fiber?', 'watcher?', 'procedure?'];
  predicates.forEach((name) => {
    throwsBuiltin(name, [], `builtin: ${name} expects 1 argument, got 0`);
    throwsBuiltin(name, [1, 2], `builtin: ${name} expects 1 argument, got 2`);
  });
  assert.throws(() => runSource('(number?)', { write: () => {} }), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'builtin');
    assert.equal(err.message, 'builtin: number? expects 1 argument, got 0');
    return true;
  });
});

test('equal? non-regression', () => {
  assert.strictEqual(run('(equal? 1 1)')[0], true);
  assert.strictEqual(run('(equal? "a" "b")')[0], false);
  assert.strictEqual(run('(equal? (quote (1 2)) (quote (1 2)))')[0], true);
  assert.strictEqual(run('(equal? (vector 1 2) (quote (1 2)))')[0], false);
  assert.strictEqual(run('(equal? (quote a) (quote a))')[0], true);
  throwsBuiltin('equal?', [], 'builtin: equal? expects 2 arguments, got 0');
});
