import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';
import { Macro } from '../src/ast.js';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message) =>
  assert.throws(() => run(src), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, message);
    return true;
  });

test('definition', () => {
  const { results } = run('(macro twice (x) (list (quote +) x x))');
  assert.ok(results[0] instanceof Macro);
  assert.equal(results[0].name, 'twice');
  assert.deepEqual(results[0].params, ['x']);
});

test('bare symbol evaluates to the Macro value', () => {
  const { results } = run('(macro sq (x) (quote x))\nsq');
  assert.ok(results[1] instanceof Macro);
  const { capture } = run('(macro sq (x) (quote x))\n(display sq)');
  assert.equal(capture, '#<macro sq>\n');
});

test('expansion', () => {
  const { results } = run('(macro twice (x) (list (quote +) x x))\n(twice 21)');
  assert.equal(results[1], 42);
});

test('body side effects (non-final body forms evaluate)', () => {
  const { results, capture } = run('(macro shout (x) (begin (display x) (quote 0)))\n(shout 5)');
  assert.equal(results[1], 0);
  assert.equal(capture, '5\n');
});

test('nested expansion', () => {
  const { results } = run('(macro inc (x) (list (quote +) x 1))\n(macro inc2 (x) (list (quote inc) (list (quote inc) x)))\n(inc2 5)');
  assert.equal(results[2], 7);
});

test('arity errors', () => {
  throws('(macro twice (x) (quote x))\n(twice)', 'eval: macro twice expects 1 argument(s), got 0');
  throws('(macro twice (x) (quote x))\n(twice 1 2)', 'eval: macro twice expects 1 argument(s), got 2');
});

test('definition errors', () => {
  throws('(macro)', 'eval: macro expects at least 2 arguments, got 0');
  throws('(macro m)', 'eval: macro expects at least 2 arguments, got 1');
  throws('(macro 5 (x) 1)', 'eval: macro name must be a symbol, got 5');
  throws('(macro m 5 1)', 'eval: macro parameter list must be a list, got 5');
  throws('(macro m (5) 1)', 'eval: macro parameter must be a symbol, got 5');
});

test('expansion limit', () => {
  assert.throws(
    () => run('(macro loop (x) (loop x))\n(loop 1)'),
    (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, 'macro: macro expansion limit exceeded');
      assert.equal(err.phase, 'macro');
      return true;
    },
  );
});
