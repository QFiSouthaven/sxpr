// v0.36 §v0.36.2–§v0.36.3 — append-map, filter-map
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { Vector, Sym } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('append-map VALUE rows', async (t) => {
  const rows = [
    [[(a) => [a[0], a[0]], [1, 2]], '(1 1 2 2)', '(display (append-map (lambda (x) (list x x)) (quote (1 2))))', '(1 1 2 2)\n'],
    [[() => [], [new Sym('a'), new Sym('b')]], '()', '(display (append-map (lambda (x) (quote ())) (quote (a b))))', '()\n'],
    [[() => [], []], '()', '(display (append-map (lambda (x) (quote ())) (quote ())))', '()\n'],
    [[(a) => [a[0]], [new Sym('a'), new Sym('b'), new Sym('c')]], '(a b c)', '(display (append-map (lambda (x) (list x)) (quote (a b c))))', '(a b c)\n']
  ];
  for (const [args, expectedFormatted, src, expectedOut] of rows) {
    assert.strictEqual(format(env.get('append-map')(args)), expectedFormatted);
    assert.strictEqual(run(src), expectedOut);
  }
});

test('append-map ERROR rows', async (t) => {
  const directRows = [
    [[], 'builtin: append-map expects 2 arguments, got 0'],
    [[env.get('number?')], 'builtin: append-map expects 2 arguments, got 1'],
    [[env.get('number?'), [], 5], 'builtin: append-map expects 2 arguments, got 3'],
    [[5, []], 'builtin: append-map expects a function as its first argument, got 5'],
    [[5, 5], 'builtin: append-map expects a function as its first argument, got 5'],
    [[env.get('number?'), 5], 'builtin: append-map expects a list as its second argument, got 5'],
    [[env.get('number?'), [1]], 'builtin: append-map expects a list, got #t'],
    [[env.get('number?'), [1, 2]], 'builtin: append-map expects a list, got #t']
  ];
  for (const [args, message] of directRows) {
    assert.throws(() => env.get('append-map')(args), { name: 'SxprError', message: message });
  }

  const runSourceRows = [
    ['(append-map (lambda (x) (quote ())))', 'builtin: append-map expects 2 arguments, got 1'],
    ['(append-map 5 (quote ()))', 'builtin: append-map expects a function as its first argument, got 5'],
    ['(append-map (lambda (x) (quote ())) 5)', 'builtin: append-map expects a list as its second argument, got 5'],
    ['(append-map number? (quote (1)))', 'builtin: append-map expects a list, got #t']
  ];
  for (const [src, message] of runSourceRows) {
    assert.throws(() => runSource(src, { write: (s) => {} }), { name: 'SxprError', message: message });
  }
});

test('filter-map VALUE rows', async (t) => {
  const rows = [
    [[(a) => (typeof a[0] === 'number' ? a[0] : false), [1, new Sym('a'), 2]], '(1 2)', '(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2))))', '(1 2)\n'],
    [[(a) => (typeof a[0] === 'number' ? a[0] : false), [new Sym('a'), new Sym('b')]], '()', '(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (a b))))', '()\n'],
    [[(a) => (typeof a[0] === 'number' ? 0 : false), [1, new Sym('a')]], '(0)', '(display (filter-map (lambda (x) (if (number? x) 0 #f)) (quote (1 a))))', '(0)\n'],
    [[env.get('number?'), [1, new Sym('a'), 2]], '(#t #t)', '(display (filter-map number? (quote (1 a 2))))', '(#t #t)\n']
  ];
  for (const [args, expectedFormatted, src, expectedOut] of rows) {
    assert.strictEqual(format(env.get('filter-map')(args)), expectedFormatted);
    assert.strictEqual(run(src), expectedOut);
  }
});

test('filter-map ERROR rows', async (t) => {
  const directRows = [
    [[], 'builtin: filter-map expects 2 arguments, got 0'],
    [[env.get('number?')], 'builtin: filter-map expects 2 arguments, got 1'],
    [[env.get('number?'), [], 5], 'builtin: filter-map expects 2 arguments, got 3'],
    [[5, []], 'builtin: filter-map expects a function as its first argument, got 5'],
    [[5, 5], 'builtin: filter-map expects a function as its first argument, got 5'],
    [[env.get('number?'), 5], 'builtin: filter-map expects a list as its second argument, got 5']
  ];
  for (const [args, message] of directRows) {
    assert.throws(() => env.get('filter-map')(args), { name: 'SxprError', message: message });
  }

  const runSourceRows = [
    ['(filter-map (lambda (x) (quote ())))', 'builtin: filter-map expects 2 arguments, got 1'],
    ['(filter-map 5 (quote ()))', 'builtin: filter-map expects a function as its first argument, got 5'],
    ['(filter-map (lambda (x) (quote ())) 5)', 'builtin: filter-map expects a list as its second argument, got 5']
  ];
  for (const [src, message] of runSourceRows) {
    assert.throws(() => runSource(src, { write: (s) => {} }), { name: 'SxprError', message: message });
  }
});
