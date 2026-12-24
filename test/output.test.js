import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, runSource, evaluate, parseAll, tokenize } from '../src/index.js';

test('basic capture', async () => {
  const chunks = [];
  const results = runSource('(define s (with-output-to-string (display "hi") (display "there")))', { write: (s) => chunks.push(s) });
  assert.equal(results[0], 'hi\nthere\n');
  assert.equal(chunks.join(''), ''); // the swap is honored — the outer sink received nothing during the body
});

test('capture of display exact rendering', async () => {
  const results = runSource('(str (with-output-to-string (display 42) (display #t) (display (quote (1 2)))))');
  assert.equal(results[0], '42\n#t\n(1 2)\n');
});

test('zero-body error', async () => {
  assert.throws(() => runSource('(with-output-to-string)'), { name: 'SxprError', message: 'eval: with-output-to-string requires at least 1 body form' });
});

test('body throws — error propagates and the real sink is restored', async () => {
  const chunks = [];
  const env = installGlobals({ write: (s) => chunks.push(s) });
  assert.throws(() => evaluate(parseAll(tokenize('(with-output-to-string (display "a") (error "boom"))'))[0], env), { name: 'SxprError', message: 'user: boom' });
  evaluate(parseAll(tokenize('(display "z")'))[0], env);
  assert.equal(chunks.join(''), 'z\n'); // the partial capture "a\n" was discarded; only the post-restore "z\n" reaches the real sink
});

test('nested capture returns the inner string', async () => {
  const results = runSource('(str (with-output-to-string (display (with-output-to-string (display "x")))))');
  assert.equal(results[0], 'x\n\n'); // inner returns "x\n"; outer display writes "x\n" + "\n" into the outer buffer
});

test('capture with a fiber body that yields (evalGen path)', async () => {
  const results = runSource('(str (with-output-to-string (resume (fiber (display "x") (yield 1)))))');
  assert.equal(results[0], 'x\n'); // the fiber body runs through evalGen; its display reads the swapped sink
});
