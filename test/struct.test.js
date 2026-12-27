// v0.72 — struct part 1 — the §v0.72.5 battery
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, tokenize, parseAll, evalProgram } from '../src/index.js';
import { Struct, Values, Exn, VOID, Sym, format } from '../src/ast.js';

const sink = [];
const env = installGlobals({ write: (s) => sink.push(s) });
const run = (src) => { sink.length = 0; evalProgram(parseAll(tokenize(src)), env); return sink.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('struct form — defines all four bindings, returns the constructor (#<builtin>) (§v0.72.5)', () => {
  run('(struct point (x y))');
  assert.strictEqual(typeof env.get('point'), 'function');
  assert.strictEqual(typeof env.get('point?'), 'function');
  assert.strictEqual(typeof env.get('point-x'), 'function');
  assert.strictEqual(typeof env.get('point-y'), 'function');
  assert.strictEqual(format(env.get('point')), '#<builtin>');
});

test('constructor — (point 3 4) → Struct + format + arity (§v0.72.5)', () => {
  const p = env.get('point')([3, 4]);
  assert.ok(p instanceof Struct);
  assert.strictEqual(p.name, 'point');
  assert.deepEqual(p.fields, [3, 4]);
  assert.strictEqual(format(p), '#<point 3 4>');
  assert.strictEqual(run('(define p2 (point 3 4)) (display p2)'), '#<point 3 4>\n');
  throws(() => env.get('point')([]), 'builtin: point expects 2 arguments, got 0');
  throws(() => env.get('point')([1, 2, 3]), 'builtin: point expects 2 arguments, got 3');
});

test('fieldless struct — (struct void-type ()) → (void-type) → #<void-type> + arity (§v0.72.5)', () => {
  run('(struct void-type ())');
  const v = env.get('void-type')([]);
  assert.ok(v instanceof Struct);
  assert.strictEqual(v.name, 'void-type');
  assert.deepEqual(v.fields, []);
  assert.strictEqual(format(v), '#<void-type>');
  throws(() => env.get('void-type')([1]), 'builtin: void-type expects 0 arguments, got 1');
});

test('predicate — point? #t/#f rows + arity (§v0.72.5)', () => {
  const p = env.get('point')([3, 4]);
  assert.strictEqual(env.get('point?')([p]), true);
  assert.strictEqual(env.get('point?')([5]), false);
  assert.strictEqual(env.get('point?')([new Sym('x')]), false);
  assert.strictEqual(env.get('point?')([VOID]), false);
  assert.strictEqual(env.get('point?')([new Values([1])]), false);
  assert.strictEqual(env.get('point?')([new Exn('boom')]), false);
  assert.strictEqual(env.get('point?')([new Struct('color', [1, 2, 3])]), false);
  throws(() => env.get('point?')([]), 'builtin: point? expects 1 argument, got 0');
  throws(() => env.get('point?')([p, p]), 'builtin: point? expects 1 argument, got 2');
});

test('accessors — point-x/point-y values + gates + arity (§v0.72.5)', () => {
  const p = env.get('point')([3, 4]);
  assert.strictEqual(env.get('point-x')([p]), 3);
  assert.strictEqual(env.get('point-y')([p]), 4);
  throws(() => env.get('point-x')([5]), 'builtin: point-x expects a point, got 5');
  throws(() => env.get('point-x')([new Struct('color', [1, 2, 3])]), 'builtin: point-x expects a point, got #<color 1 2 3>');
  throws(() => env.get('point-x')([]), 'builtin: point-x expects 1 argument, got 0');
  throws(() => env.get('point-x')([p, p]), 'builtin: point-x expects 1 argument, got 2');
});

test('validation — 4 rows at phase eval (§v0.72.5)', () => {
  throws(() => run('(struct 5 (x))'), 'eval: struct name must be a symbol, got 5', 'eval');
  throws(() => run('(struct point 5)'), 'eval: struct field list must be a list of symbols, got 5', 'eval');
  throws(() => run('(struct point (x 5))'), 'eval: struct field must be a symbol, got 5', 'eval');
  throws(() => run('(struct point (x x))'), 'eval: struct field duplicated: x', 'eval');
});

test('coexistence — color alongside point (§v0.72.5)', () => {
  run('(struct point (x y)) (struct color (r g b))');
  assert.strictEqual(env.get('point?')([new Struct('color', [1, 2, 3])]), false);
  assert.strictEqual(env.get('color?')([new Struct('point', [3, 4])]), false);
  assert.strictEqual(env.get('color-r')([new Struct('color', [1, 2, 3])]), 1);
  assert.strictEqual(env.get('point-x')([new Struct('point', [3, 4])]), 3);
});

test('redefinition — (struct point (a b)) overwrites all four bindings (§v0.72.5)', () => {
  run('(struct point (x y))');
  run('(struct point (a b))');
  const p = env.get('point')([1, 2]);
  assert.ok(p instanceof Struct);
  assert.strictEqual(format(p), '#<point 1 2>');
  assert.strictEqual(env.get('point-a')([p]), 1);
  assert.strictEqual(env.get('point-b')([p]), 2);
  assert.strictEqual(env.get('point-x')([p]), 1);
});
