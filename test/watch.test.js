import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, SxprError, format } from '../src/index.js';
import { Watcher } from '../src/ast.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('watch-dir: rename event, drain, close', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sxpr-watch-'));
  try {
    const env = installGlobals({ write: () => {} });
    const w = env.get('watch-dir')([dir]);
    assert.ok(w instanceof Watcher);
    assert.equal(w.path, dir);
    assert.equal(format(w), `#<watcher ${dir}>`);
    writeFileSync(join(dir, 'a.txt'), 'hi');
    let events = [];
    for (let i = 0; i < 20 && !events.includes('rename'); i++) {
      await new Promise((r) => setTimeout(r, 100));
      events = env.get('watch-events')([w]);
    }
    assert.ok(events.includes('rename'));
    assert.deepEqual(env.get('watch-events')([w]), []);
    const closed = env.get('watch-close')([w]);
    assert.equal(closed, w);
    assert.equal(w.closed, true);
    assert.throws(() => env.get('watch-events')([w]), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, 'builtin: watch-events: watcher is closed');
      return true;
    });
    assert.throws(() => env.get('watch-close')([w]), (err) => {
      assert.ok(err instanceof SxprError);
      assert.equal(err.message, 'builtin: watch-close: watcher is already closed');
      return true;
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('watch builtins: exact error strings', () => {
  const env = installGlobals({ write: () => {} });
  const throws = (fn, message) => assert.throws(fn, (err) => {
    assert.ok(err instanceof SxprError);
    assert.equal(err.message, message);
    return true;
  });

  throws(() => env.get('watch-dir')([]), 'builtin: watch-dir expects 1 argument, got 0');
  throws(() => env.get('watch-dir')([5]), 'builtin: watch-dir expects a string, got 5');
  const missing = join(tmpdir(), 'sxpr-nope-' + Date.now());
  throws(() => env.get('watch-dir')([missing]), `builtin: watch-dir: no such directory: ${missing}`);
  throws(() => env.get('watch-events')([]), 'builtin: watch-events expects 1 argument, got 0');
  throws(() => env.get('watch-events')([5]), 'builtin: watch-events expects a watcher, got 5');
  throws(() => env.get('watch-events')([[1]]), 'builtin: watch-events expects a watcher, got (1)');
  throws(() => env.get('watch-close')([]), 'builtin: watch-close expects 1 argument, got 0');
  throws(() => env.get('watch-close')([5]), 'builtin: watch-close expects a watcher, got 5');
});
