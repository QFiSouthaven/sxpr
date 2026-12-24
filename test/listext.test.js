import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';
const env = installGlobals({ write: () => {} });
const throwsBuiltin = (name, args, message) => {
  assert.throws(() => env.get(name)(args), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.phase, 'builtin');
    assert.equal(err.message, message);
    return true;
  });
};
test('listext', async (t) => {
  await t.test('append', () => {
    assert.deepEqual(env.get('append')([]), []);
    assert.deepEqual(env.get('append')([[1, 2], [3, 4]]), [1, 2, 3, 4]);
    assert.deepEqual(env.get('append')([[1]]), [1]);
    assert.deepEqual(env.get('append')([[1], [2], [3]]), [1, 2, 3]);
  });
  await t.test('take', () => {
    assert.deepEqual(env.get('take')([[1, 2], 2]), [1, 2]);
    assert.deepEqual(env.get('take')([[1, 2], 0]), []);
    assert.deepEqual(env.get('take')([[1, 2], 5]), [1, 2]);
    assert.deepEqual(env.get('take')([[1, 2, 3], 1]), [1]);
  });
  await t.test('drop', () => {
    assert.deepEqual(env.get('drop')([[1, 2, 3], 1]), [2, 3]);
    assert.deepEqual(env.get('drop')([[1, 2], 0]), [1, 2]);
    assert.deepEqual(env.get('drop')([[1, 2], 2]), []);
    assert.deepEqual(env.get('drop')([[1, 2], 5]), []);
  });
  await t.test('range', () => {
    assert.deepEqual(env.get('range')([4]), [0, 1, 2, 3]);
    assert.deepEqual(env.get('range')([1, 4]), [1, 2, 3]);
    assert.deepEqual(env.get('range')([0, 5, 2]), [0, 2, 4]);
    assert.deepEqual(env.get('range')([5, 0, -1]), [5, 4, 3, 2, 1]);
    assert.deepEqual(env.get('range')([3, 3]), []);
    assert.deepEqual(env.get('range')([1, 2]), [1]);
  });
  await t.test('zip', () => {
    assert.deepEqual(env.get('zip')([[1, 2], [3, 4]]), [[1, 3], [2, 4]]);
    assert.deepEqual(env.get('zip')([['a', 'b'], [1, 2, 3]]), [['a', 1], ['b', 2]]);
    assert.deepEqual(env.get('zip')([[], [1]]), []);
    assert.deepEqual(env.get('zip')([[1], []]), []);
  });
  await t.test('member?', () => {
    assert.deepEqual(env.get('member?')([[1, 2], 2]), true);
    assert.deepEqual(env.get('member?')([[1, 2], 5]), false);
    assert.deepEqual(env.get('member?')([[[1, 2]], [1, 2]]), true);
    assert.deepEqual(env.get('member?')([[], 1]), false);
  });
  await t.test('last', () => {
    assert.deepEqual(env.get('last')([[1, 2, 3]]), 3);
    assert.deepEqual(env.get('last')([[7]]), 7);
  });
  await t.test('append errors', () => {
    throwsBuiltin('append', [1], 'builtin: append expects lists, got 1');
    throwsBuiltin('append', [[1], 2], 'builtin: append expects lists, got 2');
    throwsBuiltin('append', [[1], [2], 'x'], 'builtin: append expects lists, got x');
  });
  await t.test('take errors', () => {
    throwsBuiltin('take', [], 'builtin: take expects 2 arguments, got 0');
    throwsBuiltin('take', [[1]], 'builtin: take expects 2 arguments, got 1');
    throwsBuiltin('take', [[1], 1, 2], 'builtin: take expects 2 arguments, got 3');
    throwsBuiltin('take', [5, 1], 'builtin: take expects a list, got 5');
    throwsBuiltin('take', [new Vector([1]), 1], 'builtin: take expects a list, got #(1)');
    throwsBuiltin('take', [[1], 'x'], 'builtin: take expects an integer, got x');
    throwsBuiltin('take', [[1], 1.5], 'builtin: take expects an integer, got 1.5');
    throwsBuiltin('take', [[1], -1], 'builtin: take: count must be non-negative, got -1');
  });
  await t.test('drop errors', () => {
    throwsBuiltin('drop', [], 'builtin: drop expects 2 arguments, got 0');
    throwsBuiltin('drop', [[1]], 'builtin: drop expects 2 arguments, got 1');
    throwsBuiltin('drop', [[1], 1, 2], 'builtin: drop expects 2 arguments, got 3');
    throwsBuiltin('drop', [5, 1], 'builtin: drop expects a list, got 5');
    throwsBuiltin('drop', [new Vector([1]), 1], 'builtin: drop expects a list, got #(1)');
    throwsBuiltin('drop', [[1], 'x'], 'builtin: drop expects an integer, got x');
    throwsBuiltin('drop', [[1], 1.5], 'builtin: drop expects an integer, got 1.5');
    throwsBuiltin('drop', [[1], -1], 'builtin: drop: count must be non-negative, got -1');
  });
  await t.test('range errors', () => {
    throwsBuiltin('range', [], 'builtin: range expects 1 to 3 arguments, got 0');
    throwsBuiltin('range', [1, 2, 3, 4], 'builtin: range expects 1 to 3 arguments, got 4');
    throwsBuiltin('range', [1.5], 'builtin: range expects integers, got 1.5');
    throwsBuiltin('range', [1, 'x'], 'builtin: range expects integers, got x');
    throwsBuiltin('range', [1, 2, 'x'], 'builtin: range expects integers, got x');
    throwsBuiltin('range', [1, 4, 0], 'builtin: range: step must be non-zero');
    throwsBuiltin('range', [1.5, 0, 0], 'builtin: range expects integers, got 1.5');
  });
  await t.test('zip errors', () => {
    throwsBuiltin('zip', [], 'builtin: zip expects 2 arguments, got 0');
    throwsBuiltin('zip', [[1]], 'builtin: zip expects 2 arguments, got 1');
    throwsBuiltin('zip', [[1], [2], 3], 'builtin: zip expects 2 arguments, got 3');
    throwsBuiltin('zip', [5, [1]], 'builtin: zip expects lists, got 5');
    throwsBuiltin('zip', [[1], 5], 'builtin: zip expects lists, got 5');
  });
  await t.test('member? errors', () => {
    throwsBuiltin('member?', [], 'builtin: member? expects 2 arguments, got 0');
    throwsBuiltin('member?', [[1]], 'builtin: member? expects 2 arguments, got 1');
    throwsBuiltin('member?', [[1], 2, 3], 'builtin: member? expects 2 arguments, got 3');
    throwsBuiltin('member?', [5, 1], 'builtin: member? expects a list, got 5');
  });
  await t.test('last errors', () => {
    throwsBuiltin('last', [], 'builtin: last expects 1 argument, got 0');
    throwsBuiltin('last', [[1], 2], 'builtin: last expects 1 argument, got 2');
    throwsBuiltin('last', [5], 'builtin: last expects a list, got 5');
    throwsBuiltin('last', [[]], 'builtin: last: empty list');
    throwsBuiltin('last', [new Vector([1])], 'builtin: last expects a list, got #(1)');
  });
  await t.test('runSource', async () => {
    assert.deepEqual((await runSource('(append (quote (1 2)) (quote (3 4)))'))[0], [1, 2, 3, 4]);
    assert.deepEqual((await runSource('(take (quote (1 2)) 2)'))[0], [1, 2]);
    assert.deepEqual((await runSource('(range 4)'))[0], [0, 1, 2, 3]);
    assert.deepEqual((await runSource('(range 5 0 -1)'))[0], [5, 4, 3, 2, 1]);
    assert.deepEqual((await runSource('(zip (quote (a b)) (quote (1 2 3)))'))[0], [[new Sym('a'), 1], [new Sym('b'), 2]]);
    assert.deepEqual((await runSource('(member? (quote (1 2)) 2)'))[0], true);
    assert.deepEqual((await runSource('(last (quote (1 2 3)))'))[0], 3);
  });
});
