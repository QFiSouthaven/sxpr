---
name: sxpr-dialect
description: "Codifies the Sxpr language contract: dialect rules (no quote sugar, no bare empty list, raw vs JSON-quoted string rendering, #t/#f booleans), the src/ast.js format() render table, the SxprError contract (phase, message, opts; v0.71 opts.value), the special-form procedure in src/eval.js (SPECIAL_FORMS + delegated case + evalGen mirror + test + example + SPEC) and the builtin procedure in src/builtins.js (const + table entry + arity/gate wording), plus standing rules (bin/sxpr.js frozen; codebase wins over spec). Use when writing Sxpr source, adding a form or builtin, or pinning example stdout."
---

# Sxpr dialect — the language contract

The codified contract for writing Sxpr source and landing code in `C:/Users/Falki/Documents/interpreter`. Every rule below is copied from the shipped code (`src/ast.js`, `src/eval.js`, `src/builtins.js`, `src/errors.js`, `bin/sxpr.js`), not from memory. When this file and the code disagree, the code is right — fix this file.

## 1. Dialect syntax rules (write it this way, always)

- **No quote sugar.** Write `(quote x)`, never `'x`. The lexer has no `'` prefix token (v0.4 added only backtick/comma prefixes), so `'x` lexes as a symbol literally named `'x`; the v0.3 spec states it outright — "there is no `'x` reader shorthand in the §2 grammar."
- **No bare empty list.** A bare `()` evaluated as an expression throws `eval: cannot evaluate: undefined` (runLoop's application path reads `expr[0]` → `undefined`, and a non-array non-atom fails the dispatch). To produce the empty-list value write `(quote ())`; `format([])` renders `()`.
- **`format(v)` renders strings RAW** — `(display "hi")` prints `hi` with no quotes (ast.js L149 `if (typeof v === 'string') return v;` — the v0.61 rule). **But** the v0.3+ numeric gates use `renderArg` (builtins.js L125: `typeof v === 'string' ? JSON.stringify(v) : format(v)`) — so `builtin: min expects numbers, got "x"` shows the string JSON-quoted (the v0.3 contract, §v0.3.1). The v0.1/v0.2 eval-phase gate (`checkNumber` L7) keeps rendering raw.
- **Booleans are JS `true`/`false`**, rendered `#t`/`#f`; the parser maps sym `#t`→`true`, `#f`→`false`. **Only `#f` is falsy** — `0`, `""`, `[]` are truthy in test position. `not` → `args[0] !== false`.
- **Numbers** are IEEE-754 doubles (JS `Number`); `(/ 1 0)` → `Infinity` with no error; `-`/`/` with one argument are unary negate / reciprocal.
- **String escapes** are exactly `\n \t \" \\`; any other `\x` → `lex: invalid escape sequence \x`.
- **Evaluation order:** operator first, then operands left-to-right (SPEC §3.8). Closure-arity errors label the operator by its source name when it is a `Sym`, else `closure`: `` `${label} expects ${n} argument(s), got ${m}` ``.
- **Special forms are recognized by name before operator lookup** (SPEC §3.9) — a user `define` of the name `define` cannot shadow the form.

## 2. Value-type render table (src/ast.js `format(v)` — copy these forms exactly)

| Value | exact render |
|---|---|
| number | `String(v)` — `42`, `-3.5`, `Infinity` |
| string | `v` — RAW, unquoted |
| boolean | `#t` / `#f` |
| Sym | `v.name` |
| Array (list) | `(${v.map(format).join(' ')})` — `[]` → `()` |
| Closure | `#<closure (${v.params.join(' ')})>` |
| Macro | `#<macro ${v.name}>` |
| Fiber | `#<fiber ${v.state}>` — state `new` \| `suspended` \| `done` |
| Watcher | `#<watcher ${v.path}>` |
| HashMap | `#<hashmap ${v.map.size}>` |
| Vector | `#(${v.items.map(format).join(' ')})` |
| Box (mutable) | `#<box ${format(v.value)}>` |
| Box (immutable) | `#<box-immutable ${format(v.value)}>` |
| Bytes | `#u(${v.data.join(' ')})` |
| Promise | `#<promise>` — the forced value is NOT shown; unforced and forced render identically |
| Keyword | `'#:' + v.name` — e.g. `#:foo` |
| Stream | empty → `#<stream>`; else `'#<stream ' + items.map(format).join(' ') + '>'` |
| Date | `#<date YYYY-MM-DD HH:MM:SS>` — year as-is; month/day/hour/minute/second zero-pad to two digits; weekDay/yearDay/zoneOffset stored but NOT rendered |
| Exn | `'#<exn ' + format(v.message) + '>'` — message rendered via format (strings RAW) |
| Values | empty → `#<values>`; else `'#<values ' + values.map(format).join(' ') + '>'` |
| Struct | fieldless → `'#<' + v.name + '>'`; else `'#<' + v.name + ' ' + fields.map(format).join(' ') + '>'` |
| Void / VOID | `#<void>` |
| JS function (builtin) | `#<builtin>` |
| anything else | `String(v)` |

The `@typedef` on ast.js L2 is NOT exhaustive (Box/Bytes/Promise/Keyword/Stream/Date/Exn/Values/Struct are absent from it) — do not "fix" it when adding a class.

## 3. Error contract (src/errors.js)

```js
export class SxprError extends Error {
  constructor(phase, message, opts = {}) { /* ... */ }
}
```

- **Message composition** — tests assert the FULL composed string (the v0.53 lesson: never the bare body): `` msg = `${phase}: ${message}` ``; then ` (line ${line}, col ${col})` when both line and col are present, else ` (line ${line})` when only line. Example: `lex: unterminated string (line 2, col 5)`.
- **Fields:** `name = 'SxprError'`, `phase`, `line = opts.line ?? null`, `col = opts.col ?? null`, and the v0.71 value field: `this.value = opts instanceof Exn ? opts : (opts.value ?? undefined)` — an `Exn` passed directly as `opts`, or `opts.value`.
- **Phases used by eval.js/builtins.js:** `'eval'` (special-form validation, closure arity, unbound symbol, `cannot evaluate`), `'builtin'` (builtin and generated-procedure arity/type gates), `'user'` (`error`/`raise`). The full union across the codebase is `lex | parse | eval | builtin | macro | user` (v0.1 §3.11 + v0.2.8 + v0.3.4 + v0.5.4); the constructor interpolates whatever string it is given, so a new phase needs no errors.js edit.
- `try` normalizes: for an SxprError it strips the `user: ` prefix (`err.message.slice(err.phase.length + 2)`) before returning the message; `with-handlers` does NOT normalize (it rethrows or hands `err.value` to the handler).

## 4. Landing a new SPECIAL FORM in src/eval.js (the v0.70–v0.73 precedent)

1. **SPECIAL_FORMS** (eval.js L50 — 31 entries, ending `'struct'`) — append the name. A name in this array can no longer be shadowed as a plain symbol (§3.9); check no existing test or example uses it as a variable (the v0.60 lesson).
2. **runLoop switch case** (the switch at L181) — add `case '<name>': { return evalName(expr, frame); }` that **delegates to a named function below the switch**. Never inline locals in runLoop — the v0.16 tco.test.js regression: inline locals enlarge runLoop's JS frame at every nesting level and a native `RangeError` wins over the `MAX_DEPTH` SxprError on 1001-paren non-tail nesting. The precedent chain: `case 'do'`/evalDo, `case 'let*'`/evalLetStar, `case 'fiber'`/makeFiber, `case 'define-values'`/evalDefineValues, `case 'with-handlers'`/evalWithHandlers, `case 'struct'`/evalStruct.
3. **evalGen mirror** (the switch at L1209) — add the matching one-line case: `case '<name>': return evalName(expr, frame); // vX mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary)`. Every new form gets BOTH switches.
4. **Test file** `test/<name>.test.js` — harness shape (v0.64–v0.73): `import { installGlobals, runSource, SxprError } from '../src/index.js'` plus value classes from `'../src/ast.js'`; `const env = installGlobals({ write: () => {} })`; the `throws(fn, message, phase)` helper asserting the exact composed message AND `err.phase`; state built via `runSource`/direct API calls, never `env.set` (the v0.29 lesson); count the files, not the prose (the v0.51 lesson).
5. **Example** `examples/vNN.sxpr` — a `;` header comment pinning the exact expected stdout; derive every pinned line by executing the spec's own algorithm on each line (the `.verify-vNN.mjs` → `ALL PIN ROWS OK` pattern; the v0.55.10/v0.70–v0.73 lesson).
6. **SPEC.md** — append the `## vNN — …` section; every earlier section stays intact.

## 5. Landing a new BUILTIN in src/builtins.js

1. **The named const** with a `// vNN — name (Racket's …). <precedent citation>` comment: `const nameFn = (args) => { /* ... */ };`. Some entries are inline lambdas with no const (the v0.1 core: `'+': (args) => fold('+', args)`, `display: (args) => {…}`); versions since v0.12 add a named const and reference it from the table.
2. **The table entry** in `export const BUILTIN_TABLE` (L3530). Key style: older entries unquoted where legal (`not:`, `cons:`, `car:`, `display:`, `str:`, `length:`, `map:`), newer blocks quoted (`'cube':`, `'sin':`, `'exn':`, `'quotient/remainder':`); quote any name that isn't a valid bare identifier. The table is currently 356 keys (v0.73) — a form's generated procedures (struct's constructor/predicate/accessors/mutators) are frame bindings, NOT table entries.
3. **Arity-error template** (exact): `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` `` — via `strArity` (L94) / `listArity` (L100) with phase `'builtin'`, or inline template literal (`quotientFn` L1697, `keywordToStringFn` L3175). The v0.1 `checkArity` (L14) uses phase `'eval'` and stays untouched. Variadic floor: `` `${op} expects at least 1 argument, got 0` `` (fold L22).
4. **Type-gate wording** (exact): `` `${name} expects a <type>, got ${format(v)}` `` — `checkString` `a string` (L108), `checkVectorArg` `a vector` (L200), `checkNumberB` `a number` (L304), `checkIntegerB` `an integer` (L307), `exnMessageFn` `an exn` (L3489 — the article is hand-tuned per word; generated struct gates use the literal `a`). Multi-arg numeric gate: `checkNumbers` (L126) → `` `${name} expects numbers, got ${renderArg(v)}` `` (strings JSON-quoted — the v0.3 contract).
5. **Then:** test file + example with pinned header + SPEC section, same as §4 steps 4–6.

## 6. The two standing rules

1. **Do not touch `bin/sxpr.js`.** The echo rule (L61) is frozen: `const isSilent = Array.isArray(form) && form[0] instanceof Sym && (form[0].name === 'define' || form[0].name === 'display');` — only exact `define` and `display` heads are silent; every other top-level form echoes `format(res) + '\n'`. Examples are written so their pinned stdout follows from this rule (the v0.70–v0.73 precedent).
2. **When the codebase contradicts a spec/brief, the codebase wins and the spec documents the truth.** Two live examples: **v0.70** — the brief pinned `display`'s return as `#<void>`; the shipped `display` returns its ARGUMENT (builtins.js L3549 `return args[0];`), so the pin was corrected to the argument. **v0.73** — the brief sketched the struct mutator's return as VOID; the shipped `set!` case ends `return value;` (eval.js L231), so the mutator returns `args[1]` and the example's set-line echoes `9`, not `#<void>`. Derive pins from the codebase, never beside it.

## 7. Constants (exact values; eval.js unless noted)

| Constant | Value |
|---|---|
| `MAX_DEPTH` | 1000 (L31) |
| `MAX_TAIL_ITERATIONS` | 100_000 (L32) |
| `MAX_MACRO_EXPANSIONS` | 700 (L41 — spec pins 1000; 700 on this Node build so the SxprError fires before the native stack overflows) |
| `MAX_WHILE_ITERATIONS` | 1_000_000 (L44) |
| `MAX_DO_ITERATIONS` | 1_000_000 (L45) |
| `SPECIAL_FORMS` | 31 entries (L50): define, lambda, quote, if, set!, let, let*, letrec, cond, when, unless, begin, macro, quasiquote, unquote, for, while, apply, try, eval, import, case, do, fiber, resume, yield, with-output-to-string, define-values, let-values, with-handlers, struct |
| `BUILTIN_TABLE` | 356 keys (builtins.js L3530, v0.73) |
| CLI version string | `sxpr 0.1.0\n` (bin/sxpr.js L41) |
| Test tree | 123 `.test.js` files (v0.73 — count the files, not the prose; the v0.51 lesson) |
