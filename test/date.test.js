// v0.68 — the date family (date, date?, date-year, date-month, date-day, date-hour, date-minute, date-second, date-week-day, date-year-day, date-zone-offset)
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Date, VOID, format, Sym, Vector, Box, Bytes, Promise, Stream, Keyword } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('date — 9-arg construction + format + accepts-any-content + non-number arg + arity (§v0.68.2)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.ok(d instanceof Date);
  assert.strictEqual(format(d), '#<date 2024-01-15 10:30:00>');
  assert.strictEqual(format(env.get('date')([2024, 13, 45, 99, 99, 99, 9, 999, 0])), '#<date 2024-13-45 99:99:99>');
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display d)'), '#<date 2024-01-15 10:30:00>\n');
  throws(() => env.get('date')([2024, 'x', 15, 10, 30, 0, 1, 15, -300]), 'builtin: date expects a number, got x');
  throws(() => env.get('date')([]), 'builtin: date expects 9 arguments, got 0');
  throws(() => env.get('date')([1, 2, 3, 4, 5, 6, 7, 8]), 'builtin: date expects 9 arguments, got 8');
  throws(() => env.get('date')([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'builtin: date expects 9 arguments, got 10');
});

test('date? — Date → #t; every other type → #f; arity (§v0.68.3)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date?')([d]), true);
  assert.strictEqual(env.get('date?')([5]), false);
  assert.strictEqual(env.get('date?')(['x']), false);
  assert.strictEqual(env.get('date?')([new Sym('a')]), false);
  assert.strictEqual(env.get('date?')([VOID]), false);
  assert.strictEqual(env.get('date?')([new Vector([])]), false);
  assert.strictEqual(env.get('date?')([new Box(5)]), false);
  assert.strictEqual(env.get('date?')([new Bytes(new Uint8Array([1, 2, 3]))]), false);
  assert.strictEqual(env.get('date?')([new Promise(() => {})]), false);
  assert.strictEqual(env.get('date?')([new Stream([])]), false);
  assert.strictEqual(env.get('date?')([new Keyword('a')]), false);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date? d)) (display (date? 5))'), '#t\n#f\n');
  throws(() => env.get('date?')([]), 'builtin: date? expects 1 argument, got 0');
  throws(() => env.get('date?')([1, 2]), 'builtin: date? expects 1 argument, got 2');
});

test('format — Date branch + zero-padding proof (§v0.68.1)', () => {
  assert.strictEqual(format(new Date(2024, 1, 15, 10, 30, 0, 1, 15, -300)), '#<date 2024-01-15 10:30:00>');
  assert.strictEqual(format(new Date(2024, 1, 5, 1, 2, 3, 1, 5, 0)), '#<date 2024-01-05 01:02:03>');
  assert.strictEqual(format(new Date(2024, 13, 45, 99, 99, 99, 9, 999, 0)), '#<date 2024-13-45 99:99:99>');
  assert.strictEqual(run('(display (date 2024 1 5 1 2 3 1 5 0))'), '#<date 2024-01-05 01:02:03>\n');
});

test('date-year — value + non-date error + arity (§v0.68.4)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-year')([d]), 2024);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-year d))'), '2024\n');
  throws(() => env.get('date-year')([5]), 'builtin: date-year expects a date, got 5');
  throws(() => env.get('date-year')(['x']), 'builtin: date-year expects a date, got x');
  throws(() => env.get('date-year')([]), 'builtin: date-year expects 1 argument, got 0');
  throws(() => env.get('date-year')([d, 2]), 'builtin: date-year expects 1 argument, got 2');
});

test('date-month — value + non-date error + arity (§v0.68.5)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-month')([d]), 1);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-month d))'), '1\n');
  throws(() => env.get('date-month')([5]), 'builtin: date-month expects a date, got 5');
  throws(() => env.get('date-month')(['x']), 'builtin: date-month expects a date, got x');
  throws(() => env.get('date-month')([]), 'builtin: date-month expects 1 argument, got 0');
  throws(() => env.get('date-month')([d, 2]), 'builtin: date-month expects 1 argument, got 2');
});

