// v0.58 §v0.58.1–§v0.58.3 — list* / append* / make-hash
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { HashMap } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('list* — value rows (§v0.58.1)', () => {
  assert.deepEqual(env.get('list*')([1, 2]), [1, 2]);
  assert.deepEqual(env.get('list*')([1, [2, 3]]), [1, 2, 3]);
  assert.deepEqual(env.get('list*')([1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(env.get('list*')([[1, 2]]), [1, 2]);
  assert.strictEqual(env.get('list*')([1]), 1);

  assert.strictEqual(run('(display (list* 1 2))'), '(1 2)\n');
  assert.strictEqual(run('(display (list* 1 (quote (2 3))))'), '(1 2 3)\n');
  assert.strictEqual(run('(display (list* 1 2 3))'), '(1 2 3)\n');
  assert.strictEqual(run('(display (list* (quote (1 2))))'), '(1 2)\n');
  assert.strictEqual(run('(display (list* 1))'), '1\n');
  assert.strictEqual(run('(define x (list* 1 2)) (display x)'), '(1 2)\n');
});

test('list* — arity row (§v0.58.1)', () => {
  throws(() => env.get('list*')([]), 'builtin: list* expects at least 1 argument, got 0');
  throws(() => run('(list*)'), 'builtin: list* expects at least 1 argument, got 0');
});

test('append* — value rows (§v0.58.2)', () => {
  assert.deepEqual(env.get('append*')([[1], [2, 3]]), [1, 2, 3]);
  assert.deepEqual(env.get('append*')([[1], 2]), [1, 2]);
  assert.deepEqual(env.get('append*')([]), []);
  assert.strictEqual(env.get('append*')([1]), 1);
  assert.deepEqual(env.get('append*')([[1, 2]]), [1, 2]);

  assert.strictEqual(run('(display (append* (quote (1)) (quote (2 3))))'), '(1 2 3)\n');
  assert.strictEqual(run('(display (append* (quote (1)) 2))'), '(1 2)\n');
  assert.strictEqual(run('(display (append*))'), '()\n');
  assert.strictEqual(run('(display (append* 1))'), '1\n');
  assert.strictEqual(run('(display (append* (quote (1 2))))'), '(1 2)\n');
  assert.strictEqual(run('(define y (append* (quote (1)) (quote (2 3)))) (display y)'), '(1 2 3)\n');
});

test('make-hash — value + arity + roundtrip rows (§v0.58.3)', () => {
  const h = env.get('make-hash')([]);
  assert.ok(h instanceof HashMap);
  throws(() => env.get('make-hash')([1]), 'builtin: make-hash expects 0 arguments, got 1');
  throws(() => run('(make-hash 1)'), 'builtin: make-hash expects 0 arguments, got 1');
  assert.strictEqual(env.get('hash-size')([env.get('make-hash')([])]), 0);
  assert.strictEqual(run('(define h (make-hash)) (display (hash-size h))'), '0\n');
  const h2 = env.get('make-hash')([]);
  env.get('hash-set!')([h2, 'k', 42]);
  assert.strictEqual(env.get('hash-ref')([h2, 'k']), 42);
  const r = runSource("(define h (make-hash)) (hash-set! h (quote k) 42) (hash-ref h (quote k))", { write: () => {} });
  assert.strictEqual(r[2], 42);
});
