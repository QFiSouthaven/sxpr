import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });

test('do: canonical counter', () => {
assert.equal(run('(do ((i 0 (+ i 1))) ((= i 3) i))').results[0], 3);
throws('(do ((i 0 (+ i 1))) ((= i 3) i))\ni', 'eval: unbound symbol: i');
});

test('do: multi-binding', () => {
assert.equal(run('(do ((i 0 (+ i 1)) (j 10 (+ j 2))) ((= i 3) j))').results[0], 16);
});

test('do: zero bindings is legal', () => {
assert.equal(run('(do () (#t 42))').results[0], 42);
});

test('do: result-clause value semantics', () => {
assert.equal(run('(do ((i 0)) (#t 1 2))').results[0], 2);
assert.equal(run('(do ((i 7)) ((= i 7) i (+ i 1)))').results[0], 8);
});

test('do: test clause with no results → #f', () => {
assert.equal(run('(do ((i 0)) (#t))').results[0], false);
});

test('do: binding without step carries set!-mutated value', () => {
assert.equal(run('(do ((i 0)) ((= i 3) i) (set! i (+ i 1)))').results[0], 3);
});

test('do: malformed binding error', () => {
throws('(do)', 'eval: do: binding must be (var init) or (var init step)');
throws('(do 5 (#f))', 'eval: do: binding must be (var init) or (var init step)');
throws('(do ((i)) (#f))', 'eval: do: binding must be (var init) or (var init step)');
throws('(do ((i 0 1 2)) (#f))', 'eval: do: binding must be (var init) or (var init step)');
throws('(do ((5 0)) (#f))', 'eval: do: binding must be (var init) or (var init step)');
});

test('do: malformed test clause error', () => {
throws('(do ((i 0)))', 'eval: do: test clause must be a list');
throws('(do ((i 0)) ())', 'eval: do: test clause must be a list');
throws('(do ((i 0)) 5)', 'eval: do: test clause must be a list');
});

test('do: iteration cap', () => {
assert.throws(() => run('(do ((i 0 (+ i 1))) (#f))'), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, 'eval: do exceeded 1000000 iterations'); assert.equal(err.phase, 'eval'); return true; });
});
