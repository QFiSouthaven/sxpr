// v0.34 §v0.34.2–§v0.34.3 — hash-map, hash-for-each
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, format } from '../src/index.js';
import { HashMap } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('hash-map VALUE rows', () => {
  assert.strictEqual(format(env.get('hash-map')([new HashMap(), env.get('abs')])), '()');
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (display (hash-map h (lambda (k v) v)))'), '(1)\n');
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (display (hash-map h (lambda (k v) k)))'), '(a)\n');
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (hash-set! h "b" 2) (display (hash-map h (lambda (k v) v)))'), '(1 2)\n');
  assert.strictEqual(run('(display (hash-map (hash) (lambda (k v) v)))'), '()\n');
});

test('hash-map ERROR rows', () => {
  assert.throws(() => env.get('hash-map')([5, env.get('abs')]), { name: 'SxprError', message: 'builtin: hash-map expects a hash map, got 5' });
  assert.throws(() => env.get('hash-map')([new HashMap(), 5]), { name: 'SxprError', message: 'builtin: hash-map expects a function, got 5' });
  assert.throws(() => env.get('hash-map')([]), { name: 'SxprError', message: 'builtin: hash-map expects 2 arguments, got 0' });
  assert.throws(() => env.get('hash-map')([new HashMap(), env.get('abs'), 2]), { name: 'SxprError', message: 'builtin: hash-map expects 2 arguments, got 3' });
  assert.throws(() => runSource('(hash-map 5 (lambda (k v) v))'), { name: 'SxprError', message: 'builtin: hash-map expects a hash map, got 5' });
  assert.throws(() => runSource('(hash-map (hash) 5)'), { name: 'SxprError', message: 'builtin: hash-map expects a function, got 5' });
});

test('hash-for-each VALUE rows', () => {
  assert.strictEqual(env.get('hash-for-each')([new HashMap(), env.get('abs')]), false);
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (display (hash-for-each h (lambda (k v) v)))'), '#f\n');
});

test('hash-for-each ERROR rows', () => {
  assert.throws(() => env.get('hash-for-each')([5, env.get('abs')]), { name: 'SxprError', message: 'builtin: hash-for-each expects a hash map, got 5' });
  assert.throws(() => env.get('hash-for-each')([new HashMap(), 5]), { name: 'SxprError', message: 'builtin: hash-for-each expects a function, got 5' });
  assert.throws(() => env.get('hash-for-each')([]), { name: 'SxprError', message: 'builtin: hash-for-each expects 2 arguments, got 0' });
  assert.throws(() => env.get('hash-for-each')([new HashMap(), env.get('abs'), 2]), { name: 'SxprError', message: 'builtin: hash-for-each expects 2 arguments, got 3' });
  assert.throws(() => runSource('(hash-for-each 5 (lambda (k v) v))'), { name: 'SxprError', message: 'builtin: hash-for-each expects a hash map, got 5' });
  assert.throws(() => runSource('(hash-for-each (hash) 5)'), { name: 'SxprError', message: 'builtin: hash-for-each expects a function, got 5' });
});
