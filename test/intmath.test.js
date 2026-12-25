// v0.20 §v0.20.2/§v0.20.3 — gcd, lcm
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const throwsCall = (name, args, message) => assert.throws(() => env.get(name)(args), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

const GCD_VALUE = [
    [[12, 18], 6],
    [[-12, 18], 6],
    [[18, 12], 6],
    [[0, 0], 0],
    [[0, 5], 5],
    [[5, 0], 5],
    [[7, 5], 1],
    [[-8, -12], 4],
    [[1071, 462], 21],
    [[1, 1], 1]
];

for (const [args, expected] of GCD_VALUE) {
    test(`intmath: gcd(${JSON.stringify(args)})`, () => assert.strictEqual(env.get('gcd')(args), expected));
}

const GCD_ERRORS = [
    [[], 'builtin: gcd expects 2 arguments, got 0'],
    [[12], 'builtin: gcd expects 2 arguments, got 1'],
    [[12, 18, 24], 'builtin: gcd expects 2 arguments, got 3'],
    [[1.5, 18], 'builtin: gcd expects an integer, got 1.5'],
    [[12, 1.5], 'builtin: gcd expects an integer, got 1.5'],
    [['x', 18], 'builtin: gcd expects an integer, got x'],
    [[new Sym('a'), 18], 'builtin: gcd expects an integer, got a'],
    [[1.5, 2.5], 'builtin: gcd expects an integer, got 1.5']
];

for (const [args, message] of GCD_ERRORS) {
    test(`intmath: gcd(${JSON.stringify(args)}) error`, () => throwsCall('gcd', args, message));
}

test('intmath: run (gcd 12 18)', () => assert.equal(run('(gcd 12 18)').results[0], 6));
test('intmath: run (gcd -12 18)', () => assert.equal(run('(gcd -12 18)').results[0], 6));
test('intmath: display (display (gcd 12 18))', () => assert.equal(run('(display (gcd 12 18))').capture, '6\n'));

const LCM_VALUE = [
    [[4, 6], 12],
    [[0, 5], 0],
    [[5, 0], 0],
    [[0, 0], 0],
    [[-4, 6], 12],
    [[3, 7], 21],
    [[4, 8], 8],
    [[6, 9], 18],
    [[-6, -9], 18],
    [[2, 3], 6]
];

for (const [args, expected] of LCM_VALUE) {
    test(`intmath: lcm(${JSON.stringify(args)})`, () => assert.strictEqual(env.get('lcm')(args), expected));
}

const LCM_ERRORS = [
    [[], 'builtin: lcm expects 2 arguments, got 0'],
    [[4], 'builtin: lcm expects 2 arguments, got 1'],
    [[4, 6, 8], 'builtin: lcm expects 2 arguments, got 3'],
    [[4.5, 6], 'builtin: lcm expects an integer, got 4.5'],
    [[4, 6.5], 'builtin: lcm expects an integer, got 6.5'],
    [['x', 6], 'builtin: lcm expects an integer, got x'],
    [[new Sym('a'), 6], 'builtin: lcm expects an integer, got a'],
    [[4.5, 6.5], 'builtin: lcm expects an integer, got 4.5']
];

for (const [args, message] of LCM_ERRORS) {
    test(`intmath: lcm(${JSON.stringify(args)}) error`, () => throwsCall('lcm', args, message));
}

test('intmath: run (lcm 4 6)', () => assert.equal(run('(lcm 4 6)').results[0], 12));
test('intmath: run (lcm 0 5)', () => assert.equal(run('(lcm 0 5)').results[0], 0));
test('intmath: display (display (lcm 4 6))', () => assert.equal(run('(display (lcm 4 6))').capture, '12\n'));

test('intmath: lcm(a,b) === |a*b| / gcd(a,b) cross-check', () => {
    for (const [args] of [...GCD_VALUE, ...LCM_VALUE]) {
        const [a, b] = args;
        if (a !== 0 && b !== 0) {
            assert.strictEqual(env.get('lcm')([a, b]), Math.abs(a * b) / env.get('gcd')([a, b]));
        }
    }
});
