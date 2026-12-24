// v0.12 §v0.12.3 — type-of
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => runSource(src, { write: () => {} });

const throwsBuiltin = (args, message) => {
  assert.throws(() => env.get('type-of')(args), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'builtin');
    assert.equal(err.message, message);
    return true;
  });
};

test('type-of direct construction — all twelve classes', () => {
  assert.strictEqual(env.get('type-of')([1]), 'number');
  assert.strictEqual(env.get('type-of')(['a']), 'string');
  assert.strictEqual(env.get('type-of')([true]), 'boolean');
  assert.strictEqual(env.get('type-of')([false]), 'boolean');
  assert.strictEqual(env.get('type-of')([new Sym('x')]), 'symbol');
  assert.strictEqual(env.get('type-of')([[]]), 'list');
  assert.strictEqual(env.get('type-of')([[1, 2]]), 'list');
  assert.strictEqual(env.get('type-of')([new Closure(['x'], [], env)]), 'closure');
  assert.strictEqual(env.get('type-of')([new Macro('m', ['x'], [], env)]), 'macro');
  assert.strictEqual(env.get('type-of')([new Fiber([], env, null)]), 'fiber');
  assert.strictEqual(env.get('type-of')([new Watcher('p', null)]), 'watcher');
  assert.strictEqual(env.get('type-of')([new HashMap()]), 'hashmap');
  assert.strictEqual(env.get('type-of')([new Vector([1])]), 'vector');
  assert.strictEqual(env.get('type-of')([env.get('car')]), 'builtin');
  assert.strictEqual(env.get('type-of')([env.get('display')]), 'builtin');
});

test('type-of via runSource', () => {
  assert.strictEqual(run('(type-of 1)')[0], 'number');
  assert.strictEqual(run('(type-of "a")')[0], 'string');
  assert.strictEqual(run('(type-of #t)')[0], 'boolean');
  assert.strictEqual(run('(type-of #f)')[0], 'boolean');
  assert.strictEqual(run('(type-of (quote a))')[0], 'symbol');
  assert.strictEqual(run('(type-of (quote (1)))')[0], 'list');
  assert.strictEqual(run('(type-of (quote ()))')[0], 'list');
  assert.strictEqual(run('(define f (lambda (x) x))\n(type-of f)')[1], 'closure');
  assert.strictEqual(run('(macro m (x) (quote x))\n(type-of m)')[1], 'macro');
  assert.strictEqual(run('(define fb (fiber 1))\n(type-of fb)')[1], 'fiber');
  assert.strictEqual(run('(type-of (hash))')[0], 'hashmap');
  assert.strictEqual(run('(type-of (vector 1))')[0], 'vector');
  assert.strictEqual(run('(type-of car)')[0], 'builtin');
});

test('type-of arity errors', () => {
  throwsBuiltin([], 'builtin: type-of expects 1 argument, got 0');
  throwsBuiltin([1, 2], 'builtin: type-of expects 1 argument, got 2');
  assert.throws(() => runSource('(type-of)', { write: () => {} }), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'builtin');
    assert.equal(err.message, 'builtin: type-of expects 1 argument, got 0');
    return true;
  });
});

test('type-of unknown-value fallback (direct calls only — no source syntax produces these)', () => {
  throwsBuiltin([undefined], 'builtin: type-of: unknown value: undefined');
  throwsBuiltin([null], 'builtin: type-of: unknown value: null');
  throwsBuiltin([{}], 'builtin: type-of: unknown value: [object Object]');
});
