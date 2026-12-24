import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, installGlobals, SxprError, format } from '../src/index.js';

test('heap-dump contains (x number) after (define x 5)', () => {
  const [, entry] = runSource('(define x 5) (assoc (quote x) (heap-dump))');
  assert.equal(format(entry), '(x number)');
});

test('heap-dump entries are sorted and every entry is a typed pair', () => {
  const [dump] = runSource('(heap-dump)');
  const names = dump.map((p) => format(p[0]));
  assert.deepEqual(names, [...names].sort());

  const validTypes = ['number', 'string', 'boolean', 'symbol', 'list', 'closure', 'macro', 'fiber', 'watcher', 'builtin'];
  dump.forEach((entry) => {
    assert.equal(entry.length, 2, 'Entry must be a 2-element array');
    assert.ok(validTypes.includes(entry[1]), `Type ${entry[1]} is not in valid types`);
  });
});

test('builtin entries are typed "builtin"', () => {
  const [plus] = runSource('(assoc (quote +) (heap-dump))');
  assert.equal(format(plus), '(+ builtin)');

  const names = ['car', 'str', 'gensym'];
  names.forEach((name) => {
    const [r] = runSource(`(assoc (quote ${name}) (heap-dump))`);
    assert.equal(format(r), `(${name} builtin)`);
  });
});

test('(define f (fiber 1)) then (assoc (quote f) (heap-dump)) yields (f fiber)', () => {
  const [, entry] = runSource('(define f (fiber 1)) (assoc (quote f) (heap-dump))');
  assert.equal(format(entry), '(f fiber)');
});

test('mem-usage returns a positive integer', () => {
  const [n] = runSource('(mem-usage)');
  assert.equal(typeof n, 'number');
  assert.ok(Number.isInteger(n));
  assert.ok(n > 0);
});

test('heap-dump / mem-usage arity errors', () => {
  const env = installGlobals({ write: () => {} });
  const rows = [
    ['heap-dump', [1], 'builtin: heap-dump expects 0 arguments, got 1'],
    ['heap-dump', [1, 2], 'builtin: heap-dump expects 0 arguments, got 2'],
    ['mem-usage', [1], 'builtin: mem-usage expects 0 arguments, got 1'],
    ['mem-usage', [1, 2], 'builtin: mem-usage expects 0 arguments, got 2'],
  ];

  rows.forEach(([name, args, message]) => {
    assert.throws(() => env.get(name)(args), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.phase, 'builtin');
      assert.equal(err.message, message);
      return true;
    });
  });
});
