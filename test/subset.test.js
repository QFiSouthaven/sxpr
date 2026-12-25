// v0.35 §v0.35.3 — subset?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('subset? VALUE rows', () => {
  const rows = [
    [[[1, 2], [1, 2, 3]], true, '(display (subset? (quote (1 2)) (quote (1 2 3))))', '#t\n'],
    [[[1, 4], [1, 2, 3]], false, '(display (subset? (quote (1 4)) (quote (1 2 3))))', '#f\n'],
    [[[], []], true, '(display (subset? (quote ()) (quote ())))', '#t\n'],
    [[[], [1]], true, '(display (subset? (quote ()) (quote (1))))', '#t\n'],
    [[[1], []], false, '(display (subset? (quote (1)) (quote ())))', '#f\n'],
    [[[1, 1], [1]], true, '(display (subset? (quote (1 1)) (quote (1))))', '#t\n'],
    [[[new Sym('a')], ['a']], false, '(display (subset? (quote (a)) (list "a")))', '#f\n']
  ];

  for (const [args, expectedVal, src, expectedOut] of rows) {
    assert.strictEqual(env.get('subset?')(args), expectedVal);
    assert.strictEqual(run(src), expectedOut);
  }
});

test('subset? ERROR rows', () => {
  const directRows = [
    [[[1]], 'builtin: subset? expects 2 arguments, got 1'],
    [[[1], [2], 3], 'builtin: subset? expects 2 arguments, got 3'],
    [[], 'builtin: subset? expects 2 arguments, got 0'],
    [[5, [1]], 'builtin: subset? expects a list, got 5'],
    [[5, 5], 'builtin: subset? expects a list, got 5'],
    [[[1], 5], 'builtin: subset? expects a list, got 5'],
    [[new Vector([1]), [2]], 'builtin: subset? expects a list, got #(1)'],
    [[[1], new Vector([2])], 'builtin: subset? expects a list, got #(2)']
  ];

  for (const [args, msg] of directRows) {
    assert.throws(() => env.get('subset?')(args), { name: 'SxprError', message: msg });
  }

  const runSourceRows = [
    ['(subset? 5 (quote (1)))', 'builtin: subset? expects a list, got 5'],
    ['(subset? (quote (1)) 5)', 'builtin: subset? expects a list, got 5'],
    ['(subset? (vector 1) (quote ()))', 'builtin: subset? expects a list, got #(1)'],
    ['(subset? (quote (1)))', 'builtin: subset? expects 2 arguments, got 1']
  ];

  for (const [src, msg] of runSourceRows) {
    assert.throws(() => runSource(src), { name: 'SxprError', message: msg });
  }
});
