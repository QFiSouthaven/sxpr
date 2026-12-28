// v0.49 §v0.49.1–§v0.49.3 — write / print / newline (the Racket port trio)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, VOID } from '../src/index.js';

const run = (src) => { const sink = []; const results = runSource(src, { write: (s) => sink.push(s) }); return { out: sink.join(''), results }; };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('write VALUE rows (§v0.49.1)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  assert.strictEqual(env.get('write')(['ab']), VOID);
  assert.strictEqual(env.get('write')([[1, 2]]), VOID);
  assert.strictEqual(env.get('write')([[]]), VOID);
  assert.strictEqual(env.get('write')([5]), VOID);
  assert.strictEqual(env.get('write')([true]), VOID);
  assert.strictEqual(env.get('write')([VOID]), VOID);
  assert.deepEqual(sink, ['"ab"', '(1 2)', '()', '5', '#t', '#<void>']);
  const rows = [
    ['(write "ab")', '"ab"'],
    ['(write (quote (1 2)))', '(1 2)'],
    ['(write (quote ()))', '()'],
    ['(write 5)', '5'],
    ['(write #t)', '#t'],
    ['(write (void))', '#<void>']
  ];
  for (const [src, expected] of rows) {
    const res = run(src);
    assert.strictEqual(res.out, expected);
    assert.strictEqual(res.results[0], VOID);
  }
});

test('print VALUE rows (§v0.49.2)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  assert.strictEqual(env.get('print')(['hi']), VOID);
  assert.strictEqual(env.get('print')([5]), VOID);
  assert.strictEqual(env.get('print')([true]), VOID);
  assert.strictEqual(env.get('print')([[]]), VOID);
  assert.strictEqual(env.get('print')(['a"b']), VOID);
  assert.deepEqual(sink, ['"hi"', '5', '#t', '()', '"a\\"b"']);
  const rows = [
    ['(print "hi")', '"hi"'],
    ['(print 5)', '5'],
    ['(print #t)', '#t'],
    ['(print (quote ()))', '()'],
    ['(print "a\\"b")', '"a\\"b"']
  ];
  for (const [src, expected] of rows) {
    const res = run(src);
    assert.strictEqual(res.out, expected);
    assert.strictEqual(res.results[0], VOID);
  }
});

test('newline VALUE rows (§v0.49.3)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  assert.strictEqual(env.get('newline')([]), VOID);
  assert.deepEqual(sink, ['\n']);
  const r = run('(newline)');
  assert.strictEqual(r.out, '\n');
  assert.strictEqual(r.results[0], VOID);
});

test('void? cross-check rows', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  assert.strictEqual(env.get('void?')([env.get('write')(['x'])]), true);
  assert.strictEqual(env.get('void?')([env.get('print')(['x'])]), true);
  assert.strictEqual(env.get('void?')([env.get('newline')([])]), true);
  assert.deepEqual(sink, ['"x"', '"x"', '\n']);
  assert.strictEqual(run('(display (void? (write "x")))').out, '"x"#t\n');
  assert.strictEqual(run('(display (void? (print "x")))').out, '"x"#t\n');
  assert.strictEqual(run('(display (void? (newline)))').out, '\n#t\n');
});

test('print ≡ write cross-check (§v0.49.2 pinned pair set)', () => {
  const vals = ['ab', '', 'a"b', 5, true, [1, 2], [], VOID];
  for (const v of vals) {
    const sink = [];
    const env = installGlobals({ write: (s) => sink.push(s) });
    assert.strictEqual(env.get('write')([v]), VOID);
    assert.strictEqual(env.get('print')([v]), VOID);
    assert.equal(sink.length, 2);
    assert.equal(sink[1], sink[0]);
  }
});

test('write ERROR rows (§v0.49.5)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  throws(() => env.get('write')([]), 'builtin: write expects 1 argument, got 0');
  throws(() => runSource('(write)'), 'builtin: write expects 1 argument, got 0');
  throws(() => env.get('write')([1, 2]), 'builtin: write expects 1 argument, got 2');
  throws(() => runSource('(write 1 2)'), 'builtin: write expects 1 argument, got 2');
  throws(() => env.get('write')([1, 2, 3]), 'builtin: write expects 1 argument, got 3');
  throws(() => runSource('(write 1 2 3)'), 'builtin: write expects 1 argument, got 3');
});

test('print ERROR rows (§v0.49.5)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  throws(() => env.get('print')([]), 'builtin: print expects 1 argument, got 0');
  throws(() => runSource('(print)'), 'builtin: print expects 1 argument, got 0');
  throws(() => env.get('print')([1, 2]), 'builtin: print expects 1 argument, got 2');
  throws(() => runSource('(print 1 2)'), 'builtin: print expects 1 argument, got 2');
  throws(() => env.get('print')([1, 2, 3]), 'builtin: print expects 1 argument, got 3');
  throws(() => runSource('(print 1 2 3)'), 'builtin: print expects 1 argument, got 3');
});

test('newline ERROR rows (§v0.49.5)', () => {
  const sink = [];
  const env = installGlobals({ write: (s) => sink.push(s) });
  throws(() => env.get('newline')([1]), 'builtin: newline expects a port, got 1');
  throws(() => runSource('(newline 1)'), 'builtin: newline expects a port, got 1');
  throws(() => env.get('newline')([1, 2]), 'builtin: newline expects at most 1 argument, got 2');
  throws(() => runSource('(newline 1 2)'), 'builtin: newline expects at most 1 argument, got 2');
});
