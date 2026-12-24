// v0.15 §v0.15.1/§v0.15.2 — JSON serialization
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

test('to-json — numbers, strings, booleans', () => {
  assert.strictEqual(env.get('to-json')([42]), '42');
  assert.strictEqual(env.get('to-json')([1.5]), '1.5');
  assert.strictEqual(env.get('to-json')([-0]), '0');
  assert.strictEqual(env.get('to-json')(['a']), '"a"');
  assert.strictEqual(env.get('to-json')(['a"b']), '"a\\"b"');
  assert.strictEqual(env.get('to-json')([true]), 'true');
  assert.strictEqual(env.get('to-json')([false]), 'false');
  assert.strictEqual(env.get('to-json')([new Sym('a')]), '"a"');
  assert.strictEqual(run('(to-json 42)')[0], '42');
  assert.strictEqual(run('(to-json "a")')[0], '"a"');
  assert.strictEqual(run('(to-json #t)')[0], 'true');
  assert.strictEqual(run('(to-json #f)')[0], 'false');
  assert.strictEqual(run('(to-json (quote a))')[0], '"a"');
});

test('to-json — lists, vectors, hashmaps', () => {
  assert.strictEqual(env.get('to-json')([[]]), '[]');
  assert.strictEqual(env.get('to-json')([[1, [2, 'a', true], false]]), '[1,[2,"a",true],false]');
  assert.strictEqual(run('(to-json (quote (1 2 "a")))')[0], '[1,2,"a"]');
  assert.strictEqual(env.get('to-json')([new Vector([1, 2])]), '[1,2]');
  assert.strictEqual(env.get('to-json')([new Vector([])]), '[]');
  assert.strictEqual(env.get('to-json')([new HashMap()]), '{}');
  assert.strictEqual(env.get('to-json')([new HashMap(new Map([['str:k', ['k', 1]]]))]), '{"k":1}');
  assert.strictEqual(run('(define h (hash))\n(to-json (hash-set! h "k" 1))')[1], '{"k":1}');
  assert.strictEqual(run('(define h (hash))\n(to-json (hash-set! h (quote k) 1))')[1], '{"k":1}');
});

test('to-json — unserializable types and arity', () => {
  throwsBuiltin('to-json', [new Closure(['x'], [], env)], 'builtin: to-json: cannot serialize: closure');
  throwsBuiltin('to-json', [new Macro('m', ['x'], [], env)], 'builtin: to-json: cannot serialize: macro');
  throwsBuiltin('to-json', [new Fiber([], env, null)], 'builtin: to-json: cannot serialize: fiber');
  throwsBuiltin('to-json', [new Watcher('p', null)], 'builtin: to-json: cannot serialize: watcher');
  throwsBuiltin('to-json', [env.get('car')], 'builtin: to-json: cannot serialize: builtin');
  throwsBuiltin('to-json', [[new Closure(['x'], [], env)]], 'builtin: to-json: cannot serialize: closure');
  throwsBuiltin('to-json', [], 'builtin: to-json expects 1 argument, got 0');
  throwsBuiltin('to-json', [1, 2], 'builtin: to-json expects 1 argument, got 2');
});

test('from-json — numbers, strings, booleans, arrays, null', () => {
  assert.strictEqual(env.get('from-json')(['42']), 42);
  assert.strictEqual(env.get('from-json')(['1.5']), 1.5);
  assert.strictEqual(env.get('from-json')(['"a"']), 'a');
  assert.strictEqual(run('(from-json "\\"a\\"")')[0], 'a');
  assert.strictEqual(env.get('from-json')(['true']), true);
  assert.strictEqual(env.get('from-json')(['false']), false);
  assert.deepEqual(env.get('from-json')(['[1,2]']), [1, 2]);
  assert.deepEqual(env.get('from-json')(['[1,2,[3]]']), [1, 2, [3]]);
  assert.deepEqual(env.get('from-json')(['null']), []);
  assert.deepEqual(env.get('from-json')(['[1,null]']), [1, []]);
});

test('from-json — objects', () => {
  const h = env.get('from-json')(['{"a":1}']);
  assert.ok(h instanceof HashMap);
  assert.strictEqual(env.get('hash-ref')([h, 'a']), 1);
  const outer = env.get('from-json')(['{"a":{"b":[1,null]}}']);
  const inner = env.get('hash-ref')([outer, 'a']);
  assert.ok(inner instanceof HashMap);
  assert.deepEqual(env.get('hash-ref')([inner, 'b']), [1, []]);
});

test('from-json — invalid JSON, arity, non-string', () => {
  throwsBuiltin('from-json', ['{'], 'builtin: from-json: invalid JSON: {');
  throwsBuiltin('from-json', ['[1,'], 'builtin: from-json: invalid JSON: [1,');
  throwsBuiltin('from-json', ['nan'], 'builtin: from-json: invalid JSON: nan');
  throwsBuiltin('from-json', [], 'builtin: from-json expects 1 argument, got 0');
  throwsBuiltin('from-json', ['1', '2'], 'builtin: from-json expects 1 argument, got 2');
  throwsBuiltin('from-json', [42], 'builtin: from-json expects a string, got 42');
});

test('round-trip', () => {
  assert.strictEqual(run('(equal? (from-json (to-json (quote (1 2 "a")))) (quote (1 2 "a")))')[0], true);
});