test('date-day — value + non-date error + arity (§v0.68.6)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-day')([d]), 15);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-day d))'), '15\n');
  throws(() => env.get('date-day')([5]), 'builtin: date-day expects a date, got 5');
  throws(() => env.get('date-day')(['x']), 'builtin: date-day expects a date, got x');
  throws(() => env.get('date-day')([]), 'builtin: date-day expects 1 argument, got 0');
  throws(() => env.get('date-day')([d, 2]), 'builtin: date-day expects 1 argument, got 2');
});

test('date-hour — value + non-date error + arity (§v0.68.7)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-hour')([d]), 10);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-hour d))'), '10\n');
  throws(() => env.get('date-hour')([5]), 'builtin: date-hour expects a date, got 5');
  throws(() => env.get('date-hour')(['x']), 'builtin: date-hour expects a date, got x');
  throws(() => env.get('date-hour')([]), 'builtin: date-hour expects 1 argument, got 0');
  throws(() => env.get('date-hour')([d, 2]), 'builtin: date-hour expects 1 argument, got 2');
});

test('date-minute — value + non-date error + arity (§v0.68.8)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-minute')([d]), 30);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-minute d))'), '30\n');
  throws(() => env.get('date-minute')([5]), 'builtin: date-minute expects a date, got 5');
  throws(() => env.get('date-minute')(['x']), 'builtin: date-minute expects a date, got x');
  throws(() => env.get('date-minute')([]), 'builtin: date-minute expects 1 argument, got 0');
  throws(() => env.get('date-minute')([d, 2]), 'builtin: date-minute expects 1 argument, got 2');
});

test('date-second — value + non-date error + arity (§v0.68.9)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-second')([d]), 0);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-second d))'), '0\n');
  throws(() => env.get('date-second')([5]), 'builtin: date-second expects a date, got 5');
  throws(() => env.get('date-second')(['x']), 'builtin: date-second expects a date, got x');
  throws(() => env.get('date-second')([]), 'builtin: date-second expects 1 argument, got 0');
  throws(() => env.get('date-second')([d, 2]), 'builtin: date-second expects 1 argument, got 2');
});

test('date-week-day — value + non-date error + arity (§v0.68.10)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-week-day')([d]), 1);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-week-day d))'), '1\n');
  throws(() => env.get('date-week-day')([5]), 'builtin: date-week-day expects a date, got 5');
  throws(() => env.get('date-week-day')(['x']), 'builtin: date-week-day expects a date, got x');
  throws(() => env.get('date-week-day')([]), 'builtin: date-week-day expects 1 argument, got 0');
  throws(() => env.get('date-week-day')([d, 2]), 'builtin: date-week-day expects 1 argument, got 2');
});

test('date-year-day — value + non-date error + arity (§v0.68.11)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-year-day')([d]), 15);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-year-day d))'), '15\n');
  throws(() => env.get('date-year-day')([5]), 'builtin: date-year-day expects a date, got 5');
  throws(() => env.get('date-year-day')(['x']), 'builtin: date-year-day expects a date, got x');
  throws(() => env.get('date-year-day')([]), 'builtin: date-year-day expects 1 argument, got 0');
  throws(() => env.get('date-year-day')([d, 2]), 'builtin: date-year-day expects 1 argument, got 2');
});

test('date-zone-offset — value + non-date error + arity (§v0.68.12)', () => {
  const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
  assert.strictEqual(env.get('date-zone-offset')([d]), -300);
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date-zone-offset d))'), '-300\n');
  throws(() => env.get('date-zone-offset')([5]), 'builtin: date-zone-offset expects a date, got 5');
  throws(() => env.get('date-zone-offset')(['x']), 'builtin: date-zone-offset expects a date, got x');
  throws(() => env.get('date-zone-offset')([]), 'builtin: date-zone-offset expects 1 argument, got 0');
  throws(() => env.get('date-zone-offset')([d, 2]), 'builtin: date-zone-offset expects 1 argument, got 2');
});