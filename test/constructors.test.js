// v0.54 §v0.54.3–§v0.54.4 — make-list, make-vector
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throwsBuiltin = (name, args, message) => { assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'builtin'); assert.equal(err.message, message); return true; }); };

test('make-list value rows', async (t) => {
  const cases = [
    [3, 'ab', '(ab ab ab)', '(display (make-list 3 "ab"))', '(ab ab ab)\n'],
    [0, 9, '()', '(display (make-list 0 9))', '()\n'],
    [2, true, '(#t #t)', '(display (make-list 2 #t))', '(#t #t)\n'],
    [1, new Sym('a'), '(a)', '(display (make-list 1 (quote a)))', '(a)\n'],
    [4, 1.5, '(1.5 1.5 1.5 1.5)', '(display (make-list 4 1.5))', '(1.5 1.5 1.5 1.5)\n'],
    [2, [1], '((1) (1))', '(display (make-list 2 (quote (1))))', '((1) (1))\n']
  ];
  for (const [n, x, expected, src, expectedOut] of cases) {
    assert.equal(format(env.get('make-list')([n, x])), expected);
    assert.equal(run(src), expectedOut);
  }
});

test('makeList ≡ replicate cross-check', async (t) => {
  const pairs = [[3, 'ab'], [0, 9], [2, true], [1, new Sym('a')], [4, 1.5], [2, [1]]];
  for (const [n, x] of pairs) {
    assert.deepStrictEqual(env.get('make-list')([n, x]), env.get('replicate')([n, x]));
  }
  assert.equal(run('(display (make-list 3 "ab"))'), '(ab ab ab)\n');
  assert.equal(run('(display (replicate 3 "ab"))'), '(ab ab ab)\n');
});

test('make-vector value rows', async (t) => {
  const cases = [
    [2, 0, '#(0 0)', '(display (make-vector 2 0))', '#(0 0)\n'],
    [0, 9, '#()', '(display (make-vector 0 9))', '#()\n'],
    [3, 'ab', '#(ab ab ab)', '(display (make-vector 3 "ab"))', '#(ab ab ab)\n']
  ];
  for (const [n, x, expected, src, expectedOut] of cases) {
    assert.equal(format(env.get('make-vector')([n, x])), expected);
    assert.equal(run(src), expectedOut);
  }
});

test('make-list / make-vector §v0.54.6 error rows', async (t) => {
  throwsBuiltin('make-list', [], 'builtin: make-list expects 2 arguments, got 0');
  throwsBuiltin('make-list', [1], 'builtin: make-list expects 2 arguments, got 1');
  throwsBuiltin('make-list', [1, 2, 3], 'builtin: make-list expects 2 arguments, got 3');
  assert.throws(() => runSource('(make-list 1)'), { name: 'SxprError', message: 'builtin: make-list expects 2 arguments, got 1' });

  throwsBuiltin('make-list', [1.5, 'x'], 'builtin: make-list expects a non-negative integer, got 1.5');
  throwsBuiltin('make-list', [-1, 'x'], 'builtin: make-list expects a non-negative integer, got -1');
  throwsBuiltin('make-list', ['x', 1], 'builtin: make-list expects a non-negative integer, got x');

  throwsBuiltin('make-vector', [], 'builtin: make-vector expects 2 arguments, got 0');
  throwsBuiltin('make-vector', [1], 'builtin: make-vector expects 2 arguments, got 1');
  throwsBuiltin('make-vector', [1, 2, 3], 'builtin: make-vector expects 2 arguments, got 3');
  assert.throws(() => runSource('(make-vector 1)'), { name: 'SxprError', message: 'builtin: make-vector expects 2 arguments, got 1' });

  throwsBuiltin('make-vector', [1.5, 0], 'builtin: make-vector expects a non-negative integer, got 1.5');
  throwsBuiltin('make-vector', [-1, 0], 'builtin: make-vector expects a non-negative integer, got -1');
  throwsBuiltin('make-vector', ['x', 0], 'builtin: make-vector expects a non-negative integer, got x');
});
