// Scratch: v0.47 fallback patch — both Gemma rolls (first + reroll) failed
// node --check (unquoted `pair?:`/`void?:` keys) and were compressed rewrites
// (13,837 / 28,327 chars vs the 134,776-char v0.46 original), so the file is
// patched minimally: the v0.46 original from git HEAD + the exact §v0.47 edits
// (line-2 import gains Void and VOID; voidFn/voidQFn consts after cddddrFn;
// 'void'/'void?' table entries after 'cddddr').
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const dir = 'C:/Users/Falki/Documents/interpreter';
const orig = execSync('git show HEAD:src/builtins.js', { cwd: dir, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');

const A_OLD = "import { format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector } from './ast.js';";
const A_NEW = "import { format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector, Void, VOID } from './ast.js';";

const B_OLD = "  return v.slice(4);\n}\n\n// BUILTIN_TABLE entries:";
const B_NEW = [
  "  return v.slice(4);",
  "}",
  "",
  "// v0.47 — void (Racket's void — ignores ALL arguments and returns VOID). The",
  "// dialect's first no-arity-check builtin (Racket's contract accepts any args, even",
  "// none): const voidFn = () => VOID — the v0.43 add1Fn arrow style minus the arity",
  "// line. No error path exists.",
  "const voidFn = () => VOID;",
  "",
  "// v0.47 — void? (Racket's void? — true iff v is the VOID singleton). The v0.43",
  "// add1Fn inline-arity shape + the v0.39 symbolEqQFn instanceof pattern.",
  "const voidQFn = (args) => {",
  "  if (args.length !== 1) throw new SxprError('builtin', `void? expects 1 argument, got ${args.length}`);",
  "  return args[0] instanceof Void;",
  "};",
  "",
  "// BUILTIN_TABLE entries:",
].join('\n');

const C_OLD = "  'cddddr': cddddrFn,\n};";
const C_NEW = "  'cddddr': cddddrFn,\n  'void': voidFn,\n  'void?': voidQFn,\n};";

for (const [name, anchor] of [['A', A_OLD], ['B', B_OLD], ['C', C_OLD]]) {
  const n = orig.split(anchor).length - 1;
  if (n !== 1) throw new Error(`anchor ${name} occurs ${n} times in HEAD:src/builtins.js (expected 1)`);
}

let out = orig.replace(A_OLD, A_NEW).replace(B_OLD, B_NEW).replace(C_OLD, C_NEW);
writeFileSync(`${dir}/src/builtins.js`, out, 'utf8');
console.log(JSON.stringify({ written_bytes: Buffer.byteLength(out), lines: out.split('\n').length }));
