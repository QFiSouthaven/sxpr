import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, Sym, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

test('first calls render g1 then x2 (shared counter)', () => {
  const g1 = env.get('gensym')([]);
  assert.ok(g1 instanceof Sym);
  assert.equal(format(g1), 'g1');
  const x2 = env.get('gensym')(['x']);
  assert.equal(format(x2), 'x2'); // shared counter continues across prefixes — NOT x1
  const g3 = env.get('gensym')([]);
  assert.equal(format(g3), 'g3');
});

test('uniqueness across calls', () => {
  const names = [
    format(env.get('gensym')([])),
    format(env.get('gensym')(['p'])),
    format(env.get('gensym')([])),
    format(env.get('gensym')(['p'])),
    format(env.get('gensym')([])),
  ]; // counter now at 4..8 → ['g4','p5','g6','p7','g8']
  assert.equal(new Set(names).size, 5); // all 5 names pairwise distinct
  assert.match(names[0], /^g\d+$/);
  assert.match(names[1], /^p\d+$/);
  assert.match(names[2], /^g\d+$/);
  assert.match(names[3], /^p\d+$/);
  assert.match(names[4], /^g\d+$/);
});

test('shared counter across different prefixes (relative increments)', () => {
  const n1 = Number(format(env.get('gensym')(['a'])).slice(1));
  const n2 = Number(format(env.get('gensym')(['b'])).slice(1));
  const n3 = Number(format(env.get('gensym')(['a'])).slice(1));
  assert.equal(n2, n1 + 1);
  assert.equal(n3, n2 + 1); // one counter shared by ALL prefixes; prefix changes, number does not reset
});

test('arity error', () => {
  const before = Number(format(env.get('gensym')(['z'])).slice(1)); // 12 — last successful call before the failures
  const rows = [
    [['a', 'b'], 'builtin: gensym expects at most 1 argument, got 2'],
    [['a', 'b', 'c'], 'builtin: gensym expects at most 1 argument, got 3'],
  ];
  for (const [args, message] of rows) {
    assert.throws(() => env.get('gensym')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
  // failed calls consumed no counter number — the next successful call's number equals the previous + 1
  const after = Number(format(env.get('gensym')(['z'])).slice(1)); // 13
  assert.equal(after, before + 1);
});

test('non-string prefix error', () => {
  const rows = [
    [[5], 'builtin: gensym expects a string prefix, got 5'],
    [[true], 'builtin: gensym expects a string prefix, got #t'],
    [[new Sym('x')], 'builtin: gensym expects a string prefix, got x'],
  ];
  for (const [args, message] of rows) {
    assert.throws(() => env.get('gensym')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
  // the arity check precedes the type check, so (gensym 5 6) reports the arity error (already covered in test 4)
});

test('format renders the name / display capture', () => {
  const { results, capture } = run('(display (gensym))');
  assert.equal(capture, format(results[0]) + '\n');
  assert.match(format(results[0]), /^g\d+$/); // the value formats as its name — prints as g7 etc.
});
