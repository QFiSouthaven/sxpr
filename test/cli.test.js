import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

test('CLI - square.sxpr', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', 'examples/square.sxpr'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, '49\n25\nyes\n8\n');
});

test('CLI - fib.sxpr', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', 'examples/fib.sxpr'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, '610\n');
});

test('CLI - version', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', '--version'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 0);
  assert.strictEqual(res.stdout, 'sxpr 0.1.0\n');
});

test('CLI - help', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 0);
});

test('CLI - missing file', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', 'nope.sxpr'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 1);
  assert.match(res.stderr, /cannot read file/);
});

test('CLI - bogus flag', () => {
  const res = spawnSync(process.execPath, ['bin/sxpr.js', '--bogus'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(res.status, 1);
});

test('CLI - REPL', () => {
  const input = "(define (sq x) (* x x))\n(sq 6)\n.quit\n";
  const res = spawnSync(process.execPath, ['bin/sxpr.js'], { cwd: ROOT, input, encoding: 'utf8' });
  assert.strictEqual(res.status, 0);
  assert.match(res.stdout, /36/);
});
