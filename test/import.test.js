import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const fwd = (p) => p.replace(/\\/g, '/');

test('import temp module and call its function', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sxpr-v07-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const modAbs = fwd(join(dir, 'mod.sxpr'));
  writeFileSync(join(dir, 'mod.sxpr'), '(define (lib-double x) (* 2 x))');
  const r = run(`(import "${modAbs}")\n(lib-double 21)`);
  assert.equal(r.results[0], modAbs);
  assert.equal(r.results[1], 42);
  const r2 = run(`(import "${modAbs}")\n(import "${modAbs}")`);
  assert.deepEqual(r2.results, [modAbs, modAbs]);
});

test('import missing file', () => {
  const src = '(import "no-such-file-sxpr.sxpr")';
  assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'eval'); assert.equal(err.message, 'eval: import: no such file: no-such-file-sxpr.sxpr'); return true; });
});

test('import non-string operand', () => {
  const rows = [
    ['(import 5)', 'eval: import: expects a string path, got 5'],
    ['(import #t)', 'eval: import: expects a string path, got #t'],
    ['(import (quote (1)))', 'eval: import: expects a string path, got (1)'],
  ];
  for (const [src, message] of rows) { assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'eval'); assert.equal(err.message, message); return true; }); }
});

test('direct self-import is circular', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sxpr-v07-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const selfAbs = fwd(join(dir, 'self.sxpr'));
  writeFileSync(join(dir, 'self.sxpr'), `(import "${selfAbs}")`);
  const src = `(import "${selfAbs}")`;
  assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.phase, 'eval'); assert.equal(err.message, `eval: import: circular import: ${selfAbs}`); return true; });
});

test('two-level import', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sxpr-v07-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bAbs = fwd(join(dir, 'b.sxpr'));
  const aAbs = fwd(join(dir, 'a.sxpr'));
  writeFileSync(join(dir, 'b.sxpr'), '(define (b-fn) 7)');
  writeFileSync(join(dir, 'a.sxpr'), `(import "${bAbs}")\n(define (a-fn) (+ (b-fn) 1))`);
  const r = run(`(import "${aAbs}")\n(a-fn)\n(b-fn)`);
  assert.equal(r.results[0], aAbs);
  assert.equal(r.results[1], 8);
  assert.equal(r.results[2], 7);
});
