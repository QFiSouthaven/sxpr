import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

test('assv: hit by number key', () => {
  assert.deepEqual(run('(assv 1 (quote ((1 a) (2 b))))').results[0], [1, new Sym('a')]);
});

test('assv: hit by symbol key', () => {
  assert.deepEqual(run('(assv (quote a) (quote ((a x) (b y))))').results[0], [new Sym('a'), new Sym('x')]);
});

test('assv: hit by string key', () => {
  assert.deepEqual(run('(assv "a" (quote (("a" x))))').results[0], ['a', new Sym('x')]);
});

test('assv: miss returns #f', () => {
  assert.equal(run('(assv 3 (quote ((1 a))))').results[0], false);
});

test('assv: non-array entries skipped', () => {
  assert.equal(run('(assv 1 (quote (5 6)))').results[0], false);
});

test('assv: vector key check', () => {
  assert.equal(run('(assv (vector) (quote ()))').results[0], false);
});

test('assv: direct call variants', () => {
  assert.deepEqual(env.get('assv')([1, [[1, new Sym('a')], [2, new Sym('b')]]]), [1, new Sym('a')]);
  assert.deepEqual(env.get('assv')(['a', [['a', new Sym('x')]]]), ['a', new Sym('x')]);
  assert.equal(env.get('assv')([3, [[1, new Sym('a')]]]), false);
});

test('assv: error rows', () => {
  const rows = [
    [[1], 'builtin: assv expects 2 arguments, got 1'],
    [[1, 5], 'builtin: assv expects a list, got 5'],
    [[1, [[1, new Sym('a')]], 2], 'builtin: assv expects 2 arguments, got 3']
  ];
  for (const [args, message] of rows) {
    assert.throws(() => env.get('assv')(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
});

test('assv: display capture', () => {
  const { capture } = run('(display (assv 1 (quote ((1 a) (2 b)))))');
  assert.equal(capture, '(1 a)\n');
});
