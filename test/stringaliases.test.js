// v0.37 §v0.37.1–§v0.37.3 — string-append, string-ref, string-length
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource } from '../src/index.js';

const env = installGlobals({ write: () => {} });
const run = (src) => { const out = []; runSource(src, { write: (s) => out.push(s) }); return out.join(''); };

test('string-append VALUE rows', async () => {
  assert.strictEqual(env.get('string-append')(["ab", "c"]), "abc");
  assert.strictEqual(run('(display (string-append "ab" "c"))'), 'abc\n');
  assert.strictEqual(env.get('string-append')(["", "a"]), "a");
  assert.strictEqual(run('(display (string-append "" "a"))'), 'a\n');
  assert.strictEqual(env.get('string-append')(["a", ""]), "a");
  assert.strictEqual(run('(display (string-append "a" ""))'), 'a\n');
  assert.strictEqual(env.get('string-append')(["a", "b"]), "ab");
  assert.strictEqual(run('(display (string-append "a" "b"))'), 'ab\n');
  assert.strictEqual(run('(define s "ab")\n(display (string-append s "c"))'), 'abc\n');
});

test('string-append ERROR rows', async () => {
  assert.throws(() => env.get('string-append')(["a"]), { name: 'SxprError', message: 'builtin: string-append expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-append "a")'), { name: 'SxprError', message: 'builtin: string-append expects 2 arguments, got 1' });
  assert.throws(() => env.get('string-append')(["a", "b", "c"]), { name: 'SxprError', message: 'builtin: string-append expects 2 arguments, got 3' });
  assert.throws(() => runSource('(string-append "a" "b" "c")'), { name: 'SxprError', message: 'builtin: string-append expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-append')([5, "b"]), { name: 'SxprError', message: 'builtin: string-append expects a string, got 5' });
  assert.throws(() => runSource('(string-append 5 "b")'), { name: 'SxprError', message: 'builtin: string-append expects a string, got 5' });
  assert.throws(() => env.get('string-append')(["a", 5]), { name: 'SxprError', message: 'builtin: string-append expects a string, got 5' });
  assert.throws(() => runSource('(string-append "a" 5)'), { name: 'SxprError', message: 'builtin: string-append expects a string, got 5' });
  assert.throws(() => env.get('string-append')([5, 5]), { name: 'SxprError', message: 'builtin: string-append expects a string, got 5' });
  assert.throws(() => env.get('string-append')([]), { name: 'SxprError', message: 'builtin: string-append expects 2 arguments, got 0' });
});

test('string-ref VALUE rows', async () => {
  assert.strictEqual(env.get('string-ref')(["abc", 1]), "b");
  assert.strictEqual(run('(display (string-ref "abc" 1))'), 'b\n');
  assert.strictEqual(env.get('string-ref')(["abc", 0]), "a");
  assert.strictEqual(run('(display (string-ref "abc" 0))'), 'a\n');
  assert.strictEqual(env.get('string-ref')(["abc", 2]), "c");
  assert.strictEqual(run('(display (string-ref "abc" 2))'), 'c\n');
  assert.strictEqual(env.get('string-ref')(["a", 0]), "a");
  assert.strictEqual(run('(display (string-ref "a" 0))'), 'a\n');
  assert.strictEqual(run('(define s "abc")\n(display (string-ref s 1))'), 'b\n');
});

test('string-ref ERROR rows', async () => {
  assert.throws(() => env.get('string-ref')(["abc"]), { name: 'SxprError', message: 'builtin: string-ref expects 2 arguments, got 1' });
  assert.throws(() => runSource('(string-ref "abc")'), { name: 'SxprError', message: 'builtin: string-ref expects 2 arguments, got 1' });
  assert.throws(() => env.get('string-ref')([5, 0]), { name: 'SxprError', message: 'builtin: string-ref expects a string, got 5' });
  assert.throws(() => runSource('(string-ref 5 0)'), { name: 'SxprError', message: 'builtin: string-ref expects a string, got 5' });
  assert.throws(() => env.get('string-ref')(["abc", 3]), { name: 'SxprError', message: 'builtin: string-ref: index 3 out of range for string of length 3' });
  assert.throws(() => runSource('(string-ref "abc" 3)'), { name: 'SxprError', message: 'builtin: string-ref: index 3 out of range for string of length 3' });
  assert.throws(() => env.get('string-ref')(["abc", -1]), { name: 'SxprError', message: 'builtin: string-ref: index -1 out of range for string of length 3' });
  assert.throws(() => runSource('(string-ref "abc" -1)'), { name: 'SxprError', message: 'builtin: string-ref: index -1 out of range for string of length 3' });
  assert.throws(() => env.get('string-ref')(["abc", "a"]), { name: 'SxprError', message: 'builtin: string-ref expects a number as its second argument, got a' });
  assert.throws(() => runSource('(string-ref "abc" "a")'), { name: 'SxprError', message: 'builtin: string-ref expects a number as its second argument, got a' });
  assert.throws(() => env.get('string-ref')(["abc", 1, 2]), { name: 'SxprError', message: 'builtin: string-ref expects 2 arguments, got 3' });
  assert.throws(() => env.get('string-ref')([5, "a"]), { name: 'SxprError', message: 'builtin: string-ref expects a string, got 5' });
  assert.throws(() => env.get('string-ref')([]), { name: 'SxprError', message: 'builtin: string-ref expects 2 arguments, got 0' });
});

test('string-length VALUE rows', async () => {
  assert.strictEqual(env.get('string-length')(["abc"]), 3);
  assert.strictEqual(run('(display (string-length "abc"))'), '3\n');
  assert.strictEqual(env.get('string-length')([""]), 0);
  assert.strictEqual(run('(display (string-length ""))'), '0\n');
  assert.strictEqual(env.get('string-length')(["a"]), 1);
  assert.strictEqual(run('(display (string-length "a"))'), '1\n');
  assert.strictEqual(env.get('string-length')(["hello world"]), 11);
  assert.strictEqual(run('(display (string-length "hello world"))'), '11\n');
  assert.strictEqual(run('(define s "hello world")\n(display (string-length s))'), '11\n');
});

test('string-length ERROR rows', async () => {
  assert.throws(() => env.get('string-length')([]), { name: 'SxprError', message: 'builtin: string-length expects 1 argument, got 0' });
  assert.throws(() => runSource('(string-length)'), { name: 'SxprError', message: 'builtin: string-length expects 1 argument, got 0' });
  assert.throws(() => env.get('string-length')([5]), { name: 'SxprError', message: 'builtin: string-length expects a string, got 5' });
  assert.throws(() => runSource('(string-length 5)'), { name: 'SxprError', message: 'builtin: string-length expects a string, got 5' });
  assert.throws(() => env.get('string-length')(["a", "b"]), { name: 'SxprError', message: 'builtin: string-length expects 1 argument, got 2' });
  assert.throws(() => runSource('(string-length "a" "b")'), { name: 'SxprError', message: 'builtin: string-length expects 1 argument, got 2' });
});
