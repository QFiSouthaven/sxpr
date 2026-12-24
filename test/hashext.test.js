import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, format, runSource } from '../src/index.js';
import { HashMap, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });

test('hash-keys / hash-values: insertion order', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
env.get('hash-set!')([h, 'b', 2]);
assert.deepStrictEqual(env.get('hash-keys')([h]), ['a', 'b']);
assert.strictEqual(format(env.get('hash-keys')([h])), '(a b)');
assert.deepStrictEqual(env.get('hash-values')([h]), [1, 2]);
assert.strictEqual(format(env.get('hash-values')([h])), '(1 2)');
env.get('hash-set!')([h, new Sym('c'), 3]);
assert.deepStrictEqual(env.get('hash-keys')([h]), ['a', 'b', new Sym('c')]);
assert.strictEqual(format(env.get('hash-keys')([h])), '(a b c)');
const empty = env.get('hash')([]);
assert.deepStrictEqual(env.get('hash-keys')([empty]), []);
assert.strictEqual(format(env.get('hash-keys')([empty])), '()');
assert.deepStrictEqual(env.get('hash-values')([empty]), []);
assert.strictEqual(format(env.get('hash-values')([empty])), '()');
});

test('hash-keys / hash-values: arity errors', () => {
assert.throws(() => env.get('hash-keys')([]), { name: 'SxprError', message: 'builtin: hash-keys expects 1 argument, got 0' });
assert.throws(() => env.get('hash-keys')([env.get('hash')([]), 1]), { name: 'SxprError', message: 'builtin: hash-keys expects 1 argument, got 2' });
assert.throws(() => env.get('hash-values')([]), { name: 'SxprError', message: 'builtin: hash-values expects 1 argument, got 0' });
assert.throws(() => env.get('hash-values')([env.get('hash')([]), 1]), { name: 'SxprError', message: 'builtin: hash-values expects 1 argument, got 2' });
});

test('hash-keys / hash-values: receiver errors', () => {
assert.throws(() => env.get('hash-keys')([5]), { name: 'SxprError', message: 'builtin: hash-keys expects a hash map, got 5' });
assert.throws(() => env.get('hash-keys')([new Sym('a')]), { name: 'SxprError', message: 'builtin: hash-keys expects a hash map, got a' });
assert.throws(() => runSource('(hash-values (vector 1))'), { name: 'SxprError', message: 'builtin: hash-values expects a hash map, got #(1)' });
});

test('hash-remove!: present key, absent key, re-add', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
env.get('hash-set!')([h, 'b', 2]);
const r = env.get('hash-remove!')([h, 'a']);
assert.strictEqual(r, h);
assert.strictEqual(env.get('hash-ref')([h, 'a']), false);
assert.strictEqual(env.get('hash-has?')([h, 'a']), false);
assert.strictEqual(env.get('hash-size')([h]), 1);
assert.deepStrictEqual(env.get('hash-keys')([h]), ['b']);
const r2 = env.get('hash-remove!')([h, 'nope']);
assert.strictEqual(r2, h);
assert.strictEqual(env.get('hash-size')([h]), 1);
assert.strictEqual(env.get('hash-ref')([h, 'b']), 2);
env.get('hash-set!')([h, 'a', 1]);
assert.strictEqual(env.get('hash-ref')([h, 'a']), 1);
});

test('hash-remove!: arity and receiver errors', () => {
const h = env.get('hash')([]);
assert.throws(() => env.get('hash-remove!')([h]), { name: 'SxprError', message: 'builtin: hash-remove! expects 2 arguments, got 1' });
assert.throws(() => env.get('hash-remove!')([h, 'a', 1]), { name: 'SxprError', message: 'builtin: hash-remove! expects 2 arguments, got 3' });
assert.throws(() => env.get('hash-remove!')([5, 'a']), { name: 'SxprError', message: 'builtin: hash-remove! expects a hash map, got 5' });
assert.throws(() => env.get('hash-remove!')([h, [1]]), { name: 'SxprError', message: 'builtin: hash-set!: unsupported key type: (1)' });
});

test('hash-update!: closure via runSource, builtin f', () => {
const r = runSource('(define h (hash)) (hash-set! h "a" 1) (hash-update! h "a" (lambda (v) (+ v 10))) (hash-ref h "a")', { write: () => {} });
assert.strictEqual(r[3], 11);
assert.strictEqual(r[2], r[0]);
const h2 = env.get('hash')([]);
env.get('hash-set!')([h2, 'a', 1]);
env.get('hash-update!')([h2, 'a', env.get('str')]);
assert.strictEqual(env.get('hash-ref')([h2, 'a']), '1');
});

