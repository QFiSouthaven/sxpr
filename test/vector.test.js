import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, format } from '../src/index.js';
import { Vector } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throwsBuiltin = (name, args, message) => { assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'builtin'); assert.equal(err.message, message); return true; }); };

test('Vector Construction', () => {
    const res1 = run('(vector 1 2 3)');
    assert.ok(res1.results[0] instanceof Vector);
    assert.deepEqual(res1.results[0].items, [1, 2, 3]);
    assert.equal(format(res1.results[0]), '#(1 2 3)');

    const res2 = run('(vector)');
    assert.ok(res2.results[0] instanceof Vector);
    assert.equal(format(res2.results[0]), '#()');

    const res3 = run('(vector "a" #t (quote x) (1))');
    assert.equal(format(res3.results[0]), '#(a #t x (1))');

    assert.equal(format(new Vector([1, 2])), '#(1 2)');
});

test('vector-ref hits', () => {
    const res1 = run('(define v (vector 1 2 3))\n(vector-ref v 0)');
    assert.equal(res1.results[1], 1);
    const res2 = run('(define v (vector 1 2 3))\n(vector-ref v 2)');
    assert.equal(res2.results[1], 3);
});

test('vector-ref errors', () => {
    const v = new Vector([1, 2, 3]);
    throwsBuiltin('vector-ref', [v], 'builtin: vector-ref expects 2 arguments, got 1');
    throwsBuiltin('vector-ref', [v, 0, 1], 'builtin: vector-ref expects 2 arguments, got 3');
    throwsBuiltin('vector-ref', [5, 0], 'builtin: vector-ref expects a vector, got 5');
    throwsBuiltin('vector-ref', ['ab', 0], 'builtin: vector-ref expects a vector, got ab');
    throwsBuiltin('vector-ref', [[1, 2], 0], 'builtin: vector-ref expects a vector, got (1 2)');
    throwsBuiltin('vector-ref', [v, 'x'], 'builtin: vector-ref expects an integer index, got x');
    throwsBuiltin('vector-ref', [v, 1.5], 'builtin: vector-ref expects an integer index, got 1.5');
    throwsBuiltin('vector-ref', [v, 3], 'builtin: vector-ref: index out of range: 3');
    throwsBuiltin('vector-ref', [v, -1], 'builtin: vector-ref: index out of range: -1');
});

test('vector-set! mutation and aliasing', () => {
    const v = new Vector([1, 2, 3]);
    assert.strictEqual(env.get('vector-set!')([v, 0, 9]), v);

    const res1 = run('(define v (vector 1 2 3))\n(vector-set! v 0 9)\n(str v)');
    assert.equal(res1.results[2], '#(9 2 3)');
    const res2 = run('(define v (vector 1 2 3))\n(vector-set! v 0 9)\n(vector-ref v 0)');
    assert.equal(res2.results[2], 9);

    throwsBuiltin('vector-set!', [v, 0], 'builtin: vector-set! expects 3 arguments, got 2');
    throwsBuiltin('vector-set!', [v, 0, 1, 2], 'builtin: vector-set! expects 3 arguments, got 4');
    throwsBuiltin('vector-set!', [5, 0, 1], 'builtin: vector-set! expects a vector, got 5');
    throwsBuiltin('vector-set!', [[1], 0, 1], 'builtin: vector-set! expects a vector, got (1)');
    throwsBuiltin('vector-set!', [v, 'x', 1], 'builtin: vector-set! expects an integer index, got x');
    throwsBuiltin('vector-set!', [v, 1.5, 1], 'builtin: vector-set! expects an integer index, got 1.5');
    throwsBuiltin('vector-set!', [v, 3, 1], 'builtin: vector-set!: index out of range: 3');
    throwsBuiltin('vector-set!', [v, -1, 1], 'builtin: vector-set!: index out of range: -1');
});

test('vector-length', () => {
    const res1 = run('(define v (vector 1 2 3))\n(vector-length v)');
    assert.equal(res1.results[1], 3);
    const res2 = run('(vector-length (vector))');
    assert.equal(res2.results[0], 0);

    throwsBuiltin('vector-length', [5], 'builtin: vector-length expects a vector, got 5');
    throwsBuiltin('vector-length', [], 'builtin: vector-length expects 1 argument, got 0');
    throwsBuiltin('vector-length', [new Vector([1, 2, 3]), 1], 'builtin: vector-length expects 1 argument, got 2');
});

test('vector->list', () => {
    const res1 = run('(vector->list (vector 1 2 3))');
    assert.deepEqual(res1.results[0], [1, 2, 3]);
    assert.equal(format(res1.results[0]), '(1 2 3)');
    const res2 = run('(vector->list (vector))');
    assert.deepEqual(res2.results[0], []);

    throwsBuiltin('vector->list', [5], 'builtin: vector->list expects a vector, got 5');
    throwsBuiltin('vector->list', [], 'builtin: vector->list expects 1 argument, got 0');
    throwsBuiltin('vector->list', [new Vector([1, 2, 3]), 1], 'builtin: vector->list expects 1 argument, got 2');
});

test('list->vector', () => {
    const res1 = run('(list->vector (quote (1 2)))');
    assert.ok(res1.results[0] instanceof Vector);
    assert.equal(format(res1.results[0]), '#(1 2)');
    const res2 = run('(list->vector (quote ()))');
    assert.ok(res2.results[0] instanceof Vector);
    assert.equal(format(res2.results[0]), '#()');

    throwsBuiltin('list->vector', [5], 'builtin: list->vector expects a list, got 5');
    throwsBuiltin('list->vector', ['ab'], 'builtin: list->vector expects a list, got ab');
    throwsBuiltin('list->vector', [new Vector([1, 2, 3])], 'builtin: list->vector expects a list, got #(1 2 3)');
    throwsBuiltin('list->vector', [[1], 2], 'builtin: list->vector expects 1 argument, got 2');
});

test('vector?', () => {
    const res1 = run('(vector? (vector))');
    assert.equal(res1.results[0], true);
    const res2 = run('(define v (vector 1 2 3))\n(vector? v)');
    assert.equal(res2.results[1], true);
    const res3 = run('(vector? (quote ()))');
    assert.equal(res3.results[0], false);
    assert.equal(run('(vector? 5)').results[0], false);
    assert.equal(run('(vector? "a")').results[0], false);
    assert.equal(run('(vector? (quote a))').results[0], false);
    assert.equal(run('(vector? (lambda (x) x))').results[0], false);

    throwsBuiltin('vector?', [], 'builtin: vector? expects 1 argument, got 0');
    throwsBuiltin('vector?', [1, 2], 'builtin: vector? expects 1 argument, got 2');
});

test('Check order', () => {
    // Receiver error reported, not index error
    throwsBuiltin('vector-set!', [5, 'x', 1], 'builtin: vector-set! expects a vector, got 5');
    // Arity error reported first
    throwsBuiltin('vector-ref', [new Vector([1, 2, 3]), 'x', 1], 'builtin: vector-ref expects 2 arguments, got 3');
});
