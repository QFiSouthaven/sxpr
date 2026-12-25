import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const genResult = (src) => runSource(`(define f (fiber ${src})) (resume f)`)[1];
const evalResult = (src) => runSource(src).at(-1);

const WHEN_VALUES = [
['(when #t 1 2)', 2],
['(when #f 1)', []],
['(when 0 "z")', 'z'],
['(when "" 7)', 7],
['(define x 5) (when #t (set! x 6)) x', 6],
['(when #t (when #t 1 2) 3)', 3],
['(when #t)', false],
];
const WHEN_ERRORS = [['(when)', 'eval: when expects at least 1 argument, got 0']];
const UNLESS_VALUES = [
['(unless #f 1 2)', 2],
['(unless #t 1)', []],
['(unless #t)', []],
['(unless #f)', false],
['(unless "" 9)', []],
['(unless #f 9)', 9],
];
const UNLESS_ERRORS = [['(unless)', 'eval: unless expects at least 1 argument, got 0']];

test('when values', () => {
for (const [src, expected] of WHEN_VALUES) {
if (Array.isArray(expected)) assert.deepStrictEqual(run(src).results.at(-1), expected);
else assert.equal(run(src).results.at(-1), expected);
}
});
test('when arity', () => {
for (const [src, message] of WHEN_ERRORS) throws(src, message);
});
test('unless values', () => {
for (const [src, expected] of UNLESS_VALUES) {
if (Array.isArray(expected)) assert.deepStrictEqual(run(src).results.at(-1), expected);
else assert.equal(run(src).results.at(-1), expected);
}
});
test('unless arity', () => {
for (const [src, message] of UNLESS_ERRORS) throws(src, message);
});
test('evalGen parity: when/unless', () => {
for (const [src, _] of [...WHEN_VALUES, ...UNLESS_VALUES]) assert.deepStrictEqual(evalResult(src), genResult(src), src);
for (const [src, message] of [...WHEN_ERRORS, ...UNLESS_ERRORS]) {
throws(src, message);
assert.throws(() => genResult(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
}
});
