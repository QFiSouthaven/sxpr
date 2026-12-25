// v0.42 §v0.42.1–§v0.42.4, §v0.42.6 — memp + assp (predicate variants of member/assoc)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym, format } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('memp VALUE rows', () => {
  assert.strictEqual(env.get('memp')([env.get('number?'), [new Sym('a'), 1, new Sym('b')]]), 1); assert.strictEqual(run('(display (memp number? (quote (a 1 b))))'), '1\n');
  assert.deepStrictEqual(env.get('memp')([env.get('symbol?'), [1, new Sym('a'), 2, new Sym('b')]]), new Sym('a')); assert.strictEqual(run('(display (memp symbol? (quote (1 a 2 b))))'), 'a\n');
  assert.strictEqual(env.get('memp')([env.get('number?'), [new Sym('a'), new Sym('b')]]), false); assert.strictEqual(run('(display (memp number? (quote (a b))))'), '#f\n');
  assert.strictEqual(env.get('memp')([env.get('number?'), []]), false); assert.strictEqual(run('(display (memp number? (quote ())))'), '#f\n');
});

test('memp ERROR rows', () => {
  throws(() => env.get('memp')([env.get('number?')]), 'builtin: memp expects 2 arguments, got 1'); throws(() => runSource('(memp number?)'), 'builtin: memp expects 2 arguments, got 1');
  throws(() => env.get('memp')([5, []]), 'builtin: memp expects a function, got 5'); throws(() => runSource('(memp 5 (quote ()))'), 'builtin: memp expects a function, got 5');
  throws(() => env.get('memp')([env.get('number?'), 5]), 'builtin: memp expects a list, got 5'); throws(() => runSource('(memp number? 5)'), 'builtin: memp expects a list, got 5');
  throws(() => env.get('memp')([env.get('number?'), [new Sym('a')], 5]), 'builtin: memp expects 2 arguments, got 3'); throws(() => runSource('(memp number? (quote (a)) 5)'), 'builtin: memp expects 2 arguments, got 3');
});

test('assp VALUE rows', () => {
  assert.deepStrictEqual(env.get('assp')([env.get('number?'), [[1, new Sym('a')], [2, new Sym('b')]]]), [1, new Sym('a')]); assert.strictEqual(run('(display (assp number? (quote ((1 a) (2 b)))))'), '(1 a)\n');
  assert.deepStrictEqual(env.get('assp')([env.get('symbol?'), [[1, new Sym('a')], [new Sym('x'), new Sym('b')]]]), [new Sym('x'), new Sym('b')]); assert.strictEqual(run('(display (assp symbol? (quote ((1 a) (x b)))))'), '(x b)\n');
  assert.strictEqual(env.get('assp')([env.get('number?'), [[new Sym('a'), new Sym('b')]]]), false); assert.strictEqual(run('(display (assp number? (quote ((a b)))))'), '#f\n');
  assert.strictEqual(env.get('assp')([env.get('number?'), []]), false); assert.strictEqual(run('(display (assp number? (quote ())))'), '#f\n');
});

test('assp ERROR rows', () => {
  throws(() => env.get('assp')([env.get('number?')]), 'builtin: assp expects 2 arguments, got 1'); throws(() => runSource('(assp number?)'), 'builtin: assp expects 2 arguments, got 1');
  throws(() => env.get('assp')([5, []]), 'builtin: assp expects a function, got 5'); throws(() => runSource('(assp 5 (quote ()))'), 'builtin: assp expects a function, got 5');
  throws(() => env.get('assp')([env.get('number?'), 5]), 'builtin: assp expects a list, got 5'); throws(() => runSource('(assp number? 5)'), 'builtin: assp expects a list, got 5');
  throws(() => env.get('assp')([env.get('number?'), [new Sym('a')], 5]), 'builtin: assp expects 2 arguments, got 3'); throws(() => runSource('(assp number? (quote (a)) 5)'), 'builtin: assp expects 2 arguments, got 3');
});

test('memp ≡ find cross-check', () => {
  const cases = [
    ['number?', [new Sym('a'), 1, new Sym('b'), 2], '1'],
    ['symbol?', [1, new Sym('a'), 2, new Sym('b')], 'a'],
    ['number?', [new Sym('a'), new Sym('b')], '#f'],
    ['number?', [], '#f'],
    ['string?', [1, 'x', 'y'], 'x'],
    ['boolean?', [1, true], '#t'],
  ];
  for (const [pred, lst, expected] of cases) {
    assert.strictEqual(format(env.get('memp')([env.get(pred), lst])), expected);
    assert.strictEqual(format(env.get('find')([env.get(pred), lst])), expected);
  }
});
