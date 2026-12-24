import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError, format } from '../src/index.js';
import { Fiber } from '../src/ast.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('format', async () => {
  const [f] = runSource('(define f (fiber (yield 1) (yield 2) 42))');
  assert.ok(f instanceof Fiber);
  assert.equal(f.state, 'new');
  assert.equal(format(f), '#<fiber new>');
});

test('resume walks the yields', async () => {
  const { results } = run('(define f (fiber (yield 1) (yield 2) 42)) (resume f) (resume f) (resume f)');
  assert.ok(results[0] instanceof Fiber);
  assert.equal(results[1], 1);
  assert.equal(results[2], 2);
  assert.equal(results[3], 42);
  assert.equal(results[0].state, 'done');
  assert.equal(run('(define f (fiber (yield 1) (yield 2) 42)) (resume f)').results[0].state, 'suspended');
  assert.equal(run('(define f (fiber (yield 1) (yield 2) 42)) (resume f) (resume f)').results[0].state, 'suspended');
  assert.equal(run('(define f (fiber (yield 1) (yield 2) 42)) (resume f) (resume f) (resume f)').results[0].state, 'done');
});

test('resume after done', async () => {
  throws('(define f (fiber 1)) (resume f) (resume f)', 'eval: resume: fiber is exhausted');
});

test('yield outside a fiber', async () => {
  throws('(yield 1)', 'eval: yield outside of fiber');
  throws('(yield)', 'eval: yield expects 1 argument, got 0');
  throws('(yield 1 2)', 'eval: yield expects 1 argument, got 2');
});

test('resume on a non-fiber', async () => {
  throws('(define x 5) (resume x)', 'eval: resume expects a fiber, got 5');
  throws('(resume (quote (1)))', 'eval: resume expects a fiber, got (1)');
  throws('(resume)', 'eval: resume expects 1 argument, got 0');
  throws('(define f (fiber 1)) (resume f 1)', 'eval: resume expects 1 argument, got 2');
});

test('empty-body fiber', async () => {
  const { results } = run('(define e (fiber)) (resume e)');
  assert.equal(results[1], false);
  assert.equal(results[0].state, 'done');
});

test('nested fiber', async () => {
  const { results } = run('(define o (fiber (resume (fiber 7)) (yield 8) 9)) (resume o) (resume o)');
  assert.ok(results[0] instanceof Fiber);
  assert.equal(results[1], 8);
  assert.equal(results[2], 9);
  assert.equal(results[0].state, 'done');
});

test('yield inside a for body', async () => {
  // (for (i 1 4) …) is half-open (SPEC §v0.4.3): i = 1, 2, 3 → the body yields
  // 1, 4, 9; the 4th resume returns the fiber's last body value, 99.
  const { results } = run('(define g (fiber (for (i 1 4) (yield (* i i))) 99)) (resume g) (resume g) (resume g) (resume g)');
  assert.equal(results[1], 1);
  assert.equal(results[2], 4);
  assert.equal(results[3], 9);
  assert.equal(results[4], 99);
});

test('define inside a fiber body is visible after resume', async () => {
  const { results } = run('(define f (fiber (define q 7) (yield 1))) (resume f) (str q)');
  assert.equal(results[2], '7');
});

test('reentrant resume', async () => {
  throws('(define g (fiber (resume g) 1)) (resume g)', 'eval: resume: fiber is already running');
});
