import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

test('string comparisons: values', () => {
  const VALUE = [
    ['string=?', ['ab', 'ab'], true],
    ['string=?', ['ab', 'AB'], false],
    ['string=?', ['', ''], true],
    ['string<?', ['Z', 'a'], true],
    ['string<?', ['a', 'ab'], true],
    ['string<?', ['', 'a'], true],
    ['string<?', ['a', ''], false],
    ['string<?', ['ab', 'ab'], false],
    ['string>?', ['a', 'Z'], true],
    ['string>?', ['ab', 'a'], true],
    ['string>?', ['', 'a'], false],
    ['string>?', ['ab', 'ab'], false],
    ['string<=?', ['ab', 'ab'], true],
    ['string<=?', ['Z', 'a'], true],
    ['string<=?', ['a', ''], false],
    ['string<=?', ['', ''], true],
    ['string>=?', ['ab', 'ab'], true],
    ['string>=?', ['a', 'Z'], true],
    ['string>=?', ['ab', 'a'], true],
    ['string>=?', ['', 'a'], false],
    ['string>=?', ['a', 'ab'], false]
  ];
  for (const [name, args, expected] of VALUE) {
    assert.equal(env.get(name)(args), expected);
  }
});

test('string comparisons: errors', () => {
  const ERRORS = [
    ['string=?', [], 'builtin: string=? expects 2 arguments, got 0'],
    ['string=?', ['a'], 'builtin: string=? expects 2 arguments, got 1'],
    ['string=?', ['a', 'b', 'c'], 'builtin: string=? expects 2 arguments, got 3'],
    ['string=?', [5, 'a'], 'builtin: string=? expects two strings, got 5'],
    ['string=?', ['a', 5], 'builtin: string=? expects two strings, got 5'],
    ['string<?', [], 'builtin: string<? expects 2 arguments, got 0'],
    ['string<?', ['a'], 'builtin: string<? expects 2 arguments, got 1'],
    ['string<?', ['a', 'b', 'c'], 'builtin: string<? expects 2 arguments, got 3'],
    ['string<?', ['a', true], 'builtin: string<? expects two strings, got #t'],
    ['string<?', [5, 'a'], 'builtin: string<? expects two strings, got 5'],
    ['string>?', [], 'builtin: string>? expects 2 arguments, got 0'],
    ['string>?', ['a'], 'builtin: string>? expects 2 arguments, got 1'],
    ['string>?', ['a', 'b', 'c'], 'builtin: string>? expects 2 arguments, got 3'],
    ['string>?', [[1], 'a'], 'builtin: string>? expects two strings, got (1)'],
    ['string>?', ['a', 5], 'builtin: string>? expects two strings, got 5'],
    ['string<=?', [], 'builtin: string<=? expects 2 arguments, got 0'],
    ['string<=?', ['a'], 'builtin: string<=? expects 2 arguments, got 1'],
    ['string<=?', ['a', 'b', 'c'], 'builtin: string<=? expects 2 arguments, got 3'],
    ['string<=?', [5, 6], 'builtin: string<=? expects two strings, got 5'],
    ['string<=?', ['a', true], 'builtin: string<=? expects two strings, got #t'],
    ['string>=?', [], 'builtin: string>=? expects 2 arguments, got 0'],
    ['string>=?', ['a'], 'builtin: string>=? expects 2 arguments, got 1'],
    ['string>=?', ['a', 'b', 'c'], 'builtin: string>=? expects 2 arguments, got 3'],
    ['string>=?', [true, 'a'], 'builtin: string>=? expects two strings, got #t'],
    ['string>=?', ['a', [1]], 'builtin: string>=? expects two strings, got (1)']
  ];
  for (const [name, args, message] of ERRORS) {
    assert.throws(() => env.get(name)(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  }
});

test('string comparisons: end to end', () => {
  const { results, capture } = run('(display (string<? "Z" "a"))');
  assert.equal(capture, '#t\n');
  assert.equal(results[0], true);
});
