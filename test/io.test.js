import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlinkSync, existsSync, readFileSync } from 'node:fs';

const run = (src) => {
  const out = [];
  const results = runSource(src, { write: (s) => out.push(s) });
  return { results, capture: out.join('') };
};

const throws = (src, message) =>
  assert.throws(() => run(src), (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, message);
    return true;
  });

test('write-file/read-file roundtrip', () => {
  const p = join(tmpdir(), 'sxpr-io-test.tmp').replace(/\\/g, '/');
  const { results } = run(`(write-file "${p}" "hello")\n(read-file "${p}")`);
  try {
    assert.equal(results[0], 'hello');
    assert.equal(results[1], 'hello');
  } finally {
    unlinkSync(p);
    assert.equal(existsSync(p), false);
  }
});

test('read-file/write-file UTF-8 roundtrip', () => {
  const p = join(tmpdir(), 'sxpr-io-test-utf8.tmp').replace(/\\/g, '/');
  const { results } = run(`(write-file "${p}" "héllo")\n(read-file "${p}")`);
  try {
    assert.equal(results[0], 'héllo');
    assert.equal(results[1], 'héllo');
  } finally {
    unlinkSync(p);
  }
});

test('file-exists? true', () => {
  const p = join(tmpdir(), 'sxpr-io-test.tmp').replace(/\\/g, '/');
  run(`(write-file "${p}" "x")`);
  const { results } = run(`(file-exists? "${p}")`);
  try {
    assert.equal(results[0], true);
  } finally {
    unlinkSync(p);
  }
});

test('file-exists? false', () => {
  const p = join(tmpdir(), 'sxpr-nope.tmp').replace(/\\/g, '/');
  const { results } = run(`(file-exists? "${p}")`);
  assert.equal(results[0], false);
});

test('read-file ENOENT', () => {
  const p = join(tmpdir(), 'sxpr-missing.tmp').replace(/\\/g, '/');
  throws(`(read-file "${p}")`, `builtin: read-file: no such file: ${p}`);
});

test('arity and type errors', () => {
  throws('(read-file)', 'builtin: read-file expects 1 argument, got 0');
  throws('(read-file 5)', 'builtin: read-file expects a string as its first argument, got 5');
  throws('(write-file "p")', 'builtin: write-file expects 2 arguments, got 1');
  throws('(write-file 5 "x")', 'builtin: write-file expects a string as its first argument, got 5');
  throws('(write-file "p" 5)', 'builtin: write-file expects a string as its second argument, got 5');
  throws('(file-exists?)', 'builtin: file-exists? expects 1 argument, got 0');
  throws('(file-exists? 5)', 'builtin: file-exists? expects a string as its first argument, got 5');
});

test('examples/v03.sxpr produces its pinned capture', () => {
  const src = readFileSync(new URL('../examples/v03.sxpr', import.meta.url), 'utf8');
  try {
    const { capture } = run(src);
    assert.equal(
      capture,
      '1\n3\n7\n1\n-1\n5\n5\n42\n7\nhello sxpr\nhello sxpr\n#t\n#f\n',
    );
  } finally {
    unlinkSync(join(process.cwd(), 'v03-out.tmp'));
  }
});
