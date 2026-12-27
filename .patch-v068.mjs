// Scratch: v0.68 fallback patch — both Gemma rolls (first + reroll) failed
// node --check (the first reply was a 77846-char truncated rewrite vs the
// 240927-byte v0.67 file, "Unexpected end of input" at line 4374, invented
// _NN-suffixed helpers — the v0.30 lesson; the reroll likewise). Per the
// .patch-v047.mjs / .patch-v057.mjs pattern: the v0.67 original from git HEAD
// (LF blob, re-CRLF'd to match the working file) + the import-line Date
// addition + the two §v0.68.13 globalThis.Date.now() rewrites + the eleven
// §v0.68.2–§v0.68.12 const blocks (extracted verbatim from the SPEC.md fenced
// blocks) inserted after streamReverseFn and before the `// BUILTIN_TABLE
// entries:` comment + the eleven §v0.68.14 table entries after
// 'stream-reverse': streamReverseFn,.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = 'C:/Users/Falki/Documents/interpreter';
const orig = execSync('git show HEAD:src/builtins.js', { cwd: dir, maxBuffer: 64 * 1024 * 1024 }).toString('utf8').replace(/\r\n/g, '\n');

// The eleven const blocks, byte-identical to SPEC.md §v0.68.2–§v0.68.12 fenced js blocks.
const spec = readFileSync(`${dir}/SPEC.md`, 'utf8').replace(/\r\n/g, '\n');
const blocks = [];
for (let i = 2; i <= 12; i++) {
  const m = spec.match(new RegExp(String.raw`### v0\.68\.${i} [^\n]*` + '\n\n```js\n([\\s\\S]*?)\n```'));
  if (!m) throw new Error(`no fenced js block for §v0.68.${i} in SPEC.md`);
  blocks.push(m[1]);
}
for (const n of ['dateFn', 'dateQFn', 'dateYearFn', 'dateMonthFn', 'dateDayFn', 'dateHourFn', 'dateMinuteFn', 'dateSecondFn', 'dateWeekDayFn', 'dateYearDayFn', 'dateZoneOffsetFn']) {
  if (!blocks.join('\n').includes(`const ${n} =`)) throw new Error(`const ${n} missing from extracted blocks`);
}
const ELEVEN = blocks.join('\n\n');

// [1] import line — Date between Stream and Void (§v0.68.13 / v0.61-v0.67 precedent)
const A_OLD = "import { format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Void, VOID } from './ast.js';";
const A_NEW = "import { format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Void, VOID } from './ast.js';";
// [2] the two shadowing-fix rewrites (§v0.68.13) — return expressions only
const D_OLD = "  return Date.now(); // integer ms since epoch";
const D_NEW = "  return globalThis.Date.now(); // integer ms since epoch";
const E_OLD = "  return Math.floor(Date.now() / 1000); // integer seconds since epoch — Racket's current-seconds";
const E_NEW = "  return Math.floor(globalThis.Date.now() / 1000); // integer seconds since epoch — Racket's current-seconds";
// [3] consts — after streamReverseFn, before the `// BUILTIN_TABLE entries:` comment
const B_OLD = "  return new Stream([...v.items].reverse()); // the brief's fixed [...items].reverse() — the shipped reverse line 3284 slice().reverse() precedent\n};\n\n// BUILTIN_TABLE entries:";
const B_NEW = "  return new Stream([...v.items].reverse()); // the brief's fixed [...items].reverse() — the shipped reverse line 3284 slice().reverse() precedent\n};\n\n" + ELEVEN + "\n\n// BUILTIN_TABLE entries:";
// [4] table entries — after the table's last entry, before the closing };
const C_OLD = "  'stream-reverse': streamReverseFn,\n};";
const C_NEW = "  'stream-reverse': streamReverseFn,\n  'date': dateFn,\n  'date?': dateQFn,\n  'date-year': dateYearFn,\n  'date-month': dateMonthFn,\n  'date-day': dateDayFn,\n  'date-hour': dateHourFn,\n  'date-minute': dateMinuteFn,\n  'date-second': dateSecondFn,\n  'date-week-day': dateWeekDayFn,\n  'date-year-day': dateYearDayFn,\n  'date-zone-offset': dateZoneOffsetFn,\n};";

for (const [name, anchor] of [['A', A_OLD], ['D', D_OLD], ['E', E_OLD], ['B', B_OLD], ['C', C_OLD]]) {
  const n = orig.split(anchor).length - 1;
  if (n !== 1) throw new Error(`anchor ${name} occurs ${n} times in HEAD:src/builtins.js (expected 1)`);
}

// Callback replacements: the inserted text contains `${` sequences — the callback
// form keeps every replacement literal (the v0.57 patch's $& lesson).
const outLF = orig
  .replace(A_OLD, () => A_NEW)
  .replace(D_OLD, () => D_NEW)
  .replace(E_OLD, () => E_NEW)
  .replace(B_OLD, () => B_NEW)
  .replace(C_OLD, () => C_NEW);
const out = outLF.replace(/\n/g, '\r\n'); // working file is CRLF (core.autocrlf=true)
writeFileSync(`${dir}/src/builtins.js`, out, 'utf8');
console.log(JSON.stringify({ written_bytes: Buffer.byteLength(out), lines: out.split('\n').length }));
