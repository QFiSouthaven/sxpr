// v0.73 — struct part 2 — the mutators — the §v0.73.3 battery
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, tokenize, parseAll, evalProgram } from '../src/index.js';
import { Struct, VOID, format } from '../src/ast.js';

const sink = [];
const env = installGlobals({ write: (s) => sink.push(s) });
const run = (src) => { sink.length = 0; evalProgram(parseAll(tokenize(src)), env); return sink.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('mutators — (struct point (x y)) defines set-point-x! and set-point-y! (§v0.73.3)', () => {
  run('(struct point (x y))');
  assert.strictEqual(typeof env.get('set-point-x!'), 'function');
  assert.strictEqual(typeof env.get('set-point-y!'), 'function');
});

test('set-point-x! — returns the assigned value (NOT VOID), mutates, formats (§v0.73.3)', () => {
  run('(struct point (x y)) (define p (point 3 4))');
  const p = env.get('p');
  assert.ok(p instanceof Struct);
  assert.strictEqual(env.get('set-point-x!')([p, 9]), 9);
  assert.strictEqual(env.get('point-x')([p]), 9);
  assert.strictEqual(format(p), '#<point 9 4>');
});

test('set-point-y! — returns 8, mutates, formats (§v0.73.3)', () => {
  run('(struct point (x y)) (define p (point 3 4))');
  const p = env.get('p');
  assert.strictEqual(env.get('set-point-y!')([p, 8]), 8);
  assert.strictEqual(env.get('point-y')([p]), 8);
  assert.strictEqual(format(p), '#<point 3 8>');
});

test('aliasing — two names share the fields array (§v0.73.3)', () => {
  run('(struct point (x y)) (define p (point 3 4)) (define q p)');
  const p = env.get('p');
  const q = env.get('q');
  env.get('set-point-x!')([p, 9]);
  assert.strictEqual(env.get('point-x')([q]), 9);
});

test('set-point-x! — arity rows (§v0.73.3)', () => {
  run('(struct point (x y)) (define p (point 3 4))');
  const p = env.get('p');
  throws(() => env.get('set-point-x!')([p]), 'builtin: set-point-x! expects 2 arguments, got 1');
  throws(() => env.get('set-point-x!')([p, 1, 2]), 'builtin: set-point-x! expects 2 arguments, got 3');
});

test('set-point-x! — wrong-type gate (§v0.73.3)', () => {
  run('(struct point (x y))');
  throws(() => env.get('set-point-x!')([5, 1]), 'builtin: set-point-x! expects a point, got 5');
});

test('set-point-x! — other-struct gate (§v0.73.3)', () => {
  run('(struct point (x y)) (struct color (r g b))');
  throws(() => env.get('set-point-x!')([new Struct('color', [1, 2, 3]), 1]), 'builtin: set-point-x! expects a point, got #<color 1 2 3>');
});

test('fieldless struct — defines no mutators (§v0.73.3)', () => {
  run('(struct void-type ())');
  throws(() => env.get('set-void-type-!'), 'eval: unbound symbol: set-void-type-!', 'eval');
});

test('v0.72 regression — constructor/predicate/arity rows re-run (§v0.73.3)', () => {
  run('(struct point (x y))');
  const p = env.get('point')([3, 4]);
  assert.strictEqual(format(p), '#<point 3 4>');
  assert.strictEqual(env.get('point?')([5]), false);
  throws(() => env.get('point')([1, 2, 3]), 'builtin: point expects 2 arguments, got 3');
});
