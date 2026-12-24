import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { HashMap, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });

test('hash: creation and format', () => {
  const h = env.get('hash')([]);
  assert.ok(h instanceof HashMap);
  assert.strictEqual(format(h), '#<hashmap 0>');
});

test('hash: set/ref roundtrips', () => {
  const h = env.get('hash')([]);
  env.get('hash-set!')([h, 5, 'n5']);
  assert.strictEqual(env.get('hash-ref')([h, 5]), 'n5');
  env.get('hash-set!')([h, 'a', 'va']);
  assert.strictEqual(env.get('hash-ref')([h, 'a']), 'va');
  const s = new Sym('b');
  env.get('hash-set!')([h, s, 'vb']);
  assert.strictEqual(env.get('hash-ref')([h, s]), 'vb');
  env.get('hash-set!')([h, true, 'bt']);
  assert.strictEqual(env.get('hash-ref')([h, true]), 'bt');
  env.get('hash-set!')([h, false, 'bf']);
  assert.strictEqual(env.get('hash-ref')([h, false]), 'bf');
});

test('hash: quote vs string non-collision', () => {
  const h = env.get('hash')([]);
  env.get('hash-set!')([h, new Sym('x'), 1]);
  assert.strictEqual(env.get('hash-ref')([h, 'x']), false);
  env.get('hash-set!')([h, 'x', 2]);
  assert.strictEqual(env.get('hash-ref')([h, new Sym('x')]), 1);
});

test('hash: ref-miss', () => {
  const h = env.get('hash')([]);
  assert.strictEqual(env.get('hash-ref')([h, 'nope']), false);
});

test('hash: has?', () => {
  const h = env.get('hash')([]);
  assert.strictEqual(env.get('hash-has?')([h, 'a']), false);
  env.get('hash-set!')([h, 'a', 1]);
  assert.strictEqual(env.get('hash-has?')([h, 'a']), true);
});

test('hash: size growth', () => {
  const h = env.get('hash')([]);
  assert.strictEqual(env.get('hash-size')([h]), 0);
  env.get('hash-set!')([h, 'a', 1]);
  env.get('hash-set!')([h, 'b', 2]);
  assert.strictEqual(env.get('hash-size')([h]), 2);
});

test('hash: ->list insertion order', () => {
  const h = env.get('hash')([]);
  env.get('hash-set!')([h, 'a', 1]);
  const s = new Sym('b');
  env.get('hash-set!')([h, s, 2]);
  const list = env.get('hash->list')([h]);
  assert.deepStrictEqual(list, [['a', 1], [s, 2]]);
  assert.strictEqual(format(list), '((a 1) (b 2))');
  env.get('hash-set!')([h, 'a', 9]);
  assert.deepStrictEqual(env.get('hash->list')([h]), [['a', 9], [s, 2]]);
  assert.strictEqual(env.get('hash-ref')([h, 'a']), 9);
});

test('hash: unsupported key type', () => {
  const h = env.get('hash')([]);
  assert.throws(() => env.get('hash-set!')([h, [1], 2]), { name: 'SxprError', message: 'builtin: hash-set!: unsupported key type: (1)' });
  assert.throws(() => env.get('hash-ref')([h, [1]]), { name: 'SxprError', message: 'builtin: hash-set!: unsupported key type: (1)' });
  assert.throws(() => env.get('hash-has?')([h, [1]]), { name: 'SxprError', message: 'builtin: hash-set!: unsupported key type: (1)' });
});

test('hash: non-hash receiver errors', () => {
  const val = 5;
  assert.throws(() => env.get('hash-set!')([val, 'a', 1]), { name: 'SxprError', message: 'builtin: hash-set! expects a hash map, got 5' });
  assert.throws(() => env.get('hash-ref')([val, 'a']), { name: 'SxprError', message: 'builtin: hash-ref expects a hash map, got 5' });
  assert.throws(() => env.get('hash-has?')([val, 'a']), { name: 'SxprError', message: 'builtin: hash-has? expects a hash map, got 5' });
  assert.throws(() => env.get('hash-size')([val]), { name: 'SxprError', message: 'builtin: hash-size expects a hash map, got 5' });
  assert.throws(() => env.get('hash->list')([val]), { name: 'SxprError', message: 'builtin: hash->list expects a hash map, got 5' });
  assert.throws(() => env.get('hash-set!')([val, [1], 1]), { name: 'SxprError', message: 'builtin: hash-set! expects a hash map, got 5' });
});

test('hash: arity errors', () => {
  const h = env.get('hash')([]);
  assert.throws(() => env.get('hash')([1]), { name: 'SxprError', message: 'builtin: hash expects 0 arguments, got 1' });
  assert.throws(() => env.get('hash-set!')([h, 'a']), { name: 'SxprError', message: 'builtin: hash-set! expects 3 arguments, got 2' });
  assert.throws(() => env.get('hash-set!')([h, 'a', 1, 2]), { name: 'SxprError', message: 'builtin: hash-set! expects 3 arguments, got 4' });
  assert.throws(() => env.get('hash-ref')([h]), { name: 'SxprError', message: 'builtin: hash-ref expects 2 arguments, got 1' });
  assert.throws(() => env.get('hash-ref')([h, 'a', 2]), { name: 'SxprError', message: 'builtin: hash-ref expects 2 arguments, got 3' });
  assert.throws(() => env.get('hash-has?')([h]), { name: 'SxprError', message: 'builtin: hash-has? expects 2 arguments, got 1' });
  assert.throws(() => env.get('hash-has?')([h, 'a', 2]), { name: 'SxprError', message: 'builtin: hash-has? expects 2 arguments, got 3' });
  assert.throws(() => env.get('hash-size')([]), { name: 'SxprError', message: 'builtin: hash-size expects 1 argument, got 0' });
  assert.throws(() => env.get('hash-size')([h, 1]), { name: 'SxprError', message: 'builtin: hash-size expects 1 argument, got 2' });
  assert.throws(() => env.get('hash->list')([]), { name: 'SxprError', message: 'builtin: hash->list expects 1 argument, got 0' });
  assert.throws(() => env.get('hash->list')([h, 1]), { name: 'SxprError', message: 'builtin: hash->list expects 1 argument, got 2' });
});

test('hash: mutation returns same instance', () => {
  const h = env.get('hash')([]);
  const r = env.get('hash-set!')([h, 'a', 1]);
  assert.strictEqual(r, h);
  const h2 = r;
  assert.strictEqual(env.get('hash-ref')([h2, 'a']), 1);
});

test('hash: runSource end-to-end', () => {
  const results = runSource('(define h (hash)) (hash-set! h "a" 1) (str (hash-ref h "a"))', { write: () => {} });
  assert.strictEqual(results[2], '1');
});
