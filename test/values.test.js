// v0.70 — the values protocol (values, quotient/remainder, define-values, let-values)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Values, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const evalResult = (src) => runSource(src).at(-1);
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('values — variadic constructor + format rows (§v0.70.2)', () => {
  const v = env.get('values')([1, 2]);
  assert.ok(v instanceof Values);
  assert.deepStrictEqual(v.values, [1, 2]);
  assert.strictEqual(format(v), '#<values 1 2>');
  assert.strictEqual(run('(define v (values 1 2)) (display v)'), '#<values 1 2>\n');
  assert.strictEqual(format(env.get('values')([])), '#<values>');
  assert.strictEqual(run('(display (values))'), '#<values>\n');
  assert.strictEqual(format(env.get('values')([1])), '#<values 1>');
  assert.strictEqual(run('(display (values 1))'), '#<values 1>\n');
  assert.strictEqual(format(env.get('values')(['x', 2])), '#<values x 2>');
  assert.strictEqual(format(env.get('values')([1, 2, 3])), '#<values 1 2 3>');
  assert.strictEqual(format(new Values([])), '#<values>');
  assert.strictEqual(format(new Values([1, 2])), '#<values 1 2>');
});

test('quotient/remainder — pair + arity + gate + consistency (§v0.70.3)', () => {
  const qr = env.get('quotient/remainder')([7, 2]);
  assert.ok(qr instanceof Values);
  assert.strictEqual(format(qr), '#<values 3 1>');
  assert.strictEqual(run('(display (quotient/remainder 7 2))'), '#<values 3 1>\n');
  assert.strictEqual(format(env.get('quotient/remainder')([-7, 2])), '#<values -3 -1>');
  assert.strictEqual(format(env.get('quotient/remainder')([7, 0])), '#<values Infinity NaN>');
  throws(() => env.get('quotient/remainder')([]), 'builtin: quotient/remainder expects 2 arguments, got 0');
  throws(() => env.get('quotient/remainder')([7]), 'builtin: quotient/remainder expects 2 arguments, got 1');
  throws(() => env.get('quotient/remainder')([1, 2, 3]), 'builtin: quotient/remainder expects 2 arguments, got 3');
  throws(() => env.get('quotient/remainder')(['x', 2]), 'builtin: quotient/remainder expects numbers, got "x"');
  throws(() => env.get('quotient/remainder')([1, 'x']), 'builtin: quotient/remainder expects numbers, got "x"');
  throws(() => env.get('quotient/remainder')([1, true]), 'builtin: quotient/remainder expects numbers, got #t');
  throws(() => env.get('quotient/remainder')([1, []]), 'builtin: quotient/remainder expects numbers, got ()');
  for (const [a, b] of [[7, 2], [10, 3], [-7, 2], [7, -2], [10, 5], [1, 3], [-10, -3]]) {
    const p = env.get('quotient/remainder')([a, b]);
    assert.strictEqual(p.values[0], env.get('quotient')([a, b]));
    assert.strictEqual(p.values[1], env.get('remainder')([a, b]));
  }
});

test('define-values — multi-name, single-name, return value (§v0.70.4)', () => {
  const dv = evalResult('(define-values (q r) (quotient/remainder 7 2))');
  assert.ok(dv instanceof Values);
  assert.strictEqual(format(dv), '#<values 3 1>');
  assert.strictEqual(evalResult('(define-values (x) 5)'), 5);
  assert.strictEqual(run('(define-values (x) 5) (display x)'), '5\n');
  assert.strictEqual(run('(define-values (a b) (values 8 9)) (display a) (display b)'), '8\n9\n');
});

test('define-values — error rows at phase eval (§v0.70.7)', () => {
  throws(() => runSource('(define-values 5 1)'), 'eval: define-values bindings must be a list of symbols, got 5', 'eval');
  throws(() => runSource('(define-values (a 5) 1)'), 'eval: define-values bindings must be a list of symbols, got (a 5)', 'eval');
  throws(() => runSource('(define-values (a b) (values 8))'), 'eval: define-values: expected 2 values, got 1', 'eval');
  throws(() => runSource('(define-values (a b) 5)'), 'eval: define-values: expected 2 values, got 1', 'eval');
  throws(() => runSource('(define-values (a b))'), 'eval: cannot evaluate: undefined', 'eval');
});

test('let-values — paren binding form, scope, empty body (§v0.70.5)', () => {
  assert.strictEqual(evalResult('(let-values (((a b) (values 8 9))) (+ a b))'), 17);
  assert.strictEqual(evalResult('(let-values (((x) 5)) x)'), 5);
  assert.strictEqual(run('(let-values (((x) 5)) (display x))'), '5\n');
  assert.strictEqual(evalResult('(let-values (((a b) (values 1 2))))'), false);
  throws(() => runSource('(let-values (((a b) (values 8 9))) (+ a b)) (display a)'), 'eval: unbound symbol: a', 'eval');
});

test('let-values — pair-validation + arity-mismatch rows at phase eval (§v0.70.7)', () => {
  throws(() => runSource('(let-values)'), 'eval: let-values expects at least 2 arguments, got 0', 'eval');
  throws(() => runSource('(let-values 5 1)'), 'eval: let-values expects a list of bindings, got 5', 'eval');
  throws(() => runSource('(let-values ((5 5)) 1)'), 'eval: let-values binding must be a ([symbols…] expr) pair, got (5 5)', 'eval');
  throws(() => runSource('(let-values (((a b) 5)) a)'), 'eval: let-values: expected 2 values, got 1', 'eval');
});
