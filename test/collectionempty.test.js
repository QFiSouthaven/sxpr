// v0.29 §v0.29.2/§v0.29.3 — vector-empty? / hash-empty?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError } from '../src/index.js';
import { Vector, HashMap } from '../src/ast.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('vector-empty? VALUE rows', () => {
  assert.strictEqual(env.get('vector-empty?')([new Vector([])]), true);
  assert.strictEqual(env.get('vector-empty?')([new Vector([1, 2])]), false);
  assert.strictEqual(env.get('vector-empty?')([new Vector([[]])]), false);
  assert.strictEqual(env.get('vector-empty?')([new Vector([[], []])]), false);
  assert.strictEqual(run('(display (vector-empty? (vector)))'), '#t\n');
  assert.strictEqual(run('(display (vector-empty? (vector 1 2)))'), '#f\n');
});

test('vector-empty? ERROR rows', () => {
  assert.throws(() => env.get('vector-empty?')([5]), { name: 'SxprError', message: 'builtin: vector-empty? expects a vector, got 5' });
  assert.throws(() => env.get('vector-empty?')([['a']]), { name: 'SxprError', message: 'builtin: vector-empty? expects a vector, got (a)' });
  assert.throws(() => env.get('vector-empty?')([]), { name: 'SxprError', message: 'builtin: vector-empty? expects 1 argument, got 0' });
  assert.throws(() => env.get('vector-empty?')([new Vector([]), new Vector([])]), { name: 'SxprError', message: 'builtin: vector-empty? expects 1 argument, got 2' });
  assert.throws(() => runSource('(vector-empty? 5)'), { name: 'SxprError', message: 'builtin: vector-empty? expects a vector, got 5' });
});

test('hash-empty? VALUE rows', () => {
  assert.strictEqual(env.get('hash-empty?')([new HashMap()]), true);
  assert.strictEqual(run('(display (hash-empty? (hash)))'), '#t\n');
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (display (hash-empty? h))'), '#f\n');
  assert.strictEqual(run('(define h (hash)) (hash-set! h "a" 1) (hash-remove! h "a") (display (hash-empty? h))'), '#t\n');
});

test('hash-empty? ERROR rows', () => {
  assert.throws(() => env.get('hash-empty?')([5]), { name: 'SxprError', message: 'builtin: hash-empty? expects a hash map, got 5' });
  assert.throws(() => env.get('hash-empty?')([new Vector([])]), { name: 'SxprError', message: 'builtin: hash-empty? expects a hash map, got #()' });
  assert.throws(() => env.get('hash-empty?')([]), { name: 'SxprError', message: 'builtin: hash-empty? expects 1 argument, got 0' });
  assert.throws(() => env.get('hash-empty?')([new HashMap(), new HashMap()]), { name: 'SxprError', message: 'builtin: hash-empty? expects 1 argument, got 2' });
  assert.throws(() => runSource('(hash-empty? 5)'), { name: 'SxprError', message: 'builtin: hash-empty? expects a hash map, got 5' });
});
