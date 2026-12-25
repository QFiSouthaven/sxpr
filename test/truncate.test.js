// v0.27 §v0.27.3 — truncate
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Sym, format } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('truncate VALUE rows', () => {
  assert.strictEqual(env.get('truncate')([-1.5]), -1); // floor gives -2 — the toward-zero difference
  assert.strictEqual(env.get('truncate')([2.7]), 2);
  assert.strictEqual(env.get('truncate')([5]), 5);
  assert.strictEqual(env.get('truncate')([1.0]), 1); // JS 1.0 === 1
  assert.strictEqual(format(env.get('truncate')([-0.5])), '0'); // Math.trunc(-0.5) is -0; format's number branch is String(v); String(-0) === '0' — so format must ALSO be imported from '../src/ast.js' on the same import line as Sym
  assert.strictEqual(env.get('truncate')([-2.7]), -2);
  assert.strictEqual(env.get('truncate')([0]), 0);
  assert.strictEqual(run('(display (truncate -1.5))'), '-1\n');
  assert.strictEqual(run('(display (truncate 2.7))'), '2\n');
  assert.strictEqual(run('(display (truncate -0.5))'), '0\n'); // the -0 renders as 0
});

test('truncate ERROR rows', () => {
  assert.throws(() => env.get('truncate')([]), { name: 'SxprError', message: 'builtin: truncate expects 1 argument, got 0' });
  assert.throws(() => env.get('truncate')([1, 2]), { name: 'SxprError', message: 'builtin: truncate expects 1 argument, got 2' });
  assert.throws(() => env.get('truncate')(['x']), { name: 'SxprError', message: 'builtin: truncate expects a number, got x' });
  assert.throws(() => env.get('truncate')([new Sym('a')]), { name: 'SxprError', message: 'builtin: truncate expects a number, got a' });
  assert.throws(() => runSource('(truncate 1 2)'), { name: 'SxprError', message: 'builtin: truncate expects 1 argument, got 2' });
  assert.throws(() => runSource('(truncate "x")'), { name: 'SxprError', message: 'builtin: truncate expects a number, got x' });
});