test('hash-update!: f-throws propagates, entry untouched', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
assert.throws(() => env.get('hash-update!')([h, 'a', env.get('car')]), { name: 'SxprError', message: 'eval: car expects a list, got 1' });
assert.strictEqual(env.get('hash-ref')([h, 'a']), 1);
});

test('hash-update!: error rows', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
assert.throws(() => env.get('hash-update!')([h, 'missing', env.get('car')]), { name: 'SxprError', message: 'builtin: hash-update!: key not found: missing' });
assert.throws(() => env.get('hash-update!')([h, 'missing', 5]), { name: 'SxprError', message: 'builtin: hash-update!: key not found: missing' });
assert.throws(() => env.get('hash-update!')([h, 'a', 5]), { name: 'SxprError', message: 'builtin: hash-update! expects a function, got 5' });
assert.throws(() => env.get('hash-update!')([h, 'a']), { name: 'SxprError', message: 'builtin: hash-update! expects 3 arguments, got 2' });
assert.throws(() => env.get('hash-update!')([h, 'a', env.get('car'), 1]), { name: 'SxprError', message: 'builtin: hash-update! expects 3 arguments, got 4' });
assert.throws(() => env.get('hash-update!')([5, 'a', env.get('car')]), { name: 'SxprError', message: 'builtin: hash-update! expects a hash map, got 5' });
assert.throws(() => env.get('hash-update!')([h, [1], env.get('car')]), { name: 'SxprError', message: 'builtin: hash-set!: unsupported key type: (1)' });
});

test('hash-clear!: empties and returns h; arity; receiver', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
env.get('hash-set!')([h, 'b', 2]);
const r = env.get('hash-clear!')([h]);
assert.strictEqual(r, h);
assert.strictEqual(env.get('hash-size')([h]), 0);
assert.deepStrictEqual(env.get('hash-keys')([h]), []);
assert.throws(() => env.get('hash-clear!')([]), { name: 'SxprError', message: 'builtin: hash-clear! expects 1 argument, got 0' });
assert.throws(() => env.get('hash-clear!')([h, 1]), { name: 'SxprError', message: 'builtin: hash-clear! expects 1 argument, got 2' });
assert.throws(() => env.get('hash-clear!')(['ab']), { name: 'SxprError', message: 'builtin: hash-clear! expects a hash map, got ab' });
});

test('hash-copy: new reference, equal entries, mutation independence, arity, receiver', () => {
const h = env.get('hash')([]);
env.get('hash-set!')([h, 'a', 1]);
env.get('hash-set!')([h, 'b', 2]);
const copy = env.get('hash-copy')([h]);
assert.notStrictEqual(copy, h);
assert.ok(copy instanceof HashMap);
assert.deepStrictEqual(env.get('hash->list')([copy]), env.get('hash->list')([h]));
env.get('hash-set!')([copy, 'z', 9]);
assert.strictEqual(env.get('hash-size')([h]), 2);
assert.strictEqual(env.get('hash-ref')([h, 'z']), false);
env.get('hash-set!')([h, 'w', 8]);
assert.strictEqual(env.get('hash-size')([copy]), 3);
assert.strictEqual(env.get('hash-ref')([copy, 'w']), false);
env.get('hash-remove!')([copy, 'a']);
assert.strictEqual(env.get('hash-ref')([h, 'a']), 1);
const empty = env.get('hash')([]);
const emptyCopy = env.get('hash-copy')([empty]);
assert.notStrictEqual(emptyCopy, empty);
assert.strictEqual(format(emptyCopy), '#<hashmap 0>');
assert.throws(() => env.get('hash-copy')([]), { name: 'SxprError', message: 'builtin: hash-copy expects 1 argument, got 0' });
assert.throws(() => env.get('hash-copy')([h, 1]), { name: 'SxprError', message: 'builtin: hash-copy expects 1 argument, got 2' });
assert.throws(() => env.get('hash-copy')([5]), { name: 'SxprError', message: 'builtin: hash-copy expects a hash map, got 5' });
});

test('runSource end-to-end: v16 hash section', () => {
const r1 = runSource('(define h (hash)) (hash-set! h "a" 1) (hash-set! h "b" 2) (str (hash-keys h))', { write: () => {} });
assert.strictEqual(r1[3], '(a b)');
const r2 = runSource('(define h (hash)) (hash-set! h "a" 1) (hash-set! h "b" 2) (str (hash-values h))', { write: () => {} });
assert.strictEqual(r2[3], '(1 2)');
});
