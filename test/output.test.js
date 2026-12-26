import test from 'node:test';
import assert from 'node:assert/strict';
import { SxprError, installGlobals, runSource, evaluate, parseAll, tokenize, VOID } from '../src/index.js';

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

// v0.55 §v0.55.1–§v0.55.3 — displayln / writeln / printf (v0.49 port.test.js sink pattern)
const run = (src) => { const sink = []; const results = runSource(src, { write: (s) => sink.push(s) }); return { out: sink.join(''), results }; };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('displayln VALUE rows (§v0.55.1)', () => {
  const rows = [['(displayln 5)', '5\n'], ['(displayln "hi")', 'hi\n'], ['(displayln (quote (1 2)))', '(1 2)\n'], ['(displayln (void))', '#<void>\n']];
  for (const [src, expected] of rows) {
    const res = run(src);
    assert.strictEqual(res.out, expected);
    assert.strictEqual(res.results[0], VOID);
  }
});

test('display vs displayln cross-check (§v0.55.1)', () => {
  const d = run('(display 5)');
  assert.strictEqual(d.out, '5\n');
  assert.strictEqual(d.results[0], 5); // display returns its argument
  const dl = run('(displayln 5)');
  assert.strictEqual(dl.out, '5\n');
  assert.strictEqual(dl.results[0], VOID); // same sink '5\n', display returns 5 vs displayln returns VOID
});

test('writeln VALUE rows (§v0.55.2)', () => {
  const rows = [['(writeln "hi")', '"hi"\n'], ['(writeln 5)', '5\n'], ['(writeln (quote (1 2)))', '(1 2)\n'], ['(writeln (void))', '#<void>\n']];
  for (const [src, expected] of rows) {
    const res = run(src);
    assert.strictEqual(res.out, expected);
    assert.strictEqual(res.results[0], VOID);
  }
});

test('writeln vs write cross-check (§v0.55.2)', () => {
  const w = run('(write "hi")');
  const wl = run('(writeln "hi")');
  assert.strictEqual(w.out, '"hi"');
  assert.strictEqual(wl.out, '"hi"\n');
  assert.strictEqual(wl.out, w.out + '\n'); // sink equal modulo the newline
  assert.strictEqual(w.results[0], VOID);
  assert.strictEqual(wl.results[0], VOID);
});

test('printf VALUE rows (§v0.55.3)', () => {
  const rows = [['(printf "~a" 42)', '(format "~a" 42)'], ['(printf "~s" "hi")', '(format "~s" "hi")'], ['(printf "hello~n")', '(format "hello~n")'], ['(printf "~a~a" 1 2)', '(format "~a~a" 1 2)']];
  for (const [printfSrc, formatSrc] of rows) {
    const expected = runSource(formatSrc)[0];
    const res = run(printfSrc);
    assert.strictEqual(res.out, expected); // sink equals format's return for the same args
    assert.strictEqual(res.results[0], VOID);
  }
});

test('printf error rows (§v0.55.9)', () => {
  throws(() => run('(printf)'), 'builtin: printf expects at least 1 argument, got 0'); // at-least-1 arity, builtin phase
  throws(() => run('(printf 5)'), 'builtin: printf expects a string, got 5'); // raw rendering
});

test('displayln/writeln arity error rows (§v0.55.9)', () => {
  throws(() => run('(displayln)'), 'eval: displayln expects 1 argument, got 0', 'eval');
  throws(() => run('(displayln 1 2)'), 'eval: displayln expects 1 argument, got 2', 'eval');
  throws(() => run('(displayln 1 2 3)'), 'eval: displayln expects 1 argument, got 3', 'eval'); // displayln arity throws at phase 'eval' (the v0.1 checkArity quirk)
  throws(() => run('(writeln)'), 'builtin: writeln expects 1 argument, got 0');
  throws(() => run('(writeln 1 2)'), 'builtin: writeln expects 1 argument, got 2');
  throws(() => run('(writeln 1 2 3)'), 'builtin: writeln expects 1 argument, got 3'); // writeln arity is phase 'builtin'
});
