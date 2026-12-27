// Scratch: v0.57 fallback patch — both Gemma rolls (first + reroll) failed
// node --check: the first reply was a 95121-char truncated rewrite (vs the
// 173796-byte v0.56 file; "Unexpected end of input" at line 2105; 227+ invented
// table keys, real keys dropped — the v0.30 lesson), and the reroll likewise.
// The file is patched minimally per the .patch-v047.mjs pattern: the v0.56
// original from git HEAD (LF blob, re-CRLF'd to match the working file) + the
// exact §v0.57.1–§v0.57.4 const blocks (extracted verbatim from
// .brief-builtins-v057.txt, the same text sent to Gemma) inserted after
// arithmeticShiftFn and before the `// BUILTIN_TABLE entries:` comment, + the
// four §v0.57.5 table entries after 'arithmetic-shift': arithmeticShiftFn,.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = 'C:/Users/Falki/Documents/interpreter';
const orig = execSync('git show HEAD:src/builtins.js', { cwd: dir, maxBuffer: 64 * 1024 * 1024 }).toString('utf8').replace(/\r\n/g, '\n');

// The four const blocks, byte-identical to the brief's [2] section (which was
// copied verbatim from SPEC.md §v0.57.1–§v0.57.4).
const brief = readFileSync(`${dir}/.brief-builtins-v057.txt`, 'utf8').replace(/\r\n/g, '\n');
const m = brief.match(/\[2\][^\n]*\n\n([\s\S]*?)\n\n\[3\] TABLE/);
if (!m) throw new Error('could not extract the four const blocks from .brief-builtins-v057.txt');
const FOUR = m[1];
for (const name of ['regexpMatchFn', 'regexpReplaceFn', 'regexpSplitFn', 'regexpQuoteFn']) {
  if (!FOUR.includes(`const ${name} = (args) => {`)) throw new Error(`const ${name} missing from extracted blocks`);
}

const B_OLD = "  return m >= 0 ? n * 2 ** m : Math.floor(n / 2 ** -m); // arithmetic form — matches Racket for every n to 2^53\n};\n\n// BUILTIN_TABLE entries:";
const B_NEW = "  return m >= 0 ? n * 2 ** m : Math.floor(n / 2 ** -m); // arithmetic form — matches Racket for every n to 2^53\n};\n\n" + FOUR + "\n\n// BUILTIN_TABLE entries:";
const C_OLD = "  'arithmetic-shift': arithmeticShiftFn,\n};";
const C_NEW = "  'arithmetic-shift': arithmeticShiftFn,\n  'regexp-match': regexpMatchFn,\n  'regexp-replace': regexpReplaceFn,\n  'regexp-split': regexpSplitFn,\n  'regexp-quote': regexpQuoteFn,\n};";

for (const [name, anchor] of [['B', B_OLD], ['C', C_OLD]]) {
  const n = orig.split(anchor).length - 1;
  if (n !== 1) throw new Error(`anchor ${name} occurs ${n} times in HEAD:src/builtins.js (expected 1)`);
}

// Function replacements: the inserted text contains `$&` (the regexpQuoteFn
// escape idiom) — a string replacement would expand it to the matched anchor.
const outLF = orig.replace(B_OLD, () => B_NEW).replace(C_OLD, () => C_NEW);
const out = outLF.replace(/\n/g, '\r\n'); // working file is CRLF (core.autocrlf=true)
writeFileSync(`${dir}/src/builtins.js`, out, 'utf8');
console.log(JSON.stringify({ written_bytes: Buffer.byteLength(out), lines: out.split('\n').length }));
