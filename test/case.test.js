import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError, installGlobals, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };

const throwsEval = (src, message) => {
  assert.throws(() => run(src), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'eval');
    assert.equal(err.message, message);
    return true;
  });
};

test('case: number-label hit', () => {
  // first matching label clause wins; the earlier non-matching clause (1 "one") is skipped
  assert.equal(run('(case 5 ((1 "one") (5 "five") (else "x")))').results[0], 'five');
});

test('case: string-label hit', () => {
  assert.equal(run('(case "b" (("a" 1) ("b" 2) (else 3)))').results[0], 2);
});

test('case: list-label hit via deep equality', () => {
  // whole-list deepEqual, the v0.6 assoc semantics
  assert.equal(run('(case (quote (1 2)) (((1 2) "pair") (else "no")))').results[0], 'pair');
  // negative row: length mismatch → no match
  assert.equal(run('(case (quote (1 2)) (((1 2 3) "x") (else "no")))').results[0], 'no');
});

test('case: multi-label clause', () => {
  // a list label contributes each element: key 2 matches element 2 of label (1 2 3)
  assert.equal(run('(case 2 ((1 2 3) "low") (else "hi"))').results[0], 'low');
  assert.equal(run('(case 9 ((1 2 3) "low") (else "hi"))').results[0], 'hi');
});

test('case: else fallback', () => {
  // else matches only because no label clause matched
  assert.equal(run('(case 9 ((1 "one") (else "none")))').results[0], 'none');
});

test('case: no match and no else → #f', () => {
  assert.equal(run('(case 9 ((1 "one") (2 "two")))').results[0], false);
  assert.equal(run('(display (case 9 ((1 "one"))))').capture, '#f\n');
});

test('case: else-not-last error', () => {
  throwsEval('(case 5 (else 1) (6 2))', 'eval: case: else clause must be last');
});

test('case: non-list clause error', () => {
  const rows = [
    ['(case 5 5)', 'eval: case clause must be a list, got 5'],
    ['(case 5 "x")', 'eval: case clause must be a list, got x']
  ];
  for (const [src, message] of rows) {
    throwsEval(src, message);
  }
});

test('case: zero-clause error', () => {
  const rows = [
    ['(case)', 'eval: case requires at least 1 clause'],
    ['(case 5)', 'eval: case requires at least 1 clause']
  ];
  for (const [src, message] of rows) {
    throwsEval(src, message);
  }
});

test('case: body last-value semantics', () => {
  // every body form runs in order, LAST body value is the result; earlier forms run for effect
  const { results } = run('(define a 0)\n(case 5 ((5 (set! a 1) (set! a 2))))');
  assert.equal(results[0], 0); // (define a 0) evaluates to its value 0
  assert.equal(results[1], 2);
  // empty-body row
  assert.equal(run('(case 5 ((5)))').results[0], false);
});

test('case: labels are data, not evaluated', () => {
  // label `x` is the Sym itself, compared same-name to key Sym('x') via deepEqual — NOT looked up to 7
  assert.equal(run('(define x 7)\n(case (quote x) ((x "sym") (else "no")))').results[1], 'sym');
  // key operand error propagates
  throwsEval('(case (bogus 1) ((5) 1))', 'eval: unbound symbol: bogus');
});
