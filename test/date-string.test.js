// v0.74 — the date utility pair (date->string + string->date) + the v0.68 date-family regression
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Date, VOID, format, Sym, Vector, Box, Bytes, Promise, Stream, Keyword } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('date->string — default format + custom formats + gates + arity (§v0.74.1)', () => {
    const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
    assert.strictEqual(env.get('date->string')([d]), '2024-01-15 10:30:00');
    assert.strictEqual(env.get('date->string')([d, '~d/~m/~Y']), '15/01/2024');
    assert.strictEqual(env.get('date->string')([d, '~Y']), '2024');
    assert.strictEqual(env.get('date->string')([d, '~~']), '~');
    assert.strictEqual(env.get('date->string')([d, 'x~Y~m~d']), 'x20240115');
    assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date->string d))'), '2024-01-15 10:30:00\n');
    assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date->string d "~d/~m/~Y"))'), '15/01/2024\n');
    throws(() => env.get('date->string')([5]), 'builtin: date->string expects a date, got 5');
    throws(() => env.get('date->string')(['x']), 'builtin: date->string expects a date, got x');
    throws(() => env.get('date->string')([]), 'builtin: date->string expects 1 or 2 arguments, got 0');
    throws(() => env.get('date->string')([d, '~Y', 1]), 'builtin: date->string expects 1 or 2 arguments, got 3');
    throws(() => env.get('date->string')([d, '~q']), 'builtin: date->string: unknown directive ~q');
    throws(() => env.get('date->string')([d, 'a~']), 'builtin: date->string: incomplete directive');
    throws(() => env.get('date->string')([d, 5]), 'builtin: date->string expects a string, got 5');
});

test('string->date — round-trips + gates + arity (§v0.74.2)', () => {
    const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
    const p = env.get('string->date')(['2024-01-15 10:30:00', '~Y-~m-~d ~H:~M:~S']); assert.ok(p instanceof Date); assert.strictEqual(env.get('date->string')([p]), '2024-01-15 10:30:00'); assert.strictEqual(env.get('date-year')([p]), 2024); assert.strictEqual(env.get('date-week-day')([p]), 1); assert.strictEqual(env.get('date-year-day')([p]), 15); assert.strictEqual(env.get('date-zone-offset')([p]), 0);
    const p2 = env.get('string->date')(['2024/03/07 08:05:09', '~Y/~m/~d ~H:~M:~S']); assert.strictEqual(env.get('date->string')([p2, '~Y/~m/~d ~H:~M:~S']), '2024/03/07 08:05:09'); assert.strictEqual(env.get('date-week-day')([p2]), 4);
    const p3 = env.get('string->date')(['15/01/2024', '~d/~m/~Y']); assert.strictEqual(env.get('date->string')([p3, '~d/~m/~Y']), '15/01/2024'); assert.strictEqual(env.get('date-year')([p3]), 2024);
    throws(() => env.get('string->date')(['not-a-date', '~Y-~m-~d']), 'builtin: string->date: string not-a-date does not match format ~Y-~m-~d');
    throws(() => env.get('string->date')(['24-01-15', '~Y-~m-~d']), 'builtin: string->date: string 24-01-15 does not match format ~Y-~m-~d');
    throws(() => env.get('string->date')([5, '~Y']), 'builtin: string->date expects a string, got 5');
    throws(() => env.get('string->date')([d, 5]), 'builtin: string->date expects a string, got #<date 2024-01-15 10:30:00>');
    throws(() => env.get('string->date')(['x', 5]), 'builtin: string->date expects a string, got 5');
    throws(() => env.get('string->date')(['2024']), 'builtin: string->date expects 2 arguments, got 1');
    throws(() => env.get('string->date')(['2024', '~Y', 1]), 'builtin: string->date expects 2 arguments, got 3');
    throws(() => env.get('string->date')(['x', '~q']), 'builtin: string->date: unknown directive ~q');
    throws(() => env.get('string->date')(['x', 'a~']), 'builtin: string->date: incomplete directive');
    assert.strictEqual(run('(define p (string->date "2024-01-15 10:30:00" "~Y-~m-~d ~H:~M:~S")) (display (date->string p))'), '2024-01-15 10:30:00\n');
    assert.strictEqual(run('(define p (string->date "2024-01-15 10:30:00" "~Y-~m-~d ~H:~M:~S")) (display (date-year p))'), '2024\n');
});

test('v0.68 regression — date constructor + nine accessors + date? (§v0.68)', () => {
    const d = env.get('date')([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
    assert.ok(d instanceof Date); assert.strictEqual(format(d), '#<date 2024-01-15 10:30:00>');
    assert.strictEqual(env.get('date-year')([d]), 2024); assert.strictEqual(env.get('date-month')([d]), 1); assert.strictEqual(env.get('date-day')([d]), 15); assert.strictEqual(env.get('date-hour')([d]), 10); assert.strictEqual(env.get('date-minute')([d]), 30); assert.strictEqual(env.get('date-second')([d]), 0); assert.strictEqual(env.get('date-week-day')([d]), 1); assert.strictEqual(env.get('date-year-day')([d]), 15); assert.strictEqual(env.get('date-zone-offset')([d]), -300);
    assert.strictEqual(env.get('date?')([d]), true); assert.strictEqual(env.get('date?')([5]), false);
    assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date? d))'), '#t\n');
});
