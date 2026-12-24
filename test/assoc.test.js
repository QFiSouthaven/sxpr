import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

test('assoc: hit by number key', () => {
  assert.deepEqual(env.get('assoc')([2, [[1, new Sym('a')], [2, new Sym('b')]]]), [2, new Sym('b')]);
  assert.deepEqual(run('(assoc 2 (list (list 1 "a") (list 2 "b")))').results[0], [2, 'b']);
});

test('assoc: hit by string key', () => {
  assert.deepEqual(run('(assoc "y" (list (list "x" 1) (list "y" 2)))').results[0], ['y', 2]);
  assert.deepEqual(env.get('assoc')([new Sym('k'), [[new Sym('k'), 'v']]]), [new Sym('k'), 'v']);
});

test('assoc: hit by list key', () => {
  assert.deepEqual(run('(assoc (quote (1 2)) (list (list (quote (1 2)) "v")))').results[0], [[1, 2], 'v']);
  assert.equal(run('(assoc (quote (1 2)) (list (list (quote (1 2 3)) "v")))').results[0], false);
});

test('assoc: miss returns #f', () => {
  assert.equal(run('(assoc 9 (list (list 1 "a")))').results[0], false);
  assert.equal(env.get('assoc')([9, []]), false);
});

test('assoc: non-list elements skipped', () => {
  assert.deepEqual(run('(assoc 1 (list 5 "z" (quote (1 a))))').results[0], [1, new Sym('a')]);
  assert.deepEqual(run('(assoc 1 (list (list) (list 1 "a")))').results[0], [1, 'a']);
});

test('assoc: non-list alist errors', () => {
  const rows = [
    [[1, 5], 'builtin: assoc expects a list, got 5'],
    [[1, 'ab'], 'builtin: assoc expects a list, got ab'],
    [[1, true], 'builtin: assoc expects a list, got #t'],
    [[1, new Sym('x')], 'builtin: assoc expects a list, got x']
  ];
  for (const [args, message] of rows) {
    assert.throws(() => env.get('assoc')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
});

test('assoc: arity errors', () => {
  const rows = [
    [[1], 'builtin: assoc expects 2 arguments, got 1'],
    [[], 'builtin: assoc expects 2 arguments, got 0'],
    [[1, [], 2], 'builtin: assoc expects 2 arguments, got 3']
  ];
  for (const [args, message] of rows) {
    assert.throws(() => env.get('assoc')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
});

test('assoc: display capture', () => {
  const { capture } = run('(display (assoc 2 (list (list 1 "a") (list 2 "b"))))');
  assert.equal(capture, '(2 b)\n');
});
