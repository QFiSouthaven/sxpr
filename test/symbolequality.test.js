// v0.39 §v0.39.1–§v0.39.2 — symbol=?, boolean=?
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, Sym } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('symbol=? VALUE rows', () => {
  assert.strictEqual(env.get('symbol=?')([new Sym('a'), new Sym('a')]), true);
  assert.strictEqual(run('(display (symbol=? (quote a) (quote a)))'), '#t\n');

  assert.strictEqual(env.get('symbol=?')([new Sym('a'), new Sym('b')]), false);
  assert.strictEqual(run('(display (symbol=? (quote a) (quote b)))'), '#f\n');

  assert.strictEqual(env.get('symbol=?')([env.get('string->symbol')(['ab']), new Sym('ab')]), true);
  assert.strictEqual(run('(display (symbol=? (string->symbol "ab") (quote ab)))'), '#t\n');
});

test('symbol=? ERROR rows', () => {
  assert.throws(() => env.get('symbol=?')([new Sym('a')]), { name: 'SxprError', message: 'builtin: symbol=? expects 2 arguments, got 1' });
  assert.throws(() => runSource('(symbol=? (quote a))'), { name: 'SxprError', message: 'builtin: symbol=? expects 2 arguments, got 1' });

  assert.throws(() => env.get('symbol=?')([5, new Sym('a')]), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got 5' });
  assert.throws(() => runSource('(symbol=? 5 (quote a))'), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got 5' });

  assert.throws(() => env.get('symbol=?')([new Sym('a'), 5]), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got 5' });
  assert.throws(() => runSource('(symbol=? (quote a) 5)'), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got 5' });

  assert.throws(() => env.get('symbol=?')([new Sym('a'), new Sym('a'), 5]), { name: 'SxprError', message: 'builtin: symbol=? expects 2 arguments, got 3' });
  assert.throws(() => runSource('(symbol=? (quote a) (quote a) 5)'), { name: 'SxprError', message: 'builtin: symbol=? expects 2 arguments, got 3' });

  assert.throws(() => env.get('symbol=?')([new Sym('a'), 'a']), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got a' });
  assert.throws(() => runSource('(symbol=? (quote a) "a")'), { name: 'SxprError', message: 'builtin: symbol=? expects a symbol, got a' });
});

test('boolean=? VALUE rows', () => {
  assert.strictEqual(env.get('boolean=?')([true, true]), true);
  assert.strictEqual(run('(display (boolean=? #t #t))'), '#t\n');

  assert.strictEqual(env.get('boolean=?')([true, false]), false);
  assert.strictEqual(run('(display (boolean=? #t #f))'), '#f\n');

  assert.strictEqual(env.get('boolean=?')([false, false]), true);
  assert.strictEqual(run('(display (boolean=? #f #f))'), '#t\n');

  assert.strictEqual(env.get('boolean=?')([env.get('not')([false]), true]), true);
  assert.strictEqual(run('(display (boolean=? (not #f) #t))'), '#t\n');
});

test('boolean=? ERROR rows', () => {
  assert.throws(() => env.get('boolean=?')([true]), { name: 'SxprError', message: 'builtin: boolean=? expects 2 arguments, got 1' });
  assert.throws(() => runSource('(boolean=? #t)'), { name: 'SxprError', message: 'builtin: boolean=? expects 2 arguments, got 1' });

  assert.throws(() => env.get('boolean=?')([5, true]), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got 5' });
  assert.throws(() => runSource('(boolean=? 5 #t)'), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got 5' });

  assert.throws(() => env.get('boolean=?')([true, 5]), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got 5' });
  assert.throws(() => runSource('(boolean=? #t 5)'), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got 5' });

  assert.throws(() => env.get('boolean=?')([true, true, true]), { name: 'SxprError', message: 'builtin: boolean=? expects 2 arguments, got 3' });
  assert.throws(() => runSource('(boolean=? #t #t #t)'), { name: 'SxprError', message: 'builtin: boolean=? expects 2 arguments, got 3' });

  assert.throws(() => env.get('boolean=?')([true, 'a']), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got a' });
  assert.throws(() => runSource('(boolean=? #t "a")'), { name: 'SxprError', message: 'builtin: boolean=? expects a boolean, got a' });
});
