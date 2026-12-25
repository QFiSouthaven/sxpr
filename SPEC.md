# Sxpr — Language Specification v0.1.0

**Pitch:** Sxpr is a minimal Lisp in ~600 lines of zero-dependency Node.js ESM where the value model *is* the AST — numbers are JS numbers, identifiers are `Sym` instances, lists are JS arrays, functions are `Closure` instances — so code and data are literally the same structure, and every language semantic fits in one recursive `evaluate` with a five-branch dispatch.

**Provenance:** Winner of the proposal round, finalized with the ten grafts from the runners-up merged in (Cbit: CLI test pattern, injectable write sink, `bin` field, minimal string escapes; Forthlet: `src/index.js` barrel, table-driven builtin tests, `phase` field on `SxprError`, recursion-depth guard, second pinned example, `engines` field). The graft ledger in §7 maps each graft to where it landed.

**Spec corrections applied during finalization** (deviations from the winning proposal's raw contract text, each forced by the merge or by the platform):

1. **`eval` → `evaluate`.** The proposal specified `export function eval(exp, env)`, but `eval` is a restricted binding identifier in ESM strict mode — `export function eval(){}`, `const eval = …`, and even `import { eval } from …` are all `SyntaxError` (verified on Node v24.21.0). The evaluator is therefore exported as `evaluate`; every contract below uses that name.
2. **Bin file-mode echo rule.** The proposal said bin prints "each non-`define` result via `format`", but `square.sxpr`'s four `(display …)` forms already print via the `display` builtin — echoing their return values too would double the pinned stdout to 8 lines. Final rule: a top-level form's result is echoed **only if the form is not a `define` form and not a `(display …)` call** (see §5). This keeps the pinned example stdout exact.
3. **`SxprError` constructor takes `phase` first** (`constructor(phase, message, opts)`), the Forthlet-proven shape, so graft (7)'s `phase` field composes uniform actionable messages like `lex: unterminated string (line 2, col 5)` instead of being an optional afterthought.

---

## 1. Example programs

### `examples/square.sxpr` (canonical demo)

```
; square.sxpr — Sxpr MVP demo
(define (square x) (* x x))
(define (hyp a b) (+ (square a) (square b)))

(display (square 7))                       ; 49
(display (hyp 3 4))                        ; 25
(display (if (> (square 5) 20) "yes" "no"))  ; yes
(display (car (quote (8 9 10))))           ; 8 — code-as-data: the quoted list is a value
```

`node bin/sxpr.js examples/square.sxpr` must print exactly:

```
49
25
yes
8
```

### `examples/fib.sxpr` (recursion demo — graft 9)

```
; fib.sxpr — recursion demo
(define (fib n)
  (if (< n 2)
      n
      (+ (fib (- n 1)) (fib (- n 2)))))

(display (fib 15))                         ; 610
```

`node bin/sxpr.js examples/fib.sxpr` must print exactly `610\n`.

---

## 2. Grammar (EBNF)

```
program   ::= form*
form      ::= list | atom
list      ::= "(" form* ")"
atom      ::= number | string | boolean | symbol

number    ::= "-"? digits ( "." digits )?        ; e.g. 42, -3.5 — lexed via /^-?\d+(?:\.\d+)?$/
string    ::= '"' char* '"'                      ; escapes processed: \n \t \" \\ (minimal set, graft 4)
boolean   ::= "#t" | "#f"                        ; lexed as a symbol, mapped by the parser
symbol    ::= ( char - [whitespace | "(" | ")" | '"'] )+   ; maximal run; "+", "null?", "square", "#t" all lex as symbols
```

Lexing rules (one per token kind, tried in order at each position):

1. Whitespace (` `, `\t`, `\r`, `\n`) → skip, tracking 1-based `line`/`col`.
2. `;` → skip to end of line (line comment).
3. `(` / `)` → `lparen` / `rparen`, value = the character.
4. `^-?\d+(?:\.\d+)?` → `num`, value = `Number(match)`.
5. `"` → scan to closing `"`, processing the escape set `{ \n → newline, \t → tab, \" → ", \\ → \ }`; `\` followed by any other character → `SxprError('lex', 'invalid escape sequence \x')`; EOF before closing `"` → `SxprError('lex', 'unterminated string', {line, col})`. Token value = the processed characters between the quotes.
6. Otherwise → `sym`, value = the maximal run of characters not in `[ \t\r\n()"]` (this is how `+`, `-`, `null?`, `#t`, `#f` lex as symbols).

The parser maps sym `#t` → `true` and sym `#f` → `false`; every other sym becomes `new Sym(name)`.

---

## 3. Semantics

### 3.1 Values

Documented union (in `src/ast.js`):

```
Value = number | string | boolean | Sym | Value[] | Closure
```

The AST **is** the value model: `quote` returns code as data with zero conversion, and `car`/`cdr`/`cons` read and write executable structure. Builtins are the one value kind outside the union: plain JS functions `(args: Value[]) => Value` stored in `Environment` (the parser never produces a function literal, so `evaluate` only ever obtains them through `env.get`).

### 3.2 Numbers

IEEE-754 doubles via JS `Number`; literals match `-?\d+(\.\d+)?`. Arithmetic `+ - * /` are variadic; `-`/`/` with one argument are unary negate / reciprocal. Division by zero follows JS semantics (`(/ 1 0)` → `Infinity`; no error). `(/ 10 4)` → `2.5`.

### 3.3 Strings

Double-quoted JS strings. The **only** escapes processed are `\n`, `\t`, `\"`, `\\` (Cbit's minimal set, graft 4); any other `\x` is a lex error. No other string operations exist in the MVP beyond `str` and `display`.

### 3.4 Booleans and truthiness

`#t` / `#f` are JS `true` / `false`. **Only `#f` is falsy**: `0`, `""`, and `[]` are all truthy in `if` test position. `not` returns `args[0] !== false`.

### 3.5 Symbols

Identifiers are `Sym` instances (a class with one field `name`). String literals are plain JS strings, so `Sym` is unambiguous. `format(Sym)` prints the bare name.

### 3.6 Scoping

Lexical scope via a chained `Environment`: `new Environment(parent)` with `define(name, value)` (set/overwrite in **this** frame only, Map-backed) and `get(name)` (walk the parent chain; missing → `SxprError('eval', 'unbound symbol: <name>')`). **`set!` is deliberately absent** — redefinition via `define` only. A `Closure`'s captured `env` becomes the parent of its call frame, which is how `(f 2)` and `(f 3)` see different `x` while sharing captured bindings.

### 3.7 Function definition and calls

- `(define name expr)` — evaluates `expr`, binds `name` in the current frame, returns the value.
- `(define (name p…) body…)` — sugar: builds `new Closure(params, body, env)` and defines it; returns the closure. Every param must be a `Sym` (`eval: define parameter must be a symbol, got <x>`).
- `(lambda (p…) body…)` — `new Closure(params, body, env)`; multi-expression body = implicit begin (all forms evaluated in order, last value returned; empty body → `false`).
- **Application:** fresh `Environment(closure.env)`, bind each param name to the corresponding evaluated argument. Arity mismatch → `SxprError('eval', '<label> expects <n> argument(s), got <m>')` where `<label>` is the operator's source name when the operator is a `Sym`, else `closure`.
- **Recursion-depth guard (graft 8):** `src/eval.js` holds `const MAX_DEPTH = 1000` and a module-level `depth` counter incremented/decremented around every closure application (`try/finally`). Exceeding it throws `SxprError('eval', 'maximum recursion depth exceeded')` — a clean language error instead of a JS `RangeError` crash. Builtin application does not recurse into `evaluate` and does not increment depth.

### 3.8 Evaluation order

- `evalProgram(forms, env)` evaluates top-level forms strictly in order and returns one result per form.
- In an application `(f a b c)`: the operator is evaluated first, then operands left-to-right, then the call happens.
- `if` evaluates only the taken branch; `define` evaluates its value expression before binding.
- Builtins receive an already-evaluated `args` array; they cannot observe evaluation order.

### 3.9 Special forms — exactly four

`define`, `lambda`, `quote`, `if`. Everything else is a builtin. Special forms are recognized by name **before** the operator is looked up, so a user `define` of the name `define` cannot shadow the special form.

- `quote` — `(quote datum …)` returns the first datum unevaluated (the homoiconic move); extra datums are ignored; `(quote)` → `eval: quote expects exactly one datum, got 0`.
- `if` — `(if test then [else])`; arity 2–3 (`eval: if expects 2 or 3 arguments, got <n>`); the branch whose condition `!== false` is evaluated; missing `else` → returns `false`.

### 3.10 Builtins — the complete standard library (17 entries, one table)

`installGlobals(opts)` builds `new Environment(null)` and defines every entry below. Builtin signature: `(args: Value[]) => Value`. All errors are `SxprError` with phase `'eval'`; the exact message strings are part of the contract (they are what `test/builtins.test.js` asserts, graft 6).

| name | arity | behavior | error strings (exact) |
|---|---|---|---|
| `+` `-` `*` `/` | ≥1, variadic | numeric fold; `-`/`/` one arg = unary | `<op> expects at least 1 argument, got 0`; `<op> expects a number, got <format(v)>` |
| `=` `<` `>` `<=` `>=` | exactly 2 | numeric compare → boolean (`===`-strict equality for `=`) | `<op> expects 2 arguments, got <n>`; `<op> expects a number, got <format(v)>` |
| `not` | exactly 1 | `args[0] !== false` | `not expects 1 argument, got <n>` |
| `cons` | exactly 2 | `[args[0], ...args[1]]`; no dotted pairs | `cons expects 2 arguments, got <n>`; `cons expects a list as its second argument, got <format(b)>` |
| `car` | exactly 1 | first element | `car expects 1 argument, got <n>`; `car expects a list, got <format(v)>`; `car: empty list` |
| `cdr` | exactly 1 | rest as array (`v.slice(1)`) | `cdr expects 1 argument, got <n>`; `cdr expects a list, got <format(v)>`; `cdr: empty list` |
| `list` | ≥0, variadic | `[...args]` | — (no errors) |
| `null?` | exactly 1 | `Array.isArray(v) && v.length === 0` | `null? expects 1 argument, got <n>` |
| `display` | exactly 1 | `write(format(v) + "\n")`, returns `v` | `display expects 1 argument, got <n>` |
| `str` | exactly 1 | `format(v)` as a string value | `str expects 1 argument, got <n>` |

`display` writes through the **injectable sink** (graft 2): `installGlobals(opts?: { write?: (s: string) => void })`, default `write = (s) => process.stdout.write(s)`, so tests capture output without patching `process.stdout`.

### 3.11 Errors

One error type for every language-level failure (graft 7):

```js
export class SxprError extends Error {
  constructor(phase, message, opts = {})   // phase: 'lex' | 'parse' | 'eval'
}
```

Sets `this.name = 'SxprError'`, `this.phase = phase`, `this.line = opts.line ?? null`, `this.col = opts.col ?? null`, and composes `this.message` as `` `${phase}: ${message}` `` plus ` (line ${line})` when a line is present (plus `, col ${col}` when a col is also present). Examples of composed messages: `lex: unterminated string (line 2, col 5)`, `parse: unbalanced parentheses (line 1, col 1)`, `eval: unbound symbol: bogus`. Lexer/parser/eval/builtins all throw this one class, so the CLI can print `error: <message>` uniformly.

### 3.12 Non-goals (MVP honesty)

No tail-call optimization (the depth guard replaces the old "JS stack depth" caveat), no dotted pairs (`cons` requires a list tail), no macros, no `set!`, no `and`/`or`/`let`/`begin` special forms. String escapes are **no longer** a non-goal — the minimal set from graft 4 is in.

---

## 4. Module table (build queue, dependencies first)

All paths are relative to `C:/Users/Falki/Documents/interpreter`. Every contract below is exact enough that two modules written independently still link.

| # | path | imports | exports (exact signatures) | ~lines |
|---|---|---|---|---|
| 1 | `package.json` | — | `{ "name": "sxpr", "version": "0.1.0", "type": "module", "bin": { "sxpr": "bin/sxpr.js" }, "scripts": { "test": "node --test", "start": "node bin/sxpr.js" }, "engines": { "node": ">=18" } }` — no `dependencies`/`devDependencies` keys at all (the zero-dependency proof; `bin` and `engines` are grafts 3 and 10) | 10 |
| 2 | `src/errors.js` | — | `export class SxprError extends Error` — `constructor(phase: 'lex'\|'parse'\|'eval', message: string, opts?: { line?: number\|null, col?: number\|null })`; fields `name='SxprError'`, `phase`, `line`, `col`; composed message per §3.11 | 20 |
| 3 | `src/ast.js` | — | `export class Sym { constructor(name: string) }`; `export class Closure { constructor(params: string[], body: Value[], env: Environment) }`; `export function format(v: Value): string`; documented union `Value` (§3.1). `format`: number→`String(n)`, string→raw chars, boolean→`#t`/`#f`, Sym→`name`, array→`(a b c)` recursive (`[]`→`()`), Closure→`` `#<closure (${params.join(' ')})>` ``, JS function→`#<builtin>` | 30 |
| 4 | `src/lexer.js` | `errors.js` | `export const TOKEN = { LPAREN:'lparen', RPAREN:'rparen', NUM:'num', STR:'str', SYM:'sym' }`; `export function tokenize(src: string): Token[]`, `Token = { type: string, value: string\|number, line: number, col: number }` (1-based line/col of token start). Rules per §2; pure, no state | 70 |
| 5 | `src/parser.js` | `errors.js`, `ast.js` | `export function parseAll(tokens: Token[]): Value[]` (one value per top-level form; `parseAll([])` → `[]`); `export function parse(tokens: Token[], pos: number): [Value, number]`. Mapping per §2; errors: `parse` at pos past end → `SxprError('parse','unexpected end of input')`; stray `)` in form position → `SxprError('parse','unexpected )',{line,col})`; EOF inside list → `SxprError('parse','unbalanced parentheses',{line,col of the open paren})` | 50 |
| 6 | `src/env.js` | `errors.js` | `export class Environment { constructor(parent: Environment \| null = null) }`; `define(name: string, value: Value): void` (this frame only, Map-backed); `get(name: string): Value` (walk chain; miss → `SxprError('eval', 'unbound symbol: ' + name)`). No `set!` | 25 |
| 7 | `src/builtins.js` | `errors.js`, `ast.js` (`format`), `env.js` | `export function installGlobals(opts?: { write?: (s: string) => void }): Environment` — default `write = (s) => process.stdout.write(s)`; defines all 17 builtins per the §3.10 table with the exact error strings | 90 |
| 8 | `src/eval.js` | `errors.js`, `ast.js`, `env.js`, `builtins.js` | `export function evaluate(exp: Value, env: Environment): Value`; `export function evalProgram(forms: Value[], env: Environment): Value[]`. Dispatch + four special forms + closure application + `MAX_DEPTH = 1000` guard per §3.7–3.9 (name is `evaluate`, not `eval` — see finalization note 1) | 120 |
| 9 | `src/index.js` | all of `src/*` | Barrel (graft 5) — the single import surface for `bin` and every test: `export { SxprError } from './errors.js'`; `export { Sym, Closure, format } from './ast.js'`; `export { TOKEN, tokenize } from './lexer.js'`; `export { parseAll, parse } from './parser.js'`; `export { Environment } from './env.js'`; `export { installGlobals } from './builtins.js'`; `export { evaluate, evalProgram } from './eval.js'`; plus `export function runSource(source: string, opts?: { write?: (s: string) => void }): Value[]` — `evalProgram(parseAll(tokenize(source)), installGlobals(opts))` | 15 |
| 10 | `bin/sxpr.js` | `node:fs`, `node:readline`, `node:url`, `../src/index.js` | `#!/usr/bin/env node`; `export function main(argv: string[]): void` (argv = `process.argv` shape, `argv[0]` = script path); `export function chunkIsComplete(src: string): boolean`; `export function startRepl(input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): void`. Behavior per §5; entry guard `if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv);` | 70 |
| 11 | `test/lexer.test.js` | `node:test`, `node:assert/strict`, `../src/index.js` | Cases per §6.1 | 60 |
| 12 | `test/parser.test.js` | `node:test`, `node:assert/strict`, `../src/index.js` | Cases per §6.2 | 60 |
| 13 | `test/builtins.test.js` | `node:test`, `node:assert/strict`, `../src/index.js` | Table-driven cases per §6.3 | 80 |
| 14 | `test/eval.test.js` | `node:test`, `node:assert/strict`, `../src/index.js` | Cases per §6.4 | 80 |
| 15 | `test/cli.test.js` | `node:test`, `node:assert/strict`, `node:child_process`, `../src/index.js` (not needed — spawns) | Cases per §6.5 | 50 |
| 16 | `examples/square.sxpr` | — | Exact content §1; stdout `49\n25\nyes\n8\n` | 8 |
| 17 | `examples/fib.sxpr` | — | Exact content §1; stdout `610\n` | 7 |

---

## 5. CLI contract (`bin/sxpr.js`)

`main(argv)` dispatch, in order:

1. `argv[1] === '--version' || '-v'` → write `sxpr 0.1.0\n` to stdout, `process.exitCode = 0`.
2. `argv[1] === '--help' || '-h'` → write usage to stdout, exit 0. Usage text (pinned):
   ```
   usage: sxpr [file.sxpr]
          sxpr --version | --help
   ```
3. Any other `argv[1]` starting with `-` → usage to **stderr**, `process.exitCode = 1`.
4. `argv[1]` exists (a path) → **file mode**: `readFileSync(argv[1], 'utf8')` → `tokenize` → `parseAll` → `evalProgram(forms, installGlobals())`. Echo rule (finalization note 2): print `format(result) + "\n"` for each top-level form whose form is **not** a `define` form and **not** a `(display …)` call — i.e. `silent(form) = Array.isArray(form) && form[0] instanceof Sym && (form[0].name === 'define' || form[0].name === 'display')`. Success → exit 0. On error: `ENOENT` → stderr `error: cannot read file: <path>`; any other error → stderr `error: <err.message>`; `process.exitCode = 1`.
5. No args → **REPL mode**: `node:readline` `createInterface({ input, output })`, prompt `sxpr> `. Buffer input lines until `chunkIsComplete(buffer)` — true when the paren depth (count of `(` minus `)`, ignoring parens inside `"…"` string literals, respecting `\"`) is 0 and the buffer is not inside an unterminated string. Empty line → re-prompt. `.quit` or `.exit` → `rl.close()` (Ctrl-C also closes). A complete buffer is parsed as one form and evaluated in the **persistent** global env; the result is echoed with the same silent-form rule as file mode; an `SxprError` prints `error: <message>` and the REPL continues (never crashes).

The entry guard makes `bin/sxpr.js` safely importable (importing it from a test would otherwise run `main`); `test/cli.test.js` spawns it as a process instead of importing it.

---

## 6. Test strategy

Runner: `node:test` + `node:assert/strict` via `npm test` → `node --test`. No test framework dependency (zero `devDependencies`). Every test file imports **only** from `../src/index.js` (graft 5 — the barrel is the single import surface for bin and tests, making the import graph auditable in one file).

### 6.1 `test/lexer.test.js`
- `(define (square x) (* x x))` → the exact 11-token sequence with line/col: `(`(1,1) `define`(1,2) `(`(1,9) `square`(1,10) `x`(1,17) `)`(1,18) `(`(1,20) `*`(1,21) `x`(1,22) `)`(1,23) `)`(1,24).
- `42` → num 42; `-3.5` → num -3.5; `"hi"` → str `hi`; `"a\nb"` → str `a<newline>b` (escape processed); `"a\x"` → `SxprError` phase `lex`, message contains `invalid escape sequence`.
- `; comment` → `[]`; `#t`/`#f` → syms; unterminated `"abc` → `SxprError` phase `lex` with correct line/col; multi-line source → correct line increments.

### 6.2 `test/parser.test.js`
- `(square 7)` → `[new Sym('square'), 7]`; `(define (square x) (* x x))` → `[Sym('define'), [Sym('square'), Sym('x')], [Sym('*'), Sym('x'), Sym('x')]]`; `42` → 42; `"hi"` → `"hi"`; `#t` → `true`; `#f` → `false`.
- `(1 2` → `SxprError` phase `parse`, message `parse: unbalanced parentheses (line 1, col 1)` (the open paren's position); stray top-level `)` → `parse: unexpected )`; `parseAll([])` → `[]`.

### 6.3 `test/builtins.test.js` (table-driven, graft 6)
Build `env = installGlobals({ write: capture })` once. For **each of the 17 names**: a table row `[name, args, expected]` — call `env.get(name)(args)` and assert the exact result (plus captured sink for `display`). Plus a table of error rows `[name, badArgs, expectedMessage]` asserting every arity/type error string from the §3.10 table verbatim (e.g. `env.get('=')([1])` throws message `eval: = expects 2 arguments, got 1`; `env.get('car')([])` throws `eval: car: empty list`).

### 6.4 `test/eval.test.js` (end-to-end acceptance)
Via `runSource(source, { write: capture })`:
- `(define (square x) (* x x))` + `(square 7)` → results `[<closure>, 49]`, capture `''` (define is silent and a bare call doesn't print).
- `(+ 1 2 3)` → 6; `(/ 10 4)` → 2.5; `(- 10)` → -10; `(/ 8)` → 0.125.
- `(if (> 3 2) "yes" "no")` → `"yes"`; `(if #f 1)` → `false`; `(if 0 "yes" "no")` → `"yes"` (0 is truthy).
- `(car (quote (8 9 10)))` → 8; `(cons 1 (quote (2 3)))` → `[1,2,3]`; `(str (quote (1 2)))` → `"(1 2)"`; `(display 42)` → capture `"42\n"`, result 42.
- `((lambda (x) (* x x)) 5)` → 25; closure capture `(define f (lambda (x) (lambda (y) (+ x y))))` + `((f 2) 3)` → 5.
- `(bogus 1)` → `SxprError` message `eval: unbound symbol: bogus`; `(square)` after define → `eval: square expects 1 argument(s), got 0`.
- **Recursion guard:** `(define (boom n) (boom (+ n 1)))` + `(boom 0)` → `SxprError` message `eval: maximum recursion depth exceeded` (asserts `err instanceof SxprError`, not `RangeError`).
- Both example files run via `runSource` produce their pinned captures (`"49\n25\nyes\n8\n"`, `"610\n"`).

### 6.5 `test/cli.test.js` (the demoable path, graft 1)
`spawnSync(process.execPath, [...])` with cwd = project root:
- `['bin/sxpr.js', 'examples/square.sxpr']` → `status === 0`, stdout exactly `"49\n25\nyes\n8\n"`.
- `['bin/sxpr.js', 'examples/fib.sxpr']` → `status === 0`, stdout exactly `"610\n"`.
- `['bin/sxpr.js', '--version']` → status 0, stdout exactly `"sxpr 0.1.0\n"`; `['bin/sxpr.js', '--help']` → status 0.
- `['bin/sxpr.js', 'nope.sxpr']` → status 1, stderr contains `cannot read file`.
- `['bin/sxpr.js', '--bogus']` → status 1 (usage on stderr).
- REPL: spawn `['bin/sxpr.js']` with stdin `"(define (sq x) (* x x))\n(sq 6)\n.quit\n"` → status 0, stdout contains `36`.

---

## 7. Graft ledger

| # | Graft (source) | Where it landed |
|---|---|---|
| 1 | `test/cli.test.mjs` spawnSync pattern, `--version`/`--help`, missing-file → exit 1 (Cbit) | `test/cli.test.js` (§6.5) + `bin/sxpr.js` flag/exit-code contract (§5); named `.js` to match Sxpr's `"type": "module"` test set |
| 2 | Injectable write sink `installGlobals(opts?: {write})` defaulting to `process.stdout` (Cbit) | `src/builtins.js` contract (§3.10), threaded through `runSource(source, opts)` (§4 row 9) |
| 3 | `package.json` `"bin"` field (Cbit) | `package.json` (§4 row 1): `"bin": { "sxpr": "bin/sxpr.js" }` |
| 4 | Minimal string-escape set `\n \t \" \\` (Cbit) | `src/lexer.js` string rule (§2); removes "no string escapes" from non-goals (§3.12) |
| 5 | `src/index.js` barrel as single import surface (Forthlet) | `src/index.js` (§4 row 9); every test and `bin` import only from it |
| 6 | Table-driven builtin tests — all builtins called directly, exact results + exact error strings (Forthlet) | `test/builtins.test.js` (§6.3); forced the exact error-string table in §3.10 |
| 7 | `phase` field (`'lex'\|'parse'\|'eval'`) on the error type (Forthlet) | `SxprError` constructor + composed message format (§3.11) |
| 8 | Recursion-depth guard ~1000 in closure application (Forthlet) | `src/eval.js` `MAX_DEPTH = 1000` + module-level depth counter with `try/finally` (§3.7); tested in §6.4 |
| 9 | Second example with pinned exact stdout, `fib → 610` (Cbit/Forthlet) | `examples/fib.sxpr` (§1), asserted in §6.4 and §6.5 |
| 10 | `engines: { "node": ">=18" }` (Forthlet) | `package.json` (§4 row 1) |

---

## v0.2 — Extensions

**Scope.** v0.2 adds exactly seven features — TCO, `set!`, `let`, `cond`/`when`/`unless`, the string stdlib (6 entries), the list stdlib (6 entries), and `begin` — and nothing else. §1–§7 above remain in force verbatim; this section extends §3.9 (special forms: four → ten), §3.10 (builtin table: 17 → 29 entries), and §3.11 (the `phase` union gains `'builtin'`), and supersedes §3.12: TCO, `set!`, `let`, and `begin` are no longer non-goals.

**Files touched by v0.2** (every other path in the tree stays byte-identical to v0.1):

| path | change |
|---|---|
| `src/eval.js` | modify — TCO tail loop, six new special forms, `apply` export, `MAX_TAIL_ITERATIONS` |
| `src/builtins.js` | modify — 12 new builtin entries (string + list stdlib); imports `apply` from `./eval.js` |
| `test/tco.test.js` | create — TCO, `set!` errors, `let` scoping, `cond`/`when`/`unless`, `begin` |
| `test/stdlib.test.js` | create — table-driven tests for all 12 new builtins incl. exact error strings |
| `examples/v02.sxpr` | create — feature tour with pinned stdout (§v0.2.9) |
| `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json` | **unchanged** — see §v0.2.2 (why `env.js` needs no `set` method) and §v0.2.8 (why `errors.js` accepts the new phase as-is); the `package.json` version bump to `0.2.0` is out of scope for this batch |

### v0.2.1 TCO — tail-call optimization

`evaluate(exp, env)` is restructured from pure recursion into a **tail loop**: it keeps a working pair `(expr, frame)` and, whenever the next thing to evaluate is itself in tail position, reassigns `(expr, frame)` and continues the loop instead of making a JS recursive call. Only non-tail subexpressions recurse (through the depth-guarded helper `evalOperand`).

**Tail positions** (exactly these): the last expression of a `lambda`/`define` body; the taken branch of `if`; the last expression of a `begin`, of a `let` body, and of the taken `cond` clause; the last expression of a `when`/`unless` body. Everything else — application operands, `if`/`cond`/`when`/`unless` tests, `define` value expressions, `let` binding expressions, non-final `begin`/body expressions — is **non-tail** and must be evaluated via `evalOperand(exp, env)`.

**Loop contract** (pseudocode; the full per-form semantics are §v0.2.2–§v0.2.5):

```
evaluate(exp, env):
  expr ← exp; frame ← env; tailCalls ← 0
  loop:
    number | string | boolean  → return it
    Sym                        → return frame.get(expr.name)
    Closure                    → return it
    not Array                  → throw SxprError('eval', `cannot evaluate: ${format(expr)}`)
    Array whose head is a Sym naming a special form → handle per the switch below.
      Forms that have a tail subexpression (if, begin, let, cond, when, unless)
      set expr (and frame, for let) and CONTINUE the loop instead of returning;
      forms without one (define, lambda, quote, set!) return directly.
    otherwise (application):
      operator ← evaluate(head, frame)              ; head is atomic or a lambda literal
      args     ← exp.slice(1).map(a → evalOperand(a, frame))
      operator instanceof Closure:
        label ← head instanceof Sym ? head.name : 'closure'
        args.length !== operator.params.length → throw SxprError('eval',
          `${label} expects ${operator.params.length} argument(s), got ${args.length}`)
        tailCalls ← tailCalls + 1
        tailCalls > MAX_TAIL_ITERATIONS → throw SxprError('eval', 'maximum recursion depth exceeded')
        frame ← new Environment(operator.env); bind each param to its arg
        operator.body empty → return false
        evaluate every body form except the last via evalOperand; expr ← last body form
        CONTINUE the loop                                    ; ← this is the TCO step
      typeof operator === 'function' → return operator(args)  ; builtin: no loop, no depth change
      else → throw SxprError('eval', `not a function: ${format(operator)}`)
```

**Guard reconciliation (v0.1 §3.7 vs TCO).** v0.1's `MAX_DEPTH = 1000` counted JS recursion depth and fired on *every* closure application. Under TCO a tail application does not recurse, so `MAX_DEPTH` now guards **non-tail entries only**: `evalOperand(exp, env)` throws `SxprError('eval', 'maximum recursion depth exceeded')` when `depth >= MAX_DEPTH`, else `depth++` / `try { return evaluate(exp, env) } finally { depth-- }`. Tail applications are exempt from `MAX_DEPTH`, so `(down 20000)` runs 20 001 applications at live depth 1 and returns `0`. Pure TCO would turn v0.1's `(define (boom n) (boom (+ n 1)))` + `(boom 0)` into an infinite loop (the v0.1 `test/eval.test.js` guard test would hang), so each `evaluate()` invocation additionally caps tail iterations at `MAX_TAIL_ITERATIONS = 100_000`, throwing the same `eval: maximum recursion depth exceeded` — `(boom 0)` now terminates with the exact v0.1 error (~0.2 s), and `(down 20000)` is 5× under the cap. `evalProgram` is unchanged (`forms.map(form => evaluate(form, env))`).

**Acceptance:** `(define (down n) (if (= n 0) 0 (down (- n 1))))` then `(down 20000)` → `0`.

### v0.2.2 `set!` — mutation

`(set! name expr)` — `name` must be a `Sym`; `expr` is evaluated (non-tail, via `evalOperand`) in the **current** frame, then the **existing** binding is overwritten in the frame that owns it (the current frame or the nearest ancestor that has it) — never a new binding in the current frame. `set!` returns the new value.

`src/env.js` is **not** modified: `eval.js` walks the chain directly via the existing public fields (`f = frame; while (f && !f.bindings.has(name)) f = f.parent`) and calls `f.bindings.set(name, value)` on the owning frame's Map.

Exact errors (phase `eval`):

| source | message |
|---|---|
| `(set! x)` | `eval: set! expects 2 arguments, got 1` |
| `(set! 5 1)` | `eval: set! expects a symbol as its first argument, got 5` |
| `(set! missing 1)` with no binding anywhere in the chain | `eval: set!: unbound symbol: missing` |

This supersedes §3.6's "`set!` is deliberately absent".

### v0.2.3 `let` — parallel bindings, new scope

`(let ((x 1) (y 2)) body…)`:

1. **Parallel semantics:** every binding expression is evaluated in the **outer** frame (`frame` before the new scope) — bindings cannot see each other. `(define x 1)` + `(let ((x 2) (y x)) y)` → `1`.
2. A **new** `Environment(frame)` is created and all pairs are defined into it before the body runs; the body's last expression is the tail (loop-continued). Multi-expression body returns the last value; empty body → `false`.

Exact errors (phase `eval`):

| source | message |
|---|---|
| `(let)` | `eval: let expects at least 2 arguments, got 0` |
| `(let x 1)` | `eval: let expects a list of bindings, got x` |
| `(let ((1 2)) 3)` | `eval: let binding must be a (symbol expr) pair, got (1 2)` |

### v0.2.4 `cond` / `when` / `unless`

`(cond (p e…) (p2 e…) (else e…))` — clauses are non-empty lists. The first clause whose test is truthy (`!== false`) wins; its body expressions are evaluated in order (all but the last via `evalOperand`) and the last is the tail. `else` (a `Sym` named `else`) matches unconditionally and is legal **only** as the final clause. No clause matches → `false`; a winning clause with an empty body → `false`.

Exact errors (phase `eval`):

| source | message |
|---|---|
| `(cond)` | `eval: cond expects at least 1 argument, got 0` |
| `(cond 5)` | `eval: cond clause must be a list, got 5` |
| `(cond (else 1) (#f 2))` | `eval: cond: else clause must be last` |

`(when test body…)` ≡ `(cond (test body…))` and `(unless test body…)` ≡ `(cond ((not test) body…))` — implemented directly as special forms (v0.1 has no macros): evaluate the test (for `unless`, taken when the test `=== false`); if taken, the last body expression is the tail; if not taken or the body is empty → `false`. Arity: `(when)` → `eval: when expects at least 1 argument, got 0`; `(unless)` → `eval: unless expects at least 1 argument, got 0`.

### v0.2.5 `begin`

**v0.1 reality:** `begin` does **not** exist as a special form (§3.12 lists it as a non-goal; `SPECIAL_FORMS` is `['define','lambda','quote','if']`) — only `lambda` bodies are implicit-begin. v0.2 therefore **adds** `begin` as an explicit special form: `(begin e1 e2 …)` evaluates every expression in order (all but the last via `evalOperand`) and returns the last, which is the tail. `(begin)` → `false` (consistent with v0.1's empty-lambda-body rule). No arity errors.

### v0.2.6 String stdlib (6 new builtins)

All six are added to the single `installGlobals` table alongside the 17 v0.1 entries (which keep their exact v0.1 behavior and `eval`-phase error strings — see §v0.2.10). **Name-collision check:** none of the six names collides with any v0.1 builtin (`+ - * / = < > <= >= not cons car cdr list null? display str`); no rename is needed. Every error from a v0.2 builtin uses the new phase `'builtin'` (§v0.2.8); arity errors follow v0.1's `checkArity` wording (`<name> expects <n> argument(s), got <m>`), type errors use `<name> expects a <type>[ as its <position> argument], got <format(v)>`.

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `strlen` | exactly 1 | `s.length` | `builtin: strlen expects 1 argument, got <n>`; `builtin: strlen expects a string, got <format(v)>` |
| `str-append` | ≥0, variadic | `args.join('')`; zero args → `""` | `builtin: str-append expects a string, got <format(v)>` (first offending arg; no arity error) |
| `str-ref` | exactly 2 | `s[i]`; `i` must be an integer in `[0, s.length)` | `builtin: str-ref expects 2 arguments, got <n>`; `builtin: str-ref expects a string as its first argument, got <format(v)>`; `builtin: str-ref expects a number as its second argument, got <format(i)>`; `builtin: str-ref: index <format(i)> out of range for string of length <n>` |
| `str-substr` | exactly 2 + clamped 3rd | `s.slice(from, to)`; `from` must be an integer in `[0, s.length]`; `to` is clamped to `[0, s.length]` (`to < from` → `""`) | `builtin: str-substr expects 2 arguments, got <n>`; `builtin: str-substr expects a string as its first argument, got <format(v)>`; `builtin: str-substr expects a number as its second argument, got <format(f)>`; `builtin: str-substr expects a number as its third argument, got <format(t)>`; `builtin: str-substr: from <format(f)> out of range for string of length <n>`; `builtin: str-substr: to must be an integer, got <format(t)>` |
| `str-upcase` | exactly 1 | `s.toUpperCase()` | `builtin: str-upcase expects 1 argument, got <n>`; `builtin: str-upcase expects a string, got <format(v)>` |
| `str-downcase` | exactly 1 | `s.toLowerCase()` | `builtin: str-downcase expects 1 argument, got <n>`; `builtin: str-downcase expects a string, got <format(v)>` |

### v0.2.7 List stdlib (6 new builtins) + `apply`

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `length` | exactly 1 | `list.length` (`[]` → 0) | `builtin: length expects 1 argument, got <n>`; `builtin: length expects a list, got <format(v)>` |
| `list-ref` | exactly 2 | `list[i]`; `i` integer in `[0, list.length)` | `builtin: list-ref expects 2 arguments, got <n>`; `builtin: list-ref expects a list as its first argument, got <format(v)>`; `builtin: list-ref expects a number as its second argument, got <format(i)>`; `builtin: list-ref: index <format(i)> out of range for list of length <n>` |
| `reverse` | exactly 1 | new array `list.slice().reverse()`; input never mutated | `builtin: reverse expects 1 argument, got <n>`; `builtin: reverse expects a list, got <format(v)>` |
| `map` | exactly 2 | `[f(x) for each x]`; `f` applied via `apply` | `builtin: map expects 2 arguments, got <n>`; `builtin: map expects a function as its first argument, got <format(v)>`; `builtin: map expects a list as its second argument, got <format(v)>` |
| `filter` | exactly 2 | keeps `x` where `apply(f,[x]) !== false` | `builtin: filter expects 2 arguments, got <n>`; `builtin: filter expects a function as its first argument, got <format(v)>`; `builtin: filter expects a list as its second argument, got <format(v)>` |
| `fold` | exactly 3 | **left** fold: `acc = f(acc, x)` per element, start `init`; `[]` → `init` | `builtin: fold expects 3 arguments, got <n>`; `builtin: fold expects a function as its first argument, got <format(v)>`; `builtin: fold expects a list as its third argument, got <format(v)>` |

**`apply` (new export of `src/eval.js`):** `export function apply(fn, args)` — `typeof fn === 'function'` → `fn(args)` (the builtin checks its own arity); `fn instanceof Closure` → arity check `eval: closure expects <n> argument(s), got <m>`, `depth++`/`finally depth--` under the `MAX_DEPTH` guard, `new Environment(fn.env)` with params bound, evaluate the body, return the last value (empty body → `false`); otherwise `eval: not a function: <format(fn)>`. `map`/`filter`/`fold` call `apply` for every element, so a closure with the wrong arity surfaces as `eval: closure expects 2 argument(s), got 1` (phase `eval`, from `apply` — not `builtin`).

**ESM cycle note:** `src/builtins.js` gains `import { apply } from './eval.js'` while `src/eval.js` keeps `import { installGlobals } from './builtins.js'`. The cycle is safe **only because both are hoisted `function` declarations** — the code generator must not convert either to a `const`/arrow export (TDZ would break the cycle). `src/index.js` is unchanged: `apply` is consumed module-internally by `builtins.js`, and the two new test files import only names the barrel already exports (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `Environment`).

### v0.2.8 Error phases — `'builtin'` joins the union

§3.11's union becomes `phase: 'lex' | 'parse' | 'eval' | 'builtin'`. `src/errors.js` needs **no edit**: the constructor interpolates whatever phase string it is given (`${phase}: ${message}`), so `new SxprError('builtin', 'strlen expects a string, got 42')` composes `builtin: strlen expects a string, got 42`. v0.1's 17 builtins keep phase `'eval'` (their §3.10 strings are frozen by `test/builtins.test.js`); only the 12 new v0.2 builtins use `'builtin'`. The CLI already prints `error: <message>` for any `SxprError`, so no bin change is needed.

### v0.2.9 `examples/v02.sxpr` — feature tour with pinned stdout

Every non-`define` top-level form is wrapped in `(display …)` so the bin echo rule (§5) adds nothing to stdout. File content (pinned):

```
; v02.sxpr — v0.2 feature tour (SPEC.md §v0.2)
; Run: node bin/sxpr.js examples/v02.sxpr
; Pinned expected stdout — exactly the 26 lines after this comment block:
; 0
; 1
; 1
; 5
; 5
; 3
; 10
; big
; fallback
; yes
; #f
; 5
; foobar
;
; e
; ell
; lo
; MIXED
; mixed
; 3
; b
; (3 2 1)
; (1 4 9)
; (3 4)
; 10
; 3

; --- TCO ------------------------------------------------------------------
(define (down n) (if (= n 0) 0 (down (- n 1))))
(display (down 20000))

; --- set! -----------------------------------------------------------------
(define counter 0)
(display (set! counter (+ counter 1)))
(display counter)
(define acc 0)
(define (add n) (set! acc (+ acc n)))
(display (add 5))
(display acc)

; --- let (parallel semantics) ---------------------------------------------
(define outer 10)
(display (let ((x 1) (y 2)) (+ x y)))
(display (let ((outer 20) (y outer)) y))

; --- cond / when / unless ---------------------------------------------------
(display (cond ((> 3 2) "big") (else "small")))
(display (cond (#f 1) (else "fallback")))
(display (when (> 3 2) "yes"))
(display (unless (> 3 2) "no"))

; --- string stdlib ----------------------------------------------------------
(display (strlen "hello"))
(display (str-append "foo" "bar"))
(display (str-append))
(display (str-ref "hello" 1))
(display (str-substr "hello" 1 4))
(display (str-substr "hello" 3 99))
(display (str-upcase "MiXeD"))
(display (str-downcase "MiXeD"))

; --- list stdlib ------------------------------------------------------------
(display (length (quote (a b c))))
(display (list-ref (quote (a b c)) 1))
(display (reverse (quote (1 2 3))))
(display (map (lambda (x) (* x x)) (quote (1 2 3))))
(display (filter (lambda (x) (> x 2)) (quote (1 2 3 4))))
(display (fold + 0 (quote (1 2 3 4))))

; --- begin ------------------------------------------------------------------
(display (begin 1 2 3))
```

`node bin/sxpr.js examples/v02.sxpr` must print exactly the 26 lines pinned above (line 14 is the empty line from `(display (str-append))`).

### v0.2.10 v0.1 compatibility matrix

The v0.2 `src/eval.js` and `src/builtins.js` must keep every existing test green:

- `test/eval.test.js`: all 11 tests pass unchanged — `(square 7)` → 49; arithmetic folds; `if` truthiness; code-as-data; closure capture; `eval: unbound symbol: bogus`; `eval: square expects 1 argument(s), got 0`; **`(boom 0)` → `eval: maximum recursion depth exceeded`** (now via `MAX_TAIL_ITERATIONS`, §v0.2.1); `display` sink; both pinned example captures.
- `test/builtins.test.js`: the 17 v0.1 entries are reproduced **verbatim**, including the v0.1 quirks the test pins — `cons(1,[2])` → `eval: cons expects a list as its second argument, got 1` (formats `a`, not `b`, when the tail list has length 1), and `car([])`/`cdr([])` → `eval: car: empty list` / `eval: cdr: empty list` (the zero-arg check precedes the arity check).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` are untouched, so `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.

---

## v0.3 — Macros, numeric stdlib, file I/O

**Scope.** v0.3 adds exactly three feature groups — the numeric stdlib (`min`, `max`, `mod`, `abs`), file I/O (`read-file`, `write-file`, `file-exists?`), and `macro` (non-hygienic macros) — and nothing else. §1–§7 and §v0.2 remain in force verbatim; this section extends §3.9 (special forms: ten → eleven, `macro` joins `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`), §3.10 (builtin table: 29 → 36 entries), and §3.11 (the `phase` union gains `'macro'`), and supersedes §3.12's "no macros" non-goal.

**Files touched by v0.3** (every other path in the tree stays byte-identical to v0.2):

| path | change |
|---|---|
| `src/eval.js` | modify — `macro` special form, `Macro` import from `./ast.js`, macro expansion in the application path, `MAX_MACRO_EXPANSIONS` (all v0.2 behavior preserved) |
| `src/ast.js` | modify — `Macro` class + one `format` case `#<macro name>` (Sym/Closure classes and every other `format` case byte-identical) |
| `src/builtins.js` | modify — 7 new builtin entries (numeric stdlib + file I/O); adds `import { readFileSync, writeFileSync, existsSync } from 'node:fs'` (zero-dependency preserved — `node:fs` is a Node builtin); all 29 existing entries byte-identical |
| `test/macro.test.js` | create — definition, expansion, nested expansion, arity error, expansion-limit error |
| `test/numlib.test.js` | create — table-driven min/max/mod/abs incl. every exact error string |
| `test/io.test.js` | create — write-file/read-file roundtrip via a temp file under `os.tmpdir()` that gets deleted, `file-exists?` both ways, `read-file` ENOENT error |
| `examples/v03.sxpr` | create — feature tour with pinned stdout (§v0.3.6) |
| `src/index.js`, `bin/sxpr.js`, `src/env.js`, `src/errors.js`, `src/lexer.js`, `src/parser.js`, `package.json`, `examples/square.sxpr`, `examples/fib.sxpr`, `examples/v02.sxpr`, `test/lexer.test.js`, `test/parser.test.js`, `test/builtins.test.js`, `test/eval.test.js`, `test/cli.test.js`, `test/tco.test.js`, `test/stdlib.test.js` | **unchanged** — see §v0.3.7 (why `errors.js` accepts the new phase as-is, per the §v0.2.8 precedent) |

**`src/index.js` note.** The barrel is **not** modified in v0.3 (it is outside the fixed v0.3 file set), so `Macro` is not re-exported from it. `test/macro.test.js` imports `Macro` directly from `../src/ast.js` — the one documented exception to graft 5, mirroring how v0.2 consumed `apply` module-internally instead of widening the barrel. Every other v0.3 test imports only names the barrel already exports (`runSource`, `SxprError`, `installGlobals`).

### v0.3.1 Numeric stdlib (4 new builtins)

All four are added to the single `installGlobals` table alongside the 29 existing entries (which keep their exact behavior and phases). **Name-collision check:** `min`, `max`, `mod`, `abs` collide with none of the 29 existing names (`+ - * / = < > <= >= not cons car cdr list null? display str strlen str-append str-ref str-substr str-upcase str-downcase length list-ref reverse map filter fold`); no rename is needed. Every error from the four uses phase `'builtin'`.

**Value rendering in v0.3 builtin errors — `render(v)`:** strings render JSON-quoted (`"x"`), every other value renders via `format(v)` (`5`, `#t`, `(1 2)`). This is what pins the contract example `builtin: min expects numbers, got "x"` (a string arg renders with quotes; `format` alone would render it bare). v0.1/v0.2 error strings keep using `format(v)` verbatim — `render` is used **only** by the seven new v0.3 builtins.

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `min` | ≥1, variadic | `Math.min(...args)`; one arg → that arg | `builtin: min expects at least 1 argument, got 0`; `builtin: min expects numbers, got <render(v)>` (first offending arg) |
| `max` | ≥1, variadic | `Math.max(...args)`; one arg → that arg | `builtin: max expects at least 1 argument, got 0`; `builtin: max expects numbers, got <render(v)>` (first offending arg) |
| `mod` | exactly 2 | `args[0] % args[1]` — JS `%` semantics: sign follows the dividend (`mod(-7, 2)` → `-1`, `mod(7, -2)` → `1`), `mod(7, 0)` → `NaN` | `builtin: mod expects 2 arguments, got <n>`; `builtin: mod expects numbers, got <render(v)>` (first offending arg) |
| `abs` | exactly 1 | `Math.abs(args[0])` | `builtin: abs expects 1 argument, got <n>`; `builtin: abs expects numbers, got <render(v)>` |

### v0.3.2 File I/O (3 new builtins)

Wraps the `node:fs` sync APIs (`import { readFileSync, writeFileSync, existsSync } from 'node:fs'`). **Path semantics:** the path argument is a plain string passed straight to the fs call — relative paths resolve against `process.cwd()`; absolute paths (e.g. `join(tmpdir(), …)`) are equally valid. **Name-collision check:** none of the three names collides with the 29 existing entries. All errors phase `'builtin'`.

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `read-file` | exactly 1 | `readFileSync(path, 'utf8')` → contents as a string | `builtin: read-file expects 1 argument, got <n>`; `builtin: read-file expects a string as its first argument, got <render(v)>`; missing file (ENOENT) → `builtin: read-file: no such file: <path>`; any other fs error → `builtin: read-file: <err.message>` |
| `write-file` | exactly 2 | `writeFileSync(path, contents, 'utf8')`; returns `contents` | `builtin: write-file expects 2 arguments, got <n>`; `builtin: write-file expects a string as its first argument, got <render(v)>`; `builtin: write-file expects a string as its second argument, got <render(v)>`; fs error → `builtin: write-file: <err.message>` |
| `file-exists?` | exactly 1 | `existsSync(path)` → boolean (true for files **and** directories) | `builtin: file-exists? expects 1 argument, got <n>`; `builtin: file-exists? expects a string as its first argument, got <render(v)>` |

### v0.3.3 `macro` — non-hygienic macros

**Value (`src/ast.js`):** `export class Macro { constructor(name, params, body, env) }` — `name: string`, `params: string[]`, `body: Value[]`, `env: Environment` (the **defining** env). `format` gains exactly one new case, placed after the `Closure` case: `v instanceof Macro` → `` `#<macro ${v.name}>` ``. The `Value` typedef becomes `number | string | boolean | Sym | Value[] | Closure | Macro`; the `Sym` and `Closure` classes and every other `format` case stay byte-identical.

**Special form** (`src/eval.js` `SPECIAL_FORMS` gains `'macro'`): `(macro name (p…) body…)` — `name` must be a `Sym`; the parameter list must be an array whose every element is a `Sym`; builds `new Macro(name, params, body, frame)` and `frame.define(name, macro)`; returns the Macro (mirrors `define`'s return-the-closure rule). `(macro name (p…))` with an empty body is legal — calling it yields template `false`. `(macro)` / `(macro m)` (fewer than 3 elements) → `eval: macro expects at least 2 arguments, got <n>` where `n = expr.length - 1`.

**Expansion algorithm** — in the application path, when the operator of `(head arg…)` evaluates to a `Macro`, the call **expands** instead of applying. The check runs **before** operands are evaluated (macro args are bound unevaluated) and the result is `return`ed directly (macro calls are not TCO-looped):

```
expandMacroCall(macro, argDatums, callFrame):        ; argDatums = expr.slice(1), unevaluated
  root ← expansionChain === null
  if root: expansionChain ← { count: 0 }
  try:
    if argDatums.length !== macro.params.length →
      throw SxprError('eval', `macro ${macro.name} expects ${macro.params.length} argument(s), got ${argDatums.length}`)
    if expansionChain.count >= MAX_MACRO_EXPANSIONS →
      throw SxprError('macro', 'macro expansion limit exceeded')
    expansionChain.count++
    scope ← new Environment(macro.env)               ; params scope over the DEFINING env
    bind each param name to its UNEVALUATED arg datum
    template ← evaluate every body form in order in scope; the last value is the template
    return evaluate(template, callFrame)             ; template runs in the CALLER's frame
  finally:
    if root: expansionChain ← null
```

- **Nested expansion:** `evaluate(template, callFrame)` re-enters the application path, so a macro call anywhere inside the template (head **or** operand position) expands the same way and shares the chain's budget.
- **Chain budget:** `MAX_MACRO_EXPANSIONS = 1000` counts expansions **per chain** — a chain is one top-level macro call plus every nested expansion it triggers (`expansionChain` is a module-level slot set by the root expansion and cleared in its `finally`; a second top-level call starts a fresh chain). The 1001st expansion throws `macro: macro expansion limit exceeded`. This is what catches `(macro loop (x) (loop x))` + `(loop 1)`: each expansion's body `(loop x)` re-expands forever. Body/template evaluation calls `evaluate` **directly** (not `evalOperand`), so a 1000-expansion chain costs ~2000 JS frames and never trips `MAX_DEPTH` first.
- **Bare symbol:** after `(macro sq (x) …)`, the bare expression `sq` evaluates to the Macro value itself (`#<macro sq>`); only a list call `(sq …)` expands.
- **Non-goals:** no hygiene (params shadow same-named globals inside the template), no `quasiquote`/`unquote` (templates are built with `list`/`cons`/`quote` — there is no `'x` reader shorthand in the §2 grammar), macros are not `apply`-able (`apply` still throws `eval: not a function: #<macro sq>`), and a macro defined inside a closure body is visible only in that closure's scope chain.

### v0.3.4 Error phases — `'macro'` joins the union

§3.11's union becomes `phase: 'lex' | 'parse' | 'eval' | 'builtin' | 'macro'`. `src/errors.js` needs **no edit**: the constructor interpolates whatever phase string it is given (`${phase}: ${message}`), so `new SxprError('macro', 'macro expansion limit exceeded')` composes `macro: macro expansion limit exceeded` — the same precedent §v0.2.8 set for `'builtin'`. Phase per error source: numeric-stdlib and file-I/O errors → `'builtin'`; macro **definition** errors and macro-call **arity** errors → `'eval'`; macro **expansion-limit** error → `'macro'`. The CLI already prints `error: <message>` for any `SxprError`, so no bin change is needed.

### v0.3.5 Exact-errors table (every v0.3 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(min)` | `builtin: min expects at least 1 argument, got 0` |
| builtin | `(min "x")` or `(min 1 "x")` | `builtin: min expects numbers, got "x"` |
| builtin | `(max)` | `builtin: max expects at least 1 argument, got 0` |
| builtin | `(max 1 #t)` | `builtin: max expects numbers, got #t` |
| builtin | `(mod 1)` | `builtin: mod expects 2 arguments, got 1` |
| builtin | `(mod 1 2 3)` | `builtin: mod expects 2 arguments, got 3` |
| builtin | `(mod "a" 2)` | `builtin: mod expects numbers, got "a"` |
| builtin | `(abs)` | `builtin: abs expects 1 argument, got 0` |
| builtin | `(abs 1 2)` | `builtin: abs expects 1 argument, got 2` |
| builtin | `(abs "z")` | `builtin: abs expects numbers, got "z"` |
| builtin | `(read-file)` | `builtin: read-file expects 1 argument, got 0` |
| builtin | `(read-file 5)` | `builtin: read-file expects a string as its first argument, got 5` |
| builtin | `(read-file "missing")` (no such file) | `builtin: read-file: no such file: missing` |
| builtin | `(write-file "p")` | `builtin: write-file expects 2 arguments, got 1` |
| builtin | `(write-file 5 "x")` | `builtin: write-file expects a string as its first argument, got 5` |
| builtin | `(write-file "p" 5)` | `builtin: write-file expects a string as its second argument, got 5` |
| builtin | `(file-exists?)` | `builtin: file-exists? expects 1 argument, got 0` |
| builtin | `(file-exists? 5)` | `builtin: file-exists? expects a string as its first argument, got 5` |
| eval | `(macro)` | `eval: macro expects at least 2 arguments, got 0` |
| eval | `(macro m)` | `eval: macro expects at least 2 arguments, got 1` |
| eval | `(macro 5 (x) 1)` | `eval: macro name must be a symbol, got 5` |
| eval | `(macro m 5 1)` | `eval: macro parameter list must be a list, got 5` |
| eval | `(macro m (5) 1)` | `eval: macro parameter must be a symbol, got 5` |
| eval | `(twice)` after `(macro twice (x) (quote x))` | `eval: macro twice expects 1 argument(s), got 0` |
| eval | `(twice 1 2)` after `(macro twice (x) (quote x))` | `eval: macro twice expects 1 argument(s), got 2` |
| macro | `(macro loop (x) (loop x))` + `(loop 1)` | `macro: macro expansion limit exceeded` |

### v0.3.6 `examples/v03.sxpr` — feature tour with pinned stdout

Every non-`define` value-producing form is wrapped in `(display …)` so the bin echo rule (§5, unchanged) adds nothing for them; each top-level `(macro …)` form **does** echo its result (`#<macro name>`) because the bin silent rule only exempts `define`/`display` forms — those three echo lines are part of the pinned stdout. File content (pinned):

```
; v03.sxpr — v0.3 feature tour (SPEC.md §v0.3)
; Run: node bin/sxpr.js examples/v03.sxpr
; Pinned expected stdout — exactly the 16 lines after this comment block:
; 1
; 3
; 7
; 1
; -1
; 5
; 5
; #<macro twice>
; 42
; #<macro inc>
; #<macro inc2>
; 7
; hello sxpr
; hello sxpr
; #t
; #f

; --- numeric stdlib ---------------------------------------------------------
(display (min 3 1 2))
(display (max 3 1 2))
(display (min 7))
(display (mod 7 2))
(display (mod -7 2))
(display (abs -5))
(display (abs 5))

; --- macros -------------------------------------------------------------------
(macro twice (x) (list (quote +) x x))
(display (twice 21))
(macro inc (x) (list (quote +) x 1))
(macro inc2 (x) (list (quote inc) (list (quote inc) x)))
(display (inc2 5))

; --- file I/O -------------------------------------------------------------------
(display (write-file "v03-out.tmp" "hello sxpr"))
(display (read-file "v03-out.tmp"))
(display (file-exists? "v03-out.tmp"))
(display (file-exists? "no-such-file.sxpr"))
```

`node bin/sxpr.js examples/v03.sxpr` must print exactly the 16 lines pinned above. The run leaves `v03-out.tmp` in the process cwd (there is no delete-file builtin in v0.3); `test/io.test.js` unlinks it after asserting the capture. Derivation notes: `(twice 21)` → template `(+ 21 21)` → `42`; `(inc2 5)` → template `(inc (inc 5))` → inner `(inc 5)` → `(+ 5 1)` → `6` → outer → `(+ 6 1)` → `7`; `(mod -7 2)` → `-1` (JS `%` sign rule); `(display (write-file …))` prints the returned contents `hello sxpr`.

### v0.3.7 v0.1/v0.2 compatibility matrix

The v0.3 `src/eval.js`, `src/ast.js` and `src/builtins.js` must keep every existing test green:

- `test/eval.test.js`, `test/parser.test.js`, `test/lexer.test.js`: `src/ast.js` changes are additive (one class + one `format` case; `Sym`/`Closure`/existing `format` cases byte-identical), `src/lexer.js`/`src/parser.js` untouched → all pass unchanged.
- `test/builtins.test.js` / `test/stdlib.test.js`: the 29 existing entries are reproduced **verbatim** (v0.1's 17 with their `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first — plus v0.2's 12 with their `builtin`-phase strings); the 7 new entries are appended to the same table → both files pass unchanged.
- `test/tco.test.js`: `evaluate`'s tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, the ten v0.2 special-form cases and the `apply` export are byte-identical; the only application-path change is the `operator instanceof Macro` branch inserted **before** the `Closure` branch (no existing test binds a symbol to a Macro) and `'macro'` added to `SPECIAL_FORMS` (no existing test uses `macro` as a symbol) → all pass unchanged, including `(down 20000)` → `0` and `(boom 0)` → `eval: maximum recursion depth exceeded`.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` are untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `examples/v02.sxpr` capture (asserted in `test/tco.test.js`) is unaffected: v0.2 builtins and eval semantics are unchanged.

---

## v0.4 — Syntax-quote/unquote, iteration forms, parse-int

**Scope.** v0.4 adds exactly three feature groups — syntax-quote/unquote (the `` ` `` and `,` reader tokens plus the `quasiquote`/`unquote` special forms), the iteration forms (`for`, `while`), and the `parse-int` builtin — and nothing else. §1–§7, §v0.2 and §v0.3 remain in force verbatim; this section amends §2 (the lexer's token set and symbol character class; the parser's form rules), extends §3.9 (special forms: eleven → fifteen — `quasiquote`, `unquote`, `for`, `while` join `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`), extends §3.10 (builtin table: 36 → 37 entries), and adds `MAX_WHILE_ITERATIONS` to the guard family (`MAX_DEPTH` §3.7, `MAX_TAIL_ITERATIONS` §v0.2.1, `MAX_MACRO_EXPANSIONS` §v0.3.3). No new error phase — every v0.4 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin'` set (the §v0.2.8/§v0.3.4 union-widening precedent is not needed; `errors.js` already interpolates any phase string).

**Files touched by v0.4** (every other path in the tree stays byte-identical to v0.3):

| path | change |
|---|---|
| `src/lexer.js` | modify — `TOKEN` gains `BACKTICK`/`COMMA`; two new prefix rules ahead of the number rule; symbol character class extended (§v0.4.1); the five existing token rules byte-identical |
| `src/parser.js` | modify — backtick/comma form rules (§v0.4.2); every v0.1–v0.3 parse rule and error string byte-identical |
| `src/eval.js` | modify — `quasiquote`/`unquote`/`for`/`while` special forms, the `resolveQuasiquote` walker, `MAX_WHILE_ITERATIONS` (all v0.1/v0.2/v0.3 behavior incl. TCO and macros preserved) |
| `src/builtins.js` | modify — `parse-int` appended to the `installGlobals` table (36 → 37); all 36 existing entries byte-identical |
| `test/quasiquote.test.js` | create — template self-evaluation, unquote splicing at one level and nested, unquote-outside-quasiquote error, macro-with-quasiquote-body end-to-end |
| `test/iter.test.js` | create — `for` (zero/one/many iterations, result value, invisible loop var, non-integer bounds error) and `while` (zero/many passes, result value, `#t` guard error at the cap) |
| `test/parseint.test.js` | create — table-driven `parse-int` incl. every error case |
| `examples/v04.sxpr` | create — exercises every v0.4 feature; header comment pins exact expected stdout (§v0.4.6) |
| `src/ast.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.3 test and example | **unchanged** — quasiquote needs no new AST class (the datum `[Sym('quasiquote'), d]` is plain structure, exactly like `quote`); the barrel already exports every name the new tests import (`runSource`, `SxprError`, `Sym`, `format`, `tokenize`, `parseAll`, `installGlobals`) |

### v0.4.1 Lexer — backtick and comma prefix tokens

`TOKEN` becomes `{ LPAREN:'lparen', RPAREN:'rparen', NUM:'num', STR:'str', SYM:'sym', BACKTICK:'backtick', COMMA:'comma' }` — the first five entries byte-identical; the two new ones carry tokens `{ type:'backtick', value:'`', line, col }` and `{ type:'comma', value:',', line, col }` (1-based position of the character).

Dispatch order at each position (amends §2's rule list): 1 whitespace → skip (newline → `line++`, `col = 1`; else `col++`); 2 `;` → skip to end of line; 3 `(` → lparen; 4 `)` → rparen; **5 `` ` `` → backtick token**; **6 `,` → comma token**; 7 `^-?\d+(?:\.\d+)?` → num; 8 `"` → string (escape set unchanged); 9 otherwise → sym.

Two invariants:

- **The backtick and comma checks sit before the number and symbol rules**, so `` ` `` and `,` can never be absorbed into a number or a symbol: `` `42 `` → backtick + num 42 (the backtick check precedes the number rule), `,5` → comma + num 5.
- **The symbol rule's character class changes from `/[\s()"]/` to `/[\s()"`,]/`** — a maximal symbol run now also stops at backtick and comma. This is the only amendment to §2 rule 6. Consequence: `a,b` lexes as sym `a`, comma, sym `b` (v0.1 lexed it as one sym `a,b`; no existing test pins a comma inside a symbol, and comma has no datum-separator meaning in Sxpr — it is only ever the unquote prefix). The pinned 11-token sequence for `(define (square x) (* x x))` (§6.1) is byte-identical (that source contains neither character).

### v0.4.2 Parser — `` `datum `` and `,expr ``

`parse(tokens, pos)` gains two token-type branches (checked after the existing `rparen`/`lparen` branches; token types are disjoint, so relative order among the type checks is immaterial):

- `tok.type === 'backtick'` → parse the **next form** with the same `parse(tokens, pos + 1)` → return `[[new Sym('quasiquote'), datum], next]`.
- `tok.type === 'comma'` → parse the next form → return `[[new Sym('unquote'), expr], next]`.

The following form is parsed by the ordinary recursive `parse`, so nested lists/strings/symbols/numbers become template datums with zero conversion (parsing *is* the datum — the parser never evaluates): `` `(a ,b) `` → `[Sym('quasiquote'), [Sym('a'), [Sym('unquote'), Sym('b')]]]`; `(a `b)` → `[Sym('a'), [Sym('quasiquote'), Sym('b')]]`; `` `(+ 1 ,x) `` → `[Sym('quasiquote'), [Sym('+'), 1, [Sym('unquote'), Sym('x')]]]`.

Errors reuse the existing strings verbatim (the prefix tokens delegate to `parse` for their operand): backtick or comma at end of input → `parse: unexpected end of input`; `` ( ` ) `` → `parse: unexpected )`; `` `(a `` → `parse: unbalanced parentheses` (the open paren's line/col). `parseAll` is unchanged (`parseAll([])` → `[]`). Every v0.1–v0.3 parse rule and error string is byte-identical.

### v0.4.3 Eval — `quasiquote` / `unquote`

`SPECIAL_FORMS` gains `'quasiquote'` and `'unquote'` (the full fifteen: `define`, `lambda`, `quote`, `if`, `set!`, `let`, `cond`, `when`, `unless`, `begin`, `macro`, `quasiquote`, `unquote`, `for`, `while`).

**`case 'quasiquote'`** — `expr.length < 2` → `SxprError('eval', 'quasiquote expects exactly one datum, got ' + (expr.length - 1))` (mirrors `quote`; extra datums ignored). Otherwise `return resolveQuasiquote(expr[1], frame)` — returns directly, not TCO-looped.

**`resolveQuasiquote(node, frame)`** (module-level helper) walks the template datum and rebuilds it as a **new** array — the input datum is never mutated:

```
resolveQuasiquote(node, frame):
  if Array.isArray(node):
    if node[0] instanceof Sym and node[0].name === 'unquote' and node.length >= 2:
      return evalOperand(node[1], frame)        ; (unquote e) is replaced by e's VALUE; extra elements ignored
    if node[0] instanceof Sym and node[0].name === 'quasiquote' and node.length >= 2:
      return [new Sym('quasiquote'), resolveQuasiquote(node[1], frame)]   ; nested template rebuilt with ITS unquotes resolved
    return node.map((el) => resolveQuasiquote(el, frame))                 ; NEW array, element-wise
  return node    ; number | string | boolean | Sym | Closure | Macro self-evaluate into the template
```

- **Atoms self-evaluate**: symbols are *not* looked up — `` `x `` with `x` defined as 7 yields the symbol `x` itself; `` `(a ,x) `` yields `(a 7)` (the unquote is what forces evaluation).
- **Unquote binds to the nearest enclosing quasiquote**: `` `(a `(b ,c)) `` with c=7 → `[a, [quasiquote, [b, 7]]]` — `,c` belongs to the inner quasiquote, which is rebuilt with it resolved; `` `(a ,`b) `` → `[a, b]` — the `,` belongs to the outer quasiquote and its expression `` `b `` is evaluated (the inner quasiquote special form resolves to `b`).
- A length-1 `(unquote)` written inside a template is not an unquote node (no expression to evaluate) — it is copied as a plain datum.

**`case 'unquote'`** — `throw new SxprError('eval', 'unquote outside of quasiquote')` for any arity. This case is reached only when an unquote list is evaluated **outside** any quasiquote walk (e.g. top-level `(unquote 5)`); the walker consumes nested unquote nodes itself and never dispatches to this case.

**Macro flagship (v0.3 × v0.4)** — `(macro twice (x) `(* 2 ,x))` then `(twice 21)` → `42`: `expandMacroCall` binds `x` to the unevaluated arg datum `21` in the param scope; `evaluate(bodyForm, scope)` hits the `quasiquote` case, which resolves `(unquote x)` against that scope → template `[Sym('*'), 2, 21]`; the macro machinery then `evaluate`s the template in the caller's frame → `(* 2 21)` → `42`. The macro form itself echoes `#<macro twice>` per the §5 silent rule (unchanged).

### v0.4.4 Eval — `for` / `while`

Both join `SPECIAL_FORMS` (see §v0.4.3 list) and both **return directly** (no TCO loop; every body form is evaluated through `evalOperand`). Loop variables are invisible after the loop.

**`case 'for'`** — `(for (i start end) body…)`:

1. `expr.length < 2` → `SxprError('eval', 'for expects at least 2 arguments, got ' + (expr.length - 1))`.
2. `spec = expr[1]`; `!(Array.isArray(spec) && spec.length === 3 && spec[0] instanceof Sym)` → `SxprError('eval', 'for expects a (symbol start end) binding list, got ' + format(spec))` (one message covers non-list, wrong length, and non-symbol name).
3. `start = evalOperand(spec[1], frame)`; `end = evalOperand(spec[2], frame)`; `!(Number.isInteger(start) && Number.isInteger(end))` → `SxprError('eval', 'for expects integer bounds')` (no value formatting in this message).
4. `scope = new Environment(root)` where `root` is the bottom of the current frame's parent chain (`let root = frame; while (root.parent) root = root.parent`) — the **global env**; at top level `root === frame`. `i` lives only in `scope`, so it is invisible after the loop.
5. `result = false`; for `v = start; v < end; v++` (half-open range `start..end-1`): `scope.define(iName, v)` rebinds `i` each pass (`define` overwrites in `scope` only), then each body form is evaluated via `evalOperand(body[k], scope)` and `result` takes the last body value (empty body → `result` stays `false`).
6. `return result` — zero iterations (`start >= end`) → `false`.

**`case 'while'`** — `(while cond body…)`: module constant `const MAX_WHILE_ITERATIONS = 1_000_000`.

1. `expr.length < 2` → `SxprError('eval', 'while expects at least 1 argument, got ' + (expr.length - 1))` (mirrors `when`/`unless`).
2. `result = false; iterations = 0;` loop: `cond = evalOperand(expr[1], frame)`; if `cond === false` → break. `iterations++`; if `iterations > MAX_WHILE_ITERATIONS` → `throw new SxprError('eval', 'while exceeded 1000000 iterations')` (the literal `1000000`, not `1_000_000`, in the message). The body `expr.slice(2)` is evaluated in `frame` (no fresh scope — `while` binds nothing); each body form via `evalOperand`; `result` takes the last body value (empty body → pass value `false`).
3. `return result` — zero passes → `false`. `(while #t)` terminates with `eval: while exceeded 1000000 iterations` (the 1,000,001st pass throws) instead of hanging.

### v0.4.5 `parse-int` (src/builtins.js)

Appended to the single `installGlobals` table (36 → 37 entries; the 36 existing entries byte-identical incl. v0.1's pinned quirks). **Name-collision check:** `parse-int` collides with none of the 36 names. Phase `'builtin'`.

```js
'parse-int': (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `parse-int expects 1 argument, got ${args.length}`);
  const [s] = args;
  if (typeof s !== 'string') throw new SxprError('builtin', `parse-int expects a string, got ${format(s)}`);
  if (!/^[+-]?\d+$/.test(s)) throw new SxprError('builtin', `parse-int: invalid integer: ${s}`);
  return Number(s);
},
```

- Non-string arg → `format(s)` rendering (`5`, `#t`, `(1 2)`, bare symbol name) — matches the v0.2 `checkString` wording pattern.
- The string must match `/^[+-]?\d+$/`: `"42"` → `42`, `"-7"` → `-7`, `"+3"` → `3`, `"0"` → `0`, `"007"` → `7`, `"-0"` → `0`. Anything else (`"1.5"`, `"abc"`, `""`, `" 12"`, `"0x10"`, `"+"`, `"-"`, `"1 2"`) → `builtin: parse-int: invalid integer: <raw string content>` (for a string, `format(s)` is the raw content — no quotes).
- Returns a JS `number`.

### v0.4.6 `examples/v04.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing for them; the single top-level `(macro …)` form echoes `#<macro twice>` (the silent rule exempts only `define`/`display`) — that echo line is part of the pinned stdout. File content (pinned):

```
; v04.sxpr — v0.4 feature tour (SPEC.md §v0.4)
; Run: node bin/sxpr.js examples/v04.sxpr
; Pinned expected stdout — exactly the 17 lines after this comment block:
; (1 2 3)
; x
; (+ 1 7)
; (a (b 7) c)
; (a (quasiquote (b 7)))
; #<macro twice>
; 42
; 4
; 10
; 10
; 3
; 3
; #f
; 42
; -7
; 3
; 42

; --- syntax quote / unquote --------------------------------------------------
(display `(1 2 3))
(define x 7)
(display `x)
(display `(+ 1 ,x))
(display `(a (b ,x) c))
(display `(a `(b ,x)))

; --- macro + quasiquote flagship ---------------------------------------------
(macro twice (x) `(* 2 ,x))
(display (twice 21))

; --- for -----------------------------------------------------------------------
(display (for (i 0 5) i))
(define total 0)
(display (for (i 1 5) (set! total (+ total i))))
(display total)

; --- while ---------------------------------------------------------------------
(define n 0)
(display (while (< n 3) (set! n (+ n 1))))
(display n)
(display (while #f 1))

; --- parse-int -------------------------------------------------------------------
(display (parse-int "42"))
(display (parse-int "-7"))
(display (parse-int "+3"))
(display (parse-int (str 42)))
```

`node bin/sxpr.js examples/v04.sxpr` must print exactly the 17 lines pinned above. Derivation notes: `` `(1 2 3) `` → datum `(1 2 3)`; `` `x `` → the symbol `x` itself (self-evaluating); `` `(+ 1 ,x) `` with x=7 → `(+ 1 7)`; `` `(a (b ,x) c) `` → `(a (b 7) c)`; `` `(a `(b ,x)) `` → `(a (quasiquote (b 7)))` (nested quasiquote rebuilt with its unquote resolved); `(twice 21)` → template `(* 2 21)` → `42`; `(for (i 0 5) i)` → i = 0..4 → last body value `4`; `(for (i 1 5) (set! total (+ total i)))` → total 1→3→6→10, `set!` returns the new value → `10`; `(while (< n 3) (set! n (+ n 1)))` → 3 passes → last body value `3`; `(parse-int (str 42))` → `"42"` → `42`.

### v0.4.7 Exact-errors table (every v0.4 error case)

| phase | source | composed message |
|---|---|---|
| parse | `` ` `` at end of input | `parse: unexpected end of input` |
| parse | `,` at end of input | `parse: unexpected end of input` |
| eval | `(unquote 5)` outside any quasiquote | `eval: unquote outside of quasiquote` |
| eval | `(quasiquote)` | `eval: quasiquote expects exactly one datum, got 0` |
| eval | `(for)` | `eval: for expects at least 2 arguments, got 0` |
| eval | `(for 5 1)` | `eval: for expects a (symbol start end) binding list, got 5` |
| eval | `(for (i 0) 1)` | `eval: for expects a (symbol start end) binding list, got (i 0)` |
| eval | `(for (i 0.5 2) 1)` | `eval: for expects integer bounds` |
| eval | `(for (i 0 2.5) 1)` | `eval: for expects integer bounds` |
| eval | `(while)` | `eval: while expects at least 1 argument, got 0` |
| eval | `(while #t)` | `eval: while exceeded 1000000 iterations` |
| builtin | `(parse-int)` | `builtin: parse-int expects 1 argument, got 0` |
| builtin | `(parse-int "1" "2")` | `builtin: parse-int expects 1 argument, got 2` |
| builtin | `(parse-int 5)` | `builtin: parse-int expects a string, got 5` |
| builtin | `(parse-int "1.5")` | `builtin: parse-int: invalid integer: 1.5` |
| builtin | `(parse-int "abc")` | `builtin: parse-int: invalid integer: abc` |
| builtin | `(parse-int "")` | `builtin: parse-int: invalid integer: ` |
| builtin | `(parse-int " 12")` | `builtin: parse-int: invalid integer:  12` |
| builtin | `(parse-int "0x10")` | `builtin: parse-int: invalid integer: 0x10` |

### v0.4.8 v0.1/v0.2/v0.3 compatibility matrix

- `test/lexer.test.js` / `test/parser.test.js`: the five existing token rules and every v0.1–v0.3 parse rule/error string are byte-identical; the new token types and form rules trigger only on characters absent from every existing test source → pass unchanged.
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js`: `evaluate`'s tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply`, `expandMacroCall`/`MAX_MACRO_EXPANSIONS` and the eleven existing special-form cases are byte-identical; the four new `SPECIAL_FORMS` names are not used as ordinary symbols by any existing test (the macro test's recursive macro is named `loop`, not `for`/`while`) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02/v03 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js`: the 36 existing entries are reproduced verbatim (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `builtin`-phase strings); `parse-int` is appended → all pass unchanged.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected. `chunkIsComplete` counts only parens (outside strings), so backtick/comma input needs no bin change.

---

## v0.5 — apply, sort, error/try

**Scope.** v0.5 adds exactly three features — the `apply` special form, the `sort` builtin, and the `error` builtin + `try` special form — and nothing else. §1–§7, §v0.2, §v0.3 and §v0.4 remain in force verbatim; this section extends §3.9 (special forms: fifteen → seventeen — `apply` and `try` join `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`), extends §3.10 (builtin table: 37 → 39 entries — `sort` and `error`), and widens §3.11's `phase` union with `'user'` (the §v0.2.8/§v0.3.4 union-widening precedent — `errors.js` needs no edit; the constructor interpolates any phase string). No new guard constant: `apply` reuses `MAX_DEPTH` through the existing `apply` export, and `try` adds no loop.

**Files touched by v0.5** (every other path in the tree stays byte-identical to v0.4):

| path | change |
|---|---|
| `src/eval.js` | modify — `apply` and `try` special forms (§v0.5.1, §v0.5.3), the `apply` export gains an optional `label` parameter (§v0.5.1), `SPECIAL_FORMS` 15 → 17, import gains `BUILTIN_TABLE` from `./builtins.js`; ALL v0.1–v0.4 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS`) byte-identical |
| `src/builtins.js` | modify — `sort` and `error` appended (37 → 39 entries); the table object is hoisted from inside `installGlobals` to a module-level `export const BUILTIN_TABLE` (the 37 existing entries' contents byte-identical incl. v0.1's pinned quirks); `installGlobals(opts)` keeps its exact signature and sink behavior; `./ast.js` import gains `Closure` |
| `test/apply.test.js` | create — apply via builtin symbol / lambda literal / defined closure, empty args on a zero-param closure, arity error byte-identical to the normal call, non-function and non-list-args errors, form-arity errors, args-not-re-evaluated, shadowed-builtin symbol |
| `test/sort.test.js` | create — numbers with `<`/`>`, custom lambda comparator, stability, empty list, single element, input-not-mutated, non-list / non-comparator / arity errors, macro comparator rejection, comparator error propagation |
| `test/error.test.js` | create — `(error "boom")` raises phase `user`; error arity/type errors; try success passthrough; try catches the error builtin, a builtin error (parse-int), eval-phase errors, a macro-expansion error, an error raised inside a function body, an apply error; try arity error; native-JS-error normalization; nested try |
| `examples/v05.sxpr` | create — exercises every v0.5 feature; header comment pins exact expected stdout (§v0.5.6) |
| `src/ast.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.4 test and example | **unchanged** — `apply`/`try` need no new AST class; the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `Environment`, `Sym`); `BUILTIN_TABLE` is consumed module-internally by `eval.js`, mirroring how §v0.2.7 consumed `apply` module-internally instead of widening the barrel |

### v0.5.1 `apply` — special form + `apply` export extension (src/eval.js)

`SPECIAL_FORMS` gains `'apply'` (the full seventeen, §v0.4.3 list + `apply` + `try`). `(apply fn args-list)` — **exactly two operands**, mirroring `set!`'s wording: `expr.length !== 3` → `SxprError('eval', 'apply expects 2 arguments, got ' + (expr.length - 1))` — `(apply)` → `got 0`, `(apply +)` → `got 1`, `(apply + (list 1) (list 2))` → `got 3`. The form **returns directly** (not TCO-looped), like `quote`/`macro`/`for`/`while`. A bare `apply` symbol outside call position still evaluates through `env` (`eval: unbound symbol: apply`, same as v0.4 — the export is not env-bound).

**fn-operand resolution** (`expr[1]`, in this exact order):

1. `expr[1] instanceof Sym` **and** `Object.prototype.hasOwnProperty.call(BUILTIN_TABLE, expr[1].name)` → the builtin function value read straight from the table — **no env walk** (mirrors §3.9's no-shadowing rule: `(define + 5)` + `(apply + (list 1 2))` → `3`, not `got 5`).
2. else `expr[1] instanceof Sym` → `frame.get(expr[1].name)` — a `define`-created closure or any other binding; unbound → `eval: unbound symbol: <name>` (from `env.js`).
3. else `expr[1] instanceof Closure` or `typeof expr[1] === 'function'` → the operand itself (a Closure value used directly).
4. else → `evalOperand(expr[1], frame)` (depth-guarded; a lambda literal → `Closure`; `(quote (1 2))` → `[1 2]`; a nested call returning a function).

**Validation:** the resolved value must be a `Closure` or a JS `function`, else `SxprError('eval', 'apply expects a function, got ' + format(value))` — a `Macro` renders `#<macro sq>` (v0.3's "macros are not apply-able" rule, now with the apply-specific message), a number renders `5`, a string renders raw (`"x"` → `x`), a list renders `(1 2)`.

**args operand:** `evalOperand(expr[2], frame)`; the result must be an `Array`, else `SxprError('eval', 'apply expects a list of arguments, got ' + format(value))`. The array elements are the **already-evaluated arguments** — they are NOT re-evaluated (the existing `apply` export passes them straight to the builtin / binds them to params; `(apply car (list (quote (1 2))))` → `1` proves it — re-evaluating the element `[1 2]` would throw `not a function`). Check order: form arity → fn resolution → fn validation → args evaluation → args validation → dispatch (so `(apply 5 (bogus))` reports the fn error, not the args error).

**Dispatch** reuses the existing `apply` export, extended with one optional parameter:

```js
export function apply(fn, args, label = 'closure') { … }   // still a function declaration (ESM cycle §v0.2.7)
```

- `typeof fn === 'function'` → `return fn(args)` — the builtin checks its own arity, so `(apply + (list))` produces EXACTLY the builtin's normal-call message `eval: + expects at least 1 argument, got 0`.
- `fn instanceof Closure` → arity check `SxprError('eval', \`${label} expects ${fn.params.length} argument(s), got ${args.length}\`)` thrown **before** the depth bump (same order as the application path); then `depth++` / `finally depth--` under `MAX_DEPTH`, `new Environment(fn.env)` with each param bound to its arg element, body evaluated, last value returned (empty body → `false`).
- The apply special form passes `label = expr[1] instanceof Sym ? expr[1].name : 'closure'` — so `(define (f x) x)` + `(apply f (list 1 2))` throws `eval: f expects 1 argument(s), got 2`, byte-identical to `(f 1 2)`; `(apply (lambda (x) x) (list 1 2))` throws `eval: closure expects 1 argument(s), got 2`, byte-identical to `((lambda (x) x) 1 2)`.
- The default `label = 'closure'` keeps every existing call site's message byte-identical: `map`/`filter`/`fold` call `apply(args[0], [x])` and still surface `eval: closure expects 2 argument(s), got 1` for a wrong-arity closure (pinned by `test/stdlib.test.js`).

**Acceptance set (pinned):** `(apply + (list 1 2))` → `3`; `(apply * (list 2 3 4))` → `24`; `(apply (lambda (a b) (cons a b)) (list 1 (quote (2 3))))` → `(1 2 3)`; `(define (square x) (* x x))` + `(apply square (list 9))` → `81`; `(apply (lambda () 42) (list))` → `42` (empty args on a zero-param closure); `(apply + (list 1 2 3))` → `6`.

### v0.5.2 `sort` — builtin (src/builtins.js)

`(sort lst cmp)` — exactly 2 args else `builtin: sort expects 2 arguments, got <n>` (the v0.2 `listArity` wording). All `sort`-own errors phase `'builtin'`.

- `lst` must be an `Array`, else `builtin: sort expects a list, got <format(v)>` (the v0.2 `checkListArg(name, '', v)` shape — `5` → `got 5`, `true` → `got #t`, `"ab"` → `got ab`).
- `cmp` must be callable — `typeof cmp === 'function' || cmp instanceof Closure` — else `builtin: sort expects a comparator function, got <format(v)>`. This check is **dedicated**, not the loose `checkFunction` helper (which also accepts `Macro`s via `Array.isArray(v.params)`): a `Macro` comparator is rejected (`got #<macro sq>`), matching v0.3's "macros are not apply-able". `builtins.js`'s ast import becomes `import { format, Closure } from './ast.js'`.
- The comparator is called as `apply(cmp, [a, b])` with exactly two elements; **truthy** (`!== false`, the codebase's Sxpr truthiness) means `a` sorts before `b`. Comparator errors propagate normally (the `apply` call is not wrapped): `(sort (list 1 2) (lambda (a b) (error "cmp")))` throws `user: cmp`; `(sort (list 1 2) (lambda (a) #f))` throws `eval: closure expects 1 argument(s), got 2` (from `apply`).
- **Algorithm (pinned): stable merge sort**, module-level helper in `builtins.js`:

```js
function stableMergeSort(arr, less) {
  if (arr.length <= 1) return arr.slice();               // always a NEW array; input never mutated
  const mid = Math.floor(arr.length / 2);
  const left = stableMergeSort(arr.slice(0, mid), less);
  const right = stableMergeSort(arr.slice(mid), less);
  const out = new Array(arr.length);
  let i = 0, j = 0, k = 0;
  while (i < left.length && j < right.length) {
    out[k++] = less(right[j], left[i]) ? right[j++] : left[i++];   // equal → keep left (stability)
  }
  while (i < left.length) out[k++] = left[i++];
  while (j < right.length) out[k++] = right[j++];
  return out;
}
```

  with `less(a, b) = apply(cmp, [a, b]) !== false`. The comparator is called **exactly once per comparison** (~n log n calls), the input list is never mutated (`slice`-based), and the result is always a new array — `(sort (list) <)` → `()` and `(sort (list 1) <)` → `(1)` (single element: comparator never called). Ties (neither `less(a,b)` nor `less(b,a)`) preserve input order; a comparator that always returns `#f` returns the input order unchanged. Plain JS recursion — no `evaluate` involvement, no `MAX_DEPTH` cost.

- **Pinned:** `(sort (list 3 1 2) <)` → `(1 2 3)`; `(sort (list 3 1 2) >)` → `(3 2 1)`; `(sort (list (list 2 "b") (list 1 "a")) (lambda (a b) (< (car a) (car b))))` → `((1 a) (2 b))`; `(sort (list (list 1 "a") (list 1 "b") (list 0 "z")) (lambda (a b) (< (car a) (car b))))` → `((0 z) (1 a) (1 b))` (stability).

### v0.5.3 `error` builtin + `try` special form

**`error` (src/builtins.js):** `(error msg)` — exactly 1 arg else `builtin: error expects 1 argument, got <n>`; `msg` must be a `string` else `builtin: error expects a string, got <format(v)>` (v0.2 `checkString` wording — `5` → `got 5`, `true` → `got #t`, `(1)` → `got (1)`). Raises `new SxprError('user', msg)` — composed message `user: <msg>`, so the CLI prints `error: user: boom` for `(error "boom")` and `runSource`/`evaluate` callers catch an `SxprError` with `phase === 'user'`. `error` always throws (no success value); `try` is the form that consumes it.

**`try` (src/eval.js):** `SPECIAL_FORMS` gains `'try'`. `(try expr)` — **exactly one** operand else `SxprError('eval', 'try expects exactly 1 argument, got ' + (expr.length - 1))` (`(try)` → `got 0`; `(try 1 2)` → `got 2` — this arity error is thrown by `try` itself and is never self-caught). The form **returns directly** (not TCO-looped):

```js
case 'try': {
  if (expr.length !== 2) {
    throw new SxprError('eval', `try expects exactly 1 argument, got ${expr.length - 1}`);
  }
  try {
    return evalOperand(expr[1], frame);            // depth-guarded; the operand's own value
  } catch (err) {
    if (err instanceof SxprError) {
      return err.phase === 'user' ? err.message.slice(err.phase.length + 2) : err.message;
    }
    return typeof err?.message === 'string' ? err.message : String(err);
  }
}
```

- **Success:** returns the operand's value unchanged (`(try (+ 1 2))` → `3`; `(try "hi")` → `"hi"`; `(try (define z 9))` → `9` and binds `z`).
- **SxprError of phase `'user'`** → returns the message with the `user: ` phase prefix stripped — the `error` builtin's argument verbatim: `(try (error "boom"))` → `"boom"`.
- **SxprError of any other phase** (`eval`/`builtin`/`macro`/`lex`/`parse`) → returns the **full composed** `err.message`: `(try (parse-int "1.5"))` → `"builtin: parse-int: invalid integer: 1.5"`; `(try (bogus 1))` → `"eval: unbound symbol: bogus"`; `(try (unquote 5))` → `"eval: unquote outside of quasiquote"`; `(try (set! nope 1))` → `"eval: set!: unbound symbol: nope"`; with `(macro loop (x) (loop x))`, `(try (loop 1))` → `"macro: macro expansion limit exceeded"`.
- **Native JS error** → normalized to `String(err.message)` (fallback `String(err)`).
- Catches errors raised **anywhere** during the operand's evaluation — inside function bodies (`(define (guarded x) (try (if (> x 0) (str x) (error "negative"))))` + `(guarded -1)` → `"negative"`), during macro expansion, and from nested `apply` dispatch (`(try (apply 5 (list)))` → `"eval: apply expects a function, got 5"`). Nested: `(try (try (error "x")))` → `"x"` (the inner try returns a string; nothing left to catch).

### v0.5.4 Error phases — `'user'` joins the union

§3.11's union becomes `phase: 'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'`. `src/errors.js` needs **no edit** (the §v0.2.8/§v0.3.4 precedent): the constructor interpolates whatever phase string it is given (`${phase}: ${message}`), so `new SxprError('user', 'boom')` composes `user: boom`. Phase per error source: `error` builtin's arity/type errors → `'builtin'`; the error the `error` builtin raises → `'user'`; `apply`/`try` special-form errors → `'eval'`; `sort` errors → `'builtin'`. The CLI already prints `error: <message>` for any `SxprError`, so no bin change is needed.

### v0.5.5 Exact-errors table (every v0.5 error case)

| phase | source | composed message |
|---|---|---|
| eval | `(apply)` | `eval: apply expects 2 arguments, got 0` |
| eval | `(apply +)` | `eval: apply expects 2 arguments, got 1` |
| eval | `(apply + (list 1) (list 2))` | `eval: apply expects 2 arguments, got 3` |
| eval | `(apply 5 (list 1))` | `eval: apply expects a function, got 5` |
| eval | `(apply "x" (list))` | `eval: apply expects a function, got x` |
| eval | `(apply (quote (1 2)) (list))` | `eval: apply expects a function, got (1 2)` |
| eval | `(apply sq (list 1))` after `(macro sq (x) (quote x))` | `eval: apply expects a function, got #<macro sq>` |
| eval | `(apply bogus (list))` | `eval: unbound symbol: bogus` |
| eval | `(apply + 5)` | `eval: apply expects a list of arguments, got 5` |
| eval | `(apply + "ab")` | `eval: apply expects a list of arguments, got ab` |
| eval | `(apply + (quote 1))` | `eval: apply expects a list of arguments, got 1` |
| eval | `(apply (lambda (x) x) (list 1 2))` | `eval: closure expects 1 argument(s), got 2` |
| eval | `(apply f (list 1 2))` after `(define (f x) x)` — identical to `(f 1 2)` | `eval: f expects 1 argument(s), got 2` |
| eval | `(apply (lambda (x y) x) (list 1))` | `eval: closure expects 2 argument(s), got 1` |
| eval | `(apply + (list))` — the builtin's own arity error via dispatch | `eval: + expects at least 1 argument, got 0` |
| eval | `(sort (list 1 2) (lambda (a) #f))` — comparator arity error via `apply` | `eval: closure expects 1 argument(s), got 2` |
| eval | `(try)` | `eval: try expects exactly 1 argument, got 0` |
| eval | `(try 1 2)` | `eval: try expects exactly 1 argument, got 2` |
| builtin | `(sort)` | `builtin: sort expects 2 arguments, got 0` |
| builtin | `(sort (list 1))` | `builtin: sort expects 2 arguments, got 1` |
| builtin | `(sort (list 1) < 2)` | `builtin: sort expects 2 arguments, got 3` |
| builtin | `(sort 5 <)` | `builtin: sort expects a list, got 5` |
| builtin | `(sort true <)` | `builtin: sort expects a list, got #t` |
| builtin | `(sort "ab" <)` | `builtin: sort expects a list, got ab` |
| builtin | `(sort (list) 5)` | `builtin: sort expects a comparator function, got 5` |
| builtin | `(sort (list) (quote (1)))` | `builtin: sort expects a comparator function, got (1)` |
| builtin | `(sort (list) sq)` after `(macro sq (x) (quote x))` | `builtin: sort expects a comparator function, got #<macro sq>` |
| builtin | `(error)` | `builtin: error expects 1 argument, got 0` |
| builtin | `(error "a" "b")` | `builtin: error expects 1 argument, got 2` |
| builtin | `(error 5)` | `builtin: error expects a string, got 5` |
| builtin | `(error true)` | `builtin: error expects a string, got #t` |
| builtin | `(error (list 1))` | `builtin: error expects a string, got (1)` |
| user | `(error "boom")` — the raised error (CLI prints `error: user: boom`) | `user: boom` |

### v0.5.6 `examples/v05.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the two `(define …)` forms are silent; there are no `macro` forms, so no echo lines). File content (pinned):

```
; v05.sxpr — v0.5 feature tour (SPEC.md §v0.5)
; Run: node bin/sxpr.js examples/v05.sxpr
; Pinned expected stdout — exactly the 14 lines after this comment block:
; 3
; 24
; (1 2 3)
; 81
; 42
; (1 2 3)
; ((0 z) (1 a) (1 b))
; ()
; 3
; boom
; builtin: parse-int: invalid integer: 1.5
; eval: unbound symbol: bogus
; 5
; negative

; --- apply -------------------------------------------------------------------
(display (apply + (list 1 2)))
(display (apply * (list 2 3 4)))
(display (apply (lambda (a b) (cons a b)) (list 1 (quote (2 3)))))
(define (square x) (* x x))
(display (apply square (list 9)))
(display (apply (lambda () 42) (list)))

; --- sort ----------------------------------------------------------------------
(display (sort (list 3 1 2) <))
(display (sort (list (list 1 "a") (list 1 "b") (list 0 "z")) (lambda (a b) (< (car a) (car b)))))
(display (sort (list) <))

; --- error / try -----------------------------------------------------------------
(display (try (+ 1 2)))
(display (try (error "boom")))
(display (try (parse-int "1.5")))
(display (try (bogus 1)))
(define (guarded x) (try (if (> x 0) (str x) (error "negative"))))
(display (guarded 5))
(display (guarded -1))
```

`node bin/sxpr.js examples/v05.sxpr` must print exactly the 14 lines pinned above. Derivation notes: `(apply + (list 1 2))` → builtin `+` via table → `+([1,2])` → `3`; `(apply * (list 2 3 4))` → `24`; `(apply (lambda (a b) (cons a b)) (list 1 (quote (2 3))))` → args `[1, [2 3]]` → `cons(1,[2,3])` → `(1 2 3)` (the v0.1 cons quirk `a === b.length` does not fire: `1 !== 2`); `(apply square (list 9))` → closure dispatch labeled `square` → `81`; `(apply (lambda () 42) (list))` → zero-param closure, empty args → `42`; `(sort (list 3 1 2) <)` → `(1 2 3)`; the stability line → `((0 z) (1 a) (1 b))` (the two `(1 …)` entries keep input order); `(sort (list) <)` → `()`; `(try (+ 1 2))` → `3`; `(try (error "boom"))` → `"boom"` (user-phase prefix stripped); `(try (parse-int "1.5"))` → `"builtin: parse-int: invalid integer: 1.5"` (full composed message); `(try (bogus 1))` → `"eval: unbound symbol: bogus"`; `(guarded 5)` → `(str 5)` → `"5"`; `(guarded -1)` → `(error "negative")` raised inside the function body → caught → `"negative"`.

### v0.5.7 v0.1–v0.4 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js`: `evaluate`'s tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS` and the fifteen existing special-form cases are byte-identical; the two new `SPECIAL_FORMS` names are not used as ordinary symbols by any existing test source (verified: no existing test contains `apply` or `try` in Sxpr position — the `apply` export is imported module-internally, never via the barrel) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02/v03/v04 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js`: the 37 existing entries are reproduced **verbatim** inside the hoisted `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `builtin`-phase strings; `parse-int`'s `-0` → `0` normalization); `sort` and `error` are appended → all pass unchanged. The `apply` export's new optional `label` parameter defaults to `'closure'`, so `map`/`filter`/`fold`'s pinned `eval: closure expects 2 argument(s), got 1` is byte-identical.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: `BUILTIN_TABLE` is consumed module-internally by `eval.js` (the §v0.2.7 `apply` precedent), so the barrel's export list is untouched; the new tests import only names the barrel already exports. **TDZ rule:** `eval.js` must read `BUILTIN_TABLE` only inside function bodies — in the `index.js` import order, `builtins.js`'s dependency `eval.js` runs its body before `builtins.js`'s `const BUILTIN_TABLE` initializer completes (the §v0.2.7 cycle), so a module-top-level read in `eval.js` would throw `ReferenceError`. `evaluate` and `apply` must stay `function` declarations.

---

## v0.6 — eval, assoc, string comparisons

**Scope.** v0.6 adds exactly three features — the `eval` special form, the `assoc` builtin, and the five string-comparison builtins (`string=?`, `string<?`, `string>?`, `string<=?`, `string>=?`) — and nothing else. §1–§7, §v0.2, §v0.3, §v0.4 and §v0.5 remain in force verbatim; this section extends §3.9 (special forms: seventeen → eighteen — `eval` joins `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`try`) and §3.10 (builtin table: 39 → 45 entries — `assoc` plus the five string comparisons). No new error phase — every v0.6 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). No new guard constant — `eval`'s inner evaluation is depth-guarded through the existing `evalOperand`/`MAX_DEPTH` machinery (§3.7).

**Files touched by v0.6** (every other path in the tree stays byte-identical to v0.5):

| path | change |
|---|---|
| `src/eval.js` | modify — `eval` special form (§v0.6.1): `SPECIAL_FORMS` 17 → 18, new `case 'eval'`, imports gain `tokenize` from `./lexer.js` and `parseAll` from `./parser.js`; ALL v0.1–v0.5 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + `apply`/`try` special forms, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS`) byte-identical |
| `src/builtins.js` | modify — `assoc` + the five string comparisons appended to `BUILTIN_TABLE` (39 → 45 entries); the 39 existing entries byte-identical incl. v0.1's pinned quirks; module helpers gain `deepEqual` and the `strCompare` factory; the `./ast.js` import gains `Sym` (`import { format, Closure, Sym } from './ast.js'`); `installGlobals(opts)` signature and sink behavior unchanged |
| `test/evalfn.test.js` | create — eval over string (single form, multi-form last-value), eval over quoted datum, eval over number, empty-program error, inner error propagation (unbound symbol), eval seeing env bindings defined before it, form-arity errors |
| `test/assoc.test.js` | create — hit by number key, hit by string key, hit by list key (deep equal), miss → `#f`, non-list elements skipped, non-list alist error, arity error |
| `test/strings.test.js` | create — table-driven `string=?`/`string<?`/`string>?`/`string<=?`/`string>=?` incl. case sensitivity (`"Z"` vs `"a"`), empty strings, arity errors, non-string argument errors |
| `examples/v06.sxpr` | create — exercises every v0.6 feature; header comment pins exact expected stdout (§v0.6.5) |
| `src/ast.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.5 test and example | **unchanged** — `eval` needs no new AST class and no lexer/parser change (the string operand is re-fed through the existing `tokenize`/`parseAll` exports); the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `Sym`, `format`) |

**Import-cycle note.** `src/eval.js` gains `import { tokenize } from './lexer.js'` and `import { parseAll } from './parser.js'`. Neither module imports `eval.js` (`lexer.js` imports only `errors.js`; `parser.js` imports `errors.js` + `ast.js`), so this adds no cycle — the only cycle in the graph stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7), whose TDZ rule is unchanged: `evaluate` and `apply` stay `function` declarations and `BUILTIN_TABLE` is read only inside function bodies.

### v0.6.1 `eval` — special form (src/eval.js)

`SPECIAL_FORMS` gains `'eval'` (the full eighteen — the §v0.5 seventeen plus `eval`). `(eval operand)` — **exactly one** operand, mirroring `try`'s single-operand shape: `expr.length !== 2` → `SxprError('eval', 'eval expects 1 argument, got ' + (expr.length - 1))` — `(eval)` → `got 0`, `(eval 1 2)` → `got 2`. The form **returns directly** (not TCO-looped), like `quote`/`macro`/`apply`/`try`/`for`/`while`. A bare `eval` symbol outside call position still evaluates through `env` (`eval: unbound symbol: eval` — the JS export is named `evaluate`, finalization note 1; no JS binding named `eval` is created, and the string `'eval'` inside the `SPECIAL_FORMS` array is not a binding).

**Semantics — the operand is evaluated FIRST** (via the depth-guarded `evalOperand`), then the result is dispatched on its type:

```js
case 'eval': {
  if (expr.length !== 2) {
    throw new SxprError('eval', `eval expects 1 argument, got ${expr.length - 1}`);
  }
  const value = evalOperand(expr[1], frame);
  if (typeof value === 'string') {
    const forms = parseAll(tokenize(value));   // lex/parse errors propagate with their own phase
    if (forms.length === 0) {
      throw new SxprError('eval', 'eval: empty program');
    }
    let result = false;
    for (const form of forms) {
      result = evalOperand(form, frame);       // every form runs in the CURRENT frame, in order
    }
    return result;                             // the LAST form's value is the result of eval
  }
  return evalOperand(value, frame);            // number | boolean | Sym | array datum → re-evaluated
}
```

- **String result** → the string is re-fed through the existing `tokenize` + `parseAll` exports and **every** parsed form is evaluated in the **current environment** in order; the **last** form's value is the result of `eval`. A string that yields **zero forms** (`""`, `"   "`, `"; just a comment"`) → `SxprError('eval', 'eval: empty program')` — composed `eval: eval: empty program`.
- **Non-string result** (`number`, `boolean`, `Sym`, or list datum) → the value is **re-evaluated as a datum** in the current environment: `(eval 5)` → `5`; `(eval '(+ 1 2))` → the operand evaluates to the datum `[Sym('+'), 1, 2]` → re-evaluated → `3`; `(eval (quote (1 2)))` → datum `[1, 2]` → application path → `eval: not a function: 1`.
- **Error propagation:** errors raised by the inner evaluation — or by the inner `tokenize`/`parseAll` — propagate with their **original phase and message**: `(eval "(bogus 1)")` → `eval: unbound symbol: bogus`; `(eval "(1 2")` → `parse: unbalanced parentheses (line 1, col 1)`; `(eval "\"abc")` (unterminated inner string) → `lex: unterminated string (line 1, col 1)`. `eval` catches nothing itself (that is `try`'s job — `(try (eval "(bogus 1)"))` → `"eval: unbound symbol: bogus"`).
- **Depth:** every inner evaluation is a normal recursive `evaluate()` call through `evalOperand`, so `MAX_DEPTH` applies to it (a string whose forms recurse forever trips `eval: maximum recursion depth exceeded` exactly like a direct call).
- **Env visibility:** the parsed forms run in `frame`, so they see every binding defined before the `eval` call — `(define zz 7)` + `(eval "zz")` → `7`; inside a closure, `(define (f y) (eval (str y)))` + `(f 3)` → operand `(str y)` → `"3"` → parsed form `3` → `3`.

### v0.6.2 `assoc` — builtin (src/builtins.js)

`(assoc key alist)` — exactly 2 args else `builtin: assoc expects 2 arguments, got <n>` (the v0.2 `listArity` wording; phase `'builtin'`). **Name-collision check:** `assoc` collides with none of the 39 existing names.

- `alist` must be an `Array`, else `builtin: assoc expects a list, got <format(v)>` (the v0.2 `checkListArg(name, '', v)` / v0.5 `sort` shape — `5` → `got 5`, `true` → `got #t`, `"ab"` → `got ab`).
- **Deep-equality helper** (module-level in `builtins.js`; the `./ast.js` import gains `Sym`):

```js
function deepEqual(a, b) {
  if (a === b) return true;                                  // numbers, strings, booleans (===-strict)
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  return false;
}
```

- **Scan:** elements are scanned in order; **non-list elements are SKIPPED** (numbers, strings, booleans, Closures and Macros never match); the **first list element whose CAR is deep-equal to `key` is RETURNED — the whole element** (e.g. `(assoc 2 (list (list 1 'a) (list 2 'b)))` → the element `[2, Sym('b')]`, which `format`s as `(2 b)`). An empty-list element `[]` has no CAR (`el[0]` is `undefined`, never deep-equal to a Value) and so never matches. No match → `false` (`#f`).

```js
assoc: (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `assoc expects 2 arguments, got ${args.length}`);
  const [key, alist] = args;
  if (!Array.isArray(alist)) throw new SxprError('builtin', `assoc expects a list, got ${format(alist)}`);
  for (const el of alist) {
    if (!Array.isArray(el)) continue;                        // non-list elements are skipped
    if (deepEqual(key, el[0])) return el;                    // the whole element is returned
  }
  return false;
},
```

- **Pinned:** `(assoc 2 (list (list 1 'a) (list 2 'b)))` → `(2 b)`; `(assoc "b" (list (list "x" 1) (list "y" 2)))` → `(y 2)`; `(assoc (quote (1 2)) (list (list (quote (1 2)) "v")))` → `((1 2) v)` (list key — element-wise deep compare); `(assoc 9 (list (list 1 "a")))` → `#f`; `(assoc 1 (list 5 (list 1 "a")))` → `(1 a)` (the number element `5` is skipped); `(assoc k (list (list k 1)))` after `(define k 5)` → key `5` vs element `[5, 1]`'s car `5` → `(5 1)`.

### v0.6.3 String comparisons — five builtins (src/builtins.js)

`string=?`, `string<?`, `string>?`, `string<=?`, `string>=?` — appended to the same `BUILTIN_TABLE` (39 → 45 with `assoc`; the 39 existing entries byte-identical). **Name-collision check:** none of the five collides with the 39 existing names (`=`/`<`/`>`/`<=`/`>=` are the numeric comparators; the `string`-prefixed names are distinct). All errors phase `'builtin'`. Each takes **exactly two strings**; JS comparison semantics (UTF-16 code-unit order, case-sensitive — `"Z"` sorts before `"a"`). One shared factory (module-level), then five one-line entries:

```js
function strCompare(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [a, b] = args;
    if (typeof a !== 'string' || typeof b !== 'string') {
      throw new SxprError('builtin', `${name} expects two strings, got ${format(typeof a === 'string' ? b : a)}`);
    }
    return fn(a, b);
  };
}

'string=?':  strCompare('string=?',  (a, b) => a === b),
'string<?':  strCompare('string<?',  (a, b) => a < b),
'string>?':  strCompare('string>?',  (a, b) => a > b),
'string<=?': strCompare('string<=?', (a, b) => a <= b),
'string>=?': strCompare('string>=?', (a, b) => a >= b),
```

- The non-string error formats the **first offending argument** (`(string=? 5 "a")` → `got 5`; `(string=? "a" 5)` → `got 5`; `(string=? 5 6)` → `got 5`). The offending value is by definition not a string, so `format(v)` and `renderArg(v)` coincide — `format` is used (the v0.1/v0.2 renderer).
- Returns a JS `boolean` (`format` → `#t`/`#f`).

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `string=?` | exactly 2 | `a === b` | `builtin: string=? expects 2 arguments, got <n>`; `builtin: string=? expects two strings, got <format(v)>` |
| `string<?` | exactly 2 | `a < b` | `builtin: string<? expects 2 arguments, got <n>`; `builtin: string<? expects two strings, got <format(v)>` |
| `string>?` | exactly 2 | `a > b` | `builtin: string>? expects 2 arguments, got <n>`; `builtin: string>? expects two strings, got <format(v)>` |
| `string<=?` | exactly 2 | `a <= b` | `builtin: string<=? expects 2 arguments, got <n>`; `builtin: string<=? expects two strings, got <format(v)>` |
| `string>=?` | exactly 2 | `a >= b` | `builtin: string>=? expects 2 arguments, got <n>`; `builtin: string>=? expects two strings, got <format(v)>` |

### v0.6.4 Exact-errors table (every v0.6 error case)

| phase | source | composed message |
|---|---|---|
| eval | `(eval)` | `eval: eval expects 1 argument, got 0` |
| eval | `(eval 1 2)` | `eval: eval expects 1 argument, got 2` |
| eval | `(eval "")` | `eval: eval: empty program` |
| eval | `(eval "   ")` | `eval: eval: empty program` |
| eval | `(eval "; only a comment")` | `eval: eval: empty program` |
| eval | `(eval "(bogus 1)")` — inner error propagates | `eval: unbound symbol: bogus` |
| eval | `(eval "(1 2")` — inner parse error propagates | `parse: unbalanced parentheses (line 1, col 1)` |
| eval | `(eval "\"abc")` — inner lex error propagates | `lex: unterminated string (line 1, col 1)` |
| eval | `(eval (quote (1 2)))` — datum re-evaluated | `eval: not a function: 1` |
| builtin | `(assoc)` | `builtin: assoc expects 2 arguments, got 0` |
| builtin | `(assoc 1)` | `builtin: assoc expects 2 arguments, got 1` |
| builtin | `(assoc 1 (list) 2)` | `builtin: assoc expects 2 arguments, got 3` |
| builtin | `(assoc 1 5)` | `builtin: assoc expects a list, got 5` |
| builtin | `(assoc 1 "ab")` | `builtin: assoc expects a list, got ab` |
| builtin | `(assoc 1 true)` | `builtin: assoc expects a list, got #t` |
| builtin | `(string=?)` | `builtin: string=? expects 2 arguments, got 0` |
| builtin | `(string=? "a")` | `builtin: string=? expects 2 arguments, got 1` |
| builtin | `(string=? "a" "b" "c")` | `builtin: string=? expects 2 arguments, got 3` |
| builtin | `(string=? 5 "a")` | `builtin: string=? expects two strings, got 5` |
| builtin | `(string=? "a" 5)` | `builtin: string=? expects two strings, got 5` |
| builtin | `(string<?)` | `builtin: string<? expects 2 arguments, got 0` |
| builtin | `(string<? "a")` | `builtin: string<? expects 2 arguments, got 1` |
| builtin | `(string<? "a" "b" "c")` | `builtin: string<? expects 2 arguments, got 3` |
| builtin | `(string<? "a" #t)` | `builtin: string<? expects two strings, got #t` |
| builtin | `(string<? 5 "a")` | `builtin: string<? expects two strings, got 5` |
| builtin | `(string>?)` | `builtin: string>? expects 2 arguments, got 0` |
| builtin | `(string>? "a")` | `builtin: string>? expects 2 arguments, got 1` |
| builtin | `(string>? "a" "b" "c")` | `builtin: string>? expects 2 arguments, got 3` |
| builtin | `(string>? (quote (1)) "a")` | `builtin: string>? expects two strings, got (1)` |
| builtin | `(string>? "a" 5)` | `builtin: string>? expects two strings, got 5` |
| builtin | `(string<=?)` | `builtin: string<=? expects 2 arguments, got 0` |
| builtin | `(string<=? "a")` | `builtin: string<=? expects 2 arguments, got 1` |
| builtin | `(string<=? "a" "b" "c")` | `builtin: string<=? expects 2 arguments, got 3` |
| builtin | `(string<=? 5 6)` | `builtin: string<=? expects two strings, got 5` |
| builtin | `(string<=? "a" true)` | `builtin: string<=? expects two strings, got #t` |
| builtin | `(string>=?)` | `builtin: string>=? expects 2 arguments, got 0` |
| builtin | `(string>=? "a")` | `builtin: string>=? expects 2 arguments, got 1` |
| builtin | `(string>=? "a" "b" "c")` | `builtin: string>=? expects 2 arguments, got 3` |
| builtin | `(string>=? true "a")` | `builtin: string>=? expects two strings, got #t` |
| builtin | `(string>=? "a" (quote (1)))` | `builtin: string>=? expects two strings, got (1)` |

### v0.6.5 `examples/v06.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the two `(define …)` forms are silent; there are no `macro` forms, so no echo lines). File content (pinned):

```
; v06.sxpr — v0.6 feature tour (SPEC.md §v0.6)
; Run: node bin/sxpr.js examples/v06.sxpr
; Pinned expected stdout — exactly the 13 lines after this comment block:
; 3
; 12
; 42
; 7
; 5
; (2 b)
; #f
; (y 2)
; #t
; #t
; #t
; #t
; #f

; --- eval -------------------------------------------------------------------
(define zz 7)
(display (eval "(+ 1 2)"))
(display (eval "(+ 1 2) (* 3 4)"))
(display (eval (quote (* 6 7))))
(display (eval "zz"))
(display (eval 5))

; --- assoc --------------------------------------------------------------------
(define nums (list (list 1 "a") (list 2 "b")))
(display (assoc 2 nums))
(display (assoc 9 nums))
(display (assoc "y" (list (list "x" 1) (list "y" 2))))

; --- string comparisons ---------------------------------------------------------
(display (string=? "abc" "abc"))
(display (string<? "Z" "a"))
(display (string>? "a" "Z"))
(display (string<=? "" "a"))
(display (string>=? "a" "ab"))
```

`node bin/sxpr.js examples/v06.sxpr` must print exactly the 13 lines pinned above. Derivation notes: `(eval "(+ 1 2)")` → one parsed form → `3`; `(eval "(+ 1 2) (* 3 4)")` → two parsed forms → **last** value `12`; `(eval (quote (* 6 7)))` → datum `[Sym('*'), 6, 7]` re-evaluated → `42`; `(eval "zz")` → parses to the form `zz` → current-env lookup → `7` (proves bindings defined before the call are visible); `(eval 5)` → non-string → re-evaluated → `5`; `(assoc 2 nums)` → element `[2, "b"]` → `(2 b)`; `(assoc 9 nums)` → `#f`; `(assoc "y" (list (list "x" 1) (list "y" 2)))` → element `["y", 2]` → `(y 2)`; `(string=? "abc" "abc")` → `#t`; `(string<? "Z" "a")` → `#t` (JS code-unit order — `"Z"` sorts before `"a"`); `(string>? "a" "Z")` → `#t`; `(string<=? "" "a")` → `#t`; `(string>=? "a" "ab")` → `#f` (`"a" < "ab"`).

### v0.6.6 v0.1–v0.5 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/error.test.js`: `evaluate`'s tail loop and the seventeen existing special-form cases are byte-identical; the only changes are one `SPECIAL_FORMS` entry, one new `case`, and two new imports (`./lexer.js`, `./parser.js` — no cycle, §v0.6 preamble). No existing test source uses `eval` as a bare Sxpr symbol (the JS export is `evaluate`; tests import `evaluate` from the barrel) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02/v03/v04/v05 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/error.test.js`: the 39 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12, v0.3's 7 with `renderArg`, v0.4's `parse-int` `-0` → `0` normalization, v0.5's `sort`/`error` with `builtin`-phase strings); `assoc` and the five string comparisons are appended → all pass unchanged.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `Sym`, `format`); `BUILTIN_TABLE` stays module-internal (the §v0.2.7/§v0.5.7 precedent).

---

## v0.7 — import, case, gensym

**Scope.** v0.7 adds exactly three features — the `import` special form, the `case` special form, and the `gensym` builtin — and nothing else. §1–§7 and §v0.2–§v0.6 remain in force verbatim; this section extends §3.9 (special forms: eighteen → twenty — `import` and `case` join `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`try`/`eval`) and §3.10 (builtin table: 45 → 46 entries — `gensym`). No new error phase — every v0.7 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). No new guard constant — `import`'s module forms are evaluated through the existing `evalOperand`/`MAX_DEPTH` machinery (§3.7), and `case` adds no loop.

**Files touched by v0.7** (every other path in the tree stays byte-identical to v0.6):

| path | change |
|---|---|
| `src/eval.js` | modify — `import` and `case` special forms (§v0.7.1, §v0.7.2): `SPECIAL_FORMS` 18 → 20, new `case 'import'` and `case 'case'` blocks, module-level `activeImports` stack, imports gain `readFileSync` from `node:fs` and `deepEqual` from `./builtins.js`; ALL v0.1–v0.6 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + `apply`/`try`/`eval` special forms, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS`) byte-identical |
| `src/builtins.js` | modify — `gensym` appended to `BUILTIN_TABLE` (45 → 46 entries); the 45 existing entries byte-identical incl. v0.1's pinned quirks; `deepEqual` gains the `export` keyword (body byte-identical) so `eval.js` can reuse it for `case`; module gains `let gensymCounter = 0`; `installGlobals(opts)` signature and sink behavior unchanged |
| `test/import.test.js` | create — temp module import + call (value is the path string), missing-file error, non-string error, direct self-import circular error, two-level import (a imports b, both functions visible), re-import re-evaluates |
| `test/case.test.js` | create — number/string/list-label hits, multi-label clause, else fallback, no-match → `#f`, else-not-last error, non-list clause error, zero-clause error, body last-value semantics |
| `test/gensym.test.js` | create — uniqueness across calls, prefix form, shared counter across prefixes, arity error, non-string prefix error, format renders the name |
| `examples/v07-lib.sxpr` | create — library module: `(define (double x) (* 2 x))` + `(define (square x) (* x x))` (§v0.7.5) |
| `examples/v07.sxpr` | create — exercises every v0.7 feature; header comment pins exact expected stdout (§v0.7.5) |
| `src/ast.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.6 test and example | **unchanged** — `import`/`case` need no new AST class and no lexer/parser change (the string operand is read via `node:fs` and re-fed through the existing `tokenize`/`parseAll` exports, the §v0.6.1 mechanism); `gensym` returns an existing `Sym` instance; the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`); `deepEqual` is consumed module-internally by `eval.js` (the §v0.2.7 `apply` / §v0.5.7 `BUILTIN_TABLE` precedent), so the barrel's export list is untouched |

**Import-cycle note.** `src/eval.js` gains `import { readFileSync } from 'node:fs'` and widens its existing `./builtins.js` import from `{ installGlobals, BUILTIN_TABLE }` to `{ installGlobals, BUILTIN_TABLE, deepEqual }`. `node:fs` adds no cycle; the only cycle in the graph stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7), and `deepEqual` is a hoisted `function` declaration, so the TDZ rule is unchanged: `evaluate` and `apply` stay `function` declarations and `BUILTIN_TABLE`/`deepEqual` are read only inside function bodies.

### v0.7.1 `import` — special form (src/eval.js)

`SPECIAL_FORMS` gains `'import'` (the full twenty — the §v0.6 eighteen plus `import` and `case`). `(import path)` — **exactly one** operand, mirroring `eval`/`try`'s single-operand shape: `expr.length !== 2` → `SxprError('eval', 'import expects 1 argument, got ' + (expr.length - 1))` — `(import)` → `got 0`, `(import "a" "b")` → `got 2`. The form **returns directly** (not TCO-looped), like `quote`/`macro`/`apply`/`try`/`eval`/`for`/`while`. A bare `import` symbol outside call position still evaluates through `env` (`eval: unbound symbol: import`).

**Semantics — the operand is evaluated FIRST** (via the depth-guarded `evalOperand`), then:

```js
case 'import': {
  if (expr.length !== 2) {
    throw new SxprError('eval', `import expects 1 argument, got ${expr.length - 1}`);
  }
  const value = evalOperand(expr[1], frame);
  if (typeof value !== 'string') {
    throw new SxprError('eval', `import: expects a string path, got ${format(value)}`);
  }
  if (activeImports.includes(value)) {
    throw new SxprError('eval', `import: circular import: ${value}`);
  }
  activeImports.push(value);
  try {
    let source;
    try {
      source = readFileSync(value, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') throw new SxprError('eval', `import: no such file: ${value}`);
      throw new SxprError('eval', `import: ${err.message}`);
    }
    for (const form of parseAll(tokenize(source))) {
      evalOperand(form, frame); // every module form runs in the CURRENT frame, in order
    }
  } finally {
    activeImports.pop();
  }
  return value; // the import form's own value is the path string
}
```

- **Path resolution:** the path string is passed straight to `readFileSync` — relative paths resolve against `process.cwd()` exactly like `read-file` (§v0.3.2); absolute paths (e.g. `join(tmpdir(), …)`) are equally valid. The `<path>` in the error messages is the raw path string (for a string, `format` is the raw content — no quotes).
- **Module evaluation:** the file is tokenized + parsed via the existing `tokenize`/`parseAll` exports; **every** parsed form is evaluated in the **current environment** (`frame`) in order, so `(define …)` forms made by the module become visible for the rest of the program (the same mechanism as `eval`'s string branch, §v0.6.1). The module forms' values are discarded; the import form's own value is the path string. Lex/parse errors inside the module propagate with their **original phase** (`lex: …` / `parse: …`). A module with **zero forms** is legal (defines nothing; the import still returns the path).
- **Circular detection:** `const activeImports = []` (module-level in `eval.js`) is the **active-import stack** of path strings. The check is exact string equality against the stack (the path as written, not realpath'd or normalized). The push happens before the module is read/evaluated and the pop happens in `finally`, so a module whose body re-imports its own path — directly (`(import "<own path>")`) or transitively (a imports b, b imports a) — throws `eval: import: circular import: <path>` at the inner import; the error propagates out of the outer import (whose `finally` pops its own entry).
- **No memoization:** re-importing an already-completed file simply re-evaluates it (its defines re-run, overwriting the bindings in `frame`); only the active stack gates circularity.

### v0.7.2 `case` — special form (src/eval.js)

`SPECIAL_FORMS` gains `'case'` (see §v0.7.1 list). `(case key clause…)` — the form **returns directly** (not TCO-looped): the key and every body form are evaluated through `evalOperand`; the matched clause's last body value is returned.

```js
case 'case': {
  if (expr.length < 2) {
    throw new SxprError('eval', 'case requires at least 1 clause');
  }
  const key = evalOperand(expr[1], frame);
  const clauses = expr.slice(2);
  for (let i = 0; i < clauses.length; i++) {            // upfront validation, mirrors cond §v0.2.4
    const c = clauses[i];
    if (!(Array.isArray(c) && c.length > 0)) {
      throw new SxprError('eval', `case clause must be a list, got ${format(c)}`);
    }
    if (c[0] instanceof Sym && c[0].name === 'else' && i !== clauses.length - 1) {
      throw new SxprError('eval', 'case: else clause must be last');
    }
  }
  let matched = null;
  for (const c of clauses) {
    const isElse = c[0] instanceof Sym && c[0].name === 'else';
    if (isElse || clauseLabels(c).some((label) => deepEqual(key, label))) {
      matched = c;
      break;
    }
  }
  if (matched === null) return false;                   // no match and no else → #f
  if (matched.length === 1) return false;               // matched clause with empty body → #f
  let result = false;
  for (let i = 1; i < matched.length; i++) {
    result = evalOperand(matched[i], frame);            // body forms run in order
  }
  return result;                                        // LAST body value is the case result
}

// label-set helper (module-level in eval.js): the clause's first element is
// data, never evaluated. A list label contributes BOTH the list itself AND
// each of its elements — this is what makes `((1 2) body)` match key
// `(quote (1 2))` (whole-list deepEqual) and key `1` (element deepEqual, the
// multi-label form).
function clauseLabels(c) {
  return Array.isArray(c[0]) ? [c[0], ...c[0]] : [c[0]];
}
```

- **Key:** evaluated once via `evalOperand` (errors propagate — `(case (bogus 1) ((5) 1))` → `eval: unbound symbol: bogus`).
- **Clauses:** each clause must be a non-empty list (`(label body…)` or `(else body…)`); a non-list clause → `eval: case clause must be a list, got <format(c)>`. `else` (the bare `Sym` named `else`) is legal **only** as the final clause — an `else` in any other position → `eval: case: else clause must be last` (validated upfront, clause by clause, in `cond`'s §v0.2.4 order: list-ness first, then else-position, per clause).
- **Labels are data, NOT evaluated.** A non-else clause's **label set** is: the clause's first element `c[0]` itself, plus — when `c[0]` is itself a list — every element of `c[0]`. The clause matches when **any** label in its set is `deepEqual` to the key, using the **exact v0.6 `assoc` deep-equality semantics** (`===` for numbers/strings/booleans, same-name for `Sym` instances, element-wise for arrays) — the helper is `builtins.js`'s `deepEqual`, now exported and imported by `eval.js` (§v0.7.3).
- **Matching order:** clauses are checked in source order; the **first** matching label clause wins. An `(else …)` clause matches only when no label clause matched — guaranteed structurally, since `else` can only be last. No match and no else → `false` (`#f`).
- **Body:** the matched clause's body is `matched.slice(1)`; every body form is evaluated in order in `frame` and the **last** body value is the case result (earlier forms run for effect — `(case 5 ((5 (set! a 1) (set! a 2))))` → `2`); an empty body (`(5)` / `(else)`) → `false`.

### v0.7.3 `gensym` — builtin (src/builtins.js)

`(gensym)` / `(gensym prefix)` — appended to `BUILTIN_TABLE` (45 → 46 entries; the 45 existing entries byte-identical). **Name-collision check:** `gensym` collides with none of the 45 existing names. Phase `'builtin'`.

```js
let gensymCounter = 0;   // module-level, declared before BUILTIN_TABLE

gensym: (args) => {
  if (args.length > 1) throw new SxprError('builtin', `gensym expects at most 1 argument, got ${args.length}`);
  const prefix = args.length === 1 ? args[0] : 'g';
  if (typeof prefix !== 'string') throw new SxprError('builtin', `gensym expects a string prefix, got ${format(prefix)}`);
  gensymCounter++;
  return new Sym(`${prefix}${gensymCounter}`);
},
```

- **Arity:** zero or one argument; two or more → `builtin: gensym expects at most 1 argument, got <n>`. The arity check runs **before** the type check, so `(gensym 5 6)` reports the arity error. `(gensym)` is legal.
- **Prefix:** defaults to `'g'`; an explicit argument must be a `string` (`""` legal → name `"1"`), else `builtin: gensym expects a string prefix, got <format(v)>` (the v0.2 `checkString` renderer — `5` → `got 5`, `true` → `got #t`, `(1)` → `got (1)`).
- **Counter:** a single module-level `let gensymCounter = 0` in `builtins.js`, **shared across ALL calls regardless of prefix** — `(gensym)` → `g1`, `(gensym "x")` → `x2`, `(gensym)` → `g3`. The counter increments only on success (error calls consume no number), so two gensym results are **never** equal (`Sym` equality in this codebase is identity via `===` / name comparison via `deepEqual` — distinct names ⇒ distinct values).
- **Value:** a fresh `Sym` instance (`new Sym(name)`); `format` renders the bare name (`g7`), so `(display (gensym))` prints e.g. `g7`.
- **`deepEqual` export:** `function deepEqual(a, b)` in `builtins.js` gains the `export` keyword — body byte-identical — so `eval.js` imports it for `case` (§v0.7.2). `assoc` keeps calling the same function; `test/assoc.test.js` passes unchanged.

### v0.7.4 Exact-errors table (every v0.7 error case)

| phase | source | composed message |
|---|---|---|
| eval | `(import)` | `eval: import expects 1 argument, got 0` |
| eval | `(import "a" "b")` | `eval: import expects 1 argument, got 2` |
| eval | `(import 5)` | `eval: import: expects a string path, got 5` |
| eval | `(import true)` | `eval: import: expects a string path, got #t` |
| eval | `(import (quote (1)))` | `eval: import: expects a string path, got (1)` |
| eval | `(import "no-such-file.sxpr")` (no such file) | `eval: import: no such file: no-such-file.sxpr` |
| eval | other fs error (e.g. a directory path) | `eval: import: <err.message>` |
| eval | module whose body re-imports its own path (direct self-import) | `eval: import: circular import: <path>` |
| eval | a imports b, b imports a (transitive) | `eval: import: circular import: <b-path>` (inner) propagating out of the `(import <a-path>)` form |
| lex | module body fails to lex | `lex: …` propagates with its own phase (e.g. `lex: unterminated string (line 1, col 1)`) |
| parse | module body fails to parse | `parse: …` propagates with its own phase (e.g. `parse: unbalanced parentheses (line 1, col 1)`) |
| eval | `(case)` | `eval: case requires at least 1 clause` |
| eval | `(case 5)` | `eval: case requires at least 1 clause` |
| eval | `(case 5 5)` | `eval: case clause must be a list, got 5` |
| eval | `(case 5 "x")` | `eval: case clause must be a list, got x` |
| eval | `(case 5 (else 1) (6 2))` | `eval: case: else clause must be last` |
| eval | `(case (bogus 1) ((5) 1))` — key operand error propagates | `eval: unbound symbol: bogus` |
| builtin | `(gensym "a" "b")` | `builtin: gensym expects at most 1 argument, got 2` |
| builtin | `(gensym "a" "b" "c")` | `builtin: gensym expects at most 1 argument, got 3` |
| builtin | `(gensym 5)` | `builtin: gensym expects a string prefix, got 5` |
| builtin | `(gensym true)` | `builtin: gensym expects a string prefix, got #t` |
| builtin | `(gensym (quote (1)))` | `builtin: gensym expects a string prefix, got (1)` |

(`(gensym)` and `(import "<existing file>")` are not error cases; `(case 5)` has zero clauses → the zero-clause error.)

### v0.7.5 `examples/v07-lib.sxpr` + `examples/v07.sxpr` — pinned stdout

`examples/v07-lib.sxpr` is a pure-definition library (no `display` forms, so importing it prints nothing). File content (pinned):

```
; v07-lib.sxpr — library module imported by examples/v07.sxpr (SPEC.md §v0.7.5)
(define (double x) (* 2 x))
(define (square x) (* x x))
```

`examples/v07.sxpr` imports the lib via the **relative path** `examples/v07-lib.sxpr` (resolved against the process cwd, which is the project root when run as `node bin/sxpr.js examples/v07.sxpr`) and exercises every v0.7 feature. Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the `(import …)` form is wrapped too — its value, the path string, is printed by `display`, not echoed). File content (pinned):

```
; v07.sxpr — v0.7 feature tour (SPEC.md §v0.7)
; Run: node bin/sxpr.js examples/v07.sxpr
; Pinned expected stdout — exactly the 9 lines after this comment block:
; examples/v07-lib.sxpr
; 42
; 81
; answer
; b
; #f
; fallback
; g1
; x2

; --- import -------------------------------------------------------------------
(display (import "examples/v07-lib.sxpr"))
(display (double 21))
(display (square 9))

; --- case -----------------------------------------------------------------------
(display (case 42 ((1 "one") (42 "answer") (else "other"))))
(display (case "hi" (("yo" "a") ("hi" "b") (else "c"))))
(display (case 99 ((1 "one") (2 "two"))))
(display (case 7 ((5 "five") (else "fallback"))))

; --- gensym -----------------------------------------------------------------------
(display (gensym))
(display (gensym "x"))
```

`node bin/sxpr.js examples/v07.sxpr` must print exactly the 9 lines pinned above. Derivation notes: `(display (import "examples/v07-lib.sxpr"))` → the import form's value is the path string → `display` prints `examples/v07-lib.sxpr` (the lib's two defines run silently in the global frame); `(double 21)` → `42`; `(square 9)` → `81` (proves module definitions are visible after the import); `(case 42 ((1 "one") (42 "answer") (else "other")))` → label clause `(42 "answer")` matches by number → `answer`; `(case "hi" (("yo" "a") ("hi" "b") (else "c")))` → label `"hi"` matches by string → `b`; `(case 99 ((1 "one") (2 "two")))` → no label matches and no `else` → `#f`; `(case 7 ((5 "five") (else "fallback")))` → no label match, trailing `else` → `fallback`; `(gensym)` → fresh process, counter 1 → `g1`; `(gensym "x")` → shared counter 2 → `x2` (distinct from `g1`).

### v0.7.6 v0.1–v0.6 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/error.test.js` / `test/evalfn.test.js`: `evaluate`'s tail loop and the eighteen existing special-form cases are byte-identical; the only changes are two `SPECIAL_FORMS` entries, two new `case` blocks, the `activeImports` stack, and two import additions (`node:fs`, `deepEqual`). No existing test source uses `case` or `import` as a bare Sxpr symbol or in call position (the pinned v02–v06 example sources and every test source were checked) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02/v03/v04/v05/v06 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/error.test.js` / `test/strings.test.js` / `test/assoc.test.js`: the 45 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0` normalization; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons); `gensym` is appended and `deepEqual` gains only the `export` keyword → all pass unchanged.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`); `deepEqual` stays module-internal to `eval.js` (the §v0.2.7/§v0.5.7 precedent).

---

## v0.8 — Conversions, destructive mutation, do

**Scope.** v0.8 adds exactly three feature groups — the conversions (`number->string`, `string->symbol`), the destructive list mutators (`set-car!`, `set-cdr!`), and the `do` loop — and nothing else. §1–§7 and §v0.2–§v0.7 remain in force verbatim; this section extends §3.9 (special forms: twenty → twenty-one — `do` joins `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`try`/`eval`/`import`/`case`) and §3.10 (builtin table: 46 → 50 entries — `number->string`, `string->symbol`, `set-car!`, `set-cdr!`). No new error phase — every v0.8 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). One new guard constant — `MAX_DO_ITERATIONS` joins the guard family (`MAX_DEPTH` §3.7, `MAX_TAIL_ITERATIONS` §v0.2.1, `MAX_MACRO_EXPANSIONS` §v0.3.3, `MAX_WHILE_ITERATIONS` §v0.4.4).

**Files touched by v0.8** (every other path in the tree stays byte-identical to v0.7):

| path | change |
|---|---|
| `src/builtins.js` | modify — four entries appended to `BUILTIN_TABLE` (46 → 50); the 46 existing entries byte-identical incl. v0.1's pinned quirks; no new imports (`SxprError`, `format`, `Sym` are already imported); `installGlobals(opts)` signature and sink behavior unchanged |
| `src/eval.js` | modify — `do` special form (§v0.8.3): `SPECIAL_FORMS` 20 → 21, new `case 'do'` block, module-level `MAX_DO_ITERATIONS = 1_000_000`; ALL v0.1–v0.7 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + `apply`/`try`/`eval`/`import`/`case` special forms, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS`) byte-identical |
| `test/conversions.test.js` | create — table-driven `number->string` (int, negative, float), `string->symbol` (display, deepEqual of two same-name results), arity + type error rows for both names |
| `test/mutate.test.js` | create — `set-car!` basic + same-instance return + aliasing via nested list + empty-list/non-list/arity errors; `set-cdr!` tail replacement + aliasing + non-list-value/empty-list/arity errors |
| `test/do.test.js` | create — canonical counter, multi-binding, zero bindings, result-clause value semantics, no-result test clause → `#f`, step-less carry of a `set!`-mutated value, malformed binding error, malformed test clause error, iteration-cap error |
| `examples/v08.sxpr` | create — exercises every v0.8 feature; header comment pins exact expected stdout (§v0.8.5) |
| `src/ast.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.7 test and example | **unchanged** — `string->symbol` returns an existing `Sym` instance and the mutators mutate existing arrays (no new AST class, no `format` change); `do` needs no lexer/parser change; the barrel already exports every name the new tests import (`runSource`, `SxprError`, `Sym`) |

**Import-cycle note.** Neither modified module gains an import: the four new builtins use only `SxprError`/`format`/`Sym` (already imported by `builtins.js`), and `do` uses only `SxprError`/`Sym`/`Environment`/`evalOperand` (already in `eval.js`). The only cycle in the graph stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7); its TDZ rule is unchanged (`evaluate` and `apply` stay `function` declarations; `BUILTIN_TABLE`/`deepEqual` are read only inside function bodies).

### v0.8.1 Conversions — `number->string` + `string->symbol` (src/builtins.js)

Both appended to the single `BUILTIN_TABLE` (46 → 48 with §v0.8.2's two; the 46 existing entries byte-identical). **Name-collision check:** `number->string` and `string->symbol` collide with none of the 46 existing names (`str` is the v0.1 formatter; the arrow names are distinct). All errors phase `'builtin'`; offending values render via `format` (the v0.1/v0.2 renderer — for `string->symbol` the offending value is by definition not a string, so `format` and `renderArg` coincide, the §v0.6.3 precedent; for `number->string` the contract pins `format`, so `(number->string "x")` reports `got x`, not `"x"`).

```js
'number->string': (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `number->string expects 1 argument, got ${args.length}`);
  const [n] = args;
  if (typeof n !== 'number') throw new SxprError('builtin', `number->string expects a number, got ${format(n)}`);
  return String(n);
},
'string->symbol': (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `string->symbol expects 1 argument, got ${args.length}`);
  const [s] = args;
  if (typeof s !== 'string') throw new SxprError('builtin', `string->symbol expects a string, got ${format(s)}`);
  return new Sym(s);
},
```

- **`number->string`** returns the JS string form of the number: `42` → `"42"`, `-7` → `"-7"`, `3.5` → `"3.5"` (`String(n)`; `Infinity` → `"Infinity"` and `NaN` → `"NaN"` follow from `String`). The arity check runs **before** the type check, so `(number->string "a" "b")` reports the arity error.
- **`string->symbol`** returns `new Sym(s)` — a fresh `Sym` whose `name` is the exact string content. `format` renders the bare name, so `(display (string->symbol "foo"))` prints `foo`. Two calls with the same string produce **distinct instances** that are `deepEqual` per the v0.6 assoc semantics (`a.name === b.name`) and `===`-distinct (no interning: `(string->symbol "foo")` and `(quote foo)` are deep-equal but not the same object).

### v0.8.2 Destructive mutation — `set-car!` + `set-cdr!` (src/builtins.js)

Both appended (48 → 50). **Name-collision check:** neither collides with the 48 existing names (`car`/`cdr` are the accessors; the bang-names are distinct). All errors phase `'builtin'`; offending values render via `format` (the §v0.5 `sort` / §v0.6 `assoc` shape).

```js
'set-car!': (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `set-car! expects 2 arguments, got ${args.length}`);
  const [lst, v] = args;
  if (!Array.isArray(lst)) throw new SxprError('builtin', `set-car! expects a list, got ${format(lst)}`);
  if (lst.length === 0) throw new SxprError('builtin', 'set-car!: cannot set car of an empty list');
  lst[0] = v;
  return lst;
},
'set-cdr!': (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `set-cdr! expects 2 arguments, got ${args.length}`);
  const [lst, v] = args;
  if (!Array.isArray(lst)) throw new SxprError('builtin', `set-cdr! expects a list, got ${format(lst)}`);
  if (lst.length === 0) throw new SxprError('builtin', 'set-cdr!: cannot set cdr of an empty list');
  if (!Array.isArray(v)) throw new SxprError('builtin', `set-cdr! expects a list value, got ${format(v)}`);
  lst.length = 1;
  for (const el of v) lst.push(el);
  return lst;
},
```

- **Check order (pinned):** arity → `lst` is a list → `lst` non-empty → (`set-cdr!` only) `v` is a list → mutate. So `(set-car! (quote ()) 1 2)` reports the arity error, and `(set-cdr! (quote ()) 5)` reports the empty-list error (not the value error).
- **In-place, same instance:** both return the **same array instance** that was passed in — aliasing is observable: `(define b (list 1 2))` + `(define a (list b b))` + `(set-car! b 9)` makes `a` render `((9 2) (9 2))` (both of `a`'s elements are the one mutated array). `set-car!` mutates index 0 only; the rest of `lst` is untouched.
- **`set-cdr!` tail replacement:** `v` must itself be a list (Sxpr has no improper-list/dotted syntax, so the new tail cannot be a non-list value). The mutation is exactly `lst.length = 1` followed by pushing every element of `v`: `(set-cdr! (list 1 2 3) (list 4))` → `(1 4)`; `(set-cdr! (list 1 2 3) (list))` → `(1)`. When `v` is the same instance as `lst` (`(set-cdr! b b)` with `b = (1 2)`), the truncation happens first, so `v` is observed as `[1]` and the result is `(1 1)`.
- No `MAX_DEPTH` cost (pure JS array mutation; the mutators never call `evaluate`).

### v0.8.3 `do` — special form (src/eval.js)

`SPECIAL_FORMS` gains `'do'` (the full twenty-one — the §v0.7 twenty plus `do`). `(do ((var init step) …) (test result…) body…)` — the form **returns directly** (not TCO-looped), like `for`/`while`. A bare `do` symbol outside call position still evaluates through `env` (`eval: unbound symbol: do`).

**Structure validation (pinned order, before any evaluation):**

1. `expr[1]` (the bindings operand) must be an `Array` — else `SxprError('eval', 'do: binding must be (var init) or (var init step)')`. **Zero bindings is legal** (`(do () (#t 42))` → `42`); a lone `(do)` reports this same error (its bindings operand is missing).
2. Every element of the bindings list must be an `Array` of length **2 or 3** whose first element is a `Sym` — `(var init)` or `(var init step)`; `init`/`step` are arbitrary datums — else the same message.
3. `expr[2]` (the test clause operand) must be an `Array` with **≥ 1** element — `(test)` or `(test result…)` — else `SxprError('eval', 'do: test clause must be a list')`. `(do ((i 0)))` (bindings, no test clause) and `(do ((i 0)) ())` (empty clause) both report this. There is **no separate arity check**: the two structural checks cover every short form.

**Semantics:**

- **Inits:** every `init` expression is evaluated in the **enclosing frame** (`frame`), left-to-right, **before** the first iteration scope exists (parallel semantics, like `let` — bindings cannot see each other). The first iteration scope is `new Environment(root)` where `root` is the bottom of the frame's parent chain (the **global env**, the `for` §v0.4.4 rule); at top level `root === frame`. Loop variables live only in these iteration scopes and are **invisible after the loop** (same rule as `for`).
- **Each iteration** (module constant `const MAX_DO_ITERATIONS = 1_000_000`):
  1. `iterations++`; if `iterations > MAX_DO_ITERATIONS` → `throw new SxprError('eval', 'do exceeded 1000000 iterations')` (the literal `1000000`, not `1_000_000`, in the message — the `while` precedent). `(do ((i 0 (+ i 1))) (#f))` therefore errors instead of hanging.
  2. Evaluate `test` (the test clause's first element) in the **current iteration scope**. If truthy (`!== false`): evaluate the result expressions (`testClause.slice(1)`) in order in the same scope and **return the last one** — or `false` (`#f`) when the clause has no results (`(test)` → `#f`).
  3. If falsy: evaluate every body form (`expr.slice(3)`) in order in the current scope (empty body → no-ops).
  4. Compute the next values: each binding **with** a step evaluates its `step` datum in the **current iteration scope** (after the body ran, so `set!` mutations are visible); each binding **without** a step carries forward the variable's **current value** (read from the current scope — including any `set!` mutation from the body).
  5. Build a **fresh** `new Environment(root)` with those values and repeat.
- **Canonical example:** `(do ((i 0 (+ i 1))) ((= i 3) i))` → `3` (i: 0→1→2→3; on the 4th pass `(= i 3)` is true → result `i` → `3`).

```js
case 'do': {
  // (do ((var init step) …) (test result…) body…) — v0.8 §v0.8.3: inits run
  // in the enclosing frame (parallel, like let); every iteration runs in a
  // fresh scope over the global env (like for); a truthy test returns the last
  // result (or #f); a falsy test runs the body, then steps (or carried values)
  // build the next scope. No TCO; returns directly.
  const bindings = expr[1];
  if (!Array.isArray(bindings)) {
    throw new SxprError('eval', 'do: binding must be (var init) or (var init step)');
  }
  for (const b of bindings) {
    if (!(Array.isArray(b) && (b.length === 2 || b.length === 3) && b[0] instanceof Sym)) {
      throw new SxprError('eval', 'do: binding must be (var init) or (var init step)');
    }
  }
  const testClause = expr[2];
  if (!(Array.isArray(testClause) && testClause.length >= 1)) {
    throw new SxprError('eval', 'do: test clause must be a list');
  }
  let root = frame;
  while (root.parent) root = root.parent;
  let scope = new Environment(root);
  for (const b of bindings) {
    scope.define(b[0].name, evalOperand(b[1], frame)); // inits: enclosing frame, left-to-right
  }
  let iterations = 0;
  for (;;) {
    iterations++;
    if (iterations > MAX_DO_ITERATIONS) {
      throw new SxprError('eval', 'do exceeded 1000000 iterations');
    }
    if (evalOperand(testClause[0], scope) !== false) {
      let result = false; // (test) with no results → #f
      for (let i = 1; i < testClause.length; i++) {
        result = evalOperand(testClause[i], scope);
      }
      return result; // LAST result value
    }
    for (let k = 3; k < expr.length; k++) {
      evalOperand(expr[k], scope); // body runs in the current iteration scope
    }
    const next = [];
    for (const b of bindings) {
      next.push(b.length === 3
        ? [b[0].name, evalOperand(b[2], scope)] // step evaluated in the current scope
        : [b[0].name, scope.get(b[0].name)]);    // no step → carry the current value (incl. set!)
    }
    scope = new Environment(root);
    for (const [name, value] of next) scope.define(name, value);
  }
}
```

### v0.8.4 Exact-errors table (every v0.8 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(number->string)` | `builtin: number->string expects 1 argument, got 0` |
| builtin | `(number->string 1 2)` | `builtin: number->string expects 1 argument, got 2` |
| builtin | `(number->string "x")` | `builtin: number->string expects a number, got x` |
| builtin | `(number->string #t)` | `builtin: number->string expects a number, got #t` |
| builtin | `(number->string (quote (1)))` | `builtin: number->string expects a number, got (1)` |
| builtin | `(string->symbol)` | `builtin: string->symbol expects 1 argument, got 0` |
| builtin | `(string->symbol "a" "b")` | `builtin: string->symbol expects 1 argument, got 2` |
| builtin | `(string->symbol 5)` | `builtin: string->symbol expects a string, got 5` |
| builtin | `(string->symbol #t)` | `builtin: string->symbol expects a string, got #t` |
| builtin | `(string->symbol (quote (1)))` | `builtin: string->symbol expects a string, got (1)` |
| builtin | `(set-car!)` | `builtin: set-car! expects 2 arguments, got 0` |
| builtin | `(set-car! (list 1))` | `builtin: set-car! expects 2 arguments, got 1` |
| builtin | `(set-car! (list 1) 2 3)` | `builtin: set-car! expects 2 arguments, got 3` |
| builtin | `(set-car! 5 1)` | `builtin: set-car! expects a list, got 5` |
| builtin | `(set-car! "ab" 1)` | `builtin: set-car! expects a list, got ab` |
| builtin | `(set-car! true 1)` | `builtin: set-car! expects a list, got #t` |
| builtin | `(set-car! (quote ()) 1)` — empty list | `builtin: set-car!: cannot set car of an empty list` |
| builtin | `(set-cdr!)` | `builtin: set-cdr! expects 2 arguments, got 0` |
| builtin | `(set-cdr! (list 1))` | `builtin: set-cdr! expects 2 arguments, got 1` |
| builtin | `(set-cdr! (list 1) (list 2) 3)` | `builtin: set-cdr! expects 2 arguments, got 3` |
| builtin | `(set-cdr! 5 (list 1))` | `builtin: set-cdr! expects a list, got 5` |
| builtin | `(set-cdr! "ab" (list 1))` | `builtin: set-cdr! expects a list, got ab` |
| builtin | `(set-cdr! true (list 1))` | `builtin: set-cdr! expects a list, got #t` |
| builtin | `(set-cdr! (quote ()) (list 1))` — empty list | `builtin: set-cdr!: cannot set cdr of an empty list` |
| builtin | `(set-cdr! (list 1 2) 5)` — value not a list | `builtin: set-cdr! expects a list value, got 5` |
| builtin | `(set-cdr! (list 1 2) "ab")` | `builtin: set-cdr! expects a list value, got ab` |
| builtin | `(set-cdr! (list 1 2) #t)` | `builtin: set-cdr! expects a list value, got #t` |
| eval | `(do)` — missing bindings operand | `eval: do: binding must be (var init) or (var init step)` |
| eval | `(do 5 (#f))` — bindings operand not a list | `eval: do: binding must be (var init) or (var init step)` |
| eval | `(do ((i)) (#f))` — 1-item binding | `eval: do: binding must be (var init) or (var init step)` |
| eval | `(do ((i 0 1 2)) (#f))` — 4-item binding | `eval: do: binding must be (var init) or (var init step)` |
| eval | `(do ((5 0)) (#f))` — non-Sym var | `eval: do: binding must be (var init) or (var init step)` |
| eval | `(do ((i 0)))` — missing test clause | `eval: do: test clause must be a list` |
| eval | `(do ((i 0)) ())` — empty test clause | `eval: do: test clause must be a list` |
| eval | `(do ((i 0)) 5)` — test clause not a list | `eval: do: test clause must be a list` |
| eval | `(do ((i 0 (+ i 1))) (#f))` — iteration cap | `eval: do exceeded 1000000 iterations` |

(`(do () (#t 42))` and `(set-car! (list 1) 2)` are not error cases; `(set-car! (quote ()) 1 2)` reports the arity error per the §v0.8.2 check order.)

### v0.8.5 `examples/v08.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the four `(define …)` forms are silent; there are no `macro` forms, so no echo lines). File content (pinned):

```
; v08.sxpr — v0.8 feature tour (SPEC.md §v0.8)
; Run: node bin/sxpr.js examples/v08.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; 42
; -7
; foo
; (9 2)
; ((9 2) (9 2))
; (1 4)
; 3
; 16

; --- conversions -----------------------------------------------------------
(display (number->string 42))
(display (number->string -7))
(display (string->symbol "foo"))

; --- destructive mutation ----------------------------------------------------
(define b (list 1 2))
(define a (list b b))
(display (set-car! b 9))
(display a)
(define x (list 1 2 3))
(display (set-cdr! x (list 4)))

; --- do ----------------------------------------------------------------------
(display (do ((i 0 (+ i 1))) ((= i 3) i)))
(display (do ((i 0 (+ i 1)) (j 10 (+ j 2))) ((= i 3) j)))
```

`node bin/sxpr.js examples/v08.sxpr` must print exactly the 8 lines pinned above. Derivation notes: `(number->string 42)` → `"42"` → display prints `42`; `(number->string -7)` → `"-7"` → `-7`; `(string->symbol "foo")` → `Sym('foo')` → `foo`; `(set-car! b 9)` returns the mutated `b` → `(9 2)`, and `(display a)` shows `((9 2) (9 2))` — both of `a`'s elements are the one mutated array (aliasing is observable); `(set-cdr! x (list 4))` with `x = (1 2 3)` → `(1 4)`; `(do ((i 0 (+ i 1))) ((= i 3) i))` → `3`; `(do ((i 0 (+ i 1)) (j 10 (+ j 2))) ((= i 3) j))` → i: 0→1→2→3, j: 10→12→14→16 → `16`.

### v0.8.6 v0.1–v0.7 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/error.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js`: `evaluate`'s tail loop and the twenty existing special-form cases are byte-identical; the only changes are one `SPECIAL_FORMS` entry, one new `case` block, and one new module constant. No existing test source uses `do` as a bare Sxpr symbol or in call position (the pinned v02–v07 example sources and every test source were checked) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02/v03/v04/v05/v06/v07 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/error.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js`: the 46 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0` normalization; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`); the four v0.8 entries are appended → all pass unchanged. `test/builtins.test.js` uses a fixed table (it does not enumerate `Object.keys(BUILTIN_TABLE)`), so appending entries cannot break it.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `Sym`); the four new builtins are consumed through `installGlobals`/`runSource` exactly like every other table entry.

---

## v0.9 — Fibers, filesystem watcher, heap utilities

**Scope.** v0.9 adds exactly three feature groups — **fibers** (generator-based coroutines: the `fiber`/`resume`/`yield` special forms plus the `evalGen` generator mirror), a poll-model **filesystem watcher** (`watch-dir`/`watch-events`/`watch-close`), and **heap utilities** (`heap-dump`/`mem-usage`) — and nothing else. §1–§7 and §v0.2–§v0.8 remain in force verbatim; this section extends §3.9 (special forms: twenty-one → twenty-four — `fiber`, `resume`, `yield` join `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`try`/`eval`/`import`/`case`/`do`), extends §3.10 (builtin table: 50 → 55 entries — `watch-dir`, `watch-events`, `watch-close`, `heap-dump`, `mem-usage`), and extends §3.1's `Value` union to `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher`. No new error phase — every v0.9 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). No new guard constant — fibers are driven explicitly by `resume` (no implicit loop to cap; the existing `MAX_DEPTH`/`MAX_TAIL_ITERATIONS` guards apply through the mirrored `evalOperandGen`/application path).

**Architecture notes (settled).** (1) `worker_threads` cannot share the Sxpr heap — structured clone drops `Closure`/`Fiber` prototypes — so the **fiber** option (generator coroutines) was chosen over `spawn`/`join`. (2) The CLI is synchronous (no event-loop phase for callbacks at eval time), so the watcher is **poll-model**: `fs.watch({ persistent: false })` buffers event-type strings into the Watcher and `watch-events` drains the buffer synchronously (callback-based watching would require an async `runSource`, which the §5 CLI contract does not have). (3) Sxpr has no manual memory management (JS owns the heap), so the honest GC artifact is **introspection**: `heap-dump` (global-env inventory) + `mem-usage` (`process.memoryUsage().heapUsed`).

**Files touched by v0.9** (every other path in the tree stays byte-identical to v0.8):

| path | change |
|---|---|
| `src/eval.js` | modify — `evalGen` generator mirror + `evalOperandGen`/`evalDoGen`/`resolveQuasiquoteGen`/`fiberBodyGen` helpers + `fiber`/`resume`/`yield` special forms in BOTH `runLoop` and `evalGen` + module-level `activeFiber` slot + `SPECIAL_FORMS` 21 → 24; ALL v0.1–v0.8 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + `apply`/`try`/`eval`/`import`/`case`/`do` special forms, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `for`/`while`/`MAX_WHILE_ITERATIONS`, `evalDo`/`MAX_DO_ITERATIONS`) byte-identical |
| `src/ast.js` | modify — `Fiber` + `Watcher` classes + two `format` cases (Sym/Closure/Macro classes and every existing `format` case byte-identical; `Value` typedef extended) |
| `src/builtins.js` | modify — five entries appended to `BUILTIN_TABLE` (50 → 55); the 50 existing entries byte-identical incl. v0.1's pinned quirks; `./ast.js` import gains `Macro`, `Fiber`, `Watcher`; `node:fs` import gains `watch`; module gains `let installedEnv = null` (the Environment capture alongside the existing `write` capture); `installGlobals(opts)` signature and sink behavior unchanged |
| `test/fiber.test.js` | create — `#<fiber new>` format; resume walks yields (1 then 2 then 42); done state + resume-after-done error; yield-outside-fiber error; resume non-fiber error; empty-body fiber → `#f`; nested fiber; yield inside for body; define inside fiber body visible after resume |
| `test/watch.test.js` | create — watch-dir on a fresh temp dir; write a file; poll watch-events (async test, `await setTimeout` between polls, up to ~2 s) until `'rename'` appears; buffer clears after drain; watch-close then watch-events error; double watch-close error; watch-dir missing-path error; non-string/non-watcher errors |
| `test/heap.test.js` | create — heap-dump contains `(x number)` after `(define x 5)`; entries sorted; builtin entries typed `"builtin"`; `(define f (fiber 1))` then `(assoc 'f (heap-dump))` → `(f fiber)`; mem-usage positive integer; arity errors for both |
| `examples/v09.sxpr` | create — exercises every v0.9 feature; header comment pins exact expected stdout (§v0.9.5) |
| `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.8 test and example | **unchanged** — `fiber`/`resume`/`yield` need no lexer/parser change (the operand is a plain datum); `Fiber`/`Watcher` are consumed by the new tests via `../src/ast.js` directly (the §v0.3 `Macro` precedent — the barrel's export list is untouched); `installedEnv` is module-internal to `builtins.js` (the §v0.2.7 `apply` / §v0.5.7 `BUILTIN_TABLE` precedent) |

**Import-cycle note.** `src/eval.js`'s `./ast.js` import widens from `{ Sym, Closure, format, Macro }` to `{ Sym, Closure, format, Macro, Fiber }` (the fiber/resume cases need `Fiber`; `Watcher` is not referenced by `eval.js` — Watcher values are only ever fetched via `frame.get`/passed as builtin args, never dispatched as expressions, mirroring the v0.3 `Macro` precedent). `src/builtins.js`'s `./ast.js` import widens from `{ format, Closure, Sym }` to `{ format, Closure, Sym, Macro, Fiber, Watcher }` (the `heap-dump` type table + the three watcher builtins) and its `node:fs` import from `{ readFileSync, writeFileSync, existsSync }` to `{ readFileSync, writeFileSync, existsSync, watch }`. No new cycle: the only cycle stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7); its TDZ rule is unchanged (`evaluate` and `apply` stay `function` declarations; `BUILTIN_TABLE`/`deepEqual`/`installedEnv` are read only inside function bodies — `installedEnv` is a `let` read inside the `heap-dump` entry's body, never at module top level).

### v0.9.1 Fibers — `fiber` / `resume` / `yield` (src/eval.js + src/ast.js)

**Value (`src/ast.js`):** `export class Fiber { constructor(forms, env, gen) }` — `forms: Value[]` (the unevaluated body datums), `env: Environment` (the global env the body runs in), `gen` (the `fiberBodyGen` generator object), and `state` initialized to `'new'` in the constructor (mutated by `resume` to `'suspended'`/`'done'`). `format` gains exactly one new case, placed after the `Macro` case: `v instanceof Fiber` → `` `#<fiber ${v.state}>` `` → `#<fiber new>`, `#<fiber suspended>`, `#<fiber done>`. The `Sym`, `Closure`, `Macro` classes and every other `format` case stay byte-identical. The `Value` typedef becomes `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher`.

**The `evalGen` mirror (`src/eval.js`):** `function* evalGen(exp, env)` is a generator-based mirror of `runLoop(exp, env)` — same structure, same order, same messages. The plain `evaluate`/`runLoop` path is untouched (byte-identical); `evalGen` is additive. Mirror rules:

- **Dispatch section** mirrors `runLoop` exactly: `number | string | boolean` → return; `Sym` → `frame.get`; `Closure` → return; `!Array.isArray` → `throw SxprError('eval', 'cannot evaluate: ' + format(expr))`. No `Fiber`/`Watcher` self-eval cases (mirroring the v0.3 precedent that a `Macro` value in expression position is `cannot evaluate` — Fiber/Watcher values are reached via `frame.get`/args, never as `expr`).
- **Non-tail sub-evaluations** use `yield* evalOperandGen(sub, env)` where `function* evalOperandGen(exp, env)` is the generator mirror of `evalOperand`: `if (depth >= MAX_DEPTH) throw SxprError('eval', 'maximum recursion depth exceeded'); depth++; try { return yield* evalGen(exp, env); } finally { depth--; }`. Every `evalOperand(...)` call site in `runLoop` becomes `yield* evalOperandGen(...)` in `evalGen`; every direct `evaluate(head, frame)` call site (atomic application heads) becomes `yield* evalGen(head, frame)`.
- **Tail positions** reassign `(expr, frame)` and `continue` the `for (;;)` loop exactly as `runLoop` does (the TCO step — a generator's own frame is reused, so a tail chain costs one JS frame, same as `runLoop`).
- **Special forms:** all twenty-four cases are present in `evalGen` with identical validation and messages. `define`/`lambda`/`quote`/`set!`/`if`/`begin`/`let`/`cond`/`when`/`unless`/`macro`/`apply`/`try`/`eval`/`import`/`case` mirror their `runLoop` bodies with `evalOperand` → `yield* evalOperandGen`; `for`/`while` mirror theirs (bounds/cond/body via `yield* evalOperandGen`); `quasiquote` uses `resolveQuasiquoteGen(node, env)` (the generator mirror of `resolveQuasiquote` — `(unquote e)` nodes evaluate via `yield* evalOperandGen(e, env)`, nested quasiquote rebuilt, arrays rebuilt element-wise via recursion); `do` uses `evalDoGen(expr, env)` (the generator mirror of `evalDo` — same validation messages, same `MAX_DO_ITERATIONS`, every `evalOperand` → `yield* evalOperandGen`).
- **Application path** mirrors `runLoop`: operator resolution (`Array.isArray(head) ? yield* evalOperandGen(head, frame) : yield* evalGen(head, frame)`), then `operator instanceof Macro` → `return expandMacroCall(operator, expr.slice(1), frame)` (the existing plain expander — macro templates evaluate via the plain path, so a `(yield)` inside a macro template called from a fiber throws `eval: yield outside of fiber`; documented boundary, same class as builtins), then args collected left-to-right via a `for…of` loop with `args.push(yield* evalOperandGen(arg, frame))` (`.map` cannot host `yield*`), then `Closure` → arity check / `tailCalls++` / `MAX_TAIL_ITERATIONS` / frame swap / non-tail body forms via `yield* evalOperandGen` / `expr = last body form; continue` (the TCO step — "closure bodies apply via a generator path"), then `typeof operator === 'function'` → `return operator(args)` ("builtins are invoked normally once their args are fully evaluated" — the builtin runs on the plain path; a closure applied *through* a builtin's `apply` likewise runs plain), then `args.length === 0` → return operator, else `not a function: ...`.
- **The only semantic difference from `evaluate`:** the `yield` case. In `runLoop`, `case 'yield'` is `if (expr.length !== 2) throw SxprError('eval', 'yield expects 1 argument, got ' + (expr.length - 1)); throw new SxprError('eval', 'yield outside of fiber');` — arity first, then the error (the plain path never suspends). In `evalGen`, `case 'yield'` is `if (expr.length !== 2) throw SxprError('eval', 'yield expects 1 argument, got ' + (expr.length - 1)); const v = yield* evalOperandGen(expr[1], frame); yield v; return v;` — the operand is evaluated (it may itself contain nested yields), then the generator **suspends** yielding `v`; when the fiber is next resumed, the `(yield v)` expression evaluates to `v` (the value passed to `next()` is ignored — `resume` takes no value argument).

**`(fiber body…)` special form** (both `runLoop` and `evalGen`; `SPECIAL_FORMS` gains `'fiber'`): body is zero or more unevaluated datums (`expr.slice(1)`); no arity error (`(fiber)` is legal). Resolves `root` = bottom of `frame`'s parent chain (the global env — the `for`/`do` root rule; at top level `root === frame`), creates `gen = fiberBodyGen(forms, root)`, returns `new Fiber(forms, root, gen)` in state `'new'`. `function* fiberBodyGen(forms, env) { let result = false; for (const form of forms) { result = yield* evalGen(form, env); } return result; }` — creating the generator evaluates nothing (generators are lazy), so the fiber starts in state `new` with nothing evaluated; an empty body's generator returns `false` immediately. The form **returns directly** (not TCO-looped). A bare `fiber` symbol outside call position evaluates through `env` (`eval: unbound symbol: fiber`).

**`(resume f)` special form** (both paths; `SPECIAL_FORMS` gains `'resume'`): `expr.length !== 2` → `SxprError('eval', 'resume expects 1 argument, got ' + (expr.length - 1))`. The operand is evaluated (via `evalOperand` in `runLoop`, `yield* evalOperandGen` in `evalGen`) and must be a `Fiber`, else `SxprError('eval', 'resume expects a fiber, got ' + format(value))`. Reentrancy: `src/eval.js` gains a module-level `let activeFiber = null` (the `expansionChain`/`activeImports` slot precedent); resuming the fiber whose body is currently executing (`value === activeFiber`) → `SxprError('eval', 'resume: fiber is already running')` — this is the only way a fiber can be "currently running" (a fiber's gen runs only while a `resume` is advancing it). Check order (pinned): arity → operand eval → Fiber type → already-running → exhausted → advance. `state === 'done'` → `SxprError('eval', 'resume: fiber is exhausted')`. Otherwise (`new` or `suspended`): set `activeFiber = value` (saving the previous value), call `const it = value.gen.next()` — state `new` starts the generator, `suspended` advances it (the same `next()` call serves both) — then in `finally` restore `activeFiber`. If `it.done` → `value.state = 'done'`, return `it.value` (the LAST body value; `false` for an empty body); else → `value.state = 'suspended'`, return `it.value` (the yielded value). The form **returns directly** (not TCO-looped).

**`(yield v)` arity:** exactly one operand in both paths (`eval: yield expects 1 argument, got <n>`). `(resume)` arity: exactly one (`eval: resume expects 1 argument, got <n>`).

**Acceptance set (pinned):** `(define f (fiber (yield 1) (yield 2) 42))` → `#<fiber new>`; `(resume f)` → `1` (suspended); `(resume f)` → `2` (suspended); `(resume f)` → `42` (done); `(resume f)` again → `eval: resume: fiber is exhausted`. `(define e (fiber))` + `(resume e)` → `#f` (done). Nested: `(resume (fiber (resume (fiber 7)) (yield 8) 9))` → `8` (the inner fiber is created and resumed to `7` inside the outer body, then the outer suspends at `(yield 8)`). Yield-inside-for: `(resume (fiber (for (i 1 4) (yield (* i i))) 99))` → `1` (the for body's first `(yield (* 1 1))` suspends the fiber). Define visibility: `(resume (fiber (define q 7) (yield 1)))` → `1`, and `q` is then visible in the global env (`(str q)` → `"7"`). Reentrant: `(define g (fiber (resume g) 1))` + `(resume g)` → `eval: resume: fiber is already running` (the body's `(resume g)` resumes the fiber whose body is executing).

### v0.9.2 Filesystem watcher — `watch-dir` / `watch-events` / `watch-close` (src/builtins.js + src/ast.js)

**Value (`src/ast.js`):** `export class Watcher { constructor(path, handle) }` — `path: string`, `handle` (the `fs.FSWatcher`), `closed: boolean` (initialized `false`), `events: string[]` (initialized `[]`). `format` gains one new case after the `Fiber` case: `v instanceof Watcher` → `` `#<watcher ${v.path}>` ``.

**Builtins (three entries appended to `BUILTIN_TABLE`, 50 → 53; all errors phase `'builtin'`; `node:fs` import gains `watch`):**

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `watch-dir` | exactly 1 | `path` must be a string; the path must exist (`existsSync` — the `file-exists?` precedent, true for files and directories); creates `watch(path, { persistent: false }, cb)` where `cb(eventType)` pushes the event-type string (`'rename'`/`'change'`) onto `watcher.events` while `!watcher.closed`; the Watcher is constructed first (`new Watcher(path, null)`), then `watcher.handle = watch(...)` so the callback closes over the instance; returns the Watcher | `builtin: watch-dir expects 1 argument, got <n>`; `builtin: watch-dir expects a string, got <format(v)>`; `builtin: watch-dir: no such directory: <path>` |
| `watch-events` | exactly 1 | `w` must be a Watcher; a closed watcher throws; otherwise returns the buffered events as a list (a copy) AND clears the buffer | `builtin: watch-events expects 1 argument, got <n>`; `builtin: watch-events expects a watcher, got <format(v)>`; `builtin: watch-events: watcher is closed` |
| `watch-close` | exactly 1 | `w` must be a Watcher; closing an already-closed watcher throws; otherwise `w.handle.close()`, sets `w.closed = true`, returns the Watcher | `builtin: watch-close expects 1 argument, got <n>`; `builtin: watch-close expects a watcher, got <format(v)>`; `builtin: watch-close: watcher is already closed` |

**Name-collision check:** none of the three names collides with the 50 existing entries. **Poll model:** `fs.watch` with `{ persistent: false }` never keeps the process alive and never runs a callback during synchronous evaluation — events queue in `events` and are observed only when `watch-events` drains them (the test awaits between polls to let the event loop fire the callback). `watch-events` returns a copy (`events.slice()`) then empties the live buffer (`events.length = 0`) — draining twice in a row yields the events then `()`. The callback guards on `!watcher.closed` so a late event after `watch-close` cannot mutate a closed watcher's buffer.

### v0.9.3 Heap utilities — `heap-dump` / `mem-usage` (src/builtins.js)

Sxpr has no manual memory management (JS owns the heap), so the honest v0.9 GC artifact is introspection. Two entries appended (53 → 55; all errors phase `'builtin'`). **Name-collision check:** neither collides with the 53 existing names.

**The Environment capture:** `builtins.js` already captures the write sink in a module-level `let write` (reassigned by `installGlobals`). v0.9 adds a parallel module-level `let installedEnv = null`, assigned inside `installGlobals` at the same timing (right after `const env = new Environment(null)`, before the table loop — the instance is mutated in place, so the dump sees every later `define`). The `heap-dump` entry reads `installedEnv` from inside its function body (the §v0.5.7 TDZ rule: `let` module bindings are read only inside function bodies).

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `heap-dump` | exactly 0 | returns a list of `(name type)` pairs — one per binding in the captured global env (builtins and user defines alike), sorted alphabetically by name (`[...env.bindings.keys()].sort()`); each pair is `[new Sym(name), typeString]` (the `Sym` is what makes `(assoc 'f (heap-dump))` match — `deepEqual(Sym('f), el[0])`); `typeString` via the type table below | `builtin: heap-dump expects 0 arguments, got <n>` |
| `mem-usage` | exactly 0 | returns `process.memoryUsage().heapUsed` as a JS number | `builtin: mem-usage expects 0 arguments, got <n>` |

**Type table (`typeName(v)`, module-level helper in `builtins.js`; checks in this exact order):** `typeof 'number'` → `"number"`; `typeof 'string'` → `"string"`; `typeof 'boolean'` → `"boolean"`; `instanceof Sym` → `"symbol"`; `Array.isArray` → `"list"`; `instanceof Closure` → `"closure"`; `instanceof Macro` → `"macro"`; `instanceof Fiber` → `"fiber"`; `instanceof Watcher` → `"watcher"`; `typeof 'function'` → `"builtin"`; else `"unknown"` (unreachable for env values). The `./ast.js` import widens to `{ format, Closure, Sym, Macro, Fiber, Watcher }`.

**Pinned:** `(define x 5)` + `(assoc 'x (heap-dump))` → `(x number)`; `(assoc '+ (heap-dump))` → `(+ builtin)`; `(define f (fiber 1))` + `(assoc 'f (heap-dump))` → `(f fiber)`; entries sorted alphabetically; `(mem-usage)` → positive integer.

### v0.9.4 Exact-errors table (every v0.9 error case)

| phase | source | composed message |
|---|---|---|
| eval | `(yield)` | `eval: yield expects 1 argument, got 0` |
| eval | `(yield 1 2)` | `eval: yield expects 1 argument, got 2` |
| eval | `(yield 1)` outside any fiber (plain evaluate path) | `eval: yield outside of fiber` |
| eval | `(resume)` | `eval: resume expects 1 argument, got 0` |
| eval | `(resume f 1)` | `eval: resume expects 1 argument, got 2` |
| eval | `(resume 5)` | `eval: resume expects a fiber, got 5` |
| eval | `(resume "ab")` | `eval: resume expects a fiber, got ab` |
| eval | `(resume (quote (1)))` | `eval: resume expects a fiber, got (1)` |
| eval | `(resume f)` after f is exhausted | `eval: resume: fiber is exhausted` |
| eval | `(resume f)` from inside f's own body (reentrant) | `eval: resume: fiber is already running` |
| builtin | `(watch-dir)` | `builtin: watch-dir expects 1 argument, got 0` |
| builtin | `(watch-dir 5)` | `builtin: watch-dir expects a string, got 5` |
| builtin | `(watch-dir "no-such-dir")` (missing path) | `builtin: watch-dir: no such directory: no-such-dir` |
| builtin | `(watch-events)` | `builtin: watch-events expects 1 argument, got 0` |
| builtin | `(watch-events 5)` | `builtin: watch-events expects a watcher, got 5` |
| builtin | `(watch-events (quote (1)))` | `builtin: watch-events expects a watcher, got (1)` |
| builtin | `(watch-events w)` on a closed watcher | `builtin: watch-events: watcher is closed` |
| builtin | `(watch-close)` | `builtin: watch-close expects 1 argument, got 0` |
| builtin | `(watch-close 5)` | `builtin: watch-close expects a watcher, got 5` |
| builtin | `(watch-close w)` twice | `builtin: watch-close: watcher is already closed` |
| builtin | `(heap-dump 1)` | `builtin: heap-dump expects 0 arguments, got 1` |
| builtin | `(heap-dump 1 2)` | `builtin: heap-dump expects 0 arguments, got 2` |
| builtin | `(mem-usage 1)` | `builtin: mem-usage expects 0 arguments, got 1` |
| builtin | `(mem-usage 1 2)` | `builtin: mem-usage expects 0 arguments, got 2` |

(`(fiber)` and `(fiber …)` have no arity error — zero or more datums; `(heap-dump)` and `(mem-usage)` with zero args are legal, not errors.)

### v0.9.5 `examples/v09.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` except the single `(watch-close w)` form, which the §5 echo rule prints (its value is the Watcher — the second `#<watcher examples>` line is part of the pinned stdout). File content (pinned):

```
; v09.sxpr — v0.9 feature tour (SPEC.md §v0.9)
; Run: node bin/sxpr.js examples/v09.sxpr
; Pinned expected stdout — exactly the 9 lines after this comment block:
; #<fiber new>
; 1
; 2
; 42
; (f fiber)
; yes
; #<watcher examples>
; #<watcher examples>
; 8

; --- fibers -------------------------------------------------------------------
(define f (fiber (yield 1) (yield 2) 42))
(display f)
(display (resume f))
(display (resume f))
(display (resume f))

; --- heap utilities -------------------------------------------------------------
(display (assoc 'f (heap-dump)))
(display (if (> (mem-usage) 0) "yes" "no"))

; --- filesystem watcher -----------------------------------------------------------
(define w (watch-dir "examples"))
(display w)
(watch-close w)

; --- nested fiber -----------------------------------------------------------------
(display (resume (fiber (resume (fiber 7)) (yield 8) 9)))
```

`node bin/sxpr.js examples/v09.sxpr` must print exactly the 9 lines pinned above. Derivation notes: `(define f (fiber (yield 1) (yield 2) 42))` is silent (define); `(display f)` → `#<fiber new>` (state new); the three `(display (resume f))` → `1`, `2`, `42` (the two yields, then the last body value; f ends `done`); `(assoc 'f (heap-dump))` → the captured global env contains `f` → `[Sym('f), 'fiber]` → `(f fiber)`; `(if (> (mem-usage) 0) "yes" "no")` → `yes` (heapUsed is always positive in a live process); `(define w (watch-dir "examples"))` silent, `(display w)` → `#<watcher examples>` (the path as written); `(watch-close w)` echoes its return value (the Watcher) → `#<watcher examples>`; the nested-fiber line → `8` (the outer body resumes the inner `(fiber 7)` to `7`, then suspends at `(yield 8)` — the first resume returns `8`). The watch-dir path is the literal relative path `examples` (resolved against the process cwd = project root, the `examples/v07-lib.sxpr` precedent) so the `#<watcher examples>` line is deterministic.

### v0.9.6 v0.1–v0.8 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/error.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js`: `evaluate`'s tail loop and the twenty-one existing special-form cases are byte-identical; the only changes are three `SPECIAL_FORMS` entries (`fiber`/`resume`/`yield`), three new `case` blocks in `runLoop`, the `evalGen`/`evalOperandGen`/`evalDoGen`/`resolveQuasiquoteGen`/`fiberBodyGen` helpers (additive — no existing code path calls them), and the `activeFiber` slot. No existing test source uses `fiber`, `resume`, or `yield` as a bare Sxpr symbol or in call position (the pinned v02–v08 example sources and every test source were checked) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v08 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/error.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js`: the 50 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0` normalization; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four); the five v0.9 entries are appended → all pass unchanged. `test/builtins.test.js` uses a fixed table (it does not enumerate `Object.keys(BUILTIN_TABLE)`), so appending entries cannot break it.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`); `Fiber`/`Watcher` are consumed by `test/fiber.test.js`/`test/watch.test.js`/`test/heap.test.js` via `../src/ast.js` directly (the §v0.3 `Macro` precedent — the one documented exception to graft 5); `installedEnv` stays module-internal to `builtins.js` (the §v0.2.7/§v0.5.7 precedent).

---

## v0.10 — Hash maps, for-each, with-output-to-string

**Scope.** v0.10 adds exactly three feature groups — **hash maps** (the `HashMap` value class plus six builtins: `hash`, `hash-set!`, `hash-ref`, `hash-has?`, `hash-size`, `hash->list`), **`for-each`** (the ordered side-effecting iteration builtin `map` never had a sibling for), and **`with-output-to-string`** (a capture special form, plus the `setWriteSink`/`getWriteSink` accessors that expose the module-level write sink) — and nothing else. §1–§7 and §v0.2–§v0.9 remain in force verbatim; this section extends §3.9 (special forms: twenty-four → twenty-five — `with-output-to-string` joins `define`/`lambda`/`quote`/`if`/`set!`/`let`/`cond`/`when`/`unless`/`begin`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`try`/`eval`/`import`/`case`/`do`/`fiber`/`resume`/`yield`), extends §3.10 (builtin table: 55 → 62 entries — the six hash builtins + `for-each`), and extends §3.1's `Value` union to `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher | HashMap`. No new error phase — every v0.10 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). No new guard constant — hash maps are pure JS `Map` operations, `for-each` applies through the existing `apply` (whose own `MAX_DEPTH` accounting is unchanged), and `with-output-to-string` evaluates its body through the existing guarded paths (`evalOperand` / `evalOperandGen`).

**Files touched by v0.10** (every other path in the tree stays byte-identical to v0.9):

| path | change |
|---|---|
| `src/ast.js` | modify — `HashMap` class + one `format` case `#<hashmap n>` (Sym/Closure/Macro/Fiber/Watcher classes and every existing `format` case byte-identical; `Value` typedef extended) |
| `src/builtins.js` | modify — seven entries appended to `BUILTIN_TABLE` (55 → 62: `hash`, `hash-set!`, `hash-ref`, `hash-has?`, `hash-size`, `hash->list`, `for-each`); the 55 existing entries byte-identical incl. v0.1's pinned quirks; module gains exported `setWriteSink(fn)` / `getWriteSink()` function declarations over the existing module-level `let write` binding (additive — `installGlobals`'s `write = opts.write ?? …` capture line stays byte-identical; no parallel sink is introduced); `./ast.js` import gains `HashMap` |
| `src/eval.js` | modify — `with-output-to-string` special form in BOTH `runLoop` and `evalGen` + `SPECIAL_FORMS` 24 → 25 + `setWriteSink`/`getWriteSink` added to the `./builtins.js` import; ALL v0.1–v0.9 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + every existing special form, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `evalDo`/`MAX_DO_ITERATIONS`, `makeFiber`/`resumeFiber`/`activeFiber`, the `evalGen` mirror) byte-identical |
| `test/hash.test.js` | create — creation + `#<hashmap n>` format; set/ref roundtrips for number, string, Sym and boolean keys; the `(quote x)` vs `"x"` non-collision case; ref-miss → `#f`; `has?` both ways; size growth; `->list` insertion order with original keys; unsupported-key-type error (list key) from `hash-set!`/`hash-ref`/`hash-has?`; non-hash receiver errors for all six builtins; arity errors for all six; mutation returns the same instance |
| `test/foreach.test.js` | create — call order verified via a `with-output-to-string` capture and a `set!` accumulator; returns `#f`; empty list → `#f`; non-function error; non-list error; arity error; error propagation from `f`; closure-arity error surfacing through `apply` |
| `test/output.test.js` | create — basic capture (display calls → concatenated string); capture of display's exact rendering (numbers, booleans, lists); zero-body error; body-throws case where the error propagates AND the real sink is restored afterward (asserted by capturing a later display); nested capture returns the inner string; capture with a fiber body that yields (the `evalGen` path) |
| `examples/v10.sxpr` | create — exercises every v0.10 feature; header comment pins exact expected stdout (§v0.10.5) |
| `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.9 test and example | **unchanged** — `HashMap` is consumed by `test/hash.test.js` via `../src/ast.js` directly (the §v0.3 `Macro` precedent — the barrel's export list is untouched); `setWriteSink`/`getWriteSink` are consumed by `src/eval.js` module-internally (the §v0.2.7 `apply` precedent); `with-output-to-string` needs no lexer/parser change (the operand is a plain datum) |

**Import-cycle note.** `src/eval.js`'s `./builtins.js` import widens from `{ installGlobals, BUILTIN_TABLE, deepEqual }` to `{ installGlobals, BUILTIN_TABLE, deepEqual, setWriteSink, getWriteSink }`. `src/builtins.js`'s `./ast.js` import widens from `{ format, Closure, Sym, Macro, Fiber, Watcher }` to `{ format, Closure, Sym, Macro, Fiber, Watcher, HashMap }`. No new cycle: the only cycle stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7). `setWriteSink`/`getWriteSink` are exported `function` declarations (hoisted — importable from `eval.js` regardless of module evaluation order, the same TDZ rule that keeps `apply` importable), and the `write` binding they read is a module `let` read only inside function bodies (the §v0.9 `installedEnv` precedent). The `display` table entry keeps closing over the `write` **binding** (a `let`, read at call time — not a snapshot taken at module load), so a `setWriteSink` swap is visible to every later `display` call on every path — `runLoop`, `evalGen`, and `apply`.

### v0.10.1 Hash maps — `HashMap` value + six builtins (src/ast.js + src/builtins.js)

**Value (`src/ast.js`):** `export class HashMap { constructor(map = new Map()) }` — `map: Map<string, [Value, Value]>` maps each normalized key tag to the pair `[originalKeyDatum, value]` (the pair form is what lets `hash->list` return the ORIGINAL key datums instead of the tags). `format` gains exactly one new case, placed after the `Watcher` case and before the `typeof v === 'function'` case: `v instanceof HashMap` → `` `#<hashmap ${v.map.size}>` `` → `#<hashmap 0>`, `#<hashmap 1>`, `#<hashmap 2>`. The `Sym`, `Closure`, `Macro`, `Fiber`, `Watcher` classes and every other `format` case stay byte-identical. The `Value` typedef becomes `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher | HashMap`.

**Key normalization — `normalizeKey(v)` (module-level helper in `builtins.js`, used by `hash-set!`, `hash-ref` and `hash-has?`):** keys are restricted to `number | string | boolean | Sym`. The Map key is a type-tagged string:

| key type | tag | examples |
|---|---|---|
| number | `num:${String(n)}` | `5` → `num:5` · `-0` → `num:0` (`String(-0)` is `"0"`) · `3.5` → `num:3.5` |
| string | `str:${s}` | `"x"` → `str:x` |
| boolean | `bool:#t` / `bool:#f` | `#t` → `bool:#t` · `#f` → `bool:#f` |
| Sym | `sym:${v.name}` | `(quote x)` → `sym:x` |

The tag is what makes `(quote x)` and `"x"` distinct keys (`sym:x` ≠ `str:x`) — the type prefix is load-bearing, not cosmetic. Any other value (list, Closure, Macro, Fiber, Watcher, JS function) throws `SxprError('builtin', 'hash-set!: unsupported key type: ' + format(v))`. **The message names `hash-set!` verbatim from all three call sites** — the shared helper hardcodes the name (the §v0.1 `cons`-formats-`a` precedent for a pinned shared-helper message), so `(hash-ref h (quote (1)))` and `(hash-has? h (quote (1)))` both report `builtin: hash-set!: unsupported key type: (1)`.

**Builtins (six entries appended to `BUILTIN_TABLE`; all errors phase `'builtin'`; offending values render via `format`):**

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `hash` | exactly 0 | returns a fresh empty `HashMap` — `new HashMap()` (constructor default `new Map()`) → `#<hashmap 0>` | `builtin: hash expects 0 arguments, got <n>` |
| `hash-set!` | exactly 3 | `h` must be a `HashMap`; `k` normalized via `normalizeKey`; `map.set(tag, [k, v])` **in place** (JS Map semantics: re-setting an existing key updates the value and keeps the original insertion position); returns the **same `h` instance** (aliasing observable) | `builtin: hash-set! expects 3 arguments, got <n>`; `builtin: hash-set! expects a hash map, got <format(h)>`; `builtin: hash-set!: unsupported key type: <format(k)>` |
| `hash-ref` | exactly 2 | `h` must be a `HashMap`; `k` normalized; returns the value stored at `k`, or `false` (`#f`) when absent (a stored `#f` is indistinguishable from a miss — documented) | `builtin: hash-ref expects 2 arguments, got <n>`; `builtin: hash-ref expects a hash map, got <format(h)>`; `builtin: hash-set!: unsupported key type: <format(k)>` (shared helper) |
| `hash-has?` | exactly 2 | `h` must be a `HashMap`; `k` normalized; returns `map.has(tag)` as a JS boolean | `builtin: hash-has? expects 2 arguments, got <n>`; `builtin: hash-has? expects a hash map, got <format(h)>`; `builtin: hash-set!: unsupported key type: <format(k)>` (shared helper) |
| `hash-size` | exactly 1 | `h` must be a `HashMap`; returns `map.size` as a JS number | `builtin: hash-size expects 1 argument, got <n>`; `builtin: hash-size expects a hash map, got <format(h)>` |
| `hash->list` | exactly 1 | `h` must be a `HashMap`; returns a list of two-element lists `[[k1, v1], [k2, v2], …]` in **insertion order**, each pair carrying the **original key datum** (not the tag) | `builtin: hash->list expects 1 argument, got <n>`; `builtin: hash->list expects a hash map, got <format(h)>` |

**Check order (pinned, every keyed builtin):** arity → receiver (`h instanceof HashMap`) → key (`normalizeKey`) → operation. So `(hash-set! 5 (quote (1)) 2)` reports the receiver error (not the key error), and `(hash-ref h (quote (1)) 2)` reports the arity error first.

**Reference implementation (`src/builtins.js`, appended to `BUILTIN_TABLE`; named consts follow the `carFn`/`cdrFn`/`consFn` precedent — the existing inline-arrow entries stay byte-identical):**

```js
function normalizeKey(v) {
  if (typeof v === 'number') return `num:${String(v)}`;
  if (typeof v === 'string') return `str:${v}`;
  if (typeof v === 'boolean') return `bool:${v ? '#t' : '#f'}`;
  if (v instanceof Sym) return `sym:${v.name}`;
  throw new SxprError('builtin', `hash-set!: unsupported key type: ${format(v)}`);
}

const hashFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `hash expects 0 arguments, got ${args.length}`);
  return new HashMap();
};
const hashSetFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `hash-set! expects 3 arguments, got ${args.length}`);
  const [h, k, v] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-set! expects a hash map, got ${format(h)}`);
  h.map.set(normalizeKey(k), [k, v]);
  return h;
};
const hashRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `hash-ref expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-ref expects a hash map, got ${format(h)}`);
  const entry = h.map.get(normalizeKey(k));
  return entry === undefined ? false : entry[1];
};
const hashHasFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `hash-has? expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-has? expects a hash map, got ${format(h)}`);
  return h.map.has(normalizeKey(k));
};
const hashSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-size expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-size expects a hash map, got ${format(h)}`);
  return h.map.size;
};
const hashToListFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash->list expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash->list expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => [k, v]);
};

// BUILTIN_TABLE entries: hash: hashFn, 'hash-set!': hashSetFn, 'hash-ref': hashRefFn,
// 'hash-has?': hashHasFn, 'hash-size': hashSizeFn, 'hash->list': hashToListFn
```

**Name-collision check:** none of the six names collides with the 55 existing entries (`hash`/`hash-set!`/`hash-ref`/`hash-has?`/`hash-size`/`hash->list` are distinct from `str`/`assoc`/`length`; `for-each` is distinct from the `for` special form, which is not a builtin).

### v0.10.2 `for-each` (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `for-each` | exactly 2 | `f` must be callable — `typeof f === 'function' || f instanceof Closure` (the §v0.5 `sort` comparator-check shape; a `Macro` is NOT callable and reports the function error); `lst` must be a list; applies `f` to each element in order via `apply(f, [x])` (the §v0.2.7 `apply` export, already imported by `builtins.js`); returns `false` (`#f`); an error raised by `f` propagates out of `for-each` (remaining elements unvisited) | `builtin: for-each expects 2 arguments, got <n>`; `builtin: for-each expects a function, got <format(f)>`; `builtin: for-each expects a list, got <format(lst)>` |

```js
'for-each': (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `for-each expects 2 arguments, got ${args.length}`);
  const [f, lst] = args;
  if (!(typeof f === 'function' || f instanceof Closure)) {
    throw new SxprError('builtin', `for-each expects a function, got ${format(f)}`);
  }
  if (!Array.isArray(lst)) throw new SxprError('builtin', `for-each expects a list, got ${format(lst)}`);
  for (const x of lst) {
    apply(f, [x]); // f's return values are discarded; errors propagate
  }
  return false;
},
```

- Empty list → `#f`, zero calls. `f` is applied exactly once per element, left-to-right.
- A closure with the wrong arity surfaces as `eval: closure expects <n> argument(s), got 1` (phase `eval`, from `apply` — the §v0.2.7 `map`/`filter`/`fold` precedent, not a `builtin:` error).
- `for-each` + `display` is the canonical side-effecting iteration; combined with §v0.10.3 it is how a program captures a computation's output.

### v0.10.3 `with-output-to-string` — special form + sink accessors (src/eval.js + src/builtins.js)

**The accessors (`src/builtins.js`):** the module already holds `let write = (s) => process.stdout.write(s)` (the §3.10 injectable sink, reassigned by `installGlobals`). v0.10 adds two exported function declarations over that **same** binding:

```js
export function getWriteSink() { return write; }
export function setWriteSink(fn) { write = fn; }
```

`installGlobals(opts)` keeps its existing `write = opts.write ?? ((s) => process.stdout.write(s));` line byte-identical — the accessors sit ON the binding; they do not replace the capture, and no parallel sink is introduced. Because the hoisted `display` table entry closes over the `write` **binding** (a `let`, read at call time — not a snapshot taken at module load), every `display` call reads the currently installed sink. That is what makes a mid-evaluation swap observable from `runLoop`, from `evalGen`, and from `apply` alike — `evalGen` delegates to the same table entries, so the sink is honored there without any extra plumbing.

**Special form (`src/eval.js`, `SPECIAL_FORMS` gains `'with-output-to-string'` — the full twenty-five):** `(with-output-to-string body…)` — one or more body forms; `(with-output-to-string)` → `SxprError('eval', 'with-output-to-string requires at least 1 body form')` (the §v0.7 `case requires at least 1 clause` custom-message precedent, not the `expects N arguments` template). The form **returns directly** (not TCO-looped) — its value is the captured string, not the last body form's value. The `runLoop` body:

```js
case 'with-output-to-string': {
  if (expr.length < 2) {
    throw new SxprError('eval', 'with-output-to-string requires at least 1 body form');
  }
  const prev = getWriteSink();
  const chunks = [];
  setWriteSink((s) => { chunks.push(s); });
  try {
    for (let i = 1; i < expr.length; i++) {
      evalOperand(expr[i], frame);
    }
  } finally {
    setWriteSink(prev);
  }
  return chunks.join('');
}
```

The `evalGen` mirror is identical with `evalOperand(expr[i], frame)` → `yield* evalOperandGen(expr[i], frame)` (the §v0.9 mirror rule: same structure, same validation, same messages; the only per-case difference is the operand entry point).

- **Capture:** every `display` during the body appends `format(v) + "\n"` to `chunks`; the form returns `chunks.join('')` — the exact bytes written, newlines included. `(with-output-to-string (display "a") (display "b"))` → `"a\nb\n"`.
- **Restore in `finally`:** the previous sink is restored even when a body form throws; the error propagates and the partial capture is discarded.
- **Nesting:** an inner form captures into its own buffer and restores the outer buffer as the active sink on exit — `(with-output-to-string (display (with-output-to-string (display "x"))))`: the inner form returns `"x\n"`; the outer `display` writes `"x\n" + "\n"` into the outer buffer → the outer form returns `"x\n\n"`.
- **Fiber bodies:** `(with-output-to-string (resume (fiber (display "x") (yield 1))))` runs the fiber body through `evalGen`; the body's `display` reads the swapped sink → `"x\n"`. (A fiber resumed *outside* any capture writes to whatever sink is active at resume time — the swap is dynamic-scope, exactly like `installGlobals`'s sink.)

### v0.10.4 Exact-errors table (every v0.10 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(hash 1)` | `builtin: hash expects 0 arguments, got 1` |
| builtin | `(hash 1 2)` | `builtin: hash expects 0 arguments, got 2` |
| builtin | `(hash-set! h)` — `h` a HashMap | `builtin: hash-set! expects 3 arguments, got 1` |
| builtin | `(hash-set! h "a")` | `builtin: hash-set! expects 3 arguments, got 2` |
| builtin | `(hash-set! h "a" 1 2)` | `builtin: hash-set! expects 3 arguments, got 4` |
| builtin | `(hash-set! 5 "a" 1)` | `builtin: hash-set! expects a hash map, got 5` |
| builtin | `(hash-set! "ab" "a" 1)` | `builtin: hash-set! expects a hash map, got ab` |
| builtin | `(hash-set! (quote (1)) "a" 1)` | `builtin: hash-set! expects a hash map, got (1)` |
| builtin | `(hash-set! h (quote (1)) 2)` — list key | `builtin: hash-set!: unsupported key type: (1)` |
| builtin | `(hash-set! h (lambda (x) x) 2)` — closure key | `builtin: hash-set!: unsupported key type: #<closure (x)>` |
| builtin | `(hash-ref h)` | `builtin: hash-ref expects 2 arguments, got 1` |
| builtin | `(hash-ref h "a" 2)` | `builtin: hash-ref expects 2 arguments, got 3` |
| builtin | `(hash-ref 5 "a")` | `builtin: hash-ref expects a hash map, got 5` |
| builtin | `(hash-ref "ab" "a")` | `builtin: hash-ref expects a hash map, got ab` |
| builtin | `(hash-ref (quote (1)) "a")` | `builtin: hash-ref expects a hash map, got (1)` |
| builtin | `(hash-ref h (quote (1)))` — list key | `builtin: hash-set!: unsupported key type: (1)` (shared helper names `hash-set!`) |
| builtin | `(hash-has? h)` | `builtin: hash-has? expects 2 arguments, got 1` |
| builtin | `(hash-has? h "a" 2)` | `builtin: hash-has? expects 2 arguments, got 3` |
| builtin | `(hash-has? 5 "a")` | `builtin: hash-has? expects a hash map, got 5` |
| builtin | `(hash-has? (quote (1)) "a")` | `builtin: hash-has? expects a hash map, got (1)` |
| builtin | `(hash-has? h (quote (1)))` — list key | `builtin: hash-set!: unsupported key type: (1)` (shared helper names `hash-set!`) |
| builtin | `(hash-size)` | `builtin: hash-size expects 1 argument, got 0` |
| builtin | `(hash-size h 1)` | `builtin: hash-size expects 1 argument, got 2` |
| builtin | `(hash-size 5)` | `builtin: hash-size expects a hash map, got 5` |
| builtin | `(hash-size (quote (1)))` | `builtin: hash-size expects a hash map, got (1)` |
| builtin | `(hash->list)` | `builtin: hash->list expects 1 argument, got 0` |
| builtin | `(hash->list h 1)` | `builtin: hash->list expects 1 argument, got 2` |
| builtin | `(hash->list 5)` | `builtin: hash->list expects a hash map, got 5` |
| builtin | `(hash->list (quote (1)))` | `builtin: hash->list expects a hash map, got (1)` |
| builtin | `(for-each f)` — `f` a Closure | `builtin: for-each expects 2 arguments, got 1` |
| builtin | `(for-each f lst 1)` | `builtin: for-each expects 2 arguments, got 3` |
| builtin | `(for-each 5 (quote ()))` | `builtin: for-each expects a function, got 5` |
| builtin | `(for-each (quote (1)) (quote ()))` | `builtin: for-each expects a function, got (1)` |
| builtin | `(for-each f 5)` | `builtin: for-each expects a list, got 5` |
| builtin | `(for-each f "ab")` | `builtin: for-each expects a list, got ab` |
| builtin | `(for-each (lambda (x y) x) (quote (1)))` — wrong arity via `apply` | `eval: closure expects 2 argument(s), got 1` (phase `eval`, from `apply`) |
| builtin | `(for-each (lambda (x) (error "boom")) (quote (1)))` — `f` throws | `user: boom` (propagates from the `error` builtin through `apply` and `for-each`) |
| eval | `(with-output-to-string)` | `eval: with-output-to-string requires at least 1 body form` |

(Non-errors: `(hash)` → `#<hashmap 0>`; `(hash-ref h k)` on a missing key → `#f`; `(for-each f (quote ()))` → `#f`; `(with-output-to-string (display "a"))` → `"a\n"`.)

### v0.10.5 `examples/v10.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the single `(define h (hash))` form is silent; there are no `macro` forms, so no echo lines). File content (pinned):

```
; v10.sxpr — v0.10 feature tour (SPEC.md §v0.10)
; Run: node bin/sxpr.js examples/v10.sxpr
; Pinned expected stdout — exactly the 12 lines after this comment block:
; #<hashmap 0>
; #<hashmap 1>
; #<hashmap 2>
; 1
; ((a 1) (b 2))
; a
; b
; c
;
; x
;
;

; --- hash maps -----------------------------------------------------------
(display (hash))
(define h (hash))
(display (hash-set! h "a" 1))
(display (hash-set! h (quote b) 2))
(display (hash-ref h "a"))
(display (hash->list h))

; --- for-each + with-output-to-string -------------------------------------
(display (with-output-to-string (for-each display (list "a" "b" "c"))))

; --- nested with-output-to-string -------------------------------------------
(display (with-output-to-string (display (with-output-to-string (display "x")))))
```

`node bin/sxpr.js examples/v10.sxpr` must print exactly the 12 lines pinned above (lines 9, 11 and 12 are the empty lines produced by the captured strings' trailing newlines — the v02 §v0.2.9 empty-line precedent). Derivation notes: `(display (hash))` → `#<hashmap 0>`; `(define h (hash))` silent; `(display (hash-set! h "a" 1))` → the same instance, now 1 entry → `#<hashmap 1>`; `(display (hash-set! h (quote b) 2))` → `#<hashmap 2>` (the hash after two `hash-set!` calls); `(display (hash-ref h "a"))` → `1` (the `"a"`/`(quote a)` non-collision is exercised in `test/hash.test.js`; here only `"a"` is set); `(display (hash->list h))` → `((a 1) (b 2))` (insertion order; the pair carries the original key datums — `"a"` renders by content, `b` renders as the bare Sym name); `(display (with-output-to-string (for-each display (list "a" "b" "c"))))` → the capture is `"a\nb\nc\n"`, displayed → lines `a`, `b`, `c`, `` (the trailing newline renders as line 9's emptiness); `(display (with-output-to-string (display (with-output-to-string (display "x")))))` → inner capture `"x\n"`, outer display writes `"x\n\n"`, outer capture `"x\n\n"` → lines `x`, ``, ``.

### v0.10.6 v0.1–v0.9 compatibility matrix

- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/error.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js`: `evaluate`'s tail loop and the twenty-four existing special-form cases are byte-identical; the only changes are one `SPECIAL_FORMS` entry (`with-output-to-string`), one new `case` block in `runLoop`, its `evalGen` mirror, and the widened `./builtins.js` import. No existing test source uses `with-output-to-string` as a bare Sxpr symbol or in call position (the pinned v02–v09 example sources and every test source were checked) → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v09 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/error.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/heap.test.js` / `test/watch.test.js`: the 55 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0` normalization; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five); the seven v0.10 entries are appended → all pass unchanged. `test/builtins.test.js` uses a fixed table (it does not enumerate `Object.keys(BUILTIN_TABLE)`), so appending entries cannot break it.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`); `HashMap` is consumed by `test/hash.test.js` via `../src/ast.js` directly (the §v0.3 `Macro` precedent — the one documented exception to graft 5); `setWriteSink`/`getWriteSink` are consumed by `src/eval.js` module-internally (the §v0.2.7 `apply` precedent — the barrel's export list is untouched).

---

## v0.11 — equal?, vectors, error-handler stack

**Scope.** v0.11 adds exactly three feature groups — **`equal?`** (the structural-equality builtin, plus exactly ONE new rule in the existing exported `deepEqual`: two `Vector` instances compare element-wise), **vectors** (the `Vector` value class beside JS-array lists, the `#(1 2 3)` / `#()` `format` case, and six builtins `vector` / `vector-ref` / `vector-set!` / `vector-length` / `vector->list` / `list->vector` plus the `vector?` predicate), and the **error-handler stack** (the exported `HANDLERS` array plus `handler-push!` / `handler-pop!` / `handler-count`, and the §v0.5.3 `try` form's new handler-invocation step) — and nothing else. §1–§7 and §v0.2–§v0.10 remain in force verbatim; this section extends §3.1's `Value` union to `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher | HashMap | Vector`, extends §3.10 (builtin table: 62 → 73 entries — `equal?`, the six vector builtins, `vector?`, the three handler builtins), and amends §v0.5.3's `try` form (the handler-invocation step of §v0.11.3). No new error phase — every v0.11 error uses the existing `'lex' | 'parse' | 'eval' | 'builtin' | 'macro' | 'user'` union (the §v0.2.8/§v0.3.4/§v0.5.4 widening precedent is not needed; `errors.js` already interpolates any phase string). No new guard constant — `equal?`/the vector builtins/the handler builtins are pure JS operations, and the `try` handler loop adds no iteration cap (handlers are a finite stack; a handler that recurses is bounded by the existing `MAX_DEPTH` through `apply`).

**Files touched by v0.11** (every other path in the tree stays byte-identical to v0.10):

| path | change |
|---|---|
| `src/ast.js` | modify — `Vector` class + one `format` case `#(1 2 3)` / `#()` (Sym/Closure/Macro/Fiber/Watcher/HashMap classes and every existing `format` case byte-identical; `Value` typedef extended) |
| `src/builtins.js` | modify — eleven entries appended to `BUILTIN_TABLE` (62 → 73: `equal?`, `vector`, `vector-ref`, `vector-set!`, `vector-length`, `vector->list`, `list->vector`, `vector?`, `handler-push!`, `handler-pop!`, `handler-count`); the 62 existing entries byte-identical incl. v0.1's pinned quirks; `deepEqual` gains exactly one new rule (the Vector-vs-Vector case of §v0.11.1 — the existing three rules byte-identical); module gains exported `export const HANDLERS = []`; `./ast.js` import gains `Vector` |
| `src/eval.js` | modify — the `case 'try'` blocks in BOTH `runLoop` and `evalGen` gain the handler-invocation step of §v0.11.3 + `HANDLERS` added to the `./builtins.js` import; ALL v0.1–v0.10 behavior (TCO tail loop, `MAX_DEPTH`/`evalOperand`, `MAX_TAIL_ITERATIONS`, `apply` export + every existing special form, `expandMacroCall`/`MAX_MACRO_EXPANSIONS`, `resolveQuasiquote`, `evalDo`/`MAX_DO_ITERATIONS`, `makeFiber`/`resumeFiber`/`activeFiber`, `setWriteSink`/`getWriteSink`, the `evalGen` mirror) byte-identical; with an empty `HANDLERS` stack the `try` result is byte-identical to v0.5–v0.10 |
| `test/equal.test.js` | create — number/string/boolean/Sym/list/vector rows incl. the vector-vs-list cross-type `#f` in both directions, arity error |
| `test/vector.test.js` | create — construction (incl. empty `#()`), ref hit + out-of-range + non-integer index + non-vector receiver errors, set! mutation + aliasing + same error rows, length, vector->list, list->vector + non-list error, vector? true/false rows, arity errors |
| `test/handler.test.js` | create — empty-stack pop → `#f` and count 0; push `display` → returns the function value, count 1; `(try (error "boom"))` with a `display` handler → capture shows the handler wrote `"boom\n"` AND try returns `"boom"`; handler-throws case → try propagates the handler's error; successful try runs no handlers; nested `(try (try (error "x")))` → handlers run exactly once; pop returns the handler and count decrements; push non-function error; pop/count arity errors |
| `examples/v11.sxpr` | create — exercises every v0.11 feature; header comment pins exact expected stdout (§v0.11.5) |
| `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, `src/lexer.js`, `src/parser.js`, every v0.1–v0.10 test and example | **unchanged** — `Vector` is consumed by `test/vector.test.js` and `test/equal.test.js` via `../src/ast.js` directly (the §v0.3 `Macro` / §v0.10 `HashMap` precedent — the barrel's export list is untouched); `HANDLERS` is consumed by `src/eval.js` module-internally (the §v0.2.7 `apply` precedent) and by `test/handler.test.js` via `../src/builtins.js` directly |

**Import-cycle note.** `src/eval.js`'s `./builtins.js` import widens from `{ installGlobals, BUILTIN_TABLE, deepEqual, setWriteSink, getWriteSink }` to `{ installGlobals, BUILTIN_TABLE, deepEqual, setWriteSink, getWriteSink, HANDLERS }`. `src/builtins.js`'s `./ast.js` import widens from `{ format, Closure, Sym, Macro, Fiber, Watcher, HashMap }` to `{ format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector }`. No new cycle: the only cycle stays the hoisted-function `eval.js` ↔ `builtins.js` pair (§v0.2.7). **TDZ rule:** `HANDLERS` is an `export const` — `eval.js` must read it only inside function bodies (the §v0.5.7 `BUILTIN_TABLE` precedent: in the `index.js` import order, `builtins.js`'s dependency `eval.js` runs its body before `builtins.js`'s module initializers complete, so a module-top-level read in `eval.js` would throw `ReferenceError`). The v0.11 `try` code reads `HANDLERS` inside `runLoop`/`evalGen` function bodies — compliant. `Vector` is a hoisted `class` declaration in `ast.js` (classes are hoisted but TDZ-scoped to their own module body; `builtins.js`/`eval.js` read it only inside function bodies, the same pattern as `HashMap`).

### v0.11.1 `equal?` — builtin + the single `deepEqual` Vector rule (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `equal?` | exactly 2 | returns `deepEqual(args[0], args[1])` as a JS boolean — the existing exported helper, extended per below | `builtin: equal? expects 2 arguments, got <n>` |

`equal?`'s arity error uses phase `'builtin'` with the §v0.2 `strArity`/`listArity` template (`argument` vs `arguments` pluralized by `n === 1`): `(equal?)` → `builtin: equal? expects 2 arguments, got 0`, `(equal? 1)` → `... got 1`, `(equal? 1 2 3)` → `... got 3`. `equal?` adds no other type rules — it is a thin wrapper over `deepEqual` and never throws a type error (any two values of any types are a legal argument pair).

**`deepEqual` — the existing export, extended with exactly ONE new rule.** The v0.6 export (used by `assoc` and the §v0.7 `case` label matcher) is:

```js
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  return false;
}
```

v0.11 adds exactly one rule — placed after the Array rule and before `return false`; the three existing rules stay byte-identical:

```js
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
```

The complete v0.11 `deepEqual` contract (every pair type, exhaustive):

| `a` / `b` pair | result | rule |
|---|---|---|
| identical JS values (`===`, incl. the same Vector instance) | `#t` | existing rule 1 |
| `Sym` / `Sym` | `a.name === b.name` | existing rule 2 |
| `Array` / `Array` | same length and every element `deepEqual` | existing rule 3 |
| `Vector` / `Vector` (distinct instances) | same length and every element `deepEqual` | **NEW — the only v0.11 rule** |
| every other pair (number/string, number/Sym, string/Sym, boolean/number, **Vector/Array**, Vector/Closure, Array/Closure, …) | `#f` | fall-through `return false` (unchanged) |

**No other cross-type pair becomes equal.** A `Vector` NEVER equals a list array — `(equal? (vector 1 2) (quote (1 2)))` → `#f` and `(equal? (quote (1 2)) (vector 1 2))` → `#f` (both directions pinned). The new rule is purely additive: no existing test passes two `Vector` instances to `deepEqual` (the v0.6 `assoc` tests use number/string/Sym keys; the v0.7 `case` tests use number/Sym/string labels), so `test/assoc.test.js` and `test/case.test.js` are unaffected.

```js
const equalFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `equal? expects 2 arguments, got ${args.length}`);
  return deepEqual(args[0], args[1]);
};
```

### v0.11.2 Vectors — `Vector` value + six builtins + `vector?` (src/ast.js + src/builtins.js)

**Value (`src/ast.js`):** `export class Vector { constructor(items) }` — `items: Value[]` is the backing array (the constructor stores the given array as `this.items`; callers always pass a fresh array, so a stored array is never aliased to a caller's list except where documented). `format` gains exactly one new case, placed after the `HashMap` case and before the `typeof v === 'function'` case: `v instanceof Vector` → `` `#(${v.items.map(format).join(' ')})` `` → `#(1 2 3)`, and the empty vector renders `#()` (the join of zero elements is `""`, mirroring the `[]` → `()` array rule). The `Sym`, `Closure`, `Macro`, `Fiber`, `Watcher`, `HashMap` classes and every other `format` case stay byte-identical. The `Value` typedef becomes `number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher | HashMap | Vector`.

```js
export class Vector {
  /** @param {Value[]} items */
  constructor(items) {
    this.items = items;
  }
}
```

**Builtins (eleven entries appended to `BUILTIN_TABLE`; all errors phase `'builtin'`; offending values render via `format` — strings raw, the §v0.10 hash precedent, NOT `renderArg`):**

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `equal?` | exactly 2 | §v0.11.1 — `deepEqual(a, b)` | `builtin: equal? expects 2 arguments, got <n>` |
| `vector` | ≥0, variadic | `new Vector([...args])` — a fresh Vector holding all evaluated arguments; `(vector)` → `#()` | — (no errors, the `list` precedent) |
| `vector-ref` | exactly 2 | `v` must be a `Vector`; `i` must be an integer (`Number.isInteger`); `i` must be in `[0, v.items.length - 1]`; returns `v.items[i]` | `builtin: vector-ref expects 2 arguments, got <n>`; `builtin: vector-ref expects a vector, got <format(v)>`; `builtin: vector-ref expects an integer index, got <format(i)>`; `builtin: vector-ref: index out of range: <format(i)>` |
| `vector-set!` | exactly 3 | same three checks with the same message shapes naming `vector-set!`; `v.items[i] = x` **in place**; returns the **same `v` instance** (aliasing observable — `(define v (vector 1 2))` + `(vector-set! v 0 9)` + `(str v)` → `"#(9 2)"`) | `builtin: vector-set! expects 3 arguments, got <n>`; `builtin: vector-set! expects a vector, got <format(v)>`; `builtin: vector-set! expects an integer index, got <format(i)>`; `builtin: vector-set!: index out of range: <format(i)>` |
| `vector-length` | exactly 1 | `v` must be a `Vector`; returns `v.items.length` as a JS number | `builtin: vector-length expects 1 argument, got <n>`; `builtin: vector-length expects a vector, got <format(v)>` |
| `vector->list` | exactly 1 | `v` must be a `Vector`; returns `v.items.slice()` — a **plain list array** (a fresh array; the `reverse` input-never-aliased precedent — mutating the result never touches the vector) | `builtin: vector->list expects 1 argument, got <n>`; `builtin: vector->list expects a vector, got <format(v)>` |
| `list->vector` | exactly 1 | `l` must be a list (`Array.isArray`); returns `new Vector(l.slice())`. A `Vector` argument is rejected — a Vector is not an Array (`(list->vector (vector 1))` → `builtin: list->vector expects a list, got #(1)`) | `builtin: list->vector expects 1 argument, got <n>`; `builtin: list->vector expects a list, got <format(l)>` |
| `vector?` | exactly 1 | `args[0] instanceof Vector` as a JS boolean (the `null?` predicate shape) | `builtin: vector? expects 1 argument, got <n>` |
| `handler-push!` | exactly 1 | §v0.11.3 — `f` must be callable (`typeof f === 'function' \|\| f instanceof Closure`, the §v0.5 `sort` comparator-check shape; a `Macro` is NOT callable and reports the function error); pushes onto `HANDLERS`; returns `f` | `builtin: handler-push! expects 1 argument, got <n>`; `builtin: handler-push! expects a function, got <format(f)>` |
| `handler-pop!` | exactly 0 | §v0.11.3 — pops and returns the most recent handler, or `#f` (`false`) when the stack is empty | `builtin: handler-pop! expects 0 arguments, got <n>` |
| `handler-count` | exactly 0 | §v0.11.3 — `HANDLERS.length` as a JS number | `builtin: handler-count expects 0 arguments, got <n>` |

**Check order (pinned, every vector builtin):** arity → receiver (`v instanceof Vector`) → index (`Number.isInteger(i)`) → range (`0 ≤ i < v.items.length`) → operation — the §v0.10 "arity → receiver → key → operation" precedent. So `(vector-set! 5 "x" 1)` reports the receiver error (not the index error), and `(vector-ref v "x" 1)` reports the arity error first. The range message renders the index via `format(i)` (for an integer, identical to `String(i)`): `builtin: vector-ref: index out of range: 3`, `builtin: vector-set!: index out of range: -1`.

**Reference implementation (`src/builtins.js`, appended to `BUILTIN_TABLE`; named consts follow the `carFn`/`hashFn` precedent — the existing entries stay byte-identical):**

```js
function checkVectorArg(name, v) {
  if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`);
}
function checkVectorIndex(name, v) {
  if (!Number.isInteger(v)) throw new SxprError('builtin', `${name} expects an integer index, got ${format(v)}`);
}
function checkVectorRange(name, i, len) {
  if (i < 0 || i >= len) throw new SxprError('builtin', `${name}: index out of range: ${format(i)}`);
}

const vectorFn = (args) => new Vector([...args]);
const vectorRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-ref expects 2 arguments, got ${args.length}`);
  const [v, i] = args;
  checkVectorArg('vector-ref', v);
  checkVectorIndex('vector-ref', i);
  checkVectorRange('vector-ref', i, v.items.length);
  return v.items[i];
};
const vectorSetFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `vector-set! expects 3 arguments, got ${args.length}`);
  const [v, i, x] = args;
  checkVectorArg('vector-set!', v);
  checkVectorIndex('vector-set!', i);
  checkVectorRange('vector-set!', i, v.items.length);
  v.items[i] = x;
  return v;
};
const vectorLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-length expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg('vector-length', v);
  return v.items.length;
};
const vectorToListFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector->list expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg('vector->list', v);
  return v.items.slice();
};
const listToVectorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `list->vector expects 1 argument, got ${args.length}`);
  const [l] = args;
  if (!Array.isArray(l)) throw new SxprError('builtin', `list->vector expects a list, got ${format(l)}`);
  return new Vector(l.slice());
};
const vectorQFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Vector;
};
```

**Name-collision check:** none of the eleven names collides with the 62 existing entries (`equal?`/`vector`/`vector-ref`/`vector-set!`/`vector-length`/`vector->list`/`list->vector`/`vector?`/`handler-push!`/`handler-pop!`/`handler-count` are distinct from `str`/`assoc`/`length`/`list-ref`/`hash-*`/`set-car!`/`set-cdr!`; `vector?` follows the `null?`/`hash-has?` predicate naming). `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the eleven new names are auto-defined; `test/builtins.test.js` uses a fixed table (it does not enumerate `Object.keys(BUILTIN_TABLE)`) and is unaffected.

### v0.11.3 Error-handler stack — `HANDLERS` + three builtins + `try` invocation (src/builtins.js + src/eval.js)

**The stack (`src/builtins.js`):** a module-level exported array, the `write`/`installedEnv` module-state precedent widened to an export:

```js
export const HANDLERS = [];
```

`HANDLERS` is the single global handler stack — module state shared by every `installGlobals()` env and every `runSource` call (tests must manage it explicitly: every test that pushes pops before finishing; §v0.11.6). It is consumed by `src/eval.js` module-internally (the §v0.2.7 `apply` precedent — the barrel's export list is untouched) and by `test/handler.test.js` via `../src/builtins.js` directly (the §v0.3 `Macro` / §v0.10 `HashMap` direct-import precedent).

**The three builtins (exact reference code; full contracts in the §v0.11.2 table):**

```js
const handlerPushFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `handler-push! expects 1 argument, got ${args.length}`);
  const [f] = args;
  if (!(typeof f === 'function' || f instanceof Closure)) {
    throw new SxprError('builtin', `handler-push! expects a function, got ${format(f)}`);
  }
  HANDLERS.push(f);
  return f; // the pushed value is returned (aliasing observable: (display (handler-push! display)) → #<builtin>)
};
const handlerPopFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `handler-pop! expects 0 arguments, got ${args.length}`);
  return HANDLERS.length === 0 ? false : HANDLERS.pop(); // #f on empty stack; the popped value otherwise
};
const handlerCountFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `handler-count expects 0 arguments, got ${args.length}`);
  return HANDLERS.length;
};
```

The callable check is the dedicated §v0.5 `sort` comparator shape (`typeof f === 'function' || f instanceof Closure`), NOT the loose `checkFunction` helper (which also accepts `Macro`s via `Array.isArray(v.params)`): `(handler-push! sq)` after `(macro sq (x) (quote x))` → `builtin: handler-push! expects a function, got #<macro sq>`.

**The `try` form (`src/eval.js`, both paths).** §v0.5.3's `try` contract is amended with exactly one step: when the caught error is an `SxprError`, BEFORE returning the message, call every active handler in **most-recent-first** order (`for (let i = HANDLERS.length - 1; i >= 0; i--)`) with the error message string as the single argument via the normal `apply` path (`apply(HANDLERS[i], [message])` — the existing `eval.js` `apply` export: a builtin handler is invoked as `fn([message])`, a Closure handler binds its one param to the string and runs its body). If a handler itself throws, **that error propagates from `try`** instead of the message being returned (the original error is lost; the remaining handlers are not called). The `runLoop` body becomes:

```js
case 'try': {
  if (expr.length !== 2) throw new SxprError('eval', `try expects exactly 1 argument, got ${expr.length - 1}`);
  try {
    return evalOperand(expr[1], frame);
  } catch (err) {
    if (err instanceof SxprError) {
      const message = err.phase === 'user' ? err.message.slice(err.phase.length + 2) : err.message;
      for (let i = HANDLERS.length - 1; i >= 0; i--) {
        apply(HANDLERS[i], [message]); // v0.11: handlers run before the message is returned
      }
      return message;
    }
    return typeof err?.message === 'string' ? err.message : String(err);
  }
}
```

The `evalGen` mirror is identical with `evalOperand(expr[1], frame)` → `yield* evalOperandGen(expr[1], frame)` (the §v0.9 mirror rule: same structure, same validation, same messages). The handler invocation uses the plain `apply` (the `runLoop` path) even when reached from `evalGen` — the same documented boundary as macro templates (§v0.9.1: a handler Closure whose body contains `(yield ...)` throws `eval: yield outside of fiber` when invoked from a fiber's `try`).

**The handler argument is exactly the string `try` returns** — for phase `'user'` the message with the `user: ` prefix stripped (the `error` builtin's argument verbatim: `(try (error "boom"))` with a `display` handler → the handler writes `boom\n` and `try` returns `"boom"`); for every other `SxprError` phase the full composed message (`(try (parse-int "1.5"))` with a `display` handler → the handler writes `builtin: parse-int: invalid integer: 1.5\n`).

**Pinned semantics:**
- **Empty stack = byte-identical `try`.** With `HANDLERS.length === 0` the loop body never executes and the returned string is the same expression v0.5–v0.10 computed (`err.phase === 'user' ? err.message.slice(err.phase.length + 2) : err.message`) — `test/error.test.js` passes untouched (its `installGlobals({ write: () => {} })` envs share the module `HANDLERS`, which its sources never push to).
- **Native JS errors do NOT invoke handlers.** The handler step lives in the `err instanceof SxprError` branch only; the native normalization branch (`return typeof err?.message === 'string' ? err.message : String(err)`) is byte-identical to v0.5–v0.10.
- **Handlers run exactly once per caught error, by the try that catches it.** Nested `(try (try (error "x")))`: the inner `try` catches, runs the handlers once, returns `"x"`; the outer `try` sees a successful operand and runs no handlers — exactly one handler round total.
- **A successful `try` runs no handlers** (no error → no catch → no handler round).
- **A throwing handler propagates:** `(handler-push! (lambda (x) (error "hb")))` + `(try (error "boom"))` → the handler's `(error "hb")` throws `user: hb` through `apply` → `try` throws `user: hb` (the `"boom"` message is never returned). A wrong-arity handler surfaces the `apply` arity error: `(handler-push! (lambda (x y) x))` + `(try (error "boom"))` → `eval: closure expects 2 argument(s), got 1` propagates from `try`.
- **Handlers are invoked in most-recent-first order** (LIFO — the stack's pop order), each exactly once per caught error.

### v0.11.4 Exact-errors table (every v0.11 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(equal?)` | `builtin: equal? expects 2 arguments, got 0` |
| builtin | `(equal? 1)` | `builtin: equal? expects 2 arguments, got 1` |
| builtin | `(equal? 1 2 3)` | `builtin: equal? expects 2 arguments, got 3` |
| builtin | `(vector-ref v)` — `v` a Vector | `builtin: vector-ref expects 2 arguments, got 1` |
| builtin | `(vector-ref v 0 1)` | `builtin: vector-ref expects 2 arguments, got 3` |
| builtin | `(vector-ref 5 0)` | `builtin: vector-ref expects a vector, got 5` |
| builtin | `(vector-ref "ab" 0)` | `builtin: vector-ref expects a vector, got ab` |
| builtin | `(vector-ref (quote (1 2)) 0)` | `builtin: vector-ref expects a vector, got (1 2)` |
| builtin | `(vector-ref v "x")` — non-integer index | `builtin: vector-ref expects an integer index, got x` |
| builtin | `(vector-ref v 1.5)` — non-integer index | `builtin: vector-ref expects an integer index, got 1.5` |
| builtin | `(vector-ref v 3)` on a 3-element vector | `builtin: vector-ref: index out of range: 3` |
| builtin | `(vector-ref v -1)` | `builtin: vector-ref: index out of range: -1` |
| builtin | `(vector-set! v 0)` — `v` a Vector | `builtin: vector-set! expects 3 arguments, got 2` |
| builtin | `(vector-set! v 0 1 2)` | `builtin: vector-set! expects 3 arguments, got 4` |
| builtin | `(vector-set! 5 0 1)` | `builtin: vector-set! expects a vector, got 5` |
| builtin | `(vector-set! (quote (1)) 0 1)` | `builtin: vector-set! expects a vector, got (1)` |
| builtin | `(vector-set! v "x" 1)` — non-integer index | `builtin: vector-set! expects an integer index, got x` |
| builtin | `(vector-set! v 1.5 1)` — non-integer index | `builtin: vector-set! expects an integer index, got 1.5` |
| builtin | `(vector-set! v 3 1)` on a 3-element vector | `builtin: vector-set!: index out of range: 3` |
| builtin | `(vector-set! v -1 1)` | `builtin: vector-set!: index out of range: -1` |
| builtin | `(vector-length)` | `builtin: vector-length expects 1 argument, got 0` |
| builtin | `(vector-length v 1)` | `builtin: vector-length expects 1 argument, got 2` |
| builtin | `(vector-length 5)` | `builtin: vector-length expects a vector, got 5` |
| builtin | `(vector-length (quote (1)))` | `builtin: vector-length expects a vector, got (1)` |
| builtin | `(vector->list)` | `builtin: vector->list expects 1 argument, got 0` |
| builtin | `(vector->list v 1)` | `builtin: vector->list expects 1 argument, got 2` |
| builtin | `(vector->list 5)` | `builtin: vector->list expects a vector, got 5` |
| builtin | `(vector->list (quote (1)))` | `builtin: vector->list expects a vector, got (1)` |
| builtin | `(list->vector)` | `builtin: list->vector expects 1 argument, got 0` |
| builtin | `(list->vector (quote (1)) 2)` | `builtin: list->vector expects 1 argument, got 2` |
| builtin | `(list->vector 5)` | `builtin: list->vector expects a list, got 5` |
| builtin | `(list->vector "ab")` | `builtin: list->vector expects a list, got ab` |
| builtin | `(list->vector v)` — a Vector is not a list | `builtin: list->vector expects a list, got #(1 2 3)` |
| builtin | `(vector?)` | `builtin: vector? expects 1 argument, got 0` |
| builtin | `(vector? 1 2)` | `builtin: vector? expects 1 argument, got 2` |
| builtin | `(handler-push!)` | `builtin: handler-push! expects 1 argument, got 0` |
| builtin | `(handler-push! display 2)` | `builtin: handler-push! expects 1 argument, got 2` |
| builtin | `(handler-push! 5)` | `builtin: handler-push! expects a function, got 5` |
| builtin | `(handler-push! (quote (1)))` | `builtin: handler-push! expects a function, got (1)` |
| builtin | `(handler-push! sq)` after `(macro sq (x) (quote x))` — Macro not callable | `builtin: handler-push! expects a function, got #<macro sq>` |
| builtin | `(handler-pop! 1)` | `builtin: handler-pop! expects 0 arguments, got 1` |
| builtin | `(handler-pop! 1 2)` | `builtin: handler-pop! expects 0 arguments, got 2` |
| builtin | `(handler-count 1)` | `builtin: handler-count expects 0 arguments, got 1` |
| builtin | `(handler-count 1 2)` | `builtin: handler-count expects 0 arguments, got 2` |
| user | `(handler-push! (lambda (x) (error "hb")))` + `(try (error "boom"))` — handler throws | `user: hb` (the handler's error propagates from `try`; the `"boom"` message is never returned) |
| eval | `(handler-push! (lambda (x y) x))` + `(try (error "boom"))` — handler arity via `apply` | `eval: closure expects 2 argument(s), got 1` (phase `eval`, from `apply`, propagates from `try`) |

(Non-errors: `(vector)` → `#()`; `(vector-ref v 0)` → the element; `(vector-set! v 0 9)` → the same Vector instance; `(vector-length (vector))` → `0`; `(vector->list (vector))` → `()`; `(list->vector (quote ()))` → `#()`; `(equal? 1 1)` → `#t`; `(handler-pop!)` on an empty stack → `#f`; `(handler-count)` → the stack size; `(try (+ 1 2))` → `3` with zero handler calls. The v0.5 `try` arity errors — `eval: try expects exactly 1 argument, got 0` / `got 2` — are unchanged and are never self-caught.)

### v0.11.5 `examples/v11.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing (the single `(define v (vector 1 2 3))` form is silent; there are no `macro` forms, so no echo lines). The handler demo pushes `display` and pops it, leaving the global `HANDLERS` stack empty at the end of the run. File content (pinned):

```
; v11.sxpr — v0.11 feature tour (SPEC.md §v0.11)
; Run: node bin/sxpr.js examples/v11.sxpr
; Pinned expected stdout — exactly the 17 lines after this comment block:
; #t
; #f
; #f
; #(1 2 3)
; 2
; #(9 2 3)
; 3
; (9 2 3)
; #(a b)
; #t
; #f
; #<builtin>
; 1
; boom
; boom
; #<builtin>
; 0

; --- equal? ---------------------------------------------------------------
(display (equal? (quote (1 2)) (quote (1 2))))
(display (equal? (quote (1 2)) (quote (1 3))))
(display (equal? (vector 1 2) (quote (1 2))))

; --- vectors ------------------------------------------------------------------
(display (vector 1 2 3))
(define v (vector 1 2 3))
(display (vector-ref v 1))
(display (vector-set! v 0 9))
(display (vector-length v))
(display (vector->list v))
(display (list->vector (quote (a b))))
(display (vector? v))
(display (vector? (quote ())))

; --- error-handler stack ------------------------------------------------------
(display (handler-push! display))
(display (handler-count))
(display (try (error "boom")))
(display (handler-pop!))
(display (handler-count))
```

`node bin/sxpr.js examples/v11.sxpr` must print exactly the 17 lines pinned above. Derivation notes: `(equal? (quote (1 2)) (quote (1 2)))` → `#t` (existing Array rule); `(equal? (quote (1 2)) (quote (1 3)))` → `#f`; `(equal? (vector 1 2) (quote (1 2)))` → `#f` (the §v0.11.1 cross-type rule — a Vector never equals a list); `(display (vector 1 2 3))` → `#(1 2 3)` (the new `format` case); `(define v (vector 1 2 3))` silent; `(vector-ref v 1)` → `2`; `(vector-set! v 0 9)` returns the same instance → `#(9 2 3)` (aliasing observable); `(vector-length v)` → `3`; `(vector->list v)` → `(9 2 3)` (the mutated items as a plain list); `(list->vector (quote (a b)))` → `#(a b)`; `(vector? v)` → `#t`; `(vector? (quote ()))` → `#f`; `(display (handler-push! display))` → the pushed builtin renders `#<builtin>`; `(handler-count)` → `1`; `(display (try (error "boom")))` → the `display` handler is invoked with `"boom"` and writes `boom\n` (line 14), then the outer `display` writes the `try` return value `"boom"` (line 15) — both the handler's output and the try result are visible; `(display (handler-pop!))` → the popped builtin `#<builtin>`; `(handler-count)` → `0`.

### v0.11.6 v0.1–v0.10 compatibility matrix

- `test/error.test.js`: the v0.11 `try` case computes the same message expression as v0.5–v0.10 and runs the handler loop over an empty `HANDLERS` array (zero iterations) in every test — every assertion (success passthrough, `user:` stripping, builtin/eval/macro-phase catches, native-JS normalization, nested try, the `(display (try (error "boom")))` capture `"boom\n"`) passes **untouched**. The file's sources never push handlers, and `test/handler.test.js` (which does push) pops everything it pushes, so no cross-file state leak exists.
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/hash.test.js`: `runLoop`/`evalGen` are byte-identical except the two `case 'try'` bodies and the widened `./builtins.js` import → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v10 example captures.
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/heap.test.js` / `test/watch.test.js`: the 62 existing entries are reproduced **verbatim** inside `BUILTIN_TABLE` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven); the eleven v0.11 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it). `deepEqual`'s three existing rules are byte-identical and no existing test passes two Vectors to it → `test/assoc.test.js` / `test/case.test.js` unaffected.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, usage text, square/fib stdouts unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`); `Vector` is consumed by `test/vector.test.js` / `test/equal.test.js` via `../src/ast.js` directly (the §v0.3 `Macro` / §v0.10 `HashMap` precedent); `HANDLERS` is consumed by `src/eval.js` module-internally (the §v0.2.7 `apply` precedent) and by `test/handler.test.js` via `../src/builtins.js` directly.

---

## v0.12 — numeric stdlib, list stdlib, type-of

**Scope.** v0.12 adds exactly three feature groups — a **numeric stdlib extension** (ten builtins `floor` / `ceil` / `round` / `sqrt` / `expt` / `even?` / `odd?` / `zero?` / `positive?` / `negative?` beside the existing `abs` / `max` / `min` / `mod`), a **list stdlib extension** (seven builtins `append` / `take` / `drop` / `range` / `zip` / `member?` / `last` beside the existing `car` / `cdr` / `cons` / `length` / `reverse` / `sort`), and **`type-of`** (one builtin returning a string that names a value's class) — and nothing else. §1–§7 and §v0.2–§v0.11 remain in force verbatim; this section extends §3.10 (builtin table: 73 → 91 entries) and nothing else: no new value class, no new `format` case, no new error phase (every v0.12 error uses the existing `'builtin'` phase — the §v0.2.8 widening precedent is not needed), no new guard constant (every v0.12 builtin is a pure JS operation), and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.11.

**Files touched by v0.12** (every other path in the tree stays byte-identical to v0.11):

| path | change |
|---|---|
| `src/builtins.js` | modify — eighteen entries appended to `BUILTIN_TABLE` (73 → 91: `floor`, `ceil`, `round`, `sqrt`, `expt`, `even?`, `odd?`, `zero?`, `positive?`, `negative?`, `append`, `take`, `drop`, `range`, `zip`, `member?`, `last`, `type-of`); the 73 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `normalizeKey`, the vector check helpers and named consts, the hash named consts, the handler named consts) byte-identical incl. v0.1's pinned quirks; **no import changes** — every class `type-of` needs (`Sym`, `Closure`, `Macro`, `Fiber`, `Watcher`, `HashMap`, `Vector`) is already imported from `./ast.js`, and `deepEqual` (consumed by `member?`) is already exported by this module |
| `test/numext.test.js` | create — table-driven floor/ceil/round/sqrt/expt/even?/odd?/zero?/positive?/negative? incl. every exact error string (§v0.12.1) |
| `test/listext.test.js` | create — table-driven append/take/drop/range/zip/member?/last incl. every exact error string (§v0.12.2) |
| `test/typeof.test.js` | create — all twelve classes via direct construction and via `runSource`; arity error; unknown-value fallback (§v0.12.3) |
| `examples/v12.sxpr` | create — feature tour; header comment pins the 32-line expected stdout (§v0.12.5) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.11 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the eighteen new names are auto-defined with no barrel or bin change (the §v0.11 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the eighteen names exists in `BUILTIN_TABLE`. The table's 73 keys are `+ - * / = < > <= >= not cons car cdr list null? display str strlen str-append str-ref str-substr str-upcase str-downcase length list-ref reverse map filter fold min max mod abs read-file write-file file-exists? parse-int sort error assoc string=? string<? string>? string<=? string>=? gensym number->string string->symbol set-car! set-cdr! watch-dir watch-events watch-close heap-dump mem-usage hash hash-set! hash-ref hash-has? hash-size hash->list for-each equal? vector vector-ref vector-set! vector-length vector->list list->vector vector? handler-push! handler-pop! handler-count`; `floor`/`ceil`/`round`/`sqrt`/`expt`/`even?`/`odd?`/`zero?`/`positive?`/`negative?`/`append`/`take`/`drop`/`range`/`zip`/`member?`/`last`/`type-of` are all distinct (note `append` ≠ `str-append`, `member?` ≠ `member`, `last` ≠ `list`). No rename is needed.

**Value rendering in v0.12 builtin errors.** Offending values render via `format(v)` — strings raw (`"x"` renders as `x`), the §v0.11 vector/hash precedent, NOT `renderArg` (the §v0.3.1 `render` helper is scoped by its own text to "only the seven new v0.3 builtins"). So `(floor "x")` → `builtin: floor expects a number, got x` and `(append (quote (1)) "x")` → `builtin: append expects lists, got x`.

**Arity template.** Every fixed-arity v0.12 builtin uses the §v0.2 `strArity`/`listArity` builtin-phase template — `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` `` with phase `'builtin'` — inlined in the entry (the §v0.11 vector-entry precedent; the v0.1 `checkArity` is phase `'eval'` and stays untouched). Two entries pin their own shapes: `range` uses `range expects 1 to 3 arguments, got <n>` (§v0.12.2), and `append` has no arity error at all (variadic, the `list`/`str-append` precedent).

### v0.12.1 Numeric stdlib extension — ten builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `floor` | exactly 1 | `Math.floor(args[0])` as a number | `builtin: floor expects 1 argument, got <n>`; `builtin: floor expects a number, got <format(v)>` |
| `ceil` | exactly 1 | `Math.ceil(args[0])` | `builtin: ceil expects 1 argument, got <n>`; `builtin: ceil expects a number, got <format(v)>` |
| `round` | exactly 1 | `Math.round(args[0])` — JS semantics: half rounds toward +∞, so `(round -3.5)` → `-3` | `builtin: round expects 1 argument, got <n>`; `builtin: round expects a number, got <format(v)>` |
| `sqrt` | exactly 1 | `args[0] < 0` → domain error; else `Math.sqrt(args[0])` | `builtin: sqrt expects 1 argument, got <n>`; `builtin: sqrt expects a number, got <format(v)>`; `builtin: sqrt: domain error: <format(v)>` |
| `expt` | exactly 2 | `Math.pow(args[0], args[1])`; `a` is type-checked before `b` | `builtin: expt expects 2 arguments, got <n>`; `builtin: expt expects a number, got <format(v)>` (either position, same shape) |
| `even?` | exactly 1 | `args[0]` must be an integer (`Number.isInteger`); returns `args[0] % 2 === 0` — negatives allowed (`(even? -4)` → `#t`) | `builtin: even? expects 1 argument, got <n>`; `builtin: even? expects an integer, got <format(v)>` |
| `odd?` | exactly 1 | integer; returns `args[0] % 2 !== 0` (`(odd? -3)` → `#t`) | `builtin: odd? expects 1 argument, got <n>`; `builtin: odd? expects an integer, got <format(v)>` |
| `zero?` | exactly 1 | number; returns `args[0] === 0` | `builtin: zero? expects 1 argument, got <n>`; `builtin: zero? expects a number, got <format(v)>` |
| `positive?` | exactly 1 | number; returns `args[0] > 0` (`(positive? 0)` → `#f`) | `builtin: positive? expects 1 argument, got <n>`; `builtin: positive? expects a number, got <format(v)>` |
| `negative?` | exactly 1 | number; returns `args[0] < 0` (`(negative? 0)` → `#f`) | `builtin: negative? expects 1 argument, got <n>`; `builtin: negative? expects a number, got <format(v)>` |

**Check order (pinned, every entry):** arity → type → domain (where the builtin has one) → operation. So `(sqrt "x")` reports the type error (not a domain error), `(expt "a" "b")` reports `got a` (a first), and `(floor)` reports the arity error before any type check.

**Reference implementation (appended to `BUILTIN_TABLE`; named consts follow the `carFn`/`vectorRefFn` precedent — existing entries byte-identical):**

```js
function checkNumberB(name, v) { // builtin-phase number check (v0.12; the v0.1 checkNumber is eval-phase and stays untouched)
  if (typeof v !== 'number') throw new SxprError('builtin', `${name} expects a number, got ${format(v)}`);
}
function checkIntegerB(name, v) { // builtin-phase integer check (v0.12; the v0.11 checkVectorIndex is vector-scoped and stays untouched)
  if (!Number.isInteger(v)) throw new SxprError('builtin', `${name} expects an integer, got ${format(v)}`);
}

const floorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `floor expects 1 argument, got ${args.length}`);
  checkNumberB('floor', args[0]);
  return Math.floor(args[0]);
};
const ceilFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `ceil expects 1 argument, got ${args.length}`);
  checkNumberB('ceil', args[0]);
  return Math.ceil(args[0]);
};
const roundFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `round expects 1 argument, got ${args.length}`);
  checkNumberB('round', args[0]);
  return Math.round(args[0]);
};
const sqrtFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `sqrt expects 1 argument, got ${args.length}`);
  checkNumberB('sqrt', args[0]);
  if (args[0] < 0) throw new SxprError('builtin', `sqrt: domain error: ${format(args[0])}`);
  return Math.sqrt(args[0]);
};
const exptFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `expt expects 2 arguments, got ${args.length}`);
  checkNumberB('expt', args[0]); // a before b — pinned
  checkNumberB('expt', args[1]);
  return Math.pow(args[0], args[1]);
};
const evenFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `even? expects 1 argument, got ${args.length}`);
  checkIntegerB('even?', args[0]);
  return args[0] % 2 === 0;
};
const oddFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `odd? expects 1 argument, got ${args.length}`);
  checkIntegerB('odd?', args[0]);
  return args[0] % 2 !== 0;
};
const zeroFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `zero? expects 1 argument, got ${args.length}`);
  checkNumberB('zero?', args[0]);
  return args[0] === 0;
};
const positiveFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `positive? expects 1 argument, got ${args.length}`);
  checkNumberB('positive?', args[0]);
  return args[0] > 0;
};
const negativeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `negative? expects 1 argument, got ${args.length}`);
  checkNumberB('negative?', args[0]);
  return args[0] < 0;
};
```

**Pinned value rows (non-errors):** `(floor 3.7)` → `3`; `(floor -3.2)` → `-4`; `(floor 5)` → `5`; `(ceil 3.2)` → `4`; `(ceil -3.7)` → `-3`; `(round 3.5)` → `4`; `(round -3.5)` → `-3` (JS half-up-toward-+∞ — NOT `-4`); `(round 3.4)` → `3`; `(sqrt 9)` → `3`; `(sqrt 0)` → `0`; `(sqrt 2)` → `Math.sqrt(2)` (irrational — assert equality against `Math.sqrt(2)`, not a literal); `(expt 2 10)` → `1024`; `(expt 2 -1)` → `0.5`; `(expt 0 0)` → `1` (JS `Math.pow(0, 0)`); `(even? -4)` → `#t`; `(even? 0)` → `#t`; `(odd? -3)` → `#t`; `(odd? 0)` → `#f`; `(zero? 0)` → `#t`; `(positive? 0)` → `#f`; `(negative? 0)` → `#f`; `(positive? 3)` → `#t`; `(negative? -3)` → `#t`.

### v0.12.2 List stdlib extension — seven builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `append` | ≥0, variadic | every argument must be a list; returns the concatenated array; `(append)` → `()` | `builtin: append expects lists, got <format(v)>` (first offending argument; no arity error — the `list`/`str-append` precedent) |
| `take` | exactly 2 | `lst` must be a list; `n` must be a non-negative integer; returns the first `min(n, lst.length)` elements (`n > length` → whole list) | `builtin: take expects 2 arguments, got <n>`; `builtin: take expects a list, got <format(v)>`; `builtin: take expects an integer, got <format(v)>`; `builtin: take: count must be non-negative, got <format(n)>` |
| `drop` | exactly 2 | same checks; returns the elements after position `min(n, lst.length)` (`n > length` → `()`) | `builtin: drop expects 2 arguments, got <n>`; `builtin: drop expects a list, got <format(v)>`; `builtin: drop expects an integer, got <format(v)>`; `builtin: drop: count must be non-negative, got <format(n)>` |
| `range` | 1–3 | `(range stop)` / `(range start stop)` / `(range start stop step)`; all arguments integers; `step` 0 → error; start inclusive, stop exclusive, step may be negative | `builtin: range expects 1 to 3 arguments, got <n>`; `builtin: range expects integers, got <format(v)>` (first offender); `builtin: range: step must be non-zero` |
| `zip` | exactly 2 | both must be lists (`a` checked before `b`); returns a list of two-element lists, length = the shorter input | `builtin: zip expects 2 arguments, got <n>`; `builtin: zip expects lists, got <format(v)>` (first offender) |
| `member?` | exactly 2 | `lst` must be a list; `v` is any value; true iff some element is `deepEqual` to `v` | `builtin: member? expects 2 arguments, got <n>`; `builtin: member? expects a list, got <format(v)>` |
| `last` | exactly 1 | `lst` must be a list; empty → error; else the final element | `builtin: last expects 1 argument, got <n>`; `builtin: last expects a list, got <format(v)>`; `builtin: last: empty list` |

**Reference implementation (appended to `BUILTIN_TABLE`):**

```js
const appendFn = (args) => {
  for (const v of args) {
    if (!Array.isArray(v)) throw new SxprError('builtin', `append expects lists, got ${format(v)}`);
  }
  const out = [];
  for (const l of args) out.push(...l);
  return out;
};

function takeDrop(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [lst, n] = args;
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    if (!Number.isInteger(n)) throw new SxprError('builtin', `${name} expects an integer, got ${format(n)}`);
    if (n < 0) throw new SxprError('builtin', `${name}: count must be non-negative, got ${format(n)}`);
    return fn(lst, n);
  };
}
const takeFn = takeDrop('take', (lst, n) => lst.slice(0, n)); // JS slice clamps: n > length → whole list
const dropFn = takeDrop('drop', (lst, n) => lst.slice(n));    // n > length → []

const rangeFn = (args) => {
  if (args.length < 1 || args.length > 3) throw new SxprError('builtin', `range expects 1 to 3 arguments, got ${args.length}`);
  for (const v of args) {
    if (!Number.isInteger(v)) throw new SxprError('builtin', `range expects integers, got ${format(v)}`);
  }
  const start = args.length === 1 ? 0 : args[0];
  const stop = args.length === 1 ? args[0] : args[1];
  const step = args.length === 3 ? args[2] : 1;
  if (step === 0) throw new SxprError('builtin', 'range: step must be non-zero');
  const out = [];
  if (step > 0) { for (let i = start; i < stop; i += step) out.push(i); }
  else { for (let i = start; i > stop; i += step) out.push(i); }
  return out;
};

const zipFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `zip expects 2 arguments, got ${args.length}`);
  const [a, b] = args;
  if (!Array.isArray(a)) throw new SxprError('builtin', `zip expects lists, got ${format(a)}`);
  if (!Array.isArray(b)) throw new SxprError('builtin', `zip expects lists, got ${format(b)}`);
  const out = [];
  for (let i = 0, n = Math.min(a.length, b.length); i < n; i++) out.push([a[i], b[i]]);
  return out;
};

const memberQFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `member? expects 2 arguments, got ${args.length}`);
  const [lst, v] = args;
  if (!Array.isArray(lst)) throw new SxprError('builtin', `member? expects a list, got ${format(lst)}`);
  return lst.some((el) => deepEqual(el, v)); // the existing exported deepEqual (v0.6/v0.11) — untouched
};

const lastFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `last expects 1 argument, got ${args.length}`);
  const [lst] = args;
  if (!Array.isArray(lst)) throw new SxprError('builtin', `last expects a list, got ${format(lst)}`);
  if (lst.length === 0) throw new SxprError('builtin', 'last: empty list');
  return lst[lst.length - 1];
};
```

**Check order (pinned):** `append` validates every argument before any concatenation happens (the first offender is reported even when a later argument is also bad). `take`/`drop`: arity → receiver → integer → non-negative → slice (so `(take 5 "x")` reports the receiver error, not the count error). `range`: arity → all-integer (first offender) → step-zero → loop (so `(range 1.5 0 0)` reports `range expects integers, got 1.5`, not the step error). `zip`: arity → `a` → `b` (so `(zip 5 "x")` reports `got 5`). `member?`: arity → receiver (`v` is never type-checked). `last`: arity → receiver → empty — unlike `car`/`cdr`, `last` has **no zero-arg quirk** (`(last)` is a plain arity error), and `(last (vector 1))` → `builtin: last expects a list, got #(1)` (a Vector is not an Array).

**Pinned value rows (non-errors):** `(append)` → `()`; `(append (quote (1 2)) (quote (3 4)))` → `(1 2 3 4)`; `(append (quote (1)))` → `(1)`; `(append (quote (1)) (quote (2)) (quote (3)))` → `(1 2 3)`; `(take (quote (1 2)) 2)` → `(1 2)`; `(take (quote (1 2)) 0)` → `()`; `(take (quote (1 2)) 5)` → `(1 2)`; `(drop (quote (1 2 3)) 1)` → `(2 3)`; `(drop (quote (1 2)) 0)` → `(1 2)`; `(drop (quote (1 2)) 2)` → `()`; `(drop (quote (1 2)) 5)` → `()`; `(range 4)` → `(0 1 2 3)`; `(range 1 4)` → `(1 2 3)`; `(range 0 5 2)` → `(0 2 4)`; `(range 5 0 -1)` → `(5 4 3 2 1)`; `(range 3 3)` → `()`; `(zip (quote (a b)) (quote (1 2 3)))` → `((a 1) (b 2))`; `(zip (quote (1 2)) (quote (3 4)))` → `((1 3) (2 4))`; `(zip (quote ()) (quote (1)))` → `()`; `(zip (quote (1)) (quote ()))` → `()`; `(member? (quote (1 2)) 2)` → `#t`; `(member? (quote (1 2)) 5)` → `#f`; `(member? (quote ((1 2))) (quote (1 2)))` → `#t` (nested deepEqual); `(member? (quote ()) 1)` → `#f`; `(last (quote (1 2 3)))` → `3`; `(last (quote (7)))` → `7`.

### v0.12.3 `type-of` (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `type-of` | exactly 1 | returns a string naming the value's class (table below) | `builtin: type-of expects 1 argument, got <n>`; `builtin: type-of: unknown value: <format(v)>` |

| class string | matched by |
|---|---|
| `"symbol"` | `v instanceof Sym` |
| `"closure"` | `v instanceof Closure` |
| `"macro"` | `v instanceof Macro` |
| `"fiber"` | `v instanceof Fiber` |
| `"watcher"` | `v instanceof Watcher` |
| `"hashmap"` | `v instanceof HashMap` |
| `"vector"` | `v instanceof Vector` |
| `"number"` | `typeof v === 'number'` |
| `"string"` | `typeof v === 'string'` |
| `"boolean"` | `typeof v === 'boolean'` |
| `"list"` | `Array.isArray(v)` |
| `"builtin"` | `typeof v === 'function'` (the builtin table's own functions) |

**Check order (pinned):** the seven class-instance checks run **before** the JS `typeof` checks; then `number` → `string` → `boolean` → `list` → `builtin`; a value matching none throws `builtin: type-of: unknown value: <format(v)>`. All twelve checks are mutually exclusive (a primitive is never a class instance; an Array is never a number), so the order is immaterial to results but pinned for the reference code.

```js
const typeOfFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `type-of expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (v instanceof Sym) return 'symbol';
  if (v instanceof Closure) return 'closure';
  if (v instanceof Macro) return 'macro';
  if (v instanceof Fiber) return 'fiber';
  if (v instanceof Watcher) return 'watcher';
  if (v instanceof HashMap) return 'hashmap';
  if (v instanceof Vector) return 'vector';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'boolean';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'function') return 'builtin';
  throw new SxprError('builtin', `type-of: unknown value: ${format(v)}`);
};
```

**`type-of` is NOT the existing `typeName` helper.** `typeName` (used by `heap-dump`) stays byte-identical: it checks `typeof` first, knows neither `HashMap` nor `Vector`, and returns the string `'unknown'` instead of throwing. `type-of` is a new standalone const; widening `typeName` would change `heap-dump`'s output and break `test/heap.test.js`. The return value is a plain JS string — `(display (type-of 1))` prints `number` (strings render raw via `format`).

**Unknown-value rows (direct calls only — no source syntax produces these):** `env.get('type-of')([undefined])` → `builtin: type-of: unknown value: undefined`; `env.get('type-of')([null])` → `builtin: type-of: unknown value: null`; `env.get('type-of')([{}])` → `builtin: type-of: unknown value: [object Object]` (all three via `format`'s `String(v)` fallback).

### v0.12.4 Exact-errors table (every v0.12 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(floor)` | `builtin: floor expects 1 argument, got 0` |
| builtin | `(floor 1 2)` | `builtin: floor expects 1 argument, got 2` |
| builtin | `(floor "x")` | `builtin: floor expects a number, got x` |
| builtin | `(ceil)` | `builtin: ceil expects 1 argument, got 0` |
| builtin | `(ceil 1 2)` | `builtin: ceil expects 1 argument, got 2` |
| builtin | `(ceil "x")` | `builtin: ceil expects a number, got x` |
| builtin | `(round)` | `builtin: round expects 1 argument, got 0` |
| builtin | `(round 1 2)` | `builtin: round expects 1 argument, got 2` |
| builtin | `(round "x")` | `builtin: round expects a number, got x` |
| builtin | `(sqrt)` | `builtin: sqrt expects 1 argument, got 0` |
| builtin | `(sqrt 1 2)` | `builtin: sqrt expects 1 argument, got 2` |
| builtin | `(sqrt "x")` | `builtin: sqrt expects a number, got x` |
| builtin | `(sqrt -9)` | `builtin: sqrt: domain error: -9` |
| builtin | `(sqrt -0.5)` | `builtin: sqrt: domain error: -0.5` |
| builtin | `(expt 2)` | `builtin: expt expects 2 arguments, got 1` |
| builtin | `(expt 2 3 4)` | `builtin: expt expects 2 arguments, got 3` |
| builtin | `(expt "a" 2)` | `builtin: expt expects a number, got a` (a checked before b) |
| builtin | `(expt 2 "b")` | `builtin: expt expects a number, got b` |
| builtin | `(even?)` | `builtin: even? expects 1 argument, got 0` |
| builtin | `(even? 1 2)` | `builtin: even? expects 1 argument, got 2` |
| builtin | `(even? 1.5)` | `builtin: even? expects an integer, got 1.5` |
| builtin | `(even? "x")` | `builtin: even? expects an integer, got x` |
| builtin | `(odd?)` | `builtin: odd? expects 1 argument, got 0` |
| builtin | `(odd? 1 2)` | `builtin: odd? expects 1 argument, got 2` |
| builtin | `(odd? 1.5)` | `builtin: odd? expects an integer, got 1.5` |
| builtin | `(odd? "x")` | `builtin: odd? expects an integer, got x` |
| builtin | `(zero?)` | `builtin: zero? expects 1 argument, got 0` |
| builtin | `(zero? 1 2)` | `builtin: zero? expects 1 argument, got 2` |
| builtin | `(zero? "x")` | `builtin: zero? expects a number, got x` |
| builtin | `(positive?)` | `builtin: positive? expects 1 argument, got 0` |
| builtin | `(positive? 1 2)` | `builtin: positive? expects 1 argument, got 2` |
| builtin | `(positive? "x")` | `builtin: positive? expects a number, got x` |
| builtin | `(negative?)` | `builtin: negative? expects 1 argument, got 0` |
| builtin | `(negative? 1 2)` | `builtin: negative? expects 1 argument, got 2` |
| builtin | `(negative? "x")` | `builtin: negative? expects a number, got x` |
| builtin | `(append 1)` | `builtin: append expects lists, got 1` |
| builtin | `(append (quote (1)) 2)` | `builtin: append expects lists, got 2` (first offender = the second argument) |
| builtin | `(append (quote (1)) (quote (2)) "x")` | `builtin: append expects lists, got x` |
| builtin | `(take)` | `builtin: take expects 2 arguments, got 0` |
| builtin | `(take (quote (1)))` | `builtin: take expects 2 arguments, got 1` |
| builtin | `(take (quote (1)) 1 2)` | `builtin: take expects 2 arguments, got 3` |
| builtin | `(take 5 1)` | `builtin: take expects a list, got 5` |
| builtin | `(take (vector 1) 1)` | `builtin: take expects a list, got #(1)` |
| builtin | `(take (quote (1)) "x")` | `builtin: take expects an integer, got x` |
| builtin | `(take (quote (1)) 1.5)` | `builtin: take expects an integer, got 1.5` |
| builtin | `(take (quote (1)) -1)` | `builtin: take: count must be non-negative, got -1` |
| builtin | `(drop)` | `builtin: drop expects 2 arguments, got 0` |
| builtin | `(drop (quote (1)))` | `builtin: drop expects 2 arguments, got 1` |
| builtin | `(drop (quote (1)) 1 2)` | `builtin: drop expects 2 arguments, got 3` |
| builtin | `(drop 5 1)` | `builtin: drop expects a list, got 5` |
| builtin | `(drop (vector 1) 1)` | `builtin: drop expects a list, got #(1)` |
| builtin | `(drop (quote (1)) "x")` | `builtin: drop expects an integer, got x` |
| builtin | `(drop (quote (1)) 1.5)` | `builtin: drop expects an integer, got 1.5` |
| builtin | `(drop (quote (1)) -1)` | `builtin: drop: count must be non-negative, got -1` |
| builtin | `(range)` | `builtin: range expects 1 to 3 arguments, got 0` |
| builtin | `(range 1 2 3 4)` | `builtin: range expects 1 to 3 arguments, got 4` |
| builtin | `(range 1.5)` | `builtin: range expects integers, got 1.5` |
| builtin | `(range 1 "x")` | `builtin: range expects integers, got x` |
| builtin | `(range 1 2 "x")` | `builtin: range expects integers, got x` |
| builtin | `(range 1 4 0)` | `builtin: range: step must be non-zero` |
| builtin | `(range 1.5 0 0)` | `builtin: range expects integers, got 1.5` (the integer check precedes the step check) |
| builtin | `(zip)` | `builtin: zip expects 2 arguments, got 0` |
| builtin | `(zip (quote (1)))` | `builtin: zip expects 2 arguments, got 1` |
| builtin | `(zip (quote (1)) (quote (2)) 3)` | `builtin: zip expects 2 arguments, got 3` |
| builtin | `(zip 5 (quote (1)))` | `builtin: zip expects lists, got 5` |
| builtin | `(zip (quote (1)) 5)` | `builtin: zip expects lists, got 5` (a checked before b) |
| builtin | `(member?)` | `builtin: member? expects 2 arguments, got 0` |
| builtin | `(member? (quote (1)))` | `builtin: member? expects 2 arguments, got 1` |
| builtin | `(member? (quote (1)) 2 3)` | `builtin: member? expects 2 arguments, got 3` |
| builtin | `(member? 5 1)` | `builtin: member? expects a list, got 5` |
| builtin | `(last)` | `builtin: last expects 1 argument, got 0` (no car/cdr-style zero-arg quirk) |
| builtin | `(last (quote (1)) 2)` | `builtin: last expects 1 argument, got 2` |
| builtin | `(last 5)` | `builtin: last expects a list, got 5` |
| builtin | `(last (quote ()))` | `builtin: last: empty list` |
| builtin | `(last (vector 1))` | `builtin: last expects a list, got #(1)` |
| builtin | `(type-of)` | `builtin: type-of expects 1 argument, got 0` |
| builtin | `(type-of 1 2)` | `builtin: type-of expects 1 argument, got 2` |
| builtin | `env.get('type-of')([undefined])` | `builtin: type-of: unknown value: undefined` |
| builtin | `env.get('type-of')([null])` | `builtin: type-of: unknown value: null` |
| builtin | `env.get('type-of')([{}])` | `builtin: type-of: unknown value: [object Object]` |

(Non-errors: `(append)` → `()`; `(range 3 3)` → `()`; `(zip (quote ()) (quote (1)))` → `()`; `(round -3.5)` → `-3`; `(expt 0 0)` → `1`; `(expt 2 -1)` → `0.5`; `(even? -4)` → `#t`; `(odd? -3)` → `#t`; `(positive? 0)` → `#f`; `(negative? 0)` → `#f`; `(member? (quote ((1 2))) (quote (1 2)))` → `#t`; `(last (quote (7)))` → `7`; `(type-of car)` → `"builtin"`. `(append)` never errors — zero arguments is legal.)

### v0.12.5 `examples/v12.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the single `(define f (lambda (x) x))` form is silent, so the 33-line program yields exactly 32 stdout lines (one per `display`). File content (pinned):

```
; v12.sxpr — v0.12 feature tour (SPEC.md §v0.12)
; Run: node bin/sxpr.js examples/v12.sxpr
; Pinned expected stdout — exactly the 32 lines after this comment block:
; 3
; 4
; 4
; 3
; 1024
; #t
; #t
; #t
; #f
; #t
; (1 2 3 4)
; ()
; (1 2)
; (2 3)
; (0 1 2 3)
; (1 2 3)
; (5 4 3 2 1)
; ((a 1) (b 2))
; #t
; #f
; 3
; number
; string
; boolean
; boolean
; symbol
; list
; list
; vector
; builtin
; closure
; hashmap

(display (floor 3.7))
(display (ceil 3.2))
(display (round 3.5))
(display (sqrt 9))
(display (expt 2 10))
(display (even? 4))
(display (odd? 7))
(display (zero? 0))
(display (positive? -3))
(display (negative? -3))
(display (append (quote (1 2)) (quote (3 4))))
(display (append))
(display (take (quote (1 2)) 2))
(display (drop (quote (1 2 3)) 1))
(display (range 4))
(display (range 1 4))
(display (range 5 0 -1))
(display (zip (quote (a b)) (quote (1 2 3))))
(display (member? (quote (1 2)) 2))
(display (member? (quote (1 2)) 5))
(display (last (quote (1 2 3))))
(display (type-of 1))
(display (type-of "a"))
(display (type-of #t))
(display (type-of #f))
(display (type-of (quote a)))
(display (type-of (quote (1))))
(display (type-of (quote ())))
(display (type-of (vector 1)))
(display (type-of car))
(define f (lambda (x) x))
(display (type-of f))
(display (type-of (hash)))
```

`node bin/sxpr.js examples/v12.sxpr` must print exactly the 32 lines pinned above. Derivation notes: `(floor 3.7)` → `3`; `(ceil 3.2)` → `4`; `(round 3.5)` → `4` (JS `Math.round`); `(sqrt 9)` → `3`; `(expt 2 10)` → `1024`; `(even? 4)` → `#t`; `(odd? 7)` → `#t`; `(zero? 0)` → `#t`; `(positive? -3)` → `#f`; `(negative? -3)` → `#t`; `(append (quote (1 2)) (quote (3 4)))` → `(1 2 3 4)`; `(append)` → `()`; `(take (quote (1 2)) 2)` → `(1 2)`; `(drop (quote (1 2 3)) 1)` → `(2 3)`; `(range 4)` → `(0 1 2 3)`; `(range 1 4)` → `(1 2 3)`; `(range 5 0 -1)` → `(5 4 3 2 1)` (negative step); `(zip (quote (a b)) (quote (1 2 3)))` → `((a 1) (b 2))` (length = shorter input); `(member? (quote (1 2)) 2)` → `#t`; `(member? (quote (1 2)) 5)` → `#f`; `(last (quote (1 2 3)))` → `3`; the eleven `type-of` lines → `number`, `string`, `boolean`, `boolean`, `symbol`, `list`, `list`, `vector`, `builtin`, `closure`, `hashmap` (the `(define f …)` line is silent per §5, which is why 33 program lines produce 32 stdout lines).

### v0.12.6 v0.1–v0.11 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js`: the 73 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12; v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven); the eighteen v0.12 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `deepEqual` is consumed by `member?` but not modified).
- `test/heap.test.js`: `typeName` untouched (the new `type-of` is a separate const) → `heap-dump` output byte-identical.
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/error.test.js`: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v11 example captures.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`); `test/typeof.test.js` additionally imports the seven ast classes via `../src/ast.js` directly (the §v0.3 `Macro` / §v0.10 `HashMap` / §v0.11 `Vector` direct-import precedent) — no barrel change.

---

## v0.13 — string stdlib completion

**Scope.** v0.13 adds exactly one feature group — a **string stdlib extension** (eight builtins `string-reverse` / `string-trim` / `string-split` / `string-join` / `string-indexof` / `string-replace` / `symbol->string` / `string->number` beside the existing `str` / `str-append` / `str-ref` / `str-substr` / `str-upcase` / `str-downcase` / `strlen` / `number->string` / `string->symbol` / `parse-int`) — and nothing else. §1–§7 and §v0.2–§v0.12 remain in force verbatim; this section extends §3.10 (builtin table: 91 → 99 entries) and nothing else: no new value class, no new `format` case, no new error phase (every v0.13 error uses the existing `'builtin'` phase — the §v0.2.8 widening precedent is not needed), no new guard constant (every v0.13 builtin is a pure JS operation), and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.12.

**Files touched by v0.13** (every other path in the tree stays byte-identical to v0.12):

| path | change |
|---|---|
| `src/builtins.js` | modify — eight entries appended to `BUILTIN_TABLE` (91 → 99: `string-reverse`, `string-trim`, `string-split`, `string-join`, `string-indexof`, `string-replace`, `symbol->string`, `string->number`); the 91 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, `checkNumberB`, `checkIntegerB`, the v0.12 numeric named consts, the vector check helpers and named consts, the hash named consts, the handler named consts) byte-identical incl. v0.1's pinned quirks; **no import changes** — every symbol the eight entries need (`SxprError` from `./errors.js`; `format` and `Sym` from `./ast.js`) is already imported by the v0.12 file |
| `test/stringext.test.js` | create — table-driven string-reverse/string-trim/string-split/string-join/string-indexof/string-replace/symbol->string/string->number: value rows and every exact error string (§v0.13.2) via direct `env.get` calls, plus `runSource` rows (§v0.13.1) |
| `examples/v13.sxpr` | create — feature tour; header comment pins the 12-line expected stdout, line 5 blank (§v0.13.3) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.12 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the eight new names are auto-defined with no barrel or bin change (the §v0.12 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the eight names exists in `BUILTIN_TABLE`. The table's 91 keys are `+ - * / = < > <= >= not cons car cdr list null? display str strlen str-append str-ref str-substr str-upcase str-downcase length list-ref reverse map filter fold min max mod abs read-file write-file file-exists? parse-int sort error assoc string=? string<? string>? string<=? string>=? gensym number->string string->symbol set-car! set-cdr! watch-dir watch-events watch-close heap-dump mem-usage hash hash-set! hash-ref hash-has? hash-size hash->list for-each equal? vector vector-ref vector-set! vector-length vector->list list->vector vector? handler-push! handler-pop! handler-count floor ceil round sqrt expt even? odd? zero? positive? negative? append take drop range zip member? last type-of`; `string-reverse`/`string-trim`/`string-split`/`string-join`/`string-indexof`/`string-replace`/`symbol->string`/`string->number` are all distinct (note `string-reverse` ≠ `reverse` — the list builtin; `string-indexof` ≠ `str-ref`; `string-replace` ≠ `str-substr`; `symbol->string` ≠ `str`/`number->string`; `string->number` ≠ `parse-int`/`string->symbol`; `string-split`/`string-join` ≠ `str-append`). No rename is needed.

**Value rendering in v0.13 builtin errors.** Offending values render via `format(v)` — strings render RAW (no quotes): a non-string value `"x"` renders as `x`, never `"x"` — the §v0.11/§v0.12 precedent, NOT `renderArg` (the §v0.3.1 `render` helper is scoped by its own text to "only the seven new v0.3 builtins"). So `(string-reverse 5)` → `builtin: string-reverse expects a string, got 5` and `(symbol->string "abc")` → `builtin: symbol->string expects a symbol, got abc`.

**Arity template.** Every v0.13 builtin has fixed arity (1, 1, 2, 2, 2, 3, 1, 1) and uses the §v0.2 `strArity` builtin-phase template — `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` `` with phase `'builtin'` — via the existing helper (the `strlen`/`str-upcase` precedent; the v0.1 `checkArity` is phase `'eval'` and stays untouched). No v0.13 builtin is variadic and none pins a custom arity shape (contrast `range`'s §v0.12.2 template).

### v0.13.1 String stdlib extension — eight builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `string-reverse` | exactly 1 | `args[0]` must be a string; returns the **codepoint**-reversed string via `[...s].reverse().join('')` — surrogate pairs survive intact (`"a😀b"` → `"b😀a"`); `("abc")` → `"cba"`; `("")` → `""` | `builtin: string-reverse expects 1 argument, got <n>`; `builtin: string-reverse expects a string, got <format(v)>` |
| `string-trim` | exactly 1 | string; strips leading and trailing whitespace with JS `String.prototype.trim` semantics (spaces, tabs, newlines, CR, form feed, vertical tab); `("  hi  ")` → `"hi"`; `("   ")` → `""`; interior whitespace untouched | `builtin: string-trim expects 1 argument, got <n>`; `builtin: string-trim expects a string, got <format(v)>` |
| `string-split` | exactly 2 | `s` and `sep` must both be strings (`s` checked before `sep`); `sep` must be non-empty; returns the list of substrings per JS `String.prototype.split` semantics with empty segments preserved (`("a,,b" ",")` → `("a" "" "b")`; `("abc" ",")` → `("abc")`; `("" ",")` → `("")`) | `builtin: string-split expects 2 arguments, got <n>`; `builtin: string-split expects a string, got <format(v)>` (either position, same shape); `builtin: string-split: separator must be non-empty` |
| `string-join` | exactly 2 | `lst` must be a list; every element must be a string (first offending element reported); `sep` must be a string; returns `lst.join(sep)`; the empty list → `""` | `builtin: string-join expects 2 arguments, got <n>`; `builtin: string-join expects a list, got <format(v)>`; `builtin: string-join expects strings, got <format(v)>`; `builtin: string-join expects a string separator, got <format(v)>` |
| `string-indexof` | exactly 2 | `s` and `sub` must both be strings (`s` checked before `sub`); returns `s.indexOf(sub)` — `-1` when absent; an empty `sub` → `0` (JS semantics) | `builtin: string-indexof expects 2 arguments, got <n>`; `builtin: string-indexof expects a string, got <format(v)>` (either position, same shape) |
| `string-replace` | exactly 3 | `s`, `from`, `to` must all be strings (checked in order `s` → `from` → `to`); `from` must be non-empty; replaces **every** occurrence via `s.split(from).join(to)` — no regex escaping issues (`("a.b.c" "." "-")` → `"a-b-c"`); non-overlapping left-to-right (`("aaa" "aa" "b")` → `"ba"`); no match → `s` unchanged | `builtin: string-replace expects 3 arguments, got <n>`; `builtin: string-replace expects a string, got <format(v)>` (any position, same shape); `builtin: string-replace: search must be non-empty` |
| `symbol->string` | exactly 1 | `args[0]` must be a `Sym`; returns the symbol's name as a plain string — the exact inverse of §v0.8 `string->symbol`: `(symbol->string (string->symbol "abc"))` → `"abc"` | `builtin: symbol->string expects 1 argument, got <n>`; `builtin: symbol->string expects a symbol, got <format(v)>` |
| `string->number` | exactly 1 | `args[0]` must be a string; trims surrounding whitespace; empty-after-trim → error; otherwise JS `Number()` semantics (`"3.14"` → `3.14`, `"1e3"` → `1000`, `"0x10"` → `16`, `" 42 "` → `42`, `"Infinity"` → `Infinity`); non-numeric → error. Complements §v0.8 `parse-int` (integer-only, no `0x`/exponent support) with float/hex/exponent support | `builtin: string->number expects 1 argument, got <n>`; `builtin: string->number expects a string, got <format(v)>`; `builtin: string->number: not a number: <format(s)>` (the **original** argument rendered raw, not the trimmed form) |

**Check order (pinned, every entry):** arity → type (arguments left to right) → domain (non-empty separator/search; empty-after-trim) → operation. So `(string-split 5 5)` reports `got 5` for `s` (not `sep`), `(string-replace "a" "" 5)` reports `string-replace expects a string, got 5` (the `to` type check precedes the empty-search domain check), `(string-join (quote (a 1)) 5)` reports `expects strings, got 1` (the element check precedes the separator check), and `(string->number "")` reports the not-a-number error rather than parsing `Number("")` → `0`.

**Helper reuse (pinned).** The eight entries reuse the existing v0.2 module helpers wherever the message matches byte-for-byte — `strArity` (every arity check), `checkString` (every plain string check: `string-reverse`, `string-trim`, `string-split` both positions, `string-indexof` both positions, `string-replace` all three positions, `string->number`), `checkListArg(name, '', v)` (the `string-join` receiver) — and inline the remaining throws (the §v0.11 vector-entry precedent). No new shared validator is added: unlike v0.12's `checkNumberB` (needed because `checkNumber` is eval-phase), `checkString` is already `'builtin'`-phase, so a `checkStringB` twin would be dead weight.

**Reference implementation (appended to `BUILTIN_TABLE`; named consts follow the `carFn`/`vectorRefFn`/`floorFn` precedent — existing entries byte-identical):**

```js
const stringReverseFn = (args) => {
  strArity('string-reverse', args, 1);
  checkString('string-reverse', args[0]);
  return [...args[0]].reverse().join(''); // codepoint reversal — surrogate pairs survive
};

const stringTrimFn = (args) => {
  strArity('string-trim', args, 1);
  checkString('string-trim', args[0]);
  return args[0].trim(); // JS trim: spaces, tabs, newlines, CR, form feed, vertical tab
};

const stringSplitFn = (args) => {
  strArity('string-split', args, 2);
  const [s, sep] = args;
  checkString('string-split', s); // s before sep — pinned
  checkString('string-split', sep);
  if (sep === '') throw new SxprError('builtin', 'string-split: separator must be non-empty');
  return s.split(sep); // JS split: empty segments preserved
};

const stringJoinFn = (args) => {
  strArity('string-join', args, 2);
  const [lst, sep] = args;
  checkListArg('string-join', '', lst); // `string-join expects a list, got <format(v)>` — the v0.2 helper, exact match
  for (const el of lst) {
    if (typeof el !== 'string') throw new SxprError('builtin', `string-join expects strings, got ${format(el)}`); // first offending element
  }
  if (typeof sep !== 'string') throw new SxprError('builtin', `string-join expects a string separator, got ${format(sep)}`);
  return lst.join(sep); // [] → ''
};

const stringIndexofFn = (args) => {
  strArity('string-indexof', args, 2);
  const [s, sub] = args;
  checkString('string-indexof', s); // s before sub — pinned
  checkString('string-indexof', sub);
  return s.indexOf(sub); // '' → 0 (JS semantics); -1 when absent
};

const stringReplaceFn = (args) => {
  strArity('string-replace', args, 3);
  const [s, from, to] = args;
  checkString('string-replace', s); // order s → from → to — pinned
  checkString('string-replace', from);
  checkString('string-replace', to);
  if (from === '') throw new SxprError('builtin', 'string-replace: search must be non-empty');
  return s.split(from).join(to); // every occurrence; no regex escaping issues
};

const symbolToStringFn = (args) => {
  strArity('symbol->string', args, 1);
  const [v] = args;
  if (!(v instanceof Sym)) throw new SxprError('builtin', `symbol->string expects a symbol, got ${format(v)}`);
  return v.name; // exact inverse of v0.8 string->symbol
};

const stringToNumberFn = (args) => {
  strArity('string->number', args, 1);
  const [s] = args;
  checkString('string->number', s);
  const t = s.trim();
  if (t === '') throw new SxprError('builtin', `string->number: not a number: ${format(s)}`); // message embeds the ORIGINAL value, raw
  const n = Number(t);
  if (Number.isNaN(n)) throw new SxprError('builtin', `string->number: not a number: ${format(s)}`);
  return n; // "3.14" → 3.14; "1e3" → 1000; "0x10" → 16; " 42 " → 42; "Infinity" → Infinity
};
```

**Pinned value rows (non-errors):** `(string-reverse "abc")` → `"cba"`; `(string-reverse "")` → `""`; `(string-reverse "a😀b")` → `"b😀a"` (surrogate pair survives as one codepoint); `(string-trim "  hi  ")` → `"hi"`; `(string-trim "hi")` → `"hi"` (already trimmed); `(string-trim "\t\n hi \r\n")` → `"hi"`; `(string-trim "")` → `""`; `(string-trim "   ")` → `""` (all-whitespace → empty); `(string-split "a,b,c" ",")` → `("a" "b" "c")`; `(string-split "a,,b" ",")` → `("a" "" "b")` (empty segments preserved); `(string-split "abc" ",")` → `("abc")` (no match → single-element list); `(string-split "" ",")` → `("")` (JS `"".split(",")` → `[""]`); `(string-split "a--b--c" "--")` → `("a" "b" "c")` (multi-char separator); `(string-join (quote (a b c)) "-")` → `"a-b-c"`; `(string-join (quote ()) "-")` → `""`; `(string-join (quote (a)) "-")` → `"a"` (single element); `(string-join (quote ("a b" "c d")) ", ")` → `"a b, c d"`; `(string-indexof "hello" "ll")` → `2`; `(string-indexof "hello" "z")` → `-1`; `(string-indexof "hello" "")` → `0`; `(string-indexof "hello" "hello")` → `0`; `(string-indexof "aaa" "aa")` → `0` (first occurrence); `(string-replace "a-b-c" "-" "+")` → `"a+b+c"`; `(string-replace "a.b.c" "." "-")` → `"a-b-c"` (literal dot — split/join, not regex); `(string-replace "aaa" "aa" "b")` → `"ba"` (non-overlapping left-to-right per `split`/`join`); `(string-replace "abc" "x" "y")` → `"abc"` (no match → unchanged); `(string-replace "a--" "-" "")` → `"a"` (empty replacement); `(symbol->string (quote foo))` → `"foo"`; `(symbol->string (string->symbol "abc"))` → `"abc"` (round-trip); `(string->number "3.14")` → `3.14`; `(string->number "1e3")` → `1000`; `(string->number "0x10")` → `16`; `(string->number " 42 ")` → `42`; `(string->number "+5")` → `5`; `(string->number "-7")` → `-7`; `(string->number "1.5e-3")` → `0.0015`; `(string->number "Infinity")` → `Infinity` (JS `Number` accepts it; `format` renders `Infinity`).

### v0.13.2 Exact-errors table (every v0.13 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(string-reverse)` | `builtin: string-reverse expects 1 argument, got 0` |
| builtin | `(string-reverse "a" "b")` | `builtin: string-reverse expects 1 argument, got 2` |
| builtin | `(string-reverse 5)` | `builtin: string-reverse expects a string, got 5` |
| builtin | `(string-reverse (quote foo))` | `builtin: string-reverse expects a string, got foo` |
| builtin | `(string-trim)` | `builtin: string-trim expects 1 argument, got 0` |
| builtin | `(string-trim "a" "b")` | `builtin: string-trim expects 1 argument, got 2` |
| builtin | `(string-trim 5)` | `builtin: string-trim expects a string, got 5` |
| builtin | `(string-trim (vector "a"))` | `builtin: string-trim expects a string, got #(a)` |
| builtin | `(string-split)` | `builtin: string-split expects 2 arguments, got 0` |
| builtin | `(string-split "a")` | `builtin: string-split expects 2 arguments, got 1` |
| builtin | `(string-split "a" "," "x")` | `builtin: string-split expects 2 arguments, got 3` |
| builtin | `(string-split 5 ",")` | `builtin: string-split expects a string, got 5` (s checked before sep) |
| builtin | `(string-split "a" 5)` | `builtin: string-split expects a string, got 5` |
| builtin | `(string-split "a" "")` | `builtin: string-split: separator must be non-empty` |
| builtin | `(string-join)` | `builtin: string-join expects 2 arguments, got 0` |
| builtin | `(string-join (quote (a)))` | `builtin: string-join expects 2 arguments, got 1` |
| builtin | `(string-join (quote (a)) "-" "x")` | `builtin: string-join expects 2 arguments, got 3` |
| builtin | `(string-join 5 "-")` | `builtin: string-join expects a list, got 5` |
| builtin | `(string-join (vector "a") "-")` | `builtin: string-join expects a list, got #(a)` (a Vector is not an Array — the §v0.12 `(take (vector 1) 1)` precedent) |
| builtin | `(string-join (quote (a 1)) "-")` | `builtin: string-join expects strings, got 1` (first offending element) |
| builtin | `(string-join (quote (a b)) 5)` | `builtin: string-join expects a string separator, got 5` |
| builtin | `(string-join (quote (a 1)) 5)` | `builtin: string-join expects strings, got 1` (the element check precedes the separator check) |
| builtin | `(string-join (quote ()) 5)` | `builtin: string-join expects a string separator, got 5` (the element check passes vacuously; the separator check still runs) |
| builtin | `(string-indexof)` | `builtin: string-indexof expects 2 arguments, got 0` |
| builtin | `(string-indexof "a")` | `builtin: string-indexof expects 2 arguments, got 1` |
| builtin | `(string-indexof "a" "b" "c")` | `builtin: string-indexof expects 2 arguments, got 3` |
| builtin | `(string-indexof 5 "a")` | `builtin: string-indexof expects a string, got 5` (s checked before sub) |
| builtin | `(string-indexof "a" 5)` | `builtin: string-indexof expects a string, got 5` |
| builtin | `(string-replace)` | `builtin: string-replace expects 3 arguments, got 0` |
| builtin | `(string-replace "a" "-")` | `builtin: string-replace expects 3 arguments, got 2` |
| builtin | `(string-replace "a" "-" "+" "x")` | `builtin: string-replace expects 3 arguments, got 4` |
| builtin | `(string-replace 5 "-" "+")` | `builtin: string-replace expects a string, got 5` (s first) |
| builtin | `(string-replace "a" 5 "+")` | `builtin: string-replace expects a string, got 5` (from second) |
| builtin | `(string-replace "a" "-" 5)` | `builtin: string-replace expects a string, got 5` (to third) |
| builtin | `(string-replace "a" "" "+")` | `builtin: string-replace: search must be non-empty` |
| builtin | `(symbol->string)` | `builtin: symbol->string expects 1 argument, got 0` |
| builtin | `(symbol->string (quote a) (quote b))` | `builtin: symbol->string expects 1 argument, got 2` |
| builtin | `(symbol->string "abc")` | `builtin: symbol->string expects a symbol, got abc` (a string renders raw) |
| builtin | `(symbol->string 5)` | `builtin: symbol->string expects a symbol, got 5` |
| builtin | `(string->number)` | `builtin: string->number expects 1 argument, got 0` |
| builtin | `(string->number "1" "2")` | `builtin: string->number expects 1 argument, got 2` |
| builtin | `(string->number 5)` | `builtin: string->number expects a string, got 5` |
| builtin | `(string->number "")` | `builtin: string->number: not a number: ` (empty value after the colon) |
| builtin | `(string->number "   ")` | `builtin: string->number: not a number:    ` (the raw three-space value follows the colon — four spaces total) |
| builtin | `(string->number "abc")` | `builtin: string->number: not a number: abc` |
| builtin | `(string->number "12abc")` | `builtin: string->number: not a number: 12abc` |
| builtin | `(string->number " abc ")` | `builtin: string->number: not a number:  abc ` (the ORIGINAL value renders raw, not the trimmed `abc`) |

(Non-errors: `(string-reverse "")` → `""`; `(string-trim "   ")` → `""`; `(string-split "" ",")` → `("")`; `(string-join (quote ()) "-")` → `""`; `(string-indexof "hello" "")` → `0`; `(string-replace "abc" "x" "y")` → `"abc"`; `(string->number " 42 ")` → `42`. None of these errors — empty inputs are legal except where the table pins a domain error.)

### v0.13.3 `examples/v13.sxpr` — feature tour with pinned stdout

Every value-producing form is wrapped in `(display …)` so the §5 echo rule adds nothing; the 12-line program yields exactly 12 stdout lines (one per `display`), line 5 blank (the `display` of `""` from `(string-join (quote ()) "-")` writes just the newline). File content (pinned):

```
; v13.sxpr — v0.13 feature tour (SPEC.md §v0.13)
; Run: node bin/sxpr.js examples/v13.sxpr
; Pinned expected stdout — exactly the 12 lines after this comment block:
; cba
; hi
; (a b c)
; a-b-c
;
; 2
; -1
; a+b+c
; foo
; 3.14
; 1000
; 42

(display (string-reverse "abc"))
(display (string-trim "  hi  "))
(display (string-split "a,b,c" ","))
(display (string-join (quote (a b c)) "-"))
(display (string-join (quote ()) "-"))
(display (string-indexof "hello" "ll"))
(display (string-indexof "hello" "z"))
(display (string-replace "a-b-c" "-" "+"))
(display (symbol->string (quote foo)))
(display (string->number "3.14"))
(display (string->number "1e3"))
(display (string->number (number->string 42)))
```

`node bin/sxpr.js examples/v13.sxpr` must print exactly the 12 lines pinned above. Derivation notes: `(string-reverse "abc")` → `cba`; `(string-trim "  hi  ")` → `hi`; `(string-split "a,b,c" ",")` → `["a","b","c"]`, and `format` renders a list of strings with each element raw → `(a b c)` (the §3 `format` array rule — no quotes inside the list); `(string-join (quote (a b c)) "-")` → `a-b-c`; `(string-join (quote ()) "-")` → `""` → `display` writes an empty line (line 5); `(string-indexof "hello" "ll")` → `2`; `(string-indexof "hello" "z")` → `-1`; `(string-replace "a-b-c" "-" "+")` → `a+b+c`; `(symbol->string (quote foo))` → `foo` (strings render raw); `(string->number "3.14")` → `3.14`; `(string->number "1e3")` → `1000` (`format(1000)` → `1000`); `(string->number (number->string 42))` → `42` (the v0.8 `number->string` → v0.13 `string->number` round-trip).

### v0.13.4 v0.1–v0.12 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js`: the 91 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen); the eight v0.13 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `strArity`, `checkString` and `checkListArg` are called by the new entries but not modified).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the eight new names join the sorted listing exactly as `installGlobals` defines them; the test pins `typeName`'s strings, not the full listing — the §v0.12 precedent).
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/error.test.js`: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v12 example captures.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new test imports (`runSource`, `SxprError`, `installGlobals`, `Sym`); `Vector` is consumed by `test/stringext.test.js` via `../src/ast.js` directly (the §v0.11 `Vector` / §v0.12 `test/typeof.test.js` direct-import precedent) — no barrel change.

---

## v0.14 — predicate set and higher-order predicates

**Scope.** v0.14 adds exactly two feature groups — a **predicate set** (eleven builtins `number?` / `string?` / `boolean?` / `symbol?` / `list?` / `closure?` / `macro?` / `hash?` / `fiber?` / `watcher?` / `procedure?` completing the type family beside the existing `null?` / `vector?` and the §v0.12 `type-of`) and **four higher-order predicates** (`exists?` / `all?` / `find` / `count` beside the existing `map` / `filter` / `fold`) — and nothing else. §1–§7 and §v0.2–§v0.13 remain in force verbatim; this section extends §3.10 (builtin table: 99 → 114 entries) and nothing else: no new value class, no new `format` case, no new error phase (every v0.14 error uses the existing `'builtin'` phase — the §v0.2.8 widening precedent is not needed), no new guard constant (every v0.14 builtin is a pure JS operation), and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.13.

**Files touched by v0.14** (every other path in the tree stays byte-identical to v0.13):

| path | change |
|---|---|
| `src/builtins.js` | modify — fifteen entries appended to `BUILTIN_TABLE` (99 → 114: `number?`, `string?`, `boolean?`, `symbol?`, `list?`, `closure?`, `macro?`, `hash?`, `fiber?`, `watcher?`, `procedure?`, `exists?`, `all?`, `find`, `count`); the 99 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, `checkNumberB`, `checkIntegerB`, `typeOfFn`, the v0.12 numeric named consts, the v0.12 list named consts, the v0.13 string named consts, the vector check helpers and named consts, the hash named consts, the handler named consts) byte-identical incl. v0.1's pinned quirks; the only new module helpers are `predicateQ`, `checkCallableB` and `higherOrder` (§v0.14.1/§v0.14.2 reference code); **no import changes** — every class the predicates need (`Sym`, `Closure`, `Macro`, `Fiber`, `Watcher`, `HashMap`, `Vector`) is already imported from `./ast.js`, and `apply` (consumed by the four higher-order builtins through `map`'s closure-application path) is already imported from `./eval.js` |
| `test/predicates.test.js` | create — all eleven predicates: true AND false rows for each via direct construction (`new Sym`/`Closure`/`Macro`/`Fiber`/`Watcher`/`HashMap`/`Vector`, builtin functions via `env.get`) and via `runSource` where syntax allows; the Vector-is-not-a-list row; the Macro-is-not-a-procedure row; arity errors for all eleven; an `equal?` non-regression block (§v0.14.1) |
| `test/higher.test.js` | create — `exists?`/`all?`/`find`/`count`: hit, miss and empty-list rows for each; short-circuit proofs for `exists?`, `all?` and `find`; f-throws propagation when unshort-circuited; builtin-f rows (`count car` over a list of pairs); Closure-f rows; f-before-lst check-order rows; arity errors for all four (§v0.14.2) |
| `examples/v14.sxpr` | create — feature tour; header comment pins the 20-line expected stdout (§v0.14.4) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.13 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the fifteen new names are auto-defined with no barrel or bin change (the §v0.13 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the fifteen names exists in `BUILTIN_TABLE`. The table's 99 keys are `+ - * / = < > <= >= not cons car cdr list null? display str strlen str-append str-ref str-substr str-upcase str-downcase length list-ref reverse map filter fold min max mod abs read-file write-file file-exists? parse-int sort error assoc string=? string<? string>? string<=? string>=? gensym number->string string->symbol set-car! set-cdr! watch-dir watch-events watch-close heap-dump mem-usage hash hash-set! hash-ref hash-has? hash-size hash->list for-each equal? vector vector-ref vector-set! vector-length vector->list list->vector vector? handler-push! handler-pop! handler-count floor ceil round sqrt expt even? odd? zero? positive? negative? append take drop range zip member? last type-of string-reverse string-trim string-split string-join string-indexof string-replace symbol->string string->number`; `number?`/`string?`/`boolean?`/`symbol?`/`list?`/`closure?`/`macro?`/`hash?`/`fiber?`/`watcher?`/`procedure?`/`exists?`/`all?`/`find`/`count` are all distinct (note `number?` ≠ `number->string`, `string?` ≠ `string=?`/`string->symbol`/`str`, `symbol?` ≠ `symbol->string`, `list?` ≠ `list`/`list-ref`/`list->vector`, `hash?` ≠ `hash`/`hash-has?`, `watcher?` ≠ `watch-dir`/`file-exists?`, `procedure?` ≠ `handler-push!`, `exists?` ≠ `file-exists?`, `count` ≠ `handler-count`/`hash-size`, `find` ≠ `filter`, `all?` ≠ `equal?`/`null?`). No rename is needed.

**Value rendering in v0.14 builtin errors.** Offending values render via `format(v)` — strings render RAW (no quotes): `5` renders as `5`, `"a"` as `a`, `(quote (1))` as `(1)`, `(vector 1)` as `#(1)`, `(hash)` as `#<hashmap 0>`, a macro as `#<macro m>`, a fiber as `#<fiber new>`, a builtin as `#<builtin>` — the §v0.11–§v0.13 precedent, NOT `renderArg`. So `(exists? 5 (quote (1)))` → `builtin: exists? expects a function, got 5` and `(all? car 5)` → `builtin: all? expects a list, got 5`.

**Arity template.** The eleven predicates have arity exactly 1; the four higher-order builtins have arity exactly 2. Every v0.14 arity error uses the §v0.2 builtin-phase template `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` `` with phase `'builtin'` — produced by the new `predicateQ`/`higherOrder` factories (the §v0.12 `checkNumberB` precedent: a new standalone helper because the shared `checkArity` is `'eval'`-phase; the inlined text is byte-identical to what `strArity`/`listArity` produce for n=1/n=2). No v0.14 builtin is variadic and none pins a custom arity shape (contrast `range`'s §v0.12.2 template).

### v0.14.1 Predicate set — eleven builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `number?` | exactly 1 | `typeof v === 'number'` — the §v0.12 `type-of` `"number"` row | `builtin: number? expects 1 argument, got <n>` |
| `string?` | exactly 1 | `typeof v === 'string'` — the `type-of` `"string"` row | `builtin: string? expects 1 argument, got <n>` |
| `boolean?` | exactly 1 | `v === true \|\| v === false` — the `type-of` `"boolean"` row; `0` and `""` are NOT booleans | `builtin: boolean? expects 1 argument, got <n>` |
| `symbol?` | exactly 1 | `v instanceof Sym` — the `type-of` `"symbol"` row | `builtin: symbol? expects 1 argument, got <n>` |
| `list?` | exactly 1 | `Array.isArray(v)` — the `type-of` `"list"` row; a `Vector` is NOT a list (`Array.isArray(new Vector([1]))` is `false`) | `builtin: list? expects 1 argument, got <n>` |
| `closure?` | exactly 1 | `v instanceof Closure` — the `type-of` `"closure"` row; a builtin function is NOT a closure | `builtin: closure? expects 1 argument, got <n>` |
| `macro?` | exactly 1 | `v instanceof Macro` — the `type-of` `"macro"` row | `builtin: macro? expects 1 argument, got <n>` |
| `hash?` | exactly 1 | `v instanceof HashMap` — the `type-of` `"hashmap"` row | `builtin: hash? expects 1 argument, got <n>` |
| `fiber?` | exactly 1 | `v instanceof Fiber` — the `type-of` `"fiber"` row | `builtin: fiber? expects 1 argument, got <n>` |
| `watcher?` | exactly 1 | `v instanceof Watcher` — the `type-of` `"watcher"` row | `builtin: watcher? expects 1 argument, got <n>` |
| `procedure?` | exactly 1 | `typeof v === 'function' \|\| v instanceof Closure` — the §v0.11 `handler-push!` callable contract verbatim: a Closure or a builtin function is a procedure; a `Macro` instance is NOT (the `handler-push!` precedent `got #<macro sq>`); `Vector`/`Fiber`/`Watcher`/`HashMap` instances are class instances, not functions | `builtin: procedure? expects 1 argument, got <n>` |

**Semantics are the §v0.12 `type-of` mapping, decomposed.** Each predicate's true-set is exactly the match-set of the corresponding `type-of` class row (the table above names the row per name); `procedure?` is the one addition beyond the twelve `type-of` rows and matches the §v0.11 `handler-push!` callability contract instead (`typeof v === 'function' || v instanceof Closure` — the union of the `type-of` `"builtin"` and `"closure"` rows). No new semantics: every check is a direct `instanceof`/`typeof` expression, and `typeOfFn` itself stays byte-identical (a shared `predicateQ` factory keyed off the same expressions replaces calling `typeOfFn`, which would throw on unknown values instead of returning `#f`).

**Check order (pinned, every entry):** arity → test. The predicates have no type-check step (any value is a valid argument), so `(number?)` reports the arity error and `(number? "a")` returns `#f` without erroring.

**Reference implementation (appended to `BUILTIN_TABLE`; the `listOp`/`vectorQFn` factory precedent — existing entries byte-identical):**

```js
// v0.14 — shared predicate factory (the listOp shape; builtin-phase arity throw like every v0.12/v0.13 helper)
function predicateQ(name, test) {
  return (args) => {
    if (args.length !== 1) throw new SxprError('builtin', `${name} expects 1 argument, got ${args.length}`);
    return test(args[0]);
  };
}
const numberQFn = predicateQ('number?', (v) => typeof v === 'number');
const stringQFn = predicateQ('string?', (v) => typeof v === 'string');
const booleanQFn = predicateQ('boolean?', (v) => v === true || v === false);
const symbolQFn = predicateQ('symbol?', (v) => v instanceof Sym);
const listQFn = predicateQ('list?', (v) => Array.isArray(v)); // a Vector is NOT a list
const closureQFn = predicateQ('closure?', (v) => v instanceof Closure);
const macroQFn = predicateQ('macro?', (v) => v instanceof Macro);
const hashQFn = predicateQ('hash?', (v) => v instanceof HashMap);
const fiberQFn = predicateQ('fiber?', (v) => v instanceof Fiber);
const watcherQFn = predicateQ('watcher?', (v) => v instanceof Watcher);
const procedureQFn = predicateQ('procedure?', (v) => typeof v === 'function' || v instanceof Closure); // the v0.11 handler-push! contract — a Macro is NOT a procedure
```

**Pinned value rows (non-errors, direct construction unless noted):** `number?`: `env.get('number?')([1])` → `#t`; `([1.5])` → `#t`; `(["a"])` → `#f`; `([true])` → `#f`; `([new Sym('x')])` → `#f`; `([[]])` → `#f`; `([new Vector([1])])` → `#f`; `([env.get('car')])` → `#f`. `string?`: `(["a"])` → `#t`; `([""])` → `#t`; `([1])` → `#f`; `([new Sym('x')])` → `#f`. `boolean?`: `([true])` → `#t`; `([false])` → `#t`; `([0])` → `#f`; `([1])` → `#f`; `([""])` → `#f`; `([new Sym('x')])` → `#f`. `symbol?`: `([new Sym('x')])` → `#t`; `(["x"])` → `#f`; `([1])` → `#f`. `list?`: `([[]])` → `#t`; `([[1, 2]])` → `#t`; `([new Vector([1])])` → `#f` (the Vector-is-not-a-list row); `([5])` → `#f`; `([new HashMap()])` → `#f`. `closure?`: `([new Closure(['x'], [], env)])` → `#t`; `([env.get('car')])` → `#f`; `([new Macro('m', ['x'], [], env)])` → `#f`; `([new Vector([1])])` → `#f`. `macro?`: `([new Macro('m', ['x'], [], env)])` → `#t`; `([new Closure(['x'], [], env)])` → `#f`; `([env.get('car')])` → `#f`. `hash?`: `([new HashMap()])` → `#t`; `([new Vector([1])])` → `#f`; `([new Sym('x')])` → `#f`. `fiber?`: `([new Fiber([], env, null)])` → `#t`; `([new Watcher('p', null)])` → `#f`; `([new HashMap()])` → `#f`. `watcher?`: `([new Watcher('p', null)])` → `#t`; `([new Fiber([], env, null)])` → `#f`; `([new HashMap()])` → `#f`. `procedure?`: `([env.get('car')])` → `#t`; `([env.get('display')])` → `#t`; `([new Closure(['x'], [], env)])` → `#t`; `([new Macro('m', ['x'], [], env)])` → `#f` (the Macro-is-not-a-procedure row); `([new Vector([1])])` → `#f`; `([new Fiber([], env, null)])` → `#f`; `([new Watcher('p', null)])` → `#f`; `([new HashMap()])` → `#f`; `([1])` → `#f`; `(["a"])` → `#f`; `([true])` → `#f`; `([new Sym('x')])` → `#f`; `([[]])` → `#f`.

**Pinned runSource rows (where syntax allows):** `(number? 1)` → `#t`; `(number? "a")` → `#f`; `(string? "a")` → `#t`; `(string? 1)` → `#f`; `(boolean? #t)` → `#t`; `(boolean? #f)` → `#t`; `(boolean? 1)` → `#f`; `(symbol? (quote a))` → `#t`; `(symbol? "a")` → `#f`; `(list? (quote (1)))` → `#t`; `(list? (quote ()))` → `#t`; `(list? (vector 1))` → `#f`; `(closure? car)` → `#f`; `(define f (lambda (x) x))` + `(closure? f)` → `#t`; `(macro m (x) (quote x))` + `(macro? m)` → `#t`; `(macro? car)` → `#f`; `(hash? (hash))` → `#t`; `(hash? (vector 1))` → `#f`; `(define fb (fiber 1))` + `(fiber? fb)` → `#t`; `(fiber? (hash))` → `#f`; `(watcher? (hash))` → `#f`; `(procedure? car)` → `#t`; `(define f (lambda (x) x))` + `(procedure? f)` → `#t`; `(macro m (x) (quote x))` + `(procedure? m)` → `#f`; `(procedure? (quote a))` → `#f`; `(procedure? (vector 1))` → `#f`. (`watcher?` gets no positive `runSource` row — `watch-dir` needs a real filesystem path; the §v0.12 `test/typeof.test.js` precedent covers watchers via direct construction only.)

### v0.14.2 Higher-order predicates — four builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `exists?` | exactly 2 | `f` must be callable, `lst` must be a list; returns `#t` iff some element satisfies `f`; **short-circuits** on the first satisfying element; empty list → `#f` | `builtin: exists? expects 2 arguments, got <n>`; `builtin: exists? expects a function, got <format(v)>`; `builtin: exists? expects a list, got <format(v)>` |
| `all?` | exactly 2 | same checks; returns `#t` iff every element satisfies `f`; **short-circuits** on the first falsy element; empty list → `#t` (vacuous truth) | `builtin: all? expects 2 arguments, got <n>`; `builtin: all? expects a function, got <format(v)>`; `builtin: all? expects a list, got <format(v)>` |
| `find` | exactly 2 | same checks; returns the **first** element for which `f` returns true — the element itself, by identity — else `#f`; short-circuits on the first satisfying element; empty list → `#f` | `builtin: find expects 2 arguments, got <n>`; `builtin: find expects a function, got <format(v)>`; `builtin: find expects a list, got <format(v)>` |
| `count` | exactly 2 | same checks; returns the number of elements for which `f` returns true (a JS number; `f` runs on **every** element — no short-circuit); empty list → `0` | `builtin: count expects 2 arguments, got <n>`; `builtin: count expects a function, got <format(v)>`; `builtin: count expects a list, got <format(v)>` |

**Callability of `f` (pinned).** `f` must satisfy the §v0.11 `handler-push!` contract verbatim — `typeof f === 'function' || f instanceof Closure` — so a Closure or a builtin function is accepted and a `Macro`/`Vector`/`Fiber`/`Watcher`/`HashMap` instance or any primitive is rejected. This is deliberately `handler-push!`'s contract, NOT `checkFunction`'s (the `map`/`filter`/`fold` helper also accepts any object with `Array.isArray(v.params)` and its message reads `expects a function as its first argument`; the v0.14 builtins pin `handler-push!`'s contract and its `expects a function, got <v>` message shape via the new `checkCallableB` helper).

**`f` application path (pinned).** `f` is invoked on each element through `apply(f, [x])` — the exact call path `map` uses (`args[1].map((x) => apply(args[0], [x]))`) — and the result is tested with `filter`'s truthiness rule verbatim: an element **satisfies** `f` iff `apply(f, [x]) !== false` (only the literal `#f` is falsy; `0`, `""` and `()` are truthy). If `f` throws, the error propagates unchanged (no `try` wrapper).

**Check order (pinned, every entry):** arity → `f` → `lst` → iteration. So `(exists? 5 (quote (1)))` reports the function error (not a list error), `(exists? car 5)` reports the list error, and `(exists? 5 5)` reports the function error (`f` is checked before `lst`).

**Reference implementation (appended to `BUILTIN_TABLE`; the `takeDrop` factory precedent — existing entries byte-identical):**

```js
// v0.14 — builtin-phase callable check: the exact v0.11 handler-push! contract (NOT checkFunction —
// that helper's message shape and Array.isArray(v.params) test belong to map/filter/fold)
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

function higherOrder(name, fn) { // arity → f → lst → operation (the takeDrop factory shape)
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    checkCallableB(name, f); // f checked BEFORE lst — pinned
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    return fn(f, lst);
  };
}
const existsFn = higherOrder('exists?', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) !== false) return true; } // short-circuits on the first true
  return false; // empty list → #f
});
const allFn = higherOrder('all?', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) === false) return false; } // short-circuits on the first false
  return true; // empty list → #t
});
const findFn = higherOrder('find', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) !== false) return x; } // the FIRST satisfying element, by identity
  return false; // none → #f
});
const countFn = higherOrder('count', (f, lst) => {
  let n = 0;
  for (const x of lst) { if (apply(f, [x]) !== false) n++; } // no short-circuit — f runs on every element
  return n; // empty list → 0
});
```

**Pinned value rows (non-errors):** `exists?`: `(exists? (lambda (x) (> x 3)) (quote (1 2 3)))` → `#f`; `(exists? (lambda (x) (> x 3)) (quote (1 4)))` → `#t`; `(exists? (lambda (x) (> x 3)) (quote (4 1)))` → `#t` (hit on the first element); `(exists? (lambda (x) #f) (quote (1 2)))` → `#f`; `(exists? (lambda (x) #f) (quote ()))` → `#f`; `(exists? car (quote ((1) (2))))` → `#t` (builtin `f`). `all?`: `(all? (lambda (x) (> x 0)) (quote (1 2 3)))` → `#t`; `(all? (lambda (x) (> x 0)) (quote (1 -1)))` → `#f`; `(all? (lambda (x) #t) (quote ()))` → `#t`; `(all? (lambda (x) #f) (quote ()))` → `#t` (vacuous truth); `(all? (lambda (x) #t) (quote (1 2)))` → `#t`. `find`: `(find (lambda (x) (> x 2)) (quote (1 2 3 4)))` → `3` (the element itself, not a boolean); `(find (lambda (x) (> x 9)) (quote (1 2)))` → `#f`; `(find (lambda (x) #f) (quote ()))` → `#f`; `(find (lambda (x) #t) (quote (7 8)))` → `7`; `(find car (quote ((1 2) (3 4))))` → `(1 2)` (the first pair — `car` of a pair is truthy). `count`: `(count (lambda (x) (> x 1)) (quote (1 2 3)))` → `2`; `(count (lambda (x) (> x 9)) (quote ()))` → `0`; `(count (lambda (x) #t) (quote (1 2 3)))` → `3`; `(count (lambda (x) #f) (quote (1 2 3)))` → `0`; `(count car (quote ((1 2) (3 4))))` → `2` (builtin `f` over a list of pairs).

**Truthiness rows (pinned):** an element satisfies `f` iff `apply(f, [x]) !== false` — `filter`'s rule verbatim — so `(count (lambda (x) 0) (quote (1)))` → `1` (`0` is truthy), `(all? (lambda (x) 0) (quote (1 2)))` → `#t`, and `(exists? (lambda (x) "") (quote (1)))` → `#t` (`""` is truthy).

### v0.14.3 Exact-errors table (every v0.14 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(number?)` | `builtin: number? expects 1 argument, got 0` |
| builtin | `(number? 1 2)` | `builtin: number? expects 1 argument, got 2` |
| builtin | `(string?)` | `builtin: string? expects 1 argument, got 0` |
| builtin | `(string? "a" "b")` | `builtin: string? expects 1 argument, got 2` |
| builtin | `(boolean?)` | `builtin: boolean? expects 1 argument, got 0` |
| builtin | `(boolean? #t #f)` | `builtin: boolean? expects 1 argument, got 2` |
| builtin | `(symbol?)` | `builtin: symbol? expects 1 argument, got 0` |
| builtin | `(symbol? (quote a) (quote b))` | `builtin: symbol? expects 1 argument, got 2` |
| builtin | `(list?)` | `builtin: list? expects 1 argument, got 0` |
| builtin | `(list? (quote (1)) (quote (2)))` | `builtin: list? expects 1 argument, got 2` |
| builtin | `(closure?)` | `builtin: closure? expects 1 argument, got 0` |
| builtin | `(closure? car car)` | `builtin: closure? expects 1 argument, got 2` |
| builtin | `(macro?)` | `builtin: macro? expects 1 argument, got 0` |
| builtin | `(macro? car car)` | `builtin: macro? expects 1 argument, got 2` |
| builtin | `(hash?)` | `builtin: hash? expects 1 argument, got 0` |
| builtin | `(hash? (hash) (hash))` | `builtin: hash? expects 1 argument, got 2` |
| builtin | `(fiber?)` | `builtin: fiber? expects 1 argument, got 0` |
| builtin | `(fiber? 1 2)` | `builtin: fiber? expects 1 argument, got 2` |
| builtin | `(watcher?)` | `builtin: watcher? expects 1 argument, got 0` |
| builtin | `(watcher? 1 2)` | `builtin: watcher? expects 1 argument, got 2` |
| builtin | `(procedure?)` | `builtin: procedure? expects 1 argument, got 0` |
| builtin | `(procedure? car car)` | `builtin: procedure? expects 1 argument, got 2` |
| builtin | `(exists?)` | `builtin: exists? expects 2 arguments, got 0` |
| builtin | `(exists? car)` | `builtin: exists? expects 2 arguments, got 1` |
| builtin | `(exists? car (quote (1)) 2)` | `builtin: exists? expects 2 arguments, got 3` |
| builtin | `(exists? 5 (quote (1)))` | `builtin: exists? expects a function, got 5` (f checked before lst) |
| builtin | `(exists? "a" (quote (1)))` | `builtin: exists? expects a function, got a` (strings render raw) |
| builtin | `(exists? (quote a) (quote (1)))` | `builtin: exists? expects a function, got a` |
| builtin | `(exists? (vector 1) (quote (1)))` | `builtin: exists? expects a function, got #(1)` |
| builtin | `(exists? (hash) (quote (1)))` | `builtin: exists? expects a function, got #<hashmap 0>` |
| builtin | `(macro m (x) (quote x))` + `(exists? m (quote (1)))` | `builtin: exists? expects a function, got #<macro m>` (a Macro is not callable — the §v0.11 handler-push! precedent) |
| builtin | `(exists? car 5)` | `builtin: exists? expects a list, got 5` |
| builtin | `(exists? car (vector 1))` | `builtin: exists? expects a list, got #(1)` |
| builtin | `(exists? 5 5)` | `builtin: exists? expects a function, got 5` (the f check precedes the lst check) |
| builtin | `(all?)` | `builtin: all? expects 2 arguments, got 0` |
| builtin | `(all? car)` | `builtin: all? expects 2 arguments, got 1` |
| builtin | `(all? car (quote (1)) 2)` | `builtin: all? expects 2 arguments, got 3` |
| builtin | `(all? 5 (quote (1)))` | `builtin: all? expects a function, got 5` |
| builtin | `(all? car 5)` | `builtin: all? expects a list, got 5` |
| builtin | `(find)` | `builtin: find expects 2 arguments, got 0` |
| builtin | `(find car)` | `builtin: find expects 2 arguments, got 1` |
| builtin | `(find car (quote (1)) 2)` | `builtin: find expects 2 arguments, got 3` |
| builtin | `(find 5 (quote (1)))` | `builtin: find expects a function, got 5` |
| builtin | `(find car 5)` | `builtin: find expects a list, got 5` |
| builtin | `(count)` | `builtin: count expects 2 arguments, got 0` |
| builtin | `(count car)` | `builtin: count expects 2 arguments, got 1` |
| builtin | `(count car (quote (1)) 2)` | `builtin: count expects 2 arguments, got 3` |
| builtin | `(count 5 (quote (1)))` | `builtin: count expects a function, got 5` |
| builtin | `(count car 5)` | `builtin: count expects a list, got 5` |
| user | `(exists? (lambda (x) (error "boom")) (quote (1)))` | `user: boom` (f's error propagates — no try wrapper) |
| user | `(count (lambda (x) (if (= x 1) #t (error "boom"))) (quote (1 2)))` | `user: boom` (count calls f on the second element — no short-circuit) |
| eval | `(exists? (lambda (x y) x) (quote (1)))` | `eval: closure expects 2 argument(s), got 1` (apply's closure-arity error propagates — the §v0.11 handler.test.js precedent) |

(Non-errors: `(exists? (lambda (x) #f) (quote ()))` → `#f`; `(all? (lambda (x) #f) (quote ()))` → `#t`; `(find (lambda (x) #f) (quote ()))` → `#f`; `(count (lambda (x) #f) (quote ()))` → `0` — the empty-list rows never call `f`, so even a throwing `f` returns the empty-list value: `(count (lambda (x) (error "boom")) (quote ()))` → `0`.)

### v0.14.4 `examples/v14.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the single `(define f (lambda (x) x))` form is silent, so the 21-line program yields exactly 20 stdout lines (one per `display`). File content (pinned):

```
; v14.sxpr — v0.14 feature tour (SPEC.md §v0.14)
; Run: node bin/sxpr.js examples/v14.sxpr
; Pinned expected stdout — exactly the 20 lines after this comment block:
; #t
; #f
; #t
; #t
; #t
; #t
; #f
; #f
; #t
; #t
; #t
; #t
; #f
; #t
; #t
; #f
; 3
; #f
; 2
; 0

(display (number? 1))
(display (number? "a"))
(display (string? "a"))
(display (boolean? #t))
(display (symbol? (quote a)))
(display (list? (quote (1))))
(display (list? (vector 1)))
(display (closure? car))
(display (procedure? car))
(define f (lambda (x) x))
(display (closure? f))
(display (procedure? f))
(display (hash? (hash)))
(display (exists? (lambda (x) (> x 3)) (quote (1 2 3))))
(display (exists? (lambda (x) (> x 3)) (quote (1 4))))
(display (all? (lambda (x) (> x 0)) (quote (1 2 3))))
(display (all? (lambda (x) (> x 0)) (quote (1 -1))))
(display (find (lambda (x) (> x 2)) (quote (1 2 3 4))))
(display (find (lambda (x) (> x 9)) (quote (1 2))))
(display (count (lambda (x) (> x 1)) (quote (1 2 3))))
(display (count (lambda (x) (> x 9)) (quote ())))
```

`node bin/sxpr.js examples/v14.sxpr` must print exactly the 20 lines pinned above. Derivation notes: `(number? 1)` → `#t`; `(number? "a")` → `#f`; `(string? "a")` → `#t`; `(boolean? #t)` → `#t`; `(symbol? (quote a))` → `#t`; `(list? (quote (1)))` → `#t`; `(list? (vector 1))` → `#f` (a Vector is not a list); `(closure? car)` → `#f` (a builtin is not a Closure); `(procedure? car)` → `#t`; the `(define f …)` line is silent per §5, which is why 21 program lines produce 20 stdout lines; `(closure? f)` → `#t`; `(procedure? f)` → `#t`; `(hash? (hash))` → `#t`; `(exists? (lambda (x) (> x 3)) (quote (1 2 3)))` → `#f`; `(exists? (lambda (x) (> x 3)) (quote (1 4)))` → `#t`; `(all? (lambda (x) (> x 0)) (quote (1 2 3)))` → `#t`; `(all? (lambda (x) (> x 0)) (quote (1 -1)))` → `#f`; `(find (lambda (x) (> x 2)) (quote (1 2 3 4)))` → `3` (the element itself); `(find (lambda (x) (> x 9)) (quote (1 2)))` → `#f`; `(count (lambda (x) (> x 1)) (quote (1 2 3)))` → `2`; `(count (lambda (x) (> x 9)) (quote ()))` → `0`.

### v0.14.5 v0.1–v0.13 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js` / `test/stringext.test.js`: the 99 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen; v0.13's eight); the fifteen v0.14 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `checkFunction` is NOT reused by the four higher-order builtins — `checkCallableB` is a new helper — so `map`/`filter`/`fold` messages are untouched; `typeOfFn` is untouched).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the fifteen new names join the sorted listing exactly as `installGlobals` defines them; the test pins `typeName`'s strings, not the full listing — the §v0.12/§v0.13 precedent).
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/error.test.js`: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v13 example captures.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `Sym`, `Closure`); `Macro`, `Fiber`, `Watcher`, `HashMap` and `Vector` are consumed by `test/predicates.test.js` via `../src/ast.js` directly (the §v0.11 `Vector` / §v0.12 `test/typeof.test.js` direct-import precedent) — no barrel change.

## v0.15 — JSON serialization and list mutation helpers

**Scope.** v0.15 adds exactly two feature groups — **JSON serialization** (two builtins `to-json` / `from-json` implementing the §v0.15.1 / §v0.15.2 value model over the existing value classes) and **list mutation helpers** (two builtins `list-set!` / `list-copy` beside §v0.8's `set-car!` / `set-cdr!`) — and nothing else. §1–§7 and §v0.2–§v0.14 remain in force verbatim; this section extends §3.10 (builtin table: 114 → 118 entries) and nothing else: no new value class, no new `format` case, no new error phase (every v0.15 error uses the existing `'builtin'` phase — the §v0.2.8 widening precedent is not needed), no new guard constant (every v0.15 builtin is a pure JS operation — `JSON.stringify`, `JSON.parse`, array indexing/slicing), and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.14.

**Files touched by v0.15** (every other path in the tree stays byte-identical to v0.14):

| path | change |
|---|---|
| `src/builtins.js` | modify — four entries appended to `BUILTIN_TABLE` (114 → 118: `to-json`, `from-json`, `list-set!`, `list-copy`); the 114 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, the vector check helpers `checkVectorArg`/`checkVectorIndex`/`checkVectorRange`, the v0.10 hash named consts, the v0.11 vector/handler named consts and `equalFn`/`vectorFn` family, `checkNumberB`/`checkIntegerB` and the v0.12 numeric named consts, the v0.12 list named consts and `typeOfFn`, the v0.13 string named consts, and the v0.14 `predicateQ`/`checkCallableB`/`higherOrder` helpers and named consts) byte-identical incl. v0.1's pinned quirks; the only new module helpers are `toJsonValue` and `fromJsonValue` (§v0.15.1/§v0.15.2 reference code) — `list-set!` INLINES its integer-index and range throws (the §v0.10 `hashSetFn` inline-check precedent) because `checkIntegerB`'s `expects an integer` text and `checkVectorIndex`'s vector scoping both mismatch the pinned `expects an integer index` message; **no import changes** — every class `to-json`/`from-json` need (`Sym`, `Closure`, `Macro`, `Fiber`, `Watcher`, `HashMap`, `Vector`) is already imported from `./ast.js` |
| `test/json.test.js` | create — `to-json`: int/float numbers, a plain string AND a string containing a quote (escaped in the output), booleans, `Sym`, lists (empty, nested, mixed `(quote (1 (2 "a" #t) #f))` → `[1,[2,"a",true],false]`), `Vector`, `HashMap` (empty → `{}` and with entries), the five unserializable-type errors via direct construction (`Closure`/`Macro`/`Fiber`/`Watcher`/builtin via `env.get`) incl. the same message raised from a nested position, arity; `from-json`: number, string (via JS-side `'"a"'` construction AND `runSource` with the escaped literal `(from-json "\"a\"")`), boolean, array, nested array, `null` → `()`, object → `HashMap` + `hash-ref` verification, invalid-JSON rows (`"{"`, `"[1,"`, `"nan"`), arity + non-string error; round-trip `(equal? (from-json (to-json (quote (1 2 "a")))) (quote (1 2 "a")))` → `#t` (§v0.15.1/§v0.15.2) |
| `test/listmut.test.js` | create — `list-set!`: normal mutation with the SAME-array-return proof (`assert.strictEqual` on the returned reference vs the env-bound array — the §v0.8 `test/mutate.test.js` `results[1] === results[0]` pattern), first/last index, out-of-range high AND negative, non-integer index, non-list receiver, arity; `list-copy`: equal-but-not-same reference, mutation independence both directions, empty-list copy, non-list error, arity (§v0.15.3) |
| `examples/v15.sxpr` | create — the §v0.15.5 program; header comment pins the 17-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.14 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the four new names are auto-defined with no barrel or bin change (the §v0.13/§v0.14 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the four names exists in `BUILTIN_TABLE` (verified against the 114 v0.14 keys): `to-json` is distinct from `str`/`number->string`/`symbol->string`/`string->number`; `from-json` is distinct from `string->number`/`string->symbol`/`vector->list`/`hash->list`/`list->vector`; `list-set!` is distinct from `set-car!`/`set-cdr!`/`vector-set!`/`hash-set!`/`list-ref`/`list->vector`/`list?`; `list-copy` is distinct from `list`/`list-ref`/`list?`/`list->vector`/`reverse`. No rename is needed.

**Value rendering in v0.15 builtin errors.** Offending values render via `format(v)` — strings render RAW (no quotes): `5` → `5`, `"a"` → `a`, `(quote (1))` → `(1)`, `(vector 1)` → `#(1)`, `(hash)` → `#<hashmap 0>` — the §v0.11–§v0.14 precedent, NOT `renderArg`. The one exception is `from-json`'s invalid-JSON message, which embeds the raw argument string verbatim (`invalid JSON: {`), not `format(s)` — the §v0.4 `parse-int: invalid integer: <s>` raw-embedding precedent.

**Arity template.** All four builtins have fixed arity — `to-json` 1, `from-json` 1, `list-set!` 3, `list-copy` 1 — and every v0.15 arity error uses the §v0.2 builtin-phase template `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` `` with phase `'builtin'`: the two JSON builtins call the existing `strArity` (the §v0.13 `strlen` precedent), the two list helpers call the existing `listArity` (the §v0.2 `length`/`reverse` precedent). No v0.15 builtin is variadic and none pins a custom arity shape (contrast `range`'s §v0.12.2 template).

### v0.15.1 `to-json` — JSON serialization (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `to-json` | exactly 1 | accepts **any** value (no type-check step — the type dispatch happens inside `toJsonValue`); returns a JSON string per the value model below; nested values recurse with the same rules, and a nested unserializable value raises the same `cannot serialize` error from the nested position | `builtin: to-json expects 1 argument, got <n>`; `builtin: to-json: cannot serialize: <type-of name>` |

**Value model (pinned, every class):**

| value | rendering | examples |
|---|---|---|
| number | `JSON.stringify(v)` | `42` → `42` · `1.5` → `1.5` · `-0` → `0` (`JSON.stringify(-0)` is `"0"`, matching the §v0.4 `parse-int` `-0` → `0` normalization) · `NaN` / `Infinity` → `null` (`JSON.stringify`'s own rule — pinned by the rule itself) |
| string | `JSON.stringify(v)` — adds quotes and escapes | `a` → `"a"` · `a"b` → `"a\"b"` · `a` + newline + `b` → `"a\nb"` (the two-char escape) |
| boolean | `"true"` / `"false"` (i.e. `JSON.stringify(v)`) | `#t` → `true` · `#f` → `false` |
| Sym | `JSON.stringify(v.name)` — the JSON string of the symbol's name, the same treatment as §v0.13 `string-join` | `(quote a)` → `"a"` |
| Array (list) | `"[" + the elements' to-json joined with "," + "]"` — empty list → `"[]"` | `(quote (1 2 "a"))` → `[1,2,"a"]` · `(quote ())` → `[]` · `(quote (1 (2 "a" #t) #f))` → `[1,[2,"a",true],false]` |
| Vector | the same as a list of its items — `"[" + v.items.map(toJsonValue).join(",") + "]"` | `(vector 1 2)` → `[1,2]` · `(vector)` → `[]` |
| HashMap | `"{" + the entries' key-JSON + ":" + value-JSON joined with "," + "}"` — empty → `"{}"`; each entry is the `[k, v]` pair §v0.10 `hash-set!` stores, and the key renders via the **stored original key datum** `k` — never the `normalizeKey` tag — using the same value rules (a string key `"k"` → `"k"`, pinned by §v0.15.5 line 10; a Sym key → its quoted name; a number key `42` → `42`; a boolean key → `true`/`false`) | `(hash)` → `{}` · `(hash-set! (hash) "k" 1)` → `{"k":1}` |
| Closure / Macro / Fiber / Watcher / builtin function | error `builtin: to-json: cannot serialize: <type-of name>` with the §v0.12 `type-of` row name — `closure` / `macro` / `fiber` / `watcher` / `builtin` | `(to-json car)` → `builtin: to-json: cannot serialize: builtin` |
| anything else | error `builtin: to-json: cannot serialize: unknown` (the `typeName` `unknown` row; unreachable for values `eval` can produce) | — |

**Key rendering (pinned).** `hash-set!` stores `map.set(normalizeKey(k), [k, v])` — the pair's first element is the ORIGINAL key datum (§v0.10.1: "the pair form is what lets `hash->list` return the ORIGINAL key datums instead of the tags"). `to-json` reads that stored `k` and serializes it with the same value rules as any other value, so a string key `"k"` renders as `"k"` (NOT `"str:k"`) and a Sym key `(quote k)` renders as `"k"` — the example pins the string case; the Sym case is the same treatment as the Sym value row. Because `normalizeKey` restricts keys to `number | string | boolean | Sym`, every stored key is serializable — a key can never be the source of a `cannot serialize` error.

**Check order (pinned):** arity → serialize. `to-json` has no type-check step (any value is a valid argument), so `(to-json)` reports the arity error and `(to-json (lambda (x) x))` reports the closure error.

**Reference implementation (appended to `BUILTIN_TABLE`; the §v0.14 named-const precedent — existing entries byte-identical):**

```js
// v0.15 — recursive JSON serializer (the value model in the §v0.15.1 table)
function toJsonValue(v) {
  if (typeof v === 'number') return JSON.stringify(v); // NaN/Infinity → "null" — JSON.stringify's own rule
  if (typeof v === 'string') return JSON.stringify(v);  // adds quotes and escapes
  if (typeof v === 'boolean') return v === true ? 'true' : 'false';
  if (v instanceof Sym) return JSON.stringify(v.name);  // same treatment as §v0.13 string-join
  if (Array.isArray(v)) return `[${v.map(toJsonValue).join(',')}]`; // [] → "[]"
  if (v instanceof Vector) return `[${v.items.map(toJsonValue).join(',')}]`; // same as a list of its items
  if (v instanceof HashMap) { // keys render via the stored original datum (the [k, v] pair §v0.10 hash-set! stores), never the tag
    const parts = [...v.map.values()].map(([k, val]) => `${toJsonValue(k)}:${toJsonValue(val)}`);
    return `{${parts.join(',')}}`; // {} → "{}"
  }
  if (v instanceof Closure) throw new SxprError('builtin', 'to-json: cannot serialize: closure');
  if (v instanceof Macro) throw new SxprError('builtin', 'to-json: cannot serialize: macro');
  if (v instanceof Fiber) throw new SxprError('builtin', 'to-json: cannot serialize: fiber');
  if (v instanceof Watcher) throw new SxprError('builtin', 'to-json: cannot serialize: watcher');
  if (typeof v === 'function') throw new SxprError('builtin', 'to-json: cannot serialize: builtin');
  throw new SxprError('builtin', 'to-json: cannot serialize: unknown');
}
const toJsonFn = (args) => {
  strArity('to-json', args, 1); // `to-json expects 1 argument, got <n>` — the v0.13 helper, exact match
  return toJsonValue(args[0]);
};
```

**Pinned value rows (non-errors, direct construction unless noted):** `to-json`: `env.get('to-json')([42])` → JS string `42`; `([1.5])` → `1.5`; `([-0])` → `0`; `(["a"])` → `"a"` (with quotes); `(['a"b'])` → `"a\"b"`; `([true])` → `true`; `([false])` → `false`; `([new Sym('a')])` → `"a"`; `([[]])` → `[]`; `([[1, [2, 'a', true], false]])` → `[1,[2,"a",true],false]`; `([new Vector([1, 2])])` → `[1,2]`; `([new Vector([])])` → `[]`; `([new HashMap()])` → `{}`; `([new HashMap(new Map([['str:k', ['k', 1]]]))])` → `{"k":1}`; nested-error: `([[new Closure(['x'], [], env)]])` → `builtin: to-json: cannot serialize: closure` (the same message raised from the nested position). runSource rows: `(to-json 42)` → `42`; `(to-json "a")` → `"a"`; `(to-json #t)` → `true`; `(to-json #f)` → `false`; `(to-json (quote a))` → `"a"`; `(to-json (quote (1 2 "a")))` → `[1,2,"a"]`; `(to-json (vector 1 2))` → `[1,2]`; `(to-json (quote ()))` → `[]`; `(define h (hash))` + `(to-json (hash-set! h "k" 1))` → `{"k":1}`; `(define h (hash))` + `(to-json (hash-set! h (quote k) 1))` → `{"k":1}` (the Sym key renders via its name, not the `sym:k` tag).

### v0.15.2 `from-json` — JSON parsing (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `from-json` | exactly 1 | `s` must be a string; parsed via JS `JSON.parse`; invalid JSON → `builtin: from-json: invalid JSON: <raw s>`; the parsed value is mapped to Sxpr values per the mapping table below (recursive) | `builtin: from-json expects 1 argument, got <n>`; `builtin: from-json expects a string, got <format(v)>`; `builtin: from-json: invalid JSON: <raw s>` |

**Mapping table (pinned, every JSON value kind):**

| JSON value | Sxpr value | examples |
|---|---|---|
| number | number (the JS number, verbatim) | `"42"` → `42` · `"1.5"` → `1.5` · `"1e3"` → `1000` |
| string | string (verbatim, unescaped) | `"\"a\""` → `a` |
| boolean | boolean | `"true"` → `#t` · `"false"` → `#f` |
| array | list (recursive — every element mapped by the same rules) | `"[1,2]"` → `(1 2)` · `"[1,2,[3]]"` → `(1 2 (3))` |
| null | `()` — the empty list (the ONLY consumer of JS `null`; a nested `null` inside an array becomes an empty-list element) | `"null"` → `()` · `"[1,null]"` → `(1 ())` |
| object | `HashMap` with string keys (recursive — nested values by the same rules); each key `k` is stored exactly as §v0.10 `hash-set!` stores it — tag `str:${k}` → pair `[k, value]` (via `normalizeKey(k)`) | `"{\"a\":1}"` → a `HashMap` whose `(hash-ref p "a")` → `1` |

**Check order (pinned):** arity → string → parse → map. So `(from-json 42)` reports the string error (not a parse error), and `(from-json)` reports the arity error before any string check.

**Reference implementation (appended to `BUILTIN_TABLE`; existing entries byte-identical):**

```js
// v0.15 — recursive JSON → value converter (the mapping table in §v0.15.2)
function fromJsonValue(v) {
  if (v === null) return []; // JSON null → the empty list ()
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.map(fromJsonValue); // array → list, recursive
  const h = new HashMap(); // typeof v === 'object' — JSON.parse's only remaining case
  for (const [k, val] of Object.entries(v)) h.map.set(normalizeKey(k), [k, fromJsonValue(val)]); // string keys stored exactly as hash-set! stores them
  return h;
}
const fromJsonFn = (args) => {
  strArity('from-json', args, 1); // `from-json expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [s] = args;
  checkString('from-json', s); // `from-json expects a string, got <format(v)>` — the v0.13 helper, exact match
  let parsed;
  try { parsed = JSON.parse(s); } catch { throw new SxprError('builtin', `from-json: invalid JSON: ${s}`); } // raw s embedded, not format(s)
  return fromJsonValue(parsed);
};
```

**Pinned value rows (non-errors):** `from-json`: `env.get('from-json')(['42'])` → `42`; `(['1.5'])` → `1.5`; `(['"a"'])` → `'a'` (the JS-side `'"a"'` construction) AND `runSource('(from-json "\\"a\\"")')` → `a` (the escaped-literal path — the lexer's `\"` escape, src/lexer.js line 84); `(['true'])` → `true`; `(['false'])` → `false`; `(['[1,2]'])` → `[1, 2]`; `(['[1,2,[3]]'])` → `[1, 2, [3]]`; `(['null'])` → `[]`; `(['[1,null]'])` → `[1, []]`; `(['{"a":1}'])` → a `HashMap` — assert `instanceof HashMap` and `env.get('hash-ref')([h, 'a'])` → `1`; `(['{"a":{"b":[1,null]}}'])` → nested: `hash-ref` → HashMap, its `hash-ref "b"` → `[1, []]`. runSource rows: `(from-json "42")` → `42`; `(from-json "\"a\"")` → `a`; `(from-json "[1,2,[3]]")` → `(1 2 (3))`; `(from-json "null")` → `()`; `(define p (from-json "{\"a\":1}"))` + `(type-of p)` → `hashmap` + `(hash-ref p "a")` → `1`.

**Round-trip row (pinned):** `(equal? (from-json (to-json (quote (1 2 "a")))) (quote (1 2 "a")))` → `#t` — `to-json` → `[1,2,"a"]` → `from-json` → `[1, 2, 'a']`, and `deepEqual` compares elementwise against `(quote (1 2 "a"))` = `[1, 2, 'a']`.

### v0.15.3 `list-set!` and `list-copy` — list mutation helpers (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `list-set!` | exactly 3 | `lst` must be a list; `i` must be an integer within `0..length-1` (negative included); `lst[i] = v` **in place**; returns the **same array object** — aliasing observable, NOT a copy (the §v0.8 `set-car!` precedent) | `builtin: list-set! expects 3 arguments, got <n>`; `builtin: list-set! expects a list, got <format(v)>`; `builtin: list-set! expects an integer index, got <format(v)>`; `builtin: list-set!: index out of range: <format(i)>` |
| `list-copy` | exactly 1 | `lst` must be a list; returns a **shallow copy** — `lst.slice()`: a NEW array with the same element references (mutating the copy via `list-set!` does not affect the original and vice versa; `equal?` original-vs-copy is `#t`, reference-equality is not) | `builtin: list-copy expects 1 argument, got <n>`; `builtin: list-copy expects a list, got <format(v)>` |

**Check order (pinned):** `list-set!`: arity → list → integer index → range → mutate. So `(list-set! 5 "x" 1)` reports the LIST error (the list check precedes the index check), and `(list-set! (quote ()) 0 1)` reports `index out of range: 0` (an empty list has no valid index — contrast `set-car!`'s dedicated `cannot set car of an empty list`). `list-copy`: arity → list → copy.

**Index-check helpers (pinned).** `list-set!` INLINES its integer-index and range throws: `checkIntegerB` produces `expects an integer` (not `expects an integer index`) and `checkVectorIndex`/`checkVectorRange` are vector-scoped (the §v0.14 note "the v0.11 checkVectorIndex is vector-scoped and stays untouched"); the inlined text is byte-identical to what those helpers produce for the same name/value, matching the pinned messages. `listArity`/`checkListArg` are reused directly (the §v0.2 `length`/`list-ref` precedent).

**Reference implementation (appended to `BUILTIN_TABLE`; the §v0.8 `set-car!`/`set-cdr!` named-const precedent — existing entries byte-identical):**

```js
const listSetFn = (args) => {
  listArity('list-set!', args, 3); // `list-set! expects 3 arguments, got <n>` — the v0.2 helper, exact match
  const [lst, i, v] = args;
  checkListArg('list-set!', '', lst); // `list-set! expects a list, got <format(v)>` — list-before-index order pinned
  if (!Number.isInteger(i)) throw new SxprError('builtin', `list-set! expects an integer index, got ${format(i)}`); // inline — checkIntegerB's text mismatches
  if (i < 0 || i >= lst.length) throw new SxprError('builtin', `list-set!: index out of range: ${format(i)}`); // negative included; empty list → any index out of range
  lst[i] = v;
  return lst; // the SAME array object — aliasing observable (the set-car! precedent)
};
const listCopyFn = (args) => {
  listArity('list-copy', args, 1); // `list-copy expects 1 argument, got <n>` — the v0.2 helper, exact match
  checkListArg('list-copy', '', args[0]); // `list-copy expects a list, got <format(v)>`
  return args[0].slice(); // shallow copy: new array, same element references
};
```

**Pinned value rows (non-errors):** `list-set!`: `(define l (quote (1 2 3)))` + `(list-set! l 1 9)` → `(1 9 3)` AND the result is the same array the env binds to `l` (`assert.strictEqual(results[1], results[0])` — the §v0.8 `test/mutate.test.js` same-instance proof); first index `(list-set! l 0 7)` → `(7 2 3)`; last index `(list-set! l 2 7)` → `(1 2 7)`; aliasing `(define b (quote (1 2)))` + `(define a (list b b))` + `(list-set! b 0 9)` + `(display a)` → `((9 2) (9 2))`. `list-copy`: `(define l (quote (1 2 3)))` + `(list-copy l)` → `(1 2 3)` — `deepEqual` true, `assert.notEqual` reference; mutation independence both directions: `(define c (list-copy l))` + `(list-set! c 0 9)` → `c` → `(9 2 3)` and `l` still `(1 2 3)`; `(list-set! l 0 9)` → `l` → `(9 2 3)` and `c` unchanged; `(list-copy (quote ()))` → `()` (a new array — `notEqual` reference); direct construction `env.get('list-copy')([[1, 2]])` → a new `[1, 2]` (`deepEqual` true, `notEqual` reference).

### v0.15.4 Exact-errors table (every v0.15 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(to-json)` | `builtin: to-json expects 1 argument, got 0` |
| builtin | `(to-json 1 2)` | `builtin: to-json expects 1 argument, got 2` |
| builtin | `(define f (lambda (x) x))` + `(to-json f)` | `builtin: to-json: cannot serialize: closure` |
| builtin | `(macro m (x) (quote x))` + `(to-json m)` | `builtin: to-json: cannot serialize: macro` |
| builtin | `(define fb (fiber 1))` + `(to-json fb)` | `builtin: to-json: cannot serialize: fiber` |
| builtin | direct `new Watcher('p', null)` | `builtin: to-json: cannot serialize: watcher` (`watch-dir` needs a real path — the §v0.12 `test/typeof.test.js` direct-construction precedent) |
| builtin | `(to-json car)` | `builtin: to-json: cannot serialize: builtin` |
| builtin | direct `[new Closure(['x'], [], env)]` (nested) | `builtin: to-json: cannot serialize: closure` (the same message raised from the nested position) |
| builtin | `(from-json)` | `builtin: from-json expects 1 argument, got 0` |
| builtin | `(from-json "1" "2")` | `builtin: from-json expects 1 argument, got 2` |
| builtin | `(from-json 42)` | `builtin: from-json expects a string, got 42` |
| builtin | `(from-json (quote a))` | `builtin: from-json expects a string, got a` (strings render raw — the §v0.11–§v0.14 precedent) |
| builtin | `(from-json (quote (1)))` | `builtin: from-json expects a string, got (1)` |
| builtin | `(from-json "{")` | `builtin: from-json: invalid JSON: {` (raw s embedded, not `format(s)`) |
| builtin | `(from-json "[1,")` | `builtin: from-json: invalid JSON: [1,` |
| builtin | `(from-json "nan")` | `builtin: from-json: invalid JSON: nan` |
| builtin | `(from-json "")` | `builtin: from-json: invalid JSON: ` (empty raw string) |
| builtin | `(list-set! (quote (1)) 0)` | `builtin: list-set! expects 3 arguments, got 2` |
| builtin | `(list-set! (quote (1)) 0 1 2)` | `builtin: list-set! expects 3 arguments, got 4` |
| builtin | `(list-set! 5 0 1)` | `builtin: list-set! expects a list, got 5` |
| builtin | `(list-set! "ab" 0 1)` | `builtin: list-set! expects a list, got ab` |
| builtin | `(list-set! (vector 1) 0 1)` | `builtin: list-set! expects a list, got #(1)` |
| builtin | `(list-set! (quote (1)) 1.5 2)` | `builtin: list-set! expects an integer index, got 1.5` |
| builtin | `(list-set! (quote (1)) "0" 2)` | `builtin: list-set! expects an integer index, got 0` (string renders raw) |
| builtin | `(list-set! (quote (1 2)) 2 3)` | `builtin: list-set!: index out of range: 2` |
| builtin | `(list-set! (quote (1 2)) -1 3)` | `builtin: list-set!: index out of range: -1` |
| builtin | `(list-set! (quote ()) 0 1)` | `builtin: list-set!: index out of range: 0` (empty list — contrast `set-car!: cannot set car of an empty list`) |
| builtin | `(list-set! 5 "x" 1)` | `builtin: list-set! expects a list, got 5` (the list check precedes the index check) |
| builtin | `(list-copy)` | `builtin: list-copy expects 1 argument, got 0` |
| builtin | `(list-copy (quote (1)) (quote (2)))` | `builtin: list-copy expects 1 argument, got 2` |
| builtin | `(list-copy 5)` | `builtin: list-copy expects a list, got 5` |
| builtin | `(list-copy (vector 1))` | `builtin: list-copy expects a list, got #(1)` |
| builtin | `(list-copy (hash))` | `builtin: list-copy expects a list, got #<hashmap 0>` |

(Non-errors: `(to-json (quote ()))` → `[]`; `(to-json (hash))` → `{}`; `(from-json "null")` → `()`; `(list-copy (quote ()))` → `()` — the empty-list rows never error.)

### v0.15.5 `examples/v15.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the three `define` lines are silent, so the 20-line program yields exactly 17 stdout lines (one per `display`). Lines 12 and 15 rely on the lexer's `\"` string escape (src/lexer.js line 84). File content (pinned):

```
; v15.sxpr — v0.15 feature tour (SPEC.md §v0.15)
; Run: node bin/sxpr.js examples/v15.sxpr
; Pinned expected stdout — exactly the 17 lines after this comment block:
; 42
; "a"
; true
; false
; "a"
; [1,2,"a"]
; [1,2]
; []
; {"k":1}
; 42
; a
; (1 2 (3))
; ()
; hashmap
; 1
; (1 9 3)
; (1 9 3)

(display (to-json 42))
(display (to-json "a"))
(display (to-json #t))
(display (to-json #f))
(display (to-json (quote a)))
(display (to-json (quote (1 2 "a"))))
(display (to-json (vector 1 2)))
(display (to-json (quote ())))
(define h (hash))
(display (to-json (hash-set! h "k" 1)))
(display (from-json "42"))
(display (from-json "\"a\""))
(display (from-json "[1,2,[3]]"))
(display (from-json "null"))
(define p (from-json "{\"a\":1}"))
(display (type-of p))
(display (hash-ref p "a"))
(define l (quote (1 2 3)))
(display (list-set! l 1 9))
(display (list-copy l))
```

`node bin/sxpr.js examples/v15.sxpr` must print exactly the 17 lines pinned above. Derivation notes: `(to-json 42)` → `42`; `(to-json "a")` → `"a"` (the quotes are part of the JSON string `display` prints raw); `(to-json #t)` → `true`; `(to-json #f)` → `false`; `(to-json (quote a))` → `"a"` (the symbol's name as a JSON string); `(to-json (quote (1 2 "a")))` → `[1,2,"a"]`; `(to-json (vector 1 2))` → `[1,2]`; `(to-json (quote ()))` → `[]`; the `(define h (hash))` line is silent per §5; `(to-json (hash-set! h "k" 1))` → `{"k":1}` (`hash-set!` returns the same `h`, whose stored key datum `"k"` renders as `"k"`); `(from-json "42")` → `42`; `(from-json "\"a\"")` → `a` (the parsed string renders RAW through `display`/`format` — the quotes were JSON syntax, not content); `(from-json "[1,2,[3]]")` → `(1 2 (3))`; `(from-json "null")` → `()`; the `(define p (from-json "{\"a\":1}"))` line is silent; `(type-of p)` → `hashmap`; `(hash-ref p "a")` → `1`; the `(define l (quote (1 2 3)))` line is silent; `(list-set! l 1 9)` → `(1 9 3)` (the mutated same array); `(list-copy l)` → `(1 9 3)` (the copy of the mutated list).

### v0.15.6 v0.1–v0.14 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js` / `test/stringext.test.js` / `test/predicates.test.js` / `test/higher.test.js`: the 114 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen; v0.13's eight; v0.14's fifteen); the four v0.15 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `checkIntegerB`/`checkVectorIndex`/`checkVectorRange` are NOT reused by `list-set!` — its index checks are inlined — so the v0.11/v0.12 messages are untouched; `strArity`/`checkString`/`listArity`/`checkListArg` are reused with their exact templates).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the four new names join the sorted listing exactly as `installGlobals` defines them; the test pins `typeName`'s strings, not the full listing — the §v0.12/§v0.13/§v0.14 precedent).
- `test/eval.test.js` / `test/tco.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/error.test.js`: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v14 example captures.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `Sym`, `Closure`); `Macro`, `Fiber`, `Watcher`, `HashMap` and `Vector` are consumed by `test/json.test.js` via `../src/ast.js` directly (the §v0.11 `Vector` / §v0.12 `test/typeof.test.js` / §v0.14 `test/predicates.test.js` direct-import precedent) — no barrel change.

## v0.16 — let*/letrec scoping forms and hash library completion

**Scope.** v0.16 adds exactly two feature groups — **two new scoping forms** (`let*` and `letrec`, added to `src/eval.js`'s `SPECIAL_FORMS` array and to the `evalGen` generator mirror — the first change to `src/eval.js` since v0.11) and **hash library completion** (six new builtins `hash-keys` / `hash-values` / `hash-remove!` / `hash-update!` / `hash-clear!` / `hash-copy` beside §v0.10's six) — and nothing else. §1–§7 and §v0.2–§v0.15 remain in force verbatim; this section extends §3.9 (special forms: 25 → 27 entries) and §3.10 (builtin table: 118 → 124 entries) and nothing else: no new value class, no new `format` case, no new error phase (every v0.16 form error uses the existing `'eval'` phase; every v0.16 builtin error uses the existing `'builtin'` phase), no new guard constant (both forms are pure scope manipulation; all six builtins are pure JS `Map` operations), and `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.15.

**Files touched by v0.16** (every other path in the tree stays byte-identical to v0.15):

| path | change |
|---|---|
| `src/eval.js` | modify — `SPECIAL_FORMS` gains `'let*'` and `'letrec'` (inserted directly after `'let'`; 25 → 27 entries); two new `runLoop` cases (§v0.16.1/§v0.16.2 reference code) plus their two `evalGen` mirror cases — identical semantics in both paths, the only textual difference being every `evalOperand(` call site becoming `yield* evalOperandGen(`; the header comment gains exactly one line ` * Updated for v0.16: let*/letrec scoping forms (SPEC.md §v0.16)` after the v0.11 line (the v0.3–v0.11 header precedent); every other line of the v0.15 evaluator (`MAX_DEPTH`/`MAX_TAIL_ITERATIONS`/`MAX_MACRO_EXPANSIONS`/`MAX_WHILE_ITERATIONS`/`MAX_DO_ITERATIONS`, `activeImports`/`activeFiber`, `checkParams`, `evalOperand`, `resolveQuasiquote`, `clauseLabels`, all existing `runLoop` cases, `evaluate`/`evalDo`/`makeFiber`/`resumeFiber`/`expandMacroCall`/`apply`/`evalProgram`, and the existing `evalGen`/`evalOperandGen`/`resolveQuasiquoteGen`/`evalDoGen`/`fiberBodyGen` bodies) byte-identical to v0.15 |
| `src/builtins.js` | modify — six entries appended to `BUILTIN_TABLE` (118 → 124: `hash-keys`, `hash-values`, `hash-remove!`, `hash-update!`, `hash-clear!`, `hash-copy`); the 118 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, the vector check helpers `checkVectorArg`/`checkVectorIndex`/`checkVectorRange`, the v0.10 hash named consts, the v0.11 vector/handler named consts and `equalFn`/`vectorFn` family, `checkNumberB`/`checkIntegerB` and the v0.12 numeric named consts, the v0.12 list named consts and `typeOfFn`, the v0.13 string named consts, the v0.14 `predicateQ`/`checkCallableB`/`higherOrder` helpers and named consts, and the v0.15 `toJsonValue`/`fromJsonValue` helpers and named consts) byte-identical incl. v0.1's pinned quirks; the only new module helpers are the six v0.16 named consts (§v0.16.3 reference code) — `hash-remove!`/`hash-update!` reuse `normalizeKey` verbatim, whose message keeps the `hash-set!` name even when the caller is `hash-remove!`/`hash-update!` (the §v0.10 precedent pinned by `test/hash.test.js`: `hash-ref([h,[1]])` → `builtin: hash-set!: unsupported key type: (1)`); `hash-update!` reuses `checkCallableB` (the §v0.14 helper — exact wording with the name replaced); **no import changes** — `HashMap` and `format` are already imported from `./ast.js` |
| `test/letforms.test.js` | create — `let*`: sequential visibility (`(let* ((x 1) (y (+ x 1))) y)` → `2`), duplicate shadowing (`(let* ((a 1) (a 2)) a)` → `2`), empty bindings (`(let* () 5)` → `5`), `set!` on a `let*` binding, nested `let*` (3 deep), unbound-init error propagation, malformed-binding error matching `let`'s shape with the `let*` name, arity/list errors, empty body → `#f`; `letrec`: mutual recursion both directions (`(e 6)` → `#t`, `(o 6)` → `#f`), `(fact 10)` → `3628800`, non-lambda inits (`(letrec ((x 1) (y x)) y)` → `1`), `set!` on a `letrec` binding, empty body matching `let`'s, malformed-binding error, arity/list errors, placeholder forward-reference row; evalGen parity — every `let*`/`letrec` program run through BOTH `evaluate` and `evalGen` with identical results (the v0.9 mirror contract, exercised via `(fiber P)` + `(resume f)` — the §v0.9 `test/fiber.test.js` pattern) (§v0.16.1/§v0.16.2) |
| `test/hashext.test.js` | create — `hash-keys`/`hash-values` (insertion order, empty → `()`, receiver errors copied from `hash-ref`'s wording, arity); `hash-remove!` (present → entry gone + returns `h`, absent → no-op returns `h`, receiver + arity, unsupported-key `hash-set!` message); `hash-update!` (value replaced + returns `h`, key-not-found error, non-callable `f` error copied from `handler-push!`'s wording, f-throws propagation, arity, unsupported-key `hash-set!` message); `hash-clear!` (empties + returns `h`, arity, receiver); `hash-copy` (equal entries, new reference, mutation independence both directions, arity, receiver) (§v0.16.3) |
| `examples/v16.sxpr` | create — the §v0.16.5 program; header comment pins the 17-line expected stdout |
| `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.15 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the six new names are auto-defined with no barrel or bin change (the §v0.13/§v0.14/§v0.15 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** `let*` and `letrec` are not among the 25 v0.15 `SPECIAL_FORMS` entries and are not `BUILTIN_TABLE` keys, so no existing program's dispatch changes when they join `SPECIAL_FORMS` (special forms are recognized by name before operator lookup, §3.9). None of the six builtin names exists among the 118 v0.15 keys (the six v0.10 hash names are `hash`, `hash-set!`, `hash-ref`, `hash-has?`, `hash-size`, `hash->list`); no rename is needed.

### v0.16.1 `let*` — sequential scoping form (src/eval.js)

`(let* ((name1 init1) (name2 init2) …) body…)`.

**Binding validation (pinned).** The three checks are §v0.2.3 `let`'s shapes verbatim with the form name replaced by `let*` (the `expr.length < 2` check, the `!Array.isArray(expr[1])` check, and the per-binding `Array.isArray(b) && b.length === 2 && b[0] instanceof Sym` check):

| source | message |
|---|---|
| `(let*)` | `eval: let* expects at least 2 arguments, got 0` |
| `(let* x 1)` | `eval: let* expects a list of bindings, got x` |
| `(let* ((1 2)) 3)` | `eval: let* binding must be a (symbol expr) pair, got (1 2)` |

**Semantics (pinned).** ONE new `Environment(frame)` extending the current scope. Inits are evaluated **sequentially in that new scope** — binding *i*'s init sees exactly the bindings before it (contrast §v0.2.3 `let`, which evaluates every init in the OUTER frame) — and each name is `define`d in the new scope immediately after its init returns, so a later duplicate name shadows the earlier one in the same scope (`Environment.define` overwrites the Map entry). The body evaluates in the final scope; all but the last body expression run via `evalOperand`; the last is the tail (loop-continued). Empty body → `false`, matching `let`'s empty-body behavior exactly — including that the inits have already run when the check fires (`(let* ((x (error "boom"))))` throws `user: boom`; `(let* ((x 1)))` → `#f`). `(let* () 5)` → `5` (the body runs in a fresh empty scope). The per-binding shape check and its init evaluation are interleaved exactly as in `let`'s single collection loop (binding 1's shape checked → binding 1 evaluated → binding 2's shape checked → …), so a malformed later binding surfaces after the earlier inits' side effects, as `let` does.

**Reference implementation (`runLoop` case, inserted directly after `case 'let'`; the `evalGen` mirror is byte-identical except every `evalOperand(` becomes `yield* evalOperandGen(`):**

```js
case 'let*': {
  // (let* ((x 1) (y (+ x 1))) body…) — v0.16 SEQUENTIAL semantics: ONE new
  // scope; each init is evaluated in the scope as it stands (seeing the
  // bindings before it) and defined before the next init runs; the body's
  // last expression is the tail.
  if (expr.length < 2) {
    throw new SxprError('eval', `let* expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError('eval', `let* expects a list of bindings, got ${format(expr[1])}`);
  }
  const scope = new Environment(frame);
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError('eval', `let* binding must be a (symbol expr) pair, got ${format(b)}`);
    }
    scope.define(b[0].name, evalOperand(b[1], scope));
  }
  if (expr.length === 2) {
    return false; // empty body — matches let's empty-body behavior
  }
  frame = scope;
  for (let i = 2; i <= expr.length - 2; i++) {
    evalOperand(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
```

**Pinned rows (evaluate path):** `(let* ((x 1) (y (+ x 1))) y)` → `2` · `(let* ((a 1) (a 2)) a)` → `2` · `(let* () 5)` → `5` · `(define z 1)` + `(let* ((z 2)) z)` → `2` with outer `z` still `1` · `(let* ((x 1)) (set! x 9) x)` → `9` (`set!` finds `x` in the `let*` scope and overwrites in place) · `(let* ((x 1)) (let* ((x (+ x 1))) (let* ((x (+ x 1))) x)))` → `3` (3-deep nesting) · `(let* ((x nope)) 1)` → `eval: unbound symbol: nope` (the init's error propagates before the body) · `(let* ((x (error "boom"))) 1)` → `user: boom` · `(let* ((x 1)))` → `#f` · `(let*)` / `(let* x 1)` / `(let* ((1 2)) 3)` → the three pinned errors above.

### v0.16.2 `letrec` — mutually recursive bindings (src/eval.js)

`(letrec (bindings…) body…)`. Same binding shape as `let`/`let*`; the three error rows with the name replaced:

| source | message |
|---|---|
| `(letrec)` | `eval: letrec expects at least 2 arguments, got 0` |
| `(letrec x 1)` | `eval: letrec expects a list of bindings, got x` |
| `(letrec ((1 2)) 3)` | `eval: letrec binding must be a (symbol expr) pair, got (1 2)` |

**Semantics (pinned).** ONE new `Environment(frame)`. ALL names are first bound to the placeholder `false` in the new scope, THEN each init is evaluated in the new scope and immediately assigned to its name in order (via `scope.bindings.set` — the binding already exists; `define` would be the same `Map.set`). Because every name is bound before any init runs, lambda inits see each other's names (mutual recursion works in both directions), and `(letrec ((x 1) (y x)) y)` → `1` (y's init reads x's ASSIGNED value — assignment is sequential, so the placeholder is only ever observed by a forward reference: `(letrec ((x y) (y 2)) x)` → `#f`). The placeholder is `false` — a legal Value (`format(false)` → `#f`) that satisfies `set!`'s binding check (`bindings.has(name)` → true), so `(set! name v)` inside any init or the body finds its owner and overwrites in place. Non-lambda inits are legal: `(letrec ((x 1) (y 2)) (+ x y))` → `3`. All per-binding shape checks run BEFORE any placeholder is created or init evaluated (unlike `let`/`let*`'s interleaving — forced by the all-names-first semantics). The body evaluates in that scope; all but the last via `evalOperand`; the last is the tail; empty body → `false` exactly like `let` (the inits have run). `(letrec () 5)` → `5`.

**Reference implementation (`runLoop` case, inserted directly after `case 'let*'`; the `evalGen` mirror is byte-identical except every `evalOperand(` becomes `yield* evalOperandGen(`):**

```js
case 'letrec': {
  // (letrec ((x 1) (y 2)) body…) — v0.16: ONE new scope; every name is
  // first bound to the placeholder false, then each init is evaluated in
  // the new scope and immediately assigned in order (mutual recursion);
  // the body's last expression is the tail.
  if (expr.length < 2) {
    throw new SxprError('eval', `letrec expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError('eval', `letrec expects a list of bindings, got ${format(expr[1])}`);
  }
  const bindings = expr[1];
  for (const b of bindings) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError('eval', `letrec binding must be a (symbol expr) pair, got ${format(b)}`);
    }
  }
  const scope = new Environment(frame);
  for (const b of bindings) {
    scope.define(b[0].name, false); // placeholder — set! finds the name from here on
  }
  for (const b of bindings) {
    scope.bindings.set(b[0].name, evalOperand(b[1], scope)); // assign in place, in order
  }
  if (expr.length === 2) {
    return false; // empty body — matches let's empty-body behavior
  }
  frame = scope;
  for (let i = 2; i <= expr.length - 2; i++) {
    evalOperand(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
```

**Pinned rows (evaluate path):** `(letrec ((fact (lambda (n) (if (= n 0) 1 (* n (fact (- n 1))))))) (fact 5))` → `120` · `(fact 10)` → `3628800` · mutual e/o — `(e 6)` → `#t`, `(o 6)` → `#f` · `(letrec ((x 1) (y x)) y)` → `1` · `(letrec ((x 1) (y 2)) (+ x y))` → `3` · `(letrec ((x y) (y 2)) x)` → `#f` (the placeholder is observable only through a forward reference) · `(letrec ((x 1) (y 2)) (set! x 9) (+ x y))` → `11` · `(letrec ((x 1)))` → `#f` · `(letrec () 5)` → `5` · `(letrec)` / `(letrec x 1)` / `(letrec ((1 2)) 3)` → the three pinned errors above.

### v0.16.3 Hash library completion — six new builtins (src/builtins.js)

| name | arity | behavior | exact error strings |
|---|---|---|---|
| `hash-keys` | exactly 1 | `h` must be a `HashMap`; returns a list of the stored key datums in insertion order — `[...h.map.values()].map(([k, v]) => k)` — the `[k, v]` pairs' originals, never the `normalizeKey` tag (same rendering rule as §v0.15 `to-json`'s key rendering); empty map → `()` | `builtin: hash-keys expects 1 argument, got <n>`; `builtin: hash-keys expects a hash map, got <format(h)>` |
| `hash-values` | exactly 1 | `h` must be a `HashMap`; returns a list of the stored values in insertion order — `[...h.map.values()].map(([k, v]) => v)`; empty map → `()` | `builtin: hash-values expects 1 argument, got <n>`; `builtin: hash-values expects a hash map, got <format(h)>` |
| `hash-remove!` | exactly 2 | `h` must be a `HashMap`; `k` uses the same key normalization as `hash-set!` (`normalizeKey(k)` — an unsupported key type raises `normalizeKey`'s own `hash-set!`-worded error, the §v0.10 `hash-ref`/`hash-has?` precedent); `h.map.delete(tag)`; returns `h`; an absent key is a no-op that still returns `h` | `builtin: hash-remove! expects 2 arguments, got <n>`; `builtin: hash-remove! expects a hash map, got <format(h)>`; `builtin: hash-set!: unsupported key type: <format(v)>` (normalizeKey's message — the caller's name does NOT appear) |
| `hash-update!` | exactly 3 | `h` must be a `HashMap`; `k` normalized as above and must exist (else `key not found`); `f` must be callable (`checkCallableB` — the §v0.11 `handler-push!` contract wording with the name replaced); sets `h[k]` to `apply(f, [currentValue])` via the `apply` application path (the `map`/`filter`/`fold` route — a builtin `f` checks its own arity; a `Closure` arity error reads `eval: closure expects …`), storing `[storedKeyDatum, result]` under the same tag; returns `h`; `f`'s errors propagate and the map is left untouched (the set happens only after `apply` returns) | `builtin: hash-update! expects 3 arguments, got <n>`; `builtin: hash-update! expects a hash map, got <format(h)>`; `builtin: hash-set!: unsupported key type: <format(v)>`; `builtin: hash-update!: key not found: <format(k)>` (the key argument rendered raw — strings unquoted); `builtin: hash-update! expects a function, got <format(f)>` |
| `hash-clear!` | exactly 1 | `h` must be a `HashMap`; `h.map.clear()`; returns `h` | `builtin: hash-clear! expects 1 argument, got <n>`; `builtin: hash-clear! expects a hash map, got <format(h)>` |
| `hash-copy` | exactly 1 | `h` must be a `HashMap`; returns a NEW `HashMap` whose Map is `new Map(h.map)` — shallow: same `[k, v]` pair references; mutating the copy never affects the original and vice versa | `builtin: hash-copy expects 1 argument, got <n>`; `builtin: hash-copy expects a hash map, got <format(h)>` |

**Check orders (pinned).** Every builtin: arity → receiver. `hash-remove!`: arity → receiver → `normalizeKey(k)` → delete → return `h`. `hash-update!`: arity → receiver → `normalizeKey(k)` → existence → `checkCallableB` → `apply` → set → return `h` (so `(hash-update! h "missing" 5)` reports `key not found`, not the callable error, and `(hash-update! 5 "a" 5)` reports the receiver error before either). `hash-keys`/`hash-values`/`hash-clear!`/`hash-copy`: arity → receiver → operation.

**Arity template.** All six use the §v0.2 builtin-phase template `` `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}` ``; the v0.10 hash entries inline the `if (args.length !== n) throw …` check (the `hashSizeFn`/`hashToListFn` precedent) and the six v0.16 entries follow the same inline style.

**Reference implementation (appended to `BUILTIN_TABLE`; the §v0.10 named-const precedent — existing entries byte-identical):**

```js
const hashKeysFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-keys expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-keys expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => k); // stored key datums, insertion order — never the tag
};
const hashValuesFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-values expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-values expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => v); // stored values, insertion order
};
const hashRemoveFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `hash-remove! expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-remove! expects a hash map, got ${format(h)}`);
  h.map.delete(normalizeKey(k)); // absent key → no-op; unsupported type → normalizeKey's `hash-set!:` message (the hash-ref precedent)
  return h;
};
const hashUpdateFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `hash-update! expects 3 arguments, got ${args.length}`);
  const [h, k, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-update! expects a hash map, got ${format(h)}`);
  const tag = normalizeKey(k); // unsupported type → `hash-set!: unsupported key type: …`
  const entry = h.map.get(tag);
  if (entry === undefined) throw new SxprError('builtin', `hash-update!: key not found: ${format(k)}`); // key rendered raw
  checkCallableB('hash-update!', f); // `hash-update! expects a function, got …` — the v0.11 handler-push! contract wording
  const next = apply(f, [entry[1]]); // f's errors propagate; the set happens only after apply returns
  h.map.set(tag, [entry[0], next]); // stored key datum preserved
  return h;
};
const hashClearFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-clear! expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-clear! expects a hash map, got ${format(h)}`);
  h.map.clear();
  return h;
};
const hashCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-copy expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-copy expects a hash map, got ${format(h)}`);
  return new HashMap(new Map(h.map)); // shallow: new Map, same [k, v] pair references
};
```

**Pinned value rows (non-errors, direct construction unless noted).** `hash-keys`: `env.get('hash')([])` + `hash-set!` `"a"`→1 + `hash-set!` `"b"`→2 → `env.get('hash-keys')([h])` deep-equals `['a', 'b']`, `format` → `(a b)`; adding `(quote c)`→3 → `(a b c)` (the Sym datum renders as `c`, never `sym:c`); empty map → `[]` → `()`. `hash-values`: same map → `[1, 2]` → `(1 2)`; empty → `()`. `hash-remove!`: present key → `assert.strictEqual(returned, h)`, `hash-ref` → `false`, `hash-has?` → `false`, `hash-size` decremented, remaining keys intact; absent key → returns `h` (strictEqual), map unchanged; re-`hash-set!` after removal re-adds. `hash-update!`: `(define h (hash))` + `hash-set!` `"a"`→1 + `(hash-update! h "a" (lambda (v) (+ v 10)))` → returns `h` (strictEqual), `hash-ref h "a"` → `11`, `hash-keys` unchanged; builtin `f`: `hash-set!` `"b"`→2 + `env.get('hash-update!')([h, 'b', env.get('str')])` → `h['b']` → `'2'`; f-throws: `hash-update!` with `f = car` on value `1` → `eval: car expects a list, got 1` and the entry is untouched (`hash-ref` still `1`). `hash-clear!`: map with entries → returns `h` (strictEqual), `hash-size` → `0`, `hash-keys` → `()`. `hash-copy`: `notStrictEqual(copy, h)`; `deepStrictEqual(hash->list copy, hash->list h)`; mutation independence both directions (`hash-set!` on the copy leaves the original's `hash-size` and entries intact; `hash-set!`/`hash-remove!` on the original leave the copy intact); `hash-copy` of an empty map → a new empty `HashMap` (`#<hashmap 0>`).

### v0.16.4 Exact-errors table (every v0.16 error case)

| phase | source | composed message |
|---|---|---|
| eval | `(let*)` | `eval: let* expects at least 2 arguments, got 0` |
| eval | `(let* x 1)` | `eval: let* expects a list of bindings, got x` |
| eval | `(let* ((1 2)) 3)` | `eval: let* binding must be a (symbol expr) pair, got (1 2)` |
| eval | `(let* ((x nope)) 1)` | `eval: unbound symbol: nope` (the init's error propagates) |
| eval | `(let* ((x (error "boom"))) 1)` | `user: boom` (the init's error propagates) |
| eval | `(letrec)` | `eval: letrec expects at least 2 arguments, got 0` |
| eval | `(letrec x 1)` | `eval: letrec expects a list of bindings, got x` |
| eval | `(letrec ((1 2)) 3)` | `eval: letrec binding must be a (symbol expr) pair, got (1 2)` |
| builtin | `(hash-keys)` | `builtin: hash-keys expects 1 argument, got 0` |
| builtin | `(hash-keys h 1)` | `builtin: hash-keys expects 1 argument, got 2` |
| builtin | `(hash-keys 5)` | `builtin: hash-keys expects a hash map, got 5` |
| builtin | `(hash-keys (quote a))` | `builtin: hash-keys expects a hash map, got a` |
| builtin | `(hash-values)` | `builtin: hash-values expects 1 argument, got 0` |
| builtin | `(hash-values h 1)` | `builtin: hash-values expects 1 argument, got 2` |
| builtin | `(hash-values (vector 1))` | `builtin: hash-values expects a hash map, got #(1)` |
| builtin | `(hash-remove! h)` | `builtin: hash-remove! expects 2 arguments, got 1` |
| builtin | `(hash-remove! h "a" 1)` | `builtin: hash-remove! expects 2 arguments, got 3` |
| builtin | `(hash-remove! 5 "a")` | `builtin: hash-remove! expects a hash map, got 5` |
| builtin | `(hash-remove! h (quote (1)))` | `builtin: hash-set!: unsupported key type: (1)` (normalizeKey's message keeps `hash-set!` — the §v0.10 `hash-ref` precedent) |
| builtin | `(hash-update! h "a")` | `builtin: hash-update! expects 3 arguments, got 2` |
| builtin | `(hash-update! h "a" f 1)` | `builtin: hash-update! expects 3 arguments, got 4` |
| builtin | `(hash-update! 5 "a" car)` | `builtin: hash-update! expects a hash map, got 5` |
| builtin | `(hash-update! h (quote (1)) car)` | `builtin: hash-set!: unsupported key type: (1)` |
| builtin | `(hash-update! h "missing" car)` (h lacks `"missing"`) | `builtin: hash-update!: key not found: missing` |
| builtin | `(hash-update! h "missing" 5)` | `builtin: hash-update!: key not found: missing` (the existence check precedes the callable check) |
| builtin | `(hash-update! h "a" 5)` (h has `"a"`) | `builtin: hash-update! expects a function, got 5` |
| builtin | `(hash-update! h "a" car)` (h has `"a"` → 1) | `eval: car expects a list, got 1` (f's error propagates through `apply` — phase `eval`, the §v0.2.7 apply precedent) |
| builtin | `(hash-clear!)` | `builtin: hash-clear! expects 1 argument, got 0` |
| builtin | `(hash-clear! h 1)` | `builtin: hash-clear! expects 1 argument, got 2` |
| builtin | `(hash-clear! "ab")` | `builtin: hash-clear! expects a hash map, got ab` |
| builtin | `(hash-copy)` | `builtin: hash-copy expects 1 argument, got 0` |
| builtin | `(hash-copy h 1)` | `builtin: hash-copy expects 1 argument, got 2` |
| builtin | `(hash-copy 5)` | `builtin: hash-copy expects a hash map, got 5` |

(Non-errors: `(let* ((x 1)))` → `#f`; `(let* () 5)` → `5`; `(letrec ((x 1)))` → `#f`; `(letrec () 5)` → `5`; `(hash-keys (hash))` → `()`; `(hash-values (hash))` → `()`; `(hash-remove! h "absent")` → `h` — the empty-body and absent-key rows never error.)

### v0.16.5 `examples/v16.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the three `define` lines print nothing, so the 20-line program yields exactly 17 stdout lines (one per `display`). File content (pinned):

```
; v16.sxpr — v0.16 feature tour (SPEC.md §v0.16)
; Run: node bin/sxpr.js examples/v16.sxpr
; Pinned expected stdout — exactly the 17 lines after this comment block:
; 2
; 2
; 5
; 2
; 1
; 120
; #t
; 3
; #<hashmap 1>
; #<hashmap 2>
; (a b)
; (1 2)
; #<hashmap 2>
; (11 2)
; #<hashmap 1>
; (b)
; (b)

(display (let* ((x 1) (y (+ x 1))) y))
(display (let* ((a 1) (a 2)) a))
(display (let* () 5))
(define z 1)
(display (let* ((z 2)) z))
(display z)
(display (letrec ((fact (lambda (n) (if (= n 0) 1 (* n (fact (- n 1))))))) (fact 5)))
(display (letrec ((e (lambda (n) (if (= n 0) #t (o (- n 1))))) (o (lambda (n) (if (= n 0) #f (e (- n 1)))))) (e 6)))
(display (letrec ((x 1) (y 2)) (+ x y)))
(define h (hash))
(display (hash-set! h "a" 1))
(display (hash-set! h "b" 2))
(display (hash-keys h))
(display (hash-values h))
(display (hash-update! h "a" (lambda (v) (+ v 10))))
(display (hash-values h))
(display (hash-remove! h "a"))
(display (hash-keys h))
(define h2 (hash-copy h))
(display (hash-keys h2))
```

Derivation notes: `(let* ((x 1) (y (+ x 1))) y)` → `2` (y's init sees x = 1 — sequential visibility); `(let* ((a 1) (a 2)) a)` → `2` (the later duplicate shadows the earlier in the same scope); `(let* () 5)` → `5` (fresh empty scope); the `(define z 1)` line is silent per §5; `(let* ((z 2)) z)` → `2` (the `let*` binding shadows the global); `(display z)` → `1` (the global is untouched); `(letrec ((fact …)) (fact 5))` → `120`; `(letrec ((e …) (o …)) (e 6))` → `#t` (mutual recursion — e's closure sees o's name); `(letrec ((x 1) (y 2)) (+ x y))` → `3` (non-lambda inits); the `(define h (hash))` line is silent; `(hash-set! h "a" 1)` → `#<hashmap 1>` (the returned map, per §v0.10's `format`); `(hash-set! h "b" 2)` → `#<hashmap 2>`; `(hash-keys h)` → `(a b)` (stored key datums in insertion order — strings render raw inside the list); `(hash-values h)` → `(1 2)`; `(hash-update! h "a" (lambda (v) (+ v 10)))` → `#<hashmap 2>` (returns `h`); `(hash-values h)` → `(11 2)`; `(hash-remove! h "a")` → `#<hashmap 1>` (entry gone, `h` returned); `(hash-keys h)` → `(b)`; the `(define h2 (hash-copy h))` line is silent; `(hash-keys h2)` → `(b)` (the copy carries the same entries).

### v0.16.6 v0.1–v0.15 compatibility matrix

- `test/tco.test.js` / `test/eval.test.js` / `test/macro.test.js` / `test/quasiquote.test.js` / `test/iter.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/do.test.js` / `test/fiber.test.js` / `test/output.test.js` / `test/foreach.test.js` / `test/error.test.js`: every existing `runLoop`/`evalGen` case, helper and guard is reproduced **verbatim**; `let*`/`letrec` are new `SPECIAL_FORMS` names, so no existing form's dispatch changes → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v15 example captures.
- `test/hash.test.js`: the six v0.10 entries byte-identical → pass unchanged; `normalizeKey` untouched → its `hash-set!`-worded message still surfaces from `hash-ref`/`hash-has?` and now also from `hash-remove!`/`hash-update!` (the §v0.10 precedent).
- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js` / `test/stringext.test.js` / `test/predicates.test.js` / `test/higher.test.js` / `test/json.test.js` / `test/listmut.test.js`: the 118 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen; v0.13's eight; v0.14's fifteen; v0.15's four); the six v0.16 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `checkCallableB` is reused with its exact template).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the six new names join the sorted listing exactly as `installGlobals` defines them — the §v0.12/§v0.13/§v0.14/§v0.15 precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`, `evaluate`); `HashMap` and `Sym` are consumed by `test/hashext.test.js` via `../src/ast.js` directly (the §v0.10 `test/hash.test.js` precedent) — no barrel change. The evalGen parity tests in `test/letforms.test.js` reach `evalGen` through `(fiber P)` + `(resume f)` (the §v0.9 `test/fiber.test.js` pattern — `evalGen` itself is module-internal and stays unexported).

## v0.17 — identity equality, search, and combinators

**Scope.** v0.17 adds exactly two feature groups — **identity equality and search** (`eq?`, `member`, `assq`) and **combinators** (`identity`, `compose`, `const`) — six new `BUILTIN_TABLE` entries (124 → 130), and nothing else. All six live in `src/builtins.js`; `compose` and `const` are the first builtins in the language to RETURN callable values (plain JS functions). §1–§7 and §v0.2–§v0.16 remain in force verbatim; this section extends §3.10 (builtin table: 124 → 130 entries) and nothing else: no new value class, no new `format` case (the compose/const results render as `#<builtin>` through the existing `typeof v === 'function'` branch), no new error phase (every v0.17 builtin error uses the existing `'builtin'` phase; the only `eval`-phase errors v0.17 can surface are `apply`-path errors raised by a composed function's `f`/`g` at call time — the §v0.2.7 `map` precedent), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.16.

**Files touched by v0.17** (every other path in the tree stays byte-identical to v0.16):

| path | change |
|---|---|
| `src/builtins.js` | modify — six entries appended to `BUILTIN_TABLE` (124 → 130: `eq?`, `member`, `assq`, `identity`, `compose`, `const`); the 124 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, the vector check helpers `checkVectorArg`/`checkVectorIndex`/`checkVectorRange`, the v0.10 hash named consts, the v0.11 vector/handler named consts and `equalFn`/`vectorFn` family, `checkNumberB`/`checkIntegerB` and the v0.12 numeric named consts, the v0.12 list named consts and `typeOfFn`, the v0.13 string named consts, the v0.14 `predicateQ`/`checkCallableB`/`higherOrder` helpers and named consts, the v0.15 `toJsonValue`/`fromJsonValue` helpers and named consts, and the v0.16 hash named consts) byte-identical incl. v0.1's pinned quirks; the only new module helper is `eqValues` (§v0.17.1 — `deepEqual` is NOT reused by `eq?` and stays untouched); the six new named consts follow the §v0.11/§v0.16 named-const precedent (§v0.17.1–§v0.17.6 reference code); `member` reuses `listArity`/`checkListArg` (the v0.2 helpers — exact wording with the name replaced) and the exported `deepEqual` (the §v0.12 `member?` matching rule); `assq` reuses `listArity`/`checkListArg` and `eqValues` (NOT `deepEqual` — the §v0.6 `assoc` difference); `eq?`/`identity`/`const`/`compose` reuse `strArity` (the v0.13 helper); `compose` also reuses `checkCallableB` (the §v0.14 helper — the §v0.11 `handler-push!` contract wording with the name replaced) and `apply` (the §v0.2.7 application path `map` uses); **no import changes** — `SxprError`, `format`, `Closure`, `Sym`, `Macro`, `Fiber`, `Watcher`, `HashMap`, `Vector`, `Environment` and `apply` are already imported |
| `test/eq.test.js` | create — `eq?`: number/string/boolean true rows + false rows, Sym same-name `#t` / different-name `#f` (direct `new Sym` pairs), array reference-identity `#t` (`define l` + `eq? l l`) vs equal-but-fresh `#f` (with the `equal?` contrast row), Closure/HashMap/Vector reference rows via direct construction, cross-type `#f` rows, arity (§v0.17.1); `member`: first/middle/last hit returning the correct sublist, absent → `#f`, empty list → `#f`, nested match via `deepEqual` (`(member (quote (1 2)) (quote ((a) (1 2))))` → `((1 2))`), non-list receiver, arity (§v0.17.2); `assq`: hit, first-match-wins (`(assq (quote a) (quote ((a 1) (a 2))))` → `(a 1)`), number-key rows, non-list receiver, arity, and the assoc-vs-assq distinction row (same data, both builtins) (§v0.17.3) |
| `test/combinators.test.js` | create — `identity`: value rows (number/string/Sym/list/vector via direct + `runSource`), arity (§v0.17.4); `compose`: `(compose car cdr)` over `(quote (1 2 3))` → `2`, compose with Closure `f` and builtin `g`, double application — compose result called with multiple args (g gets all, f gets g's result), non-callable `f` error, non-callable `g` error, arity, f-throws/g-throws propagation at call time (§v0.17.5); `const`: `((const 7) 1 2 3)` → `7`, `((const 7))` → `7`, const of a list value, arity (§v0.17.6); `type-of`/`procedure?` rows for the compose/const results (both `builtin`/`#t`) and `handler-push!` acceptance of them |
| `examples/v17.sxpr` | create — the §v0.17.8 program; header comment pins the 12-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.16 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the six new names are auto-defined with no barrel or bin change (the §v0.13/§v0.14/§v0.15/§v0.16 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the six names is an existing `BUILTIN_TABLE` key. `eq?` is distinct from v0.11's `equal?`; `member` is distinct from v0.12's `member?` (a different key, and a different argument order — §v0.17.2); `assq` is distinct from v0.6's `assoc`; `identity`, `compose`, `const` have no v0.1–v0.16 counterpart. No rename is needed, and no existing program's lookup changes when the six join the table.

### v0.17.1 `eq?` — identity equality (src/builtins.js)

`(eq? a b)` — exactly two arguments (else `builtin: eq? expects 2 arguments, got <n>`); `a` and `b` are any values.

**The identity comparator (`eqValues`).** `eq?` gets its own comparator — `deepEqual` (v0.6/v0.11, the structural comparator) is NOT reused and stays untouched; `eq?` adds no structural rules:

| pair | result |
|---|---|
| number / number | `a === b` (JS `===`: `NaN` vs `NaN` → `#f`, `-0` vs `0` → `#t` — the same primitive outcomes `deepEqual`'s `a === b` first line gives) |
| string / string | `a === b` |
| boolean / boolean | `a === b` |
| Sym / Sym | `a.name === b.name` — Syms are value-identified by name (the parser's behavior and §v0.6 `assoc`/§v0.11 `deepEqual`'s symbol rule): two distinct `new Sym('a')` instances are `eq?` |
| Sym / non-Sym | `#f` |
| Array / Array · HashMap / HashMap · Vector / Vector · Closure / Closure · Macro / Macro · Fiber / Fiber · Watcher / Watcher · builtin function / builtin function | `a === b` — reference identity: `(eq? (quote (1 2)) (quote (1 2)))` → `#f` but `(define l (quote (1 2)))` then `(eq? l l)` → `#t`; two distinct `new Vector([1, 2])` instances are NOT `eq?` even though `equal?` answers `#t` |
| any cross-type pair (number vs string, Sym vs number, Array vs Vector, Closure vs builtin, …) | `#f` |

`equal?` stays the structural comparator (the v0.11/v0.12 rules are untouched); `eq?` never consults it.

**Reference implementation (appended to `BUILTIN_TABLE`; the §v0.11 `equalFn` named-const precedent — existing entries byte-identical):**

```js
// v0.17 — identity comparator (the §v0.17.1 table). deepEqual (v0.6/v0.11) is NOT
// reused here and stays untouched: eq? adds no structural rules.
function eqValues(a, b) {
  if (typeof a === 'number' || typeof a === 'string' || typeof a === 'boolean') {
    return typeof b === typeof a && a === b; // primitives match only within their own type — cross-type → false
  }
  if (a instanceof Sym) return b instanceof Sym && a.name === b.name; // value-identified by name (the parser/assoc/deepEqual rule)
  return a === b; // Array/HashMap/Vector/Closure/Macro/Fiber/Watcher/builtin — reference identity; cross-type pairs → false
}
const eqFn = (args) => {
  strArity('eq?', args, 2); // `eq? expects 2 arguments, got <n>` — the v0.13 helper, byte-identical to equal?'s inline wording
  return eqValues(args[0], args[1]);
};
```

**Pinned value rows (direct construction unless noted).** `(eq? 1 1)` → `#t` · `(eq? 1 2)` → `#f` · `(eq? "a" "a")` → `#t` · `(eq? "a" "b")` → `#f` · `(eq? #t #t)` → `#t` · `(eq? #f #f)` → `#f` · `(eq? #t #f)` → `#f` · `(eq? (quote a) (quote a))` → `#t` · `(eq? (quote a) (quote b))` → `#f` · `env.get('eq?')([new Sym('a'), new Sym('a')])` → `#t` (distinct instances, same name) · `env.get('eq?')([new Sym('a'), new Sym('b')])` → `#f` · `(define l (quote (1 2)))` + `(eq? l l)` → `#t` · `(eq? (quote (1 2)) (quote (1 2)))` → `#f` (the pinned contrast: `(equal? (quote (1 2)) (quote (1 2)))` → `#t`) · `const v = new Vector([1, 2])`: `eq?([v, v])` → `#t`, `eq?([v, new Vector([1, 2])])` → `#f` (contrast `equal?([v, new Vector([1, 2])])` → `#t`) · `const h = env.get('hash')([])`: `eq?([h, h])` → `#t`, `eq?([h, env.get('hash')([])])` → `#f` · `const c = new Closure(['x'], [], env)`: `eq?([c, c])` → `#t`, `eq?([c, new Closure(['x'], [], env)])` → `#f` · cross-type rows `(eq? 1 "a")`, `(eq? "a" 1)`, `(eq? #t 1)`, `(eq? (quote a) 1)`, `(eq? (quote (1)) (vector 1))` → all `#f`.

### v0.17.2 `member` — structural search returning the sublist (src/builtins.js)

`(member x lst)` — exactly two arguments (else `builtin: member expects 2 arguments, got <n>`); `x` is any value; `lst` must be a list (else `builtin: member expects a list, got <formatted value>`).

**Semantics (pinned).** Returns the sublist of `lst` starting at the first element `equal?` to `x` — the match test is the exported `deepEqual`, the same matching rule §v0.12 `member?` uses (`member?` answers `#t`/`#f`; `member` answers the sublist). Argument order is `x` first, `lst` second — contrast `member?`'s `(member? lst v)`; the v0.12 order is pinned for `member?` only. Absent → `#f`; `(member 1 (quote ()))` → `#f`. The returned sublist is `lst.slice(i)` — a new array carrying the remaining element references (the `cdr`/`take` precedent).

**Reference implementation:**

```js
const memberFn = (args) => {
  listArity('member', args, 2); // `member expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('member', '', lst); // `member expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i); // first equal? match — the §v0.12 member? matching rule
  }
  return false; // absent (or empty list) → #f
};
```

**Pinned value rows.** `(member (quote a) (quote (a b c)))` → `(a b c)` (first hit) · `(member (quote b) (quote (a b c)))` → `(b c)` (middle hit) · `(member (quote c) (quote (a b c)))` → `(c)` (last hit) · `(member (quote z) (quote (a b c)))` → `#f` · `(member 1 (quote ()))` → `#f` · `(member (quote (1 2)) (quote ((a) (1 2))))` → `((1 2))` (the element `(1 2)` matches via `deepEqual`, not `eq?` — the result is the fresh slice `[[1, 2]]`).

### v0.17.3 `assq` — identity-keyed lookup (src/builtins.js)

`(assq k lst)` — exactly two arguments (else `builtin: assq expects 2 arguments, got <n>`); `k` is any value; `lst` must be a list (else `builtin: assq expects a list, got <formatted value>`).

**Semantics (pinned).** Returns the FIRST entry of `lst` whose car is `eq?` to `k` (the §v0.17.1 `eqValues` rules), or `#f` when none matches. §v0.6 `assoc` matches via `deepEqual`; `assq` matches via `eq?` — `(assq (quote b) (quote ((a 1) (b 2))))` → `(b 2)`; `(assq 1 (quote ((2 3))))` → `#f`; entries whose car is a non-matching type never match (`(assq 1 (quote ((a 1))))` → `#f` — a number key never matches a Sym car). Non-list entries are skipped exactly as `assoc` skips them (`if (!Array.isArray(el)) continue;` — `(assq (quote a) (quote (b (a 1))))` → `(a 1)`). First-match-wins: `(assq (quote a) (quote ((a 1) (a 2))))` → `(a 1)`.

**assoc-vs-assq distinction (pinned — same data, both builtins).** With `data = (((1 2) x) ((3 4) y))`: `(assoc (quote (1 2)) data)` → `((1 2) x)` (deepEqual matches the fresh structure) while `(assq (quote (1 2)) data)` → `#f` (the entry's car is a different array object). With `data2 = ((a 1) (b 2))`: `(assoc (quote b) data2)` and `(assq (quote b) data2)` both → `(b 2)`.

**Reference implementation:**

```js
const assqFn = (args) => {
  listArity('assq', args, 2); // `assq expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [k, lst] = args;
  checkListArg('assq', '', lst); // `assq expects a list, got <format(lst)>` — the v0.2 helper, assoc's wording with the name replaced
  for (const el of lst) {
    if (!Array.isArray(el)) continue; // non-list entries have no car — the §v0.6 assoc precedent
    if (eqValues(k, el[0])) return el; // eq? rules (§v0.17.1) — NOT deepEqual (the assoc difference)
  }
  return false; // no match → #f
};
```

### v0.17.4 `identity` — the identity combinator (src/builtins.js)

`(identity x)` — exactly one argument (else `builtin: identity expects 1 argument, got <n>`); `x` is any value; returns `x` — for object values the same reference (`(define v (vector 1 2))` + `(eq? (identity v) v)` → `#t`).

```js
const identityFn = (args) => {
  strArity('identity', args, 1); // `identity expects 1 argument, got <n>` — the v0.13 helper, exact match
  return args[0];
};
```

### v0.17.5 `compose` — function composition returning a callable value (src/builtins.js)

`(compose f g)` — exactly two arguments (else `builtin: compose expects 2 arguments, got <n>`); `f` is checked first, then `g`; both must be callable — Closure or builtin function, the §v0.11 `handler-push!` contract wording with the name replaced (else `builtin: compose expects a function, got <formatted value>`; a Macro is NOT callable). Returns a **builtin function** — a plain JS function, so `type-of` → `builtin`, `format` → `#<builtin>`, `procedure?` → `#t`, `handler-push!` accepts it, and it is callable via the normal `apply` path (`apply` on a JS function calls `fn(args)` — the §v0.2.7 mechanism `map` uses) — that, applied to any arguments, computes `f(g(...args))`: `g` receives ALL the arguments, `f` receives `g`'s single result. Errors from `f` or `g` propagate at call time, not at compose time.

```js
const composeFn = (args) => {
  strArity('compose', args, 2); // `compose expects 2 arguments, got <n>` — the v0.13 helper, exact match
  const [f, g] = args;
  checkCallableB('compose', f); // f checked BEFORE g — pinned; `compose expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkCallableB('compose', g); // `compose expects a function, got <format(g)>`
  return (fnArgs) => apply(f, [apply(g, fnArgs)]); // g gets ALL args; f gets g's single result — the §v0.2.7 apply path map uses
};
```

**Pinned rows.** `(define f (compose car cdr))` + `(f (quote (1 2 3)))` → `2` · direct: `const f = env.get('compose')([env.get('car'), env.get('cdr')])` → `f([[1, 2, 3]])` → `2` · Closure `f` + builtin `g`: `(define f (compose (lambda (x) (car x)) cdr))` + `(f (quote (1 2 3)))` → `2` (g=cdr → `(2 3)`; f=(lambda (x) (car x)) → `2`) · multi-arg call — g gets all, f gets g's result: `(define f (compose car (lambda (a b) (cons a b))))` + `(f (quote (1 2)) (quote (3 4)))` → `(1 2)` (g receives BOTH args → `((1 2) (3 4))`; f=car → `(1 2)`) · arity proof that g gets all args: `((compose car cdr) (quote (1 2)) (quote (3 4)))` → `eval: cdr expects 1 argument, got 2` · f-throws at call time: `(define f (compose car (lambda (x) (+ x 1))))` + `(f 5)` → `eval: car expects a list, got 6` · g-throws at call time: `((compose car cdr) 5)` → `eval: cdr expects a list, got 5` · `env.get('type-of')([composed])` → `'builtin'` · `env.get('procedure?')([composed])` → `#t` · `(handler-push! composed)` → returns it (`#<builtin>` — the §v0.11 aliasing precedent).

### v0.17.6 `const` — constant function returning a callable value (src/builtins.js)

`(const x)` — exactly one argument (else `builtin: const expects 1 argument, got <n>`); `x` is any value. Returns a **builtin function** (plain JS function — `type-of` → `builtin`, `format` → `#<builtin>`, `procedure?` → `#t`, `handler-push!` accepts it) that accepts any number of arguments (zero or more — the args array is ignored) and always returns `x`. `((const 7) 1 2 3)` → `7`; `((const 7))` → `7`.

```js
const constFn = (args) => {
  strArity('const', args, 1); // `const expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [x] = args;
  return () => x; // accepts any number of arguments (ignored); always returns x — the same value/reference
};
```

**Pinned rows.** `((const 7) 1 2 3)` → `7` · `((const 7))` → `7` · direct: `const c = env.get('const')([7])` → `c([1, 2, 3])` → `7`, `c([])` → `7` · const of a list value: `(define c (const (quote (1 2))))` + `(c)` → `(1 2)` + `(c 9 9)` → `(1 2)` · `env.get('type-of')([c])` → `'builtin'` · `env.get('procedure?')([c])` → `#t`.

### v0.17.7 Exact-errors table (every v0.17 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(eq?)` | `builtin: eq? expects 2 arguments, got 0` |
| builtin | `(eq? 1)` | `builtin: eq? expects 2 arguments, got 1` |
| builtin | `(eq? 1 2 3)` | `builtin: eq? expects 2 arguments, got 3` |
| builtin | `(member)` | `builtin: member expects 2 arguments, got 0` |
| builtin | `(member (quote a))` | `builtin: member expects 2 arguments, got 1` |
| builtin | `(member (quote a) (quote (b)) 1)` | `builtin: member expects 2 arguments, got 3` |
| builtin | `(member (quote a) 5)` | `builtin: member expects a list, got 5` |
| builtin | `(member (quote a) (vector 1))` | `builtin: member expects a list, got #(1)` |
| builtin | `(member 5 "ab")` | `builtin: member expects a list, got ab` |
| builtin | `(assq)` | `builtin: assq expects 2 arguments, got 0` |
| builtin | `(assq (quote a))` | `builtin: assq expects 2 arguments, got 1` |
| builtin | `(assq (quote a) (quote ()) 1)` | `builtin: assq expects 2 arguments, got 3` |
| builtin | `(assq (quote a) 5)` | `builtin: assq expects a list, got 5` |
| builtin | `(assq (quote a) (vector 1))` | `builtin: assq expects a list, got #(1)` |
| builtin | `(identity)` | `builtin: identity expects 1 argument, got 0` |
| builtin | `(identity 1 2)` | `builtin: identity expects 1 argument, got 2` |
| builtin | `(identity 1 2 3)` | `builtin: identity expects 1 argument, got 3` |
| builtin | `(compose)` | `builtin: compose expects 2 arguments, got 0` |
| builtin | `(compose car)` | `builtin: compose expects 2 arguments, got 1` |
| builtin | `(compose car cdr cdr)` | `builtin: compose expects 2 arguments, got 3` |
| builtin | `(compose 5 cdr)` | `builtin: compose expects a function, got 5` |
| builtin | `(compose 5 6)` | `builtin: compose expects a function, got 5` (the f check precedes the g check — f's value is named) |
| builtin | `(compose car 5)` | `builtin: compose expects a function, got 5` |
| builtin | `(compose m cdr)` (m a Macro) | `builtin: compose expects a function, got #<macro m>` (a Macro is not callable — the §v0.11 `handler-push!` contract) |
| builtin | `(const)` | `builtin: const expects 1 argument, got 0` |
| builtin | `(const 1 2)` | `builtin: const expects 1 argument, got 2` |
| builtin | `(const 1 2 3)` | `builtin: const expects 1 argument, got 3` |
| eval | `((compose car cdr) 5)` | `eval: cdr expects a list, got 5` (g's error propagates at call time — the §v0.2.7 apply precedent) |
| eval | `((compose car cdr) (quote (1 2)) (quote (3 4)))` | `eval: cdr expects 1 argument, got 2` (g receives ALL the arguments — the arity error names 2) |
| eval | `((compose car (lambda (x) (+ x 1))) 5)` | `eval: car expects a list, got 6` (f's error propagates at call time) |

(Non-errors that never throw: `(eq? 1 "a")` → `#f` — `eq?` has no type errors, any two values are valid; `(member 1 (quote ()))` → `#f`; `(assq (quote a) (quote ()))` → `#f`; `((const 7))` → `7` — the zero-argument call of a `const` result is legal.)

### v0.17.8 `examples/v17.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the two `define` lines print nothing, so the 14-line program yields exactly 12 stdout lines (one per `display`). File content (pinned):

```
; v17.sxpr — v0.17 feature tour (SPEC.md §v0.17)
; Run: node bin/sxpr.js examples/v17.sxpr
; Pinned expected stdout — exactly the 12 lines after this comment block:
; #t
; #t
; #t
; #t
; #f
; (b c)
; #f
; (b 2)
; #f
; 2
; 5
; 7

(display (eq? 1 1))
(display (eq? "a" "a"))
(display (eq? (quote a) (quote a)))
(define l (quote (1 2)))
(display (eq? l l))
(display (eq? (quote (1 2)) (quote (1 2))))
(display (member (quote b) (quote (a b c))))
(display (member (quote z) (quote (a b c))))
(display (assq (quote b) (quote ((a 1) (b 2)))))
(display (assq (quote z) (quote ((a 1) (b 2)))))
(define f (compose car cdr))
(display (f (quote (1 2 3))))
(display (identity 5))
(display ((const 7) 1 2 3))
```

Derivation notes: `(eq? 1 1)` → `#t` (number `===`); `(eq? "a" "a")` → `#t` (string `===`); `(eq? (quote a) (quote a))` → `#t` (same-name Syms); the `(define l (quote (1 2)))` line is silent per §5; `(eq? l l)` → `#t` (reference identity); `(eq? (quote (1 2)) (quote (1 2)))` → `#f` (two distinct array objects — `equal?` would answer `#t`); `(member (quote b) (quote (a b c)))` → `(b c)` (the sublist from the first `equal?` match); `(member (quote z) (quote (a b c)))` → `#f` (absent); `(assq (quote b) (quote ((a 1) (b 2))))` → `(b 2)` (the matching entry); `(assq (quote z) (quote ((a 1) (b 2))))` → `#f`; the `(define f (compose car cdr))` line is silent; `(f (quote (1 2 3)))` → `2` (g=cdr → `(2 3)`; f=car → `2`); `(identity 5)` → `5`; `((const 7) 1 2 3)` → `7` (the const result ignores its arguments).

### v0.17.9 v0.1–v0.16 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js` / `test/stringext.test.js` / `test/predicates.test.js` / `test/higher.test.js` / `test/json.test.js` / `test/listmut.test.js` / `test/hashext.test.js`: the 124 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen; v0.13's eight; v0.14's fifteen; v0.15's four; v0.16's six); the six v0.17 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `strArity`/`listArity`/`checkListArg`/`checkCallableB` are reused with their exact templates; `deepEqual` is untouched — `eq?` gets its own `eqValues`).
- `test/equal.test.js`: `equalFn` byte-identical → passes unchanged; the v0.11/v0.12 structural rules are untouched by `eq?` (the `eq?`-vs-`equal?` contrast rows live in `test/eq.test.js`).
- `test/assoc.test.js`: `assoc` byte-identical → passes unchanged; `assq` is a new key, not a redefinition (the §v0.6 entry keeps its `deepEqual` matching).
- `test/listext.test.js`: `memberQFn` byte-identical → passes unchanged; `member` is a new key with a different argument order (`x lst` vs `member?`'s `lst v`) — the v0.12 `member?` contract is unaffected.
- `test/handler.test.js` / `test/predicates.test.js` / `test/typeof.test.js`: `handlerPushFn`/`procedureQFn`/`typeOfFn` byte-identical → pass unchanged; the `compose`/`const` results are plain JS functions, so `handler-push!` accepts them and `type-of` answers `builtin` (the §v0.11 aliasing precedent: `(display (handler-push! display))` → `#<builtin>`).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the six new names join the sorted listing exactly as `installGlobals` defines them — the §v0.12–§v0.16 precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/eval.js` and every v0.1–v0.16 test/example: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v16 example captures.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`); `Sym`, `Closure`, `Vector` and `HashMap` are consumed by `test/eq.test.js` via `../src/ast.js` directly (the §v0.11 `test/equal.test.js` / §v0.10 `test/hash.test.js` direct-import precedent) — no barrel change.

## v0.18 — sort-by, group-by, deep-copy, curry

**Scope.** v0.18 adds exactly four features — **`sort-by`** (the key-function sibling of §v0.5 `sort`), **`group-by`** (key-function grouping returning an assoc list), **`deep-copy`** (recursive structural copy over the §3.1 value union) and **`curry`** (partial application returning a callable value — the third member of the §v0.17 `compose`/`const` callable-value family) — four new `BUILTIN_TABLE` entries (130 → 134), and nothing else. All four live in `src/builtins.js`. §1–§7 and §v0.2–§v0.17 remain in force verbatim; this section extends §3.10 (builtin table: 130 → 134 entries) and nothing else: no new value class, no new `format` case (the `curry` result renders as `#<builtin>` through the existing `typeof v === 'function'` branch — the §v0.17 `compose`/`const` precedent), no new error phase (every v0.18 builtin error uses the existing `'builtin'` phase; the only `eval`-phase errors v0.18 can surface are `apply`-path errors raised by a key function or a curried `f` at call time — the §v0.2.7 `map` precedent), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.17.

**Files touched by v0.18** (every other path in the tree stays byte-identical to v0.17):

| path | change |
|---|---|
| `src/builtins.js` | modify — four entries appended to `BUILTIN_TABLE` (130 → 134: `sort-by`, `group-by`, `deep-copy`, `curry`); the 130 existing entries and every existing module helper (`checkNumber`, `checkArity`, `fold`, `compare`, `listOp`, `carFn`, `cdrFn`, `consFn`, `strArity`, `listArity`, `checkString`, `checkListArg`, `checkFunction`, `renderArg`, `checkNumbers`, `typeName`, `stableMergeSort`, the module-level `write`/`installedEnv` pair and `getWriteSink`/`setWriteSink` exports, `HANDLERS`, `deepEqual`, `strCompare`, `gensymCounter`, `normalizeKey`, the vector check helpers `checkVectorArg`/`checkVectorIndex`/`checkVectorRange`, the v0.10 hash named consts, the v0.11 vector/handler named consts and `equalFn`/`vectorFn` family, `checkNumberB`/`checkIntegerB` and the v0.12 numeric named consts, the v0.12 list named consts and `typeOfFn`, the v0.13 string named consts, the v0.14 `predicateQ`/`checkCallableB`/`higherOrder` helpers and named consts, the v0.15 `toJsonValue`/`fromJsonValue` helpers and named consts, the v0.16 `listSetFn`/`listCopyFn`/hash named consts, and the v0.17 `eqValues`/`eqFn`/`memberFn`/`assqFn`/`identityFn`/`composeFn`/`constFn`) byte-identical incl. v0.1's pinned quirks; the only new module helper is `deepCopyValue` (§v0.18.3); `sort-by`/`group-by` reuse `listArity` + `checkCallableB` (the v0.2/v0.14 helpers — the §v0.11 `handler-push!` contract wording with the name replaced) and `apply` (the §v0.2.7 application path `map` uses); `group-by` also reuses the exported `deepEqual` (the §v0.6 `assoc` / §v0.12 `member?` / §v0.17 `member` matching rule) for key matching; `deep-copy` reuses `strArity` and the already-imported `Vector`/`HashMap` classes; `curry` reuses `checkCallableB` and `apply`; **no import changes** — `SxprError`, `format`, `Closure`, `Sym`, `Macro`, `Fiber`, `Watcher`, `HashMap`, `Vector`, `Environment` and `apply` are already imported |
| `test/wrangle.test.js` | create — `sort-by`: string-key sort (`(sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc")))` → `(a bb ccc)`), identity numeric sort, key function via a `compose` result, non-destructive proof (`define l`, sort, `l` unchanged), empty list, non-callable `f` error, non-list `lst` error, non-number/string key error (`(sort-by car (quote (((1) a) ((2) b))))` → key `(1)` → error), arity (§v0.18.1); `group-by`: even/odd partition, single group, empty → `()`, first-seen key order (`(group-by identity (quote (2 1 2)))` → `((2 (2 2)) (1 (1)))`), non-callable `f` error, non-list error, arity (§v0.18.2); `deep-copy`: primitives pass-through (number/string/boolean/Sym via direct + `runSource`), nested-list aliasing broken (the example case), Vector copy (new Vector, mutated inner), HashMap copy (values deep-copied, keys preserved), Closure/Fiber pass-through by reference, arity (§v0.18.3); `curry`: `((curry + 2) 5)` → `7`, `((curry list 1 2) 3)` → `(1 2 3)`, `((curry list 1 2))` → `(1 2)`, curry-of-compose, non-callable `f` error, zero-arg error, `f`-throws propagation, `type-of`/`procedure?` of the result (§v0.18.4) |
| `examples/v18.sxpr` | create — the §v0.18.6 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every v0.1–v0.17 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the four new names are auto-defined with no barrel or bin change (the §v0.13–§v0.17 precedent: `test/builtins.test.js` uses a fixed table and cannot break) |

**Name-collision check.** None of the four names is an existing `BUILTIN_TABLE` key (verified against the full 130-key table): `sort-by` is distinct from v0.5's `sort` — a different key, and `sort` keeps its `(sort lst cmp)` signature untouched while `sort-by` is the `(sort-by f lst)` key-function sibling in the `map`/`filter` argument order; `group-by` has no counterpart (`group` does not exist); `deep-copy` is distinct from v0.16's `list-copy` and `hash-copy` (different keys, recursive vs shallow semantics); `curry` has no v0.1–v0.17 counterpart. No rename is needed, and no existing program's lookup changes when the four join the table.

### v0.18.1 `sort-by` — key-function sort (src/builtins.js)

`(sort-by f lst)` — exactly two arguments (else `builtin: sort-by expects 2 arguments, got <n>` — the v0.2 `listArity` wording); `f` is checked **first** and must be callable — Closure or builtin function, the §v0.11 `handler-push!` contract wording via `checkCallableB` with the name replaced (else `builtin: sort-by expects a function, got <formatted value>`; a Macro is NOT callable); `lst` must be a list (else `builtin: sort-by expects a list, got <formatted value>` — the v0.2 `checkListArg` wording).

**Semantics (pinned).** Returns a **new** list ordered by the key `f(element)` — the original list is untouched. `f` is applied via the §v0.2.7 `apply` path `map` uses, **exactly once per element** (the keys are computed up front, before any comparison — contrast §v0.5 `sort`, whose comparator runs once per comparison). Every key must be a number or a string (else `builtin: sort-by: key must be number or string, got <formatted key>` — the first offending key, in element order, is the one named; the remaining elements' keys are never computed). Keys are compared with the JS `<` / `>` operators — numbers numerically, strings lexicographically; a number-vs-string key pair compares neither-less nor greater and is treated as equal (stability decides). The sort is **stable** via V8's `Array.prototype.sort` (stable in every V8 Node ≥ 18 ships) — equal keys preserve input order. Empty list → `()`. `f`'s errors propagate: `(sort-by (lambda (x) (error "k")) (quote (1)))` → `user: k`; a wrong-arity Closure `f` surfaces `eval: closure expects 2 argument(s), got 1` from `apply` (the §v0.2.7 precedent).

**Relationship to §v0.5 `sort` (pinned).** `sort` stays exactly as shipped — `(sort lst cmp)`, `stableMergeSort`, comparator called once per comparison — and `sort-by` does NOT reuse `stableMergeSort` (that helper stays untouched, used only by `sort`). `sort-by` is the key-function sibling: decorate each element with `f(element)`, sort the decorated pairs with V8's stable `Array#sort`, undecorate.

**Reference implementation (appended to `BUILTIN_TABLE`; the §v0.17 named-const precedent — existing entries byte-identical):**

```js
// v0.18 — key-function sort (the §v0.5 sort sibling). stableMergeSort (v0.5) is NOT
// reused here and stays untouched: sort-by decorates with f's keys and sorts via V8's
// stable Array.prototype.sort.
const sortByFn = (args) => {
  listArity('sort-by', args, 2); // `sort-by expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [f, lst] = args;
  checkCallableB('sort-by', f); // f checked BEFORE lst — pinned; `sort-by expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkListArg('sort-by', '', lst); // `sort-by expects a list, got <format(lst)>` — the v0.2 helper, exact match
  const decorated = lst.map((x) => { // f applied via the §v0.2.7 apply path map uses — exactly once per element, in order
    const key = apply(f, [x]);
    if (typeof key !== 'number' && typeof key !== 'string') {
      throw new SxprError('builtin', `sort-by: key must be number or string, got ${format(key)}`); // first offending key names itself
    }
    return [x, key];
  });
  decorated.sort((p, q) => (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0)); // V8 Array#sort — stable; < / > compare numbers numerically, strings lexicographically
  return decorated.map((p) => p[0]); // NEW array; the input list is never mutated
};
```

**Pinned value rows.** `(sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc")))` → `(a bb ccc)` (keys 2/1/3 → order a, bb, ccc; strings render unquoted inside the list per §3 `format`) · `(sort-by identity (quote (3 1 2)))` → `(1 2 3)` · `(sort-by (compose car identity) (quote ((2 b) (1 a))))` → `((1 a) (2 b))` (a `compose` result is a legal key function — the §v0.17 builtin-function value flows through `checkCallableB` and `apply`) · non-destructive: `(define l (quote (3 1 2)))` + `(sort-by identity l)` → `(1 2 3)` and `l` is still `(3 1 2)` (the result is a new array; `l` itself is never touched) · `(sort-by identity (quote ()))` → `()` · stability: `(sort-by (lambda (x) (if (< x 2) 0 1)) (quote (3 1 2)))` → `(1 3 2)` (keys 1/0/1 — the two key-1 elements 3 and 2 keep input order) · key error: `(sort-by car (quote (((1) a) ((2) b))))` → `builtin: sort-by: key must be number or string, got (1)` (f=car on the first element `((1) a)` yields the list key `(1)`; the second key `(2)` is never computed).

### v0.18.2 `group-by` — key-function grouping (src/builtins.js)

`(group-by f lst)` — exactly two arguments (else `builtin: group-by expects 2 arguments, got <n>` — the v0.2 `listArity` wording); `f` is checked **first** and must be callable (the §v0.11 `handler-push!` contract wording via `checkCallableB` with the name replaced; else `builtin: group-by expects a function, got <formatted value>`; a Macro is NOT callable); `lst` must be a list (else `builtin: group-by expects a list, got <formatted value>` — the v0.2 `checkListArg` wording).

**Semantics (pinned).** Returns an **assoc list**: entries `(key group...)` where `key` is `f(element)` and `group` is the list of all elements with that key. **Keys appear in first-seen order** (the order their keys were produced walking `lst` left to right); **elements within each group appear in original order**. `f` is applied via the §v0.2.7 `apply` path, exactly once per element, in order; `f`'s errors propagate. `f`'s result may be **any value** — it is used as the key datum as-is (no `normalizeKey`/hash-key restrictions: the result is an assoc list, not a HashMap; lists, vectors and closures are all legal keys). Key matching uses the exported `deepEqual` (the §v0.6 `assoc` / §v0.12 `member?` / §v0.17 `member` matching rule): an element joins the first existing entry whose key is `deepEqual` to `f(element)`; otherwise a new entry is appended. Empty list → `()`. Each entry is a fresh two-element list `[key, group]` (the §v0.6 `assoc` entry shape); each group is a fresh array carrying the original element references.

**Reference implementation:**

```js
// v0.18 — key-function grouping (the §v0.18.2 assoc-list builder). The result is an assoc
// list, not a HashMap — f's result is any value, matched via deepEqual (no normalizeKey).
const groupByFn = (args) => {
  listArity('group-by', args, 2); // `group-by expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [f, lst] = args;
  checkCallableB('group-by', f); // f checked BEFORE lst — pinned; `group-by expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkListArg('group-by', '', lst); // `group-by expects a list, got <format(lst)>` — the v0.2 helper, exact match
  const keys = [];
  const groups = [];
  for (const x of lst) {
    const key = apply(f, [x]); // the §v0.2.7 apply path — exactly once per element, in order; f's errors propagate
    const i = keys.findIndex((k) => deepEqual(k, key)); // key match: the exported deepEqual (the assoc/member? rule) — any value is a legal key
    if (i === -1) { keys.push(key); groups.push([x]); } // first-seen key order
    else groups[i].push(x);                            // elements within each group in original order
  }
  return keys.map((k, i) => [k, groups[i]]); // assoc list: entries (key group...) — the §v0.6 assoc entry shape
};
```

**Pinned value rows.** `(group-by (lambda (x) (if (even? x) (quote even) (quote odd))) (quote (1 2 3 4 5 6)))` → `((odd (1 3 5)) (even (2 4 6)))` (1 → `odd` is the first-seen key, 2 → `even` second; groups collect in original order) · `(group-by identity (quote (2 1 2)))` → `((2 (2 2)) (1 (1)))` (first-seen key order: 2 before 1; the two 2s join the first entry) · `(group-by identity (quote ()))` → `()` · single group: `(group-by identity (quote (7 7 7)))` → `((7 (7 7 7)))` · any-value keys: `(group-by car (quote (((a) 1) ((a) 2) ((b) 3))))` → `(((a) (1 2)) ((b) (3)))` (a list key `(a)` — legal because the result is an assoc list, not a HashMap) · `(group-by (compose car identity) (quote ((1 a) (1 b) (2 c))))` → `(((1) (a b)) ((2) (c)))` (a `compose` result as the key function).

### v0.18.3 `deep-copy` — recursive structural copy (src/builtins.js)

`(deep-copy v)` — exactly one argument (else `builtin: deep-copy expects 1 argument, got <n>` — the v0.13 `strArity` wording); `v` is any value. `deep-copy` has no type errors — every value in the §3.1 union is a legal argument.

**The copy table (pinned, exhaustive over the §3.1 value union):**

| `v` | result |
|---|---|
| number / string / boolean / Sym | `v` itself — immutable primitives (the `deepEqual`/`eqValues` value-identity types; a copy would be indistinguishable) |
| Array (list) | **new** Array whose elements are each `deep-copy`ed (recursively) — aliasing is broken at every level |
| Vector | **new** `Vector` whose `items` are each `deep-copy`ed (recursively) |
| HashMap | **new** `HashMap` with the same keys and deep-copied values — each stored `[k, v]` pair is rebuilt as `[k, deep-copy(v)]` under the same tag; the stored key datum is reused as-is (keys are immutable primitives per `normalizeKey`, so copying them is a no-op) |
| Closure / Macro / Fiber / Watcher / builtin function | `v` itself — reference (no meaningful copy; the §v0.17 `compose`/`const`/`curry` results and every other callable pass through identically) |

`list-copy` and `hash-copy` (v0.16) stay shallow and untouched — `deep-copy` is the recursive sibling and does NOT reuse them.

**Aliasing proof (pinned — the example case).** `(define l (quote ((1 2) (3))))` + `(define c (deep-copy l))` + `(list-set! (car c) 0 9)` → `(9 2)` and `(car l)` → `(1 2)`: `c` is a new array whose first element is a new array `[1, 2]`; mutating it never reaches `l`'s inner array.

**Reference implementation:**

```js
// v0.18 — recursive structural copy (the §v0.18.3 value table). list-copy/hash-copy (v0.16)
// stay shallow and untouched; deep-copy recurses through Array/Vector/HashMap structure.
function deepCopyValue(v) {
  if (Array.isArray(v)) return v.map((el) => deepCopyValue(el)); // NEW array, every element copied
  if (v instanceof Vector) return new Vector(v.items.map((el) => deepCopyValue(el))); // NEW Vector, items copied
  if (v instanceof HashMap) { // NEW HashMap; stored key datums reused as-is (immutable primitives), values copied
    const copy = new HashMap();
    for (const [tag, entry] of v.map.entries()) copy.map.set(tag, [entry[0], deepCopyValue(entry[1])]);
    return copy;
  }
  return v; // number/string/boolean/Sym — immutable primitives, v itself; Closure/Macro/Fiber/Watcher/builtin function — reference (no meaningful copy)
}
const deepCopyFn = (args) => {
  strArity('deep-copy', args, 1); // `deep-copy expects 1 argument, got <n>` — the v0.13 helper, exact match
  return deepCopyValue(args[0]);
};
```

**Pinned value rows.** `(deep-copy 5)` → `5` · `(deep-copy "ab")` → `ab` · `(deep-copy #t)` → `#t` · `(deep-copy (quote a))` → `a` (the same Sym value) · `(define l (quote ((1 2) (3))))` + `(define c (deep-copy l))` → `c` is a new array (`eq?` vs `l` → `#f`), `(car c)` deep-equals `(1 2)` but is not the same array object (`eq?` → `#f`) · `(define v (vector (quote (1 2)) 3))` + `(define c (deep-copy v))` → `c instanceof Vector`, `eq?` vs `v` → `#f`, `(vector-ref c 0)` → `(1 2)` (a fresh copy of the inner list) · `(define h (hash))` + `(hash-set! h (quote a) (quote (1 2)))` + `(define c (deep-copy h))` → `(hash-ref c (quote a))` → `(1 2)` (a fresh copy), `(hash-keys c)` → `(a)` (keys preserved) · `(define f (fiber (yield 1)))` + `(deep-copy f)` → the same Fiber reference (`eq?` → `#t`) · `(define g (curry list 1))` + `(deep-copy g)` → the same builtin reference (`eq?` → `#t`).

### v0.18.4 `curry` — partial application returning a callable value (src/builtins.js)

`(curry f x ...)` — **at least one** argument (else `builtin: curry expects at least 1 argument, got 0` — the `min`/`max` "at least 1 … got 0" template, phase `'builtin'`; with one or more arguments there is no arity error); `f` must be callable — Closure or builtin function, the §v0.11 `handler-push!` contract wording via `checkCallableB` with the name replaced (else `builtin: curry expects a function, got <formatted value>`; a Macro is NOT callable). The remaining arguments (`x ...`, zero or more) are the **curried arguments**.

Returns a **builtin function** (plain JS function — `type-of` → `builtin`, `format` → `#<builtin>`, `procedure?` → `#t`, `handler-push!` accepts it — the §v0.17 `compose`/`const` callable contract) that, applied to any arguments, calls `f` with `(curried args ++ applied args)` via the §v0.2.7 `apply` path `map` uses. Errors from `f` propagate at call time, not at curry time.

```js
// v0.18 — partial application (the §v0.17 compose/const callable contract).
const curryFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'curry expects at least 1 argument, got 0'); // the min/max "at least 1 … got 0" template, phase builtin — the only arity error curry can produce
  const [f, ...pre] = args;
  checkCallableB('curry', f); // `curry expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  return (fnArgs) => apply(f, [...pre, ...fnArgs]); // curried args ++ applied args — the §v0.2.7 apply path map uses
};
```

**Pinned rows.** `((curry + 2) 5)` → `7` (apply(+, [2, 5])) · `((curry list 1 2) 3)` → `(1 2 3)` (apply(list, [1, 2, 3])) · `((curry list 1 2))` → `(1 2)` (zero applied arguments — the curried arguments alone) · curry-of-compose: `(define f (curry (compose car cdr) (quote (1 2 3))))` + `(f)` → `2` (a `compose` result is a legal `f`; the curried argument list `[[1, 2, 3]]` flows through `apply` to the builtin) · `(curry 5)` → `builtin: curry expects a function, got 5` · `(curry)` → `builtin: curry expects at least 1 argument, got 0` · f-throws at call time: `((curry (lambda (x) (error "k")) 1))` → `user: k` · f-arity at call time: `((curry car (quote (1)) 2))` → `eval: car expects 1 argument, got 2` (f receives curried ++ applied — the §v0.17 compose arity precedent) · `env.get('type-of')([curried])` → `'builtin'` · `env.get('procedure?')([curried])` → `#t` · `(handler-push! curried)` → returns it (`#<builtin>` — the §v0.11 aliasing precedent).

### v0.18.5 Exact-errors table (every v0.18 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(sort-by)` | `builtin: sort-by expects 2 arguments, got 0` |
| builtin | `(sort-by identity)` | `builtin: sort-by expects 2 arguments, got 1` |
| builtin | `(sort-by identity (quote ()) 1)` | `builtin: sort-by expects 2 arguments, got 3` |
| builtin | `(sort-by 5 (quote ()))` | `builtin: sort-by expects a function, got 5` |
| builtin | `(sort-by 5 6)` | `builtin: sort-by expects a function, got 5` (the f check precedes the lst check — f's value is named) |
| builtin | `(sort-by m (quote ()))` (m a Macro) | `builtin: sort-by expects a function, got #<macro m>` (a Macro is not callable — the §v0.11 `handler-push!` contract) |
| builtin | `(sort-by identity 5)` | `builtin: sort-by expects a list, got 5` |
| builtin | `(sort-by identity (vector 1))` | `builtin: sort-by expects a list, got #(1)` |
| builtin | `(sort-by identity "ab")` | `builtin: sort-by expects a list, got ab` |
| builtin | `(sort-by car (quote (((1) a) ((2) b))))` | `builtin: sort-by: key must be number or string, got (1)` (the first key computed throws; the second key `(2)` is never reached) |
| builtin | `(sort-by identity (quote (1 a)))` | `builtin: sort-by: key must be number or string, got a` (a Sym key) |
| builtin | `(sort-by identity (quote (1 #t)))` | `builtin: sort-by: key must be number or string, got #t` |
| builtin | `(sort-by identity (quote (1 (2))))` | `builtin: sort-by: key must be number or string, got (2)` |
| builtin | `(sort-by identity (quote (1 (vector 2))))` | `builtin: sort-by: key must be number or string, got #(2)` |
| eval | `(sort-by (lambda (x y) x) (quote (1)))` | `eval: closure expects 2 argument(s), got 1` (f's arity error via `apply` — the §v0.2.7 precedent) |
| user | `(sort-by (lambda (x) (error "k")) (quote (1)))` | `user: k` (f's error propagates) |
| builtin | `(group-by)` | `builtin: group-by expects 2 arguments, got 0` |
| builtin | `(group-by identity)` | `builtin: group-by expects 2 arguments, got 1` |
| builtin | `(group-by identity (quote ()) 1)` | `builtin: group-by expects 2 arguments, got 3` |
| builtin | `(group-by 5 (quote ()))` | `builtin: group-by expects a function, got 5` |
| builtin | `(group-by 5 6)` | `builtin: group-by expects a function, got 5` (the f check precedes the lst check) |
| builtin | `(group-by m (quote ()))` (m a Macro) | `builtin: group-by expects a function, got #<macro m>` |
| builtin | `(group-by identity 5)` | `builtin: group-by expects a list, got 5` |
| builtin | `(group-by identity (vector 1))` | `builtin: group-by expects a list, got #(1)` |
| eval | `(group-by (lambda (x y) x) (quote (1)))` | `eval: closure expects 2 argument(s), got 1` |
| user | `(group-by (lambda (x) (error "k")) (quote (1)))` | `user: k` |
| builtin | `(deep-copy)` | `builtin: deep-copy expects 1 argument, got 0` |
| builtin | `(deep-copy 1 2)` | `builtin: deep-copy expects 1 argument, got 2` |
| builtin | `(deep-copy 1 2 3)` | `builtin: deep-copy expects 1 argument, got 3` |
| builtin | `(curry)` | `builtin: curry expects at least 1 argument, got 0` |
| builtin | `(curry 5)` | `builtin: curry expects a function, got 5` |
| builtin | `(curry 5 6)` | `builtin: curry expects a function, got 5` (arity passes — two arguments satisfy "at least 1" — then the f check throws) |
| builtin | `(curry m)` (m a Macro) | `builtin: curry expects a function, got #<macro m>` |
| eval | `((curry car (quote (1)) 2))` | `eval: car expects 1 argument, got 2` (f receives curried ++ applied args — the §v0.17 compose arity precedent) |
| user | `((curry (lambda (x) (error "k")) 1))` | `user: k` (f's error propagates at call time) |

(Non-errors that never throw: `(sort-by identity (quote ()))` → `()`; `(group-by identity (quote ()))` → `()`; `(curry list)` → a builtin value (one argument is legal); `((curry list 1 2))` → `(1 2)`; `(deep-copy 5)` → `5` — `deep-copy` has no type errors, any value is a legal argument.)

### v0.18.6 `examples/v18.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the three `define` lines print nothing, so the 11-line program yields exactly 8 stdout lines (one per `display`). File content (pinned):

```
; v18.sxpr — v0.18 feature tour (SPEC.md §v0.18)
; Run: node bin/sxpr.js examples/v18.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (a bb ccc)
; (1 2 3)
; ((odd (1 3 5)) (even (2 4 6)))
; ()
; (9 2)
; (1 2)
; 7
; (1 2 3)

(display (sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc"))))
(display (sort-by identity (quote (3 1 2))))
(display (group-by (lambda (x) (if (even? x) (quote even) (quote odd))) (quote (1 2 3 4 5 6))))
(display (group-by identity (quote ())))
(define l (quote ((1 2) (3))))
(define c (deep-copy l))
(display (list-set! (car c) 0 9))
(display (car l))
(define add2 (curry + 2))
(display (add2 5))
(display ((curry list 1 2) 3))
```

Derivation notes: `(sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc")))` → `(a bb ccc)` (keys 2/1/3 → a, bb, ccc; strings render unquoted inside the list per §3 `format`); `(sort-by identity (quote (3 1 2)))` → `(1 2 3)`; `(group-by (lambda (x) (if (even? x) (quote even) (quote odd))) (quote (1 2 3 4 5 6)))` → `((odd (1 3 5)) (even (2 4 6)))` (1 → `odd` is the first-seen key, 2 → `even` second; groups collect in original order); `(group-by identity (quote ()))` → `()`; the two `define` lines around the `deep-copy` are silent per §5; `(list-set! (car c) 0 9)` mutates the copy's inner list → `(9 2)` (the v0.16 aliasing rule — `list-set!` returns the same array); `(car l)` → `(1 2)` (the original's inner list is untouched — the §v0.18.3 aliasing proof); the `(define add2 (curry + 2))` line is silent; `(add2 5)` → `7` (apply(+, [2, 5])); `((curry list 1 2) 3)` → `(1 2 3)`.

### v0.18.7 v0.1–v0.17 compatibility matrix

- `test/builtins.test.js` / `test/stdlib.test.js` / `test/numlib.test.js` / `test/io.test.js` / `test/parseint.test.js` / `test/sort.test.js` / `test/strings.test.js` / `test/assoc.test.js` / `test/gensym.test.js` / `test/conversions.test.js` / `test/mutate.test.js` / `test/watch.test.js` / `test/hash.test.js` / `test/vector.test.js` / `test/equal.test.js` / `test/handler.test.js` / `test/numext.test.js` / `test/listext.test.js` / `test/typeof.test.js` / `test/stringext.test.js` / `test/predicates.test.js` / `test/higher.test.js` / `test/json.test.js` / `test/listmut.test.js` / `test/hashext.test.js` / `test/eq.test.js` / `test/combinators.test.js`: the 130 existing entries and every existing helper are reproduced **verbatim** inside `src/builtins.js` (v0.1's 17 with `eval`-phase strings and pinned quirks — `cons(1,[2])` formatting `a`, `car([])`/`cdr([])` zero-arg-check-first; v0.2's 12 and v0.3's 7 with `renderArg`; v0.4's `parse-int` `-0` → `0`; v0.5's `sort`/`error`; v0.6's `assoc` and five string comparisons; v0.7's `gensym`; v0.8's four; v0.9's five; v0.10's seven; v0.11's eleven; v0.12's eighteen; v0.13's eight; v0.14's fifteen; v0.15's four; v0.16's six; v0.17's six); the four v0.18 entries are appended → all pass unchanged (`test/builtins.test.js` uses a fixed table, so appending cannot break it; `strArity`/`listArity`/`checkListArg`/`checkCallableB` are reused with their exact templates; `deepEqual` is untouched — `group-by` consumes it, `deep-copy` gets its own `deepCopyValue`).
- `test/sort.test.js`: `sort` and `stableMergeSort` byte-identical → pass unchanged; `sort-by` is a new key and does not reuse `stableMergeSort` (the v0.5 `sort` contract — `(sort lst cmp)` — is unaffected).
- `test/listmut.test.js`: `listSetFn`/`listCopyFn` byte-identical → pass; the v18 example's `(list-set! (car c) 0 9)` exercises `list-set!` on a fresh copy; `deep-copy` is a new key (recursive vs `list-copy`'s shallow copy).
- `test/hash.test.js` / `test/hashext.test.js`: `hashCopyFn` byte-identical → passes; `deep-copy` is a new key; `group-by` returns an assoc list, not a HashMap, and never touches `normalizeKey`.
- `test/combinators.test.js`: `composeFn`/`constFn`/`identityFn` byte-identical → pass; `curry` is a new key; the curry-of-compose row lives in `test/wrangle.test.js`.
- `test/typeof.test.js` / `test/predicates.test.js` / `test/handler.test.js`: `typeOfFn`/`procedureQFn`/`handlerPushFn` byte-identical → pass; the `curry` result is a plain JS function, so `type-of` answers `builtin`, `procedure?` answers `#t`, and `handler-push!` accepts it (the §v0.17 `compose`/`const` precedent).
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output byte-identical (the four new names join the sorted listing exactly as `installGlobals` defines them — the §v0.12–§v0.17 precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts are unaffected.
- `src/eval.js` and every v0.1–v0.17 test/example: `src/eval.js` untouched → all pass unchanged, including `(down 20000)` → `0`, `(boom 0)` → `eval: maximum recursion depth exceeded`, and the v02–v17 example captures.
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `format`); `Sym`, `Closure`, `Vector`, `HashMap` and `Fiber` are consumed by `test/wrangle.test.js` via `../src/ast.js` directly (the §v0.11 `test/equal.test.js` / §v0.17 `test/eq.test.js` direct-import precedent) — no barrel change.

## v0.19 — string-upcase, string-downcase, number->string, when/unless

**Scope.** v0.19 adds exactly four features — **`string-upcase`** and **`string-downcase`** (two new `BUILTIN_TABLE` entries, 134 → 136, completing the §v0.13 string family: reverse/trim/split/join/indexof/replace gain case ops), **`number->string`** (the §v0.8.1 conversion entry, re-pinned here into the conversion-trio contract — `symbol->string` / `string->number` / `number->string` — and preserved byte-for-byte, not re-added), and **`when`/`unless`** (the §v0.2 forms, given explicit `case` clauses in both `runLoop` and `evalGen` — the §v0.16 `let*`/`letrec` named-case pattern — with the not-taken result changed from `#f` to `()`) — two new `BUILTIN_TABLE` entries, two new `switch` cases per switch, and nothing else. §1–§7 and §v0.2–§v0.18 remain in force verbatim; this section extends §3.10 (builtin table: 134 → 136 entries) and supersedes the §v0.2.4 not-taken rule (`#f` → `()`, §v0.19.3); it adds no new value class, no new `format` case, no new error phase (every v0.19 builtin error uses the existing `'builtin'` phase; the only `eval`-phase errors are the two arity throws), no new guard constant, and `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.18.

**Files touched by v0.19** (every other path in the tree stays byte-identical to v0.18):

| path | change |
|---|---|
| `src/builtins.js` | modify — two entries appended to `BUILTIN_TABLE` (134 → 136: `string-upcase`, `string-downcase`); the 134 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries are the §v0.19.1 named consts `stringUpcaseFn`/`stringDowncaseFn` (the §v0.13 named-const precedent) built on `strArity` + `checkString`; `number->string` is NOT re-added or refactored — the existing §v0.8.1 inline entry already matches the §v0.19.2 contract byte-for-byte (its inline arity/type wording is exactly what `strArity('number->string', args, 1)` / `checkNumberB('number->string', n)` emit, and `String(n)` is exactly what `format` renders for numbers — `src/ast.js` renders numbers via `String(v)`); **no import changes** |
| `src/eval.js` | modify — in BOTH `runLoop` and `evalGen`, the shared `default:` clause that has implemented `when`/`unless` since v0.2 is replaced by explicit `case 'when':` and `case 'unless':` clauses (the §v0.16 `let*`/`letrec` named-case pattern; the two switches' clauses are exact mirrors — parity is mandatory); the not-taken result changes from `false` to `[]` (the `(quote ())` value); taken-with-empty-body keeps the `(begin)` → `false` rule; the other 25 cases, the lifted helpers (`evalLetStar`/`evalLetRec`/`evalDo`/`makeFiber`/`resumeFiber` + their `*Gen` mirrors), `SPECIAL_FORMS` (both names already present since v0.2 — the list is unchanged), the guard constants and every export byte-identical |
| `test/casing.test.js` | create — the §v0.19.1/§v0.19.2 battery: `string-upcase`/`string-downcase` direct-call value + error rows (the §v0.13 `test/stringext.test.js` `env.get(name)(args)` pattern) plus `runSource` display rows; `number->string` value rows incl. the `format`-parity assertion, type + arity error rows |
| `test/control.test.js` | create — the §v0.19.3 battery: `when`/`unless` value + arity rows via `runSource`, and the §v0.16 `test/letforms.test.js` parity pattern — every row additionally driven through `evalGen` via `(define f (fiber <src>)) (resume f)` and compared to the `evaluate` result |
| `test/tco.test.js` | modify — the two not-taken rows in the `when/unless` test change expected value from `false` to `[]` (`assert.equal(run('(when #f 1)').results[0], false)` → `assert.deepEqual(run('(when #f 1)').results[0], [])`; same for `(unless #t)`); the taken rows and the two arity throws byte-identical; the rest of the file byte-identical (the v0.19 `()` result is what §v0.19.3 pins; `node:assert/strict`'s `equal` is strict, so `[]` cannot pass an `equal(…, false)` pin) |
| `examples/v19.sxpr` | create — the §v0.19.5 program; header comment pins the 8-line expected stdout |
| `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.18 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the two new names are auto-defined with no barrel or bin change (the §v0.13–§v0.18 precedent) |

**Name-collision check.** `string-upcase` and `string-downcase` are NOT existing `BUILTIN_TABLE` keys (verified against the full 134-key table): v0.2's `str-upcase`/`str-downcase` are distinct keys with the same JS semantics and coexist unchanged (the §v0.18 `sort`/`sort-by` precedent — different keys, no rename, no delegation). `number->string` IS an existing key (§v0.8.1) — v0.19 adds no new entry for it; the §v0.19.2 contract restates the shipped behavior, and the existing entry's wording is byte-identical to the §v0.13 `strArity` / §v0.12 `checkNumberB` templates with the name replaced, so no refactor is needed or allowed. `when`/`unless` are already in `SPECIAL_FORMS` (v0.2) — v0.19 adds no list entries; it replaces their shared `default:` implementation with explicit cases. No existing program's lookup changes.

### v0.19.1 `string-upcase` / `string-downcase` — case ops (src/builtins.js)

`(string-upcase s)` / `(string-downcase s)` — exactly one argument each (else `builtin: string-upcase expects 1 argument, got <n>` / `builtin: string-downcase expects 1 argument, got <n>` — the §v0.13 `strArity` wording); `s` must be a string (else `builtin: string-upcase expects a string, got <formatted value>` / `builtin: string-downcase expects a string, got <formatted value>` — the §v0.13 `checkString` wording). The arity check runs **before** the type check, the §v0.13 `string-reverse` contract. `Sym`, number and list arguments error — **no auto-stringify** (the §v0.13 `string-reverse` contract). Returns a **new** string via JS `toUpperCase()` / `toLowerCase()`; empty string → empty string; digits, spaces and punctuation are untouched; idempotent (`(string-upcase (string-upcase s))` ≡ `(string-upcase s)`). Completes the §v0.13 string family (reverse/trim/split/join/indexof/replace gain case ops).

**Relationship to §v0.2 `str-upcase`/`str-downcase` (pinned).** The v0.2 entries stay byte-identical and coexist — `string-upcase` is a distinct key with identical JS semantics (the §v0.18 `sort`/`sort-by` coexistence precedent).

**Reference implementation (appended to `BUILTIN_TABLE` after `'curry'`; the §v0.13 named-const precedent — existing entries byte-identical):**

```js
// v0.19 — case ops completing the §v0.13 string family. The v0.2 str-upcase/str-downcase
// entries stay byte-identical and coexist (the §v0.18 sort/sort-by precedent).
const stringUpcaseFn = (args) => {
  strArity('string-upcase', args, 1); // `string-upcase expects 1 argument, got <n>` — the v0.13 helper, exact match
  checkString('string-upcase', args[0]); // `string-upcase expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].toUpperCase(); // JS toUpperCase — ASCII case flip; digits/spaces/punctuation untouched
};

const stringDowncaseFn = (args) => {
  strArity('string-downcase', args, 1); // `string-downcase expects 1 argument, got <n>` — the v0.13 helper, exact match
  checkString('string-downcase', args[0]); // `string-downcase expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].toLowerCase(); // JS toLowerCase
};
```

Table entries (appended after `'curry': constFn,`): `'string-upcase': stringUpcaseFn,` · `'string-downcase': stringDowncaseFn,`

**Pinned value rows.** `(string-upcase "HeLLo W4rld")` → `HELLO W4RLD` (digits/spaces untouched) · `(string-upcase "")` → `""` · idempotence: `(string-upcase (string-upcase "HeLLo"))` → `HELLO` · `(string-downcase "HeLLo W4rld")` → `hello w4rld` · `(string-downcase "")` → `""` · `(display (string-upcase (quote "HeLLo W4rld")))` prints `HELLO W4RLD` (strings render raw per §3 `format`).

### v0.19.2 `number->string` — the §v0.8.1 entry, re-pinned (src/builtins.js)

`(number->string n)` — exactly one argument (else `builtin: number->string expects 1 argument, got <n>` — the §v0.13 `strArity` wording); `n` must be a number (else `builtin: number->string expects a number, got <formatted value>` — the §v0.12 `checkNumberB` wording; arity before type). Returns the string form of `n` **exactly as `format` renders numbers** — `42` → `"42"`, `-3.5` → `"-3.5"`, `0` → `"0"` (`format` renders numbers via `String(v)` per `src/ast.js`, so the shipped `String(n)` return is exactly the `format` rendering; `Infinity` → `"Infinity"`, `NaN` → `"NaN"`, `-0` → `"0"` follow from `String` — the §v0.8.1 pins). Completes the conversion trio (`symbol->string` §v0.13, `string->number` §v0.13, `number->string` §v0.8).

**Provenance (pinned).** The entry already exists in `BUILTIN_TABLE` since §v0.8.1 and is preserved **byte-for-byte** — its inline arity/type wording is exactly what `strArity('number->string', args, 1)` / `checkNumberB('number->string', n)` emit, so v0.19 neither re-adds nor refactors it (the "preserve every existing builtin byte-for-byte" rule). The shipped entry:

```js
'number->string': (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `number->string expects 1 argument, got ${args.length}`);
  const [n] = args;
  if (typeof n !== 'number') throw new SxprError('builtin', `number->string expects a number, got ${format(n)}`);
  return String(n);
},
```

**Pinned value rows.** `(number->string 42)` → `42` · `(number->string -3.5)` → `-3.5` · `(number->string 0)` → `0` · `format` parity: `env.get('number->string')([n]) === format(n)` for every number tested (the §3 `format` number rule) · `(display (number->string 42))` prints `42`.

### v0.19.3 `when` / `unless` — explicit cases, `()` replaces `#f` (src/eval.js)

`(when test body …)` / `(unless test body …)` — the forms exist in `SPECIAL_FORMS` since v0.2, implemented by the shared `default:` clause of both switches. v0.19 replaces that shared clause with explicit `case 'when':` and `case 'unless':` clauses in **both** `runLoop` and `evalGen` (the §v0.16 `let*`/`letrec` named-case pattern — the two switches' clauses are exact mirrors, parity is mandatory), and changes the **not-taken** result from `false` to `[]` (the `(quote ())` value):

- **Arity** (the file's existing special-form arity template with the name replaced): `(when)` → `eval: when expects at least 1 argument, got 0`; `(unless)` → `eval: unless expects at least 1 argument, got 0`. The check is `expr.length < 2` — the test is required, the body is not (the v0.2 rule, pinned by `test/tco.test.js`).
- **Truthiness**: the §v0.2 `if` rule — anything except `#f` is truthy (`0` and `""` are truthy). `when` takes the body when the test `!== false`; `unless` when the test `=== false`.
- **Taken**: body forms evaluate left-to-right via the existing begin/implicit-progn path (all but the last via `evalOperand` / `yield* evalOperandGen`; the last is the TCO tail in both switches) and the **last** value is returned. Taken with an empty body (`(when #t)`) → `false` — the `(begin)` → `false` rule, unchanged from v0.2.
- **Not taken**: returns `[]` — the `(quote ())` value (the v0.19 change; v0.2–v0.18 returned `false`).
- **No new scope**: the body runs in the current frame — body definitions/mutations are visible after the form (the v0.2 rule).

**Supersession (pinned).** The §v0.2.4 equivalence `(when test body…) ≡ (cond (test body…))` / `(unless test body…) ≡ (cond ((not test) body…))` held for v0.2–v0.18 (a no-match `cond` yields `#f`). v0.19 diverges: the not-taken result becomes `()`. Consequences pinned: `examples/v02.sxpr`'s line `(display (unless (> 3 2) "no"))` now prints `()` (the §v0.2.9 header's line-14 `#f` is superseded by `()` from v0.19 onward — the file itself is byte-identical; only its rendered stdout changes); `test/tco.test.js`'s two not-taken rows move from `false` to `[]` (the file is in v0.19's touched set — `node:assert/strict`'s `equal` is strict, so `[]` cannot pass an `equal(…, false)` pin).

**Reference implementation — `runLoop` (the `default:` clause replaced; `evalGen` mirrors it with `yield* evalOperandGen` at every `evalOperand` site):**

```js
case 'when': {
  // (when test body…) — v0.19: explicit case replacing the v0.2–v0.18 shared
  // default implementation. Arity template unchanged; v0.2 truthiness; the
  // NOT-taken result is now the empty list [] (was false); taken-with-empty-body
  // keeps the (begin) → false rule; taken body: all but last via evalOperand,
  // last is the TCO tail (the v0.2 tail rule).
  if (expr.length < 2) {
    throw new SxprError('eval', `when expects at least 1 argument, got ${expr.length - 1}`);
  }
  if (evalOperand(expr[1], frame) === false) {
    return []; // v0.19: the not-taken result is () — was false
  }
  if (expr.length === 2) {
    return false; // taken, empty body — the (begin) → false rule, unchanged
  }
  for (let i = 2; i <= expr.length - 2; i++) {
    evalOperand(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
case 'unless': {
  // (unless test body…) — the mirror: the body runs when the test IS false;
  // a truthy test returns [].
  if (expr.length < 2) {
    throw new SxprError('eval', `unless expects at least 1 argument, got ${expr.length - 1}`);
  }
  if (evalOperand(expr[1], frame) !== false) {
    return []; // v0.19: the not-taken result is () — was false
  }
  if (expr.length === 2) {
    return false; // taken, empty body — the (begin) → false rule, unchanged
  }
  for (let i = 2; i <= expr.length - 2; i++) {
    evalOperand(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
```

**Reference implementation — `evalGen` (exact mirror of the two clauses above):**

```js
case 'when': {
  // (when test body…) — v0.19: the generator mirror of the runLoop case; every
  // evalOperand site becomes yield* evalOperandGen; same checks, same returns.
  if (expr.length < 2) {
    throw new SxprError('eval', `when expects at least 1 argument, got ${expr.length - 1}`);
  }
  if ((yield* evalOperandGen(expr[1], frame)) === false) {
    return []; // v0.19: the not-taken result is () — was false
  }
  if (expr.length === 2) {
    return false; // taken, empty body — the (begin) → false rule, unchanged
  }
  for (let i = 2; i <= expr.length - 2; i++) {
    yield* evalOperandGen(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
case 'unless': {
  // (unless test body…) — the mirror.
  if (expr.length < 2) {
    throw new SxprError('eval', `unless expects at least 1 argument, got ${expr.length - 1}`);
  }
  if ((yield* evalOperandGen(expr[1], frame)) !== false) {
    return []; // v0.19: the not-taken result is () — was false
  }
  if (expr.length === 2) {
    return false; // taken, empty body — the (begin) → false rule, unchanged
  }
  for (let i = 2; i <= expr.length - 2; i++) {
    yield* evalOperandGen(expr[i], frame);
  }
  expr = expr[expr.length - 1];
  continue;
}
```

**Pinned value rows.** `(when #t 1 2)` → `2` (last body value) · `(when #f 1)` → `()` · `(when 0 "z")` → `z` and `(when "" 7)` → `7` (`0` and `""` truthy per the §v0.2 `if` rule) · `(define x 5)` + `(when #t (set! x 6))` + `x` → `6` (multi-body side effects — `set!` visible after the form, no new scope) · `(when #t (when #t 1 2) 3)` → `3` (nested) · `(when #t)` → `#f` (taken, empty body — the `(begin)` rule) · `(unless #f 1 2)` → `2` · `(unless #t 1)` → `()` · `(unless #t)` → `()` · `(unless #f)` → `#f` (taken, empty body) · `(unless "" 9)` → `()` (`""` truthy → not taken) · `(unless #f 9)` → `9`.

### v0.19.4 Exact-errors table (every v0.19 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `(string-upcase)` | `builtin: string-upcase expects 1 argument, got 0` |
| builtin | `(string-upcase "a" "b")` | `builtin: string-upcase expects 1 argument, got 2` |
| builtin | `(string-upcase 5)` | `builtin: string-upcase expects a string, got 5` |
| builtin | `(string-upcase (quote foo))` | `builtin: string-upcase expects a string, got foo` |
| builtin | `(string-upcase (quote (a)))` | `builtin: string-upcase expects a string, got (a)` |
| builtin | `(string-downcase)` | `builtin: string-downcase expects 1 argument, got 0` |
| builtin | `(string-downcase "a" "b")` | `builtin: string-downcase expects 1 argument, got 2` |
| builtin | `(string-downcase 5)` | `builtin: string-downcase expects a string, got 5` |
| builtin | `(string-downcase (quote foo))` | `builtin: string-downcase expects a string, got foo` |
| builtin | `(string-downcase (quote (a)))` | `builtin: string-downcase expects a string, got (a)` |
| builtin | `(number->string)` | `builtin: number->string expects 1 argument, got 0` |
| builtin | `(number->string 1 2)` | `builtin: number->string expects 1 argument, got 2` |
| builtin | `(number->string "x")` | `builtin: number->string expects a number, got x` |
| builtin | `(number->string #t)` | `builtin: number->string expects a number, got #t` |
| builtin | `(number->string (quote (1)))` | `builtin: number->string expects a number, got (1)` |
| builtin | `(number->string (quote foo))` | `builtin: number->string expects a number, got foo` |
| eval | `(when)` | `eval: when expects at least 1 argument, got 0` |
| eval | `(unless)` | `eval: unless expects at least 1 argument, got 0` |

(Non-errors that never throw: `(string-upcase "")` → `""`; `(string-downcase "")` → `""`; `(number->string 0)` → `"0"`; `(when #f 1)` → `()`; `(unless #t 1)` → `()`; `(when #t)` → `#f`; `(unless #f)` → `#f` — the taken-empty-body rule.)

### v0.19.5 `examples/v19.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` so the §5 echo rule adds nothing; the single `define` line prints nothing, so the 9-line program yields exactly 8 stdout lines (one per `display`). File content (pinned):

```
; v19.sxpr — v0.19 feature tour (SPEC.md §v0.19)
; Run: node bin/sxpr.js examples/v19.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; HELLO W4RLD
; hello w4rld
; 42
; -3.5
; 7
; ()
; not-big
; 3

(display (string-upcase (quote "HeLLo W4rld")))
(display (string-downcase (quote "HeLLo W4rld")))
(display (number->string 42))
(display (number->string -3.5))
(define x 5)
(display (when (> x 3) (quote big) 7))
(display (when (< x 3) (quote small)))
(display (unless (> x 10) (quote not-big)))
(display (unless (> x 10) 1 2 3))
```

Derivation notes: `(string-upcase (quote "HeLLo W4rld"))` → `"HELLO W4RLD"` (display renders the string raw per §3 `format`); `(string-downcase (quote "HeLLo W4rld"))` → `"hello w4rld"`; `(number->string 42)` → `"42"`; `(number->string -3.5)` → `"-3.5"`; the `(define x 5)` line is silent per §5; `(when (> x 3) (quote big) 7)` — test `#t`, body runs left-to-right, last value `7`; `(when (< x 3) (quote small))` — test `#f`, not taken → `[]` → `()`; `(unless (> x 10) (quote not-big))` — test `#f`, taken → `(quote not-big)` → `not-big`; `(unless (> x 10) 1 2 3)` — taken, last body value `3`.

### v0.19.6 v0.1–v0.18 compatibility matrix

- `test/builtins.test.js`: fixed table — appending two keys cannot break it (the §v0.13–§v0.18 precedent); `strArity`/`checkString` reused with their exact templates.
- `test/conversions.test.js`: the `number->string` entry byte-identical → its arity/type rows pass unchanged (the messages match §v0.19.4 exactly).
- `test/strings.test.js` / `test/stringext.test.js`: `str-upcase`/`str-downcase` and the v0.13 entries byte-identical → pass; the new keys are distinct.
- `test/tco.test.js`: modified in v0.19 — the two not-taken rows move from `false` to `[]` (the §v0.19.3 supersession); the taken rows (`(when #t 1 2)` → `2`, `(unless #f 1 2)` → `2`), the two arity throws and every other test in the file byte-identical → pass.
- `test/letforms.test.js` / `test/fiber.test.js` / `test/do.test.js` / `test/apply.test.js` / `test/evalfn.test.js` / `test/import.test.js` / `test/case.test.js` / `test/output.test.js` / `test/handler.test.js`: the `let*`/`letrec`/`do`/`fiber`/`resume`/`with-output-to-string`/`try`/`eval`/`import`/`case`/`begin`/`if`/`set!`/`define`/`lambda`/`quote`/`cond`/`macro`/`quasiquote`/`unquote`/`for`/`while`/`apply`/`yield` cases byte-identical → pass; the new `when`/`unless` cases alter no other path.
- `examples/v02.sxpr`: byte-identical; its rendered stdout changes on one line (`#f` → `()` from the `(display (unless (> 3 2) "no"))` line) — the §v0.19.3 supersession, pinned in this section; `test/cli.test.js` pins only the square/fib stdouts → unaffected.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output gains the two new names in sorted position (the §v0.12–§v0.18 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`) — no barrel change.

## v0.20 — apply, gcd, lcm

**Scope.** v0.20 adds exactly three features — **`apply`** (a new `BUILTIN_TABLE` entry, 136 → 139, making the §v0.2.7 internal `apply` user-visible as a value: the `apply(f, args)` call shape that `map`/`filter`/`fold`/`compose`/`curry`/`hash-update!` use becomes a table entry; the §v0.5 `apply` **special form** is untouched and still handles call position), **`gcd`** and **`lcm`** (two new entries completing the §v0.12 numeric family alongside `expt`/`mod`/`floor`/`ceil`/`round`/`abs`/`sqrt`/`min`/`max`) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.19 remain in force verbatim; this section extends §3.10 (builtin table: 136 → 139 entries) and supersedes the §v0.5.1 note that a bare `apply` symbol outside call position yields `eval: unbound symbol: apply` (from v0.20 the name is table-bound — `(display apply)` → `#<builtin>`, §v0.20.1); it adds no new value class, no new `format` case, no new error phase (every v0.20 builtin error uses the existing `'builtin'` phase; errors raised by an applied `f` keep their own phase — the §v0.2.7 `apply` path adds no wrapper), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.19.

**Files touched by v0.20** (every other path in the tree stays byte-identical to v0.19):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (136 → 139: `apply`, `gcd`, `lcm`); the 136 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries are the §v0.19 named-const precedent — `applyFn` (built on `listArity` + `checkCallableB` + `checkListArg` + the §v0.2.7 `apply` path), `gcdFn` / `lcmFn` (built on `listArity` + `checkIntegerB` + a shared `gcdValues` Euclid core); **no import changes** — `apply` is already imported from `./eval.js` (the §v0.2.7 ESM cycle) and the new key coexists with that import binding |
| `test/apply.test.js` | modify — the existing v0.5 §v0.5.1 special-form battery (the `run`/`throws` helpers and every test from `apply: (apply + (list 1 2))` through `apply: (display (apply + (list 1 2)))`) stays byte-identical; the §v0.20.1 builtin-entry battery is appended after it (direct-call value + error rows via the §v0.19 `test/casing.test.js` `env.get(name)(args)` pattern, plus `runSource` rows) |
| `test/intmath.test.js` | create — the §v0.20.2/§v0.20.3 battery: `gcd`/`lcm` direct-call value + error rows (the §v0.19 `test/casing.test.js` pattern) plus `runSource` value + display rows |
| `examples/v20.sxpr` | create — the §v0.20.5 program; header comment pins the 9-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.19 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.19 precedent) |

**Name-collision check.** `apply`, `gcd` and `lcm` are NOT existing `BUILTIN_TABLE` keys (re-verified against the full 136-key table): the table exposes `expt`/`mod`/`floor`/`ceil`/`round`/`abs`/`sqrt`/`min`/`max` but never the §v0.2.7 `apply` — the word `apply` occurs in `src/builtins.js` only as the `import { apply } from './eval.js'` binding and its call sites (`map`/`filter`/`fold`/`sort`/`compose`/`curry`/`hash-update!`/`exists?`/`all?`/`find`/`count`), never as a key; `gcd` and `lcm` occur nowhere in the file. The new `apply` key coexists with the import binding (the key's value is the new `applyFn` const; the import is untouched) and with the §v0.5 `apply` special form (`SPECIAL_FORMS` recognition precedes operator lookup in call position — §v0.20.1). No existing program's lookup changes except `(display apply)` / `(type-of apply)` / `(procedure? apply)`, which now resolve to the builtin (the §v0.5.1 unbound-symbol behavior is superseded).

### v0.20.1 `apply` — the §v0.2.7 apply path as a builtin value (src/builtins.js)

`(apply f args)` — exactly two arguments (else `builtin: apply expects 2 arguments, got <n>` — the §v0.2 `listArity` wording, the §v0.17 `member`/`assq` precedent); `f` is checked **first** and must be callable (else `builtin: apply expects a function, got <formatted value>` — the §v0.11 `checkCallableB` wording, the v0.14 `exists?`/`all?`/`find`/`count` and v0.18 `sort-by`/`group-by`/`curry` precedent — a `Macro` is NOT callable: `got #<macro sq>`); `args` must be a list (else `builtin: apply expects a list, got <formatted value>` — the §v0.2 `checkListArg(name, '', v)` wording). Check order pinned: arity → `f` → `args` (the §v0.14 `higherOrder` order — a direct `(apply 5 5)` reports the `f` error, not the args error).

Returns the result of calling `f` via the §v0.2.7 `apply` export with the elements of `args` as the argument list — `apply(f, args)` with the default `label = 'closure'` (the same path `map`/`filter`/`fold`/`compose`/`curry`/`hash-update!` use): a builtin `f` receives the array as its own `args`, so `f`'s own arity rules apply — `(apply + (quote ()))` calls `+` with **zero** arguments and `+` throws its own `eval: + expects at least 1 argument, got 0` (the §v0.1 `fold` zero-argument error, phase `eval` — this is the pinned zero-argument result, read from the shipped `fold`, not invented); a `Closure` `f` gets its params bound to the elements (wrong count → `eval: closure expects <n> argument(s), got <m>` — the §v0.2.7 default-label message). Errors from `f` propagate unchanged (the `apply` call is not wrapped — the §v0.16 `hash-update!` precedent): `(apply car (quote ()))` → `eval: car: empty list`.

**Relationship to the §v0.5 `apply` special form (pinned).** In call position `(apply f args)` is still handled by the §v0.5 special form — `SPECIAL_FORMS` recognition precedes operator lookup (§3.9) — so the new table entry changes no existing `(apply …)` call's behavior or messages (every §v0.5.5 row still passes byte-identical; `test/apply.test.js`'s v0.5 rows are preserved verbatim). The entry makes the internal apply user-visible **as a value**: `(display apply)` → `#<builtin>` (was `eval: unbound symbol: apply` — the §v0.5.1 note superseded), `(type-of apply)` → `builtin` (§v0.12 `typeOfFn`), `(procedure? apply)` → `#t` (§v0.14), and it composes with the v0.17/v0.18 combinators — `(apply (curry + 2) (quote (5)))` → `7`, `(apply (compose car identity) (quote ((1 2))))` → `1` (via `runSource` these resolve the nested head through the §v0.5.1 resolution rule 4 and reach the same results; via direct call they go through `applyFn`). `compose`/`const` (v0.17) and `curry` (v0.18) stay untouched.

**Reference implementation (appended to `BUILTIN_TABLE` after `'string-downcase'`; the §v0.19 named-const precedent — existing entries byte-identical):**

```js
// v0.20 — the §v0.2.7 apply path as a user-visible value. The §v0.5 apply special
// form still wins in call position (SPECIAL_FORMS precede operator lookup, §3.9);
// this entry exposes the same apply(f, args) call shape map/filter/fold use.
const applyFn = (args) => {
  listArity('apply', args, 2); // `apply expects 2 arguments, got <n>` — the v0.2 helper, member/assq's wording with the name replaced
  const [f, lst] = args;
  checkCallableB('apply', f); // f checked BEFORE lst — pinned; `apply expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkListArg('apply', '', lst); // `apply expects a list, got <format(lst)>` — the v0.2 helper, exact match
  return apply(f, lst); // the §v0.2.7 apply path — f's errors propagate unchanged (the hash-update! precedent)
};
```

Table entries (appended after `'string-downcase': stringDowncaseFn,`): `'apply': applyFn,` · `'gcd': gcdFn,` · `'lcm': lcmFn,`

**Pinned value rows.** `(apply + (quote (1 2 3)))` → `6` · `(apply max (quote (4 9 2)))` → `9` · `(apply list (quote (a b)))` → `(a b)` · `(apply str-append (quote ("foo" "bar")))` → `"foobar"` · `(apply (curry + 2) (quote (5)))` → `7` · `(apply (lambda (x y) (* x y)) (quote (3 4)))` → `12` · `(apply (compose car identity) (quote ((1 2))))` → `1` · `(apply + (quote ()))` → throws `eval: + expects at least 1 argument, got 0` (the §v0.1 `fold` zero-arg error — the pinned zero-argument result) · `(apply car (quote ()))` → throws `eval: car: empty list` · `(display apply)` → `#<builtin>` · `(type-of apply)` → `builtin` · `(procedure? apply)` → `#t`.

### v0.20.2 `gcd` — greatest common divisor (src/builtins.js)

`(gcd a b)` — exactly two arguments (else `builtin: gcd expects 2 arguments, got <n>` — the §v0.2 `listArity` wording); `a` is checked **first**, then `b`, both must be integers (else `builtin: gcd expects an integer, got <formatted value>` — the §v0.12 `checkIntegerB` wording; the a-before-b order is the §v0.12 `expt` pin). Returns the greatest common divisor as a **non-negative integer** — Euclid's algorithm on absolute values (the shared `gcdValues` core below): `(gcd 12 18)` → `6` · `(gcd -12 18)` → `6` · `(gcd 0 0)` → `0` · `(gcd 0 5)` → `5` · `(gcd 7 5)` → `1`.

**Reference implementation (the shared Euclid core + the §v0.19 named-const pattern):**

```js
// v0.20 — Euclid core shared by gcd and lcm (operates on already-checked integers).
function gcdValues(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) { const t = x % y; x = y; y = t; }
  return x; // non-negative — gcd(0, 0) → 0
}

const gcdFn = (args) => {
  listArity('gcd', args, 2); // `gcd expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkIntegerB('gcd', a); // a before b — pinned; `gcd expects an integer, got <format(a)>` — the v0.12 helper
  checkIntegerB('gcd', b); // `gcd expects an integer, got <format(b)>`
  return gcdValues(a, b);
};
```

**Pinned value rows.** `(gcd 12 18)` → `6` · `(gcd -12 18)` → `6` · `(gcd 18 12)` → `6` · `(gcd 0 0)` → `0` · `(gcd 0 5)` → `5` · `(gcd 5 0)` → `5` · `(gcd 7 5)` → `1` · `(gcd -8 -12)` → `4` · `(gcd 1071 462)` → `21` · `(display (gcd 12 18))` prints `6`.

### v0.20.3 `lcm` — least common multiple (src/builtins.js)

`(lcm a b)` — exactly two arguments (else `builtin: lcm expects 2 arguments, got <n>` — the §v0.2 `listArity` wording); `a` is checked **first**, then `b`, both integers (the §v0.12 `checkIntegerB` wording). Returns the least common multiple as a **non-negative integer** via `|a·b| / gcd(a,b)`, computed as `|a / gcd * b|` so the product never overflows before the division (`a / gcd` is exact — `a` is a multiple of `gcd`): `(lcm 4 6)` → `12` · `(lcm 0 5)` → `0` · `(lcm -4 6)` → `12` · `(lcm 3 7)` → `21`. A zero operand short-circuits to `0` — this also pins `(lcm 0 0)` → `0` (the division would otherwise be `0 / 0` → `NaN`).

```js
const lcmFn = (args) => {
  listArity('lcm', args, 2); // `lcm expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkIntegerB('lcm', a); // a before b — pinned; `lcm expects an integer, got <format(a)>` — the v0.12 helper
  checkIntegerB('lcm', b); // `lcm expects an integer, got <format(b)>`
  if (a === 0 || b === 0) return 0; // zero operand → 0 — pins (lcm 0 0) → 0 (0/0 would be NaN)
  return Math.abs(a / gcdValues(a, b) * b); // |a/g · b| — a/g is exact, so no intermediate overflow
};
```

**Pinned value rows.** `(lcm 4 6)` → `12` · `(lcm 0 5)` → `0` · `(lcm 5 0)` → `0` · `(lcm 0 0)` → `0` · `(lcm -4 6)` → `12` · `(lcm 3 7)` → `21` · `(lcm 4 8)` → `8` · `(lcm 6 9)` → `18` · `(lcm -6 -9)` → `18` · `(display (lcm 4 6))` prints `12`.

### v0.20.4 Exact-errors table (every v0.20 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('apply')([])` | `builtin: apply expects 2 arguments, got 0` |
| builtin | `env.get('apply')([env.get('+')])` | `builtin: apply expects 2 arguments, got 1` |
| builtin | `env.get('apply')([env.get('+'), [], []])` | `builtin: apply expects 2 arguments, got 3` |
| builtin | `env.get('apply')([5, []])` — f checked before args | `builtin: apply expects a function, got 5` |
| builtin | `env.get('apply')(['x', []])` | `builtin: apply expects a function, got x` |
| builtin | `env.get('apply')([[1, 2], []])` | `builtin: apply expects a function, got (1 2)` |
| builtin | `env.get('apply')([new Macro('sq', ['x'], [], env), []])` | `builtin: apply expects a function, got #<macro sq>` |
| builtin | `env.get('apply')([env.get('+'), 5])` | `builtin: apply expects a list, got 5` |
| builtin | `env.get('apply')([env.get('+'), 'ab'])` | `builtin: apply expects a list, got ab` |
| builtin | `env.get('apply')([env.get('+'), true])` | `builtin: apply expects a list, got #t` |
| eval | `env.get('apply')([env.get('+'), []])` — f's own zero-arg error, propagated | `eval: + expects at least 1 argument, got 0` |
| eval | `env.get('apply')([env.get('car'), []])` — f's own error, propagated | `eval: car: empty list` |
| builtin | `(gcd)` | `builtin: gcd expects 2 arguments, got 0` |
| builtin | `(gcd 12)` | `builtin: gcd expects 2 arguments, got 1` |
| builtin | `(gcd 12 18 24)` | `builtin: gcd expects 2 arguments, got 3` |
| builtin | `(gcd 1.5 18)` | `builtin: gcd expects an integer, got 1.5` |
| builtin | `(gcd 12 1.5)` | `builtin: gcd expects an integer, got 1.5` |
| builtin | `(gcd "x" 18)` | `builtin: gcd expects an integer, got x` |
| builtin | `(gcd (quote a) 18)` | `builtin: gcd expects an integer, got a` |
| builtin | `(gcd 1.5 2.5)` — a reported first (a-before-b pin) | `builtin: gcd expects an integer, got 1.5` |
| builtin | `(lcm)` | `builtin: lcm expects 2 arguments, got 0` |
| builtin | `(lcm 4)` | `builtin: lcm expects 2 arguments, got 1` |
| builtin | `(lcm 4 6 8)` | `builtin: lcm expects 2 arguments, got 3` |
| builtin | `(lcm 4.5 6)` | `builtin: lcm expects an integer, got 4.5` |
| builtin | `(lcm 4 6.5)` | `builtin: lcm expects an integer, got 6.5` |
| builtin | `(lcm "x" 6)` | `builtin: lcm expects an integer, got x` |
| builtin | `(lcm (quote a) 6)` | `builtin: lcm expects an integer, got a` |
| builtin | `(lcm 4.5 6.5)` — a reported first (a-before-b pin) | `builtin: lcm expects an integer, got 4.5` |

(The §v0.5.5 eval-phase special-form rows — `eval: apply expects 2 arguments, got 0/1/3`, `eval: apply expects a function, got …`, `eval: apply expects a list of arguments, got …` — are unchanged: call position still runs the special form, whose wording differs from the entry's (`a list of arguments` vs `a list`, phase `eval` vs `builtin`). The `builtin:` rows above are the new entry's own messages, reachable via direct `env.get('apply')(…)` calls; the two `eval:` rows under `apply` are `f`'s own errors propagating through the §v0.2.7 path.)

### v0.20.5 `examples/v20.sxpr` — feature tour with pinned stdout

Every value-producing form is wrapped in `(display …)` so the §5 echo rule adds nothing; the 9-line program yields exactly 9 stdout lines (one per `display`). File content (pinned):

```
; v20.sxpr — v0.20 feature tour (SPEC.md §v0.20)
; Run: node bin/sxpr.js examples/v20.sxpr
; Pinned expected stdout — exactly the 9 lines after this comment block:
; 6
; 9
; (a b)
; foobar
; 6
; 6
; 5
; 12
; 0

(display (apply + (quote (1 2 3))))
(display (apply max (quote (4 9 2))))
(display (apply list (quote (a b))))
(display (apply str-append (quote ("foo" "bar"))))
(display (gcd 12 18))
(display (gcd -12 18))
(display (gcd 0 5))
(display (lcm 4 6))
(display (lcm 0 5))
```

Derivation notes: the first four lines run through the §v0.5 `apply` special form (call position, §v0.20.1) and produce exactly the values the §v0.20.1 entry pins — `+` over `[1 2 3]` → `6`; `max` over `[4 9 2]` → `9`; `list` over `[a b]` → `(a b)` (display renders lists per §3 `format`); `str-append` over `["foo" "bar"]` → `foobar` (strings render raw); `(gcd 12 18)` → `6`; `(gcd -12 18)` → `6` (Euclid on absolute values); `(gcd 0 5)` → `5`; `(lcm 4 6)` → `12`; `(lcm 0 5)` → `0` (zero-operand short-circuit).

### v0.20.6 v0.1–v0.19 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.19 precedent); `listArity`/`checkCallableB`/`checkListArg`/`checkIntegerB` are reused with their exact templates, none is refactored.
- `test/apply.test.js`: modified in v0.20 — the v0.5 special-form rows byte-identical → pass (the special form and the `apply` export are untouched); the §v0.20.1 builtin rows are appended after them.
- `test/stdlib.test.js` / `test/combinators.test.js` / `test/wrangle.test.js` / `test/hashext.test.js` / `test/higher.test.js` / `test/sort.test.js`: `map`/`filter`/`fold`/`compose`/`curry`/`hash-update!`/`exists?`/`all?`/`find`/`count`/`sort` call the same `apply` export → pass unchanged.
- `test/numlib.test.js` / `test/numext.test.js`: the §v0.12 numeric entries byte-identical → pass; `gcd`/`lcm` are distinct new keys.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output gains `apply`, `gcd`, `lcm` in sorted position (the §v0.12–§v0.19 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`); `Macro` is consumed by `test/apply.test.js` via `../src/ast.js` directly (the §v0.19 `test/casing.test.js` `format`-from-`ast.js` direct-import precedent) — no barrel change.

## v0.21 — remove, dedupe, vector-copy, vector-fill!

**Scope.** v0.21 adds exactly four features — **`remove`** (a new `BUILTIN_TABLE` entry, 139 → 143: the §v0.17 `member` sibling that drops *every* `deepEqual` match instead of returning the tail from the first one), **`dedupe`** (a new entry: first-occurrence deduplication of a list by `deepEqual`), **`vector-copy`** (a new entry: the shallow-copy sibling of the §v0.11 vector family, following the §v0.16 `list-copy`/`hash-copy` shallow precedent — `deep-copy` §v0.18 stays the recursive sibling), and **`vector-fill!`** (a new entry: sets every item to `x` and returns the mutated vector — the §v0.11 `vector-set!` mutation contract) — four new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.20 remain in force verbatim; this section extends §3.10 (builtin table: 139 → 143 entries); it adds no new value class, no new `format` case, no new error phase (every v0.21 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js` and `src/index.js` stay byte-identical to v0.20.

**Files touched by v0.21** (every other path in the tree stays byte-identical to v0.20):

| path | change |
|---|---|
| `src/builtins.js` | modify — four entries appended to `BUILTIN_TABLE` (139 → 143: `remove`, `dedupe`, `vector-copy`, `vector-fill!`); the 139 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries are the §v0.19/§v0.20 named-const precedent — `removeFn` / `dedupeFn` (built on `listArity` + `checkListArg` + the exported `deepEqual`), `vectorCopyFn` / `vectorFillFn` (built on the vector family's own inline arity template + `checkVectorArg`); **no import changes** — `SxprError`, `Sym` and `Vector` are already imported from `./errors.js`/`./ast.js` |
| `test/remove.test.js` | create — the §v0.21.1/§v0.21.2 battery: `remove` + `dedupe` direct-call value + error rows (the §v0.19 `test/casing.test.js` / §v0.20 `test/intmath.test.js` `env.get(name)(args)` pattern) plus `runSource` rows |
| `test/vext.test.js` | create — the §v0.21.3/§v0.21.4 battery: `vector-copy` + `vector-fill!` direct-call value + error rows incl. reference-identity assertions (`!==` for the copy, `===` for the fill return) plus `runSource` rows |
| `examples/v21.sxpr` | create — the §v0.21.6 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.20 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the four new names are auto-defined with no barrel or bin change (the §v0.13–§v0.20 precedent) |

**Name-collision check (re-verified against the current 139-key table).** `remove`, `dedupe`, `vector-copy` and `vector-fill!` are all **NOT** existing `BUILTIN_TABLE` keys — verified by enumerating the shipped table: the vector family is `vector`/`vector->list`/`vector-length`/`vector-ref`/`vector-set!`/`vector?`/`list->vector` with no copy or fill member; the list family has `member`/`member?` but no `remove` (`hash-remove!` exists but is a hash-map key — a distinct name in a distinct family); `dedupe` occurs nowhere in the table or the file. The four new keys add no aliasing and change no existing lookup. Table count: 139 → 143.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — arity helper (remove/dedupe call it with their names replaced):
//   listArity('remove', args, 2) → `builtin: remove expects 2 arguments, got <n>`
//   listArity('dedupe', args, 1) → `builtin: dedupe expects 1 argument, got <n>`
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.2 — list-type helper (remove/dedupe call it with pos = '', so the message is
//   `${name} expects a list, got ${format(v)}` — the ` as its <pos> argument` clause is dropped):
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.11 — the exported deepEqual (remove/dedupe match with it; untouched):
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
  return false;
}

// v0.11 — vector type-check helper (vector-copy/vector-fill! call it with their names replaced):
function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }

// v0.11 — the vector family's inline arity templates (vector-copy reuses the 1-arg shape,
// vector-fill! the 2-argument shape — name and count replaced; the family never calls
// listArity/strArity, it inlines this exact wording):
//   vector-length: if (args.length !== 1) throw new SxprError('builtin', `vector-length expects 1 argument, got ${args.length}`);
//   vector-set!:   if (args.length !== 3) throw new SxprError('builtin', `vector-set! expects 3 arguments, got ${args.length}`);
```

### v0.21.1 `remove` — drop every deepEqual match (src/builtins.js)

`(remove x lst)` — exactly two arguments (else `builtin: remove expects 2 arguments, got <n>` — the §v0.2 `listArity` wording, the §v0.17 `member`/`assq` precedent); `x` is **any value** — no type check (the §v0.17 `member` x-precedent: a number, `Sym`, string, boolean, list, `Vector` or closure all pass as `x`); `lst` must be a list (else `builtin: remove expects a list, got <formatted value>` — the §v0.2 `checkListArg(name, '', v)` wording, `member`/`member?`'s wording with the name replaced). Check order pinned: arity → `lst`; `x` is never validated.

Returns a **new** list with **every** element `deepEqual` to `x` removed — the §v0.11 `equal?` semantics, the same exported `deepEqual` the `member`/`member?` pair uses (not `===`): `(remove 1 (quote (1 2 1 3)))` → `(2 3)` (both `1`s drop); `(remove (quote a) (quote (a b c)))` → `(b c)`. Removing an absent element returns a **new** list equal to the input — never the same array reference (the §v0.16 `list-copy` precedent: `Array.prototype.filter` always allocates, so `(remove 5 (quote (1 2 3)))` → `(1 2 3)` as a fresh array); the input is never mutated.

**Reference implementation (appended to `BUILTIN_TABLE` after `'lcm': lcmFn,`; the §v0.20 named-const precedent — existing entries byte-identical):**

```js
// v0.21 — remove every deepEqual match from a list (the §v0.17 member sibling:
// member returns the tail from the first match, remove drops EVERY match and
// always returns a NEW array — the list-copy never-alias-the-input precedent).
const removeFn = (args) => {
  listArity('remove', args, 2); // `remove expects 2 arguments, got <n>` — the v0.2 helper, member/assq's wording with the name replaced
  const [x, lst] = args;
  checkListArg('remove', '', lst); // `remove expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  return lst.filter((el) => !deepEqual(el, x)); // NEW array; every deepEqual match dropped (the v0.11 equal? semantics member/member? use); x is any value (the member x-precedent)
};
```

**Pinned value rows.** `(remove 1 (quote (1 2 1 3)))` → `(2 3)` · `(remove (quote a) (quote (a b c)))` → `(b c)` · `(remove (quote (1)) (quote ((1) (2) (1))))` → `((2))` (list-valued `x` matches by `deepEqual`) · `(remove 5 (quote (1 2 3)))` → `(1 2 3)` (absent element — new array, never the input reference) · `(remove 1 (quote ()))` → `()` · `(display (remove 1 (quote (1 2 1 3))))` prints `(2 3)`.

### v0.21.2 `dedupe` — first-occurrence deduplication (src/builtins.js)

`(dedupe lst)` — exactly one argument (else `builtin: dedupe expects 1 argument, got <n>` — the §v0.2 `listArity` wording); `lst` must be a list (else `builtin: dedupe expects a list, got <formatted value>` — the §v0.2 `checkListArg(name, '', v)` wording). Check order pinned: arity → `lst`.

Returns a **new** list with duplicates removed by `deepEqual` (the §v0.11 `equal?` semantics — the §v0.12 `member?` matching rule), keeping the **first** occurrence of each distinct value with original order preserved: `(dedupe (quote (1 2 1 3 2)))` → `(1 2 3)`; `(dedupe (quote (a b a (1) (1) c)))` → `(a b (1) c)` — `deepEqual` on list elements means `(1)` dedupes against `(1)` but **not** against `1` (an array is never `deepEqual` to a number); `(dedupe (quote ()))` → `()` (a new empty array).

**Reference implementation:**

```js
// v0.21 — first-occurrence deduplication (the §v0.12 member? matching rule; the
// §v0.18 group-by keys/deepEqual scan pattern applied to plain elements).
const dedupeFn = (args) => {
  if (!Array.isArray(args)) checkListArg('dedupe', '', args); // non-array args (the §v0.21.5 direct-call rows, e.g. env.get('dedupe')(5)): the bare value IS the argument — checkListArg composes `dedupe expects a list, got <format(args)>` instead of listArity reading (5).length as undefined
  listArity('dedupe', args, 1); // `dedupe expects 1 argument, got <n>` — the v0.2 helper, exact match
  checkListArg('dedupe', '', args[0]); // `dedupe expects a list, got <format(v)>` — the v0.2 helper, exact match
  const out = [];
  for (const el of args[0]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el); // keep the FIRST occurrence — original order preserved
  }
  return out; // NEW array; () → ()
};
```

**Pinned value rows.** `(dedupe (quote (1 2 1 3 2)))` → `(1 2 3)` · `(dedupe (quote (a b a (1) (1) c)))` → `(a b (1) c)` · `(dedupe (quote ()))` → `()` · `(dedupe (quote (a)))` → `(a)` · `(dedupe (quote (1 1 1)))` → `(1)` · `(display (dedupe (quote (1 2 1 3 2))))` prints `(1 2 3)`.

### v0.21.3 `vector-copy` — shallow vector copy (src/builtins.js)

`(vector-copy v)` — exactly one argument (else `builtin: vector-copy expects 1 argument, got <n>` — the vector family's own 1-arg arity template: `vector-length`'s inline check wording with the name replaced); `v` must be a `Vector` (else `builtin: vector-copy expects a vector, got <formatted value>` — the vector family's `checkVectorArg` wording with the name replaced). Check order pinned: arity → `v`.

Returns a **new** `Vector` with the same items, **shallow** — items are reused by reference (the §v0.16 `list-copy`/`hash-copy` shallow precedent; `deep-copy` §v0.18 stays the recursive sibling): mutating the copy never touches the original, and a list-valued item in the copy is the *same* array as in the original (`eq?` → `#t`). `(vector-copy (vector 1 2 3))` → `#(1 2 3)` as a new reference; `(vector-copy (vector))` → `#()`.

**Reference implementation:**

```js
// v0.21 — shallow vector copy (the list-copy/hash-copy shallow precedent; deep-copy
// stays the recursive sibling). The vector family's own inline arity template —
// vector-length's 1-argument check wording with the name replaced.
const vectorCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-copy expects 1 argument, got ${args.length}`); // the vector family's 1-arg arity template — vector-length's wording with the name replaced
  const [v] = args;
  checkVectorArg('vector-copy', v); // `vector-copy expects a vector, got <format(v)>` — the vector family's type-check wording, name replaced
  return new Vector(v.items.slice()); // shallow: NEW Vector, same item references (the list-copy/hash-copy precedent)
};
```

**Pinned value rows.** `(vector-copy (vector 1 2 3))` → `#(1 2 3)` (new reference — `eq?` with the original → `#f`) · `(vector-copy (vector))` → `#()` · `(vector-copy (vector (quote a)))` → `#(a)` · `(display (vector-copy (vector 1 2 3)))` prints `#(1 2 3)`.

### v0.21.4 `vector-fill!` — set every item, return the vector (src/builtins.js)

`(vector-fill! v x)` — exactly two arguments (else `builtin: vector-fill! expects 2 arguments, got <n>` — the vector family's inline arity template, `vector-set!`'s wording with the name and count replaced); `v` must be a `Vector` (else `builtin: vector-fill! expects a vector, got <formatted value>` — the vector family's `checkVectorArg` wording with the name replaced); `x` is **any value** (the `vector-set!` value precedent — no type check). Check order pinned: arity → `v`; `x` is never validated.

Sets **every** item to `x` and returns `v` **itself** — the mutated vector, not a copy (the §v0.11 `vector-set!` mutation contract): `(vector-fill! (vector 1 2 3) 0)` → `#(0 0 0)` (and the original vector now reads `#(0 0 0)`); `(vector-fill! (vector (quote a)) (quote ()))` → `#(())` (a list value fills the single slot); `(vector-fill! (vector) 5)` → `#()` (empty fill — still returns `v`).

**Reference implementation:**

```js
// v0.21 — set every item and return the mutated vector (the vector-set! mutation
// contract — returns v itself, not a copy). The vector family's inline arity
// template — vector-set!'s wording with the name and count replaced.
const vectorFillFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-fill! expects 2 arguments, got ${args.length}`); // the vector family's 2-arg arity template — vector-set!'s wording with the name and count replaced
  const [v, x] = args;
  checkVectorArg('vector-fill!', v); // `vector-fill! expects a vector, got <format(v)>` — the vector family's type-check wording, name replaced
  v.items.fill(x); // every item set to x — x is any value (the vector-set! value precedent)
  return v; // the mutated vector itself (the vector-set! return contract)
};
```

**Pinned value rows.** `(vector-fill! (vector 1 2 3) 0)` → `#(0 0 0)` · `(vector-fill! (vector (quote a)) (quote ()))` → `#(())` · `(vector-fill! (vector) 5)` → `#()` · `(vector-fill! (vector 1 2 3) (quote z))` → `#(z z z)` · the return value is `===` the input vector · `(display (vector-fill! (vector 1 2 3) 0))` prints `#(0 0 0)`.

Table entries (appended after `'lcm': lcmFn,`): `'remove': removeFn,` · `'dedupe': dedupeFn,` · `'vector-copy': vectorCopyFn,` · `'vector-fill!': vectorFillFn,`

### v0.21.5 Exact-errors table (every v0.21 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('remove')([])` | `builtin: remove expects 2 arguments, got 0` |
| builtin | `env.get('remove')([1])` | `builtin: remove expects 2 arguments, got 1` |
| builtin | `env.get('remove')([1, [1, 2], 3])` | `builtin: remove expects 2 arguments, got 3` |
| builtin | `env.get('remove')([1, 5])` | `builtin: remove expects a list, got 5` |
| builtin | `env.get('remove')([1, 'ab'])` | `builtin: remove expects a list, got ab` |
| builtin | `env.get('remove')([1, true])` | `builtin: remove expects a list, got #t` |
| builtin | `env.get('remove')([1, new Vector([1, 2])])` | `builtin: remove expects a list, got #(1 2)` |
| builtin | `env.get('dedupe')([])` | `builtin: dedupe expects 1 argument, got 0` |
| builtin | `env.get('dedupe')([[1], [2]])` | `builtin: dedupe expects 1 argument, got 2` |
| builtin | `env.get('dedupe')(5)` | `builtin: dedupe expects a list, got 5` |
| builtin | `env.get('dedupe')('ab')` | `builtin: dedupe expects a list, got ab` |
| builtin | `env.get('dedupe')(true)` | `builtin: dedupe expects a list, got #t` |
| builtin | `env.get('dedupe')(new Vector([1, 2]))` | `builtin: dedupe expects a list, got #(1 2)` |
| builtin | `env.get('vector-copy')([])` | `builtin: vector-copy expects 1 argument, got 0` |
| builtin | `env.get('vector-copy')([new Vector([1]), new Vector([2])])` | `builtin: vector-copy expects 1 argument, got 2` |
| builtin | `env.get('vector-copy')([5])` | `builtin: vector-copy expects a vector, got 5` |
| builtin | `env.get('vector-copy')([new Sym('a')])` | `builtin: vector-copy expects a vector, got a` |
| builtin | `env.get('vector-copy')(['ab'])` | `builtin: vector-copy expects a vector, got ab` |
| builtin | `env.get('vector-copy')([[1, 2]])` | `builtin: vector-copy expects a vector, got (1 2)` |
| builtin | `env.get('vector-copy')([true])` | `builtin: vector-copy expects a vector, got #t` |
| builtin | `env.get('vector-fill!')([])` | `builtin: vector-fill! expects 2 arguments, got 0` |
| builtin | `env.get('vector-fill!')([new Vector([1])])` | `builtin: vector-fill! expects 2 arguments, got 1` |
| builtin | `env.get('vector-fill!')([new Vector([1]), 0, 0])` | `builtin: vector-fill! expects 2 arguments, got 3` |
| builtin | `env.get('vector-fill!')([5, 0])` | `builtin: vector-fill! expects a vector, got 5` |
| builtin | `env.get('vector-fill!')([new Sym('a'), 0])` | `builtin: vector-fill! expects a vector, got a` |
| builtin | `env.get('vector-fill!')(['ab', 0])` | `builtin: vector-fill! expects a vector, got ab` |
| builtin | `env.get('vector-fill!')([[1, 2], 0])` | `builtin: vector-fill! expects a vector, got (1 2)` |
| builtin | `env.get('vector-fill!')([true, 0])` | `builtin: vector-fill! expects a vector, got #t` |

(All v0.21 rows are `builtin` phase — none of the four names is a special form, so source-form calls like `(remove 1)` reach the table entry and produce the same messages as the direct calls above. `remove` and `vector-fill!` never validate `x`, so no `x`-type error exists; `dedupe` and `vector-copy` have no second argument to check.)

### v0.21.6 `examples/v21.sxpr` — feature tour with pinned stdout

Every value-producing non-`define` form is wrapped in `(display …)` except `(vector-set! c 0 9)`, which the §5 echo rule echoes as `#(9 2 3)` (the v0.11 precedent — a bare `vector-set!` echoes the mutated vector; the coder's un-spec'd `vector-set!` silencing in `bin/sxpr.js` was reverted at commit time); the 10-line program yields exactly 8 stdout lines — the two `define` lines compute but print nothing. File content (pinned):

```
; v21.sxpr — v0.21 feature tour (SPEC.md §v0.21)
; Run: node bin/sxpr.js examples/v21.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (2 3)
; (b c)
; (1 2 3)
; (a b (1) c)
; #(9 2 3)
; #(9 2 3)
; #(1 2 3)
; #(0 0 0)

(display (remove 1 (quote (1 2 1 3))))
(display (remove (quote a) (quote (a b c))))
(display (dedupe (quote (1 2 1 3 2))))
(display (dedupe (quote (a b a (1) (1) c))))
(define v (vector 1 2 3))
(define c (vector-copy v))
(vector-set! c 0 9)
(display c)
(display v)
(display (vector-fill! c 0))
```

Derivation notes: line 1 `(remove 1 (quote (1 2 1 3)))` → `(2 3)` (both `1`s drop); line 2 `(remove (quote a) (quote (a b c)))` → `(b c)`; line 3 `(dedupe (quote (1 2 1 3 2)))` → `(1 2 3)`; line 4 `(dedupe (quote (a b a (1) (1) c)))` → `(a b (1) c)` (the second `a` and the second `(1)` drop — `deepEqual` matches `(1)` against `(1)`, never against `1`); line 5 `(display c)` → `#(9 2 3)` (the copy after `(vector-set! c 0 9)`); line 6 `(display v)` → `#(1 2 3)` (the original is untouched — the shallow-copy proof); line 7 `(display (vector-fill! c 0))` → `#(0 0 0)` (`vector-fill!` returns the mutated vector itself).

### v0.21.7 v0.1–v0.20 compatibility matrix

- `test/builtins.test.js`: fixed table — appending four keys cannot break it (the §v0.13–§v0.20 precedent); `listArity`/`checkListArg`/`checkVectorArg`/`deepEqual` are reused with their exact templates, none is refactored.
- `test/remove.test.js` / `test/vext.test.js`: created in v0.21 — the §v0.21.1–§v0.21.4 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows).
- `test/vector.test.js`: the §v0.11 vector entries (`vector`/`vector-ref`/`vector-set!`/`vector-length`/`vector->list`/`list->vector`/`vector?`) byte-identical → pass; `vector-copy`/`vector-fill!` are distinct new keys.
- `test/listext.test.js` / `test/listmut.test.js` / `test/assoc.test.js` / `test/equal.test.js`: `member`/`member?`/`list-copy`/`list-set!`/`assoc`/`equal?`/`deepEqual` byte-identical → pass; `remove`/`dedupe` are distinct new keys.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output gains `remove`, `dedupe`, `vector-copy`, `vector-fill!` in sorted position (the §v0.12–§v0.20 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`); `Vector` is consumed by `test/vext.test.js` via `../src/ast.js` directly (the §v0.20 `test/apply.test.js` `Macro`-from-`ast.js` direct-import precedent) — no barrel change.

## v0.22 — flatten, partition, replicate

**Scope.** v0.22 adds exactly three features — **`flatten`** (a new `BUILTIN_TABLE` entry, 143 → 146: recursive list flattening — the §v0.21 `dedupe` sibling on the §v0.2 `listArity`/`checkListArg` pair), **`partition`** (a new entry: the truthy/falsy split — the §v0.14 `higherOrder` check order expressed with `listArity` + `checkCallableB` + `checkListArg` and the §v0.2.7 `apply` path), and **`replicate`** (a new entry: a list of `n` copies of any value `x` — the §v0.15 `list-set!` inline-check precedent for `n`, the §v0.21 `vector-fill!` value precedent for `x`) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.21 remain in force verbatim; this section extends §3.10 (builtin table: 143 → 146 entries); it adds no new value class, no new `format` case, no new error phase (every v0.22 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.21.

**Files touched by v0.22** (every other path in the tree stays byte-identical to v0.21):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (143 → 146: `flatten`, `partition`, `replicate`); the 143 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20/§v0.21 named-const precedent — `flattenFn` (the §v0.21 `dedupeFn` non-array-`args` guard + `listArity` + `checkListArg`, with a module-level `flattenValue` recursion helper), `partitionFn` (`listArity` + `checkCallableB` + `checkListArg` + the §v0.2.7 `apply` path — the §v0.14 `higherOrder` check order without the factory), `replicateFn` (`listArity` + one inline non-negative-integer check — the §v0.15 `list-set!` custom-wording precedent); **no import changes** — `SxprError`, `format`, `Sym`, `Closure` and `apply` are already imported from `./errors.js`/`./ast.js`/`./eval.js` |
| `test/flatten.test.js` | create — the §v0.22.1 battery: `flatten` direct-call value + error rows (the §v0.21 `test/remove.test.js` `env.get(name)(args)` pattern) plus `runSource` rows |
| `test/partition.test.js` | create — the §v0.22.2/§v0.22.3 battery: `partition` + `replicate` direct-call value + error rows incl. the shared-reference proof (`===` on the two slots of `(replicate 2 (quote (1)))`) plus `runSource` rows |
| `examples/v22.sxpr` | create — the §v0.22.5 program; header comment pins the 7-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.21 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.21 precedent) |

**Name-collision check (re-verified against the current 143-key table).** `flatten`, `partition` and `replicate` are all **NOT** existing `BUILTIN_TABLE` keys — re-verified by enumerating the shipped table and grepping `src/`: the list family is `cons`/`car`/`cdr`/`list`/`append`/`take`/`drop`/`range`/`zip`/`member`/`member?`/`last`/`reverse`/`remove`/`dedupe`/`list-ref`/`list-set!`/`list-copy` with no `flatten`; `partition` occurs nowhere in `src/` (the word appears only as a test *name* string — `group-by`'s "even/odd partition" in `test/wrangle.test.js` — never as a key); `replicate` occurs nowhere in `src/`, `test/` or the table (the §v0.21 `vector-fill!` fills a vector but is a distinct name). The three new keys add no aliasing and change no existing lookup. Table count: 143 → 146.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — arity helper (flatten calls it with n = 1; partition/replicate with n = 2):
//   listArity('flatten', args, 1)   → `builtin: flatten expects 1 argument, got <n>`
//   listArity('partition', args, 2) → `builtin: partition expects 2 arguments, got <n>`
//   listArity('replicate', args, 2) → `builtin: replicate expects 2 arguments, got <n>`
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.2 — list-type helper (flatten/partition call it with pos = '', so the message is
//   `${name} expects a list, got ${format(v)}` — the ` as its <pos> argument` clause is dropped):
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.11 — the handler-push! callable contract, factored into checkCallableB at v0.14
//   (partition calls it with its name replaced — the v0.11 inline wording is
//   `handler-push! expects a function, got ${format(f)}`, same shape; a Macro is NOT
//   callable — the v0.14 procedure? rule):
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}
```

### v0.22.1 `flatten` — recursive list flattening (src/builtins.js)

`(flatten lst)` — exactly one argument (else `builtin: flatten expects 1 argument, got <n>` — the §v0.2 `listArity` wording, the §v0.21 `dedupe` sibling); `lst` must be a list (else `builtin: flatten expects a list, got <formatted value>` — the §v0.2 `checkListArg(name, '', v)` wording). Check order pinned: arity → `lst`. Direct calls with a non-array `args` (the §v0.21.5 `env.get(name)(args)` pattern, e.g. `env.get('flatten')(5)`) carry the §v0.21 `dedupeFn` guard — `if (!Array.isArray(args)) checkListArg('flatten', '', args);` — so the bare value IS the argument and the message composes `builtin: flatten expects a list, got 5` instead of `listArity` reading `(5).length` as `undefined` and reporting `expects 1 argument, got undefined`.

Returns a **new** flat list of every atom reachable through nested lists: each element of `lst` is either (a) a list → recursively flattened and spliced in place, or (b) a non-list value → included as-is. Only `Array` (list structure) is traversed — `Vector`, `HashMap`, `Closure`, `Macro`, `Fiber`, `Watcher`, builtin functions and `Sym`/number/string/boolean are **all atoms**, never traversed (the value model distinguishes them from list structure; `deep-copy` §v0.18 recurses through `Vector`/`HashMap` but `flatten` does not — a `Vector` is one atom here). **No cycle guard** (the §v0.18 `deep-copy` precedent — a self-referencing list built with `set-car!` would recurse forever; documented, not handled). The input is never mutated.

**Reference implementation (appended to `BUILTIN_TABLE` after `'vector-fill!': vectorFillFn,`; the §v0.20/§v0.21 named-const precedent — existing entries byte-identical):**

```js
// v0.22 — recursive list flattening (the §v0.21 dedupe sibling on the v0.2 helper pair).
// Only Array structure is traversed: Vector/HashMap/Closure/Macro/Fiber/Watcher/builtin
// functions and number/string/boolean/Sym are all atoms (the value model — deep-copy
// §v0.18 recurses through Vector/HashMap but flatten does not). No cycle guard (the
// §v0.18 deep-copy precedent — a self-referencing list via set-car! would recurse
// forever; documented, not handled). The input is never mutated.
function flattenValue(v) {
  if (Array.isArray(v)) {
    const out = [];
    for (const el of v) out.push(...flattenValue(el)); // list → recursively flattened and spliced in place
    return out; // NEW array — [] → []
  }
  return [v]; // non-list value → included as-is (every non-Array value is an atom here)
}
const flattenFn = (args) => {
  if (!Array.isArray(args)) checkListArg('flatten', '', args); // non-array args (the §v0.21.5 direct-call rows, e.g. env.get('flatten')(5)): the bare value IS the argument — checkListArg composes `flatten expects a list, got <format(args)>` instead of listArity reading (5).length as undefined and reporting `expects 1 argument, got undefined` — the v0.21 dedupeFn sibling pattern
  listArity('flatten', args, 1); // `flatten expects 1 argument, got <n>` — the v0.2 helper, exact match
  checkListArg('flatten', '', args[0]); // `flatten expects a list, got <format(v)>` — the v0.2 helper, exact match
  return flattenValue(args[0]); // NEW array; () → ()
};
```

**Pinned value rows.** `(flatten (quote (1 (2 (3 4)) 5)))` → `(1 2 3 4 5)` (multi-level) · `(flatten (quote (1 (2 3) 4)))` → `(1 2 3 4)` (one-level nesting) · `(flatten (quote ()))` → `()` (a new empty array) · `(flatten (quote (a)))` → `(a)` (atom-only list) · `(flatten (quote ((1) ())))` → `(1)` (the `(1)` element splices to `1`; the `()` element contributes nothing — a full flatten never leaves a list element in its output, so the double-wrapped `((1))` reading is impossible under rule (a)) · `(flatten (quote ((vector 1 2) (3))))` → `(#(1 2) 3)` — the Vector is one atom: the datum here is the value `(#(1 2) (3))`, a list holding a `Vector` instance and a list (the test builds it directly as `env.get('flatten')([[new Vector([1, 2]), [3]]])` and via `runSource` as `(display (flatten (list (vector 1 2) (quote (3)))))` — a bare quoted `(vector 1 2)` datum is a list of three atoms and would flatten to `vector 1 2 3`; the §v0.18.5 `renderDatum` precedent names this datum→instance distinction) · `env.get('flatten')([[new HashMap(), [3]]])` → `(#<hashmap 0> 3)` (the HashMap is one atom — `format` renders it `#<hashmap 0>`) · `(display (flatten (quote (1 (2 (3 4)) 5))))` prints `(1 2 3 4 5)`.

### v0.22.2 `partition` — truthy/falsy split (src/builtins.js)

`(partition f lst)` — exactly two arguments (else `builtin: partition expects 2 arguments, got <n>` — the §v0.2 `listArity` wording, the §v0.20 `apply`/§v0.21 `remove` precedent); `f` is checked **FIRST** and must be callable (else `builtin: partition expects a function, got <formatted value>` — the §v0.14 `checkCallableB` wording with the name replaced, the §v0.11 `handler-push!` contract: a `Macro` is NOT callable); `lst` must be a list (else `builtin: partition expects a list, got <formatted value>` — the §v0.2 `checkListArg(name, '', v)` wording). Check order pinned: arity → `f` → `lst` (the §v0.14 `higherOrder` order — `f` before `lst`, so `(partition 5 5)` reports the `f` error, not the list error).

Returns a **two-element list** `(truthy-group falsy-group)`: the first element is the list of every element whose `f`-result is truthy, the second every element whose `f`-result is `#f`, each preserving original order. `f` is applied via the §v0.2.7 `apply` path exactly once per element, in order (the `exists?`/`all?`/`find`/`count` pattern); truthiness is the §v0.2 `if` rule — anything except `#f` is truthy (`0`, `""` and `(quote ())` included); `f`'s errors propagate unchanged (the §v0.20 `apply`/§v0.16 `hash-update!` precedent). `(partition identity (quote ()))` → `(() ())` — a two-element list of empty lists.

**Reference implementation:**

```js
// v0.22 — truthy/falsy split (the §v0.14 higherOrder check order — arity → f → lst —
// expressed with the v0.2/v0.14 helpers instead of the factory's inline wording; the
// §v0.2.7 apply path exists?/all?/find/count use). Returns a TWO-ELEMENT list
// (truthy-group falsy-group); truthiness is the v0.2 if rule — only #f is falsy.
const partitionFn = (args) => {
  listArity('partition', args, 2); // `partition expects 2 arguments, got <n>` — the v0.2 helper, member/assq/apply/remove's wording with the name replaced
  const [f, lst] = args;
  checkCallableB('partition', f); // f checked BEFORE lst — pinned; `partition expects a function, got <format(f)>` — the v0.11 handler-push! contract wording (a Macro is NOT callable — the v0.14 procedure? rule)
  checkListArg('partition', '', lst); // `partition expects a list, got <format(lst)>` — the v0.2 helper, exact match
  const truthy = [];
  const falsy = [];
  for (const x of lst) {
    if (apply(f, [x]) === false) falsy.push(x); // the v0.2 if rule — only #f is falsy; f's errors propagate unchanged
    else truthy.push(x);                          // 0, "", (quote ()) and every other value are truthy
  }
  return [truthy, falsy]; // NEW two-element list; each group preserves original order; () → (() ())
};
```

**Pinned value rows.** `(partition even? (quote (1 2 3 4 5 6)))` → `((2 4 6) (1 3 5))` · `(partition (lambda (x) (> x 2)) (quote (1 3 2 5)))` → `((3 5) (1 2))` · `(partition identity (quote ()))` → `(() ())` · `(partition (lambda (x) x) (quote (0 ())))` → `((0 ()) ())` (truthiness rows — `0` and `(quote ())` are truthy, the v0.2 if rule; only `#f` is falsy) · `(partition car (quote ((1 a) (2 b))))` → `((1 2) ())` (f's results `1` and `2` are truthy) · `(display (partition even? (quote (1 2 3 4 5 6))))` prints `((2 4 6) (1 3 5))`.

### v0.22.3 `replicate` — a list of n copies (src/builtins.js)

`(replicate n x)` — exactly two arguments (else `builtin: replicate expects 2 arguments, got <n>` — the §v0.2 `listArity` wording); `n` is validated by **one inline check** covering both non-integers and negatives — the §v0.15 `list-set!` custom-wording precedent (`checkIntegerB`'s `expects an integer` wording would not cover negatives): non-integer **or** negative → `builtin: replicate expects a non-negative integer, got <formatted value>` (so `(replicate 1.5 (quote a))` and `(replicate -1 (quote a))` share one message shape); `x` is **any value** — no type check (the §v0.17 `const` x-precedent). Check order pinned: arity → `n`; `x` is never validated.

Returns a **new** list of `n` copies of `x` — the value repeated **by reference** (the §v0.21 `vector-fill!` value precedent — every slot holds the same value; a list-valued `x` gives slots that are `eq?` to each other and to `x`): `(replicate 3 (quote a))` → `(a a a)`; `(replicate 0 5)` → `()`; `(replicate 2 (quote (1)))` → `((1) (1))` — both slots hold the SAME array reference.

**Reference implementation:**

```js
// v0.22 — a list of n copies of x (the §v0.21 vector-fill! value precedent — the value
// repeated by reference; x is any value — the §v0.17 const x-precedent). n is validated
// by ONE inline check covering non-integers AND negatives — the §v0.15 list-set!
// custom-wording precedent (checkIntegerB's wording would not cover negatives).
const replicateFn = (args) => {
  listArity('replicate', args, 2); // `replicate expects 2 arguments, got <n>` — the v0.2 helper, member/assq/apply/remove's wording with the name replaced
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `replicate expects a non-negative integer, got ${format(n)}`); // one inline check — 1.5 and -1 share this message shape (the list-set! inline-check precedent)
  return new Array(n).fill(x); // NEW array of n references to x (the vector-fill! value precedent); n = 0 → []
};
```

**Pinned value rows.** `(replicate 3 (quote a))` → `(a a a)` · `(replicate 0 5)` → `()` · `(replicate 2 (quote (1)))` → `((1) (1))` (both slots `===` the input list — the shared-reference proof) · `(replicate 1 (vector 1 2))` → `(#(1 2))` (`x` any value — the `const` x-precedent) · `(display (replicate 3 (quote a)))` prints `(a a a)`.

Table entries (appended after `'vector-fill!': vectorFillFn,`): `'flatten': flattenFn,` · `'partition': partitionFn,` · `'replicate': replicateFn,`

### v0.22.4 Exact-errors table (every v0.22 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('flatten')([])` | `builtin: flatten expects 1 argument, got 0` |
| builtin | `env.get('flatten')([[1], [2]])` | `builtin: flatten expects 1 argument, got 2` |
| builtin | `env.get('flatten')(5)` | `builtin: flatten expects a list, got 5` |
| builtin | `env.get('flatten')('ab')` | `builtin: flatten expects a list, got ab` |
| builtin | `env.get('flatten')(true)` | `builtin: flatten expects a list, got #t` |
| builtin | `env.get('flatten')(new Sym('a'))` | `builtin: flatten expects a list, got a` |
| builtin | `env.get('flatten')(new Vector([1, 2]))` | `builtin: flatten expects a list, got #(1 2)` |
| builtin | `env.get('partition')([])` | `builtin: partition expects 2 arguments, got 0` |
| builtin | `env.get('partition')([env.get('car')])` | `builtin: partition expects 2 arguments, got 1` |
| builtin | `env.get('partition')([env.get('car'), [1], 3])` | `builtin: partition expects 2 arguments, got 3` |
| builtin | `env.get('partition')([5, [1]])` | `builtin: partition expects a function, got 5` |
| builtin | `env.get('partition')([5, 5])` | `builtin: partition expects a function, got 5` |
| builtin | `env.get('partition')([new Sym('a'), [1]])` | `builtin: partition expects a function, got a` |
| builtin | `env.get('partition')(['ab', [1]])` | `builtin: partition expects a function, got ab` |
| builtin | `env.get('partition')([true, [1]])` | `builtin: partition expects a function, got #t` |
| builtin | `env.get('partition')([new Vector([1]), [1]])` | `builtin: partition expects a function, got #(1)` |
| builtin | `env.get('partition')([[1], [1]])` | `builtin: partition expects a function, got (1)` |
| builtin | `env.get('partition')([env.get('car'), 5])` | `builtin: partition expects a list, got 5` |
| builtin | `env.get('partition')([env.get('car'), 'ab'])` | `builtin: partition expects a list, got ab` |
| builtin | `env.get('partition')([env.get('car'), true])` | `builtin: partition expects a list, got #t` |
| builtin | `env.get('partition')([env.get('car'), new Vector([1, 2])])` | `builtin: partition expects a list, got #(1 2)` |
| builtin | `env.get('replicate')([])` | `builtin: replicate expects 2 arguments, got 0` |
| builtin | `env.get('replicate')([1])` | `builtin: replicate expects 2 arguments, got 1` |
| builtin | `env.get('replicate')([1, 2, 3])` | `builtin: replicate expects 2 arguments, got 3` |
| builtin | `env.get('replicate')([-1, new Sym('a')])` | `builtin: replicate expects a non-negative integer, got -1` |
| builtin | `env.get('replicate')([1.5, new Sym('a')])` | `builtin: replicate expects a non-negative integer, got 1.5` |
| builtin | `env.get('replicate')([NaN, 1])` | `builtin: replicate expects a non-negative integer, got NaN` |
| builtin | `env.get('replicate')([Infinity, 1])` | `builtin: replicate expects a non-negative integer, got Infinity` |

(All v0.22 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(flatten 5)` reach the table entry and produce the same messages as the direct calls above. `partition` checks `f` before `lst`, so `(partition 5 5)` — both arguments bad — reports the `f` error; `replicate` never validates `x`, so no `x`-type error exists. The f-error-propagation row `(partition cdr (quote (1)))` → `builtin: cdr expects a list, got 1` is `cdr`'s own message travelling unchanged through the §v0.2.7 `apply` path (the §v0.20 `apply`/§v0.16 `hash-update!` precedent), not a `partition`-composed message.)

### v0.22.5 `examples/v22.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 8-line program yields exactly 7 stdout lines (the `define` line computes but prints nothing). `bin/sxpr.js` is untouched (the v0.21 lesson: the v0.21 spec once claimed a bare `(vector-set! …)` line "prints nothing" and the coder changed `bin` to match, which had to be reverted — v0.22's program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v22.sxpr — v0.22 feature tour (SPEC.md §v0.22)
; Run: node bin/sxpr.js examples/v22.sxpr
; Pinned expected stdout — exactly the 7 lines after this comment block:
; (1 2 3 4 5)
; ()
; (a)
; ((2 4 6) (1 3 5))
; ((3 5) (1 2))
; (a a a)
; ()

(display (flatten (quote (1 (2 (3 4)) 5))))
(display (flatten (quote ())))
(display (flatten (quote (a))))
(display (partition even? (quote (1 2 3 4 5 6))))
(display (partition (lambda (x) (> x 2)) (quote (1 3 2 5))))
(define r (replicate 3 (quote a)))
(display r)
(display (replicate 0 5))
```

Derivation notes: line 1 `(flatten (quote (1 (2 (3 4)) 5)))` → `(1 2 3 4 5)` (full recursive flatten); line 2 `(flatten (quote ()))` → `()`; line 3 `(flatten (quote (a)))` → `(a)`; line 4 `(partition even? (quote (1 2 3 4 5 6)))` → `((2 4 6) (1 3 5))` (truthy group `(2 4 6)`, falsy group `(1 3 5)`); line 5 `(partition (lambda (x) (> x 2)) (quote (1 3 2 5)))` → `((3 5) (1 2))`; line 6 `(define r (replicate 3 (quote a)))` prints nothing (the §5 echo rule silences `define`); line 7 `(display r)` → `(a a a)`; line 8 `(display (replicate 0 5))` → `()`.

### v0.22.6 v0.1–v0.21 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.21 precedent); `listArity`/`checkListArg`/`checkCallableB` are reused with their exact templates, none is refactored.
- `test/flatten.test.js` / `test/partition.test.js`: created in v0.22 — the §v0.22.1–§v0.22.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows).
- `test/apply.test.js` / `test/combinators.test.js` / `test/higher.test.js` / `test/wrangle.test.js`: `apply`/`compose`/`const`/`curry`/`exists?`/`all?`/`find`/`count`/`group-by` byte-identical → pass; `partition` is a distinct new key that reuses `checkCallableB` and the §v0.2.7 `apply` path without touching them.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output gains `flatten`, `partition`, `replicate` in sorted position (the §v0.12–§v0.21 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`); `Vector` and `HashMap` are consumed by `test/flatten.test.js` via `../src/ast.js` directly (the §v0.20 `test/apply.test.js` / §v0.21 `test/vext.test.js` direct-import precedent) — no barrel change.

## v0.23 — str-repeat, number->hex, hex->number

**Scope.** v0.23 adds exactly three features — **`str-repeat`** (a new `BUILTIN_TABLE` entry, 146 → 149: string repetition — the §v0.22 `replicate` string sibling, the value repeated `n` times now on the string type), **`number->hex`** (a new entry: lowercase hexadecimal rendering — the §v0.8.1 `number->string` radix sibling, `toString(16)` where `number->string` uses `String(n)`), and **`hex->number`** (a new entry: hexadecimal parsing — the §v0.13 `string->number` radix sibling and the exact inverse of `number->hex`) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.22 remain in force verbatim; this section extends §3.10 (builtin table: 146 → 149 entries); it adds no new value class, no new `format` case, no new error phase (every v0.23 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.22.

**Files touched by v0.23** (every other path in the tree stays byte-identical to v0.22):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (146 → 149: `'str-repeat'`, `'number->hex'`, `'hex->number'`); the 146 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.22 named-const precedent — `strRepeatFn` (the §v0.2 `listArity` + §v0.13 `checkString` pair plus the §v0.22 `replicateFn` inline non-negative-integer check — the `replicate` string sibling), `numberHexFn` (the §v0.13 `strArity` helper + one inline non-negative-integer check — the §v0.22 `replicate` inline-check wording with the name replaced), `hexNumberFn` (the §v0.13 `strArity` helper + ONE inline `/^[0-9a-fA-F]+$/` validity check that subsumes the type check — the §v0.15 `parse-int` regex-check precedent, the §v0.22 inline-check pattern); **no import changes** — `SxprError` and `format` are already imported from `./errors.js`/`./ast.js` |
| `test/repeat.test.js` | create — the §v0.23.1 battery: `str-repeat` direct-call value + error rows (the `env.get(name)(args)` pattern — value rows `"ab"`×3/`"x"`×0/`""`×3/`"ha"`×2, s-type rows number/`Sym`/list proving `s` is checked BEFORE `n`, n rows `-1`/`1.5` sharing one message shape, arity rows 0/1/3) plus `runSource` rows incl. the `(display (str-repeat "x" 0))` blank-line row |
| `test/hex.test.js` | create — the §v0.23.2/§v0.23.3 battery: `number->hex` value + error rows and `hex->number` value + error rows incl. the invalid-hex rows (`"zz"`, `"0x10"` — prefix rejected) and the non-string row (`5` → `got 5`), the arity rows for both names, and the round-trip rows `(hex->number (number->hex 255))` → `255` / `(number->hex (hex->number "ff"))` → `"ff"`, via direct + `runSource` |
| `examples/v23.sxpr` | create — the §v0.23.5 program; header comment pins the 8-line expected stdout (the final empty line encoded as a bare `;`) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.22 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.22 precedent) |

**Name-collision check (re-verified against the current 146-key table).** `str-repeat`, `number->hex` and `hex->number` are all **NOT** existing `BUILTIN_TABLE` keys — re-verified by enumerating the shipped table and grepping `src/` and `test/`: the string family is `str`/`strlen`/`str-append`/`str-ref`/`str-substr`/`str-upcase`/`str-downcase` plus the §v0.13/§v0.19 `string-*` set (`string-reverse`/`string-trim`/`string-split`/`string-join`/`string-indexof`/`string-replace`/`string-upcase`/`string-downcase`/`string=?`/`string<?`/`string>?`/`string<=?`/`string>=?`/`string->symbol`/`string->number`) with no `repeat` form — the only `repeat` occurrence anywhere in `src/` is the word "repeated" inside the §v0.22 `replicateFn` comment; `hex` occurs nowhere in `src/` or `test/` (zero matches), so neither `number->hex` nor `hex->number` exists as a key or identifier — the conversion set is `number->string`/`string->number`/`parse-int`/`symbol->string`/`string->symbol` with no hex forms. The three new keys add no aliasing and change no existing lookup. Table count: 146 → 149.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — arity helper (str-repeat calls it with n = 2; the §v0.22 replicate sibling):
//   listArity('str-repeat', args, 2) → `builtin: str-repeat expects 2 arguments, got <n>`
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.13 — string-family arity helper (number->hex and hex->number each call it with
//   n = 1; its body is byte-identical to listArity's — the two helpers are the same
//   template kept separate per the §v0.22 "none is refactored" rule; number->string's
//   v0.8.1 inline check is the same wording inlined):
//   strArity('number->hex', args, 1) → `builtin: number->hex expects 1 argument, got <n>`
//   strArity('hex->number', args, 1)  → `builtin: hex->number expects 1 argument, got <n>`
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.13 — string-type helper (str-repeat calls it with its name replaced; number->hex
//   and hex->number do NOT call it — each validates its argument with one inline check):
//   checkString('str-repeat', s) → `builtin: str-repeat expects a string, got ${format(s)}`
function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}
```

### v0.23.1 `str-repeat` — string repetition (src/builtins.js)

`(str-repeat s n)` — exactly two arguments (else `builtin: str-repeat expects 2 arguments, got <n>` — the §v0.2 `listArity` wording, the §v0.22 `replicate` sibling pattern); `s` is checked **FIRST** and must be a string (else `builtin: str-repeat expects a string, got <formatted value>` — the §v0.13 `checkString` wording with the name replaced); `n` must be a non-negative integer — **one inline check** covering both non-integers and negatives, the §v0.22 `replicateFn` inline-check wording pattern with the name replaced: non-integer **or** negative → `builtin: str-repeat expects a non-negative integer, got <formatted value>` (so `(str-repeat "ab" -1)` and `(str-repeat "ab" 1.5)` share one message shape). Check order pinned: arity → `s` → `n` — `(str-repeat 5 -1)` reports the `s` error (`builtin: str-repeat expects a string, got 5`), never the `n` error.

Returns a **new** string: `s` repeated `n` times (JS `String.prototype.repeat`): `(str-repeat "ab" 3)` → `"ababab"`; `(str-repeat "x" 0)` → `""` (the empty string — `display` renders it as a blank line); `(str-repeat "" 3)` → `""`. The string sibling of §v0.22 `replicate` — the value repeated `n` times; strings are immutable primitives, so the §v0.22 shared-reference question is moot here (`replicate`'s `new Array(n).fill(x)` aliasing has no observable effect on a string value).

**Reference implementation (appended to `BUILTIN_TABLE` after `'replicate': replicateFn,`; the §v0.20–§v0.22 named-const precedent — existing entries byte-identical):**

```js
// v0.23 — string repetition (the §v0.22 replicate string sibling — the value repeated
// n times, now on the string type). s is checked FIRST via the §v0.13 checkString
// helper; n via the §v0.22 replicateFn inline non-negative-integer check — one check
// covering non-integers AND negatives, so 1.5 and -1 share the message shape.
const strRepeatFn = (args) => {
  listArity('str-repeat', args, 2); // `str-repeat expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [s, n] = args;
  checkString('str-repeat', s); // s checked BEFORE n — pinned; `str-repeat expects a string, got ${format(s)}` — the v0.13 helper, exact match
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `str-repeat expects a non-negative integer, got ${format(n)}`); // one inline check — the §v0.22 replicate inline-check wording, name replaced
  return s.repeat(n); // JS String.repeat — ("ab", 3) → "ababab"; ("x", 0) → ""; ("", 3) → ""
};
```

**Pinned value rows.** `(str-repeat "ab" 3)` → `"ababab"` · `(str-repeat "x" 0)` → `""` (`display` prints a blank line — the §v0.2.9 empty-line precedent) · `(str-repeat "" 3)` → `""` · `(str-repeat "ha" 2)` → `"haha"` · `(str-repeat "a" 1)` → `"a"` · `(display (str-repeat "ab" 3))` prints `ababab` · `(display (str-repeat "x" 0))` prints the blank line.

### v0.23.2 `number->hex` — lowercase hexadecimal rendering (src/builtins.js)

`(number->hex n)` — exactly one argument (else `builtin: number->hex expects 1 argument, got <n>` — the §v0.13 `strArity` wording, `number->string`'s pattern); `n` must be a non-negative integer — **one inline check** covering both non-integers and negatives, the §v0.22 `replicate` inline-check wording with the name replaced: non-integer **or** negative → `builtin: number->hex expects a non-negative integer, got <formatted value>` (a string argument reports `builtin: number->hex expects a non-negative integer, got ff` — `format`'s raw string rendering, the §v0.22 `env.get('replicate')([1.5, …])` → `got 1.5` row shape; `number->string`'s own `expects a number` wording belongs to `number->string` and is untouched). Check order pinned: arity → `n`.

Returns the lowercase hexadecimal form via JS `Number.prototype.toString(16)`: `(number->hex 255)` → `"ff"`; `(number->hex 16)` → `"10"`; `(number->hex 0)` → `"0"`; `(number->hex 4096)` → `"1000"`. The radix sibling of §v0.8.1 `number->string` (decimal `String(n)`) — same one-argument conversion shape, different radix.

**Reference implementation:**

```js
// v0.23 — lowercase hexadecimal rendering (the §v0.8.1 number->string radix sibling —
// toString(16) where number->string uses String(n)). n is validated by ONE inline
// check covering non-integers AND negatives — the §v0.22 replicate inline-check
// wording with the name replaced (a string arg reports `got ff`, format's raw form).
const numberHexFn = (args) => {
  strArity('number->hex', args, 1); // `number->hex expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `number->hex expects a non-negative integer, got ${format(n)}`); // one inline check — the §v0.22 replicate pattern, name replaced
  return n.toString(16); // lowercase hex — 255 → "ff"; 16 → "10"; 0 → "0"; 4096 → "1000"
};
```

**Pinned value rows.** `(number->hex 255)` → `"ff"` · `(number->hex 16)` → `"10"` · `(number->hex 0)` → `"0"` · `(number->hex 1)` → `"1"` · `(number->hex 4096)` → `"1000"` · `(number->hex 10)` → `"a"` · `(display (number->hex 255))` prints `ff`.

### v0.23.3 `hex->number` — hexadecimal parsing (src/builtins.js)

`(hex->number s)` — exactly one argument (else `builtin: hex->number expects 1 argument, got <n>` — the §v0.13 `strArity` wording); `s` must be a valid hex string — **ONE inline check**, the `/^[0-9a-fA-F]+$/` pattern (the §v0.15 `parse-int` regex-check precedent, the §v0.22 inline-check pattern): the single condition subsumes the type check, so a non-string value fails it too — `(hex->number 5)` → `builtin: hex->number expects a hex string, got 5` (the `typeof s !== 'string'` clause is required in the condition: a bare `/^[0-9a-fA-F]+$/.test(5)` would coerce `5` to `"5"` and pass). The message is `builtin: hex->number expects a hex string, got <formatted value>` — so `(hex->number "zz")` → `...got zz` raw, `(hex->number "0x10")` → `...got 0x10` (the `0x` prefix is **not** accepted), `(hex->number "")` → `...got ` (the `+` quantifier rejects the empty string). Check order pinned: arity → `s`.

Returns the number via `parseInt(s, 16)`: `(hex->number "ff")` → `255`; `(hex->number "FF")` → `255`; `(hex->number "0")` → `0`; `(hex->number "10")` → `16`; `(hex->number "deadbeef")` → `3735928559`. The exact inverse of `number->hex` — round-trips pin: `(hex->number (number->hex 255))` → `255` and `(number->hex (hex->number "ff"))` → `"ff"`. The radix sibling of §v0.13 `string->number` (decimal `Number(t)`).

**Reference implementation:**

```js
// v0.23 — hexadecimal parsing (the §v0.13 string->number radix sibling; the exact
// inverse of number->hex). ONE inline check validates type AND content together —
// the §v0.15 parse-int regex precedent (the §v0.22 inline-check pattern): the
// typeof clause is required because a bare regex test coerces (test(5) sees "5"
// and would pass).
const hexNumberFn = (args) => {
  strArity('hex->number', args, 1); // `hex->number expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [s] = args;
  if (typeof s !== 'string' || !/^[0-9a-fA-F]+$/.test(s)) throw new SxprError('builtin', `hex->number expects a hex string, got ${format(s)}`); // "zz" → got zz; "0x10" → got 0x10 (prefix rejected); 5 → got 5; "" → `got ` (empty)
  return parseInt(s, 16); // "ff" → 255; "FF" → 255; "0" → 0; "10" → 16; "deadbeef" → 3735928559
};
```

**Pinned value rows.** `(hex->number "ff")` → `255` · `(hex->number "FF")` → `255` · `(hex->number "0")` → `0` · `(hex->number "10")` → `16` · `(hex->number "deadbeef")` → `3735928559` · `(hex->number (number->hex 255))` → `255` (round-trip row 1) · `(number->hex (hex->number "ff"))` → `"ff"` (round-trip row 2) · `(display (hex->number "ff"))` prints `255`.

Table entries (appended after `'replicate': replicateFn,`): `'str-repeat': strRepeatFn,` · `'number->hex': numberHexFn,` · `'hex->number': hexNumberFn,`

### v0.23.4 Exact-errors table (every v0.23 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('str-repeat')([])` | `builtin: str-repeat expects 2 arguments, got 0` |
| builtin | `env.get('str-repeat')(['ab'])` | `builtin: str-repeat expects 2 arguments, got 1` |
| builtin | `env.get('str-repeat')(['ab', 3, 9])` | `builtin: str-repeat expects 2 arguments, got 3` |
| builtin | `env.get('str-repeat')([5, 3])` | `builtin: str-repeat expects a string, got 5` |
| builtin | `env.get('str-repeat')([5, -1])` | `builtin: str-repeat expects a string, got 5` (both args bad — `s` checked BEFORE `n`, the `s` error wins) |
| builtin | `env.get('str-repeat')([new Sym('a'), 3])` | `builtin: str-repeat expects a string, got a` |
| builtin | `env.get('str-repeat')([[1, 2], 3])` | `builtin: str-repeat expects a string, got (1 2)` |
| builtin | `env.get('str-repeat')([true, 3])` | `builtin: str-repeat expects a string, got #t` |
| builtin | `env.get('str-repeat')(['ab', -1])` | `builtin: str-repeat expects a non-negative integer, got -1` |
| builtin | `env.get('str-repeat')(['ab', 1.5])` | `builtin: str-repeat expects a non-negative integer, got 1.5` (shares the shape with the `-1` row — the §v0.22 `replicate` precedent) |
| builtin | `env.get('str-repeat')(['ab', NaN])` | `builtin: str-repeat expects a non-negative integer, got NaN` |
| builtin | `env.get('str-repeat')(['ab', Infinity])` | `builtin: str-repeat expects a non-negative integer, got Infinity` |
| builtin | `env.get('str-repeat')(['ab', '3'])` | `builtin: str-repeat expects a non-negative integer, got 3` (string `n` — `format`'s raw rendering) |
| builtin | `env.get('number->hex')([])` | `builtin: number->hex expects 1 argument, got 0` |
| builtin | `env.get('number->hex')([1, 2])` | `builtin: number->hex expects 1 argument, got 2` |
| builtin | `env.get('number->hex')([-1])` | `builtin: number->hex expects a non-negative integer, got -1` |
| builtin | `env.get('number->hex')([1.5])` | `builtin: number->hex expects a non-negative integer, got 1.5` |
| builtin | `env.get('number->hex')([NaN])` | `builtin: number->hex expects a non-negative integer, got NaN` |
| builtin | `env.get('number->hex')([Infinity])` | `builtin: number->hex expects a non-negative integer, got Infinity` |
| builtin | `env.get('number->hex')(['ff'])` | `builtin: number->hex expects a non-negative integer, got ff` (string arg — the inline check subsumes the type check) |
| builtin | `env.get('number->hex')([new Sym('a')])` | `builtin: number->hex expects a non-negative integer, got a` |
| builtin | `env.get('number->hex')([true])` | `builtin: number->hex expects a non-negative integer, got #t` |
| builtin | `env.get('hex->number')([])` | `builtin: hex->number expects 1 argument, got 0` |
| builtin | `env.get('hex->number')(['ff', 'ff'])` | `builtin: hex->number expects 1 argument, got 2` |
| builtin | `env.get('hex->number')(['zz'])` | `builtin: hex->number expects a hex string, got zz` |
| builtin | `env.get('hex->number')(['0x10'])` | `builtin: hex->number expects a hex string, got 0x10` (the `0x` prefix is NOT accepted) |
| builtin | `env.get('hex->number')([''])` | `builtin: hex->number expects a hex string, got ` (the `+` quantifier rejects the empty string — the message ends `got ` with nothing after it) |
| builtin | `env.get('hex->number')([5])` | `builtin: hex->number expects a hex string, got 5` (the `typeof` clause is required — a bare regex test would coerce `5` → `"5"` and pass) |
| builtin | `env.get('hex->number')([new Sym('ff')])` | `builtin: hex->number expects a hex string, got ff` |
| builtin | `env.get('hex->number')([true])` | `builtin: hex->number expects a hex string, got #t` |
| builtin | `env.get('hex->number')([[1]])` | `builtin: hex->number expects a hex string, got (1)` |

(All v0.23 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(str-repeat 5 3)` reach the table entries and produce the same messages as the direct calls above. `str-repeat` checks `s` before `n`, so `(str-repeat 5 -1)` reports the `s` error; `number->hex` and `hex->number` each validate their single argument with one inline check, so no second type-check message exists for either name.)

### v0.23.5 `examples/v23.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-line program yields exactly 8 stdout lines (the `define` line computes but prints nothing; the final line is empty — `(display (str-repeat "x" 0))` renders the empty string as a blank line). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v23.sxpr — v0.23 feature tour (SPEC.md §v0.23)
; Run: node bin/sxpr.js examples/v23.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; ababab
; ff
; 10
; 0
; 255
; 16
; haha
;

(display (str-repeat "ab" 3))
(display (number->hex 255))
(display (number->hex 16))
(display (number->hex 0))
(display (hex->number "ff"))
(display (hex->number "10"))
(define s (str-repeat "ha" 2))
(display s)
(display (str-repeat "x" 0))
```

The eighth pinned line is empty — encoded as a bare `;` per the empty-line convention. The brief attributes this to v0.15; the shipped examples date the convention to §v0.2.9 (`examples/v02.sxpr` line 17 is a bare `;` pinning the `(display (str-append))` empty line — cited by §v0.10.5 as "the v02 §v0.2.9 empty-line precedent" and reused in `v10.sxpr` and `v13.sxpr`; `v15.sxpr` itself has no empty stdout line). The encoding the brief specifies matches the shipped one exactly — only the version attribution differs, documented here per the standing "the codebase wins" lesson.

Derivation notes: line 1 `(str-repeat "ab" 3)` → `ababab`; line 2 `(number->hex 255)` → `ff`; line 3 `(number->hex 16)` → `10`; line 4 `(number->hex 0)` → `0`; line 5 `(hex->number "ff")` → `255`; line 6 `(hex->number "10")` → `16`; line 7 `(define s (str-repeat "ha" 2))` prints nothing (the §5 echo rule silences `define`); line 8 `(display s)` → `haha`; line 9 `(display (str-repeat "x" 0))` → `""` → the blank eighth stdout line.

### v0.23.6 v0.1–v0.22 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.22 precedent); `listArity`/`strArity`/`checkString` are reused with their exact templates, none is refactored.
- `test/repeat.test.js` / `test/hex.test.js`: created in v0.23 — the §v0.23.1–§v0.23.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows incl. the blank-line and round-trip rows).
- `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js`: `str`/`strlen`/`str-append`/`str-ref`/`str-substr`/`str-upcase`/`str-downcase` and the `string-*` family byte-identical → pass; `str-repeat` is a distinct new key.
- `test/conversions.test.js`: `number->string`/`string->symbol` byte-identical → pass; `number->hex` is a distinct new key (the `strArity` template reused with the name replaced; the helper itself untouched).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched → `heap-dump` output gains `str-repeat`, `number->hex`, `hex->number` in sorted position (the §v0.12–§v0.22 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`) — no barrel change (the §v0.20–§v0.22 precedent).

## v0.24 — number->binary, binary->number, number->octal, octal->number

**Scope.** v0.24 adds exactly four features — **`number->binary`** (a new `BUILTIN_TABLE` entry, 149 → 153: base-2 rendering — the §v0.23 `number->hex` radix sibling, `toString(2)` where `number->hex` uses `toString(16)` and §v0.8.1 `number->string` uses `String(n)`), **`binary->number`** (a new entry: base-2 parsing — the exact inverse of `number->binary` and the §v0.23 `hex->number` inline-check sibling), **`number->octal`** (a new entry: base-8 rendering — the §v0.23 `number->hex` radix sibling, `toString(8)`), and **`octal->number`** (a new entry: base-8 parsing — the exact inverse of `number->octal` and the §v0.23 `hex->number` inline-check sibling) — four new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.23 remain in force verbatim; this section extends §3.10 (builtin table: 149 → 153 entries); it adds no new value class, no new `format` case, no new error phase (every v0.24 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.23.

**Files touched by v0.24** (every other path in the tree stays byte-identical to v0.23):

| path | change |
|---|---|
| `src/builtins.js` | modify — four entries appended to `BUILTIN_TABLE` (149 → 153: `'number->binary'`, `'binary->number'`, `'number->octal'`, `'octal->number'`); the 149 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.23 named-const precedent — `numberBinaryFn` (the §v0.13 `strArity` helper + one inline non-negative-integer check — the §v0.23 `numberHexFn` inline-check wording, name replaced), `binaryNumberFn` (the §v0.13 `strArity` helper + ONE inline `/^[01]+$/` validity check that subsumes the type check — the §v0.23 `hexNumberFn` precedent), `numberOctalFn` (the §v0.13 `strArity` helper + one inline non-negative-integer check — the §v0.23 `numberHexFn` inline-check wording, name replaced), `octalNumberFn` (the §v0.13 `strArity` helper + ONE inline `/^[0-7]+$/` validity check that subsumes the type check — the §v0.23 `hexNumberFn` precedent, article `an`: `expects an octal string`); **no import changes** — `SxprError` and `format` are already imported from `./errors.js`/`./ast.js` |
| `test/binary.test.js` | create — the §v0.24.1/§v0.24.2 battery: `number->binary` value + error rows and `binary->number` value + error rows incl. the invalid-binary rows (`"102"`, `"0b101"` — prefix rejected), the empty-string row (`""` → `got `), the non-string row (`5` → `got 5`), the arity rows for both names, and the round-trip rows `(binary->number (number->binary 42))` → `42` / `(number->binary (binary->number "101"))` → `"101"`, via direct + `runSource` (the §v0.23 `test/hex.test.js` shape) |
| `test/octal.test.js` | create — the §v0.24.3/§v0.24.4 battery: `number->octal` value + error rows and `octal->number` value + error rows incl. the invalid-octal rows (`"8"`, `"0o17"` — prefix rejected), the empty-string row (`""` → `got `), the non-string row (`5` → `got 5`), the arity rows for both names, and the round-trip rows `(octal->number (number->octal 255))` → `255` / `(number->octal (octal->number "377"))` → `"377"`, via direct + `runSource` |
| `examples/v24.sxpr` | create — the §v0.24.6 program; header comment pins the 8-line expected stdout (the brief-vs-shipped note in §v0.24.6 documents why the pin is 8 lines, not the brief's 9) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.23 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the four new names are auto-defined with no barrel or bin change (the §v0.13–§v0.23 precedent) |

**Name-collision check (re-verified against the current 149-key table).** All four names — `number->binary`, `binary->number`, `number->octal`, `octal->number` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 149 keys: the keys matching `binary` or `octal` (any case) number zero, and the conversion set is exactly `parse-int`/`number->string`/`string->symbol`/`symbol->string`/`string->number`/`number->hex`/`hex->number` (plus the structural `hash->list`/`vector->list`/`list->vector`) with no binary or octal forms — confirming the orchestrator's check of the 149-key table (`number->hex`/`hex->number` exist as the v0.23 pair; no binary or octal sibling does). The four new keys add no aliasing and change no existing lookup. Table count: 149 → 153.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.13 — string-family arity helper (all four v0.24 entries call it with n = 1; its
//   body is byte-identical to listArity's — the two helpers are the same template kept
//   separate per the §v0.22 "none is refactored" rule; number->hex's and hex->number's
//   v0.23 entries call it the same way):
//   strArity('number->binary', args, 1) → `builtin: number->binary expects 1 argument, got <n>`
//   strArity('binary->number', args, 1) → `builtin: binary->number expects 1 argument, got <n>`
//   strArity('number->octal', args, 1)  → `builtin: number->octal expects 1 argument, got <n>`
//   strArity('octal->number', args, 1)  → `builtin: octal->number expects 1 argument, got <n>`
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}
```

The two v0.23 inline-check shapes the four entries copy with the name replaced (quoted from `src/builtins.js`):

```js
// number->hex (v0.23) — the non-negative-integer inline check, copied verbatim into
//   number->binary and number->octal with the name replaced:
if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `number->hex expects a non-negative integer, got ${format(n)}`);

// hex->number (v0.23) — the ONE inline check validating type AND content together,
//   copied into binary->number (/^[01]+$/) and octal->number (/^[0-7]+$/) with the
//   name and pattern replaced (the typeof clause is required — a bare regex test coerces):
if (typeof s !== 'string' || !/^[0-9a-fA-F]+$/.test(s)) throw new SxprError('builtin', `hex->number expects a hex string, got ${format(s)}`);
```

### v0.24.1 `number->binary` — base-2 rendering (src/builtins.js)

`(number->binary n)` — exactly one argument (else `builtin: number->binary expects 1 argument, got <n>` — the §v0.13 `strArity` wording, `number->hex`'s exact pattern); `n` must be a non-negative integer — **one inline check** covering both non-integers and negatives, the §v0.23 `number->hex` inline-check wording with the name replaced: non-integer **or** negative → `builtin: number->binary expects a non-negative integer, got <formatted value>` (a string argument reports `builtin: number->binary expects a non-negative integer, got 101` — `format`'s raw string rendering, the §v0.23 `env.get('number->hex')(['ff'])` → `got ff` row shape). Check order pinned: arity → `n`.

Returns the base-2 form via JS `Number.prototype.toString(2)`: `(number->binary 5)` → `"101"`; `(number->binary 0)` → `"0"`; `(number->binary 1)` → `"1"`; `(number->binary 255)` → `"11111111"`; `(number->binary 42)` → `"101010"`. The radix sibling of §v0.23 `number->hex` (`toString(16)`) and §v0.8.1 `number->string` (decimal `String(n)`) — same one-argument conversion shape, different radix.

**Reference implementation (appended to `BUILTIN_TABLE` after `'hex->number': hexNumberFn,`; the §v0.20–§v0.23 named-const precedent — existing entries byte-identical):**

```js
// v0.24 — base-2 rendering (the §v0.23 number->hex radix sibling — toString(2) where
// number->hex uses toString(16) and number->string uses String(n)). n is validated by
// ONE inline check covering non-integers AND negatives — the §v0.23 numberHexFn
// inline-check wording with the name replaced (a string arg reports `got 101`, format's raw form).
const numberBinaryFn = (args) => {
  strArity('number->binary', args, 1); // `number->binary expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `number->binary expects a non-negative integer, got ${format(n)}`); // one inline check — the §v0.23 numberHexFn pattern, name replaced
  return n.toString(2); // base-2 — 5 → "101"; 0 → "0"; 1 → "1"; 255 → "11111111"; 42 → "101010"
};
```

**Pinned value rows.** `(number->binary 5)` → `"101"` · `(number->binary 0)` → `"0"` · `(number->binary 1)` → `"1"` · `(number->binary 255)` → `"11111111"` · `(number->binary 42)` → `"101010"` · `(display (number->binary 5))` prints `101`.

### v0.24.2 `binary->number` — base-2 parsing (src/builtins.js)

`(binary->number s)` — exactly one argument (else `builtin: binary->number expects 1 argument, got <n>` — the §v0.13 `strArity` wording); `s` must be a valid binary string — **ONE inline check**, the `typeof s === 'string' && /^[01]+$/` pattern (the §v0.23 `hex->number` precedent — the `typeof` clause is required because a bare regex test coerces: `test(5)` sees `"5"` and would pass): else `builtin: binary->number expects a binary string, got <formatted value>` — so `(binary->number "102")` → `...got 102` raw, `(binary->number "0b101")` → `...got 0b101` (the `0b` prefix is **not** accepted), `(binary->number 5)` → `...got 5`, `(binary->number "")` → `...got ` (the `+` quantifier rejects the empty string). Check order pinned: arity → `s`.

Returns the number via `parseInt(s, 2)`: `(binary->number "101")` → `5`; `(binary->number "0")` → `0`; `(binary->number "1")` → `1`; `(binary->number "11111111")` → `255`. The exact inverse of `number->binary` — round-trips pin: `(binary->number (number->binary 42))` → `42` and `(number->binary (binary->number "101"))` → `"101"`. The radix sibling of §v0.23 `hex->number` (`parseInt(s, 16)`).

**Reference implementation:**

```js
// v0.24 — base-2 parsing (the exact inverse of number->binary; the §v0.23 hex->number
// inline-check sibling). ONE inline check validates type AND content together — the
// typeof clause is required because a bare regex test coerces (test(5) sees "5" and
// would pass).
const binaryNumberFn = (args) => {
  strArity('binary->number', args, 1); // `binary->number expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [s] = args;
  if (typeof s !== 'string' || !/^[01]+$/.test(s)) throw new SxprError('builtin', `binary->number expects a binary string, got ${format(s)}`); // "102" → got 102; "0b101" → got 0b101 (prefix rejected); 5 → got 5; "" → `got ` (empty)
  return parseInt(s, 2); // "101" → 5; "0" → 0; "1" → 1; "11111111" → 255
};
```

**Pinned value rows.** `(binary->number "101")` → `5` · `(binary->number "0")` → `0` · `(binary->number "1")` → `1` · `(binary->number "11111111")` → `255` · `(binary->number (number->binary 42))` → `42` (round-trip row 1) · `(number->binary (binary->number "101"))` → `"101"` (round-trip row 2) · `(display (binary->number "101"))` prints `5`.

### v0.24.3 `number->octal` — base-8 rendering (src/builtins.js)

`(number->octal n)` — exactly one argument (else `builtin: number->octal expects 1 argument, got <n>` — the §v0.13 `strArity` wording, `number->hex`'s exact pattern); `n` must be a non-negative integer — **one inline check** covering both non-integers and negatives, the §v0.23 `number->hex` inline-check wording with the name replaced: non-integer **or** negative → `builtin: number->octal expects a non-negative integer, got <formatted value>` (a string argument reports `builtin: number->octal expects a non-negative integer, got 17` — `format`'s raw string rendering, the §v0.23 `env.get('number->hex')(['ff'])` → `got ff` row shape). Check order pinned: arity → `n`.

Returns the base-8 form via JS `Number.prototype.toString(8)`: `(number->octal 8)` → `"10"`; `(number->octal 0)` → `"0"`; `(number->octal 1)` → `"1"`; `(number->octal 7)` → `"7"`; `(number->octal 255)` → `"377"`. The radix sibling of §v0.23 `number->hex` (`toString(16)`) and §v0.8.1 `number->string` (decimal `String(n)`) — same one-argument conversion shape, different radix.

**Reference implementation:**

```js
// v0.24 — base-8 rendering (the §v0.23 number->hex radix sibling — toString(8) where
// number->hex uses toString(16) and number->string uses String(n)). n is validated by
// ONE inline check covering non-integers AND negatives — the §v0.23 numberHexFn
// inline-check wording with the name replaced (a string arg reports `got 17`, format's raw form).
const numberOctalFn = (args) => {
  strArity('number->octal', args, 1); // `number->octal expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `number->octal expects a non-negative integer, got ${format(n)}`); // one inline check — the §v0.23 numberHexFn pattern, name replaced
  return n.toString(8); // base-8 — 8 → "10"; 0 → "0"; 1 → "1"; 7 → "7"; 255 → "377"
};
```

**Pinned value rows.** `(number->octal 8)` → `"10"` · `(number->octal 0)` → `"0"` · `(number->octal 1)` → `"1"` · `(number->octal 7)` → `"7"` · `(number->octal 255)` → `"377"` · `(display (number->octal 8))` prints `10`.

### v0.24.4 `octal->number` — base-8 parsing (src/builtins.js)

`(octal->number s)` — exactly one argument (else `builtin: octal->number expects 1 argument, got <n>` — the §v0.13 `strArity` wording); `s` must be a valid octal string — **ONE inline check**, the `typeof s === 'string' && /^[0-7]+$/` pattern (the §v0.23 `hex->number` precedent): else `builtin: octal->number expects an octal string, got <formatted value>` — **the article is `an`**: the message is `expects an octal string`, never `a octal string` (the only article change across the four entries — `number->hex`, `hex->number` and `binary->number` all use `a`). So `(octal->number "8")` → `...got 8` raw, `(octal->number "0o17")` → `...got 0o17` (the `0o` prefix is **not** accepted), `(octal->number 5)` → `...got 5`, `(octal->number "")` → `...got ` (the `+` quantifier rejects the empty string). Check order pinned: arity → `s`.

Returns the number via `parseInt(s, 8)`: `(octal->number "10")` → `8`; `(octal->number "0")` → `0`; `(octal->number "7")` → `7`; `(octal->number "377")` → `255`. The exact inverse of `number->octal` — round-trips pin: `(octal->number (number->octal 255))` → `255` and `(number->octal (octal->number "377"))` → `"377"`. The radix sibling of §v0.23 `hex->number` (`parseInt(s, 16)`).

**Reference implementation:**

```js
// v0.24 — base-8 parsing (the exact inverse of number->octal; the §v0.23 hex->number
// inline-check sibling). ONE inline check validates type AND content together — the
// typeof clause is required because a bare regex test coerces (test(5) sees "5" and
// would pass). The article is "an": `octal->number expects an octal string`, never
// `a octal string`.
const octalNumberFn = (args) => {
  strArity('octal->number', args, 1); // `octal->number expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [s] = args;
  if (typeof s !== 'string' || !/^[0-7]+$/.test(s)) throw new SxprError('builtin', `octal->number expects an octal string, got ${format(s)}`); // "8" → got 8; "0o17" → got 0o17 (prefix rejected); 5 → got 5; "" → `got ` (empty)
  return parseInt(s, 8); // "10" → 8; "0" → 0; "7" → 7; "377" → 255
};
```

**Pinned value rows.** `(octal->number "10")` → `8` · `(octal->number "0")` → `0` · `(octal->number "7")` → `7` · `(octal->number "377")` → `255` · `(octal->number (number->octal 255))` → `255` (round-trip row 1) · `(number->octal (octal->number "377"))` → `"377"` (round-trip row 2) · `(display (octal->number "10"))` prints `8`.

Table entries (appended after `'hex->number': hexNumberFn,`): `'number->binary': numberBinaryFn,` · `'binary->number': binaryNumberFn,` · `'number->octal': numberOctalFn,` · `'octal->number': octalNumberFn,`

### v0.24.5 Exact-errors table (every v0.24 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('number->binary')([])` | `builtin: number->binary expects 1 argument, got 0` |
| builtin | `env.get('number->binary')([1, 2])` | `builtin: number->binary expects 1 argument, got 2` |
| builtin | `env.get('number->binary')([-1])` | `builtin: number->binary expects a non-negative integer, got -1` |
| builtin | `env.get('number->binary')([1.5])` | `builtin: number->binary expects a non-negative integer, got 1.5` |
| builtin | `env.get('number->binary')([NaN])` | `builtin: number->binary expects a non-negative integer, got NaN` |
| builtin | `env.get('number->binary')([Infinity])` | `builtin: number->binary expects a non-negative integer, got Infinity` |
| builtin | `env.get('number->binary')(['101'])` | `builtin: number->binary expects a non-negative integer, got 101` (string arg — the inline check subsumes the type check) |
| builtin | `env.get('number->binary')([new Sym('a')])` | `builtin: number->binary expects a non-negative integer, got a` |
| builtin | `env.get('number->binary')([true])` | `builtin: number->binary expects a non-negative integer, got #t` |
| builtin | `env.get('binary->number')([])` | `builtin: binary->number expects 1 argument, got 0` |
| builtin | `env.get('binary->number')(['101', '101'])` | `builtin: binary->number expects 1 argument, got 2` |
| builtin | `env.get('binary->number')(['102'])` | `builtin: binary->number expects a binary string, got 102` |
| builtin | `env.get('binary->number')(['0b101'])` | `builtin: binary->number expects a binary string, got 0b101` (the `0b` prefix is NOT accepted) |
| builtin | `env.get('binary->number')([''])` | `builtin: binary->number expects a binary string, got ` (the `+` quantifier rejects the empty string — the message ends `got ` with nothing after it) |
| builtin | `env.get('binary->number')([5])` | `builtin: binary->number expects a binary string, got 5` (the `typeof` clause is required — a bare regex test would coerce `5` → `"5"` and pass) |
| builtin | `env.get('binary->number')([new Sym('101')])` | `builtin: binary->number expects a binary string, got 101` |
| builtin | `env.get('binary->number')([true])` | `builtin: binary->number expects a binary string, got #t` |
| builtin | `env.get('binary->number')([[1]])` | `builtin: binary->number expects a binary string, got (1)` |
| builtin | `env.get('number->octal')([])` | `builtin: number->octal expects 1 argument, got 0` |
| builtin | `env.get('number->octal')([1, 2])` | `builtin: number->octal expects 1 argument, got 2` |
| builtin | `env.get('number->octal')([-1])` | `builtin: number->octal expects a non-negative integer, got -1` |
| builtin | `env.get('number->octal')([1.5])` | `builtin: number->octal expects a non-negative integer, got 1.5` |
| builtin | `env.get('number->octal')([NaN])` | `builtin: number->octal expects a non-negative integer, got NaN` |
| builtin | `env.get('number->octal')([Infinity])` | `builtin: number->octal expects a non-negative integer, got Infinity` |
| builtin | `env.get('number->octal')(['17'])` | `builtin: number->octal expects a non-negative integer, got 17` (string arg — the inline check subsumes the type check) |
| builtin | `env.get('number->octal')([new Sym('a')])` | `builtin: number->octal expects a non-negative integer, got a` |
| builtin | `env.get('number->octal')([true])` | `builtin: number->octal expects a non-negative integer, got #t` |
| builtin | `env.get('octal->number')([])` | `builtin: octal->number expects 1 argument, got 0` |
| builtin | `env.get('octal->number')(['17', '17'])` | `builtin: octal->number expects 1 argument, got 2` |
| builtin | `env.get('octal->number')(['8'])` | `builtin: octal->number expects an octal string, got 8` (article `an` — never `a octal string`) |
| builtin | `env.get('octal->number')(['0o17'])` | `builtin: octal->number expects an octal string, got 0o17` (the `0o` prefix is NOT accepted) |
| builtin | `env.get('octal->number')([''])` | `builtin: octal->number expects an octal string, got ` (the `+` quantifier rejects the empty string — the message ends `got ` with nothing after it) |
| builtin | `env.get('octal->number')([5])` | `builtin: octal->number expects an octal string, got 5` (the `typeof` clause is required — a bare regex test would coerce `5` → `"5"` and pass) |
| builtin | `env.get('octal->number')([new Sym('17')])` | `builtin: octal->number expects an octal string, got 17` |
| builtin | `env.get('octal->number')([true])` | `builtin: octal->number expects an octal string, got #t` |
| builtin | `env.get('octal->number')([[1]])` | `builtin: octal->number expects an octal string, got (1)` |

(All v0.24 rows are `builtin` phase — none of the four names is a special form, so source-form calls like `(number->binary 1 2)` reach the table entries and produce the same messages as the direct calls above. `number->binary` and `number->octal` each validate their single argument with one inline check, so no second type-check message exists for either name; `binary->number` and `octal->number` each fold type and content into one regex-shaped check, likewise.)

### v0.24.6 `examples/v24.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-line program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty, so unlike §v0.23.5 no blank line appears). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v24.sxpr — v0.24 feature tour (SPEC.md §v0.24)
; Run: node bin/sxpr.js examples/v24.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; 101
; 5
; 10
; 8
; 0
; 377
; 11111111
; 42

(display (number->binary 5))
(display (binary->number "101"))
(display (number->octal 8))
(display (octal->number "10"))
(display (number->binary 0))
(display (number->octal 255))
(define b (number->binary 255))
(display b)
(display (binary->number (number->binary 42)))
```

Derivation notes: line 1 `(number->binary 5)` → `101`; line 2 `(binary->number "101")` → `5`; line 3 `(number->octal 8)` → `10`; line 4 `(octal->number "10")` → `8`; line 5 `(number->binary 0)` → `0`; line 6 `(number->octal 255)` → `377`; line 7 `(define b (number->binary 255))` prints nothing (the §5 echo rule silences `define`); line 8 `(display b)` → `11111111`; line 9 `(display (binary->number (number->binary 42)))` → `42`.

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.24 brief pins a 9-line stdout (`101 / 5 / 10 / 8 / 0 / 377 / 11111111 / 11111111 / 42`) for the fixed 9-line program while also stating the `define` line prints nothing. Eight `display` forms plus one silent `define` yield exactly 8 stdout lines (`display` writes one line per call — `write(format(v) + '\n')`, §v0.1); the brief's list double-counts the `define` line's value (`11111111` appears twice). The shipped pin is the 8 lines above — the same class of correction §v0.23.5 documented for its brief's attribution error (the v0.21/v0.22 rounds established the rule: when the codebase contradicts the brief, the codebase wins and the spec section documents the truth). The program itself is reproduced verbatim from the brief; only the stdout line count is corrected.

### v0.24.7 v0.1–v0.23 compatibility matrix

- `test/builtins.test.js`: fixed table — appending four keys cannot break it (the §v0.13–§v0.23 precedent); `strArity` is reused with its exact template, not refactored.
- `test/binary.test.js` / `test/octal.test.js`: created in v0.24 — the §v0.24.1–§v0.24.4 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows incl. the round-trip rows — the §v0.23 `test/hex.test.js` shape).
- `test/hex.test.js` / `test/conversions.test.js` / `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js` / `test/parseint.test.js`: `number->hex`/`hex->number`/`number->string`/`string->number`/`parse-int`/`symbol->string`/`string->symbol` byte-identical → pass; the four new names are distinct new keys.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `number->binary`, `binary->number`, `number->octal`, `octal->number` in sorted position (the §v0.12–§v0.23 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import (`runSource`, `SxprError`, `installGlobals`, `evaluate`, `format`, `Sym`) — no barrel change (the §v0.20–§v0.23 precedent).

## v0.25 — pair?, butlast, string-pad

**Scope.** v0.25 adds exactly three features — **`pair?`** (a new `BUILTIN_TABLE` entry, 153 → 156: the predicate family's last missing member — `#t` iff its argument is a **non-empty list**; the dialect has no improper lists, so `pair?` = non-empty list, with the `pair?`/`list?`/`null?` truth table pinned in §v0.25.1), **`butlast`** (a new entry: the list without its last element — the natural sibling of §v0.12 `last`, with one documented divergence: no empty-list error), and **`string-pad`** (a new entry: pad a string out to width `n` with an optional pad string — the §v0.23 `str-repeat` string sibling, never truncating) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.24 remain in force verbatim; this section extends §3.10 (builtin table: 153 → 156 entries); it adds no new value class, no new `format` case, no new error phase (every v0.25 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.24.

**Files touched by v0.25** (every other path in the tree stays byte-identical to v0.24):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (153 → 156: `'pair?'`, `'butlast'`, `'string-pad'`); the 153 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.24 named-const precedent — `pairQFn` (the §v0.14 `predicateQ` factory called with `test = (v) => Array.isArray(v) && v.length > 0`), `butlastFn` (the §v0.13 `strArity` helper — `last`'s inline arity wording matches it byte-for-byte — plus the §v0.2 `checkListArg` helper, `last`'s wording with the name replaced), `stringPadFn` (custom range-style arity — the §v0.13 `range` precedent — then the §v0.13 `checkString` helper for `s`, the §v0.22 `replicate` inline non-negative-integer check for `n`, and `checkString` again for a supplied `pad`); **no import changes** — `SxprError` and `format` are already imported from `./errors.js`/`./ast.js` |
| `test/pair.test.js` | create — the §v0.25.1 battery: `pair?` value rows (`(quote (1 2))` → `#t`, `(quote ())` → `#f`, `5` → `#f`, `(quote a)` → `#f`, `(vector 1 2)` → `#f`, `#t` → `#f`, `#f` → `#f`, a `Closure`/`Macro`/`HashMap` value → `#f`) and the arity rows (`0` and `2` args — the `predicateQ` wording), via direct + `runSource` (the §v0.23 `test/hex.test.js` shape) |
| `test/butlast.test.js` | create — the §v0.25.2 battery: `butlast` value rows (`(quote (a b c))` → `(a b)`, `(quote (a))` → `()`, `(quote ())` → `()`, `(quote (1 2 3 4))` → `(1 2 3)`) and error rows (`5` → `butlast expects a list, got 5`; `(vector 1 2)` → `...got #(1 2)`; a `Sym` → `...got a`; arity rows `0`/`2` args), via direct + `runSource` |
| `test/pad.test.js` | create — the §v0.25.3 battery: `string-pad` value rows (`("ab", 5)` → `"ab␣␣␣"` trailing spaces, `("ab", 2)` → `"ab"`, `("abcdef", 4)` → `"abcdef"`, `("ab", 7, "-*")` → `"ab-*-*-"`, `("x", 4, "0")` → `"x000"`, `("", 3)` → `"␣␣␣"`, `("", 0)` → `""`, `("ab", 3, "")` → `"ab"` empty-pad no-op) and error rows (`(5, 3)` → `string-pad expects a string, got 5`; `("ab", -1)` → `...got -1`; `("ab", 1.5)` → `...got 1.5`; `("ab", 3, 5)` → `...got 5` — pad checked after `s` and `n`; arity rows `1` arg → `...got 1`, `4` args → `...got 4`), via direct + `runSource` |
| `examples/v25.sxpr` | create — the §v0.25.5 program; header comment pins the 8-line expected stdout (the `ab   ` line keeps its three trailing spaces byte-exact) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.24 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.24 precedent) |

**Name-collision check (re-verified against the current 153-key table).** All three names — `pair?`, `butlast`, `string-pad` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 153 keys: the predicate family is exactly `list?`/`vector?`/`hash?`/`string?`/`number?`/`symbol?`/`boolean?`/`procedure?`/`closure?`/`macro?`/`fiber?`/`watcher?` (twelve keys — the eleven §v0.14 `predicateQ`-derived entries plus `vector?`'s v0.11 inline entry) with **no `pair?`**; the list family carries `last`/`take`/`drop`/`list-ref`/`list-copy` (plus `car`/`cdr`/`cons`/`append`/`reverse`/`length`/`member`/`member?`/`remove`/`dedupe`/`flatten`) with **no `butlast`**; the string family is `str`/`strlen`/`str-append`/`str-ref`/`str-substr`/`str-upcase`/`str-downcase`/`str-repeat`/`string=?`/`string<?`/`string>?`/`string<=?`/`string>=?`/`string-reverse`/`string-trim`/`string-split`/`string-join`/`string-indexof`/`string-replace`/`string->symbol`/`string->number`/`string?`/`string-upcase`/`string-downcase` with **no pad form** — confirming the orchestrator's check of the 153-key table (the predicate family has no `pair?`; the list family has no `butlast`; the string family has no pad form). The three new keys add no aliasing and change no existing lookup. Table count: 153 → 156.

**ALIAS CONVENTION.** v0.25 ships exactly three keys — `pair?`, `butlast`, `string-pad` — with no `str-pad`/`string-pad` twin pair, following the §v0.23 `str-repeat` and §v0.24 `number->hex` single-key precedent (those shipped without `str-`/`string-` twins; the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.14 — shared predicate factory (pairQFn is a new call of it; the body is quoted
//   verbatim — predicateQ('pair?', test) composes `builtin: pair? expects 1 argument,
//   got <n>` with wording byte-identical to listQFn's `list? expects 1 argument, …`):
function predicateQ(name, test) {
  return (args) => {
    if (args.length !== 1) throw new SxprError('builtin', `${name} expects 1 argument, got ${args.length}`);
    return test(args[0]);
  };
}

// v0.13 — string-family arity helper (butlast calls it with n = 1; last's inline arity
//   wording `last expects 1 argument, got <n>` matches strArity's output exactly):
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.13 — string type check (string-pad calls it twice — for s, and for pad only when
//   a third arg is given):
function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}

// v0.2 — list type check (butlast calls it with pos = '' — `butlast expects a list,
//   got <format(v)>`, last's wording with the name replaced; a Vector arg renders
//   `#(1 2)` via format):
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.13 — the range custom-arity pattern (string-pad's two-or-three arity cannot be
//   expressed by strArity's exact-count template; the range precedent supplies the
//   range wording — `range expects 1 to 3 arguments, got <n>` becomes
//   `string-pad expects 2 to 3 arguments, got <n>`):
if (args.length < 1 || args.length > 3) throw new SxprError('builtin', `range expects 1 to 3 arguments, got ${args.length}`);
```

### v0.25.1 `pair?` — the predicate family's last member (src/builtins.js)

`(pair? v)` — exactly one argument (else `builtin: pair? expects 1 argument, got <n>` — the §v0.14 `predicateQ` wording, byte-identical to `list?`'s). Returns `#t` iff `v` is a **non-empty list**: `predicateQ('pair?', (v) => Array.isArray(v) && v.length > 0)`. The dialect has no improper lists — pairs are only ever represented as lists (the §v0.1 value model: `cons` builds arrays, `set-car!`/`set-cdr!` mutate arrays, there is no dotted-pair value) — so `pair?` is exactly *non-empty list*, and this section pins the equivalence `pair? v ≡ (and (list? v) (not (null? v)))`. This completes the predicate family: `list?`/`vector?`/`hash?`/`string?`/`number?`/`symbol?`/`boolean?`/`procedure?`/`closure?`/`macro?`/`fiber?`/`watcher?` all shipped (§v0.11/§v0.14) — `pair?` is the last missing one. A `Vector` is NOT a list (the §v0.14 `listQFn` rule), so `(pair? (vector 1 2))` → `#f`.

**Reference implementation (appended to `BUILTIN_TABLE` after `'octal->number': octalNumberFn,`; the §v0.20–§v0.24 named-const precedent — existing entries byte-identical):**

```js
// v0.25 — non-empty-list predicate (the §v0.14 predicateQ family's newest member —
// pair? is the last missing predicate; the dialect has no improper lists, so pair? =
// non-empty list. listQFn's entry stays byte-identical; pairQFn is a new entry).
const pairQFn = predicateQ('pair?', (v) => Array.isArray(v) && v.length > 0); // #t iff v is a non-empty list
```

**Pinned value rows.** `(pair? (quote (1 2)))` → `#t` · `(pair? (quote ()))` → `#f` · `(pair? 5)` → `#f` · `(pair? (quote a))` → `#f` · `(pair? (vector 1 2))` → `#f` · `(pair? #t)` → `#f` · `(pair? #f)` → `#f` · a `Closure`/`Macro`/`HashMap` value → `#f` · `(display (pair? (quote (1 2))))` prints `#t`.

**pair?/list?/null? truth table (the documented equivalence `pair? v ≡ (and (list? v) (not (null? v)))`).**

| value `v` | `(pair? v)` | `(list? v)` | `(null? v)` |
|---|---|---|---|
| `(quote (1 2))` | `#t` | `#t` | `#f` |
| `(quote ())` | `#f` | `#t` | `#t` |
| `5` | `#f` | `#f` | `#f` |
| `(quote a)` | `#f` | `#f` | `#f` |
| `(vector 1 2)` | `#f` | `#f` | `#f` (`vector?` → `#t`) |
| `#t` | `#f` | `#f` | `#f` |

### v0.25.2 `butlast` — the sibling of `last` (src/builtins.js)

`(butlast lst)` — exactly one argument (else `builtin: butlast expects 1 argument, got <n>` — the §v0.13 `strArity` wording; `last`'s inline arity wording matches it exactly); then `checkListArg('butlast', '', lst)` — else `builtin: butlast expects a list, got <formatted value>` (the §v0.2 helper, `last`'s wording with the name replaced; a `Vector` arg reports `got #(1 2)` via `format`, a `Sym` arg `got a`, a number `got 5`, a boolean `got #t`). Returns `lst.slice(0, -1)` — the list without its last element, always a **new** array (the §v0.21 `remove`/`list-copy` never-alias-the-input precedent; JS `slice` returns a fresh array). **No empty-list error** — the deliberate `last` divergence: `last` throws `builtin: last: empty list` because it has no value to return; `butlast`'s empty result is well-defined (`(butlast (quote ()))` → `()`). Check order pinned: arity → list type.

**Reference implementation:**

```js
// v0.25 — the list without its last element (the §v0.12 last sibling). Arity via the
// §v0.13 strArity helper — last's inline arity wording matches it byte-for-byte; the
// list check via the §v0.2 checkListArg helper — last's `last expects a list, got …`
// wording with the name replaced (a Vector arg reports `got #(1 2)` via format). NO
// empty-list error — the deliberate last-divergence: last throws `last: empty list`
// because it has no value to return; butlast's empty result is well-defined.
const butlastFn = (args) => {
  strArity('butlast', args, 1); // `butlast expects 1 argument, got <n>` — the v0.13 helper; last's inline wording matches it exactly
  const [lst] = args;
  checkListArg('butlast', '', lst); // `butlast expects a list, got ${format(lst)}` — the v0.2 helper, last's wording with the name replaced
  return lst.slice(0, -1); // (a b c) → (a b); (a) → (); () → () — NEW array; input never mutated
};
```

**Pinned value rows.** `(butlast (quote (a b c)))` → `(a b)` · `(butlast (quote (a)))` → `()` · `(butlast (quote ()))` → `()` (no error — the documented `last` divergence) · `(butlast (quote (1 2 3 4)))` → `(1 2 3)` · `(display (butlast (quote (a b c))))` prints `(a b)` · `(display (butlast (quote ())))` prints `()`.

### v0.25.3 `string-pad` — pad a string out to width n (src/builtins.js)

`(string-pad s n [pad])` — **two or three arguments**: the arity error uses the custom range wording (the §v0.13 `range` precedent `range expects 1 to 3 arguments, got <n>` — `strArity`'s exact-count template cannot express a range): else `builtin: string-pad expects 2 to 3 arguments, got <n>`. `s` is checked **FIRST** via the §v0.13 `checkString` helper (else `builtin: string-pad expects a string, got <formatted value>` — `str-upcase`'s wording with the name replaced), then `n` via the §v0.22 `replicate` inline non-negative-integer check — one check covering non-integers AND negatives, so `1.5` and `-1` share the message shape (else `builtin: string-pad expects a non-negative integer, got <formatted value>`), then `pad` — **only when a third arg is given** — via `checkString` (else `builtin: string-pad expects a string, got <formatted value>`). Check order pinned: arity → `s` → `n` → `pad`.

Default pad is a single space. Returns `s` **unchanged** when `s.length >= n` (never truncates); otherwise `s` plus padding to exactly `n` characters: default pad → `s + " ".repeat(n - s.length)`; custom pad → the pad repeated cyclically and sliced to the needed length (`pad.repeat(Math.ceil(need / pad.length)).slice(0, need)`). An **empty pad with `need > 0` → `s` unchanged** (documented no-op — no new error wording; the guard is required because `''.repeat(Infinity)` throws `RangeError`).

**Reference implementation:**

```js
// v0.25 — pad a string out to width n (the §v0.23 str-repeat string sibling). Arity is
// a custom range — the §v0.13 range precedent (`range expects 1 to 3 arguments,
// got <n>`) — `string-pad expects 2 to 3 arguments, got <n>`; strArity cannot express
// a range. s checked FIRST via the §v0.13 checkString helper; n via the §v0.22
// replicate inline non-negative-integer check (the §v0.23 strRepeatFn wording, name
// replaced); pad — only when a third arg is given — via checkString. Default pad: a
// single space.
const stringPadFn = (args) => {
  if (args.length < 2 || args.length > 3) throw new SxprError('builtin', `string-pad expects 2 to 3 arguments, got ${args.length}`); // custom range arity — the v0.13 range pattern, name and range replaced
  const [s, n, pad] = args;
  checkString('string-pad', s); // s BEFORE n — the v0.13 helper, str-upcase's wording with the name replaced
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `string-pad expects a non-negative integer, got ${format(n)}`); // one inline check — the v0.22 replicate wording, name replaced
  if (args.length === 3) checkString('string-pad', pad); // pad AFTER s and n — checked only when supplied
  if (s.length >= n) return s; // never truncates — ("ab", 2) → "ab"; ("abcdef", 4) → "abcdef"
  const need = n - s.length;
  const p = args.length === 3 ? pad : ' '; // default pad: a single space
  if (p === '') return s; // empty pad with need > 0 → s unchanged (documented no-op — no new error wording)
  return s + p.repeat(Math.ceil(need / p.length)).slice(0, need); // default reduces to s + " ".repeat(need); ("ab", 7, "-*") → need 5 → "-*-*-*".slice(0, 5) → "ab-*-*-"
};
```

**Pinned value rows.** `(string-pad "ab" 5)` → `"ab   "` (three trailing spaces — `display` renders them raw) · `(string-pad "ab" 2)` → `"ab"` · `(string-pad "abcdef" 4)` → `"abcdef"` · `(string-pad "ab" 7 "-*")` → `"ab-*-*-"` (need 5 from pad `"-*"`: `"-*-*-*"` sliced to 5) · `(string-pad "x" 4 "0")` → `"x000"` · `(string-pad "" 3)` → `"   "` · `(string-pad "" 0)` → `""` · `(string-pad "ab" 3 "")` → `"ab"` (empty-pad no-op) · `(display (string-pad "ab" 7 "-*"))` prints `ab-*-*-`.

Table entries (appended after `'octal->number': octalNumberFn,`): `'pair?': pairQFn,` · `'butlast': butlastFn,` · `'string-pad': stringPadFn,`

### v0.25.4 Exact-errors table (every v0.25 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('pair?')([])` | `builtin: pair? expects 1 argument, got 0` |
| builtin | `env.get('pair?')([1, 2])` | `builtin: pair? expects 1 argument, got 2` |
| builtin | `env.get('butlast')([])` | `builtin: butlast expects 1 argument, got 0` |
| builtin | `env.get('butlast')([1, 2])` | `builtin: butlast expects 1 argument, got 2` |
| builtin | `env.get('butlast')([5])` | `builtin: butlast expects a list, got 5` |
| builtin | `env.get('butlast')([new Vector([1, 2])])` | `builtin: butlast expects a list, got #(1 2)` (a `Vector` arg renders via `format`) |
| builtin | `env.get('butlast')([new Sym('a')])` | `builtin: butlast expects a list, got a` |
| builtin | `env.get('butlast')([true])` | `builtin: butlast expects a list, got #t` |
| builtin | `env.get('string-pad')([])` | `builtin: string-pad expects 2 to 3 arguments, got 0` |
| builtin | `env.get('string-pad')(['ab'])` | `builtin: string-pad expects 2 to 3 arguments, got 1` |
| builtin | `env.get('string-pad')(['ab', 5, '-', 'x'])` | `builtin: string-pad expects 2 to 3 arguments, got 4` |
| builtin | `env.get('string-pad')([5, 3])` | `builtin: string-pad expects a string, got 5` (`s` checked FIRST — before `n`) |
| builtin | `env.get('string-pad')([new Sym('a'), 3])` | `builtin: string-pad expects a string, got a` |
| builtin | `env.get('string-pad')([true, 3])` | `builtin: string-pad expects a string, got #t` |
| builtin | `env.get('string-pad')(['ab', -1])` | `builtin: string-pad expects a non-negative integer, got -1` |
| builtin | `env.get('string-pad')(['ab', 1.5])` | `builtin: string-pad expects a non-negative integer, got 1.5` |
| builtin | `env.get('string-pad')(['ab', NaN])` | `builtin: string-pad expects a non-negative integer, got NaN` |
| builtin | `env.get('string-pad')(['ab', Infinity])` | `builtin: string-pad expects a non-negative integer, got Infinity` |
| builtin | `env.get('string-pad')(['ab', 3, 5])` | `builtin: string-pad expects a string, got 5` (`pad` checked after `s` and `n`) |
| builtin | `env.get('string-pad')(['ab', 3, new Sym('x')])` | `builtin: string-pad expects a string, got x` |

(All v0.25 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(pair? 1 2)` or `(string-pad "ab")` reach the table entries and produce the same messages as the direct calls above. `pair?` validates only arity — a predicate accepts any value; `butlast` folds its single argument's type into `checkListArg`; `string-pad` checks `s` → `n` → `pad` in that order, so `("ab", 3, 5)` reports the `pad` value only after `s` and `n` pass.)

### v0.25.5 `examples/v25.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty — the sixth line is `ab` followed by THREE trailing spaces, the raw rendering of `(string-pad "ab" 5)`, preserved byte-exact in the header comment). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v25.sxpr — v0.25 feature tour (SPEC.md §v0.25)
; Run: node bin/sxpr.js examples/v25.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; #t
; #f
; #f
; (a b)
; ()
; ab   
; ab-*-*-
; x000

(display (pair? (quote (1 2))))
(display (pair? (quote ())))
(display (pair? 5))
(display (butlast (quote (a b c))))
(display (butlast (quote ())))
(display (string-pad "ab" 5))
(display (string-pad "ab" 7 "-*"))
(define s (string-pad "x" 4 "0"))
(display s)
```

Derivation notes: line 1 `(pair? (quote (1 2)))` → `#t`; line 2 `(pair? (quote ()))` → `#f`; line 3 `(pair? 5)` → `#f`; line 4 `(butlast (quote (a b c)))` → `(a b)`; line 5 `(butlast (quote ()))` → `()`; line 6 `(string-pad "ab" 5)` → `ab   ` (`ab` + three spaces — `display` writes `format(v) + '\n'` and `format` of a string is the raw string); line 7 `(string-pad "ab" 7 "-*")` → `ab-*-*` + `-` (7 characters: `a`,`b`,`-`,`*`,`-`,`*`,`-` — need 5 from pad `"-*"`: `"-*-*-*"` sliced to 5); line 8 `(define s (string-pad "x" 4 "0"))` prints nothing (the §5 echo rule silences `define`); line 9 `(display s)` → `x000`.

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.25 brief pins exactly this 8-line stdout for the fixed 9-form program (8 `display` forms + 1 silent `define`) — the brief and the codebase agree this round, so no correction is needed; the v0.24 round's correction (the brief's "9 lines" vs the program's 8 displays, documented in §v0.24.6) does not recur. The v0.25 brief's two other codebase-grounded divergences are documented where they live: `last` throws `last: empty list` while `butlast` returns `()` (§v0.25.2), and `pair?` = non-empty list because the dialect has no improper lists (§v0.25.1).

### v0.25.6 v0.1–v0.24 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.24 precedent); `predicateQ`, `strArity`, `checkString` and `checkListArg` are reused with their exact templates, not refactored.
- `test/pair.test.js` / `test/butlast.test.js` / `test/pad.test.js`: created in v0.25 — the §v0.25.1–§v0.25.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.23/§v0.24 test shape).
- `test/predicates.test.js`: the v0.14 predicate-family tests pass — `pairQFn` is a new `predicateQ` call; the eleven existing `predicateQ`-derived entries and `vector?`'s v0.11 entry are byte-identical.
- `test/listext.test.js` / `test/listmut.test.js` / `test/stdlib.test.js`: `last`/`take`/`drop`/`list-ref`/`list-copy`/`car`/`cdr`/`cons` byte-identical → pass; `butlast` is a distinct new key.
- `test/hex.test.js` / `test/binary.test.js` / `test/octal.test.js` / `test/conversions.test.js` / `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js` / `test/repeat.test.js` / `test/parseint.test.js`: every existing string/conversion entry byte-identical → pass; `string-pad` is a distinct new key (no `str-pad`/`string-pad` twin pair — the §v0.23/§v0.24 single-key precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `pair?`, `butlast`, `string-pad` in sorted position (the §v0.12–§v0.24 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`, `Sym`, `Closure`); `Vector`, `Macro` and `HashMap` are imported from `../src/ast.js` directly (the §v0.14 `test/predicates.test.js` import precedent) — no barrel change.

---

## v0.26 — take-right, drop-right, string-lastindexof

**Scope.** v0.26 adds exactly three features — **`take-right`** (a new `BUILTIN_TABLE` entry, 156 → 159: the right-side sibling of §v0.12 `take` — the last `n` elements of a list, built by a new call of the existing `takeDrop` factory), **`drop-right`** (a new entry: the list without its last `n` elements — the right-side sibling of §v0.12 `drop`, the same factory), and **`string-lastindexof`** (a new entry: the right-search sibling of §v0.13 `string-indexof` — `s.lastIndexOf(sub)`, `stringIndexofFn`'s exact shape with the name replaced) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.25 remain in force verbatim; this section extends §3.10 (builtin table: 156 → 159 entries); it adds no new value class, no new `format` case, no new error phase (every v0.26 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.25.

**Files touched by v0.26** (every other path in the tree stays byte-identical to v0.25):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (156 → 159: `'take-right'`, `'drop-right'`, `'string-lastindexof'`); the 156 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.25 named-const precedent — `takeRightFn` and `dropRightFn` (two new calls of the existing §v0.12 `takeDrop` factory — the factory supplies ALL FOUR error messages verbatim with the name replaced; zero new wording), `stringLastindexofFn` (the §v0.13 `strArity` helper + `checkString` s-then-sub — `stringIndexofFn`'s exact shape with `lastIndexOf`); **no import changes** — `SxprError` and `format` are already imported from `./errors.js`/`./ast.js` |
| `test/right.test.js` | create — the §v0.26.1/§v0.26.2 battery: `take-right` value rows (`(quote (a b c d))`×`2` → `(c d)`, `(quote (a b))`×`5` → `(a b)` clamp, `(quote (a b c))`×`0` → `()`, `(quote ())`×`0` → `()`, `(quote ())`×`3` → `()`, `(quote (1 2 3 4 5))`×`3` → `(3 4 5)`, plus the non-mutation row) and error rows (arity `0`/`3` args → `...got 0` / `...got 3`; receiver `5` → `take-right expects a list, got 5`; `(vector 1 2)` → `...got #(1 2)`; count `-1` → `take-right: count must be non-negative, got -1`; count `1.5` → `take-right expects an integer, got 1.5`), then `drop-right` value rows (`(quote (a b c d))`×`2` → `(a b)`, `(quote (a b))`×`5` → `()`, `(quote (a b c))`×`0` → `(a b c)`, `(quote ())`×`0` → `()`, plus the non-mutation row) and the mirrored error rows with the name replaced — all via direct + `runSource` (the §v0.25 `test/butlast.test.js` shape) |
| `test/lastindexof.test.js` | create — the §v0.26.3 battery: `string-lastindexof` value rows (`("ababab", "b")` → `5` — the brief's `3` corrected per §v0.26.5, `("abc", "z")` → `-1`, `("aaa", "aa")` → `1`, `("abc", "")` → `3`, `("", "")` → `0`, `("a", "a")` → `0`) and error rows (`(5, "a")` → `string-lastindexof expects a string, got 5` — `s` before `sub`; `("abc", 5)` → `...got 5`; arity rows `1` arg → `...got 1`, `3` args → `...got 3`), via direct + `runSource` |
| `examples/v26.sxpr` | create — the §v0.26.5 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.25 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.25 precedent) |

**Name-collision check (re-verified against the current 156-key table).** All three names — `take-right`, `drop-right`, `string-lastindexof` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 156 keys: the list family carries `take`/`drop` (the two `takeDrop`-derived entries) plus `append`/`last`/`list-ref`/`list-copy`/`car`/`cdr`/`cons`/`reverse`/`length`/`member`/`member?`/`remove`/`dedupe`/`flatten`/`butlast` with **no right-side variants** — neither `take-right` nor `drop-right` exists; the string family is `str`/`strlen`/`str-append`/`str-ref`/`str-substr`/`str-upcase`/`str-downcase`/`str-repeat`/`string=?`/`string<?`/`string>?`/`string<=?`/`string>=?`/`string-reverse`/`string-trim`/`string-split`/`string-join`/`string-indexof`/`string-replace`/`string->symbol`/`string->number`/`string?`/`string-upcase`/`string-downcase`/`string-pad` with **no `string-lastindexof`** — confirming the orchestrator's check of the 156-key table (the list family has take/drop/takeDrop but no right-side variants; the string family has `string-indexof` but no `lastindexof`). The three new keys add no aliasing and change no existing lookup. Table count: 156 → 159.

**ALIAS CONVENTION.** v0.26 ships exactly three keys — `take-right`, `drop-right`, `string-lastindexof` — with no `str-lastindexof`/`string-lastindexof` twin pair, following the §v0.23 `str-repeat`, §v0.24 `number->hex` and §v0.25 `string-pad` single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). `take-right`/`drop-right` are kebab-case keys beside `take`/`drop`, exactly as `butlast` joined `last` in v0.25.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.12 — the take/drop factory (takeRightFn and dropRightFn are two NEW CALLS of it;
//   the body is quoted verbatim — takeDrop('take-right', …) composes `builtin:
//   take-right expects 2 arguments, got <n>`, `take-right expects a list,
//   got <formatted>`, `take-right expects an integer, got <formatted>` and
//   `take-right: count must be non-negative, got <formatted>` — all four byte-
//   identical to take's, with the name replaced; takeFn/dropFn stay byte-identical):
function takeDrop(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [lst, n] = args;
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    if (!Number.isInteger(n)) throw new SxprError('builtin', `${name} expects an integer, got ${format(n)}`);
    if (n < 0) throw new SxprError('builtin', `${name}: count must be non-negative, got ${format(n)}`);
    return fn(lst, n);
  };
}
const takeFn = takeDrop('take', (lst, n) => lst.slice(0, n)); // JS slice clamps: n > length → whole list
const dropFn = takeDrop('drop', (lst, n) => lst.slice(n));    // n > length → []

// v0.13 — string-family arity helper (stringLastindexofFn calls it with n = 2 —
//   string-indexof's exact pattern; the message shape `string-indexof expects 2
//   arguments, got <n>` becomes `string-lastindexof expects 2 arguments, got <n>`):
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.13 — string type check (stringLastindexofFn calls it twice — for s, then for
//   sub, the s-before-sub order pinned from stringIndexofFn):
function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}

// v0.13 — the reference entry stringLastindexofFn copies (shape + check order):
const stringIndexofFn = (args) => {
  strArity('string-indexof', args, 2);
  const [s, sub] = args;
  checkString('string-indexof', s); // s before sub — pinned
  checkString('string-indexof', sub);
  return s.indexOf(sub); // '' → 0 (JS semantics); -1 when absent
};
```

### v0.26.1 `take-right` — the last n elements (src/builtins.js)

`(take-right lst n)` — exactly two arguments (else `builtin: take-right expects 2 arguments, got <n>` — the §v0.12 `takeDrop` arity wording, byte-identical to `take`'s); then `lst` must be a list (else `builtin: take-right expects a list, got <formatted value>` — a `Vector` arg reports `got #(1 2)` via `format`, a number `got 5`); then `n` must be an integer (else `builtin: take-right expects an integer, got <formatted value>` — the separate integer check, `1.5` → `got 1.5`); then `n` must be non-negative (else the colon-form count message `builtin: take-right: count must be non-negative, got <formatted n>`, `-1` → `got -1`). Check order pinned from the factory: arity → receiver → integer → non-negative → slice (so `(take-right 5 "x")` reports the receiver error, not the count error). Returns the LAST `n` elements: `lst.slice(Math.max(0, lst.length - n))` — always a **new** array (the `take`/`drop` slice precedent, input never mutated). `n > length` → whole list (the `Math.max(0, …)` clamp mirrors JS `slice`'s own clamping — `(take-right (quote (a b)) 5)` → `(a b)`); `n = 0` → `()`; `(quote ())` with any `n` → `()`. The right-side sibling of `take` (v0.12).

**Reference implementation (appended to `BUILTIN_TABLE` after `'string-pad': stringPadFn,`; the §v0.20–§v0.25 named-const precedent — existing entries byte-identical):**

```js
// v0.26 — the last n elements (the §v0.12 take right-side sibling). The existing
// §v0.12 takeDrop factory supplies ALL FOUR error messages verbatim with the name
// replaced — arity `take-right expects 2 arguments, got <n>`, receiver `take-right
// expects a list, got <formatted>`, integer `take-right expects an integer,
// got <formatted>`, count `take-right: count must be non-negative, got <formatted>`.
// Zero new wording. Math.max(0, …) mirrors JS slice's own clamp when n > length.
const takeRightFn = takeDrop('take-right', (lst, n) => lst.slice(Math.max(0, lst.length - n))); // (a b c d) 2 → (c d); (a b) 5 → (a b); n 0 → ()
```

**Pinned value rows.** `(take-right (quote (a b c d)) 2)` → `(c d)` · `(take-right (quote (a b)) 5)` → `(a b)` (n > length — the clamp) · `(take-right (quote (a b c)) 0)` → `()` · `(take-right (quote ()) 0)` → `()` · `(take-right (quote ()) 3)` → `()` (empty list, n > 0) · `(take-right (quote (1 2 3 4 5)) 3)` → `(3 4 5)` · `(display (take-right (quote (a b c d)) 2))` prints `(c d)`.

### v0.26.2 `drop-right` — the list without its last n elements (src/builtins.js)

`(drop-right lst n)` — exactly two arguments (else `builtin: drop-right expects 2 arguments, got <n>` — the same factory, `drop`'s wording with the name replaced); then `lst` must be a list (else `builtin: drop-right expects a list, got <formatted value>`); then `n` must be an integer (else `builtin: drop-right expects an integer, got <formatted value>`); then non-negative (else `builtin: drop-right: count must be non-negative, got <formatted n>`). Check order pinned: arity → receiver → integer → non-negative → slice. Returns the list without its LAST `n` elements: `lst.slice(0, Math.max(0, lst.length - n))` — always a **new** array (the `take`/`drop` slice precedent, input never mutated). `n > length` → `()` (`(drop-right (quote (a b)) 5)` → `()`); `n = 0` → the whole list as a NEW array (`(drop-right (quote (a b c)) 0)` → `(a b c)` — the take/drop slice precedent, not an alias of the input); `(quote ())` with any `n` → `()`. The right-side sibling of `drop` (v0.12).

**Reference implementation:**

```js
// v0.26 — the list without its last n elements (the §v0.12 drop right-side sibling).
// The same §v0.12 takeDrop factory — the same four inherited messages with the name
// replaced (arity / receiver / integer / count — zero new wording).
// slice(0, Math.max(0, length - n)): n > length → (); n = 0 → whole list, NEW array.
const dropRightFn = takeDrop('drop-right', (lst, n) => lst.slice(0, Math.max(0, lst.length - n))); // (a b c d) 2 → (a b); (a b) 5 → (); (a b c) 0 → (a b c)
```

**Pinned value rows.** `(drop-right (quote (a b c d)) 2)` → `(a b)` · `(drop-right (quote (a b)) 5)` → `()` (n > length) · `(drop-right (quote (a b c)) 0)` → `(a b c)` (a NEW array — input never mutated) · `(drop-right (quote ()) 0)` → `()` · `(display (drop-right (quote (a b c d)) 2))` prints `(a b)` · `(display (drop-right (quote (a b)) 5))` prints `()`.

### v0.26.3 `string-lastindexof` — right-side substring search (src/builtins.js)

`(string-lastindexof s sub)` — exactly two arguments (else `builtin: string-lastindexof expects 2 arguments, got <n>` — the §v0.13 `strArity` wording, `string-indexof`'s exact pattern with the name replaced); then `s` is checked **FIRST** via the §v0.13 `checkString` helper (else `builtin: string-lastindexof expects a string, got <formatted value>` — the `s`-before-`sub` order pinned from `stringIndexofFn`), then `sub` via `checkString` (same wording — `(5, "a")` reports `got 5` for `s`; `("abc", 5)` reports `got 5` for `sub`). Returns `s.lastIndexOf(sub)` — JS `String.prototype.lastIndexOf` semantics: the index of the LAST occurrence, `-1` when absent (the `string-indexof` absent → `-1` convention, **NOT** `#f`); an empty `sub` → `s.length` (JS `lastIndexOf('')` returns the string's length — the right-side counterpart of the `string-indexof` `'' → 0` precedent: `("abc", "")` → `3`, `("", "")` → `0`). The right-search sibling of `string-indexof` (v0.13).

**Reference implementation (copies `stringIndexofFn`'s shape — strArity 2, checkString s-then-sub — with `lastIndexOf`):**

```js
// v0.26 — right-side substring search (the §v0.13 string-indexof right-search sibling).
// stringIndexofFn's exact shape — strArity 2, checkString s-then-sub (the order pinned
// from stringIndexofFn), then the JS search method. s.lastIndexOf(sub): absent → -1
// (the string-indexof absent → -1 convention, NOT #f); empty sub → s.length (JS
// lastIndexOf('') semantics — ("abc","") → 3, ("","") → 0).
const stringLastindexofFn = (args) => {
  strArity('string-lastindexof', args, 2); // `string-lastindexof expects 2 arguments, got <n>` — the v0.13 helper, string-indexof's exact pattern
  const [s, sub] = args;
  checkString('string-lastindexof', s); // s before sub — pinned from stringIndexofFn
  checkString('string-lastindexof', sub); // same wording — `string-lastindexof expects a string, got <formatted>`
  return s.lastIndexOf(sub); // ("ababab","b") → 5 (NOT the brief's 3 — see the §v0.26.5 note); ("abc","z") → -1; ("aaa","aa") → 1; ("abc","") → 3; ("","") → 0
};
```

**Pinned value rows.** `(string-lastindexof "ababab" "b")` → `5` (the `b`s sit at indices 1, 3 and 5 — the brief's `3` is corrected per the §v0.26.5 note) · `(string-lastindexof "abc" "z")` → `-1` (absent → `-1`, the `string-indexof` convention, NOT `#f`) · `(string-lastindexof "aaa" "aa")` → `1` (last occurrence starts at index 1) · `(string-lastindexof "abc" "")` → `3` (JS `lastIndexOf('')` → length) · `(string-lastindexof "" "")` → `0` · `(string-lastindexof "a" "a")` → `0` · `(display (string-lastindexof "ababab" "b"))` prints `5`.

Table entries (appended after `'string-pad': stringPadFn,`): `'take-right': takeRightFn,` · `'drop-right': dropRightFn,` · `'string-lastindexof': stringLastindexofFn,`

### v0.26.4 Exact-errors table (every v0.26 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('take-right')([])` | `builtin: take-right expects 2 arguments, got 0` |
| builtin | `env.get('take-right')([['a'], 1, 2])` | `builtin: take-right expects 2 arguments, got 3` |
| builtin | `env.get('take-right')([5, 1])` | `builtin: take-right expects a list, got 5` |
| builtin | `env.get('take-right')([new Vector([1, 2]), 1])` | `builtin: take-right expects a list, got #(1 2)` (a `Vector` arg renders via `format`) |
| builtin | `env.get('take-right')([['a'], 1.5])` | `builtin: take-right expects an integer, got 1.5` |
| builtin | `env.get('take-right')([['a'], -1])` | `builtin: take-right: count must be non-negative, got -1` (the integer check passes — `-1` IS an integer — so the colon-form count message fires) |
| builtin | `env.get('drop-right')([])` | `builtin: drop-right expects 2 arguments, got 0` |
| builtin | `env.get('drop-right')([['a'], 1, 2])` | `builtin: drop-right expects 2 arguments, got 3` |
| builtin | `env.get('drop-right')([5, 1])` | `builtin: drop-right expects a list, got 5` |
| builtin | `env.get('drop-right')([new Vector([1, 2]), 1])` | `builtin: drop-right expects a list, got #(1 2)` |
| builtin | `env.get('drop-right')([['a'], 1.5])` | `builtin: drop-right expects an integer, got 1.5` |
| builtin | `env.get('drop-right')([['a'], -1])` | `builtin: drop-right: count must be non-negative, got -1` |
| builtin | `env.get('string-lastindexof')(['abc'])` | `builtin: string-lastindexof expects 2 arguments, got 1` |
| builtin | `env.get('string-lastindexof')(['abc', 'a', 'b'])` | `builtin: string-lastindexof expects 2 arguments, got 3` |
| builtin | `env.get('string-lastindexof')([5, 'a'])` | `builtin: string-lastindexof expects a string, got 5` (`s` checked before `sub`) |
| builtin | `env.get('string-lastindexof')(['abc', 5])` | `builtin: string-lastindexof expects a string, got 5` |

(All v0.26 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(take-right 5 1)` or `(string-lastindexof "abc")` reach the table entries and produce the same messages as the direct calls above. `take-right`/`drop-right` inherit all four messages from the §v0.12 `takeDrop` factory with the name replaced — zero new wording; `string-lastindexof` inherits both messages from the §v0.13 `strArity`/`checkString` pair with the name replaced. The arity rows the tests pin are `0` and `3` args for the take/drop siblings (the factory's `1`-arg row is byte-identical in shape) and `1` and `3` args for `string-lastindexof`.)

### v0.26.5 `examples/v26.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v26.sxpr — v0.26 feature tour (SPEC.md §v0.26)
; Run: node bin/sxpr.js examples/v26.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (c d)
; (a b)
; (a b)
; ()
; 5
; -1
; (3 4 5)
; 1

(display (take-right (quote (a b c d)) 2))
(display (take-right (quote (a b)) 5))
(display (drop-right (quote (a b c d)) 2))
(display (drop-right (quote (a b)) 5))
(display (string-lastindexof "ababab" "b"))
(display (string-lastindexof "abc" "z"))
(define t (take-right (quote (1 2 3 4 5)) 3))
(display t)
(display (string-lastindexof "aaa" "aa"))
```

Derivation notes: line 1 `(take-right (quote (a b c d)) 2)` → `(c d)` (`slice(max(0, 4-2))` = `slice(2)`); line 2 `(take-right (quote (a b)) 5)` → `(a b)` (n > length — the clamp); line 3 `(drop-right (quote (a b c d)) 2)` → `(a b)` (`slice(0, max(0, 4-2))` = `slice(0, 2)`); line 4 `(drop-right (quote (a b)) 5)` → `()` (`slice(0, max(0, 2-5))` = `slice(0, 0)`); line 5 `(string-lastindexof "ababab" "b")` → `5` (JS `"ababab".lastIndexOf("b")` — the `b`s sit at indices 1, 3 and 5; the last is 5); line 6 `(string-lastindexof "abc" "z")` → `-1` (absent → `-1`); line 7 `(define t (take-right (quote (1 2 3 4 5)) 3))` prints nothing (the §5 echo rule silences `define`); line 8 `(display t)` → `(3 4 5)` (`slice(max(0, 5-3))` = `slice(2)`); line 9 `(display (string-lastindexof "aaa" "aa"))` → `1` (the last `"aa"` occurrence starts at index 1).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.26 brief pins `("ababab", "b") → 3` for `string-lastindexof` — and pins the example's fifth stdout line as `3`. The brief's own reference implementation is `s.lastIndexOf(sub)`, and JS `"ababab".lastIndexOf("b")` is **5** (the `b`s sit at indices 1, 3 and 5 — the value `3` is `"abab".lastIndexOf("b")`, a four-character string). The brief's other five pinned string rows all check out (`("abc","z")` → `-1`, `("aaa","aa")` → `1`, `("abc","")` → `3`, `("","")` → `0`, `("a","a")` → `0`), as do all six take-right/drop-right value rows against the `takeDrop` slice formulas. The codebase wins (the v0.21/v0.22/v0.24 lesson): this section pins `("ababab", "b") → 5`, the example's fifth line as `5`, and `test/lastindexof.test.js` asserts `5`. The brief's other codebase-grounded conventions hold verbatim: `takeDrop` supplies both the `'expects an integer'` form and the separate `': count must be non-negative'` form (take-right/drop-right inherit both with the name replaced), and `string-indexof`'s absent → `-1` (not `#f`) and empty-needle → `0` conventions carry to `string-lastindexof` (whose empty-needle result is `s.length` per JS `lastIndexOf`, with `("", "")` → `0` matching the `string-indexof` precedent exactly).

### v0.26.6 v0.1–v0.25 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.25 precedent); `takeDrop`, `strArity` and `checkString` are reused with their exact templates, not refactored.
- `test/right.test.js` / `test/lastindexof.test.js`: created in v0.26 — the §v0.26.1–§v0.26.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.24/§v0.25 test shape).
- `test/listext.test.js`: `take`/`drop`/`takeFn`/`dropFn` byte-identical → pass; `take-right`/`drop-right` are distinct new keys (the factory gains two new calls, not a signature change).
- `test/stringext.test.js` / `test/strings.test.js` / `test/casing.test.js` / `test/repeat.test.js` / `test/pad.test.js` / `test/parseint.test.js`: every existing string entry byte-identical → pass; `string-lastindexof` is a distinct new key (no `str-lastindexof` twin — the §v0.23–§v0.25 single-key precedent).
- `test/pair.test.js` / `test/butlast.test.js`: the v0.25 tests pass — `pairQFn`, `butlastFn`, `stringPadFn` byte-identical.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `take-right`, `drop-right`, `string-lastindexof` in sorted position (the §v0.12–§v0.25 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Vector` and `Sym` are imported from `../src/ast.js` directly (the §v0.25 `test/butlast.test.js` import precedent) — no barrel change.

---

## v0.27 — string-starts-with?, string-ends-with?, truncate

**Scope.** v0.27 adds exactly three features — **`string-starts-with?`** (a new `BUILTIN_TABLE` entry, 159 → 162: the prefix sibling of §v0.13 `string=?` — `a.startsWith(b)`, built by a new call of the existing `strCompare` factory), **`string-ends-with?`** (a new entry: the suffix sibling — `a.endsWith(b)`, the same factory), and **`truncate`** (a new entry: the toward-zero member of the §v0.12 rounding family — `Math.trunc(n)`, `floorFn`'s exact three-line shape with the name and method replaced) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.26 remain in force verbatim; this section extends §3.10 (builtin table: 159 → 162 entries); it adds no new value class, no new `format` case, no new error phase (every v0.27 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.26.

**Files touched by v0.27** (every other path in the tree stays byte-identical to v0.26):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (159 → 162: `'string-starts-with?'`, `'string-ends-with?'`, `truncate`); the 159 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.26 named-const precedent — `stringStartsWithFn` and `stringEndsWithFn` (two new calls of the existing §v0.13 `strCompare` factory — the factory supplies BOTH error messages verbatim with the name replaced; zero new wording), `truncateFn` (the §v0.12 `floorFn` exact three-line shape — inline arity check + `checkNumberB` + `Math.trunc`); **no import changes** — `SxprError` and `format` are already imported from `./errors.js`/`./ast.js` |
| `test/startswith.test.js` | create — the §v0.27.1/§v0.27.2 battery: `string-starts-with?` value rows (`("hello","he")` → `#t`, `("hello","el")` → `#f`, `("hello","")` → `#t`, `("","")` → `#t`, `("HELLO","hello")` → `#f`, `("a","ab")` → `#f`) and error rows (`(5,"a")` → `string-starts-with? expects two strings, got 5` — `a` reported when `a` is not a string; `("a",5)` → `...got 5` — `b` reported when `a` is a string; arity `0`/`3` → `...got 0` / `...got 3`), then `string-ends-with?` value rows (`("hello","lo")` → `#t`, `("hello","ol")` → `#f`, `("hello","")` → `#t`, `("","")` → `#t`, `("HELLO","LO")` → `#t` (JS `'HELLO'.endsWith('LO')` is true — exact uppercase match), `("ab","b")` → `#t`) and the mirrored error rows with the name replaced; all via direct + `runSource` (the §v0.26 `test/lastindexof.test.js` shape) |
| `test/truncate.test.js` | create — the §v0.27.3 battery: `truncate` value rows (`-1.5` → `-1`, `2.7` → `2`, `5` → `5`, `1.0` → `1`, `-0.5` → `-0` asserted via `format` → `"0"` (JS `String(-0) === '0'`), `-2.7` → `-2`, `0` → `0`) and error rows (`"x"` → `truncate expects a number, got x`; `new Sym('a')` → `...got a`; arity `0`/`2` → `truncate expects 1 argument, got 0` / `...got 2`), via direct + `runSource` |
| `examples/v27.sxpr` | create — the §v0.27.5 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.26 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.26 precedent) |

**Name-collision check (re-verified against the current 159-key table).** All three names — `string-starts-with?`, `string-ends-with?`, `truncate` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against the shipped `src/builtins.js`: the string-comparison family carries exactly `string=?`/`string<?`/`string>?`/`string<=?`/`string>=?` (all five `strCompare`-derived entries) with **no prefix or suffix predicates** — neither `string-starts-with?` nor `string-ends-with?` exists anywhere in the file; the rounding family carries exactly `floor`/`ceil`/`round` (plus `sqrt`/`expt`/`even?`/`odd?`/`zero?`/`positive?`/`negative?`) with **no `truncate`** — the only occurrence of the word "truncate" in the file is inside the §v0.25 `stringPadFn` comment (`// never truncates — ("ab", 2) → "ab"`), not a key. This confirms the orchestrator's check of the 159-key table (the string-comparison family has string=?/string<?/string>?/string<=?/string>=? via strCompare but no prefix/suffix predicates; the rounding family has floor/ceil/round but no truncate). The three new keys add no aliasing and change no existing lookup. Table count: 159 → 162.

**ALIAS CONVENTION.** v0.27 ships exactly three keys — `string-starts-with?`, `string-ends-with?`, `truncate` — with no `str-starts-with?`/`str-ends-with?` twins, following the §v0.23 `str-repeat`, §v0.24 `number->hex`, §v0.25 `string-pad` and §v0.26 `string-lastindexof` single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). `string-starts-with?`/`string-ends-with?` are kebab-case `string-`-family keys beside `string=?`/`string-indexof`/`string-pad`; `truncate` is a bare identifier key beside `floor`/`ceil`/`round` (unquoted table key, exactly as `floor: floorFn,` is spelled).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.13 — the two-string comparison factory (stringStartsWithFn and stringEndsWithFn
//   are two NEW CALLS of it; the body is quoted verbatim — strCompare('string-starts-with?', …)
//   composes `builtin: string-starts-with? expects 2 arguments, got <n>` and
//   `string-starts-with? expects two strings, got <formatted>` byte-identical to
//   string=?'s, with the name replaced; the five existing strCompare entries stay
//   byte-identical). The two-string check reports `a` when `a` is not a string,
//   else `b` — the string=? family convention, distinct from checkString's per-arg
//   'expects a string' wording used by the search family (string-indexof etc.):
function strCompare(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [a, b] = args;
    if (typeof a !== 'string' || typeof b !== 'string') {
      throw new SxprError('builtin', `${name} expects two strings, got ${format(typeof a === 'string' ? b : a)}`);
    }
    return fn(a, b);
  };
}

// v0.12 — builtin-phase number check (truncateFn calls it with name 'truncate'; the
//   v0.1 eval-phase checkNumber stays untouched):
function checkNumberB(name, v) { // builtin-phase number check (v0.12; the v0.1 checkNumber is eval-phase and stays untouched)
  if (typeof v !== 'number') throw new SxprError('builtin', `${name} expects a number, got ${format(v)}`);
}

// v0.12 — the reference entry truncateFn copies (exact three-line shape — inline
//   arity, NOT strArity; checkNumberB; the Math method):
const floorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `floor expects 1 argument, got ${args.length}`);
  checkNumberB('floor', args[0]);
  return Math.floor(args[0]);
};
```

### v0.27.1 `string-starts-with?` — prefix predicate (src/builtins.js)

`(string-starts-with? s prefix)` — exactly two arguments (else `builtin: string-starts-with? expects 2 arguments, got <n>` — the §v0.13 `strCompare` arity wording, byte-identical to `string=?`'s); then the two-string check (else `builtin: string-starts-with? expects two strings, got <formatted>` — the factory reports `format(a)` when `a` is not a string, else `format(b)`: `(5, "a")` → `got 5`, `("a", 5)` → `got 5`). Returns `a.startsWith(b)` — JS `String.prototype.startsWith` semantics: `("hello", "he")` → `#t`; `("hello", "el")` → `#f` (`"el"` occurs at index 1 but is not a prefix); `("hello", "")` → `#t` (every string starts with the empty string — JS semantics); `("", "")` → `#t`; `("HELLO", "hello")` → `#f` (case-sensitive — JS semantics, no case folding); `("a", "ab")` → `#f` (a prefix longer than `s` never matches). The prefix sibling of `string=?` (v0.13).

**Reference implementation (appended to `BUILTIN_TABLE` after `'string-lastindexof': stringLastindexofFn,`; the §v0.20–§v0.26 named-const precedent — existing entries byte-identical):**

```js
// v0.27 — prefix predicate (the §v0.13 string=? prefix sibling). The existing
// §v0.13 strCompare factory supplies BOTH error messages verbatim with the name
// replaced — arity `string-starts-with? expects 2 arguments, got <n>` and two-string
// `string-starts-with? expects two strings, got <formatted>` (the factory reports a
// when a is not a string, else b). Zero new wording. a.startsWith(b) — JS semantics,
// case-sensitive: ("hello","he") → #t; ("hello","el") → #f; ("hello","") → #t;
// ("","") → #t; ("HELLO","hello") → #f; ("a","ab") → #f.
const stringStartsWithFn = strCompare('string-starts-with?', (a, b) => a.startsWith(b));
```

**Pinned value rows.** `(string-starts-with? "hello" "he")` → `#t` · `(string-starts-with? "hello" "el")` → `#f` · `(string-starts-with? "hello" "")` → `#t` (empty prefix — JS `startsWith('')` is always true) · `(string-starts-with? "" "")` → `#t` · `(string-starts-with? "HELLO" "hello")` → `#f` (case-sensitive) · `(string-starts-with? "a" "ab")` → `#f` · `(display (string-starts-with? "hello" "he"))` prints `#t`.

### v0.27.2 `string-ends-with?` — suffix predicate (src/builtins.js)

`(string-ends-with? s suffix)` — exactly two arguments (else `builtin: string-ends-with? expects 2 arguments, got <n>` — the same §v0.13 `strCompare` factory, `string=?`'s wording with the name replaced); then the two-string check (else `builtin: string-ends-with? expects two strings, got <formatted>` — reports `a` when `a` is not a string, else `b`). Returns `a.endsWith(b)` — JS `String.prototype.endsWith` semantics: `("hello", "lo")` → `#t`; `("hello", "ol")` → `#f`; `("hello", "")` → `#t` (every string ends with the empty string — JS semantics); `("", "")` → `#t`; `("HELLO", "LO")` → `#t` (case-sensitive — the uppercase suffix matches exactly; JS `'HELLO'.endsWith('LO')` is true); `("ab", "b")` → `#t`. The suffix sibling of `string=?` (v0.13).

**Reference implementation:**

```js
// v0.27 — suffix predicate (the §v0.13 string=? suffix sibling). The same §v0.13
// strCompare factory — the same two inherited messages with the name replaced
// (arity / two-string — zero new wording). a.endsWith(b) — JS semantics,
// case-sensitive: ("hello","lo") → #t; ("hello","ol") → #f; ("hello","") → #t;
// ("","") → #t; ("HELLO","LO") → #t (exact uppercase match — JS 'HELLO'.endsWith('LO') is true); ("ab","b") → #t.
const stringEndsWithFn = strCompare('string-ends-with?', (a, b) => a.endsWith(b));
```

**Pinned value rows.** `(string-ends-with? "hello" "lo")` → `#t` · `(string-ends-with? "hello" "ol")` → `#f` · `(string-ends-with? "hello" "")` → `#t` (empty suffix — JS `endsWith('')` is always true) · `(string-ends-with? "" "")` → `#t` · `(string-ends-with? "HELLO" "LO")` → `#t` (case-sensitive — exact uppercase match) · `(string-ends-with? "ab" "b")` → `#t` · `(display (string-ends-with? "hello" "lo"))` prints `#t`.

### v0.27.3 `truncate` — toward-zero rounding (src/builtins.js)

`(truncate n)` — exactly one argument (else `builtin: truncate expects 1 argument, got <n>` — `floorFn`'s inline arity shape, byte-identical to `floor`'s with the name replaced; the rounding family uses inline arity, not `strArity`); then `checkNumberB('truncate', args[0])` (else `builtin: truncate expects a number, got <formatted>` — the §v0.12 builtin-phase number check: `"x"` → `got x`, `new Sym('a')` → `got a`). Returns `Math.trunc(args[0])` — JS `Math.trunc` semantics: the integer part taken toward zero. `(-1.5)` → `-1` (where `floor` gives `-2` — the toward-zero difference); `(2.7)` → `2`; `(5)` → `5`; `(1.0)` → `1`; `(-0.5)` → `-0`, which `format` renders as `0` (JS `String(-0) === '0'` — `format`'s number branch is `String(v)`; documented, not a rendering bug); `(-2.7)` → `-2`; `(0)` → `0`. Completes the §v0.12 rounding family: `floor` (toward −∞), `ceil` (toward +∞), `round` (away from zero on `.5`), `truncate` (toward zero).

**Reference implementation (copies `floorFn`'s exact three-line shape — inline arity, `checkNumberB`, the Math method):**

```js
// v0.27 — toward-zero rounding (the §v0.12 rounding family's fourth member).
// floorFn's exact shape — inline arity `truncate expects 1 argument, got <n>`
// (the rounding family uses inline arity, not strArity), checkNumberB('truncate',
// args[0]) → `truncate expects a number, got <formatted>`, Math.trunc.
// Math.trunc(-0.5) is -0 and format renders it as 0 (JS String(-0) === '0').
const truncateFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', 'truncate expects 1 argument, got ' + args.length);
  checkNumberB('truncate', args[0]);
  return Math.trunc(args[0]);
};
```

**Pinned value rows.** `(truncate -1.5)` → `-1` (floor gives `-2` — the toward-zero difference) · `(truncate 2.7)` → `2` · `(truncate 5)` → `5` · `(truncate 1.0)` → `1` · `(truncate -0.5)` → `-0` — `format` renders it as `0` (JS `String(-0) === '0'`; `(display (truncate -0.5))` prints `0`) · `(truncate -2.7)` → `-2` · `(truncate 0)` → `0` · `(display (truncate -1.5))` prints `-1`.

Table entries (appended after `'string-lastindexof': stringLastindexofFn,`): `'string-starts-with?': stringStartsWithFn,` · `'string-ends-with?': stringEndsWithFn,` · `truncate: truncateFn,`

### v0.27.4 Exact-errors table (every v0.27 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('string-starts-with?')([])` | `builtin: string-starts-with? expects 2 arguments, got 0` |
| builtin | `env.get('string-starts-with?')(['a', 'b', 'c'])` | `builtin: string-starts-with? expects 2 arguments, got 3` |
| builtin | `env.get('string-starts-with?')([5, 'a'])` | `builtin: string-starts-with? expects two strings, got 5` (`a` is not a string → `a` is reported) |
| builtin | `env.get('string-starts-with?')(['a', 5])` | `builtin: string-starts-with? expects two strings, got 5` (`a` IS a string → `b` is reported) |
| builtin | `env.get('string-ends-with?')([])` | `builtin: string-ends-with? expects 2 arguments, got 0` |
| builtin | `env.get('string-ends-with?')(['a', 'b', 'c'])` | `builtin: string-ends-with? expects 2 arguments, got 3` |
| builtin | `env.get('string-ends-with?')([5, 'a'])` | `builtin: string-ends-with? expects two strings, got 5` (`a` reported) |
| builtin | `env.get('string-ends-with?')(['a', 5])` | `builtin: string-ends-with? expects two strings, got 5` (`b` reported) |
| builtin | `env.get('truncate')([])` | `builtin: truncate expects 1 argument, got 0` |
| builtin | `env.get('truncate')([1, 2])` | `builtin: truncate expects 1 argument, got 2` |
| builtin | `env.get('truncate')(['x'])` | `builtin: truncate expects a number, got x` |
| builtin | `env.get('truncate')([new Sym('a')])` | `builtin: truncate expects a number, got a` |

(All v0.27 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(string-starts-with? 5 "a")` or `(truncate 1 2)` reach the table entries and produce the same messages as the direct calls above. `string-starts-with?`/`string-ends-with?` inherit both messages from the §v0.13 `strCompare` factory with the name replaced — zero new wording; the two-string check's report rule (`format(typeof a === 'string' ? b : a)`) means `(5, "a")` and `("a", 5)` both print `got 5`. `truncate` inherits both messages from `floorFn`'s inline arity check and the §v0.12 `checkNumberB` helper with the name replaced. The arity rows the tests pin are `0` and `3` args for the two predicates (the factory's other arity rows are byte-identical in shape) and `0` and `2` args for `truncate`.)

### v0.27.5 `examples/v27.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v27.sxpr — v0.27 feature tour (SPEC.md §v0.27)
; Run: node bin/sxpr.js examples/v27.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; #t
; #f
; #t
; #f
; #t
; #t
; -1
; #t

(display (string-starts-with? "hello" "he"))
(display (string-starts-with? "hello" "el"))
(display (string-ends-with? "hello" "lo"))
(display (string-ends-with? "hello" "ol"))
(display (string-starts-with? "hello" ""))
(display (string-ends-with? "" ""))
(display (truncate -1.5))
(define h (string-starts-with? "hi" "h"))
(display h)
```

Derivation notes: line 1 `(string-starts-with? "hello" "he")` → `#t`; line 2 `(string-starts-with? "hello" "el")` → `#f` (`"el"` occurs at index 1 but is not a prefix); line 3 `(string-ends-with? "hello" "lo")` → `#t`; line 4 `(string-ends-with? "hello" "ol")` → `#f`; line 5 `(string-starts-with? "hello" "")` → `#t` (JS `startsWith('')` is always true); line 6 `(string-ends-with? "" "")` → `#t`; line 7 `(truncate -1.5)` → `-1` (toward zero — `floor` would give `-2`); line 8 `(define h (string-starts-with? "hi" "h"))` prints nothing (the §5 echo rule silences `define`); line 9 `(display h)` → `#t`.

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.27 brief was pre-grounded against the shipped code, with one correction this round: the §v0.27.2 pinned row `("HELLO","LO")` was written `#f`, but the section's own normative implementation `a.endsWith(b)` returns `true` for that pair (`'HELLO'.endsWith('LO')` is `true` — the row had been copied from the §v0.27.1 case-sensitivity row `("HELLO","hello")` → `#f`); the spec and `test/startswith.test.js` now pin `#t` (the v0.26 round's `string-lastindexof` `3`-vs-`5` correction was the prior open discrepancy, now closed). Verified against `src/builtins.js`: `strCompare` supplies BOTH the arity message and the two-string check wording (`'<name> expects two strings, got <formatted>'` — reporting `a` when `a` is not a string, else `b`; the `string=?` family convention, distinct from `checkString`'s per-arg `'expects a string'` wording used by the search family); `floorFn`'s arity check is inline (not `strArity`) and its number check is `checkNumberB` — `truncateFn` copies that exact three-line shape; `Math.trunc(-0.5)` is `-0` and `format` renders it as `0` (`format`'s number branch is `String(v)`; `String(-0) === '0'`).

### v0.27.6 v0.1–v0.26 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.26 precedent); `strCompare` and `checkNumberB` are reused with their exact templates, not refactored.
- `test/startswith.test.js` / `test/truncate.test.js`: created in v0.27 — the §v0.27.1–§v0.27.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.26 `test/lastindexof.test.js` shape).
- `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js` / `test/repeat.test.js` / `test/pad.test.js` / `test/lastindexof.test.js`: every existing string entry byte-identical → pass; `string-starts-with?`/`string-ends-with?` are distinct new keys (the `strCompare` factory gains two new calls, not a signature change — `string=?`/`string<?`/`string>?`/`string<=?`/`string>=?` untouched).
- `test/numext.test.js`: `floor`/`ceil`/`round`/`sqrt`/`expt`/`even?`/`odd?`/`zero?`/`positive?`/`negative?` byte-identical → pass; `truncate` is a distinct new key (the rounding family gains a fourth member, no shared-helper change).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `string-starts-with?`, `string-ends-with?`, `truncate` in sorted position (the §v0.12–§v0.26 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Sym` and `format` are imported from `../src/ast.js` directly (the §v0.25 `test/butlast.test.js` import precedent) — no barrel change.

---

## v0.28 — string->list, list->string, string-empty?

**Scope.** v0.28 adds exactly three features — **`string->list`** (a new `BUILTIN_TABLE` entry, 162 → 165: the string→list conversion sibling of §v0.10 `vector->list` — `s.split('')`, the exact inverse of `list->string`), **`list->string`** (a new entry: the single-arg classic sibling of §v0.13 `string-join` — elements joined with `''`, `stringJoinFn`'s element handling copied verbatim with the name replaced), and **`string-empty?`** (a new entry: the emptiness predicate for strings — the string sibling of §v0.1 `null?` and the named form of the `(string=? s "")` idiom) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.27 remain in force verbatim; this section extends §3.10 (builtin table: 162 → 165 entries); it adds no new value class, no new `format` case, no new error phase (every v0.28 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.27.

**Files touched by v0.28** (every other path in the tree stays byte-identical to v0.27):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (162 → 165: `'string->list'`, `'list->string'`, `'string-empty?'`); the 162 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.27 named-const precedent — `stringToListFn` (the §v0.13 `strArity` 1 + `checkString` pair, `strUpcaseFn`'s exact shape with `return args[0].split('')`), `listToStringFn` (`strArity` 1 + the §v0.2 `checkListArg` + `stringJoinFn`'s element handling verbatim with the name replaced — strings pass, `Sym` stringifies to `el.name`, else `list->string expects strings, got <formatted el>` — joined with `''`), `stringEmptyQFn` (`strArity` 1 + `checkString` + `return args[0] === ''`); **no import changes** — `SxprError`, `format` and `Sym` are already imported from `./errors.js`/`./ast.js` |
| `test/stringlist.test.js` | create — the §v0.28.1/§v0.28.2 battery: `string->list` value rows (`"abc"` → `format` `"(a b c)"`, `""` → `"()"`, `"a b"` → `"(a   b)"`, `"x"` → `"(x)"`) and error rows (arity `0`/`2` → `...got 0` / `...got 2`; `5` → `string->list expects a string, got 5`), then `list->string` value rows (`(quote (a b c))` → `"abc"`, `(quote ())` → `""`, `(list "hi" "there")` → `"hithere"`, mixed `(list "a" (quote b))` → `"ab"`) and error rows (`(list "a" 5)` → `list->string expects strings, got 5`; `(list 5 "a")` → `...got 5`; `(vector 1 2)` → `list->string expects a list, got #(1 2)`; arity `0`/`2`), all via direct + `runSource` (the §v0.27 `test/startswith.test.js` shape) |
| `test/stringempty.test.js` | create — the §v0.28.3 battery: `string-empty?` value rows (`""` → `#t`, `"x"` → `#f`, `" "` → `#f`, `"ab"` → `#f`) and error rows (`5` → `string-empty? expects a string, got 5`; arity `0`/`2` → `string-empty? expects 1 argument, got 0` / `...got 2`), via direct + `runSource` |
| `examples/v28.sxpr` | create — the §v0.28.5 program; header comment pins the 8-line expected stdout (the fourth line encoded as a bare `;` per the §v0.15 empty-line convention) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.27 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.27 precedent) |

**Name-collision check (re-verified against the current 162-key table).** All three names — `string->list`, `list->string`, `string-empty?` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against the shipped `src/builtins.js`: the conversion set carries exactly `string->symbol`/`symbol->string`/`number->string`/`string->number`/`number->hex`/`hex->number`/`number->binary`/`binary->number`/`number->octal`/`octal->number`/`vector->list`/`list->vector`/`to-json`/`from-json` with **no `string<->list` forms** — neither `string->list` nor `list->string` exists as a key (`vector->list`/`list->vector` are the only `->list`/`list->` conversion keys); the predicate family carries `number?`/`string?`/`boolean?`/`symbol?`/`list?`/`closure?`/`macro?`/`hash?`/`fiber?`/`watcher?`/`procedure?`/`pair?` (the `predicateQ` family) plus `null?`/`member?`/`equal?`/`eq?`/`file-exists?`/`hash-has?` with **no `string-empty?`** — `string?` exists but `string-empty?` does not. This confirms the orchestrator's check of the 162-key table (the conversion set has string->symbol/symbol->string/number->string/string->number/number->hex/hex->number/number->binary/binary->number/number->octal/octal->number/vector->list/list->vector/to-json/from-json but no string<->list forms; the predicate family has string? but no string-empty?). The three new keys add no aliasing and change no existing lookup. Table count: 162 → 165.

**ALIAS CONVENTION.** v0.28 ships exactly three keys — `string->list`, `list->string`, `string-empty?` — with no `str-` twins, following the §v0.23 `str-repeat`, §v0.24 `number->hex`, §v0.25 `string-pad`, §v0.26 `string-lastindexof` and §v0.27 `string-starts-with?` single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). `string->list`/`list->string` are arrow-conversion keys beside `vector->list`/`list->vector`/`string->symbol` (quoted table keys, exactly as `'vector->list': vectorToListFn,` is spelled); `string-empty?` is a `?`-suffixed predicate key beside `string?`/`null?` (quoted, exactly as `'null?': ...` is spelled).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.13 — the string-family arity helper (stringToListFn and stringEmptyQFn call it
//   with n = 1 exactly as strUpcaseFn does — `strArity('string-upcase', args, 1)` —
//   composing `builtin: <name> expects 1 argument, got <n>` byte-identical to
//   str-upcase's with the name replaced; listToStringFn uses it too — the
//   stringJoinFn precedent of pairing strArity with checkListArg):
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.13 — the string-family type check (called with 'string->list' / 'string-empty?';
//   strUpcaseFn's wording with the name replaced — `builtin: <name> expects a string,
//   got <format(v)>`; the per-arg wording, distinct from strCompare's two-string
//   wording — string-empty? is a one-arg predicate, so checkString applies):
function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}

// v0.2 — the list-arg check (listToStringFn calls it with pos '' — the bare
//   `builtin: list->string expects a list, got <format(v)>` shape stringJoinFn uses;
//   a Vector arg reports `got #(1 2)` via format — the butlast precedent):
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.13 — the reference entry listToStringFn copies its element handling from
//   (strings pass, Sym stringifies to el.name, else the first-offending-element
//   error — `string-join expects strings, got <formatted>` becomes `list->string
//   expects strings, got <formatted>` with the name replaced; note stringJoinFn
//   checks the ELEMENTS before the SEPARATOR — list->string has no separator, so
//   its element loop is the only content check after arity and list):
const stringJoinFn = (args) => {
  strArity('string-join', args, 2);
  const [lst, sep] = args;
  checkListArg('string-join', '', lst); // `string-join expects a list, got <format(v)>` — the v0.2 helper, exact match
  const parts = [];
  for (const el of lst) {
    if (typeof el === 'string') parts.push(el);
    else if (el instanceof Sym) parts.push(el.name); // symbols stringify to their names — (quote (a b c)) joins to "a-b-c"
    else throw new SxprError('builtin', `string-join expects strings, got ${format(el)}`); // first offending element
  }
  if (typeof sep !== 'string') throw new SxprError('builtin', `string-join expects a string separator, got ${format(sep)}`);
  return parts.join(sep); // [] → ''
};
```

### v0.28.1 `string->list` — string → list of characters (src/builtins.js)

`(string->list s)` — exactly one argument (else `builtin: string->list expects 1 argument, got <n>` — the §v0.13 `strArity` helper, `strUpcaseFn`'s wording with the name replaced); then `checkString('string->list', s)` (else `builtin: string->list expects a string, got <formatted value>` — the §v0.13 `checkString` helper, `str-upcase`'s wording with the name replaced: `5` → `got 5`, `new Sym('a')` → `got a`). Returns `s.split('')` — a list of one-character strings: `("abc")` → `("a" "b" "c")` — `format` renders list strings **RAW** (`src/ast.js` `format`: `typeof v === 'string'` returns `v` verbatim), so `display` shows `(a b c)`; `("")` → `()`; `("a b")` → `("a" " " "b")` which `format` renders as `(a   b)` — the space element adds one space on each side of its join space (pinned via `format` in the test). The string→list conversion sibling of `vector->list` (v0.10) and the exact inverse of `list->string` (§v0.28.2).

**Reference implementation (appended to `BUILTIN_TABLE` after `truncate: truncateFn,`; the §v0.20–§v0.27 named-const precedent — existing entries byte-identical):**

```js
// v0.28 — string → list of characters (the §v0.10 vector->list string sibling; the
// exact inverse of §v0.28.2 list->string). strArity('string->list', args, 1) +
// checkString('string->list', args[0]) — the §v0.13 pair, strUpcaseFn's exact shape
// with the name replaced. Returns s.split('') — a list of one-character strings;
// format renders list strings RAW (src/ast.js: typeof v === 'string' returns v
// verbatim), so ("abc") displays as (a b c); ("") → (); ("a b") → ("a" " " "b") →
// `(a   b)` — the space element adds one space on each side of its join space.
const stringToListFn = (args) => {
  strArity('string->list', args, 1);
  checkString('string->list', args[0]);
  return args[0].split(''); // UTF-16 code-unit split — pinned (differs from string-reverse's [...s] codepoint iteration only for astral characters)
};
```

**Pinned value rows.** `(string->list "abc")` → `("a" "b" "c")` — `format` → `"(a b c)"` · `(string->list "")` → `()` — `format` → `"()"` · `(string->list "a b")` → `("a" " " "b")` — `format` → `"(a   b)"` (the space element contributes one space on each side of its join space) · `(string->list "x")` → `("x")` — `format` → `"(x)"` · `(display (string->list "abc"))` prints `(a b c)`.

### v0.28.2 `list->string` — list → string (src/builtins.js)

`(list->string lst)` — exactly one argument (else `builtin: list->string expects 1 argument, got <n>` — the §v0.13 `strArity` helper, `strUpcaseFn`'s wording with the name replaced); then `checkListArg('list->string', '', lst)` (else `builtin: list->string expects a list, got <formatted value>` — the §v0.2 helper; a `Vector` arg reports `got #(1 2)` via `format` — the `butlast` precedent). Element handling copied from `stringJoinFn` (v0.13) verbatim with the name replaced: string elements pass through, `Sym` elements stringify to their name (`el.name` — the `(quote (a b c))` joins to `"a-b-c"` precedent), anything else throws `builtin: list->string expects strings, got <formatted el>` (the first offending element — `stringJoinFn`'s `string-join expects strings, got <formatted>` wording with the name replaced). Returns the elements joined with `''` (equivalent to `(string-join lst "")`): `(quote (a b c))` → `"abc"` (Syms stringified); `(quote ())` → `""` (`display` renders it as a blank line — the v0.15 bare-`;` header convention); `(list "hi" "there")` → `"hithere"`; `(list "a" (quote b))` → `"ab"`. The single-arg classic sibling of `string-join` and the exact inverse of `string->list` (§v0.28.1).

**Reference implementation (copies `stringJoinFn`'s element handling verbatim with the name replaced; joins with `''`):**

```js
// v0.28 — list → string (the single-arg classic sibling of §v0.13 string-join; the
// exact inverse of §v0.28.1 string->list). strArity('list->string', args, 1) +
// checkListArg('list->string', '', lst) — the §v0.13/§v0.2 pair, stringJoinFn's
// arity/list checks with the name replaced. Element handling copied from
// stringJoinFn verbatim: strings pass, Sym stringifies to el.name (the
// (quote (a b c)) joins to "a-b-c" precedent), else `list->string expects strings,
// got <formatted el>` — the first offending element, stringJoinFn's element-error
// wording with the name replaced. Joins with '' — equivalent to (string-join lst "").
const listToStringFn = (args) => {
  strArity('list->string', args, 1);
  const [lst] = args;
  checkListArg('list->string', '', lst);
  const parts = [];
  for (const el of lst) {
    if (typeof el === 'string') parts.push(el);
    else if (el instanceof Sym) parts.push(el.name); // symbols stringify to their names — (quote (a b c)) joins to "a-b-c"
    else throw new SxprError('builtin', `list->string expects strings, got ${format(el)}`); // first offending element
  }
  return parts.join(''); // [] → '' — display renders it as a blank line (the v0.15 convention)
};
```

**Pinned value rows.** `(list->string (quote (a b c)))` → `"abc"` (Syms stringified to their names) · `(list->string (quote ()))` → `""` (`display` prints a blank line — the §v0.15 empty-line convention) · `(list->string (list "hi" "there"))` → `"hithere"` · `(list->string (list "a" (quote b)))` → `"ab"` (mixed strings + Sym) · `(display (list->string (quote (a b c))))` prints `abc` · `(display (list->string (quote ())))` prints the blank line.

### v0.28.3 `string-empty?` — emptiness predicate (src/builtins.js)

`(string-empty? s)` — exactly one argument (else `builtin: string-empty? expects 1 argument, got <n>` — the §v0.13 `strArity` helper, `strUpcaseFn`'s wording with the name replaced); then `checkString('string-empty?', s)` (else `builtin: string-empty? expects a string, got <formatted value>` — the §v0.13 `checkString` helper: `5` → `got 5`, `new Sym('a')` → `got a`). Returns `s === ''`: `("")` → `#t`; `("x")` → `#f`; `(" ")` → `#f` (a single space is not empty); `("ab")` → `#f`. The emptiness predicate for strings — the string sibling of `null?` (lists, v0.1) and the named form of the `(string=? s "")` idiom (v0.6 `strCompare` family — `string-empty?` is one-arg, so it uses `checkString`'s per-arg wording, not `strCompare`'s two-string wording).

**Reference implementation:**

```js
// v0.28 — emptiness predicate (the string sibling of §v0.1 null?; the named form of
// the (string=? s "") idiom). strArity('string-empty?', args, 1) +
// checkString('string-empty?', args[0]) — both §v0.13 helpers, strUpcaseFn's
// wording with the name replaced. Returns s === '': ("") → #t; ("x") → #f;
// (" ") → #f.
const stringEmptyQFn = (args) => {
  strArity('string-empty?', args, 1);
  checkString('string-empty?', args[0]);
  return args[0] === '';
};
```

**Pinned value rows.** `(string-empty? "")` → `#t` · `(string-empty? "x")` → `#f` · `(string-empty? " ")` → `#f` (a single space is not empty) · `(string-empty? "ab")` → `#f` · `(display (string-empty? ""))` prints `#t` · `(display (string-empty? "x"))` prints `#f`.

Table entries (appended after `truncate: truncateFn,`): `'string->list': stringToListFn,` · `'list->string': listToStringFn,` · `'string-empty?': stringEmptyQFn,`

### v0.28.4 Exact-errors table (every v0.28 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('string->list')([])` | `builtin: string->list expects 1 argument, got 0` |
| builtin | `env.get('string->list')(['a', 'b'])` | `builtin: string->list expects 1 argument, got 2` |
| builtin | `env.get('string->list')([5])` | `builtin: string->list expects a string, got 5` |
| builtin | `env.get('string->list')([new Sym('a')])` | `builtin: string->list expects a string, got a` |
| builtin | `env.get('list->string')([])` | `builtin: list->string expects 1 argument, got 0` |
| builtin | `env.get('list->string')([['a'], ['b']])` | `builtin: list->string expects 1 argument, got 2` |
| builtin | `env.get('list->string')([5])` | `builtin: list->string expects a list, got 5` |
| builtin | `env.get('list->string')([new Vector([1, 2])])` | `builtin: list->string expects a list, got #(1 2)` (a Vector is not an Array — `format` renders `#(1 2)`; the `butlast` precedent) |
| builtin | `env.get('list->string')([['a', 5]])` | `builtin: list->string expects strings, got 5` (first offending element — `stringJoinFn`'s element-error wording with the name replaced) |
| builtin | `env.get('list->string')([[5, 'a']])` | `builtin: list->string expects strings, got 5` (the FIRST element offends — `5` is reported, not `a`) |
| builtin | `env.get('string-empty?')([])` | `builtin: string-empty? expects 1 argument, got 0` |
| builtin | `env.get('string-empty?')(['', ''])` | `builtin: string-empty? expects 1 argument, got 2` |
| builtin | `env.get('string-empty?')([5])` | `builtin: string-empty? expects a string, got 5` |
| builtin | `env.get('string-empty?')([new Sym('a')])` | `builtin: string-empty? expects a string, got a` |

(All v0.28 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(string->list 5)`, `(list->string (vector 1 2))` or `(string-empty? 1 2)` reach the table entries and produce the same messages as the direct calls above. `string->list` and `string-empty?` inherit both their messages from the §v0.13 `strArity`/`checkString` pair with the name replaced — zero new wording. `list->string` inherits its arity message from `strArity`, its list message from the §v0.2 `checkListArg` helper, and its element message from `stringJoinFn`'s element-error wording — all with the name replaced; zero new wording. `stringJoinFn` checks the elements BEFORE the separator; `list->string` has no separator, so its element loop is the only content check after arity and list. The arity rows the tests pin are `0` and `2` args for all three names.)

### v0.28.5 `examples/v28.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; the FOURTH line is empty — `(list->string (quote ()))` → `""` renders as a blank line, encoded as a bare `;` in the header comment per the §v0.15 empty-line convention). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v28.sxpr — v0.28 feature tour (SPEC.md §v0.28)
; Run: node bin/sxpr.js examples/v28.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (a b c)
; ()
; abc
;
; #t
; #f
; (h i)
; sxpr

(display (string->list "abc"))
(display (string->list ""))
(display (list->string (quote (a b c))))
(display (list->string (quote ())))
(display (string-empty? ""))
(display (string-empty? "x"))
(define l (string->list "hi"))
(display l)
(display (list->string (string->list "sxpr")))
```

Derivation notes: line 1 `(string->list "abc")` → `("a" "b" "c")` → `format` renders list strings raw → `(a b c)`; line 2 `(string->list "")` → `()`; line 3 `(list->string (quote (a b c)))` → `"abc"` (Syms stringify to their names — the `string-join` precedent) → `format` renders the string raw → `abc`; line 4 `(list->string (quote ()))` → `""` → `display` writes an empty line (the §v0.15 convention — encoded as a bare `;` in the header); line 5 `(string-empty? "")` → `#t`; line 6 `(string-empty? "x")` → `#f`; line 7 `(define l (string->list "hi"))` prints nothing (the §5 echo rule silences `define`); line 8 `(display l)` → `l` is `("h" "i")` → `(h i)`; line 9 `(list->string (string->list "sxpr"))` → the round-trip → `"sxpr"` → `sxpr`.

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.28 brief was pre-grounded against the shipped code, with no corrections needed this round: `src/ast.js` `format`'s string branch (`if (typeof v === 'string') return v;`) returns strings verbatim, so `(string->list "abc")` displays as `(a b c)`, not `("a" "b" "c")` — the brief's claim verified against the shipped code (the §v0.13 `(string-split "a,b,c" ",")` → `(a b c)` rendering precedent); `stringJoinFn` checks the ELEMENTS before the SEPARATOR and stringifies `Sym` elements to `el.name` — `list->string` copies that element handling verbatim with the name replaced (the brief's `(list->string (quote (a b c)))` → `"abc"` row follows from the shipped `(quote (a b c))` joins to `"a-b-c"` precedent). The v0.27 round's open item (`("HELLO","LO")` → `#f` vs JS `#t`) was closed in §v0.27.5; no new brief-vs-shipped divergence exists for v0.28.

### v0.28.6 v0.1–v0.27 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.27 precedent); `strArity`, `checkString` and `checkListArg` are reused with their exact templates, not refactored.
- `test/stringlist.test.js` / `test/stringempty.test.js`: created in v0.28 — the §v0.28.1–§v0.28.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.27 `test/startswith.test.js` shape).
- `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js` / `test/repeat.test.js` / `test/pad.test.js` / `test/lastindexof.test.js` / `test/startswith.test.js`: every existing string entry byte-identical → pass; `string->list`/`list->string`/`string-empty?` are distinct new keys (`stringJoinFn` gains a sibling entry, not a signature change — `string-join` untouched).
- `test/conversions.test.js`: the conversion family gains `string->list`/`list->string` — every existing conversion entry (`string->symbol`/`symbol->string`/`number->string`/`string->number`/`vector->list`/`list->vector`/`to-json`/`from-json` and the radix set) byte-identical → pass.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `string->list`, `list->string`, `string-empty?` in sorted position (the §v0.12–§v0.27 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Sym` and `Vector` are imported from `../src/ast.js` directly (the §v0.26 `test/lastindexof.test.js` / §v0.25 `test/butlast.test.js` import precedent) — no barrel change.

---

## v0.29 — list-tail, vector-empty?, hash-empty?

**Scope.** v0.29 adds exactly three features — **`list-tail`** (a new `BUILTIN_TABLE` entry, 165 → 168: the Scheme-canonical name for the §v0.12 `drop` operation — `lst.slice(n)`, built by a new call of the existing `takeDrop` factory), **`vector-empty?`** (a new entry: the emptiness-predicate sibling of §v0.10 `vector-length` — `v.items.length === 0`, the named form of the `(zero? (vector-length v))` idiom), and **`hash-empty?`** (a new entry: the emptiness-predicate sibling of §v0.20 `hash-size` — `h.map.size === 0`, the named form of the `(zero? (hash-size h))` idiom) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.28 remain in force verbatim; this section extends §3.10 (builtin table: 165 → 168 entries); it adds no new value class, no new `format` case, no new error phase (every v0.29 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.28.

**Files touched by v0.29** (every other path in the tree stays byte-identical to v0.28):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (165 → 168: `'list-tail'`, `'vector-empty?'`, `'hash-empty?'`); the 165 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.28 named-const precedent — `listTailFn` (a new call of the existing §v0.12 `takeDrop` factory at line 369 — the factory supplies ALL FOUR error messages verbatim with the name replaced; zero new wording; the operation `lst.slice(n)` is byte-identical to `dropFn`), `vectorEmptyQFn` (`vectorLengthFn`'s exact shape — inline arity + `checkVectorArg` + `v.items.length === 0`), `hashEmptyQFn` (`hashSizeFn`'s exact shape — inline arity + inline `instanceof HashMap` check with the `a hash map` wording copied verbatim + `h.map.size === 0`); **no import changes** — `SxprError`, `format`, `HashMap` and `Vector` are already imported from `./errors.js`/`./ast.js` |
| `test/tail.test.js` | create — the §v0.29.1 battery: `list-tail` value rows (`(quote (a b c d))`×`2` → `(c d)`, `(quote (a b))`×`5` → `()` clamp (the brief's `(a b)` corrected per §v0.29.5), `(quote (a b c))`×`3` → `()`, `(quote ())`×`0` → `()`, `(quote ())`×`1` → `()`, `(quote (1 2 3))`×`1` → `(2 3)`, plus the non-mutation row) and error rows (arity `0`/`3` args → `...got 0` / `...got 3`; receiver `5` → `list-tail expects a list, got 5`; `(vector 1 2)` → `...got #(1 2)`; count `"x"` → `...expects an integer, got x` (`format` renders strings RAW); count `1.5` → `...expects an integer, got 1.5`; count `-1` → `list-tail: count must be non-negative, got -1`) — all via direct + `runSource` (the §v0.26 `test/right.test.js` shape) |
| `test/collectionempty.test.js` | create — the §v0.29.2/§v0.29.3 battery: `vector-empty?` value rows (`(vector)` → `#t`, `(vector 1 2)` → `#f`, `(vector (quote ()))` → `#f`, `(vector (quote ()) (quote ()))` → `#f`) and error rows (`5` → `vector-empty? expects a vector, got 5`; `(quote (a))` → `...got (a)`; arity `0`/`2` → `...got 0` / `...got 2`), then `hash-empty?` value rows (`(hash)` → `#t`; a one-entry hash via `(define h (hash)) (hash-set! h "a" 1)` → `#f`; after `(hash-remove! h "a")` → `#t` again) and the mirrored error rows (`5` → `hash-empty? expects a hash map, got 5` — "a hash map", two words; `(vector)` → `...got #()`; arity `0`/`2`) — all via direct + `runSource` (the §v0.28 `test/stringempty.test.js` shape) |
| `examples/v29.sxpr` | create — the §v0.29.5 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.28 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.28 precedent) |

**Name-collision check (re-verified against the current 165-key table).** All three names — `list-tail`, `vector-empty?`, `hash-empty?` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 165 keys (the §v0.26 method): the list family carries `car`/`cdr`/`length`/`list-ref`/`append`/`reverse`/`drop`/`take`/`take-right`/`drop-right`/`butlast`/`last`/`member`/`assq` (plus `cons`/`list`/`map`/`filter`/`fold`/`remove`/`dedupe`/`flatten`/`replicate`/`list-set!`/`list-copy`) with **no `list-tail`**; the vector family carries `vector?`/`vector-length`/`vector-ref`/`vector-copy`/`vector-fill!`/`vector->list` (plus `vector`/`vector-set!`/`list->vector`) with **no `vector-empty?`**; the hash family carries `hash?`/`hash`/`hash-size`/`hash-ref`/`hash-set!`/`hash-keys`/`hash-values`/`hash-has?`/`hash-copy`/`hash-clear!`/`hash-remove!`/`hash-update!`/`hash->list` with **no `hash-empty?`**. This confirms the orchestrator's check of the 165-key table (the list family has car/cdr/length/list-ref/append/reverse/drop/take/take-right/drop-right/butlast/last/member/assq-style accessors but no list-tail; the vector family has vector?/vector-length/vector-ref/vector-copy/vector-fill!/vector->list but no vector-empty?; the hash family has hash?/hash/hash-size/hash-ref/hash-set!/hash-keys/hash-values/hash-has?/hash-copy/hash-clear!/hash-remove!/hash-update!/hash->list but no hash-empty?). The three new keys add no aliasing and change no existing lookup. Table count: 165 → 168.

**ALIAS CONVENTION.** v0.29 ships exactly three keys — `list-tail`, `vector-empty?`, `hash-empty?` — with no alternate twins, following the §v0.23–§v0.28 single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). `list-tail` is a kebab-case key beside `take`/`drop`/`take-right`/`drop-right`/`butlast` (quoted table key, exactly as `'take-right': takeRightFn,` is spelled); `vector-empty?` is a `?`-suffixed key beside `vector?`/`vector-length` (quoted, exactly as `'vector?': vectorQFn,` is spelled); `hash-empty?` is a `?`-suffixed key beside `hash?`/`hash-size` (quoted, exactly as `'hash?': hashQFn,` is spelled). `list-tail` coexists with `drop` the way `string-upcase` coexists with `str-upcase` (v0.19) and `take-right` with `take` (v0.26) — the canonical name added alongside the shipped operation, the existing entry byte-identical.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.12 — the take/drop factory (listTailFn is a NEW CALL of it at line 369 — the
//   same helper that produces takeFn/dropFn (v0.12) and takeRightFn/dropRightFn
//   (v0.26); the body is quoted verbatim — takeDrop('list-tail', …) composes
//   `builtin: list-tail expects 2 arguments, got <n>`, `list-tail expects a list,
//   got <formatted>`, `list-tail expects an integer, got <formatted>` and
//   `list-tail: count must be non-negative, got <formatted>` — all four byte-
//   identical to drop's, with the name replaced; takeFn/dropFn stay byte-identical):
function takeDrop(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [lst, n] = args;
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    if (!Number.isInteger(n)) throw new SxprError('builtin', `${name} expects an integer, got ${format(n)}`);
    if (n < 0) throw new SxprError('builtin', `${name}: count must be non-negative, got ${format(n)}`);
    return fn(lst, n);
  };
}
const takeFn = takeDrop('take', (lst, n) => lst.slice(0, n)); // JS slice clamps: n > length → whole list
const dropFn = takeDrop('drop', (lst, n) => lst.slice(n));    // n > length → []   ← listTailFn's operation is byte-identical to this line

// v0.10 — the vector type check (vectorEmptyQFn calls it with 'vector-empty?' — the
//   vector family's wording at line 197, `builtin: <name> expects a vector,
//   got <format(v)>`; vectorLengthFn at line 260 is the reference entry whose inline
//   arity `vector-length expects 1 argument, got <n>` vectorEmptyQFn copies with the
//   name replaced):
function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }
const vectorLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-length expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg('vector-length', v);
  return v.items.length;
};

// v0.20 — the hash-size entry (line 225) whose two inline checks hashEmptyQFn copies
//   verbatim with the name replaced — the arity `hash-size expects 1 argument,
//   got <n>` and the instanceof-HashMap error `hash-size expects a hash map,
//   got <formatted>` ("a hash map" — TWO words; hashEmptyQFn copies it verbatim,
//   never "a hash"):
const hashSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-size expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-size expects a hash map, got ${format(h)}`);
  return h.map.size;
};
```

### v0.29.1 `list-tail` — the list from index n onward (src/builtins.js)

`(list-tail lst n)` — exactly two arguments (else `builtin: list-tail expects 2 arguments, got <n>` — the §v0.12 `takeDrop` arity wording at line 369, byte-identical to `drop`'s); then `lst` must be a list (else `builtin: list-tail expects a list, got <formatted value>` — a `Vector` arg reports `got #(1 2)` via `format`, a number `got 5`); then `n` must be an integer (else `builtin: list-tail expects an integer, got <formatted value>` — `1.5` → `got 1.5`; a string arg renders RAW — `"x"` → `got x`, `format`'s string branch returns `v` verbatim, the §v0.28 format precedent); then `n` must be non-negative (else the colon-form count message `builtin: list-tail: count must be non-negative, got <formatted n>`, `-1` → `got -1`). Check order pinned from the factory: arity → receiver → integer → non-negative → slice (so `(list-tail 5 "x")` reports the receiver error, not the count error). Returns `lst.slice(n)` — the list from index `n` onward, **byte-identical to `dropFn`'s operation** (the §v0.12 `drop` entry's exact operation under its Scheme-canonical name) — always a **new** array (the `take`/`drop` slice precedent, input never mutated). `n > length` → `()` (JS `slice`'s own clamp — `['a','b'].slice(5)` is `[]`; the same divergence from Scheme, which raises an error, already shipped for `drop` (the line-380 comment `// n > length → []`) and `drop-right` (§v0.26.2 `(drop-right (quote (a b)) 5)` → `()`); the "whole list" clamp belongs to the take side `slice(0, n)`, not to `list-tail` — see the §v0.29.5 note); `n = 0` → the whole list as a NEW array; `(quote ())` with any `n` → `()`. The Scheme-canonical name for the drop operation the dialect already ships — `drop` stays byte-identical (the §v0.19 `str-upcase`/`string-upcase` and §v0.26 `take`/`take-right` coexistence precedent).

**Reference implementation (appended to `BUILTIN_TABLE` after `'string-empty?': stringEmptyQFn,`; the §v0.20–§v0.28 named-const precedent — existing entries byte-identical):**

```js
// v0.29 — the Scheme-canonical tail (the §v0.12 drop operation under its canonical
// name). The existing §v0.12 takeDrop factory (line 369 — the same helper that
// produces takeFn/dropFn and takeRightFn/dropRightFn) supplies ALL FOUR error
// messages verbatim with the name replaced — arity `list-tail expects 2 arguments,
// got <n>`, receiver `list-tail expects a list, got <formatted>`, integer
// `list-tail expects an integer, got <formatted>`, count `list-tail: count must be
// non-negative, got <formatted>`. Zero new wording. The operation is byte-identical
// to dropFn — lst.slice(n): (a b c d) 2 → (c d); (a b) 5 → () (JS slice clamps to
// [] — see the §v0.29.5 brief-vs-shipped note); (a b c) 3 → (); n 0 → whole list,
// NEW array.
const listTailFn = takeDrop('list-tail', (lst, n) => lst.slice(n)); // (a b c d) 2 → (c d); (a b) 5 → (); (a b c) 3 → (); (1 2 3) 1 → (2 3)
```

**Pinned value rows.** `(list-tail (quote (a b c d)) 2)` → `(c d)` · `(list-tail (quote (a b)) 5)` → `()` (n > length — the slice clamp; NOT the brief's `(a b)` — see the §v0.29.5 note) · `(list-tail (quote (a b c)) 3)` → `()` · `(list-tail (quote ()) 0)` → `()` · `(list-tail (quote ()) 1)` → `()` (empty list, n > 0 — clamped) · `(list-tail (quote (1 2 3)) 1)` → `(2 3)` · `(display (list-tail (quote (a b c d)) 2))` prints `(c d)`.

### v0.29.2 `vector-empty?` — vector emptiness predicate (src/builtins.js)

`(vector-empty? v)` — exactly one argument (else `builtin: vector-empty? expects 1 argument, got <n>` — `vectorLengthFn`'s inline arity wording (v0.10, line 260) with the name replaced; the vector family uses inline arity, not `strArity` — the `vector-copy`/`vector-fill!` precedent); then `checkVectorArg('vector-empty?', v)` (the §v0.10 helper at line 197 — else `builtin: vector-empty? expects a vector, got <formatted value>`: `5` → `got 5`, `(quote (a))` → `got (a)` — a list is not a `Vector`). Returns `v.items.length === 0`: `(vector)` → `#t`; `(vector 1 2)` → `#f`; `(vector (quote ()))` → `#f` (a one-element vector holding the empty list is NOT empty — emptiness is the vector's own, never its elements'); `(vector (quote ()) (quote ()))` → `#f`. The emptiness-predicate sibling of `vector-length` (v0.10) — the named form of the `(zero? (vector-length v))` idiom (v0.12 `zero?` + v0.10 `vector-length`), and the vector sibling of §v0.28 `string-empty?` and §v0.1 `null?`.

**Reference implementation (copies `vectorLengthFn`'s exact shape — inline arity, `checkVectorArg`, the length read replaced by the emptiness test):**

```js
// v0.29 — vector emptiness predicate (the §v0.10 vector-length sibling; the named
// form of the (zero? (vector-length v)) idiom; the vector sibling of §v0.28
// string-empty? and §v0.1 null?). vectorLengthFn's exact shape (v0.10, line 260) —
// inline arity `vector-empty? expects 1 argument, got <n>` (the vector family uses
// inline arity, not strArity — the vector-copy/vector-fill! precedent),
// checkVectorArg('vector-empty?', v) (the §v0.10 helper at line 197 →
// `vector-empty? expects a vector, got <formatted>`), v.items.length === 0:
// (vector) → #t; (vector 1 2) → #f; (vector (quote ())) → #f (a one-element vector
// holding the empty list is NOT empty).
const vectorEmptyQFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-empty? expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg('vector-empty?', v);
  return v.items.length === 0;
};
```

**Pinned value rows.** `(vector-empty? (vector))` → `#t` · `(vector-empty? (vector 1 2))` → `#f` · `(vector-empty? (vector (quote ())))` → `#f` (a one-element vector holding `()` is not empty) · `(vector-empty? (vector (quote ()) (quote ())))` → `#f` · `(display (vector-empty? (vector)))` prints `#t` · `(display (vector-empty? (vector 1 2)))` prints `#f`.

### v0.29.3 `hash-empty?` — hash emptiness predicate (src/builtins.js)

`(hash-empty? h)` — exactly one argument (else `builtin: hash-empty? expects 1 argument, got <n>` — `hashSizeFn`'s inline arity wording (v0.20, line 225) with the name replaced); then the inline `instanceof HashMap` check using `hashSizeFn`'s exact wording with the name replaced: `builtin: hash-empty? expects a hash map, got <formatted value>` — **"a hash map" is two words** (copied verbatim from `hashSizeFn`, never "a hash"; the `hash-set!`/`hash-ref`/`hash-has?`/`hash-keys`/`hash-values`/`hash-remove!`/`hash-update!`/`hash-clear!`/`hash-copy` family wording): `5` → `got 5`, `(vector)` → `got #()` (`format` renders the empty `Vector` as `#()`). Returns `h.map.size === 0`: `(hash)` → `#t`; a one-entry hash → `#f` (built via `(define h (hash)) (hash-set! h "a" 1)` — the v0.20 constructor + setter precedent); after `(hash-remove! h "a")` → `#t` again (the v0.21 `hash-remove!` precedent). The emptiness-predicate sibling of `hash-size` (v0.20) — the named form of the `(zero? (hash-size h))` idiom, and the hash sibling of §v0.28 `string-empty?` and §v0.1 `null?`.

**Reference implementation (copies `hashSizeFn`'s exact shape — inline arity, inline instanceof check with the `a hash map` wording verbatim, the size read replaced by the emptiness test):**

```js
// v0.29 — hash emptiness predicate (the §v0.20 hash-size sibling; the named form of
// the (zero? (hash-size h)) idiom; the hash sibling of §v0.28 string-empty? and
// §v0.1 null?). hashSizeFn's exact shape (v0.20, line 225) — inline arity
// `hash-empty? expects 1 argument, got <n>` + inline instanceof check with
// hashSizeFn's exact wording with the name replaced: `hash-empty? expects a hash
// map, got <formatted>` ("a hash map" — two words, copied verbatim from hashSizeFn,
// not "a hash"), h.map.size === 0: (hash) → #t; a one-entry hash → #f (the
// (define h (hash)) (hash-set! h "a" 1) precedent); after hash-remove! of that key
// → #t again.
const hashEmptyQFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-empty? expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-empty? expects a hash map, got ${format(h)}`);
  return h.map.size === 0;
};
```

**Pinned value rows.** `(hash-empty? (hash))` → `#t` · `(hash-empty? h)` after `(define h (hash)) (hash-set! h "a" 1)` → `#f` · `(hash-empty? h)` after `(hash-remove! h "a")` → `#t` again · `(display (hash-empty? (hash)))` prints `#t`.

Table entries (appended after `'string-empty?': stringEmptyQFn,`): `'list-tail': listTailFn,` · `'vector-empty?': vectorEmptyQFn,` · `'hash-empty?': hashEmptyQFn,`

### v0.29.4 Exact-errors table (every v0.29 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('list-tail')([])` | `builtin: list-tail expects 2 arguments, got 0` |
| builtin | `env.get('list-tail')([['a'], 1, 2])` | `builtin: list-tail expects 2 arguments, got 3` |
| builtin | `env.get('list-tail')([5, 1])` | `builtin: list-tail expects a list, got 5` |
| builtin | `env.get('list-tail')([new Vector([1, 2]), 1])` | `builtin: list-tail expects a list, got #(1 2)` (a Vector is not an Array — `format` renders `#(1 2)`; the `take-right`/`butlast` precedent) |
| builtin | `env.get('list-tail')([['a', 'b'], 'x'])` | `builtin: list-tail expects an integer, got x` (`format` renders strings RAW — `format('x')` is `x`, the §v0.28 format precedent) |
| builtin | `env.get('list-tail')([['a', 'b'], 1.5])` | `builtin: list-tail expects an integer, got 1.5` |
| builtin | `env.get('list-tail')([['a', 'b'], -1])` | `builtin: list-tail: count must be non-negative, got -1` (the colon-form count message — checked AFTER the integer check, so `1.5` never reaches it) |
| builtin | `env.get('vector-empty?')([])` | `builtin: vector-empty? expects 1 argument, got 0` |
| builtin | `env.get('vector-empty?')([new Vector([1]), new Vector([2])])` | `builtin: vector-empty? expects 1 argument, got 2` |
| builtin | `env.get('vector-empty?')([5])` | `builtin: vector-empty? expects a vector, got 5` |
| builtin | `env.get('vector-empty?')([['a']])` | `builtin: vector-empty? expects a vector, got (a)` (a list is not a Vector — `format` renders `(a)`) |
| builtin | `env.get('hash-empty?')([])` | `builtin: hash-empty? expects 1 argument, got 0` |
| builtin | `env.get('hash-empty?')([new HashMap(), new HashMap()])` | `builtin: hash-empty? expects 1 argument, got 2` |
| builtin | `env.get('hash-empty?')([5])` | `builtin: hash-empty? expects a hash map, got 5` ("a hash map" — two words, `hashSizeFn`'s wording copied verbatim) |
| builtin | `env.get('hash-empty?')([new Vector([])])` | `builtin: hash-empty? expects a hash map, got #()` (`format` renders the empty Vector as `#()`) |

(All v0.29 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(list-tail 5 1)`, `(vector-empty? 5)` or `(hash-empty? (vector))` reach the table entries and produce the same messages as the direct calls above. `list-tail` inherits all four messages from the §v0.12 `takeDrop` factory with the name replaced — zero new wording; the check order (arity → receiver → integer → non-negative) means `(list-tail 5 "x")` reports the receiver error, not the count error. `vector-empty?` inherits its arity message from `vectorLengthFn`'s inline check and its vector message from the §v0.10 `checkVectorArg` helper, both with the name replaced. `hash-empty?` copies `hashSizeFn`'s two inline checks verbatim with the name replaced — the arity wording and the `a hash map` (two words) type wording. The arity rows the tests pin are `0` and `3` args for `list-tail` and `0` and `2` args for both emptiness predicates.)

### v0.29.5 `examples/v29.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v29.sxpr — v0.29 feature tour (SPEC.md §v0.29)
; Run: node bin/sxpr.js examples/v29.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (c d)
; ()
; ()
; (2 3)
; #t
; #f
; #f
; #t

(display (list-tail (quote (a b c d)) 2))
(display (list-tail (quote (a b)) 5))
(display (list-tail (quote (a b c)) 3))
(display (list-tail (quote (1 2 3)) 1))
(display (vector-empty? (vector)))
(display (vector-empty? (vector 1 2)))
(display (vector-empty? (vector (quote ()))))
(display (hash-empty? (hash)))
(define v (vector 1 2 3))
```

Derivation notes: line 1 `(list-tail (quote (a b c d)) 2)` → `['a','b','c','d'].slice(2)` → `(c d)`; line 2 `(list-tail (quote (a b)) 5)` → `['a','b'].slice(5)` → `[]` → `()` (the slice clamp — see the note below); line 3 `(list-tail (quote (a b c)) 3)` → `[]` → `()`; line 4 `(list-tail (quote (1 2 3)) 1)` → `[2,3]` → `(2 3)`; line 5 `(vector-empty? (vector))` → `#t`; line 6 `(vector-empty? (vector 1 2))` → `#f`; line 7 `(vector-empty? (vector (quote ())))` → `#f` (a one-element vector holding `()` is not empty); line 8 `(hash-empty? (hash))` → `#t`; line 9 `(define v (vector 1 2 3))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.29 brief was pre-grounded against the shipped code, with one correction this round: the §v0.29.1 pinned row `(list-tail (quote (a b)) 5)` — and the v29 example's second stdout line — were written `(a b)`, but the section's own normative implementation `lst.slice(n)` (byte-identical to `dropFn`) returns `[]` for that pair: JS `['a','b'].slice(5)` is `[]`, which `format` renders `()`. The `(a b)` value is the take-side clamp (`slice(0, n)` → whole list — the §v0.26.1 `(take-right (quote (a b)) 5)` → `(a b)` row); the drop-side convention shipped for `drop` (the line-380 comment `// n > length → []`) and `drop-right` (§v0.26.2 `(drop-right (quote (a b)) 5)` → `()`) is `()`, and `list-tail` shares the drop-side operation. Scheme raises an error when `n` exceeds the length — the divergence already documented for `drop` and `drop-right`; the dialect clamps. The spec and `test/tail.test.js` now pin `()` (the §v0.27 `("HELLO","LO")` → `#f`-vs-`#t` and §v0.26 `("ababab","b")` → `3`-vs-`5` corrections were the prior open discrepancies; v0.28 shipped zero corrections). Everything else the brief pinned was verified against `src/builtins.js`: `takeDrop` (line 369) supplies all four `list-tail` messages with the name replaced; `checkVectorArg` (line 197) supplies `vector-empty?`'s vector message and `vectorLengthFn`'s (line 260) its inline arity wording; `hashSizeFn` (line 225) supplies both `hash-empty?` messages verbatim — the type wording is `a hash map`, two words, copied verbatim, never "a hash".

### v0.29.6 v0.1–v0.28 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.28 precedent); `takeDrop`, `checkVectorArg` and `hashSizeFn`'s inline checks are reused with their exact templates, not refactored.
- `test/tail.test.js` / `test/collectionempty.test.js`: created in v0.29 — the §v0.29.1–§v0.29.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.26 `test/right.test.js` / §v0.28 `test/stringempty.test.js` shape).
- `test/right.test.js` / `test/butlast.test.js` / `test/listext.test.js` / `test/listmut.test.js` / `test/pair.test.js`: every existing list entry byte-identical → pass; `list-tail` is a distinct new key (`takeDrop` gains a third call — `take`/`drop`/`take-right`/`drop-right` untouched).
- `test/vector.test.js` / `test/vext.test.js`: `vector?`/`vector-length`/`vector-ref`/`vector-copy`/`vector-fill!`/`vector->list` byte-identical → pass; `vector-empty?` is a distinct new key (`checkVectorArg` gains a new caller, not a signature change).
- `test/hash.test.js` / `test/hashext.test.js`: the hash family is byte-identical → pass; `hash-empty?` is a distinct new key (the `a hash map` wording is copied from `hashSizeFn`, not refactored into a shared helper — the family has always inlined it).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `list-tail`, `vector-empty?`, `hash-empty?` in sorted position (the §v0.12–§v0.28 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Sym`, `Vector` and `HashMap` are imported from `../src/ast.js` directly (the §v0.26 `test/right.test.js` / §v0.28 `test/stringlist.test.js` import precedent) — no barrel change.

## v0.30 — take-while, drop-while, string-count

**Scope.** v0.30 adds exactly three features — **`take-while`** (a new `BUILTIN_TABLE` entry, 168 → 171: the prefix sibling of §v0.1 `filter` — the Scheme-canonical `take-while`, built as a new call of the existing §v0.15 `higherOrder` factory, the same helper that produces `existsFn`/`allFn`/`findFn`/`countFn` — returning the longest prefix of elements for which `f` returns non-false), **`drop-while`** (a new entry: the exact complement of `take-while` — the suffix after the longest true prefix, `lst.slice(i)`, built from the same `higherOrder` factory), and **`string-count`** (a new entry: the counting sibling of §v0.13 `string-indexof` / §v0.26 `string-lastindexof` — `s.split(sub).length - 1`, the non-overlapping occurrence count) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.29 remain in force verbatim; this section extends §3.10 (builtin table: 168 → 171 entries); it adds no new value class, no new `format` case, no new error phase (every v0.30 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.29.

**Files touched by v0.30** (every other path in the tree stays byte-identical to v0.29):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (168 → 171: `'take-while'`, `'drop-while'`, `'string-count'`); the 168 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.29 named-const precedent — `takeWhileFn` (a new call of the existing §v0.15 `higherOrder` factory at line 538 — the same helper that produces `existsFn`/`allFn`/`findFn`/`countFn`; the factory supplies ALL THREE error messages verbatim with the name replaced — arity `take-while expects 2 arguments, got <n>`, callable `take-while expects a function, got <formatted>` (`checkCallableB` at line 532 — `f` checked BEFORE `lst`, the factory's pinned order), list `take-while expects a list, got <formatted>` — zero new wording; the body applies `f` via the §v0.2.7 `apply` path with the `=== false` truthiness convention from `allFn`/`existsFn`), `dropWhileFn` (the same factory, the same three inherited messages with the name replaced; the body counts the true prefix via `apply` then returns `lst.slice(i)` — a NEW array, the `drop`/`takeDrop` slice precedent), `stringCountFn` (`stringIndexofFn`'s exact shape — v0.26, line 475 — `strArity('string-count', args, 2)` → `checkString('string-count', s)` then `checkString('string-count', sub)` with the s-before-sub order pinned from `stringIndexofFn`, then `s.split(sub).length - 1`); **no import changes** — `apply` is already imported from `./eval.js` (line 4; the export is `export function apply(fn, args, label = 'closure')` at `src/eval.js` line 906), and `SxprError`, `format`, `Closure` are already imported |
| `test/while.test.js` | create — the §v0.30.1/§v0.30.2 battery: `take-while` value rows (`(number?, (1 2 a 3))` → `"(1 2)"`, `(number?, (a b))` → `"()"`, `(number?, (quote ()))` → `"()"`, `(number?, (1 2 3))` → `"(1 2 3)"`, plus the new-array/non-mutation row) and error rows (arity `0`/`3` → `...expects 2 arguments, got 0` / `...got 3`; `(take-while 5 (quote (1)))` → `take-while expects a function, got 5`; `(take-while number? 5)` → `...expects a list, got 5`; `(take-while number? (vector 1))` → `...got #(1)`; the f-before-lst row `(take-while 5 5)` → `...expects a function, got 5` — the function error wins, never the list error), then the mirrored `drop-while` rows (`(number?, (1 2 a 3))` → `"(a 3)"`, `(number?, (a b))` → `"(a b)"`, `(number?, (1 2 3))` → `"()"`) and its three error shapes with the name replaced — all via direct + `runSource` (the §v0.29 `test/tail.test.js` shape; state built via `runSource`/direct API calls, never `env.set` — `Environment` defines only `define()`/`get()` and `runSource` always evaluates against a fresh `installGlobals()` environment, the §v0.29 integrate-round lesson) |
| `test/stringcount.test.js` | create — the §v0.30.3 battery: value rows `(("banana","a") → 3` — the brief's `2` corrected per §v0.30.5, `("banana","na") → 2`, `("aaa","aa") → 1` non-overlapping, `("abc","z") → 0`, `("","a") → 0, `("abc","") → 2` the documented JS split quirk`) + error rows (`(string-count 5 "a")` → `string-count expects a string, got 5` — s checked first; `(string-count "a" 5)` → `...got 5`; arity `0`/`3` → `string-count expects 2 arguments, got 0` / `...got 3`) — all via direct + `runSource` |
| `examples/v30.sxpr` | create — the §v0.30.5 program; header comment pins the 8-line expected stdout (line 6 is `3` — the brief's `2` corrected per §v0.30.5) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.29 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.29 precedent) |

**Name-collision check (re-verified against the current 168-key table).** All three names — `take-while`, `drop-while`, `string-count` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 168 keys (the §v0.26 method): the higher-order family carries `filter`/`map`/`count`/`exists?`/`all?`/`find`/`remove`/`partition`/`zip`/`sort`/`sort-by`/`curry`/`compose`/`const`/`for-each`/`apply` (plus `car`/`cdr`/`cons`/`list`/`fold` and the rest of the table) with **no `take-while`** and **no `drop-while`**; the string family carries `string-indexof`/`string-lastindexof`/`string-empty?`/`string-reverse`/`string-trim` (plus `string-split`/`string-join`/`string-replace`/`string-upcase`/`string-downcase`/`string-pad`/`string-starts-with?`/`string-ends-with?`/`str-*`/`string=?` family) with **no `string-count`**. This confirms the orchestrator's check of the 168-key table (the higher-order family has filter/map/count/exists?/all?/find/remove/partition/zip/sort/sort-by/curry/compose/const/for-each/apply but no take-while/drop-while; the string family has string-indexof/string-lastindexof/string-empty?/string-reverse/string-trim etc. but no string-count). The three new keys add no aliasing and change no existing lookup. Table count: 168 → 171.

**ALIAS CONVENTION.** v0.30 ships exactly three keys — `take-while`, `drop-while`, `string-count` — with no alternate twins, following the §v0.23–§v0.29 single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). `take-while` and `drop-while` are kebab-case keys beside `take`/`drop`/`take-right`/`drop-right`/`list-tail` (quoted table keys, exactly as `'take-right': takeRightFn,` is spelled); `string-count` is a kebab-case key beside `string-indexof`/`string-lastindexof`/`string-empty?` (quoted, exactly as `'string-lastindexof': stringLastindexofFn,` is spelled). `take-while`/`drop-while` coexist with `filter` the way `list-tail` coexists with `drop` (v0.29) and `take-right` with `take` (v0.26) — the Scheme-canonical pair added alongside the shipped operation, the existing entries byte-identical.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — the apply path (imported at builtins.js line 4 as `import { apply } from
//   './eval.js';`, exported at src/eval.js line 906 as
//   `export function apply(fn, args, label = 'closure') {`): takeWhileFn/dropWhileFn
//   call apply(f, [x]) exactly as existsFn/allFn/findFn/countFn do — a builtin f is
//   invoked as fn(args) (checks its own arity), a Closure is arity-checked and
//   evaluated; f's errors propagate unchanged (the v0.20 apply/hash-update! precedent).
import { apply } from './eval.js';

// v0.15 — the builtin-phase callable check (line 532 — the exact v0.11 handler-push!
//   contract; NOT checkFunction — that helper's `expects a function as its first
//   argument` shape belongs to map/filter/fold). higherOrder calls it with
//   'take-while' / 'drop-while' — the name replaced, the wording `a function` verbatim:
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

// v0.15 — the higher-order factory (line 538 — the same helper that produces
//   existsFn/allFn/findFn/countFn; takeWhileFn/dropWhileFn are NEW CALLS of it — the
//   body is quoted verbatim — higherOrder('take-while', …) composes
//   `builtin: take-while expects 2 arguments, got <n>`, `take-while expects a function,
//   got <formatted>` and `take-while expects a list, got <formatted>` — all three
//   byte-identical to exists?'s, with the name replaced; existsFn/allFn/findFn/countFn
//   stay byte-identical):
function higherOrder(name, fn) { // arity → f → lst → operation (the takeDrop factory shape)
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    checkCallableB(name, f); // f checked BEFORE lst — pinned
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    return fn(f, lst);
  };
}

// v0.13/v0.26 — the string arity + string type-check pair (strArity line 94,
//   checkString line 106) and the reference entry stringIndexofFn (line 475) whose
//   exact shape stringCountFn copies with the name replaced — strArity 2, then
//   checkString s-then-sub (the order pinned from stringIndexofFn's `s before sub`
//   comment), then the JS string operation:
const stringIndexofFn = (args) => {
  strArity('string-indexof', args, 2);
  const [s, sub] = args;
  checkString('string-indexof', s); // s before sub — pinned
  checkString('string-indexof', sub);
  return s.indexOf(sub); // '' → 0 (JS semantics); -1 when absent
};
```

### v0.30.1 `take-while` — longest true prefix (src/builtins.js)

`(take-while f lst)` — exactly two arguments (else `builtin: take-while expects 2 arguments, got <n>` — the §v0.15 `higherOrder` arity wording at line 538, byte-identical to `exists?`/`all?`/`count`'s); then `f` must be callable (else `builtin: take-while expects a function, got <formatted value>` — `checkCallableB` at line 532, the v0.11 `handler-push!` contract wording with the name replaced; `f` is checked **BEFORE** `lst` — the factory's pinned order, so `(take-while 5 5)` reports the function error, never the list error); then `lst` must be a list (else `builtin: take-while expects a list, got <formatted value>` — a `Vector` arg reports `got #(1)` via `format`, a number `got 5`). The body applies `f` to each element via the §v0.2.7 `apply` path (`apply(f, [x])` — the same call `existsFn`/`allFn`/`countFn` make) and collects the longest prefix of elements for which `f` returns non-false: truthiness is the dialect's `=== false` convention (`allFn`'s comparison — JS `false` is the only falsy value; `0`, `""`, `()` are truthy). The first `false` result stops the scan (`break`) — `f` is never applied to elements after the first failure (the `allFn` short-circuit precedent; `f`'s own errors propagate unchanged, the v0.20 `apply`/`hash-update!` precedent). Returns a **new** array (the `filter` precedent — the input is never mutated); `(quote ())` → `()`; all-true → the whole list as a new array. The prefix sibling of `filter` — the Scheme-canonical `take-while`.

**Reference implementation (appended to `BUILTIN_TABLE` after `'hash-empty?': hashEmptyQFn,`; the §v0.20–§v0.29 named-const precedent — existing entries byte-identical):**

```js
// v0.30 — take-while (the prefix sibling of §v0.1 filter; the Scheme-canonical
// take-while). A NEW call of the existing §v0.15 higherOrder factory (line 538 —
// the same helper that produces existsFn/allFn/findFn/countFn): the factory
// supplies all three error messages verbatim with the name replaced — arity,
// callable (checkCallableB line 532, f checked BEFORE lst) and list — zero new
// wording. Truthiness is the dialect's === false convention (allFn's comparison):
// the longest prefix where f returns non-false, via apply(f, [x]).
const takeWhileFn = higherOrder('take-while', (f, lst) => {
  const out = [];
  for (const x of lst) {
    if (apply(f, [x]) === false) break; // first false stops the scan — f never runs on later elements
    out.push(x);
  }
  return out; // NEW array — the filter precedent; () → (); all-true → whole list
});
```

**Pinned value rows.** `(take-while number? (quote (1 2 a 3)))` → `(1 2)` (the first false at `a` stops the scan) · `(take-while number? (quote (a b)))` → `()` (first element false → empty prefix) · `(take-while number? (quote ()))` → `()` · `(take-while number? (quote (1 2 3)))` → `(1 2 3)` (a NEW array — the `filter` precedent) · `(display (take-while number? (quote (1 2 a 3))))` prints `(1 2)`.

### v0.30.2 `drop-while` — suffix after the longest true prefix (src/builtins.js)

`(drop-while f lst)` — the same §v0.15 `higherOrder` factory, the same three error messages with the name replaced (arity → `f` → `lst` order pinned: `(drop-while 5 5)` reports `builtin: drop-while expects a function, got 5`). The body counts the longest true prefix (`while (i < lst.length && apply(f, [lst[i]]) !== false) i++` — `f` applied via the §v0.2.7 `apply` path, in order, stopping at the first `false` or the end of the list) and returns `lst.slice(i)` — the suffix after that prefix, always a **new** array (the `drop`/`takeDrop` slice precedent). The exact complement of `take-while`: when a false element exists, `take-while` and `drop-while` partition the list at the first false (`(1 2 a 3)` → `(1 2)` + `(a 3)`). `(quote ())` → `()`; first element false → the whole list as a new array (`slice(0)`); all true → `()`. The Scheme-canonical `drop-while`.

**Reference implementation (appended after `'take-while': takeWhileFn,`):**

```js
// v0.30 — drop-while (the exact complement of take-while; the Scheme-canonical
// drop-while). The same §v0.15 higherOrder factory — the same three inherited
// messages with the name replaced (arity → f → lst order pinned). Counts the
// longest true prefix via apply, then returns the suffix.
const dropWhileFn = higherOrder('drop-while', (f, lst) => {
  let i = 0;
  while (i < lst.length && apply(f, [lst[i]]) !== false) i++; // f applied in order; stops at the first false or the end
  return lst.slice(i); // NEW array — the drop/takeDrop slice precedent; first element false → whole list; all true → ()
});
```

**Pinned value rows.** `(drop-while number? (quote (1 2 a 3)))` → `(a 3)` · `(drop-while number? (quote (a b)))` → `(a b)` (first element false → whole list, a NEW array via slice) · `(drop-while number? (quote (1 2 3)))` → `()` (all true) · `(display (drop-while number? (quote (1 2 a 3))))` prints `(a 3)`.

### v0.30.3 `string-count` — non-overlapping occurrence count (src/builtins.js)

`(string-count s sub)` — exactly two arguments (else `builtin: string-count expects 2 arguments, got <n>` — `strArity`'s wording (v0.13, line 94) with the name replaced, `stringIndexofFn`'s exact pattern); then `s` must be a string (else `builtin: string-count expects a string, got <formatted value>` — `checkString`'s wording with the name replaced; **`s` checked FIRST** — the order pinned from `stringIndexofFn`'s `s before sub` comment, v0.26 line 475); then `sub` must be a string (same wording — `(string-count "a" 5)` → `got 5`). Returns `s.split(sub).length - 1` — the non-overlapping occurrence count of `sub` in `s` (the JS split formula; `string-replace`'s split-join precedent): `("banana","a")` → `3` (the brief's `2` corrected per §v0.30.5 — "banana" holds three `a`s and `"banana".split("a")` is `["b","n","n",""]`); `("banana","na")` → `2`; `("aaa","aa")` → `1` (non-overlapping — the split formula consumes `aa` once, leaving `a`); `("abc","z")` → `0`; `("","a")` → `0`; `("abc","")` → `2` (JS quirk: `"abc".split("")` yields `["a","b","c"]` so the formula returns `len(s)` for an empty needle — documented, the codebase wins; the `string-indexof` `'' → 0` and `string-lastindexof` `("abc","") → 3` empty-needle precedents). The counting sibling of `string-indexof`/`string-lastindexof`.

**Reference implementation (copies `stringIndexofFn`'s exact shape — v0.26, line 475 — strArity 2, checkString s-then-sub, the indexOf read replaced by the split formula):**

```js
// v0.30 — string occurrence count (the counting sibling of §v0.13 string-indexof and
// §v0.26 string-lastindexof). stringIndexofFn's exact shape (v0.26, line 475) —
// strArity('string-count', args, 2) → `string-count expects 2 arguments, got <n>`,
// checkString('string-count', s) then checkString('string-count', sub) →
// `string-count expects a string, got <formatted>` (s checked first — the order
// pinned from stringIndexofFn), then s.split(sub).length - 1 — the non-overlapping
// occurrence count (the JS split formula, string-replace's split-join precedent):
// ("banana","a") → 3 (NOT the brief's 2 — see the §v0.30.5 note); ("banana","na") → 2;
// ("aaa","aa") → 1; ("abc","z") → 0; ("","a") → 0; ("abc","") → 2 (len(s) for an
// empty needle — the documented JS quirk).
const stringCountFn = (args) => {
  strArity('string-count', args, 2);
  const [s, sub] = args;
  checkString('string-count', s); // s before sub — pinned from stringIndexofFn
  checkString('string-count', sub);
  return s.split(sub).length - 1;
};
```

**Pinned value rows.** `(string-count "banana" "a")` → `3` (the brief's `2` corrected per §v0.30.5) · `(string-count "banana" "na")` → `2` · `(string-count "aaa" "aa")` → `1` (non-overlapping) · `(string-count "abc" "z")` → `0` · `(string-count "" "a")` → `0` · `(string-count "abc" "")` → `2` (the documented JS split quirk) · `(display (string-count "banana" "a"))` prints `3`.

Table entries (appended after `'hash-empty?': hashEmptyQFn,`): `'take-while': takeWhileFn,` · `'drop-while': dropWhileFn,` · `'string-count': stringCountFn,`

### v0.30.4 Exact-errors table (every v0.30 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('take-while')([])` | `builtin: take-while expects 2 arguments, got 0` |
| builtin | `env.get('take-while')([env.get('number?'), [1], 5])` | `builtin: take-while expects 2 arguments, got 3` |
| builtin | `env.get('take-while')([5, [1]])` | `builtin: take-while expects a function, got 5` (`f` checked BEFORE `lst` — the factory's pinned order; the list check never runs) |
| builtin | `env.get('take-while')([5, 5])` | `builtin: take-while expects a function, got 5` (both args bad — `f`'s error wins; the `checkCallableB` wording is `a function`, never `a callable`) |
| builtin | `env.get('take-while')([env.get('number?'), 5])` | `builtin: take-while expects a list, got 5` |
| builtin | `env.get('take-while')([env.get('number?'), new Vector([1])])` | `builtin: take-while expects a list, got #(1)` (a Vector is not an Array — `format` renders `#(1)`; the `take`/`list-tail` precedent) |
| builtin | `env.get('drop-while')([])` | `builtin: drop-while expects 2 arguments, got 0` |
| builtin | `env.get('drop-while')([env.get('number?'), [1], 5])` | `builtin: drop-while expects 2 arguments, got 3` |
| builtin | `env.get('drop-while')([5, [1]])` | `builtin: drop-while expects a function, got 5` |
| builtin | `env.get('drop-while')([5, 5])` | `builtin: drop-while expects a function, got 5` (f-before-lst — the function error wins) |
| builtin | `env.get('drop-while')([env.get('number?'), 5])` | `builtin: drop-while expects a list, got 5` |
| builtin | `env.get('drop-while')([env.get('number?'), new Vector([1])])` | `builtin: drop-while expects a list, got #(1)` |
| builtin | `env.get('string-count')([])` | `builtin: string-count expects 2 arguments, got 0` |
| builtin | `env.get('string-count')(['a', 'b', 'c'])` | `builtin: string-count expects 2 arguments, got 3` |
| builtin | `env.get('string-count')([5, 'a'])` | `builtin: string-count expects a string, got 5` (`s` checked FIRST — `stringIndexofFn`'s pinned order; `format` renders numbers bare) |
| builtin | `env.get('string-count')(['a', 5])` | `builtin: string-count expects a string, got 5` (`sub` checked second — the same wording with the name unchanged) |

(All v0.30 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(take-while 5 5)`, `(drop-while number? 5)` or `(string-count 5 "a")` reach the table entries and produce the same messages as the direct calls above. `take-while`/`drop-while` inherit all three messages from the §v0.15 `higherOrder` factory with the name replaced — zero new wording; the check order (arity → f → lst) means `(take-while 5 5)` reports the function error, not the list error. `string-count` copies `stringIndexofFn`'s two inline checks verbatim with the name replaced — the `strArity` wording and the `a string` type wording, `s` before `sub`. The arity rows the tests pin are `0` and `3` args for all three names.)

### v0.30.5 `examples/v30.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v30.sxpr — v0.30 feature tour (SPEC.md §v0.30)
; Run: node bin/sxpr.js examples/v30.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (1 2)
; ()
; ()
; (a 3)
; (a b)
; 3
; 2
; 0

(display (take-while number? (quote (1 2 a 3))))
(display (take-while number? (quote (a b))))
(display (take-while number? (quote ())))
(display (drop-while number? (quote (1 2 a 3))))
(display (drop-while number? (quote (a b))))
(display (string-count "banana" "a"))
(display (string-count "banana" "na"))
(display (string-count "abc" "z"))
(define nums (quote (1 2 3)))
```

Derivation notes: line 1 `(take-while number? (quote (1 2 a 3)))` → prefix `[1,2]` (scan stops at `a`) → `(1 2)`; line 2 `(take-while number? (quote (a b)))` → `()` (first element false); line 3 `(take-while number? (quote ()))` → `()`; line 4 `(drop-while number? (quote (1 2 a 3)))` → `slice(2)` → `(a 3)`; line 5 `(drop-while number? (quote (a b)))` → `slice(0)` → `(a b)`; line 6 `(string-count "banana" "a")` → `"banana".split("a").length - 1` → `4 - 1` → `3` (the brief's `2` corrected — see the note below); line 7 `(string-count "banana" "na")` → `["ba","",""].length - 1` → `2`; line 8 `(string-count "abc" "z")` → `["abc"].length - 1` → `0`; line 9 `(define nums (quote (1 2 3)))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.30 brief was pre-grounded against the shipped code, with one correction this round: the §v0.30.3 pinned row `(string-count "banana" "a")` — and the v30 example's sixth stdout line — were written `2`, but the brief's own normative formula `s.split(sub).length - 1` returns `3`: "banana" (b·a·n·a·n·a) holds three `a`s, and `"banana".split("a")` is `["b","n","n",""]` — length 4, minus 1. The non-overlapping occurrence count of `"a"` in `"banana"` is 3, so the brief's `2` is an arithmetic slip; the formula (the codebase) wins, exactly as the §v0.29 `(list-tail (quote (a b)) 5)` → `(a b)`-vs-`()` correction (the prior open discrepancies: §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`; v0.28 shipped zero corrections). The spec and `test/stringcount.test.js` now pin `3`. Everything else the brief pinned was verified against `src/builtins.js`: all four `take-while` rows and all three `drop-while` rows reproduce exactly under the §v0.15 `higherOrder` factory + `apply` path (the `=== false` truthiness from `allFn`/`existsFn`), and the other five `string-count` rows match the split formula exactly — `("banana","na")` → `2`, `("aaa","aa")` → `1` (non-overlapping), `("abc","z")` → `0`, `("","a")` → `0`, `("abc","")` → `2` (the JS quirk the brief itself documented: `"abc".split("")` yields 3 chars so the formula returns `len(s)` for an empty needle).

### v0.30.6 v0.1–v0.29 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.29 precedent); `higherOrder`, `checkCallableB`, `strArity`, `checkString` and the `apply` import are reused with their exact templates, not refactored.
- `test/while.test.js` / `test/stringcount.test.js`: created in v0.30 — the §v0.30.1–§v0.30.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.29 `test/tail.test.js` / `test/collectionempty.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/higher.test.js`: `exists?`/`all?`/`find`/`count` byte-identical → pass; `higherOrder` gains two new calls (`take-while`/`drop-while`), not a signature change (the §v0.29 `takeDrop`-gains-`list-tail` precedent).
- `test/strings.test.js` / `test/stringext.test.js` / `test/lastindexof.test.js` / `test/stringempty.test.js` / `test/startswith.test.js` / `test/pad.test.js`: the string family is byte-identical → pass; `string-count` is a distinct new key (`strArity`/`checkString` gain a new caller, not a change).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `take-while`, `drop-while`, `string-count` in sorted position (the §v0.12–§v0.29 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Vector` is imported from `../src/ast.js` directly (the §v0.29 `test/tail.test.js` import precedent) — no barrel change.

## v0.31 — union, intersection, difference

**Scope.** v0.31 adds exactly three features — **`union`** (a new `BUILTIN_TABLE` entry, 171 → 174: the set-operation sibling of §v0.21 `dedupe` — `dedupeFn`'s exact keep-first loop (v0.21, line 873) run over `[...a, ...b]`, exactly `(dedupe (append a b))` named as an operation, returning a **new** array), **`intersection`** (a new entry: the deduped elements of `a` that have a `deepEqual` match in `b` — order from `a`, duplicates collapsed, the §v0.12 `member?` matching rule via the exported `deepEqual`) and **`difference`** (a new entry: the deduped elements of `a` with **no** `deepEqual` match in `b` — the §v0.21 `remove` sibling generalized from one value to a whole list) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.30 remain in force verbatim; this section extends §3.10 (builtin table: 171 → 174 entries); it adds no new value class, no new `format` case, no new error phase (every v0.31 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.30.

**Files touched by v0.31** (every other path in the tree stays byte-identical to v0.30):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (171 → 174: `'union'`, `'intersection'`, `'difference'`); the 171 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.30 named-const precedent — `unionFn` (`listArity('union', args, 2)` → `union expects 2 arguments, got <n>` — the v0.2 helper at line 100, exact match; then `checkListArg('union', '', a)` **then** `checkListArg('union', '', b)` → `union expects a list, got <formatted>` — the v0.2 helper at line 112, **a checked BEFORE b** (the pinned two-list order, the `string-split`/`expt`/`gcd` first-arg-before-second precedent); body: `dedupeFn`'s exact keep-first loop (v0.21, line 873: `if (!out.some((kept) => deepEqual(kept, el))) out.push(el)`) run over `[...a, ...b]` — equivalent to `(dedupe (append a b))`, NEW array), `intersectionFn` (the same `listArity` 2 + `checkListArg` a-then-b shape; dedupes `a` via the same keep-first loop, then keeps those elements with a `deepEqual` match in `b` — `b.some((y) => deepEqual(el, y))`, `memberFn`'s §v0.12 matching rule, zero new wording), `differenceFn` (the same shape; dedupes `a`, keeps elements WITHOUT a `deepEqual` match in `b` — `!b.some((y) => deepEqual(el, y))`); **no import changes** — `SxprError` and `format` are already imported (lines 1–2) and `deepEqual` is this module's own export (line 165), the same symbol `dedupeFn`/`memberFn`/`memberQFn` call |
| `test/setops.test.js` | create — the §v0.31.1–§v0.31.3 battery: `union` value rows (`((1 2 2 3)/(2 3 4))` → `"(1 2 3 4)"`, `(()/(a b))` → `"(a b)"`, `((a a a)/())` → `"(a)"`, `(()/())` → `"()"`, `((1 2)/(1 2))` → `"(1 2)"` idempotence, plus the pinned Sym-vs-string adversarial row `(union (quote (a)) (list "a"))` → `"(a a)"` — `deepEqual` distinguishes `Sym("a")` from `"a"` even though `format` renders both as `a`) + `intersection` value rows (`((1 2 2 3)/(2 3 4))` → `"(2 3)"`, `((1 2)/(3 4))` → `"()"`, `(()/(1))` → `"()"`, `((a b)/(b a))` → `"(a b)"`) + `difference` value rows (`((1 2 2 3)/(2 3 4))` → `"(1)"`, `((a b)/(a b))` → `"()"`, `(()/(1))` → `"()"`, `((1 2)/())` → `"(1 2)"`) + error rows for ALL THREE builtins (arity `1`/`3` → `<name> expects 2 arguments, got <n>`; first arg non-list → `<name> expects a list, got 5` — a-before-b pinned; second arg non-list → `<name> expects a list, got 5`; `(vector 1)` in either position → `...got #(1)`) — all via direct + `runSource` (the §v0.29 `test/tail.test.js` / §v0.30 `test/while.test.js` shape; state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `examples/v31.sxpr` | create — the §v0.31.5 program; header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.30 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.30 precedent) |

**Name-collision check (re-verified against the current 171-key table).** All three names — `union`, `intersection`, `difference` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against the shipped table (the §v0.26/§v0.30 method): the list family carries `dedupe`/`append`/`zip`/`flatten`/`partition`/`group-by`/`remove`/`filter` (plus `map`/`fold`/`take`/`drop`/`take-right`/`drop-right`/`list-tail`/`take-while`/`drop-while`/`reverse`/`length`/`list-ref`/`cons`/`list`/`member`/`member?`/`last`/`butlast`/`sort`/`sort-by` and the rest of the table) with **no `union`**, **no `intersection`** and **no `difference`** — the only occurrence of any of the three words anywhere in `src/builtins.js` is the prose comment at line 697 (`// eq? rules (§v0.17.1) — NOT deepEqual (the assoc difference)`), not a key. This confirms the orchestrator's check of the 171-key table (the list family has dedupe/append/zip/flatten/partition/group-by/remove/filter but no set operations). The three new keys add no aliasing and change no existing lookup. Table count: 171 → 174.

**ALIAS CONVENTION.** v0.31 ships exactly three keys — `union`, `intersection`, `difference` — with no alternate twins, following the §v0.23–§v0.30 single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). All three are plain single-word lowercase keys, quoted in the table exactly as `'dedupe': dedupeFn,` is spelled: `'union': unionFn,` · `'intersection': intersectionFn,` · `'difference': differenceFn,`. `union` coexists with `dedupe`/`append` the way `list-tail` coexists with `drop` (v0.29) and `take-while` with `filter` (v0.30) — `union` is exactly `(dedupe (append a b))` expressed as a named operation, with `dedupeFn` and `appendFn` byte-identical; `difference` likewise coexists with `remove` (v0.21), which drops one value where `difference` drops a whole list's worth.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — the list arity helper (line 100 — used by memberFn line 682, removeFn,
//   dedupeFn, flattenFn, applyFn, sort-by, group-by, length, list-ref, reverse):
//   listArity('union', args, 2) composes `builtin: union expects 2 arguments,
//   got <n>` — byte-identical to `member expects 2 arguments, got <n>` with the
//   name replaced; the `argument${n === 1 ? '' : 's'}` pluralization renders
//   `arguments` for n = 2:
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

// v0.2 — the list type-check helper (line 112 — used by memberFn line 684,
//   removeFn, dedupeFn, flattenFn, applyFn, sort-by, group-by, butlast,
//   list-copy): checkListArg('union', '', a) composes `builtin: union expects a
//   list, got <format(v)>` — the empty `pos` drops the ` as its <pos> argument`
//   clause (the member/dedupe spelling); a Vector arg renders `#(1)` via format:
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.21 — the keep-first dedupe body (dedupeFn, line 867 — the loop body at line
//   873 is copied verbatim into unionFn over [...a, ...b] and into
//   intersectionFn/differenceFn over a; dedupeFn itself stays byte-identical):
const dedupeFn = (args) => {
  if (!Array.isArray(args)) checkListArg('dedupe', '', args); // non-array args (the §v0.21.5 direct-call rows, e.g. env.get('dedupe')(5)): the bare value IS the argument — checkListArg composes `dedupe expects a list, got <format(args)>` instead of listArity reading (5).length as undefined and reporting `expects 1 argument, got undefined`
  listArity('dedupe', args, 1); // `dedupe expects 1 argument, got <n>` — the v0.2 helper, exact match
  checkListArg('dedupe', '', args[0]); // `dedupe expects a list, got <format(v)>` — the v0.2 helper, exact match
  const out = [];
  for (const el of args[0]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el); // keep the FIRST occurrence — original order preserved
  }
  return out; // NEW array; () → ()
};

// v0.12/v0.17 — the matching rule all three v0.31 builtins reuse verbatim:
//   memberFn (line 681) — `if (deepEqual(lst[i], x)) return lst.slice(i); //
//   first equal? match — the §v0.12 member? matching rule` — and the exported
//   deepEqual itself (line 165). deepEqual distinguishes a Sym from a string (the
//   pinned adversarial row: (union (quote (a)) (list "a")) → (a a) — format
//   renders both as `a`, but `a === b` and `b instanceof Sym` both fail for a
//   string b, so the pair is not a match and both elements are kept):
const memberFn = (args) => {
  listArity('member', args, 2); // `member expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('member', '', lst); // `member expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i); // first equal? match — the §v0.12 member? matching rule
  }
  return false; // absent (or empty list) → #f
};

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
  return false;
}
```

### v0.31.1 `union` — deduped concatenation (src/builtins.js)

`(union a b)` — exactly two arguments (else `builtin: union expects 2 arguments, got <n>` — `listArity`'s wording (v0.2, line 100) with the name replaced, byte-identical to `member`/`remove`/`apply`'s); then `a` must be a list (else `builtin: union expects a list, got <formatted value>` — `checkListArg`'s wording (v0.2, line 112) with the name replaced; **`a` checked BEFORE `b`** — the pinned two-list order, so `(union 5 (quote ()))` reports `got 5` from `a` and the `b` check never runs); then `b` must be a list (same wording — `(union (quote (1)) 5)` → `got 5`; a `Vector` arg reports `got #(1)` via `format`, the `take`/`list-tail` precedent). The body runs `dedupeFn`'s exact keep-first loop (v0.21, line 873 — `if (!out.some((kept) => deepEqual(kept, el))) out.push(el)`) over `[...a, ...b]` — the concatenation, exactly `(dedupe (append a b))` named as an operation — and returns a **new** array (the `dedupe`/`list-copy` never-alias-the-input precedent; neither input is mutated). Duplicates within `a`, within `b`, and across the two are collapsed to their first occurrence in concatenation order. The Sym-vs-string distinction is pinned: `(union (quote (a)) (list "a"))` → `(a a)` — `deepEqual` distinguishes `Sym("a")` from `"a"` even though `format` renders both as `a`, so both survive.

**Reference implementation (appended to `BUILTIN_TABLE` after `'string-count': stringCountFn,`; the §v0.20–§v0.30 named-const precedent — existing entries byte-identical):**

```js
// v0.31 — set union (the §v0.21 dedupe sibling: exactly (dedupe (append a b))
// named as an operation). The v0.2 helper pair — listArity('union', args, 2) +
// checkListArg('union','',a) then checkListArg('union','',b) (a BEFORE b — the
// pinned order); the body is dedupeFn's exact keep-first loop (v0.21, line 873)
// run over [...a, ...b] — zero new wording, zero new matching rules (the
// exported deepEqual, the §v0.12 member? rule):
const unionFn = (args) => {
  listArity('union', args, 2); // `union expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkListArg('union', '', a); // a BEFORE b — pinned; `union expects a list, got <format(a)>`
  checkListArg('union', '', b); // `union expects a list, got <format(b)>` — same wording
  const out = [];
  for (const el of [...a, ...b]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el); // dedupeFn's keep-first body, verbatim
  }
  return out; // NEW array; equivalent to (dedupe (append a b))
};
```

**Pinned value rows.** `(union (quote (1 2 2 3)) (quote (2 3 4)))` → `(1 2 3 4)` (concat `[1,2,2,3,2,3,4]` → keep-first) · `(union (quote ()) (quote (a b)))` → `(a b)` · `(union (quote (a a a)) (quote ()))` → `(a)` · `(union (quote ()) (quote ()))` → `()` · `(union (quote (1 2)) (quote (1 2)))` → `(1 2)` (idempotent) · `(union (quote (a)) (list "a"))` → `(a a)` (the pinned Sym-vs-string adversarial row) · `(display (union (quote (1 2 2 3)) (quote (2 3 4))))` prints `(1 2 3 4)`.

### v0.31.2 `intersection` — deduped elements of a present in b (src/builtins.js)

`(intersection a b)` — the same `listArity` 2 + `checkListArg` a-then-b shape (arity → `a` → `b` order pinned; `(intersection 5 (quote ()))` → `builtin: intersection expects a list, got 5`, `(intersection (quote (1)) 5)` → `got 5`, `(intersection (vector 1) (quote ()))` → `got #(1)`). The body first dedupes `a` via the same keep-first loop (`dedupeFn`'s body, line 873, over `a` alone), then keeps those deduped elements that have a `deepEqual` match in `b` (`b.some((y) => deepEqual(el, y))` — `memberFn`'s §v0.12 matching rule, zero new wording). Order comes from `a`; duplicates from `a` are collapsed before the membership scan, so a duplicate in `a` can never contribute twice. Returns a **new** array; `()` on either side → `()`. `b` itself is NOT deduped — membership is a boolean per element of `a`, so `b`'s duplicates are irrelevant.

**Reference implementation (appended after `'union': unionFn,`):**

```js
// v0.31 — set intersection (the §v0.12 member? matching rule applied to the
// deduped elements of a). The same v0.2 helper pair — listArity 2 +
// checkListArg a-then-b (the pinned order); dedupes a with dedupeFn's exact
// keep-first body, then keeps the elements with a deepEqual match in b:
const intersectionFn = (args) => {
  listArity('intersection', args, 2); // `intersection expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkListArg('intersection', '', a); // a BEFORE b — pinned
  checkListArg('intersection', '', b);
  const deduped = [];
  for (const el of a) {
    if (!deduped.some((kept) => deepEqual(kept, el))) deduped.push(el); // dedupeFn's keep-first body, verbatim
  }
  return deduped.filter((el) => b.some((y) => deepEqual(el, y))); // memberFn's matching rule; NEW array
};
```

**Pinned value rows.** `(intersection (quote (1 2 2 3)) (quote (2 3 4)))` → `(2 3)` (the `2` duplicate collapses; order from `a`) · `(intersection (quote (1 2)) (quote (3 4)))` → `()` · `(intersection (quote ()) (quote (1)))` → `()` · `(intersection (quote (a b)) (quote (b a)))` → `(a b)` (order from `a`, not `b`) · `(display (intersection (quote (1 2 2 3)) (quote (2 3 4))))` prints `(2 3)`.

### v0.31.3 `difference` — deduped elements of a absent from b (src/builtins.js)

`(difference a b)` — the same shape (arity → `a` → `b`, the pinned order). The body dedupes `a` via the same keep-first body, then keeps the elements with **no** `deepEqual` match in `b` (`!b.some((y) => deepEqual(el, y))` — `memberFn`'s §v0.12 matching rule negated; the §v0.21 `remove` sibling generalized from dropping one value to dropping a whole list's worth). Returns a **new** array; `(quote ())` as `a` → `()`; `(difference (quote (a b)) (quote (a b)))` → `()`; `(difference (quote (1 2)) (quote ()))` → `(1 2)` (nothing to subtract).

**Reference implementation (appended after `'intersection': intersectionFn,`):**

```js
// v0.31 — set difference (a minus b; the §v0.21 remove sibling generalized from
// one value to a whole list). The same v0.2 helper pair — listArity 2 +
// checkListArg a-then-b (the pinned order); dedupes a with dedupeFn's exact
// keep-first body, then keeps the elements WITHOUT a deepEqual match in b:
const differenceFn = (args) => {
  listArity('difference', args, 2); // `difference expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkListArg('difference', '', a); // a BEFORE b — pinned
  checkListArg('difference', '', b);
  const deduped = [];
  for (const el of a) {
    if (!deduped.some((kept) => deepEqual(kept, el))) deduped.push(el); // dedupeFn's keep-first body, verbatim
  }
  return deduped.filter((el) => !b.some((y) => deepEqual(el, y))); // NEW array
};
```

**Pinned value rows.** `(difference (quote (1 2 2 3)) (quote (2 3 4)))` → `(1)` · `(difference (quote (a b)) (quote (a b)))` → `()` · `(difference (quote ()) (quote (1)))` → `()` · `(difference (quote (1 2)) (quote ()))` → `(1 2)` · `(display (difference (quote (1 2 2 3)) (quote (2 3 4))))` prints `(1)`.

Table entries (appended after `'string-count': stringCountFn,`): `'union': unionFn,` · `'intersection': intersectionFn,` · `'difference': differenceFn,`

### v0.31.4 Exact-errors table (every v0.31 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('union')([1])` | `builtin: union expects 2 arguments, got 1` |
| builtin | `env.get('union')([1, [2], 3])` | `builtin: union expects 2 arguments, got 3` |
| builtin | `env.get('union')([5, [1]])` | `builtin: union expects a list, got 5` (`a` checked BEFORE `b` — the pinned order; the `b` check never runs) |
| builtin | `env.get('union')([[1], 5])` | `builtin: union expects a list, got 5` (`b` checked second — the same wording) |
| builtin | `env.get('union')([new Vector([1]), [2]])` | `builtin: union expects a list, got #(1)` (a Vector is not an Array — `format` renders `#(1)`; the `take`/`list-tail` precedent) |
| builtin | `env.get('union')([[1], new Vector([2])])` | `builtin: union expects a list, got #(1)` (`b` position — same rendering) |
| builtin | `env.get('intersection')([1])` | `builtin: intersection expects 2 arguments, got 1` |
| builtin | `env.get('intersection')([1, [2], 3])` | `builtin: intersection expects 2 arguments, got 3` |
| builtin | `env.get('intersection')([5, [1]])` | `builtin: intersection expects a list, got 5` (a-before-b — the pinned order) |
| builtin | `env.get('intersection')([[1], 5])` | `builtin: intersection expects a list, got 5` |
| builtin | `env.get('intersection')([new Vector([1]), [2]])` | `builtin: intersection expects a list, got #(1)` |
| builtin | `env.get('intersection')([[1], new Vector([2])])` | `builtin: intersection expects a list, got #(1)` |
| builtin | `env.get('difference')([1])` | `builtin: difference expects 2 arguments, got 1` |
| builtin | `env.get('difference')([1, [2], 3])` | `builtin: difference expects 2 arguments, got 3` |
| builtin | `env.get('difference')([5, [1]])` | `builtin: difference expects a list, got 5` (a-before-b — the pinned order) |
| builtin | `env.get('difference')([[1], 5])` | `builtin: difference expects a list, got 5` |
| builtin | `env.get('difference')([new Vector([1]), [2]])` | `builtin: difference expects a list, got #(1)` |
| builtin | `env.get('difference')([[1], new Vector([2])])` | `builtin: difference expects a list, got #(1)` |

(All v0.31 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(union 5 (quote ()))` or `(difference (quote (1)) 5)` reach the table entries and produce the same messages as the direct calls above. All three names inherit every message from the §v0.2 `listArity`/`checkListArg` pair with the name replaced — zero new wording; the check order (arity → a → b) means `(union 5 5)` reports `got 5` from `a`, never from `b`. The arity rows the tests pin are `1` and `3` args for all three names, per the v0.31 brief.)

### v0.31.5 `examples/v31.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). File content (pinned):

```
; v31.sxpr — v0.31 feature tour (SPEC.md §v0.31)
; Run: node bin/sxpr.js examples/v31.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (1 2 3 4)
; (a b)
; (a)
; (2 3)
; ()
; (1)
; ()
; (1 2)

(display (union (quote (1 2 2 3)) (quote (2 3 4))))
(display (union (quote ()) (quote (a b))))
(display (union (quote (a a a)) (quote ())))
(display (intersection (quote (1 2 2 3)) (quote (2 3 4))))
(display (intersection (quote (1 2)) (quote (3 4))))
(display (difference (quote (1 2 2 3)) (quote (2 3 4))))
(display (difference (quote (a b)) (quote (a b))))
(display (union (quote (1 2)) (quote (1 2))))
(define s (quote (1 2 3)))
```

Derivation notes: line 1 `(union (quote (1 2 2 3)) (quote (2 3 4)))` → concat `[1,2,2,3,2,3,4]` → keep-first → `(1 2 3 4)`; line 2 `(union (quote ()) (quote (a b)))` → `[a,b]` → `(a b)`; line 3 `(union (quote (a a a)) (quote ()))` → `[a,a,a]` → `(a)`; line 4 `(intersection (quote (1 2 2 3)) (quote (2 3 4)))` → dedupe `a` → `[1,2,3]` → keep matches in `b` → `(2 3)`; line 5 `(intersection (quote (1 2)) (quote (3 4)))` → `()`; line 6 `(difference (quote (1 2 2 3)) (quote (2 3 4)))` → dedupe `a` → `[1,2,3]` → keep non-matches → `(1)`; line 7 `(difference (quote (a b)) (quote (a b)))` → `()`; line 8 `(union (quote (1 2)) (quote (1 2)))` → `(1 2)` (idempotent); line 9 `(define s (quote (1 2 3)))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.31 brief was pre-grounded against the shipped code and this round ships with **zero corrections** (the v0.28 precedent): every pinned row above was re-derived against `src/builtins.js` — the five `union` rows, four `intersection` rows and four `difference` rows all reproduce exactly under `dedupeFn`'s keep-first body (line 873) and the exported `deepEqual` (line 165); the `checkListArg` a-then-b order is the brief's pinned order and matches the `string-split`/`string-replace`/`expt`/`gcd`/`lcm` first-arg-before-second precedent; and the pinned adversarial row `(union (quote (a)) (list "a"))` → `(a a)` holds because `deepEqual` returns `false` for a `Sym`/string pair (`a === b` fails and `b instanceof Sym` fails) even though `format` renders both as `a` — the same non-match `member?`/`remove`/`dedupe` already ship. The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#t`-vs-`#f`, §v0.26 `("ababab","b")` → `5`-vs-`3`) are unchanged and none of them touches v0.31.

### v0.31.6 v0.1–v0.30 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.30 precedent); `listArity`, `checkListArg`, `deepEqual` and `dedupeFn` are reused with their exact templates, not refactored.
- `test/setops.test.js`: created in v0.31 — the §v0.31.1–§v0.31.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.29 `test/tail.test.js` / §v0.30 `test/while.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/remove.test.js` (v0.21 `remove`/`dedupe`) / `test/listext.test.js` / `test/tail.test.js` / `test/while.test.js` / `test/stringcount.test.js` / `test/collectionempty.test.js`: `remove`, `dedupe`, `member`, `member?`, `append`, `flatten`, `partition`, `group-by`, `take-while`, `drop-while` byte-identical → pass; `listArity`/`checkListArg` gain three new callers, not a change (the §v0.30 `higherOrder`-gains-two-calls precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `union`, `intersection`, `difference` in sorted position (the §v0.12–§v0.30 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Vector` is imported from `../src/ast.js` directly (the §v0.29 `test/tail.test.js` import precedent) — no barrel change.

## v0.32 — memq, list-index, vector-index

**Scope.** v0.32 adds exactly three features — **`memq`** (a new `BUILTIN_TABLE` entry, 174 → 177: the `eq?`-matching sibling of §v0.12 `member` — `memberFn`'s exact shape (v0.12, line 681: `listArity('memq', args, 2)` → `checkListArg('memq', '', lst)`, `x` itself never type-checked) with the §v0.17.1 `assq` matching rule — the `eqValues` function at line 669 that `eqFn`/`assqFn` call, NOT `deepEqual` — in place of `member`'s `deepEqual` comparison, returning the first `eq?`-matching suffix), **`list-index`** (a new entry: the position-sibling of §v0.15 `find` — a new call of the existing §v0.15 `higherOrder` factory at line 538, returning the index of the first element where `f` returns non-false, else `#f`; index `0` renders as `0` because `0 !== false`) and **`vector-index`** (a new entry: the vector sibling of `list-index` — the `vectorRefFn` inline-arity shape at line 243 + `checkCallableB` at line 532 with `f` checked BEFORE `v` + `checkVectorArg` at line 197 + an `apply` loop over `v.items`) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.31 remain in force verbatim; this section extends §3.10 (builtin table: 174 → 177 entries); it adds no new value class, no new `format` case, no new error phase (every v0.32 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.31.

**Files touched by v0.32** (every other path in the tree stays byte-identical to v0.31):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (174 → 177: `'memq'`, `'list-index'`, `'vector-index'`); the 174 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.31 named-const precedent — `memqFn` (`listArity('memq', args, 2)` → `memq expects 2 arguments, got <n>` — the v0.2 helper at line 100, exact match; then `checkListArg('memq', '', lst)` → `memq expects a list, got <formatted>` — the v0.2 helper at line 112; **`x` itself is NEVER type-checked** — the `memberFn` precedent; the loop body replaces `memberFn`'s `deepEqual(lst[i], x)` with `eqValues(x, lst[i])` — the §v0.17.1 `eq?` function at line 669 that `eqFn`/`assqFn` use, the `assq` matching rule, NOT `deepEqual`, `x`-first per `assqFn`'s `eqValues(k, el[0])` spelling), `listIndexFn` (a new call of the existing §v0.15 `higherOrder` factory at line 538 — the same helper that produces `existsFn`/`allFn`/`findFn`/`countFn`/`takeWhileFn`/`dropWhileFn`; the factory supplies ALL THREE error messages verbatim with the name replaced — arity `list-index expects 2 arguments, got <n>`, callable `list-index expects a function, got <formatted>` (`checkCallableB` at line 532 — `f` checked BEFORE `lst`, the factory's pinned order), list `list-index expects a list, got <formatted>` — zero new wording; the body is `findFn`'s scan (line 555) with the index returned instead of the element: `for (let i = 0; i < lst.length; i++) { if (apply(f, [lst[i]]) !== false) return i; } return false;`), `vectorIndexFn` (inline arity `vector-index expects 2 arguments, got <n>` — the `vectorRefFn` line 243 inline-arity precedent, the vector family uses inline arity, not `listArity` — + `checkCallableB('vector-index', f)` (the §v0.14 helper at line 532, `f` checked BEFORE `v` — the `higherOrder`/`sort-by`/`compose`/`curry`/`apply` f-first precedent) + `checkVectorArg('vector-index', v)` (the §v0.10 helper at line 197 → `vector-index expects a vector, got <formatted>`) + `for (let i = 0; i < v.items.length; i++) { if (apply(f, [v.items[i]]) !== false) return i; } return false;`); **no import changes** — `SxprError`, `format`, `Closure`, `Vector` and `apply` are all already imported (lines 1–4; `apply` is `export function apply(fn, args, label = 'closure')` at `src/eval.js` line 906) and `eqValues`/`checkCallableB`/`checkVectorArg`/`listArity`/`checkListArg`/`higherOrder` are this module's own helpers |
| `test/memq.test.js` | create — the §v0.32.1 battery: value rows `((quote b)/(a b c b)` → `"(b c b)"` first-match suffix, `(quote z)/(a b c)` → `"#f"`, `(quote a)/(quote ())` → `"#f"`, `("a")/(a b)` → `"#f"` the string-vs-Sym row (a string is never `eq?` to a `Sym` — the `assq`/`assoc` cross-type distinction applied to member), `(1)/(1.5 1)` → `"(1)"`, `(1)/(1 2)` → `"(1 2)"`) + error rows (arity `1`/`3` → `memq expects 2 arguments, got <n>`; `(memq 5 5)` → `memq expects a list, got 5` — `x` never type-checked, the `lst` check is the only one; `(memq 5 (vector 1))` → `...got #(1)`) — all via direct + `runSource` (the §v0.31 `test/setops.test.js` shape; state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/index.test.js` | create — the §v0.32.2/§v0.32.3 battery: `list-index` value rows (`(number?, (a 1 2))` → `"1"`, `(number?, (1 2))` → `"0"` — index 0 renders as `0`, `0 !== false`, `(number?, (a b))` → `"#f"`, `(number?, (quote ()))` → `"#f"`, `(even?, (1 3 4 5))` → `"2"`) + error rows (arity `1`/`3` → `list-index expects 2 arguments, got <n>`; `(list-index 5 (quote (1)))` → `list-index expects a function, got 5` — `f` checked FIRST; `(list-index 5 5)` → `...expects a function, got 5` — the function error wins, never the list error; `(list-index number? 5)` → `...expects a list, got 5`; `(list-index number? (vector 1))` → `...got #(1)`) AND `vector-index` value rows (`(number?, (vector (quote a) 1))` → `"1"`, `(number?, (vector 1 2))` → `"0"`, `(number?, (vector (quote a)))` → `"#f"`, `(number?, (vector))` → `"#f"`, `(number?, (vector 1 (quote a) 2))` → `"0"`) + error rows (arity `1`/`3` → `vector-index expects 2 arguments, got <n>`; `(vector-index 5 (vector))` → `vector-index expects a function, got 5` — `f` checked first; `(vector-index 5 5)` → `...expects a function, got 5`; `(vector-index number? 5)` → `...expects a vector, got 5`; `(vector-index number? (quote (1)))` → `...got (1)` — a list is not a Vector) — all via direct + `runSource` |
| `examples/v32.sxpr` | create — the §v0.32.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.31 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.31 precedent) |

**Name-collision check (re-verified against the current 174-key table).** All three names — `memq`, `list-index`, `vector-index` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 174 keys (the §v0.26/§v0.30 method): the list family carries `member`/`member?`/`assq`/`assoc`/`find`/`count` (plus `filter`/`remove`/`dedupe`/`append`/`zip`/`flatten`/`partition`/`group-by`/`take`/`drop`/`take-right`/`drop-right`/`list-tail`/`take-while`/`drop-while`/`reverse`/`length`/`list-ref`/`cons`/`list`/`last`/`butlast`/`sort`/`sort-by`/`union`/`intersection`/`difference` and the rest of the table) with **no `memq`** and **no `list-index`** — the only `eq?`-matching list lookup shipped is `assq` (line 1583), which takes an assoc list, not a flat list; the vector family carries `vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?` (plus `vector`/`list->vector`) with **no `vector-index`**. This confirms the orchestrator's check of the 174-key table (the list family has member/member?/assq/assoc/find/count but no memq and no list-index; the vector family has vector?/vector-length/vector-ref/vector-set!/vector-copy/vector-fill!/vector->list/vector-empty? but no vector-index). The three new keys add no aliasing and change no existing lookup. Table count: 174 → 177.

**ALIAS CONVENTION.** v0.32 ships exactly three keys — `memq`, `list-index`, `vector-index` — with no alternate twins, following the §v0.23–§v0.31 single-key precedent (the codebase carries no mandatory alias rule — `str-upcase` and `string-upcase` coexist only because §v0.19 added the `string-` name alongside the shipped v0.2 `str-` entry, not as a rule). All three are plain lowercase keys, quoted in the table exactly as `'member': memberFn,` is spelled: `'memq': memqFn,` · `'list-index': listIndexFn,` · `'vector-index': vectorIndexFn,`. `memq` coexists with `member` the way `assq` coexists with `assoc` (v0.17) — a second lookup under a different matching rule, both entries byte-identical — and is **NOT** an alias of `member`: `member` matches via `deepEqual`, `memq` via `eqValues`, so the two differ on structural values (`(memq (quote (1)) (list (list 1)))` → `#f` where `(member (quote (1)) (list (list 1)))` → `((1))`). The brief's "assv in v0.25" citation is moot — no `assv` key exists anywhere in the repo (see the §v0.32.5 note). `list-index`/`vector-index` likewise coexist with `find`/`vector-ref` — the position-returning pair added beside the element-returning and index-taking operations, all existing entries byte-identical.

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.12 — the member entry (line 681) whose exact shape memqFn copies with the
//   name replaced — listArity 2, checkListArg on lst (x NEVER checked), the
//   slice-on-first-match loop; memqFn swaps the comparison deepEqual → eqValues
//   (the §v0.17.1 assq rule) and keeps everything else byte-identical:
const memberFn = (args) => {
  listArity('member', args, 2); // `member expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('member', '', lst); // `member expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i); // first equal? match — the §v0.12 member? matching rule
  }
  return false; // absent (or empty list) → #f
};

// v0.17 — the eq? rules (line 669 — the §v0.17.1 table; called by eqFn and
//   assqFn; memqFn's comparison is THIS function, x-first per assqFn's
//   `eqValues(k, el[0])` spelling — NOT deepEqual (the assq/assoc distinction
//   applied to member: a string is never eq? to a Sym, 1 is never eq? to 1.5):
function eqValues(a, b) {
  if (typeof a === 'number' || typeof a === 'string' || typeof a === 'boolean') {
    return typeof b === typeof a && a === b; // primitives match only within their own type — cross-type → false
  }
  if (a instanceof Sym) return b instanceof Sym && a.name === b.name; // value-identified by name (the parser/assoc/deepEqual rule)
  return a === b; // Array/HashMap/Vector/Closure/Macro/Fiber/Watcher/builtin — reference identity; cross-type pairs → false
}

// v0.14 — the builtin-phase callable check (line 532 — the exact v0.11 handler-push!
//   contract; NOT checkFunction — that helper's `expects a function as its first
//   argument` shape belongs to map/filter/fold). higherOrder calls it with
//   'list-index'; vectorIndexFn calls it directly with 'vector-index' — the name
//   replaced, the wording `a function` verbatim, f checked BEFORE the container:
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

// v0.15 — the higher-order factory (line 538 — the same helper that produces
//   existsFn/allFn/findFn/countFn/takeWhileFn/dropWhileFn; listIndexFn is a NEW
//   CALL of it — the body is quoted verbatim — higherOrder('list-index', …)
//   composes `builtin: list-index expects 2 arguments, got <n>`, `list-index
//   expects a function, got <formatted>` and `list-index expects a list, got
//   <formatted>` — all three byte-identical to exists?'s, with the name replaced;
//   existsFn/allFn/findFn/countFn/takeWhileFn/dropWhileFn stay byte-identical):
function higherOrder(name, fn) { // arity → f → lst → operation (the takeDrop factory shape)
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    checkCallableB(name, f); // f checked BEFORE lst — pinned
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    return fn(f, lst);
  };
}

// v0.15 — the find entry (line 555) whose scan listIndexFn/vectorIndexFn reuse
//   with the INDEX returned instead of the element (the === false truthiness from
//   allFn/existsFn — JS false is the only falsy value, so index 0 is truthy and
//   renders as `0`):
const findFn = higherOrder('find', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) !== false) return x; } // the FIRST satisfying element, by identity
  return false; // none → #f
});

// v0.10 — the vector type-check helper (line 197 — used by vector-ref/vector-set!/
//   vector-length/vector->list/vector-copy/vector-fill!/vector-empty?):
//   checkVectorArg('vector-index', v) composes `builtin: vector-index expects a
//   vector, got <format(v)>` — a list arg renders `(1)` via format:
function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }

// v0.10 — the vector family's inline arity (vectorRefFn, line 243 — the vector
//   family uses inline arity, not listArity/strArity; vectorIndexFn copies this
//   wording with the name replaced — `vector-index expects 2 arguments, got <n>`):
const vectorRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-ref expects 2 arguments, got ${args.length}`);
```

### v0.32.1 `memq` — eq?-based member (src/builtins.js)

`(memq x lst)` — exactly two arguments (else `builtin: memq expects 2 arguments, got <n>` — `listArity`'s wording (v0.2, line 100) with the name replaced, byte-identical to `member`/`assq`/`remove`'s); then `lst` must be a list (else `builtin: memq expects a list, got <formatted value>` — `checkListArg`'s wording (v0.2, line 112) with the name replaced; **`x` itself is NEVER type-checked** — the `memberFn` precedent, so `(memq 5 5)` reports `got 5` from the `lst` check and `(memq 5 (vector 1))` reports `got #(1)` via `format`). The loop is `memberFn`'s exact shape (v0.12, line 681) with the comparison replaced: `if (eqValues(x, lst[i])) return lst.slice(i)` — `eqValues` is the §v0.17.1 `eq?` function at line 669 that `eqFn` and `assqFn` call (the `assq` matching rule, NOT `deepEqual`): primitives match only within their own type, `Sym`s match by name, everything else by reference identity; the `x`-first call order follows `assqFn`'s `eqValues(k, el[0])` spelling. Returns the first `eq?`-matching suffix; `#f` when absent or the list is empty. Unlike `assv`-style aliasing the brief cites (see the §v0.32.5 note), this is NOT an alias of `member` — `member` uses `deepEqual`, so the two differ on structural values: `(memq (quote (1)) (list (list 1)))` → `#f` (two distinct array references) where `(member (quote (1)) (list (list 1)))` → `((1))`.

**Reference implementation (appended to `BUILTIN_TABLE` after `'difference': differenceFn,`; the §v0.20–§v0.31 named-const precedent — existing entries byte-identical):**

```js
// v0.32 — eq?-based member (the §v0.12 member sibling with the §v0.17.1 assq
// matching rule). memberFn's exact shape (v0.12, line 681) — listArity('memq',
// args, 2) + checkListArg('memq','',lst) (x itself is NEVER type-checked — the
// memberFn precedent) — with the loop's `deepEqual(lst[i], x)` replaced by
// `eqValues(x, lst[i])` (the §v0.17.1 eq? function at line 669 that eqFn/assqFn
// call — the assq rule, NOT deepEqual):
const memqFn = (args) => {
  listArity('memq', args, 2); // `memq expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('memq', '', lst); // `memq expects a list, got <format(lst)>` — the v0.2 helper, member's wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (eqValues(x, lst[i])) return lst.slice(i); // eq? rules (§v0.17.1) — the assq matching rule, NOT deepEqual (the member difference)
  }
  return false; // absent (or empty list) → #f
};
```

**Pinned value rows.** `(memq (quote b) (quote (a b c b)))` → `(b c b)` (`eqValues(Sym b, Sym a)` false; `eqValues(Sym b, Sym b)` true at index 1 → `slice(1)` — the first-match suffix) · `(memq (quote z) (quote (a b c)))` → `#f` (absent) · `(memq (quote a) (quote ()))` → `#f` (empty list — the loop never runs) · `(memq "a" (quote (a b)))` → `#f` (a string is never `eq?` to a `Sym` — `eqValues("a", Sym("a"))` fails the `typeof b === typeof a` branch; the `assq`/`assoc` cross-type distinction applied to member) · `(memq 1 (quote (1.5 1)))` → `(1)` (`1 === 1.5` is false — numbers match only by value; the match at index 1 → `slice(1)`) · `(memq 1 (quote (1 2)))` → `(1 2)` (match at index 0 → `slice(0)`) · `(display (memq (quote b) (quote (a b c b))))` prints `(b c b)`.

### v0.32.2 `list-index` — first true position (src/builtins.js)

`(list-index f lst)` — exactly two arguments (else `builtin: list-index expects 2 arguments, got <n>` — the §v0.15 `higherOrder` arity wording at line 538, byte-identical to `exists?`/`all?`/`count`/`take-while`'s); then `f` must be callable (else `builtin: list-index expects a function, got <formatted value>` — `checkCallableB` at line 532, the v0.11 `handler-push!` contract wording with the name replaced; `f` is checked **BEFORE** `lst` — the factory's pinned order, so `(list-index 5 5)` reports the function error, never the list error); then `lst` must be a list (else `builtin: list-index expects a list, got <formatted value>` — a `Vector` arg reports `got #(1)` via `format`, a number `got 5`). The body is `findFn`'s scan (v0.15, line 555) with the **index** returned instead of the element: `for (let i = 0; i < lst.length; i++) { if (apply(f, [lst[i]]) !== false) return i; } return false;` — `f` applied via the §v0.2.7 `apply` path (`apply(f, [x])` — the same call `existsFn`/`allFn`/`findFn`/`countFn` make), truthiness the dialect's `=== false` convention (`allFn`/`existsFn`/`findFn`'s comparison — JS `false` is the only falsy value, so index `0` is truthy and `format` renders it as `0`), `f`'s errors propagate unchanged (the v0.20 `apply`/`hash-update!` precedent). Returns the index of the first element where `f` returns non-false, else `#f`. The position-sibling of `find` — `find` returns the element, `list-index` returns its position.

**Reference implementation (appended after `'memq': memqFn,`; a new call of the existing §v0.15 factory — the §v0.30 `takeWhileFn`/`dropWhileFn` precedent):**

```js
// v0.32 — list-index (the position-sibling of §v0.15 find). A NEW call of the
// existing §v0.15 higherOrder factory (line 538 — the same helper that produces
// existsFn/allFn/findFn/countFn/takeWhileFn/dropWhileFn): the factory supplies
// all three error messages verbatim with the name replaced — arity, callable
// (checkCallableB line 532, f checked BEFORE lst) and list — zero new wording.
// findFn's scan (line 555) with the index returned instead of the element:
const listIndexFn = higherOrder('list-index', (f, lst) => {
  for (let i = 0; i < lst.length; i++) {
    if (apply(f, [lst[i]]) !== false) return i; // the FIRST index where f returns non-false — find's scan, index instead of element
  }
  return false; // none → #f; index 0 renders as `0` (0 !== false)
});
```

**Pinned value rows.** `(list-index number? (quote (a 1 2)))` → `1` (`apply(number?, [Sym a])` false, `apply(number?, [1])` true at index 1) · `(list-index number? (quote (1 2)))` → `0` (index 0 renders as `0` — `0` is NOT `false` in the `=== false` convention) · `(list-index number? (quote (a b)))` → `#f` (no match) · `(list-index number? (quote ()))` → `#f` (empty list — the loop never runs) · `(list-index even? (quote (1 3 4 5)))` → `2` (`even?` false on 1 and 3, true on 4) · `(display (list-index number? (quote (a 1 2))))` prints `1`.

### v0.32.3 `vector-index` — first true position in a vector (src/builtins.js)

`(vector-index f v)` — exactly two arguments (else `builtin: vector-index expects 2 arguments, got <n>` — the **inline** arity of the vector family, `vectorRefFn`'s wording at line 243 with the name replaced; the vector family uses inline arity, not `listArity` — the `vector-ref`/`vector-set!`/`vector-length`/`vector-copy`/`vector-fill!`/`vector-empty?` precedent); then `f` must be callable (else `builtin: vector-index expects a function, got <formatted value>` — `checkCallableB` at line 532 with the name replaced; **`f` checked BEFORE `v`** — the `higherOrder`/`sort-by`/`compose`/`curry`/`apply` f-first precedent, so `(vector-index 5 5)` reports the function error, never the vector error); then `v` must be a `Vector` (else `builtin: vector-index expects a vector, got <formatted value>` — `checkVectorArg` at line 197 with the name replaced; a list arg reports `got (1)` via `format` — a list is not a `Vector`). The body is `listIndexFn`'s scan over `v.items`: `for (let i = 0; i < v.items.length; i++) { if (apply(f, [v.items[i]]) !== false) return i; } return false;` — `f` applied via the §v0.2.7 `apply` path, the `=== false` convention, `f`'s errors propagate. Returns the index of the first item where `f` returns non-false, else `#f`; index `0` renders as `0`. The vector sibling of `list-index` — the `vectorRefFn` inline-arity shape with the `higherOrder` check order (f before container).

**Reference implementation (appended after `'list-index': listIndexFn,`):**

```js
// v0.32 — vector-index (the vector sibling of list-index). The vector family's
// inline-arity shape — vectorRefFn's wording (line 243) with the name replaced:
// `vector-index expects 2 arguments, got <n>` — then checkCallableB('vector-index',
// f) (the §v0.14 helper at line 532, f checked BEFORE v — the higherOrder f-first
// precedent), then checkVectorArg('vector-index', v) (the §v0.10 helper at line
// 197), then listIndexFn's scan over v.items via the §v0.2.7 apply path:
const vectorIndexFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-index expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [f, v] = args;
  checkCallableB('vector-index', f); // f BEFORE v — the higherOrder precedent (line 532); `vector-index expects a function, got <format(f)>`
  checkVectorArg('vector-index', v); // `vector-index expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced
  for (let i = 0; i < v.items.length; i++) {
    if (apply(f, [v.items[i]]) !== false) return i; // first true index — the === false convention (allFn's comparison); 0 renders as `0`
  }
  return false; // none → #f
};
```

**Pinned value rows.** `(vector-index number? (vector (quote a) 1))` → `1` (`apply(number?, [Sym a])` false, `apply(number?, [1])` true at index 1) · `(vector-index number? (vector 1 2))` → `0` (index 0 renders as `0`) · `(vector-index number? (vector (quote a)))` → `#f` · `(vector-index number? (vector))` → `#f` (empty vector — the loop never runs) · `(vector-index number? (vector 1 (quote a) 2))` → `0` (first item true) · `(display (vector-index number? (vector (quote a) 1)))` prints `1`.

Table entries (appended after `'difference': differenceFn,`): `'memq': memqFn,` · `'list-index': listIndexFn,` · `'vector-index': vectorIndexFn,`

### v0.32.4 Exact-errors table (every v0.32 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('memq')([new Sym('b')])` | `builtin: memq expects 2 arguments, got 1` |
| builtin | `env.get('memq')([new Sym('b'), [1], 5])` | `builtin: memq expects 2 arguments, got 3` |
| builtin | `env.get('memq')([5, 5])` | `builtin: memq expects a list, got 5` (`x` is NEVER type-checked — the `memberFn` precedent; `lst` is the only checked arg) |
| builtin | `env.get('memq')([5, new Vector([1])])` | `builtin: memq expects a list, got #(1)` (a Vector is not an Array — `format` renders `#(1)`) |
| builtin | `env.get('list-index')([env.get('number?')])` | `builtin: list-index expects 2 arguments, got 1` |
| builtin | `env.get('list-index')([env.get('number?'), [1], 5])` | `builtin: list-index expects 2 arguments, got 3` |
| builtin | `env.get('list-index')([5, [1]])` | `builtin: list-index expects a function, got 5` (`f` checked BEFORE `lst` — the factory's pinned order; the list check never runs) |
| builtin | `env.get('list-index')([5, 5])` | `builtin: list-index expects a function, got 5` (both args bad — `f`'s error wins; the `checkCallableB` wording is `a function`, never `a callable`) |
| builtin | `env.get('list-index')([env.get('number?'), 5])` | `builtin: list-index expects a list, got 5` |
| builtin | `env.get('list-index')([env.get('number?'), new Vector([1])])` | `builtin: list-index expects a list, got #(1)` (a Vector is not an Array — `format` renders `#(1)`; the `take`/`list-tail` precedent) |
| builtin | `env.get('vector-index')([env.get('number?')])` | `builtin: vector-index expects 2 arguments, got 1` |
| builtin | `env.get('vector-index')([env.get('number?'), new Vector([1]), 5])` | `builtin: vector-index expects 2 arguments, got 3` |
| builtin | `env.get('vector-index')([5, new Vector()])` | `builtin: vector-index expects a function, got 5` (`f` checked BEFORE `v` — the `higherOrder` precedent; the vector check never runs) |
| builtin | `env.get('vector-index')([5, 5])` | `builtin: vector-index expects a function, got 5` (both args bad — `f`'s error wins) |
| builtin | `env.get('vector-index')([env.get('number?'), 5])` | `builtin: vector-index expects a vector, got 5` |
| builtin | `env.get('vector-index')([env.get('number?'), [1]])` | `builtin: vector-index expects a vector, got (1)` (a list is not a Vector — `format` renders `(1)`) |

(All v0.32 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(memq 5 5)`, `(list-index 5 5)` or `(vector-index number? 5)` reach the table entries and produce the same messages as the direct calls above. `memq` inherits both messages from the §v0.2 `listArity`/`checkListArg` pair with the name replaced — `x` itself is never checked, the `memberFn` precedent; `list-index` inherits all three from the §v0.15 `higherOrder` factory with the name replaced — the check order (arity → f → lst) means `(list-index 5 5)` reports the function error, not the list error; `vector-index` composes the vector family's inline arity (the `vectorRefFn` line 243 shape) + `checkCallableB` (f before v) + `checkVectorArg` — zero new wording anywhere. The arity rows the tests pin are `1` and `3` args for all three names, per the v0.32 brief.)

### v0.32.5 `examples/v32.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.32 brief — do not alter it. File content (pinned):

```
; v32.sxpr — v0.32 feature tour (SPEC.md §v0.32)
; Run: node bin/sxpr.js examples/v32.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (b c b)
; #f
; #f
; 1
; 0
; #f
; 1
; 0

(display (memq (quote b) (quote (a b c b))))
(display (memq (quote z) (quote (a b c))))
(display (memq "a" (quote (a b))))
(display (list-index number? (quote (a 1 2))))
(display (list-index number? (quote (1 2))))
(display (list-index number? (quote (a b))))
(display (vector-index number? (vector (quote a) 1)))
(display (vector-index number? (vector 1 2)))
(define xs (quote (a b c)))
```

Derivation notes: line 1 `(memq (quote b) (quote (a b c b)))` → `eqValues(Sym b, Sym a)` false, `eqValues(Sym b, Sym b)` true at index 1 → `slice(1)` → `(b c b)`; line 2 `(memq (quote z) (quote (a b c)))` → no match → `false` → `#f`; line 3 `(memq "a" (quote (a b)))` → `eqValues("a", Sym("a"))` false (cross-type) and `eqValues("a", Sym("b"))` false → `#f`; line 4 `(list-index number? (quote (a 1 2)))` → `apply(number?, [Sym a])` false, `apply(number?, [1])` true → `1`; line 5 `(list-index number? (quote (1 2)))` → first element true → `0` (renders as `0` — `0 !== false`); line 6 `(list-index number? (quote (a b)))` → `#f`; line 7 `(vector-index number? (vector (quote a) 1))` → `apply(number?, [Sym a])` false, `apply(number?, [1])` true → `1`; line 8 `(vector-index number? (vector 1 2))` → `0`; line 9 `(define xs (quote (a b c)))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.32 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`: the six `memq` rows reproduce under `memberFn`'s shape (line 681) with `eqValues` (line 669) in place of `deepEqual`; the five `list-index` rows reproduce under the §v0.15 `higherOrder` factory (line 538) + the §v0.2.7 `apply` path; the five `vector-index` rows reproduce under the `vectorRefFn` inline-arity shape (line 243) + `checkCallableB` (line 532) + `checkVectorArg` (line 197); and the 8-line stdout matches the brief's pinned block exactly. One citation slip, documented per the standing lesson: the brief cites "assv in v0.25" as an alias precedent for `memq`, but no `assv` key exists anywhere in the repo (the v0.25 round shipped `pair?`/`butlast`/`string-pad`; the table carries `assoc` and `assq` but never `assv`) — the comparison is moot, and `memq` stands as a genuine new entry, not an alias of `member` (the two differ on structural values: `(memq (quote (1)) (list (list 1)))` → `#f` vs `(member (quote (1)) (list (list 1)))` → `((1))`). The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`) are unchanged and none of them touches v0.32.

### v0.32.6 v0.1–v0.31 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.31 precedent); `listArity`, `checkListArg`, `higherOrder`, `checkCallableB`, `checkVectorArg`, `eqValues` and the `apply` import are reused with their exact templates, not refactored.
- `test/memq.test.js` / `test/index.test.js`: created in v0.32 — the §v0.32.1–§v0.32.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.31 `test/setops.test.js` / §v0.30 `test/while.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/eq.test.js` / `test/assoc.test.js` / `test/higher.test.js` / `test/vector.test.js` / `test/vext.test.js` / `test/setops.test.js`: `eqValues`, `eqFn`, `assqFn`, `memberFn`, the `higherOrder` family (`exists?`/`all?`/`find`/`count`/`take-while`/`drop-while`) and the vector family are byte-identical → pass; `eqValues`/`checkCallableB`/`checkVectorArg`/`higherOrder`/`listArity`/`checkListArg` each gain new callers, not a change (the §v0.30 `higherOrder`-gains-two-calls / §v0.31 `listArity`-gains-three-callers precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `memq`, `list-index`, `vector-index` in sorted position (the §v0.12–§v0.31 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Vector` is imported from `../src/ast.js` directly (the §v0.29 `test/tail.test.js` import precedent) — no barrel change.

## v0.33 — string-contains?, vector-map, vector-for-each

**Scope.** v0.33 adds exactly three features — **`string-contains?`** (a new `BUILTIN_TABLE` entry, 177 → 180: the contains sibling of §v0.27 `string-starts-with?`/`string-ends-with?` — a pure new call of the §v0.13 `strCompare` factory at line 177, `const stringContainsQFn = strCompare('string-contains?', (a, b) => a.includes(b));` — the factory supplies BOTH error messages verbatim with the name replaced: arity `string-contains? expects 2 arguments, got <n>` and two-string `string-contains? expects two strings, got <formatted>` (the factory reports `a` when `a` is not a string, else `b`) — the named form of the `(not (eq? -1 (string-indexof s sub)))` idiom), **`vector-map`** (a new entry: the vector sibling of §v0.1 `map` — the vector family's inline-arity template (the `vectorRefFn` line 243 / `vectorIndexFn` line 1347 wording with the name replaced) + `checkCallableB('vector-map', f)` at line 532 with `f` checked BEFORE `v` (the v0.32 `vector-index` precedent) + `checkVectorArg('vector-map', v)` at line 197 + the v0.32 `v.items === undefined` guard (the §v0.32.3 precedent — `new Vector()` with no argument leaves `items` undefined; the `Vector` constructor at `src/ast.js` line 64 takes no default and stays byte-identical) + `return new Vector(items.map((x) => apply(f, [x])))` — `vectorCopyFn`'s new-`Vector` construction at line 885 with the items mapped through the §v0.2.7 `apply` path `mapFn` (line 1454) and `vectorIndexFn` use), and **`vector-for-each`** (a new entry: the vector sibling of the table's inline `for-each` lambda at line 1554 — the same inline arity + `checkCallableB` (f first) + `checkVectorArg` + `v.items === undefined` guard, then `for (const x of items) { apply(f, [x]); } // f's return values discarded; errors propagate` and `return false` — the inline for-each lambda's loop body (line 1562) and return (line 1564) with the checks replaced by the vector family's stack) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.32 remain in force verbatim; this section extends §3.10 (builtin table: 177 → 180 entries); it adds no new value class, no new `format` case, no new error phase (every v0.33 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.32.

**Files touched by v0.33** (every other path in the tree stays byte-identical to v0.32):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (177 → 180: `'string-contains?'`, `'vector-map'`, `'vector-for-each'`); the 177 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.32 named-const precedent — `stringContainsQFn` (a new call of the §v0.13 `strCompare` factory at line 177 — the helper behind `stringStartsWithFn`/`stringEndsWithFn` — `strCompare('string-contains?', (a, b) => a.includes(b))`; the factory supplies both messages verbatim with the name replaced), `vectorMapFn` (inline arity `vector-map expects 2 arguments, got <n>` — the vector family's inline-arity template, `vectorRefFn` line 243 / `vectorIndexFn` line 1347 wording with the name replaced — + `checkCallableB('vector-map', f)` (the §v0.14 helper at line 532, `f` checked BEFORE `v` — the v0.32 `vector-index` f-first precedent) + `checkVectorArg('vector-map', v)` (the §v0.10 helper at line 197) + the v0.32 `v.items === undefined` guard + `return new Vector(items.map((x) => apply(f, [x])))` — `vectorCopyFn`'s new-`Vector` construction at line 885 with the items mapped through the §v0.2.7 `apply` path `mapFn` uses at line 1454; f's errors propagate), `vectorForEachFn` (the same checks — inline arity `vector-for-each expects 2 arguments, got <n>` + `checkCallableB('vector-for-each', f)` (f first) + `checkVectorArg('vector-for-each', v)` + the `v.items === undefined` guard — then `for (const x of items) { apply(f, [x]); }` (f's return values discarded; errors propagate — the inline for-each lambda's body at line 1562) and `return false` (the inline for-each lambda's return at table line 1564)); **no import changes** — `SxprError`, `format`, `Closure`, `Vector` and `apply` are all already imported (lines 1–4) and `strCompare`/`checkCallableB`/`checkVectorArg` are this module's own helpers |
| `test/contains.test.js` | create — the §v0.33.1 battery: value rows `("banana","nan")` → `#t`, `("banana","xyz")` → `#f`, `("","")` → `#t` (JS `"".includes("")` is true — pinned), `("a","")` → `#t`, `("","a")` → `#f`, `("HELLO","hello")` → `#f` (case-sensitive), `("HELLO","HELLO")` → `#t`, `("a","a")` → `#t`) + error rows (`(string-contains? 5 "a")` → `string-contains? expects two strings, got 5` — a not a string, reports a; `(string-contains? "a" 5)` → `...got 5` — a is a string, reports b; `(string-contains? (vector 1) "a")` → `...got #(1)`; arity `1`/`3` → `string-contains? expects 2 arguments, got <n>`; arity `0` → `...got 0`) — all via direct + `runSource` (the §v0.32 `test/index.test.js` shape; state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/vectormap.test.js` | create — the §v0.33.2/§v0.33.3 battery: `vector-map` value rows (`(abs, (vector -1 -2))` → `"#(1 2)"`, `(abs, (vector))` → `"#()"`, `(str, (vector 1 (quote a)))` → `"#(1 a)"` — `str 1` → `"1"` and `str (quote a)` → `"a"`, both rendered RAW by `format` (ast.js line 71 returns strings verbatim; line 80 joins the rendered items with spaces inside `#(...)`), `(number?, (vector 1 (quote a)))` → `"#(#t #f)"`) + error rows (arity `0`/`1`/`3` → `vector-map expects 2 arguments, got <n>`; `(vector-map 5 (vector 1))` → `vector-map expects a function, got 5` — f checked first; `(vector-map 5 5)` → `...expects a function, got 5` — the function error wins; `(vector-map abs 5)` → `...expects a vector, got 5`; `(vector-map abs (quote (1)))` → `...got (1)` — a list is not a Vector) AND `vector-for-each` value rows (`(number?, (vector 1 2))` → `#f`, `(number?, (vector))` → `#f`, plus a display-capturing `runSource` row — `(display (vector-for-each display (vector 1 2)))` → `"1\n2\n#f\n"` — proving f runs on every element and f's returns are discarded while the builtin's own `#f` is what the outer display prints) + error rows (arity `0`/`1`/`3` → `vector-for-each expects 2 arguments, got <n>`; `(vector-for-each 5 (vector))` → `vector-for-each expects a function, got 5`; `(vector-for-each 5 5)` → `...expects a function, got 5`; `(vector-for-each number? 5)` → `...expects a vector, got 5`; `(vector-for-each number? (quote (1)))` → `...got (1)`) — all via direct + `runSource` |
| `examples/v33.sxpr` | create — the §v0.33.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.32 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.32 precedent) |

**Name-collision check (re-verified against the current 177-key table).** All three names — `string-contains?`, `vector-map`, `vector-for-each` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 177 keys (the §v0.26/§v0.30 method): the string family carries `string=?`/`string<?`/`string>?`/`string<=?`/`string>=?`/`string-reverse`/`string-trim`/`string-split`/`string-join`/`string-indexof`/`string-replace`/`string-upcase`/`string-downcase`/`string-lastindexof`/`string-starts-with?`/`string-ends-with?`/`string->list`/`string-empty?`/`string-count`/`string->number` (plus the v0.2 `str`/`strlen`/`str-append`/`str-ref`/`str-substr`/`str-upcase`/`str-downcase` and v0.23 `str-repeat` set) with **no `string-contains?`**; the vector family carries `vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index` (plus `list->vector`) with **no `vector-map`** and **no `vector-for-each`** — the table's only for-each entry is the inline `'for-each'` lambda at line 1554, which takes a list, not a vector. This confirms the orchestrator's check of the 177-key table (the string family has string-starts-with?/string-ends-with?/string-empty?/string-indexof/string-lastindexof/string-count etc. but no string-contains?; the vector family has vector/vector?/vector-length/vector-ref/vector-set!/vector-copy/vector-fill!/vector->list/vector-empty?/vector-index but no vector-map and no vector-for-each). The three new keys add no aliasing and change no existing lookup. Table count: 177 → 180.

**ALIAS CONVENTION.** v0.33 ships exactly three keys — `string-contains?`, `vector-map`, `vector-for-each` — with no alternate twins, following the §v0.23–§v0.32 single-key precedent (the codebase carries no mandatory alias rule). All three are plain lowercase keys, quoted in the table exactly as `'vector-index': vectorIndexFn,` is spelled: `'string-contains?': stringContainsQFn,` · `'vector-map': vectorMapFn,` · `'vector-for-each': vectorForEachFn,`. `string-contains?` is **NOT** an alias of `string-indexof` — `string-indexof` returns the position (`-1` when absent), `string-contains?` is the boolean predicate from the §v0.13 `strCompare` family (the named form of the `(not (eq? -1 (string-indexof s sub)))` idiom, the §v0.28 `string-empty?` naming precedent applied to containment), and it coexists with `string-starts-with?`/`string-ends-with?` as the family's third positional predicate, all existing entries byte-identical. `vector-for-each` is likewise **NOT** an alias of the inline `'for-each'` lambda (line 1554) — that entry takes a list; `vector-for-each` takes a `Vector` and is a new named const that copies the lambda's loop body and `return false`, not a refactor of it (the §v0.32 `vector-index`-beside-`list-index` coexistence precedent).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.13 — the two-string comparison factory (line 177 — the same helper behind
//   string=?/string<?/string>?/string<=?/string>=? and the v0.27
//   string-starts-with?/string-ends-with? entries). A NEW call of it —
//   strCompare('string-contains?', (a, b) => a.includes(b)) — composes `builtin:
//   string-contains? expects 2 arguments, got <n>` and `builtin: string-contains?
//   expects two strings, got <formatted>` (reports a when a is not a string, else
//   b) — both byte-identical to string-starts-with?'s, with the name replaced;
//   stringStartsWithFn/stringEndsWithFn and the four comparator entries stay
//   byte-identical:
function strCompare(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [a, b] = args;
    if (typeof a !== 'string' || typeof b !== 'string') {
      throw new SxprError('builtin', `${name} expects two strings, got ${format(typeof a === 'string' ? b : a)}`);
    }
    return fn(a, b);
  };
}

// v0.10 — the vector type-check helper (line 197 — used by vector-ref/vector-set!/
//   vector-length/vector->list/vector-copy/vector-fill!/vector-empty?/vector-index;
//   checkVectorArg('vector-map', v) and checkVectorArg('vector-for-each', v)
//   compose `builtin: vector-map expects a vector, got <format(v)>` and
//   `builtin: vector-for-each expects a vector, got <format(v)>` — a list arg
//   renders `(1)` via format):
function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }

// v0.14 — the builtin-phase callable check (line 532 — the exact v0.11 handler-push!
//   contract; NOT checkFunction — that helper's `expects a function as its first
//   argument` shape belongs to map/filter/fold). vectorMapFn/vectorForEachFn call
//   it with 'vector-map'/'vector-for-each' — the name replaced, the wording
//   `a function` verbatim, f checked BEFORE the collection (the v0.32 vector-index
//   precedent):
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

// v0.10 — the vector family's inline arity (vectorRefFn, line 243 — the vector
//   family uses inline arity, not listArity/strArity; vectorMapFn/vectorForEachFn
//   copy this wording with the name replaced — `vector-map expects 2 arguments,
//   got <n>` / `vector-for-each expects 2 arguments, got <n>`):
const vectorRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-ref expects 2 arguments, got ${args.length}`);

// v0.32 — vectorIndexFn (line 1346) — the newest full instance of the check stack
//   vectorMapFn/vectorForEachFn copy (inline arity → checkCallableB f-first →
//   checkVectorArg → the v.items === undefined guard); stays byte-identical:
const vectorIndexFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-index expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [f, v] = args;
  checkCallableB('vector-index', f); // f BEFORE v — the higherOrder precedent (line 532); `vector-index expects a function, got <format(f)>`
  checkVectorArg('vector-index', v); // `vector-index expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 empty-vector row must return #f, not crash (the ast.js constructor takes no default and stays byte-identical to v0.31)
  for (let i = 0; i < items.length; i++) {
    if (apply(f, [items[i]]) !== false) return i; // first true index — the === false convention (allFn's comparison); 0 renders as `0`
  }
  return false; // none → #f
};

// v0.21 — vectorCopyFn (line 881) — the new-Vector construction vectorMapFn reuses
//   at line 885 with the items mapped through apply:
const vectorCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-copy expects 1 argument, got ${args.length}`); // the vector family's 1-arg arity template — vector-length's wording with the name replaced
  const [v] = args;
  checkVectorArg('vector-copy', v); // `vector-copy expects a vector, got <format(v)>` — the vector family's type-check wording, name replaced
  return new Vector(v.items.slice()); // shallow: NEW Vector, same item references (the list-copy/hash-copy precedent)
};

// v0.1 — mapFn's apply path (table entry at line 1450) — `args[1].map((x) =>
//   apply(args[0], [x]))`; vectorMapFn's body is `items.map((x) => apply(f, [x]))`
//   — the same per-element apply call map/filter/fold make (the §v0.2.7 apply path
//   vectorIndexFn also uses):
  map: (args) => {
    listArity('map', args, 2);
    checkFunction('map', args[0]);
    checkListArg('map', 'second', args[1]);
    return args[1].map((x) => apply(args[0], [x]));
  },

// v0.1 (table line 1554) — the inline for-each lambda whose loop body and return
//   vectorForEachFn copies with the checks replaced by the vector family's stack
//   (the lambda itself stays byte-identical — vector-for-each is a new named const,
//   not a refactor):
  'for-each': (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `for-each expects 2 arguments, got ${args.length}`);
  const [f, lst] = args;
  if (!(typeof f === 'function' || f instanceof Closure)) {
    throw new SxprError('builtin', `for-each expects a function, got ${format(f)}`);
  }
  if (!Array.isArray(lst)) throw new SxprError('builtin', `for-each expects a list, got ${format(lst)}`);
  for (const x of lst) {
    apply(f, [x]); // f's return values are discarded; errors propagate
  }
  return false;
},
```

### v0.33.1 `string-contains?` — substring predicate (src/builtins.js)

`(string-contains? s sub)` — exactly two arguments (else `builtin: string-contains? expects 2 arguments, got <n>` — the §v0.13 `strCompare` factory's arity wording at line 179, byte-identical to `string=?`/`string-starts-with?`/`string-ends-with?`'s); then both args must be strings (else `builtin: string-contains? expects two strings, got <formatted value>` — the factory's two-string wording at line 182 with the name replaced; **the factory reports `a` when `a` is not a string, else `b`** — so `(string-contains? 5 "a")` reports `got 5` from `a`, `(string-contains? "a" 5)` reports `got 5` from `b`, and `(string-contains? (vector 1) "a")` reports `got #(1)` via `format`). The body is `a.includes(b)` — JS `String.prototype.includes`, case-sensitive. The contains sibling of §v0.27 `string-starts-with?`/`string-ends-with?` — the named form of the `(not (eq? -1 (string-indexof s sub)))` idiom (the §v0.28 `string-empty?` naming precedent — the named form of `(string=? s "")` — applied to containment).

**Reference implementation (a new module const appended after `vectorIndexFn` at line 1356; the §v0.20–§v0.32 named-const precedent — existing entries byte-identical):**

```js
// v0.33 — substring predicate (the §v0.27 string-starts-with?/string-ends-with?
// contains sibling; the named form of the (not (eq? -1 (string-indexof s sub)))
// idiom). A NEW call of the §v0.13 strCompare factory (line 177 — the helper
// behind stringStartsWithFn/stringEndsWithFn): the factory supplies BOTH error
// messages verbatim with the name replaced — arity and two-string (reports a when
// a is not a string, else b) — zero new wording:
const stringContainsQFn = strCompare('string-contains?', (a, b) => a.includes(b));
```

**Pinned value rows.** `("banana","nan")` → `#t` (`"banana".includes("nan")` is true) · `("banana","xyz")` → `#f` (absent) · `("","")` → `#t` (JS `"".includes("")` is true — pinned quirk, the §v0.30 `("abc","")` → `2` / §v0.26 `("","")` → `0` family) · `("a","")` → `#t` (empty needle in a non-empty haystack) · `("","a")` → `#f` (empty haystack, non-empty needle) · `("HELLO","hello")` → `#f` (case-sensitive — JS `includes` does not fold case) · `("HELLO","HELLO")` → `#t` (exact uppercase match) · `("a","a")` → `#t` · `(display (string-contains? "banana" "nan"))` prints `#t`.

### v0.33.2 `vector-map` — map a vector to a vector (src/builtins.js)

`(vector-map f v)` — exactly two arguments (else `builtin: vector-map expects 2 arguments, got <n>` — the **inline** arity of the vector family, the `vectorRefFn` line 243 / `vectorIndexFn` line 1347 wording with the name replaced; the vector family uses inline arity, not `listArity`/`strArity` — the `vector-ref`/`vector-set!`/`vector-length`/`vector-copy`/`vector-fill!`/`vector-empty?`/`vector-index` precedent); then `f` must be callable (else `builtin: vector-map expects a function, got <formatted value>` — `checkCallableB` at line 532 with the name replaced; **`f` checked BEFORE `v`** — the v0.32 `vector-index` f-first precedent, so `(vector-map 5 5)` reports the function error, never the vector error); then `v` must be a `Vector` (else `builtin: vector-map expects a vector, got <formatted value>` — `checkVectorArg` at line 197 with the name replaced; a list arg reports `got (1)` via `format` — a list is not a `Vector`). The body applies the v0.32 `v.items === undefined` guard (`const items = v.items === undefined ? [] : v.items;` — `new Vector()` with no argument leaves `items` undefined; the `Vector` constructor at `src/ast.js` line 64 takes no default and stays byte-identical), then returns `new Vector(items.map((x) => apply(f, [x])))` — `vectorCopyFn`'s new-`Vector` construction at line 885 with the items mapped through the §v0.2.7 `apply` path `mapFn` uses at line 1454; `f`'s errors propagate unchanged (the v0.20 `apply`/`hash-update!` precedent). The vector sibling of §v0.1 `map` — `map` returns a list, `vector-map` returns a `Vector`.

**Reference implementation (appended after `stringContainsQFn`):**

```js
// v0.33 — vector-map (the vector sibling of §v0.1 map). The vector family's
// inline-arity shape — vectorIndexFn's wording (line 1346) with the name replaced:
// `vector-map expects 2 arguments, got <n>` — then checkCallableB('vector-map', f)
// (f BEFORE v — the v0.32 vector-index precedent, line 532), then
// checkVectorArg('vector-map', v) (the §v0.10 helper at line 197), then the v0.32
// v.items === undefined guard, then vectorCopyFn's new-Vector construction (line
// 885) with the items mapped through the §v0.2.7 apply path mapFn uses (line 1454):
const vectorMapFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-map expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [f, v] = args;
  checkCallableB('vector-map', f); // f BEFORE v — the v0.32 vector-index precedent (line 532); `vector-map expects a function, got <format(f)>`
  checkVectorArg('vector-map', v); // `vector-map expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 precedent (the ast.js constructor takes no default and stays byte-identical to v0.32)
  return new Vector(items.map((x) => apply(f, [x]))); // vectorCopyFn's new-Vector construction (line 885) + mapFn's apply path (line 1454); f's errors propagate
};
```

**Pinned value rows.** `(vector-map abs (vector -1 -2))` → `#(1 2)` (`apply(abs, [-1])` → `1`, `apply(abs, [-2])` → `2` → `new Vector([1, 2])` → `format` → `#(1 2)`) · `(vector-map abs (vector))` → `#()` (the `v.items === undefined` guard yields `[]` → `new Vector([])` → `#()`) · `(vector-map str (vector 1 (quote a)))` → `#(1 a)` (`str 1` → `"1"`, `str (quote a)` → `"a"`; `format` renders vector strings and Syms RAW — ast.js line 71 returns strings verbatim and line 80 joins the rendered items with spaces, so the strings render without quotes) · `(vector-map number? (vector 1 (quote a)))` → `#(#t #f)` (`apply(number?, [1])` → `#t`, `apply(number?, [Sym a])` → `#f`) · `(display (vector-map abs (vector -1 -2)))` prints `#(1 2)`.

### v0.33.3 `vector-for-each` — visit every vector item (src/builtins.js)

`(vector-for-each f v)` — the same check stack as §v0.33.2 with the name replaced: inline arity `builtin: vector-for-each expects 2 arguments, got <n>` (the `vectorRefFn` line 243 wording) → `checkCallableB('vector-for-each', f)` (`builtin: vector-for-each expects a function, got <formatted>` — **`f` checked BEFORE `v`**, the v0.32 `vector-index` precedent, so `(vector-for-each 5 5)` reports the function error) → `checkVectorArg('vector-for-each', v)` (`builtin: vector-for-each expects a vector, got <formatted>`; a list arg reports `got (1)`) → the v0.32 `v.items === undefined` guard. The body is the inline `for-each` lambda's loop (table lines 1561–1563): `for (const x of items) { apply(f, [x]); }` — `f` applied via the §v0.2.7 `apply` path to every item in order, **f's return values discarded**, errors propagate — and the builtin returns `false` (the inline for-each lambda's `return false` at table line 1564), which `format` renders as `#f`. The vector sibling of the list `for-each`.

**Reference implementation (appended after `vectorMapFn`):**

```js
// v0.33 — vector-for-each (the vector sibling of the table's inline for-each
// lambda at line 1554). The same check stack as vectorMapFn — inline arity
// `vector-for-each expects 2 arguments, got <n>` + checkCallableB('vector-for-each',
// f) (f first — the v0.32 vector-index precedent) + checkVectorArg('vector-for-each',
// v) + the v0.32 v.items === undefined guard — then the inline for-each lambda's
// loop (apply each, discard returns) and its `return false` (table line 1564):
const vectorForEachFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-for-each expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [f, v] = args;
  checkCallableB('vector-for-each', f); // f BEFORE v — the v0.32 vector-index precedent (line 532); `vector-for-each expects a function, got <format(f)>`
  checkVectorArg('vector-for-each', v); // `vector-for-each expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 precedent (the ast.js constructor takes no default and stays byte-identical to v0.32)
  for (const x of items) {
    apply(f, [x]); // f's return values are discarded; errors propagate (the inline for-each lambda's body, table line 1562)
  }
  return false; // the inline for-each lambda's return (table line 1564) — renders #f
};
```

**Pinned value rows.** `(vector-for-each number? (vector 1 2))` → `#f` (f runs on 1 and 2, returns discarded; the builtin returns `false`) · `(vector-for-each number? (vector))` → `#f` (empty vector — the guard yields `[]`, the loop never runs) · `(display (vector-for-each display (vector 1 2)))` prints `1\n2\n#f\n` (f's two displays print `1` and `2`; f's returns are discarded and the builtin's own `#f` is what the outer display prints — the test pins this as the "f runs on every element, returns discarded" row) · `(display (vector-for-each number? (vector)))` prints `#f`.

Table entries (appended after `'vector-index': vectorIndexFn,`): `'string-contains?': stringContainsQFn,` · `'vector-map': vectorMapFn,` · `'vector-for-each': vectorForEachFn,`

### v0.33.4 Exact-errors table (every v0.33 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('string-contains?')([new Sym('a')])` | `builtin: string-contains? expects 2 arguments, got 1` |
| builtin | `env.get('string-contains?')(["a", "b", "c"])` | `builtin: string-contains? expects 2 arguments, got 3` |
| builtin | `env.get('string-contains?')([])` | `builtin: string-contains? expects 2 arguments, got 0` |
| builtin | `env.get('string-contains?')([5, "a"])` | `builtin: string-contains? expects two strings, got 5` (`a` is not a string — the factory reports `a`) |
| builtin | `env.get('string-contains?')(["a", 5])` | `builtin: string-contains? expects two strings, got 5` (`a` IS a string — the factory reports `b`) |
| builtin | `env.get('string-contains?')([new Vector([1]), "a"])` | `builtin: string-contains? expects two strings, got #(1)` (a Vector is not a string — `format` renders `#(1)`) |
| builtin | `env.get('vector-map')([env.get('abs')])` | `builtin: vector-map expects 2 arguments, got 1` |
| builtin | `env.get('vector-map')([env.get('abs'), new Vector([1]), 5])` | `builtin: vector-map expects 2 arguments, got 3` |
| builtin | `env.get('vector-map')([])` | `builtin: vector-map expects 2 arguments, got 0` |
| builtin | `env.get('vector-map')([5, new Vector([1])])` | `builtin: vector-map expects a function, got 5` (`f` checked BEFORE `v` — the v0.32 `vector-index` precedent; the vector check never runs) |
| builtin | `env.get('vector-map')([5, 5])` | `builtin: vector-map expects a function, got 5` (both args bad — `f`'s error wins; the `checkCallableB` wording is `a function`, never `a callable`) |
| builtin | `env.get('vector-map')([env.get('abs'), 5])` | `builtin: vector-map expects a vector, got 5` |
| builtin | `env.get('vector-map')([env.get('abs'), [1]])` | `builtin: vector-map expects a vector, got (1)` (a list is not a Vector — `format` renders `(1)`) |
| builtin | `env.get('vector-for-each')([env.get('number?')])` | `builtin: vector-for-each expects 2 arguments, got 1` |
| builtin | `env.get('vector-for-each')([env.get('number?'), new Vector([1]), 5])` | `builtin: vector-for-each expects 2 arguments, got 3` |
| builtin | `env.get('vector-for-each')([])` | `builtin: vector-for-each expects 2 arguments, got 0` |
| builtin | `env.get('vector-for-each')([5, new Vector()])` | `builtin: vector-for-each expects a function, got 5` (`f` checked BEFORE `v`; the vector check never runs) |
| builtin | `env.get('vector-for-each')([5, 5])` | `builtin: vector-for-each expects a function, got 5` (both args bad — `f`'s error wins) |
| builtin | `env.get('vector-for-each')([env.get('number?'), 5])` | `builtin: vector-for-each expects a vector, got 5` |
| builtin | `env.get('vector-for-each')([env.get('number?'), [1]])` | `builtin: vector-for-each expects a vector, got (1)` (a list is not a Vector — `format` renders `(1)`) |

(All v0.33 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(string-contains? 5 "a")`, `(vector-map 5 5)` or `(vector-for-each number? 5)` reach the table entries and produce the same messages as the direct calls above. `string-contains?` inherits both messages from the §v0.13 `strCompare` factory with the name replaced — the a-else-b reporting rule pinned at line 182; `vector-map`/`vector-for-each` compose the vector family's inline arity (the `vectorRefFn` line 243 shape) + `checkCallableB` (f before v) + `checkVectorArg` — zero new wording anywhere. The arity rows the tests pin are `0`, `1` and `3` args for all three names, per the v0.33 brief.)

### v0.33.5 `examples/v33.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.33 brief — do not alter it. File content (pinned):

```
; v33.sxpr — v0.33 feature tour (SPEC.md §v0.33)
; Run: node bin/sxpr.js examples/v33.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; #t
; #f
; #t
; #f
; #(1 2)
; #()
; #f
; #f

(display (string-contains? "banana" "nan"))
(display (string-contains? "banana" "xyz"))
(display (string-contains? "" ""))
(display (string-contains? "HELLO" "hello"))
(display (vector-map abs (vector -1 -2)))
(display (vector-map abs (vector)))
(display (vector-for-each number? (vector 1 2)))
(display (vector-for-each number? (vector)))
(define v33 (vector 1 2))
```

Derivation notes: line 1 `"banana".includes("nan")` → true → `#t`; line 2 `"banana".includes("xyz")` → false → `#f`; line 3 `"".includes("")` → true (the pinned JS quirk) → `#t`; line 4 `"HELLO".includes("hello")` → false (case-sensitive) → `#f`; line 5 `new Vector([1, 2])` → `#(1 2)`; line 6 the `v.items === undefined` guard → `new Vector([])` → `#()`; line 7 `false` → `#f`; line 8 `false` → `#f`; line 9 `(define v33 (vector 1 2))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.33 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`: the eight `string-contains?` rows reproduce under the §v0.13 `strCompare` factory (line 177) with `a.includes(b)`; the four `vector-map` rows reproduce under the `vectorIndexFn` check stack (line 1346) + `vectorCopyFn`'s new-`Vector` construction (line 885) + the §v0.2.7 `apply` path; the two `vector-for-each` rows reproduce under the same check stack + the inline `for-each` lambda's loop and `return false` (table lines 1562/1564); and the 8-line stdout matches the brief's pinned block exactly. **Zero corrections this round** (the §v0.28/§v0.31/§v0.32 precedent) — no brief claim contradicted the shipped code. The one JS quirk the brief pins is the shipped truth: `("","")` → `#t` because JS `"".includes("")` is true (the same family as §v0.30 `("abc","")` → `2` and §v0.26 `("","")` → `0`). The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`) are unchanged and none of them touches v0.33.

### v0.33.6 v0.1–v0.32 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.32 precedent); `strCompare`, `checkCallableB`, `checkVectorArg`, `Vector` and the `apply` import are reused with their exact templates, not refactored.
- `test/contains.test.js` / `test/vectormap.test.js`: created in v0.33 — the §v0.33.1–§v0.33.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/startswith.test.js` / `test/strings.test.js` / `test/stringext.test.js` / `test/stringcount.test.js` / `test/stringempty.test.js`: `strCompare` gains a new caller, not a change (the §v0.32 `checkCallableB`-gains-new-callers precedent); `stringStartsWithFn`/`stringEndsWithFn` and the four comparator entries are byte-identical → pass.
- `test/vector.test.js` / `test/vext.test.js` / `test/index.test.js` / `test/collectionempty.test.js`: the vector family (`vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index`) is byte-identical → pass; `checkVectorArg`/`checkCallableB` and the `v.items === undefined` guard pattern each gain new callers, not a change.
- `test/foreach.test.js`: the inline `'for-each'` lambda (table line 1554) stays byte-identical — `vector-for-each` is a new named const that copies its loop body and `return false`, not a refactor of the lambda → pass.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `string-contains?`, `vector-map`, `vector-for-each` in sorted position (the §v0.12–§v0.32 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`); `Vector`/`Sym` are imported from `../src/ast.js` directly (the §v0.32 `test/index.test.js` import precedent) — no barrel change.

## v0.34 — vector-append, hash-map, hash-for-each

**Scope.** v0.34 adds exactly three features — **`vector-append`** (a new `BUILTIN_TABLE` entry, 180 → 183: the vector sibling of §v0.1 `append` — it mirrors `appendFn`'s variadic shape at line 360 (NO arity check at all — validate every argument, then concatenate): `for (const v of args) { if (!(v instanceof Vector)) throw new SxprError('builtin', 'vector-append expects vectors, got ' + format(v)); }` — the message is append's `append expects lists, got <formatted>` with the name and type swapped (the variadic plural form fits a variadic signature; it is NOT `checkVectorArg`'s per-arg `expects a vector` wording), returning `new Vector(args.flatMap((v) => v.items === undefined ? [] : v.items))` — `vectorCopyFn`'s `new Vector` construction at line 885 + the v0.32 `v.items === undefined` guard), **`hash-map`** (a new entry: the hash sibling of §v0.1 `map` — inline arity `hash-map expects 2 arguments, got <n>` + the `instanceof HashMap` check with `hashSizeFn`'s exact wording (line 225): `hash-map expects a hash map, got <formatted>` (two-word "a hash map") — **`h` checked FIRST**, then `checkCallableB('hash-map', f)` (line 532); the h-first/f-last order follows the hash family's own convention (`hash-ref (h k)`, `hash-set! (h k v)`, `hash-update! (h k f)` all check `h` before `f` — line 641's order: arity → instanceof → checkCallableB) AND Racket's `(hash-map h proc)` — the list/vector iteration family's f-first does NOT apply to hash ops (documented) — and `f` is called with TWO args per entry, `apply(f, [k, v])` with the stored pair (the `hash-update!` entry shape at line 650; the Racket proc-key-value convention), returning a plain list of the results in JS Map insertion order), and **`hash-for-each`** (a new entry: the same check stack — inline arity `hash-for-each expects 2 arguments, got <n>` + instanceof check `hash-for-each expects a hash map, got <formatted>` (h first) + `checkCallableB('hash-for-each', f)` — then `apply(f, [k, v])` per entry, the returns discarded, errors propagate, and `return false` (the inline for-each lambda's return — the v0.33 `vectorForEachFn` precedent)) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.33 remain in force verbatim; this section extends §3.10 (builtin table: 180 → 183 entries); it adds no new value class, no new `format` case, no new error phase (every v0.34 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.33.

**Files touched by v0.34** (every other path in the tree stays byte-identical to v0.33):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (180 → 183: `'vector-append'`, `'hash-map'`, `'hash-for-each'`); the 180 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.33 named-const precedent — `vectorAppendFn` (appendFn's variadic validation shape at line 360 — `for (const v of args) { if (!(v instanceof Vector)) throw new SxprError('builtin', 'vector-append expects vectors, got ' + format(v)); }` — NO arity check at all, the message is append's `append expects lists, got <formatted>` with the name and type swapped (the variadic plural form fits a variadic signature; NOT `checkVectorArg`'s per-arg `expects a vector` wording) — + `return new Vector(args.flatMap((v) => (v.items === undefined ? [] : v.items)))` — `vectorCopyFn`'s new-`Vector` construction at line 885 + the v0.32 `v.items === undefined` guard applied per arg), `hashMapFn` (inline arity `hash-map expects 2 arguments, got <n>` + inline `instanceof HashMap` check `hash-map expects a hash map, got <formatted>` — `hashSizeFn`'s two-word "a hash map" wording at line 228 with the name replaced — **h checked FIRST**, then `checkCallableB('hash-map', f)` (the §v0.14 helper at line 532) — the h-first/f-last order follows the hash family's own convention (`hash-update!` line 641: arity → instanceof → checkCallableB) AND Racket's `(hash-map h proc)`; the list/vector iteration family's f-first does NOT apply to hash ops — then `apply(f, [k, v])` per stored pair (the `hashSetFn` line 209 / `hashUpdateFn` line 650 entry shape; the Racket proc-key-value convention) → returns a plain list of results in JS Map insertion order — the `hashValuesFn` line 632 return-shape precedent), `hashForEachFn` (the same checks — inline arity `hash-for-each expects 2 arguments, got <n>` + instanceof check `hash-for-each expects a hash map, got <formatted>` (h first) + `checkCallableB('hash-for-each', f)` — then `apply(f, [k, v])` per entry, returns discarded, errors propagate, and `return false` (the inline for-each lambda's return at table line 1606 — the v0.33 `vectorForEachFn` precedent)); **no import changes** — `SxprError`, `format`, `Closure`, `HashMap`, `Vector` and `apply` are all already imported (lines 1–4) and `checkCallableB` is this module's own helper |
| `test/vectorappend.test.js` | create — the §v0.34.1 battery: value rows (`((vector 1) (vector 2))` → `"#(1 2)"`, `((vector 1) (vector))` → `"#(1)"`, `((vector) (vector))` → `"#()"`, `((vector 1) (vector 2) (vector 3))` → `"#(1 2 3)"` (three args), `()` → `"#()"` (zero args — the append precedent: no arity check, so zero args is legal), `((vector (quote a)) (vector (quote b)))` → `"#(a b)"` — Sym items render RAW via `format`) + error rows (`((vector 1) 5)` → `vector-append expects vectors, got 5`; `(5 (vector 1))` → `...got 5` — first arg checked first, the second never reached; `((vector 1) (quote (1)))` → `...got (1)` — a list is not a Vector; `(5 5)` → `...got 5` — first offending arg wins) — all via direct + `runSource` (the §v0.32 `test/index.test.js` shape; state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/hashiter.test.js` | create — the §v0.34.2/§v0.34.3 battery: `hash-map` value rows (`((hash), (lambda (k v) v))` → `"()"` — empty hash → `[]` → `format` → `()`; via `runSource` `(define h (hash)) (hash-set! h "a" 1)` then `(hash-map h (lambda (k v) v))` → `"(1)"` and `(hash-map h (lambda (k v) k))` → `"(a)"` — the string key renders RAW (ast.js line 71 returns strings verbatim); a two-entry hash (`"a"`→1 then `"b"`→2) → `"(1 2)"` — JS Map insertion order, the `hashValuesFn` precedent) + error rows (`(hash-map 5 (lambda (k v) v))` → `hash-map expects a hash map, got 5` — h checked FIRST, the f check never runs; `(hash-map (hash) 5)` → `hash-map expects a function, got 5`; `(hash-map)` → `hash-map expects 2 arguments, got 0`; `(hash-map (hash) (lambda (k v) v) 2)` → `...expects 2 arguments, got 3`) AND `hash-for-each` value rows (`((hash), (lambda (k v) v))` → `#f`; a populated hash → `#f` with a display-capturing `runSource` row — `(define h (hash)) (hash-set! h "a" 1) (display (hash-for-each h (lambda (k v) v)))` → `"#f\n"` — proving f runs per entry and f's returns are discarded while the builtin's own `#f` is what the outer display prints, the v0.33 `vector-for-each` precedent) + error rows (`(hash-for-each 5 (lambda (k v) v))` → `hash-for-each expects a hash map, got 5`; `(hash-for-each (hash) 5)` → `hash-for-each expects a function, got 5`; `(hash-for-each)` → `...expects 2 arguments, got 0`; `(hash-for-each (hash) (lambda (k v) v) 2)` → `...got 3`) — all via direct + `runSource` |
| `examples/v34.sxpr` | create — the §v0.34.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.33 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.33 precedent) |

**Name-collision check (re-verified against the current 180-key table).** All three names — `vector-append`, `hash-map`, `hash-for-each` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 180 keys (the §v0.26/§v0.30 method): the vector family carries `vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index`/`vector-map`/`vector-for-each` (plus `list->vector`) with **no `vector-append`**; the hash family carries `hash`/`hash?`/`hash-size`/`hash-ref`/`hash-set!`/`hash-has?`/`hash-keys`/`hash-values`/`hash->list`/`hash-copy`/`hash-clear!`/`hash-remove!`/`hash-update!`/`hash-empty?` with **no `hash-map`** and **no `hash-for-each`** — the table's only for-each entry is the inline `'for-each'` lambda at line 1596, which takes a list, not a hash. This confirms the orchestrator's check of the 180-key table (the vector family has vector/vector?/vector-length/vector-ref/vector-set!/vector-copy/vector-fill!/vector->list/vector-empty?/vector-index/vector-map/vector-for-each but no vector-append; the hash family has hash/hash?/hash-size/hash-ref/hash-set!/hash-has?/hash-keys/hash-values/hash->list/hash-copy/hash-clear!/hash-remove!/hash-update!/hash-empty? but no hash-map and no hash-for-each). The three new keys add no aliasing and change no existing lookup. Table count: 180 → 183.

**ALIAS CONVENTION.** v0.34 ships exactly three keys — `vector-append`, `hash-map`, `hash-for-each` — with no alternate twins, following the §v0.23–§v0.33 single-key precedent (the codebase carries no mandatory alias rule). All three are plain lowercase keys, quoted in the table exactly as `'vector-index': vectorIndexFn,` is spelled: `'vector-append': vectorAppendFn,` · `'hash-map': hashMapFn,` · `'hash-for-each': hashForEachFn,`. `hash-map` is **NOT** an alias of §v0.1 `map` — `map` takes `(f list)` and calls `f` with one arg per element; `hash-map` takes `(h f)`, checks `h` first (the hash family's order), and calls `f` with TWO args (`[k, v]`) per entry. `hash-for-each` is likewise **NOT** an alias of the inline `'for-each'` lambda (line 1596) — that entry takes a list; `hash-for-each` takes a `HashMap` and is a new named const that copies the lambda's `return false`, not a refactor of it (the §v0.33 `vector-for-each`-beside-`for-each` coexistence precedent). `vector-append` is **NOT** an alias of §v0.1 `append` — `append` takes lists and returns a list; `vector-append` takes `Vector`s and returns a `Vector` (the §v0.33 `vector-map`-beside-`map` precedent).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.1 — appendFn (line 360) — the variadic validation shape vectorAppendFn mirrors
//   with the name and type swapped. NO arity check at all — validate every arg, then
//   concatenate. The message `append expects lists, got <formatted>` is the variadic
//   plural form; vectorAppendFn composes `vector-append expects vectors, got
//   <formatted>` — NOT checkVectorArg's per-arg `expects a vector` wording (the
//   variadic plural form fits a variadic signature). appendFn itself stays
//   byte-identical:
const appendFn = (args) => {
  for (const v of args) {
    if (!Array.isArray(v)) throw new SxprError('builtin', `append expects lists, got ${format(v)}`);
  }
  const out = [];
  for (const l of args) out.push(...l);
  return out;
};

// v0.14 — the builtin-phase callable check (line 532 — the exact v0.11 handler-push!
//   contract; NOT checkFunction — that helper's `expects a function as its first
//   argument` shape belongs to map/filter/fold). hashMapFn/hashForEachFn call it with
//   'hash-map'/'hash-for-each' — the name replaced, the wording `a function` verbatim,
//   f checked AFTER h (the hash family's order, the hashUpdateFn line 641 precedent):
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

// v0.10 — hashSizeFn (line 225) — the two-word "a hash map" instanceof wording
//   hashMapFn/hashForEachFn copy with the name replaced — `hash-map expects a hash
//   map, got <formatted>` / `hash-for-each expects a hash map, got <formatted>`
//   (never "a hash"); hashSizeFn stays byte-identical:
const hashSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `hash-size expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-size expects a hash map, got ${format(h)}`);
  return h.map.size;
};

// v0.16 — hashUpdateFn (line 641) — the hash family's check order hashMapFn/
//   hashForEachFn copy: arity → instanceof h → … → checkCallableB f (h BEFORE f).
//   Line 650 shows the stored [k, v] pair shape hashMapFn destructures into
//   apply(f, [k, v]) (the Racket proc-key-value convention); hashSetFn's line 209
//   `h.map.set(normalizeKey(k), [k, v])` stores the same pair. hashUpdateFn stays
//   byte-identical:
const hashUpdateFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `hash-update! expects 3 arguments, got ${args.length}`);
  const [h, k, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-update! expects a hash map, got ${format(h)}`);
  const tag = normalizeKey(k); // unsupported type → `hash-set!: unsupported key type: …`
  const entry = h.map.get(tag);
  if (entry === undefined) throw new SxprError('builtin', `hash-update!: key not found: ${format(k)}`); // key rendered raw
  checkCallableB('hash-update!', f); // `hash-update! expects a function, got …` — the v0.11 handler-push! contract wording
  const next = apply(f, [entry[1]]); // f's errors propagate; the set happens only after apply returns
  h.map.set(tag, [entry[0], next]); // stored key datum preserved
  return h;
};

// v0.21 — vectorCopyFn (line 881) — the new-Vector construction vectorAppendFn
//   reuses at line 885 over the flatMapped items:
const vectorCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-copy expects 1 argument, got ${args.length}`); // the vector family's 1-arg arity template — vector-length's wording with the name replaced
  const [v] = args;
  checkVectorArg('vector-copy', v); // `vector-copy expects a vector, got <format(v)>` — the vector family's type-check wording, name replaced
  return new Vector(v.items.slice()); // shallow: NEW Vector, same item references (the list-copy/hash-copy precedent)
};

// v0.32 — the v.items === undefined guard (vectorIndexFn line 1351) — `new Vector()`
//   with no argument leaves items undefined (the ast.js constructor at line 64 takes
//   no default and stays byte-identical); vectorAppendFn applies the same guard per
//   arg inside the flatMap:
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 precedent

// v0.1 (table line 1596) — the inline for-each lambda whose `return false` (line
//   1606) hashForEachFn returns after its per-entry loop (the v0.33 vectorForEachFn
//   precedent — a new named const copying the lambda's return, not a refactor):
  'for-each': (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `for-each expects 2 arguments, got ${args.length}`);
  const [f, lst] = args;
  if (!(typeof f === 'function' || f instanceof Closure)) {
    throw new SxprError('builtin', `for-each expects a function, got ${format(f)}`);
  }
  if (!Array.isArray(lst)) throw new SxprError('builtin', `for-each expects a list, got ${format(lst)}`);
  for (const x of lst) {
    apply(f, [x]); // f's return values are discarded; errors propagate
  }
  return false;
},
```

### v0.34.1 `vector-append` — concatenate vectors (src/builtins.js)

`(vector-append v ...)` — **variadic with NO arity check at all**, mirroring `appendFn`'s shape at line 360 (validate every arg, then concatenate): `for (const v of args) { if (!(v instanceof Vector)) throw new SxprError('builtin', 'vector-append expects vectors, got ' + format(v)); }` — the message is append's `append expects lists, got <formatted>` with the name and type swapped (the variadic plural form fits a variadic signature; it is NOT `checkVectorArg`'s per-arg `expects a vector` wording). The first offending arg wins — `(5 (vector 1))` reports `got 5` from the first arg and never reaches the second; `((vector 1) 5)` reports `got 5` from the second; `(5 5)` reports `got 5` once. Zero args is legal (the append precedent): `()` → `new Vector([])` → `#()`. The body returns `new Vector(args.flatMap((v) => (v.items === undefined ? [] : v.items)))` — `vectorCopyFn`'s `new Vector` construction at line 885 with the v0.32 `v.items === undefined` guard applied per arg (`new Vector()` with no argument leaves `items` undefined; the `Vector` constructor at `src/ast.js` line 64 takes no default and stays byte-identical). The vector sibling of §v0.1 `append` — `append` takes lists and returns a list, `vector-append` takes `Vector`s and returns a `Vector` (the §v0.33 `vector-map`-beside-`map` precedent).

**Reference implementation (a new module const appended after `vectorForEachFn` at line 1398; the §v0.20–§v0.33 named-const precedent — existing entries byte-identical):**

```js
// v0.34 — vector-append (the vector sibling of §v0.1 append). appendFn's variadic
// shape (line 360) — NO arity check at all; validate every arg, then concatenate —
// with the message's name and type swapped: `vector-append expects vectors, got
// <formatted>` (the variadic plural form fits a variadic signature; NOT
// checkVectorArg's per-arg `expects a vector` wording). The body is
// vectorCopyFn's new-Vector construction (line 885) over the flatMapped items with
// the v0.32 v.items === undefined guard (vectorIndexFn line 1351):
const vectorAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Vector)) throw new SxprError('builtin', `vector-append expects vectors, got ${format(v)}`); // appendFn's variadic validation (line 360) — name and type swapped; first offending arg wins
  }
  return new Vector(args.flatMap((v) => (v.items === undefined ? [] : v.items))); // vectorCopyFn's new-Vector construction (line 885) + the v0.32 v.items === undefined guard
};
```

**Pinned value rows.** `((vector 1) (vector 2))` → `#(1 2)` · `((vector 1) (vector))` → `#(1)` (the second arg's `items` is `[]` via `vectorFn`; the guard covers a directly-constructed `new Vector()`) · `((vector) (vector))` → `#()` · `((vector 1) (vector 2) (vector 3))` → `#(1 2 3)` (three args — the variadic signature) · `()` → `#()` (zero args — the append precedent: no arity check, so zero args is legal) · `((vector (quote a)) (vector (quote b)))` → `#(a b)` (Sym items render RAW — ast.js line 73 returns the name; line 80 joins with spaces inside `#(...)`) · `(display (vector-append (vector 1) (vector 2)))` prints `#(1 2)`.

**Pinned error rows.** `((vector 1) 5)` → `builtin: vector-append expects vectors, got 5` (second arg bad — the loop checks args in order) · `(5 (vector 1))` → `builtin: vector-append expects vectors, got 5` (first arg checked first — the loop order; the second arg is never reached) · `((vector 1) (quote (1)))` → `builtin: vector-append expects vectors, got (1)` (a list is not a Vector — `format` renders `(1)`) · `(5 5)` → `builtin: vector-append expects vectors, got 5` (both args bad — the first offending arg wins).

### v0.34.2 `hash-map` — map a hash to a list (src/builtins.js)

`(hash-map h f)` — exactly two arguments (else `builtin: hash-map expects 2 arguments, got <n>` — the hash family's inline arity, the `hashSizeFn` line 225 wording with the name replaced); then `h` must be a `HashMap` (else `builtin: hash-map expects a hash map, got <formatted>` — `hashSizeFn`'s exact two-word "a hash map" wording at line 228 with the name replaced, never "a hash"; **`h` checked FIRST**) and only then `f` must be callable (else `builtin: hash-map expects a function, got <formatted>` — `checkCallableB` at line 532 with the name replaced). The h-first/f-last order follows the hash family's own convention — `hash-ref (h k)`, `hash-set! (h k v)`, `hash-update! (h k f)` all check `h` before `f` (line 641's order: arity → instanceof → checkCallableB) — AND Racket's `(hash-map h proc)`; the list/vector iteration family's f-first (the §v0.15 `higherOrder` / §v0.33 `vector-map` precedent) does NOT apply to hash ops — documented. So `(hash-map 5 5)` reports the hash error, never the function error. The body iterates `h.map.values()` and calls `f` with TWO args per entry — `apply(f, [k, v])` where `[k, v]` is the stored pair (the `hashSetFn` line 209 / `hashUpdateFn` line 650 entry shape; the Racket proc-key-value convention) — and returns a plain list of the results in JS Map insertion order (the `hashValuesFn` line 632 return-shape precedent). `f`'s errors propagate unchanged (the v0.20 `apply`/`hash-update!` precedent). The hash sibling of §v0.1 `map` — `map` takes `(f list)` and calls `f` with one arg per element; `hash-map` takes `(h f)` and calls `f` with `[k, v]` per entry.

**Reference implementation (appended after `vectorAppendFn`):**

```js
// v0.34 — hash-map (the hash sibling of §v0.1 map). The hash family's check order —
// hashUpdateFn's order at line 641: arity → instanceof h → checkCallableB f (h
// BEFORE f — the hash family's own convention AND Racket's (hash-map h proc); the
// list/vector iteration family's f-first does NOT apply to hash ops). Inline arity
// `hash-map expects 2 arguments, got <n>` (hashSizeFn's wording, line 225, name
// replaced) + inline instanceof check `hash-map expects a hash map, got <formatted>`
// (hashSizeFn's exact two-word wording, line 228, name replaced) +
// checkCallableB('hash-map', f) (line 532). f is called with TWO args per entry —
// apply(f, [k, v]) with the stored pair (hashSetFn line 209 / hashUpdateFn line 650;
// the Racket proc-key-value convention) — and returns a plain list of results in
// JS Map insertion order (the hashValuesFn line 632 return-shape precedent):
const hashMapFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `hash-map expects 2 arguments, got ${args.length}`); // the hash family's inline arity — hashSizeFn's wording (line 225), name replaced
  const [h, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-map expects a hash map, got ${format(h)}`); // h BEFORE f — hashSizeFn's exact two-word wording (line 228), name replaced
  checkCallableB('hash-map', f); // `hash-map expects a function, got <format(f)>` — the §v0.14 helper (line 532), name replaced
  const out = [];
  for (const [k, v] of h.map.values()) {
    out.push(apply(f, [k, v])); // the stored [k, v] pair (hashSetFn line 209 / hashUpdateFn line 650) — the Racket proc-key-value convention; f's errors propagate
  }
  return out; // plain list of results in JS Map insertion order — the hashValuesFn precedent (line 632)
};
```

**Pinned value rows.** `((hash), (lambda (k v) v))` → `()` (empty hash → `[]` → `format` renders `()`) · via `runSource` `(define h (hash)) (hash-set! h "a" 1)` then `(hash-map h (lambda (k v) v))` → `(1)` (f receives the stored pair `["a", 1]` and returns `v` → `[1]`) · `(hash-map h (lambda (k v) k))` → `(a)` (f returns `k` → `["a"]`; the string key renders RAW — ast.js line 71 returns strings verbatim, so the list renders `(a)`, never `("a")`) · a two-entry hash (`(hash-set! h2 "a" 1)` then `(hash-set! h2 "b" 2)`) → `(1 2)` (JS Map insertion order — the `hashValuesFn`/`hashKeysFn` precedent) · `(display (hash-map (hash) (lambda (k v) v)))` prints `()`.

### v0.34.3 `hash-for-each` — visit every hash entry (src/builtins.js)

`(hash-for-each h f)` — the same check stack as §v0.34.2 with the name replaced: inline arity `builtin: hash-for-each expects 2 arguments, got <n>` (the `hashSizeFn` line 225 wording) → inline instanceof check `builtin: hash-for-each expects a hash map, got <formatted>` (h first — the two-word "a hash map" wording) → `checkCallableB('hash-for-each', f)` (`builtin: hash-for-each expects a function, got <formatted>`; so `(hash-for-each 5 5)` reports the hash error). The body applies `f` via the §v0.2.7 `apply` path to every stored pair — `apply(f, [k, v])` — **f's return values discarded**, errors propagate — and the builtin returns `false` (the inline `for-each` lambda's `return false` at table line 1606 — the v0.33 `vectorForEachFn` precedent), which `format` renders as `#f`. The hash sibling of the list `for-each` (the §v0.33 `vector-for-each`-beside-`for-each` coexistence precedent).

**Reference implementation (appended after `hashMapFn`):**

```js
// v0.34 — hash-for-each (the hash sibling of the table's inline for-each lambda at
// line 1596). The same check stack as hashMapFn — inline arity `hash-for-each expects
// 2 arguments, got <n>` + instanceof check `hash-for-each expects a hash map, got
// <formatted>` (h first — hashSizeFn's two-word wording) + checkCallableB('hash-for-each',
// f) — then apply(f, [k, v]) per stored pair (the Racket proc-key-value convention),
// returns discarded, errors propagate, and `return false` (the inline for-each
// lambda's return at table line 1606 — the v0.33 vectorForEachFn precedent):
const hashForEachFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `hash-for-each expects 2 arguments, got ${args.length}`); // the hash family's inline arity — hashSizeFn's wording (line 225), name replaced
  const [h, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-for-each expects a hash map, got ${format(h)}`); // h BEFORE f — hashSizeFn's exact two-word wording (line 228), name replaced
  checkCallableB('hash-for-each', f); // `hash-for-each expects a function, got <format(f)>` — the §v0.14 helper (line 532), name replaced
  for (const [k, v] of h.map.values()) {
    apply(f, [k, v]); // f's return values are discarded; errors propagate (the inline for-each lambda's body, table line 1604)
  }
  return false; // the inline for-each lambda's return (table line 1606) — renders #f (the v0.33 vectorForEachFn precedent)
};
```

**Pinned value rows.** `((hash), (lambda (k v) v))` → `#f` (empty hash — the loop never runs) · a populated hash → `#f` (f runs on every stored pair, returns discarded) · via `runSource` `(define h (hash)) (hash-set! h "a" 1) (display (hash-for-each h (lambda (k v) v)))` prints `#f\n` (f's return `1` is discarded and the builtin's own `#f` is what the outer display prints — the v0.33 `vector-for-each` display-capturing precedent).

Table entries (appended after `'vector-for-each': vectorForEachFn,`): `'vector-append': vectorAppendFn,` · `'hash-map': hashMapFn,` · `'hash-for-each': hashForEachFn,`

### v0.34.4 Exact-errors table (every v0.34 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('vector-append')([new Vector([1]), 5])` | `builtin: vector-append expects vectors, got 5` (second arg bad — the loop checks args in order; the first arg passes) |
| builtin | `env.get('vector-append')([5, new Vector([1])])` | `builtin: vector-append expects vectors, got 5` (first arg checked first — the loop order; the second arg is never reached) |
| builtin | `env.get('vector-append')([5, 5])` | `builtin: vector-append expects vectors, got 5` (both args bad — the first offending arg wins) |
| builtin | `env.get('vector-append')([new Vector([1]), [1]])` | `builtin: vector-append expects vectors, got (1)` (a list is not a Vector — `format` renders `(1)`) |
| builtin | `env.get('vector-append')([])` | **no error** — returns `new Vector([])` → `#()` (`appendFn` has NO arity check; zero args is legal — the append precedent; this is a value row, not an error row) |
| builtin | `env.get('hash-map')([])` | `builtin: hash-map expects 2 arguments, got 0` |
| builtin | `env.get('hash-map')([new HashMap(), env.get('abs'), 2])` | `builtin: hash-map expects 2 arguments, got 3` |
| builtin | `env.get('hash-map')([5, env.get('abs')])` | `builtin: hash-map expects a hash map, got 5` (`h` checked FIRST — the hash family's order (line 641); the `f` check never runs) |
| builtin | `env.get('hash-map')([5, 5])` | `builtin: hash-map expects a hash map, got 5` (both args bad — `h`'s error wins; arity passes, the instanceof fires before `checkCallableB`) |
| builtin | `env.get('hash-map')([new HashMap(), 5])` | `builtin: hash-map expects a function, got 5` (`h` is a valid `HashMap` — `checkCallableB` fires on `f`; the wording is `a function`, never `a callable`) |
| builtin | `env.get('hash-for-each')([])` | `builtin: hash-for-each expects 2 arguments, got 0` |
| builtin | `env.get('hash-for-each')([new HashMap(), env.get('abs'), 2])` | `builtin: hash-for-each expects 2 arguments, got 3` |
| builtin | `env.get('hash-for-each')([5, env.get('abs')])` | `builtin: hash-for-each expects a hash map, got 5` (`h` checked FIRST; the `f` check never runs) |
| builtin | `env.get('hash-for-each')([5, 5])` | `builtin: hash-for-each expects a hash map, got 5` (both args bad — `h`'s error wins) |
| builtin | `env.get('hash-for-each')([new HashMap(), 5])` | `builtin: hash-for-each expects a function, got 5` |

(All v0.34 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(vector-append (vector 1) 5)`, `(hash-map 5 (lambda (k v) v))` or `(hash-for-each (hash) 5)` reach the table entries and produce the same messages as the direct calls above. `vector-append` has **no arity rows at all** — `appendFn`'s precedent (line 360) means no arity check exists, so `()` is a value row (`#()`), not an error; its only message is the variadic plural `vector-append expects vectors, got <formatted>` (append's wording with the name and type swapped, NOT `checkVectorArg`'s per-arg `expects a vector`). `hash-map`/`hash-for-each` compose the hash family's inline arity (the `hashSizeFn` line 225 shape) + the inline instanceof check with the two-word "a hash map" wording (line 228) + `checkCallableB` (line 532) — zero new wording anywhere; the arity rows the tests pin are `0` and `3` args for both names. `f`-call errors propagate unchanged (the v0.20 `apply`/`hash-update!` precedent).)

### v0.34.5 `examples/v34.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.34 brief — do not alter it. File content (pinned):

```
; v34.sxpr — v0.34 feature tour (SPEC.md §v0.34)
; Run: node bin/sxpr.js examples/v34.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; #(1 2)
; #(1)
; #()
; #(1 2 3)
; ()
; (1)
; #f
; (a)

(define h (hash))
(display (vector-append (vector 1) (vector 2)))
(display (vector-append (vector 1) (vector)))
(display (vector-append (vector) (vector)))
(display (vector-append (vector 1) (vector 2) (vector 3)))
(display (hash-map (hash) (lambda (k v) v)))
(display (hash-map (hash-set! h "a" 1) (lambda (k v) v)))
(display (hash-for-each h (lambda (k v) v)))
(display (hash-map h (lambda (k v) k)))
```

Derivation notes: line 1 `(define h (hash))` prints nothing (the §5 echo rule silences `define`); line 2 `new Vector([1, 2])` → `#(1 2)`; line 3 items `[1]` + `[]` → `new Vector([1])` → `#(1)`; line 4 `[]` + `[]` → `new Vector([])` → `#()`; line 5 three args → `new Vector([1, 2, 3])` → `#(1 2 3)`; line 6 empty hash → `[]` → `format` → `()`; line 7 `(hash-set! h "a" 1)` returns `h` (the `hashSetFn` return contract) and `hash-map` over the one-entry hash with `(lambda (k v) v)` → `[1]` → `(1)`; line 8 `(hash-for-each h (lambda (k v) v))` — `h` now holds one entry (mutated in place by line 7's `hash-set!`), `f` runs once with `["a", 1]`, its return `1` is discarded, the builtin returns `false` → `#f`; line 9 `(hash-map h (lambda (k v) k))` → `["a"]` → `format` renders the string RAW (ast.js line 71) → `(a)`.

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.34 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`: `vector-append` reproduces under `appendFn`'s variadic validation shape (line 360 — no arity check) with the name/type swapped + `vectorCopyFn`'s new-`Vector` construction (line 885) + the v0.32 `v.items === undefined` guard; `hash-map`/`hash-for-each` reproduce under the hash family's h-first/f-last check order (`hashUpdateFn` line 641) + `hashSizeFn`'s two-word "a hash map" wording (line 225) + `checkCallableB` (line 532) + `apply(f, [k, v])` over the stored `[k, v]` pair (line 650); and the 8-line stdout matches the brief's pinned block exactly. **Zero corrections this round** (the §v0.28/§v0.31/§v0.32/§v0.33 precedent) — no brief claim contradicted the shipped code. The name-collision check was re-run against the shipped 180-key table and confirmed all three names absent (table count 180 → 183). The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`) are unchanged and none of them touches v0.34.

### v0.34.6 v0.1–v0.33 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.33 precedent); `appendFn`, `checkCallableB`, `hashSizeFn`, `hashSetFn`, `hashUpdateFn`, `vectorCopyFn`, `Vector`, `HashMap` and the `apply` import are reused with their exact templates, not refactored.
- `test/vectorappend.test.js` / `test/hashiter.test.js`: created in v0.34 — the §v0.34.1–§v0.34.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/vector.test.js` / `test/vext.test.js` / `test/vectormap.test.js` / `test/index.test.js` / `test/collectionempty.test.js`: the vector family (`vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index`/`vector-map`/`vector-for-each`) is byte-identical → pass; `vectorCopyFn`'s new-`Vector` construction and the `v.items === undefined` guard pattern each gain new callers, not a change.
- `test/hash.test.js` / `test/hashext.test.js`: the hash family (`hash`/`hash?`/`hash-size`/`hash-ref`/`hash-set!`/`hash-has?`/`hash-keys`/`hash-values`/`hash->list`/`hash-copy`/`hash-clear!`/`hash-remove!`/`hash-update!`/`hash-empty?`) is byte-identical → pass; `hashSizeFn`'s instanceof wording and the stored `[k, v]` pair shape each gain new callers, not a change.
- `test/foreach.test.js`: the inline `'for-each'` lambda (table line 1596) stays byte-identical — `hash-for-each` is a new named const that copies its `return false`, not a refactor of the lambda → pass.
- `test/apply.test.js`: the §v0.2.7 `apply` path gains new callers (`hashMapFn`/`hashForEachFn` call `apply(f, [k, v])` — the two-arg call shape `fold` uses at table line 1510), not a change → pass.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `vector-append`, `hash-map`, `hash-for-each` in sorted position (the §v0.12–§v0.33 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`); `Vector`/`Sym`/`HashMap` are imported from `../src/ast.js` directly (the §v0.32 `test/index.test.js` / §v0.33 `test/vectormap.test.js` import precedent) — no barrel change.

## v0.35 — vector-count, vector-member, subset?

**Scope.** v0.35 adds exactly three features — **`vector-count`** (a new `BUILTIN_TABLE` entry, 183 → 186: the vector sibling of §v0.1 `count` — `countFn`'s shape (line 559) via the §v0.15 `higherOrder` check order (line 538: arity → `checkCallableB f` BEFORE the collection → collection check → `fn(f, lst)`) and `countFn`'s body (the no-short-circuit loop — count every item where `apply(f, [x]) !== false`; a truthy-but-not-`true` return still counts), expressed with the vector family's own check stack — inline arity `vector-count expects 2 arguments, got <n>` + `checkCallableB('vector-count', f)` (line 532 — **f checked FIRST**, the iteration family's f-first convention, which Racket's `(vector-count proc vec)` agrees with) + `checkVectorArg('vector-count', v)` (line 197) + the v0.32 `v.items === undefined` guard — the §v0.32 `vectorIndexFn` / §v0.33 `vectorMapFn` precedent of expressing the higherOrder check order with the vector family's inline helpers instead of the factory (the factory's `Array.isArray(lst)` check cannot accept a Vector), **`vector-member`** (a new entry: the vector sibling of the list-side `member` (line 681) — `memberFn`'s shape where the **collection is the only type-checked argument** (`x` is never checked — the member precedent) and the match test is the exported `deepEqual` (line 165 — **NOT** `eqValues`, which `memq` uses separately); Racket's `(vector-member v vec)` is value-first, matching `member(x lst)`'s value-first order; inline arity `vector-member expects 2 arguments, got <n>` + `checkVectorArg('vector-member', v)` (line 197) + the v0.32 `v.items === undefined` guard + `memberFn`'s deepEqual scan returning the **first matching index** or `false` (an index of `0` renders as `0`, never `#f` — the §v0.32 `listIndexFn` line 1337 precedent)), and **`subset?`** (a new entry: the predicate sibling of §v0.31 `union`/`intersection`/`difference` — reuses the v0.31 set-op helper pair `listArity('subset?', args, 2)` + `checkListArg('subset?', '', a)` then `checkListArg('subset?', '', b)` (a-then-b, the pinned union/intersection/difference order) with the body `a.every((el) => b.some((y) => deepEqual(el, y)))` — `intersectionFn`'s `b.some` via `deepEqual` matching rule (line 1292); no dedupe needed (set semantics — duplicates in `a` do not change the answer); returns a plain JS boolean (`#t`/`#f`)) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.34 remain in force verbatim; this section extends §3.10 (builtin table: 183 → 186 entries); it adds no new value class, no new `format` case, no new error phase (every v0.35 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.34.

**Files touched by v0.35** (every other path in the tree stays byte-identical to v0.34):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (183 → 186: `'vector-count': vectorCountFn,` · `'vector-member': vectorMemberFn,` · `'subset?': subsetQFn,`); the 183 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new entries follow the §v0.20–§v0.34 named-const precedent — `vectorCountFn` (inline arity `vector-count expects 2 arguments, got <n>` + `checkCallableB('vector-count', f)` (line 532, f BEFORE v) + `checkVectorArg('vector-count', v)` (line 197) + the v0.32 `v.items === undefined` guard + `countFn`'s no-short-circuit count body (line 559: `let n = 0; for (const x of items) { if (apply(f, [x]) !== false) n++; } return n;` — a truthy-but-not-`true` apply result still counts)), `vectorMemberFn` (inline arity `vector-member expects 2 arguments, got <n>` + `checkVectorArg('vector-member', v)` (line 197 — `x` never checked, the memberFn precedent) + the v0.32 guard + `memberFn`'s deepEqual scan (line 685) returning the first index or `false`), `subsetQFn` (`listArity('subset?', args, 2)` + `checkListArg('subset?', '', a)` then `checkListArg('subset?', '', b)` + `a.every((el) => b.some((y) => deepEqual(el, y)))`); **no import changes** — `SxprError`, `format`, `Closure` and `apply` are already imported (lines 1–4) and `checkCallableB` (line 532), `checkVectorArg` (line 197), `deepEqual` (line 165), `listArity` (line 100) and `checkListArg` (line 112) are this module's own helpers |
| `test/vectorcount.test.js` | create — the §v0.35.1/§v0.35.2 battery: `vector-count` value rows (`(number? (vector 1 (quote a) 2))` → `2`; `(number? (vector))` → `0`; `(number? (vector (quote a)))` → `0`; `(even? (vector 1 2 3 4))` → `2`) + error rows (`(number?)` → `vector-count expects 2 arguments, got 1`; `(5 (vector))` → `...expects a function, got 5` — f checked before v; `(number? 5)` → `...expects a vector, got 5`; `(number? (quote (1)))` → `...got (1)`) AND `vector-member` value rows (`((quote b) (vector (quote a) (quote b) (quote c)))` → `1`; `((quote z) (vector (quote a)))` → `#f`; `(1 (vector 1 1))` → `0` — first match; `("a" (vector (quote a)))` → `#f` — deepEqual distinguishes the string from the Sym; `((quote a) (vector))` → `#f`) + error rows (`((quote a))` → `vector-member expects 2 arguments, got 1`; `((quote a) 5)` → `...expects a vector, got 5`; `((quote a) (quote (a)))` → `...got (a)`) — all via direct + `runSource` (the §v0.32 `test/index.test.js` shape; state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/subset.test.js` | create — the §v0.35.3 battery: value rows (`((quote (1 2)) (quote (1 2 3)))` → `#t`; `((quote (1 4)) (quote (1 2 3)))` → `#f`; `((quote ()) (quote ()))` → `#t` — every on empty is true; `((quote ()) (quote (1)))` → `#t`; `((quote (1)) (quote ()))` → `#f`; `((quote (1 1)) (quote (1)))` → `#t` — duplicates ignored; `((quote (a)) (list "a"))` → `#f` — deepEqual distinguishes) + error rows (`((quote (1)))` → `subset? expects 2 arguments, got 1`; `(5 (quote (1)))` → `subset? expects a list, got 5` — a checked first; `((quote (1)) 5)` → `...got 5`; `((quote (1)) (quote (2)) 3)` → `...got 3`) — all via direct + `runSource` |
| `examples/v35.sxpr` | create — the §v0.35.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.34 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.34 precedent) |

**Name-collision check (re-verified against the current 183-key table).** All three names — `vector-count`, `vector-member`, `subset?` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here by importing the shipped table and enumerating its 183 keys (the §v0.26/§v0.30/§v0.34 method): the vector family carries `vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index`/`vector-map`/`vector-for-each`/`vector-append` (plus `list->vector`) with **no `vector-count`** and **no `vector-member`**; the list family carries `member`/`memq`/`assq`/`assoc`/`union`/`intersection`/`difference`/`dedupe`/`flatten`/`partition`/`group-by`/`zip`/`replicate`/`range` (plus `cons`/`car`/`cdr`/`list`/`length`/`list-ref`/`reverse`/`append`/`take`/`drop`/`last`/`member?`/`remove`/`list-set!`/`list-copy`/`list-tail`/`list->string`/`list-index`) with **no `subset?`**. This confirms the orchestrator's check of the 183-key table (the vector family has vector/vector?/vector-length/vector-ref/vector-set!/vector-copy/vector-fill!/vector->list/vector-empty?/vector-index/vector-map/vector-for-each but no vector-count and no vector-member; the list family has member/memq/assq/assoc/union/intersection/difference/dedupe/flatten/partition/group-by/zip/replicate/range but no subset?). The three new keys add no aliasing and change no existing lookup. Table count: 183 → 186.

**ALIAS CONVENTION.** v0.35 ships exactly three keys — `vector-count`, `vector-member`, `subset?` — with no alternate twins, following the §v0.23–§v0.34 single-key precedent (the codebase carries no mandatory alias rule). All three are quoted in the table exactly as `'vector-index': vectorIndexFn,` is spelled: `'vector-count': vectorCountFn,` · `'vector-member': vectorMemberFn,` · `'subset?': subsetQFn,`. `vector-count` is **NOT** an alias of §v0.1 `count` — `count` takes `(f list)`; `vector-count` takes `(f v)` and iterates a `Vector`'s items (the §v0.33 `vector-map`-beside-`map` precedent). `vector-member` is **NOT** an alias of §v0.12 `member` — `member` takes `(x lst)` and returns the matching TAIL; `vector-member` takes `(x v)` and returns the matching INDEX (Racket's `(vector-member v vec)` return shape; the §v0.32 `memq`-beside-`member` and `vector-index`-beside-`list-index` coexistence precedents). `subset?` is **NOT** an alias of §v0.12 `member?` — `member?` tests one value's presence in one list; `subset?` tests whether every element of one list appears in another (the §v0.31 set-op family's predicate sibling).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.15 — the higherOrder factory (line 538) — the check order vectorCountFn mirrors
//   with the vector family's own helpers (arity → checkCallableB f BEFORE the
//   collection → collection check → fn(f, lst)); the factory's `Array.isArray(lst)`
//   check cannot accept a Vector, so vector-count is the vectorIndexFn/vectorMapFn
//   pattern — inline arity + checkCallableB + checkVectorArg — not a factory call.
//   higherOrder itself stays byte-identical:
function higherOrder(name, fn) { // arity → f → lst → operation (the takeDrop factory shape)
  return (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `${name} expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    checkCallableB(name, f); // f checked BEFORE lst — pinned
    if (!Array.isArray(lst)) throw new SxprError('builtin', `${name} expects a list, got ${format(lst)}`);
    return fn(f, lst);
  };
}

// v0.15 — countFn (line 559) — the no-short-circuit counting body vectorCountFn
//   copies over v.items (every item whose apply result is `!== false` counts — a
//   truthy-but-not-`true` return still counts; the `!== false` comparison
//   existsFn/allFn/findFn/countFn share). countFn stays byte-identical:
const countFn = higherOrder('count', (f, lst) => {
  let n = 0;
  for (const x of lst) { if (apply(f, [x]) !== false) n++; } // no short-circuit — f runs on every element
  return n; // empty list → 0
});

// v0.14 — the builtin-phase callable check (line 532 — the exact v0.11 handler-push!
//   contract; NOT checkFunction — that helper's `expects a function as its first
//   argument` shape belongs to map/filter/fold). vectorCountFn calls it with
//   'vector-count' — the name replaced, the wording `a function` verbatim, f checked
//   BEFORE v (the higherOrder line 542 order; Racket's (vector-count proc vec)
//   agrees). checkCallableB itself stays byte-identical:
function checkCallableB(name, v) {
  if (!(typeof v === 'function' || v instanceof Closure)) {
    throw new SxprError('builtin', `${name} expects a function, got ${format(v)}`);
  }
}

// v0.10 — checkVectorArg (line 197) — the vector family's type-check wording
//   vectorCountFn/vectorMemberFn call with their names — `vector-count expects a
//   vector, got <formatted>` / `vector-member expects a vector, got <formatted>`.
//   checkVectorArg itself stays byte-identical:
function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }

// v0.32 — the v.items === undefined guard (vectorIndexFn line 1351; reused verbatim
//   by vectorMapFn line 1378, vectorForEachFn line 1393, vectorAppendFn line 1411) —
//   `new Vector()` with no argument leaves items undefined (the ast.js constructor
//   takes no default and stays byte-identical to v0.34):
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined

// v0.12 — memberFn (line 681) — the collection-only check + deepEqual scan
//   vectorMemberFn mirrors (x is NEVER type-checked — the collection is the only
//   checked arg; the match test is the exported deepEqual — NOT eqValues, which
//   memq uses separately). memberFn returns the matching TAIL; vector-member
//   returns the matching INDEX (Racket's (vector-member v vec) shape — the
//   listIndexFn line 1337 `0 renders as 0` precedent). memberFn stays byte-identical:
const memberFn = (args) => {
  listArity('member', args, 2); // `member expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('member', '', lst); // `member expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i); // first equal? match — the §v0.12 member? matching rule
  }
  return false; // absent (or empty list) → #f
};

// v0.6/v0.11 — the exported deepEqual (line 165) — the comparator memberFn's scan
//   uses and subsetQFn's body reuses (`b.some((y) => deepEqual(el, y))` —
//   intersectionFn's matching rule at line 1292). The v0.35 brief cites deepEqual at
//   "line 669" — line 669 is eqValues (the §v0.17 comparator eqFn/memqFn/assqFn
//   call, whose comment names deepEqual); the codebase truth is deepEqual at line
//   165 (documented in the §v0.35.5 note). deepEqual stays byte-identical:
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
  return false;
}

// v0.2 — the set-op helper pair unionFn/intersectionFn/differenceFn use (lines
//   100–116) and subsetQFn reuses with its name — `subset? expects 2 arguments,
//   got <n>` / `subset? expects a list, got <formatted>` (a BEFORE b — the pinned
//   order at line 1270). Both helpers stay byte-identical:
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.31 — unionFn (line 1267) — the a-then-b check order subsetQFn copies; and
//   intersectionFn (line 1283) — whose `b.some((y) => deepEqual(el, y))` filter
//   predicate (line 1292) is subsetQFn's matching rule. Both stay byte-identical:
const unionFn = (args) => {
  listArity('union', args, 2); // `union expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkListArg('union', '', a); // a BEFORE b — pinned; `union expects a list, got <format(a)>`
  checkListArg('union', '', b); // `union expects a list, got <format(b)>` — same wording
  const out = [];
  for (const el of [...a, ...b]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el); // dedupeFn's keep-first body, verbatim
  }
  return out; // NEW array; equivalent to (dedupe (append a b))
};
```

### v0.35.1 `vector-count` — count vector items satisfying f (src/builtins.js)

`(vector-count f v)` — exactly two arguments (else `builtin: vector-count expects 2 arguments, got <n>` — the vector family's inline arity, the `vectorRefFn` line 243 wording with the name replaced); then `f` must be callable (else `builtin: vector-count expects a function, got <formatted>` — `checkCallableB` at line 532 with the name replaced; **`f` checked BEFORE `v`** — the §v0.15 `higherOrder` f-first convention (line 538/542) that `vectorIndexFn` (line 1349) and `vectorMapFn` (line 1376) follow, and Racket's `(vector-count proc vec)` agrees with — so `(vector-count 5 5)` reports the function error, never the vector error); then `v` must be a `Vector` (else `builtin: vector-count expects a vector, got <formatted>` — `checkVectorArg` at line 197 with the name replaced). The body applies the v0.32 `v.items === undefined ? [] : v.items` guard (the `vectorIndexFn` line 1351 precedent — `new Vector()` with no argument leaves `items` undefined; the `Vector` constructor at `src/ast.js` takes no default and stays byte-identical) and then runs `countFn`'s exact no-short-circuit count (line 559): `let n = 0; for (const x of items) { if (apply(f, [x]) !== false) n++; } return n;` — `f` runs on EVERY item (no early exit) and any non-`false` return counts (a truthy-but-not-`true` value such as `"s"` or `0` counts — the `!== false` comparison `allFn`/`existsFn`/`findFn`/`countFn` share). `f`'s errors propagate unchanged (the v0.20 `apply`/`vectorMapFn` precedent). The vector sibling of §v0.1 `count` — `count` takes `(f list)`; `vector-count` takes `(f v)` and iterates a `Vector`'s items (the §v0.33 `vector-map`-beside-`map` precedent).

**Reference implementation (a new module const appended after `hashForEachFn` at line 1453; the §v0.20–§v0.34 named-const precedent — existing entries byte-identical):**

```js
// v0.35 — vector-count (the vector sibling of §v0.1 count). The vector family's
// inline-arity shape — vectorIndexFn's wording (line 1346) with the name replaced:
// `vector-count expects 2 arguments, got <n>` — then checkCallableB('vector-count',
// f) (f BEFORE v — the higherOrder precedent (line 532), the v0.32 vector-index /
// v0.33 vector-map precedent; Racket's (vector-count proc vec) agrees), then
// checkVectorArg('vector-count', v) (the §v0.10 helper at line 197), then the v0.32
// v.items === undefined guard, then countFn's no-short-circuit count (line 559)
// over v.items — a truthy-but-not-true apply result still counts (the !== false
// rule):
const vectorCountFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-count expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [f, v] = args;
  checkCallableB('vector-count', f); // f BEFORE v — the higherOrder precedent (line 532); `vector-count expects a function, got <format(f)>`
  checkVectorArg('vector-count', v); // `vector-count expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 precedent (the ast.js constructor takes no default and stays byte-identical to v0.34)
  let n = 0;
  for (const x of items) { if (apply(f, [x]) !== false) n++; } // countFn's body (line 559) — no short-circuit; f runs on every item
  return n; // empty vector → 0
};
```

**Pinned value rows.** `(number? (vector 1 (quote a) 2))` → `2` (two numbers and one Sym — the no-short-circuit loop visits all three items) · `(number? (vector))` → `0` (empty vector — the `countFn` empty-list → `0` precedent) · `(number? (vector (quote a)))` → `0` (a one-Sym vector — `f` returns false on the only item) · `(even? (vector 1 2 3 4))` → `2` (`2` and `4`) · `(display (vector-count number? (vector 1 (quote a) 2)))` prints `2`.

**Pinned error rows.** `(vector-count number?)` → `builtin: vector-count expects 2 arguments, got 1` · `(vector-count 5 (vector))` → `builtin: vector-count expects a function, got 5` (**f checked before v** — the arity passes, `checkCallableB` fires and `checkVectorArg` never runs; `(vector-count 5 5)` reports the same function error) · `(vector-count number? 5)` → `builtin: vector-count expects a vector, got 5` · `(vector-count number? (quote (1)))` → `builtin: vector-count expects a vector, got (1)` (a list is not a Vector — `format` renders `(1)`).

### v0.35.2 `vector-member` — find a value's index in a vector (src/builtins.js)

`(vector-member x v)` — exactly two arguments (else `builtin: vector-member expects 2 arguments, got <n>` — the vector family's inline arity, the `vectorRefFn` line 243 wording with the name replaced; `memberFn` uses `listArity`, whose 2-arg wording is byte-identical — the vector family's inline-arity precedent replaces it, the `vector-copy`/`vector-fill!`/`vector-index`/`vector-map` pattern); then `v` must be a `Vector` (else `builtin: vector-member expects a vector, got <formatted>` — `checkVectorArg` at line 197 with the name replaced). **`x` is NEVER type-checked** — the `memberFn` precedent (line 681: the collection is the only checked argument; any value — number, string, Sym, list, Vector, closure — is a legal `x`; `(vector-member 5 (vector))` is a value row → `#f`, not an error). The match test is the exported `deepEqual` (line 165 — **NOT** `eqValues`, which `memq` uses separately; the `member`-vs-`memq` split applies here: `vector-member` is the `member` sibling). Racket's `(vector-member v vec)` is value-first, matching `member(x lst)`'s value-first order — the value comes first, the collection second. The body applies the v0.32 `v.items === undefined ? [] : v.items` guard and then runs `memberFn`'s scan (line 685): the FIRST index whose item is `deepEqual` to `x` is returned; no match (or an empty vector) returns `false` → `#f`. An index of `0` renders as `0`, never `#f` (the `listIndexFn` line 1337 precedent — `0 !== false`). Unlike `member` (which returns the matching TAIL), `vector-member` returns the INDEX — Racket's `(vector-member v vec)` return shape (the `vector-index`-beside-`list-index` precedent).

**Reference implementation (appended after `vectorCountFn`):**

```js
// v0.35 — vector-member (the vector sibling of §v0.12 member). The vector family's
// inline-arity shape — vectorRefFn's wording (line 243) with the name replaced:
// `vector-member expects 2 arguments, got <n>` — then checkVectorArg('vector-member',
// v) (the §v0.10 helper at line 197; x is NEVER type-checked — the memberFn
// precedent at line 681, the collection is the only checked arg), then the v0.32
// v.items === undefined guard, then memberFn's deepEqual scan (line 685 — the
// exported deepEqual at line 165, NOT eqValues, which memq uses separately)
// returning the FIRST matching index or false (Racket's (vector-member v vec)
// value-first order and index return; index 0 renders as `0` — the listIndexFn
// line 1337 precedent):
const vectorMemberFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `vector-member expects 2 arguments, got ${args.length}`); // the vector family's inline arity — vectorRefFn's wording (line 243), name replaced
  const [x, v] = args;
  checkVectorArg('vector-member', v); // `vector-member expects a vector, got <format(v)>` — the §v0.10 helper (line 197), name replaced; x never checked
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 precedent
  for (let i = 0; i < items.length; i++) {
    if (deepEqual(items[i], x)) return i; // first deepEqual match — memberFn's scan rule (line 685); returns the INDEX (Racket's (vector-member v vec)), not the tail
  }
  return false; // absent (or empty vector) → #f
};
```

**Pinned value rows.** `((quote b) (vector (quote a) (quote b) (quote c)))` → `1` · `((quote z) (vector (quote a)))` → `#f` · `(1 (vector 1 1))` → `0` (first match — the scan stops at index 0 and `0` renders as `0`, never `#f`) · `("a" (vector (quote a)))` → `#f` (`deepEqual` distinguishes the string `"a"` from the Sym `a` — line 166's `a === b` rule and line 167's Sym-vs-Sym rule both fail) · `((quote a) (vector))` → `#f` (empty vector) · `(display (vector-member (quote b) (vector (quote a) (quote b) (quote c))))` prints `1`.

**Pinned error rows.** `((quote a))` → `builtin: vector-member expects 2 arguments, got 1` · `((quote a) 5)` → `builtin: vector-member expects a vector, got 5` · `((quote a) (quote (a)))` → `builtin: vector-member expects a vector, got (a)` (a list is not a Vector — `format` renders `(a)`). (`x` itself is never checked — `(vector-member 5 (vector))` is a value row → `#f`, not an error.)

### v0.35.3 `subset?` — is a a subset of b (src/builtins.js)

`(subset? a b)` — exactly two arguments (else `builtin: subset? expects 2 arguments, got <n>` — the v0.2 `listArity` helper, the union/intersection/difference wording with the name replaced); then `a` must be a list (else `builtin: subset? expects a list, got <formatted>` — the v0.2 `checkListArg` helper with `pos` empty, **`a` checked BEFORE `b`** — the pinned order at unionFn line 1270 / intersectionFn line 1286 / differenceFn line 1302), then `b` likewise (`builtin: subset? expects a list, got <formatted>` — same wording; so `(subset? 5 5)` reports `got 5` from `a`). The body is `a.every((el) => b.some((y) => deepEqual(el, y)))` — `intersectionFn`'s matching rule (line 1292's `b.some((y) => deepEqual(el, y))` predicate) applied as a predicate; **no dedupe** is needed (set semantics — duplicates in `a` do not change the answer: `(subset? (quote (1 1)) (quote (1)))` → `#t`). Returns a plain JS boolean — `#t`/`#f` via `format`. `every` on an empty `a` is vacuously true: `(subset? (quote ()) (quote ()))` → `#t` and `(subset? (quote ()) (quote (1)))` → `#t`; `(subset? (quote (1)) (quote ()))` → `#f`. The predicate sibling of §v0.31 `union`/`intersection`/`difference` (the §v0.28 `string-empty?`-beside-`null?` named-predicate precedent applied to the set-op family).

**Reference implementation (appended after `vectorMemberFn`):**

```js
// v0.35 — subset? (the predicate sibling of §v0.31 union/intersection/difference).
// The v0.31 set-op helper pair — listArity('subset?', args, 2) +
// checkListArg('subset?', '', a) then checkListArg('subset?', '', b) (a BEFORE b —
// the pinned union/intersection/difference order, lines 1270/1286/1302) — with the
// body a.every((el) => b.some((y) => deepEqual(el, y))): intersectionFn's matching
// rule (line 1292's b.some via the exported deepEqual at line 165). No dedupe —
// set semantics; duplicates in a do not change the answer. Returns a plain JS
// boolean (#t/#f):
const subsetQFn = (args) => {
  listArity('subset?', args, 2); // `subset? expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkListArg('subset?', '', a); // a BEFORE b — pinned; `subset? expects a list, got <format(a)>`
  checkListArg('subset?', '', b); // `subset? expects a list, got <format(b)>` — same wording
  return a.every((el) => b.some((y) => deepEqual(el, y))); // intersectionFn's matching rule; no dedupe needed (set semantics)
};
```

**Pinned value rows.** `((quote (1 2)) (quote (1 2 3)))` → `#t` · `((quote (1 4)) (quote (1 2 3)))` → `#f` (`4` absent from `b`) · `((quote ()) (quote ()))` → `#t` (every on empty is true) · `((quote ()) (quote (1)))` → `#t` · `((quote (1)) (quote ()))` → `#f` · `((quote (1 1)) (quote (1)))` → `#t` (duplicates ignored — set semantics) · `((quote (a)) (list "a"))` → `#f` (`deepEqual` distinguishes the Sym `a` from the string `"a"`) · `(display (subset? (quote (1 2)) (quote (1 2 3))))` prints `#t`.

**Pinned error rows.** `((quote (1)))` → `builtin: subset? expects 2 arguments, got 1` · `(5 (quote (1)))` → `builtin: subset? expects a list, got 5` (**a checked first** — `b`'s check never runs; `(subset? 5 5)` reports the same) · `((quote (1)) 5)` → `builtin: subset? expects a list, got 5` (`a` valid, `b` bad) · `((quote (1)) (quote (2)) 3)` → `builtin: subset? expects 2 arguments, got 3`.

### v0.35.4 Exact-errors table (every v0.35 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('vector-count')([env.get('number?')])` | `builtin: vector-count expects 2 arguments, got 1` |
| builtin | `env.get('vector-count')([env.get('number?'), new Vector([1]), 5])` | `builtin: vector-count expects 2 arguments, got 3` |
| builtin | `env.get('vector-count')([])` | `builtin: vector-count expects 2 arguments, got 0` |
| builtin | `env.get('vector-count')([5, new Vector()])` | `builtin: vector-count expects a function, got 5` (`f` checked BEFORE `v` — the higherOrder line 542 order; `checkVectorArg` never runs) |
| builtin | `env.get('vector-count')([5, 5])` | `builtin: vector-count expects a function, got 5` (both args bad — `f`'s error wins) |
| builtin | `env.get('vector-count')([env.get('number?'), 5])` | `builtin: vector-count expects a vector, got 5` |
| builtin | `env.get('vector-count')([env.get('number?'), [1]])` | `builtin: vector-count expects a vector, got (1)` (a list is not a Vector — `format` renders `(1)`) |
| builtin | `env.get('vector-member')([new Sym('a')])` | `builtin: vector-member expects 2 arguments, got 1` |
| builtin | `env.get('vector-member')([new Sym('a'), new Vector(), 5])` | `builtin: vector-member expects 2 arguments, got 3` |
| builtin | `env.get('vector-member')([])` | `builtin: vector-member expects 2 arguments, got 0` |
| builtin | `env.get('vector-member')([new Sym('a'), 5])` | `builtin: vector-member expects a vector, got 5` (`x` is never checked — the collection is the only checked arg) |
| builtin | `env.get('vector-member')([new Sym('a'), [new Sym('a')]])` | `builtin: vector-member expects a vector, got (a)` (a list is not a Vector — `format` renders `(a)`) |
| builtin | `env.get('vector-member')([5, new Vector()])` | **no error** — returns `false` → `#f` (`x` is any value — the memberFn precedent; this is a value row, not an error row) |
| builtin | `env.get('subset?')([[1]])` | `builtin: subset? expects 2 arguments, got 1` |
| builtin | `env.get('subset?')([[1], [2], 3])` | `builtin: subset? expects 2 arguments, got 3` |
| builtin | `env.get('subset?')([])` | `builtin: subset? expects 2 arguments, got 0` |
| builtin | `env.get('subset?')([5, [1]])` | `builtin: subset? expects a list, got 5` (`a` checked FIRST — the unionFn line 1270 order; `b`'s check never runs) |
| builtin | `env.get('subset?')([5, 5])` | `builtin: subset? expects a list, got 5` (both args bad — `a`'s error wins) |
| builtin | `env.get('subset?')([[1], 5])` | `builtin: subset? expects a list, got 5` (`a` valid, `b` bad) |

(All v0.35 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(vector-count number? 5)`, `(vector-member (quote a) 5)` or `(subset? 5 (quote (1)))` reach the table entries and produce the same messages as the direct calls above. `vector-count` composes the vector family's inline arity (the `vectorRefFn` line 243 shape) + `checkCallableB` (line 532, f first) + `checkVectorArg` (line 197) — zero new wording; `vector-member` composes the same inline arity + `checkVectorArg` (`x` never checked — the memberFn precedent); `subset?` composes the v0.2 `listArity`/`checkListArg` pair (the v0.31 set-op wording with the name replaced). `f`-call errors in `vector-count` propagate unchanged (the v0.20 `apply`/`vectorMapFn` precedent).)

### v0.35.5 `examples/v35.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.35 brief — do not alter it. File content (pinned):

```
; v35.sxpr — v0.35 feature tour (SPEC.md §v0.35)
; Run: node bin/sxpr.js examples/v35.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; 2
; 0
; 0
; 1
; #f
; #t
; #f
; #t

(display (vector-count number? (vector 1 (quote a) 2)))
(display (vector-count number? (vector)))
(display (vector-count number? (vector (quote a))))
(display (vector-member (quote b) (vector (quote a) (quote b) (quote c))))
(display (vector-member (quote z) (vector (quote a))))
(display (subset? (quote (1 2)) (quote (1 2 3))))
(display (subset? (quote (1 4)) (quote (1 2 3))))
(display (subset? (quote ()) (quote ())))
(define v35 (vector 1 2))
```

Derivation notes: line 1 `(vector-count number? (vector 1 (quote a) 2))` → items `[1, a, 2]` — `number?` returns true on `1`, false on `a`, true on `2` → `2` (the no-short-circuit loop visits all three); line 2 empty vector → `0`; line 3 one-Sym vector → `0`; line 4 `(vector-member (quote b) (vector (quote a) (quote b) (quote c)))` → index `1`; line 5 `z` absent → `#f`; line 6 `(1 2)` ⊆ `(1 2 3)` → `#t`; line 7 `4` absent from `b` → `#f`; line 8 empty ⊆ empty → `#t` (every on empty is true); line 9 `(define v35 (vector 1 2))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.35 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`: `vector-count` reproduces under the vector family's inline-arity + `checkCallableB` (f first) + `checkVectorArg` + v0.32 guard shape with `countFn`'s no-short-circuit body (line 559); `vector-member` reproduces under `memberFn`'s collection-only check + `deepEqual` scan (lines 681/685) returning the index (Racket's `(vector-member v vec)` shape); `subset?` reproduces under the v0.31 `listArity`/`checkListArg` pair + `intersectionFn`'s `b.some` via `deepEqual` matching rule (line 1292); and the 8-line stdout matches the brief's pinned block exactly. **Zero semantic corrections this round** (the §v0.28/§v0.31/§v0.32/§v0.33/§v0.34 precedent) — no brief claim contradicted the shipped code. One line-reference note (the codebase-wins lesson applied to a citation, not a value): the brief cites `deepEqual` at "line 669" — line 669 is `eqValues` (the §v0.17 comparator `eqFn`/`memqFn`/`assqFn` call, whose comment at lines 667–668 names `deepEqual`); the exported `deepEqual` that `memberFn` and `subsetQFn` use is at line 165. The brief's substance — `member`/`vector-member` match via `deepEqual`, NOT `eqValues` (`memq` exists separately for `eqValues`) — is confirmed. The name-collision check was re-run against the shipped 183-key table and confirmed all three names absent (table count 183 → 186). The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`) are unchanged and none of them touches v0.35.

### v0.35.6 v0.1–v0.34 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.34 precedent); `checkCallableB`, `checkVectorArg`, `deepEqual`, `listArity`, `checkListArg`, `Vector`, `Sym` and the `apply` import are reused with their exact templates, not refactored.
- `test/vectorcount.test.js` / `test/subset.test.js`: created in v0.35 — the §v0.35.1–§v0.35.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/vector.test.js` / `test/vext.test.js` / `test/vectormap.test.js` / `test/vectorappend.test.js` / `test/index.test.js` / `test/collectionempty.test.js`: the vector family (`vector`/`vector?`/`vector-length`/`vector-ref`/`vector-set!`/`vector-copy`/`vector-fill!`/`vector->list`/`vector-empty?`/`vector-index`/`vector-map`/`vector-for-each`/`vector-append`) is byte-identical → pass; `checkVectorArg` and the `v.items === undefined` guard pattern each gain new callers, not a change.
- `test/higher.test.js`: `countFn` (line 559) and the `higherOrder` factory (line 538) stay byte-identical — `vectorCountFn` copies `countFn`'s body but does not call the factory (the factory's `Array.isArray(lst)` check cannot accept a Vector — the §v0.32 `vectorIndexFn` precedent) → pass.
- `test/memq.test.js` / `test/equal.test.js` / `test/eq.test.js`: `memberFn` (line 681), `deepEqual` (line 165) and `eqValues` (line 669) stay byte-identical → pass; `vectorMemberFn` reuses `deepEqual` (the member rule), not `eqValues` (the memq rule).
- `test/setops.test.js`: `unionFn`/`intersectionFn`/`differenceFn` and the `listArity`/`checkListArg` pair (lines 100–116) stay byte-identical → pass; `subsetQFn` reuses the pair and `intersectionFn`'s matching rule, not a refactor.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `vector-count`, `vector-member`, `subset?` in sorted position (the §v0.12–§v0.34 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`); `Vector`/`Sym` are imported from `../src/ast.js` directly (the §v0.32 `test/index.test.js` / §v0.33 `test/vectormap.test.js` import precedent) — no barrel change.

## v0.36 — foldr, append-map, filter-map

**Scope.** v0.36 adds exactly three features — **`foldr`** (a new `BUILTIN_TABLE` entry, 186 → 189: the right-fold sibling of §v0.1 `fold` — the table's inline `fold` lambda at line 1616 — mirroring its exact check stack (`listArity('foldr', args, 3)` + `checkFunction('foldr', args[0])` (`f` checked FIRST; **`init` (`args[1]`) is NEVER type-checked** — the `fold` precedent at line 1620: `(foldr cons 0 (quote ()))` returns `0` with no error) + `checkListArg('foldr', 'third', args[2])` (the `checkListArg` `'third'`-positional wording copied from the file)) and then the right fold — `acc = init`, walk `args[2]` from the LAST element down to the FIRST, `acc = apply(f, [x, acc])` at each step (`fold`'s `[x, acc]` call order preserved — Racket's `foldr` proc takes `(element accumulator)`) — and return `acc`), **`append-map`** (a new entry: Racket's `append-map` — map, then concatenate the list results; mirrors the table's inline `map` lambda at line 1604 exactly (`listArity('append-map', args, 2)` + `checkFunction('append-map', args[0])` + `checkListArg('append-map', 'second', args[1])`) and validates EVERY result with `checkListArg`'s `'<name> expects a list, got <formatted>'` wording applied to `f`'s RESULT — `if (!Array.isArray(r)) throw new SxprError('builtin', 'append-map expects a list, got ' + format(r))` — documented as new-in-v0.36: **the only place the dialect validates a function's return value**, because concatenation requires it), and **`filter-map`** (a new entry: Racket's `filter-map` — map, then keep the truthy RESULTS, unlike `filter` (line 1610), which keeps the ELEMENTS `f` accepted; mirrors `map`'s stack (`listArity('filter-map', args, 2)` + `checkFunction('filter-map', args[0])` + `checkListArg('filter-map', 'second', args[1])`) and applies `filter`'s own `!== false` truthiness rule (line 1614; only `#f` is falsy — the v0.2 `if` rule) to the RESULTS — a truthy-but-not-`true` result like `0` is kept) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.35 remain in force verbatim; this section extends §3.10 (builtin table: 186 → 189 entries); it adds no new value class, no new `format` case, no new error phase (every v0.36 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.35.

**Files touched by v0.36** (every other path in the tree stays byte-identical to v0.35):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (186 → 189: `'foldr': foldrFn,` · `'append-map': appendMapFn,` · `'filter-map': filterMapFn,` after `'subset?': subsetQFn,` at line 1843); the 186 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks; the new consts append after `subsetQFn` (line 1510) per the §v0.20–§v0.35 named-const precedent — `foldrFn` (`listArity('foldr', args, 3)` + `checkFunction('foldr', args[0])` + `checkListArg('foldr', 'third', args[2])` + `let acc = args[1]; for (let i = args[2].length - 1; i >= 0; i--) { acc = apply(args[0], [args[2][i], acc]); } return acc;`), `appendMapFn` (`listArity('append-map', args, 2)` + `checkFunction('append-map', args[0])` + `checkListArg('append-map', 'second', args[1])` + per-result `Array.isArray` check with checkListArg's `expects a list, got <formatted>` wording + `out.push(...r)` concat), `filterMapFn` (`listArity('filter-map', args, 2)` + `checkFunction('filter-map', args[0])` + `checkListArg('filter-map', 'second', args[1])` + `if (r !== false) out.push(r)` — filter's own truthiness rule applied to the results); **no import changes** — `SxprError`, `format` and `apply` are already imported (lines 1–4) and `listArity` (line 100), `checkFunction` (line 118) and `checkListArg` (line 112) are this module's own helpers |
| `test/foldr.test.js` | create — the §v0.36.1 battery: value rows (`(cons (quote ()) (quote (a b c)))` → `"(a b c)"`; `(+ 0 (quote (1 2 3)))` → `6`; `(- 0 (quote (1 2 3)))` → `2`; `(cons (quote ()) (quote ()))` → `"()"`; `(+ 5 (quote (1 2)))` → `8`; the init-never-checked row `(cons 0 (quote ()))` → `0`; the fold-vs-foldr contrast rows `(fold - 0 (quote (1 2 3)))` → `2` — the shipped left-fold value, NOT the brief's `1` (§v0.36.5 note 1) — plus `(fold cons (quote ()) (quote (a b c)))` → `"(c b a)"` vs `(foldr cons (quote ()) (quote (a b c)))` → `"(a b c)"`) + error rows (`((quote ()))` → `foldr expects 3 arguments, got 2`; `((quote ()) (quote ()) 5)` → `...got 4`; `(5 (quote ()) (quote ()))` → `...expects a function as its first argument, got 5`; `((quote ()) 5)` → `...expects a list as its third argument, got 5`) — all via direct + `runSource` (state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/mapops.test.js` | create — the §v0.36.2 + §v0.36.3 batteries: `append-map` value rows (`((lambda (x) (list x x)) (quote (1 2)))` → `"(1 1 2 2)"`; `((lambda (x) (quote ())) (quote (a b)))` → `"()"`; `((lambda (x) (quote ())) (quote ()))` → `"()"`; `((lambda (x) (list x)) (quote (a b c)))` → `"(a b c)"`) + error rows (`(number? (quote (1)))` → `append-map expects a list, got #t` — the result-validation row; `((lambda (x) (quote ())))` → `...2 arguments, got 1`; `(5 (quote ()))` → `...a function as its first argument, got 5`; `((lambda (x) (quote ())) 5)` → `...a list as its second argument, got 5`) AND `filter-map` value rows (`((lambda (x) (if (number? x) x #f)) (quote (1 a 2)))` → `"(1 2)"`; `((lambda (x) (if (number? x) x #f)) (quote (a b)))` → `"()"`; `((lambda (x) (if (number? x) 0 #f)) (quote (1 a)))` → `"(0)"` — result `0` is truthy → kept; `(number? (quote (1 a 2)))` → `"(#t #t)"`) + error rows (`((lambda (x) (quote ())))` → `filter-map expects 2 arguments, got 1`; `(5 (quote ()))` → `...a function as its first argument, got 5`; `((lambda (x) (quote ())) 5)` → `...a list as its second argument, got 5`) — all via direct + `runSource` |
| `examples/v36.sxpr` | create — the §v0.36.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.35 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.35 precedent) |

**Name-collision check (re-verified against the current 186-key table).** All three names — `foldr`, `append-map`, `filter-map` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against `src/builtins.js` (the §v0.26/§v0.30/§v0.34 method): a full-file scan finds zero occurrences of `foldr`, `append-map` or `filter-map` — and zero of the camelCase const names `foldrFn`/`appendMapFn`/`filterMapFn` — anywhere in the module; the table carries `fold` (the inline lambda at line 1616), `map` (line 1604) and `filter` (line 1610) but no `foldr`, no `append-map` and no `filter-map`. This confirms the orchestrator's check of the current 186-key table. The three new keys add no aliasing and change no existing lookup. Table count: 186 → 189.

**ALIAS CONVENTION.** v0.36 ships exactly three keys — `foldr`, `append-map`, `filter-map` — with no alternate twins, following the §v0.23–§v0.35 single-key precedent (the codebase carries no mandatory alias rule). All three are quoted in the table exactly as `'take-while': takeWhileFn,` is spelled: `'foldr': foldrFn,` · `'append-map': appendMapFn,` · `'filter-map': filterMapFn,`. `foldr` is **NOT** an alias of §v0.1 `fold` — `fold` is the LEFT fold (walks `args[2]` first→last with `apply(f, [x, acc])`); `foldr` is the RIGHT fold (walks last→first with the same `[x, acc]` call order — Racket's `foldr` proc takes `(element accumulator)`); the two differ observably: `(fold cons (quote ()) (quote (a b c)))` → `(c b a)` vs `(foldr cons (quote ()) (quote (a b c)))` → `(a b c)`. `append-map` is **NOT** an alias of §v0.1 `map` — `map` returns a list of `f`'s results; `append-map` requires each result to be a list and concatenates them (the §v0.12 `appendFn` push-spread concat, line 365). `filter-map` is **NOT** an alias of `map` or `filter` — `filter` keeps the ELEMENTS `f` accepted; `filter-map` keeps `f`'s truthy RESULTS (Racket's `filter-map` semantics; `(filter-map number? (quote (1 a 2)))` → `(#t #t)`).

**Helpers reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — listArity (line 100) — the arity helper fold/map/filter call; foldrFn,
// appendMapFn and filterMapFn call it with their names. It stays byte-identical:
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}
//   n=3 → `foldr expects 3 arguments, got 2` · n=2 → `append-map expects 2 arguments, got 1`

// v0.2 — checkFunction (line 118) — the callable check the table's inline
//   map/filter/fold lambdas use (NOT checkCallableB — that v0.14 helper's
//   `expects a function, got …` wording belongs to the higherOrder family). Its
//   message always spells `as its first argument`, whatever the argument position.
//   It stays byte-identical:
function checkFunction(name, v) {
  const isFunc = typeof v === 'function' || (v && typeof v === 'object' && Array.isArray(v.params));
  if (!isFunc) {
    throw new SxprError('builtin', `${name} expects a function as its first argument, got ${format(v)}`);
  }
}
//   → `foldr expects a function as its first argument, got 5` (the exact wording the
//     brief instructs to copy; test/stdlib.test.js lines 93/98/101 pin the identical
//     shape for map/filter/fold — `map expects a function as its first argument, got 42`)

// v0.2 — checkListArg (line 112) — BOTH variants, exact:
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}
//   '' variant        → `X expects a list, got <formatted>`          (length/string-join/subset?)
//   'second' variant  → `X expects a list as its second argument, got <formatted>`   (map/filter)
//   'third' variant   → `X expects a list as its third argument, got <formatted>`    (fold)
//   appendMapFn's result check reuses the '' wording applied to f's RESULT —
//   `append-map expects a list, got #t` (documented new-in-v0.36)

// v0.2 — the table's inline map/filter/fold lambdas (lines 1604–1625) — the exact
//   check stacks and bodies the three new consts mirror; all three stay byte-identical:
  map: (args) => {
    listArity('map', args, 2);
    checkFunction('map', args[0]);
    checkListArg('map', 'second', args[1]);
    return args[1].map((x) => apply(args[0], [x]));
  },
  filter: (args) => {
    listArity('filter', args, 2);
    checkFunction('filter', args[0]);
    checkListArg('filter', 'second', args[1]);
    return args[1].filter((x) => apply(args[0], [x]) !== false); // the !== false rule — only #f is falsy (the v0.2 if rule)
  },
  fold: (args) => {
    listArity('fold', args, 3);
    checkFunction('fold', args[0]);
    checkListArg('fold', 'third', args[2]);
    let acc = args[1]; // init — NEVER type-checked (the foldrFn precedent)
    for (const x of args[2]) {
      acc = apply(args[0], [x, acc]); // [x, acc] call order — foldrFn preserves it walking in reverse
    }
    return acc;
  },

// v0.2.7 — apply (src/eval.js, imported at builtins.js line 4) — the call path every
//   higher-order entry uses; foldrFn/appendMapFn/filterMapFn call it unchanged.
```

### v0.36.1 `foldr` — the right fold (src/builtins.js)

`(foldr f init lst)` — exactly three arguments (else `builtin: foldr expects 3 arguments, got <n>` — the v0.2 `listArity` helper, `fold`'s exact wording with the name replaced); then `f` must be a function (else `builtin: foldr expects a function as its first argument, got <formatted>` — `checkFunction` at line 118 with the name replaced; **`f` checked FIRST** — the `fold` precedent at line 1618: `checkFunction` runs before the list check, so `(foldr 5 (quote ()) (quote ()))` reports the function error even though the list is fine). **`init` (`args[1]`) is NEVER type-checked** — the `fold` precedent (line 1620 `let acc = args[1]` with no check): `(foldr cons 0 (quote ()))` returns `0` with no error — a value row, not an error row (the empty list never calls `f`, so the number `init` is returned as-is). Then `lst` must be a list (else `builtin: foldr expects a list as its third argument, got <formatted>` — `checkListArg` at line 112 with `pos` = `'third'`, `fold`'s exact wording with the name replaced). The body is the right fold: `acc = init`, then walk `args[2]` from the LAST element down to the FIRST, `acc = apply(f, [x, acc])` at each step — `fold`'s `[x, acc]` call order preserved (line 1622; Racket's `foldr` proc takes `(element accumulator)`) — and return `acc`. Empty list → `init` unchanged (the `fold` empty→init precedent, pinned by `test/stdlib.test.js` line 53 `(fold + 7 (quote ()))` → `7`). `f`'s errors propagate unchanged (the v0.2.7 apply path). The right-fold sibling of §v0.1 `fold` — the two differ observably: `(fold cons (quote ()) (quote (a b c)))` → `(c b a)` (pinned at `test/stdlib.test.js` line 52) vs `(foldr cons (quote ()) (quote (a b c)))` → `(a b c)`.

**Reference implementation (a new module const appended after `subsetQFn` at line 1510; the §v0.20–§v0.35 named-const precedent — existing entries byte-identical):**

```js
// v0.36 — foldr (the right-fold sibling of §v0.1 fold — the table's inline lambda at
// line 1616). fold's exact check stack — listArity('foldr', args, 3) +
// checkFunction('foldr', args[0]) (f checked FIRST; init args[1] is NEVER type-checked
// — the fold precedent: (foldr cons 0 (quote ())) returns 0 with no error) +
// checkListArg('foldr', 'third', args[2]) — then the right fold: acc = init, walk
// args[2] from the LAST element down to the FIRST, acc = apply(args[0], [x, acc]) at
// each step (fold's [x, acc] call order preserved — Racket's foldr proc takes
// (element accumulator)), return acc:
const foldrFn = (args) => {
  listArity('foldr', args, 3); // `foldr expects 3 arguments, got <n>` — the v0.2 helper, fold's exact wording with the name replaced
  checkFunction('foldr', args[0]); // f checked FIRST — the fold line 1618 order; `foldr expects a function as its first argument, got <format(f)>`
  checkListArg('foldr', 'third', args[2]); // `foldr expects a list as its third argument, got <format(lst)>` — the v0.2 helper, 'third'-positional variant
  let acc = args[1]; // init — NEVER type-checked (the fold line 1620 precedent)
  for (let i = args[2].length - 1; i >= 0; i--) {
    acc = apply(args[0], [args[2][i], acc]); // [x, acc] call order — fold's own (line 1622); Racket's foldr proc takes (element accumulator)
  }
  return acc; // empty list → init unchanged (the fold empty→init precedent)
};
```

**Pinned value rows.** `(foldr cons (quote ()) (quote (a b c)))` → `(a b c)` (right fold rebuilds the list in order: `cons(c,())=(c)` → `cons(b,(c))=(b c)` → `cons(a,(b c))=(a b c)` — the exact inverse of `fold`'s `(c b a)`) · `(foldr + 0 (quote (1 2 3)))` → `6` (`3+0=3` → `2+3=5` → `1+5=6`; `+` is associative so `fold` agrees) · `(foldr - 0 (quote (1 2 3)))` → `2` (right-association `1-(2-(3-0))`: `3-0=3` → `2-3=-1` → `1-(-1)=2`) · `(foldr cons (quote ()) (quote ()))` → `()` (empty → init) · `(foldr + 5 (quote (1 2)))` → `8` (non-zero init: `2+5=7` → `1+7=8`) · `(foldr cons 0 (quote ()))` → `0` (`init` is never type-checked — the `fold` precedent; the empty list never calls `f`) · `(display (foldr cons (quote ()) (quote (a b c))))` prints `(a b c)`.

**Pinned error rows.** `(foldr cons (quote ()))` → `builtin: foldr expects 3 arguments, got 2` · `(foldr cons (quote ()) (quote ()) 5)` → `builtin: foldr expects 3 arguments, got 4` · `(foldr 5 (quote ()) (quote ()))` → `builtin: foldr expects a function as its first argument, got 5` (**f checked first** — `checkFunction` line 118's exact wording; the brief's shorthand `foldr expects a function, got 5` omits `as its first argument` — see the §v0.36.5 note 2) · `(foldr cons (quote ()) 5)` → `builtin: foldr expects a list as its third argument, got 5` (`checkListArg`'s `'third'`-positional wording). (`init` itself is never checked — `(foldr cons 0 (quote ()))` is a value row → `0`, not an error.)

### v0.36.2 `append-map` — map then concatenate (src/builtins.js)

`(append-map f lst)` — exactly two arguments (else `builtin: append-map expects 2 arguments, got <n>` — the v0.2 `listArity` helper, `map`'s exact wording with the name replaced); then `f` must be a function (else `builtin: append-map expects a function as its first argument, got <formatted>` — `checkFunction` at line 118 with the name replaced; **`f` checked BEFORE `lst`** — the `map` precedent at line 1606, so `(append-map 5 (quote ()))` reports the function error even when the list is fine); then `lst` must be a list (else `builtin: append-map expects a list as its second argument, got <formatted>` — `checkListArg` at line 112 with `pos` = `'second'`, `map`'s exact wording with the name replaced). The body maps `f` over `lst` via the §v0.2.7 apply path (`apply(f, [x])` once per element, in order — `mapFn` line 1608's call shape) and concatenates the results: `const out = []; for (const x of lst) { const r = apply(f, [x]); if (!Array.isArray(r)) throw new SxprError('builtin', 'append-map expects a list, got ' + format(r)); out.push(...r); } return out;`. **The result check is new-in-v0.36 and documented as such: it is the only place in the dialect that validates a function's return value** — `map`/`filter`/`fold` never inspect what `f` returns; `append-map` must, because concatenation requires each result to be a list. The message reuses `checkListArg`'s `'<name> expects a list, got <formatted>'` wording (the `pos`-empty variant) applied to `f`'s RESULT rather than to an argument — `(append-map number? (quote (1)))` → `append-map expects a list, got #t`; the FIRST offending result wins (the loop throws before later elements are visited). `f`'s own errors propagate unchanged (the v0.20 `apply` precedent). Racket's `append-map`: map, then concatenate the list results.

**Reference implementation (appended after `foldrFn`):**

```js
// v0.36 — append-map (Racket's append-map — map, then concatenate the list results).
// map's exact check stack (the table's inline lambda at line 1604) —
// listArity('append-map', args, 2) + checkFunction('append-map', args[0]) +
// checkListArg('append-map', 'second', args[1]) — then the body validates EVERY
// result with checkListArg's '<name> expects a list, got <formatted>' wording applied
// to f's RESULT (new-in-v0.36: the only place the dialect validates a function's
// return value, because concatenation requires it) and splices it in:
const appendMapFn = (args) => {
  listArity('append-map', args, 2); // `append-map expects 2 arguments, got <n>` — the v0.2 helper, map's exact wording with the name replaced
  checkFunction('append-map', args[0]); // f BEFORE lst — the map precedent (line 1606); `append-map expects a function as its first argument, got <format(f)>`
  checkListArg('append-map', 'second', args[1]); // `append-map expects a list as its second argument, got <format(lst)>` — the v0.2 helper, 'second'-positional variant
  const [f, lst] = args;
  const out = [];
  for (const x of lst) {
    const r = apply(f, [x]); // mapFn's apply path (line 1608) — once per element, in order; f's errors propagate
    if (!Array.isArray(r)) throw new SxprError('builtin', 'append-map expects a list, got ' + format(r)); // the result check — checkListArg's wording applied to f's RESULT (the only result validation in the dialect)
    out.push(...r); // the appendFn push-spread concat (line 365)
  }
  return out; // NEW array; () → ()
};
```

**Pinned value rows.** `(append-map (lambda (x) (list x x)) (quote (1 2)))` → `(1 1 2 2)` · `(append-map (lambda (x) (quote ())) (quote (a b)))` → `()` (two empty results concatenated) · `(append-map (lambda (x) (quote ())) (quote ()))` → `()` (empty input → empty output) · `(append-map (lambda (x) (list x)) (quote (a b c)))` → `(a b c)` (each result is a one-element list) · `(display (append-map (lambda (x) (list x x)) (quote (1 2))))` prints `(1 1 2 2)`.

**Pinned error rows.** `(append-map number? (quote (1)))` → `builtin: append-map expects a list, got #t` (**the result-validation row** — `f`'s result `#t` is not a list; the only result check in the dialect) · `(append-map (lambda (x) (quote ())))` → `builtin: append-map expects 2 arguments, got 1` · `(append-map 5 (quote ()))` → `builtin: append-map expects a function as its first argument, got 5` (`f` checked before `lst`) · `(append-map (lambda (x) (quote ())) 5)` → `builtin: append-map expects a list as its second argument, got 5`.

### v0.36.3 `filter-map` — map then keep the truthy results (src/builtins.js)

`(filter-map f lst)` — exactly two arguments (else `builtin: filter-map expects 2 arguments, got <n>` — the v0.2 `listArity` helper, `map`'s exact wording with the name replaced); then `f` must be a function (else `builtin: filter-map expects a function as its first argument, got <formatted>` — `checkFunction` at line 118 with the name replaced; **`f` checked BEFORE `lst`** — the `map` precedent); then `lst` must be a list (else `builtin: filter-map expects a list as its second argument, got <formatted>` — `checkListArg` with `pos` = `'second'`). The body maps `f` over `lst` via the §v0.2.7 apply path and keeps the truthy RESULTS: `const out = []; for (const x of lst) { const r = apply(f, [x]); if (r !== false) out.push(r); } return out;` — the truthiness test is `filter`'s own `!== false` rule (line 1614; only `#f` is falsy — the v0.2 `if` rule; a truthy-but-not-`true` result like `0` is kept). The Racket semantics: `filter` keeps the ELEMENTS `f` accepted; `filter-map` keeps `f`'s truthy RESULTS — `(filter-map number? (quote (1 a 2)))` → `(#t #t)` (the `#t` results are kept, not the elements). Unlike §v0.22 `partition` (which substitutes the element when `f` returns a boolean — the §v0.22.2 reconciliation), `filter-map` always collects the result itself. `f`'s errors propagate unchanged.

**Reference implementation (appended after `appendMapFn`):**

```js
// v0.36 — filter-map (Racket's filter-map — map, then keep the truthy RESULTS,
// unlike filter (line 1610), which keeps the elements f accepted). map's exact check
// stack (the table's inline lambda at line 1604) — listArity('filter-map', args, 2) +
// checkFunction('filter-map', args[0]) + checkListArg('filter-map', 'second',
// args[1]) — then the body applies filter's own !== false rule (line 1614; only #f
// is falsy — the v0.2 if rule) to the RESULTS, not the elements:
const filterMapFn = (args) => {
  listArity('filter-map', args, 2); // `filter-map expects 2 arguments, got <n>` — the v0.2 helper, map's exact wording with the name replaced
  checkFunction('filter-map', args[0]); // f BEFORE lst — the map precedent (line 1606); `filter-map expects a function as its first argument, got <format(f)>`
  checkListArg('filter-map', 'second', args[1]); // `filter-map expects a list as its second argument, got <format(lst)>` — the v0.2 helper, 'second'-positional variant
  const [f, lst] = args;
  const out = [];
  for (const x of lst) {
    const r = apply(f, [x]); // mapFn's apply path (line 1608) — once per element, in order; f's errors propagate
    if (r !== false) out.push(r); // filter's own !== false rule (line 1614) applied to the RESULT — a truthy-but-not-true value like 0 is kept
  }
  return out; // NEW array; () → (); all-false → ()
};
```

**Pinned value rows.** `(filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2)))` → `(1 2)` (results `[1, #f, 2]` — the `#f` dropped) · `(filter-map (lambda (x) (if (number? x) x #f)) (quote (a b)))` → `()` (all results `#f`) · `(filter-map (lambda (x) (if (number? x) 0 #f)) (quote (1 a)))` → `(0)` (result `0` is truthy → kept — the v0.2 `if` rule: only `#f` is falsy) · `(filter-map number? (quote (1 a 2)))` → `(#t #t)` (`number?`'s `#t` results kept — the Racket semantics; contrast `filter`: `(filter number? (quote (1 a 2)))` → `(1 2)`) · `(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2))))` prints `(1 2)`.

**Pinned error rows.** `(filter-map (lambda (x) (quote ())))` → `builtin: filter-map expects 2 arguments, got 1` · `(filter-map 5 (quote ()))` → `builtin: filter-map expects a function as its first argument, got 5` · `(filter-map (lambda (x) (quote ())) 5)` → `builtin: filter-map expects a list as its second argument, got 5`. (No result-check error — `filter-map` never rejects a result; every non-`#f` result is kept.)

### v0.36.4 Exact-errors table (every v0.36 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('foldr')([])` | `builtin: foldr expects 3 arguments, got 0` |
| builtin | `env.get('foldr')([env.get('cons'), []])` | `builtin: foldr expects 3 arguments, got 2` (the `(foldr cons (quote ()))` row) |
| builtin | `env.get('foldr')([env.get('cons'), 0, [], 5])` | `builtin: foldr expects 3 arguments, got 4` (the `(foldr cons (quote ()) (quote ()) 5)` row) |
| builtin | `env.get('foldr')([5, 0, []])` | `builtin: foldr expects a function as its first argument, got 5` (`f` checked FIRST — the `fold` line 1618 order; `checkListArg` never runs) |
| builtin | `env.get('foldr')([5, 5, 5])` | `builtin: foldr expects a function as its first argument, got 5` (all three args bad — `f`'s error wins; the v0.35 `[5, 5]` pattern) |
| builtin | `env.get('foldr')([env.get('cons'), 0, 5])` | `builtin: foldr expects a list as its third argument, got 5` (the `(foldr cons (quote ()) 5)` row — `checkListArg`'s `'third'`-positional wording) |
| builtin | `env.get('foldr')([env.get('cons'), 0, []])` | **no error** — returns `0` (`init` is never type-checked — the `fold` precedent; `(foldr cons 0 (quote ()))` is a value row) |
| builtin | `env.get('append-map')([])` | `builtin: append-map expects 2 arguments, got 0` |
| builtin | `env.get('append-map')([env.get('number?')])` | `builtin: append-map expects 2 arguments, got 1` (the `(append-map (lambda (x) (quote ())))` row — the arity error is identical whatever `f` is) |
| builtin | `env.get('append-map')([env.get('number?'), [], 5])` | `builtin: append-map expects 2 arguments, got 3` |
| builtin | `env.get('append-map')([5, []])` | `builtin: append-map expects a function as its first argument, got 5` (the `(append-map 5 (quote ()))` row — `f` checked before `lst`) |
| builtin | `env.get('append-map')([5, 5])` | `builtin: append-map expects a function as its first argument, got 5` (both args bad — `f`'s error wins) |
| builtin | `env.get('append-map')([env.get('number?'), 5])` | `builtin: append-map expects a list as its second argument, got 5` (the `(append-map (lambda (x) (quote ())) 5)` row) |
| builtin | `env.get('append-map')([env.get('number?'), [1]])` | `builtin: append-map expects a list, got #t` (**the result-validation row** — the `(append-map number? (quote (1)))` row; `f`'s result `#t` is not a list — the only result check in the dialect) |
| builtin | `env.get('append-map')([env.get('number?'), [1, 2]])` | `builtin: append-map expects a list, got #t` (the FIRST offending result wins — the loop throws on element 1's result before element 2 is visited) |
| builtin | `env.get('filter-map')([])` | `builtin: filter-map expects 2 arguments, got 0` |
| builtin | `env.get('filter-map')([env.get('number?')])` | `builtin: filter-map expects 2 arguments, got 1` (the `(filter-map (lambda (x) (quote ())))` row) |
| builtin | `env.get('filter-map')([env.get('number?'), [], 5])` | `builtin: filter-map expects 2 arguments, got 3` |
| builtin | `env.get('filter-map')([5, []])` | `builtin: filter-map expects a function as its first argument, got 5` (the `(filter-map 5 (quote ()))` row — `f` checked before `lst`) |
| builtin | `env.get('filter-map')([5, 5])` | `builtin: filter-map expects a function as its first argument, got 5` (both args bad — `f`'s error wins) |
| builtin | `env.get('filter-map')([env.get('number?'), 5])` | `builtin: filter-map expects a list as its second argument, got 5` (the `(filter-map (lambda (x) (quote ())) 5)` row) |

(All v0.36 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(foldr cons (quote ()) 5)`, `(append-map number? (quote (1)))` or `(filter-map 5 (quote ()))` reach the table entries and produce the same messages as the direct calls above. `foldr` composes `listArity` (line 100) + `checkFunction` (line 118) + `checkListArg` `'third'` (line 112) — zero new wording; `append-map` composes `listArity` + `checkFunction` + `checkListArg` `'second'` plus the new result check `'append-map expects a list, got ' + format(r)` (`checkListArg`'s `pos`-empty wording applied to `f`'s result — the only result validation in the dialect); `filter-map` composes `listArity` + `checkFunction` + `checkListArg` `'second'` — zero new wording. `f`-call errors propagate unchanged (the v0.20 `apply` precedent).)

### v0.36.5 `examples/v36.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.36 brief — do not alter it. File content (pinned):

```
; v36.sxpr — v0.36 feature tour (SPEC.md §v0.36)
; Run: node bin/sxpr.js examples/v36.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (a b c)
; 6
; 2
; (1 1 2 2)
; ()
; (1 2)
; ()
; ()

(display (foldr cons (quote ()) (quote (a b c))))
(display (foldr + 0 (quote (1 2 3))))
(display (foldr - 0 (quote (1 2 3))))
(display (append-map (lambda (x) (list x x)) (quote (1 2))))
(display (append-map (lambda (x) (quote ())) (quote (a b))))
(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2))))
(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (a b))))
(display (foldr cons (quote ()) (quote ())))
(define v36 (quote (1 2 3)))
```

Derivation notes: line 1 `(foldr cons (quote ()) (quote (a b c)))` → right fold: `cons(c,())=(c)` → `cons(b,(c))=(b c)` → `cons(a,(b c))=(a b c)` → `(a b c)`; line 2 `(foldr + 0 (quote (1 2 3)))` → `3+0=3` → `2+3=5` → `1+5=6` → `6`; line 3 `(foldr - 0 (quote (1 2 3)))` → `3-0=3` → `2-3=-1` → `1-(-1)=2` → `2` (right-association `1-(2-(3-0))`); line 4 `(append-map (lambda (x) (list x x)) (quote (1 2)))` → `[1,1]` ++ `[2,2]` → `(1 1 2 2)`; line 5 `(append-map (lambda (x) (quote ())) (quote (a b)))` → `[]` ++ `[]` → `()`; line 6 `(filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2)))` → results `[1, #f, 2]` → keep truthy → `(1 2)`; line 7 same on `(a b)` → results `[#f, #f]` → `()`; line 8 `(foldr cons (quote ()) (quote ()))` → empty list → init → `()`; line 9 `(define v36 (quote (1 2 3)))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped note (the standing "the codebase wins" lesson).** The v0.36 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`. Two documentation notes, neither a semantic change to the feature set:

1. **The fold-vs-foldr contrast value (the v0.30.5-class arithmetic correction).** The brief's feature-1 parenthetical claims `fold`'s left fold over `(1 2 3)` with init `0` "yields 1"; the shipped `fold` (line 1616) yields **`2`** — `acc = f(1,0) = 1` → `acc = f(2,1) = 1` → `acc = f(3,1) = 2` (the `[x, acc]` call order at line 1622; `test/stdlib.test.js` line 51 pins the `+` sibling `(fold + 0 (1 2 3 4))` → `10`). The brief's `foldr` row itself (`→ 2`) is confirmed correct (`3-0=3` → `2-3=-1` → `1-(-1)=2`), so for THIS input `fold` and `foldr` agree; the genuine contrast rows are the cons pair — `(fold cons (quote ()) (quote (a b c)))` → `(c b a)` (pinned by `test/stdlib.test.js` line 52) vs `(foldr cons (quote ()) (quote (a b c)))` → `(a b c)`. `test/foldr.test.js` must pin `(fold - 0 (quote (1 2 3)))` → `2`, not the brief's `1`.
2. **The checkFunction wording shorthand.** The brief's foldr error row reads `foldr expects a function, got 5`; the shipped `checkFunction` (line 118) composes `` `${name} expects a function as its first argument, got ${format(v)}` `` — the full message is `builtin: foldr expects a function as its first argument, got 5` (the brief's own instruction is to copy `checkFunction`'s exact wording from the file, and its append-map/filter-map rows use the `...` ellipsis for the same message). `test/stdlib.test.js` lines 93/98/101 pin the identical shape for `map`/`filter`/`fold` (`map expects a function as its first argument, got 42`). The spec table pins the full wording; the brief's shorthand is not a second message.

The name-collision check was re-run against the shipped 186-key table and confirmed all three names absent (table count 186 → 189). The prior open discrepancies (the §v0.30 `("banana","a")` → `3`-vs-`2` arithmetic slip, §v0.29 `(list-tail (quote (a b)) 5)` → `()`-vs-`(a b)`, §v0.27 `("HELLO","LO")` → `#f`-vs-`#t`, §v0.26 `("ababab","b")` → `3`-vs-`5`) are unchanged and none of them touches v0.36.

### v0.36.6 v0.1–v0.35 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.35 precedent); `listArity` (line 100), `checkFunction` (line 118), `checkListArg` (line 112), `format` and the `apply` import are reused with their exact templates, not refactored.
- `test/foldr.test.js` / `test/mapops.test.js`: created in v0.36 — the §v0.36.1–§v0.36.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/stdlib.test.js`: the v0.2 inline `map`/`filter`/`fold` lambdas (lines 1604–1625) stay byte-identical → pass; `foldrFn`/`appendMapFn`/`filterMapFn` mirror their check stacks with new names, not a refactor (the §v0.35 `vectorMemberFn`-mirrors-`memberFn` precedent).
- `test/apply.test.js` / `test/higher.test.js`: `applyFn` (line 822), `apply` (src/eval.js) and the `higherOrder` factory (line 538) stay byte-identical → pass; the three new entries call `apply` but change nothing.
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `foldr`, `append-map`, `filter-map` in sorted position (the §v0.12–§v0.35 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`); `Sym`/`Closure` are imported from `../src/ast.js` directly (the §v0.32 `test/index.test.js` / §v0.33 `test/vectormap.test.js` import precedent) — no barrel change.

## v0.37 — string-append, string-ref, string-length

**Scope.** v0.37 adds exactly three features — **`string-append`** (a new `BUILTIN_TABLE` entry, 189 → 192: the modern alias of §v0.1 `str-append` — the table's inline entry at line 1601 — built with the §v0.19.1 named-const alias pattern the brief calls "the v0.20 alias pattern" (`stringDowncaseFn`, line 813: a separate named const that copies the original's body with the name swapped into every message, NOT a shared reference; the `str-*` original stays byte-identical); the brief's pinned stack — `strArity('string-append', args, 2)` + `checkString('string-append', args[0])` then `checkString('string-append', args[1])` (a BEFORE b) + `return args[0] + args[1]` — with the shipped `str-append`'s actual form (variadic join, no arity check) documented at §v0.37.5 note 1), **`string-ref`** (a new entry: the modern alias of §v0.1 `str-ref` (line 1605) — same pattern; `str-ref`'s exact check stack copied with the name swapped, including its index-validation wordings — the out-of-range variant `str-ref: index <i> out of range for string of length <n>` (line 1611) and the non-integer variant `str-ref expects a number as its second argument, got <v>` (line 1609) — and `return s[i]`, a one-character string that `format` renders RAW), and **`string-length`** (a new entry: the modern alias of §v0.1 `strlen` (line 1596) — same pattern; `strlen`'s exact stack `strArity('string-length', args, 1)` + `checkString('string-length', args[0])` + `return args[0].length` copied with the name swapped, no divergence) — three new `BUILTIN_TABLE` entries and nothing else. This release completes the `str-*` → `string-*` normalization the §v0.19 case-op wave began (the brief's "v0.20 wave" — §v0.37.5 note 3): `string-downcase`/`string-upcase` exist since v0.19, and `string-append`/`string-ref`/`string-length` are the last three un-normalized names the brief names (`str-substr` remains without a `string-substr` twin — §v0.37.5 note 4). §1–§7 and §v0.2–§v0.36 remain in force verbatim; this section extends §3.10 (builtin table: 189 → 192 entries); it adds no new value class, no new `format` case, no new error phase (every v0.37 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.36.

**Files touched by v0.37** (every other path in the tree stays byte-identical to v0.36):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (189 → 192: `'string-append': stringAppendFn,` · `'string-ref': stringRefFn,` · `'string-length': stringLengthFn,` after `'filter-map': filterMapFn,` at line 1905); the 189 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks (`strlen` line 1596, `'str-append'` line 1601, `'str-ref'` lines 1605–1614 untouched); the new consts append after `filterMapFn` (line 1558) per the §v0.19–§v0.36 named-const precedent — `stringAppendFn` (`strArity('string-append', args, 2)` + `checkString('string-append', args[0])` + `checkString('string-append', args[1])` (a BEFORE b) + `return args[0] + args[1];` — the brief's pinned stack; the shipped `str-append` itself has no arity check, §v0.37.5 note 1), `stringRefFn` (`strArity('string-ref', args, 2)` + `const [s, i] = args;` + `checkString('string-ref', args[0])` + `str-ref`'s exact `typeof i !== 'number'` and `!Number.isInteger(i) \|\| i < 0 \|\| i >= s.length` checks with the name swapped + `return s[i];`), `stringLengthFn` (`strArity('string-length', args, 1)` + `checkString('string-length', args[0])` + `return args[0].length;` — `strlen`'s stack byte-faithfully with the name swapped); **no import changes** — `SxprError` and `format` are already imported (lines 1–2) and `strArity` (line 94) / `checkString` (line 106) are this module's own helpers |
| `test/stringaliases.test.js` | create — the §v0.37.1–§v0.37.3 battery: `string-append` value rows (`("ab" "c")` → `abc`; `("" "a")` → `a`; `("a" "")` → `a`; `("a" "b")` → `ab`) + error rows (1 arg → `string-append expects 2 arguments, got 1`; 3 args → `...got 3`; `(5 "b")` → `...expects a string, got 5`; `("a" 5)` → `...got 5`) AND `string-ref` value rows (`("abc" 1)` → `b`; `("abc" 0)` → `a`; `("abc" 2)` → `c`; `("a" 0)` → `a`) + error rows (1 arg → `...got 1`; `(5 0)` → `...got 5`; `("abc" 3)` and `("abc" -1)` → the copied out-of-range wording; `("abc" "a")` → the copied index-type wording) AND `string-length` value rows (`("abc")` → `3`; `("")` → `0`; `("a")` → `1`; `("hello world")` → `11`) + error rows (0 args → `...got 0`; `(5)` → `...got 5`; 2 args → `...got 2`) — all via direct + `runSource` (state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `examples/v37.sxpr` | create — the §v0.37.5 program (FIXED by the brief); header comment pins the 8-line expected stdout |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.36 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.36 precedent) |

**Name-collision check (re-verified against the current 189-key table).** All three names — `string-append`, `string-ref`, `string-length` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against `src/builtins.js` (the §v0.26/§v0.30/§v0.34/§v0.36 method): a full-file scan finds zero occurrences of the keys `'string-append'`, `'string-ref'` or `'string-length'` — and zero of the camelCase const names `stringAppendFn`/`stringRefFn`/`stringLengthFn` — anywhere in the module; the table carries `str-append` (the inline entry at line 1601), `str-ref` (line 1605) and `strlen` (line 1596) but no `string-append`, no `string-ref` and no `string-length` (the `string-*` family carries `string-downcase`/`string-upcase`/`string-reverse`/`string-split`/`string-trim`/`string-join`/`string-count`/`string-contains?`/`string-indexof`/`string-lastindexof`/`string-pad`/`string-replace`/`string-starts-with?`/`string-ends-with?`/`string=?`/`string<?`/`string>?`/`string<=?`/`string>=?`/`string?`/`string->list`/`string->number`/`string->symbol`/`symbol->string` — confirmed). This confirms the orchestrator's check of the current 189-key table. The three new keys add no aliasing conflict and change no existing lookup. Table count: 189 → 192.

**ALIAS CONVENTION.** v0.37 ships exactly three keys — `string-append`, `string-ref`, `string-length` — with no alternate twins, following the §v0.23–§v0.36 single-key precedent. All three are quoted in the table exactly as `'foldr': foldrFn,` is spelled: `'string-append': stringAppendFn,` · `'string-ref': stringRefFn,` · `'string-length': stringLengthFn,`. Each is a true alias of its §v0.1 `str-*` original in the §v0.19.1 sense (the `string-upcase`/`str-upcase` precedent — distinct keys, same JS semantics, no rename, no delegation, the original byte-identical): `string-append` ≡ `str-append` for exactly two arguments (the arity divergence is documented at §v0.37.5 note 1), `string-ref` ≡ `str-ref` (the s-check wording divergence at note 2), `string-length` ≡ `strlen` (exact copy). This release completes the `str-*` → `string-*` normalization the §v0.19 case-op wave began (the brief's "v0.20 wave" — `stringDowncaseFn` ships at line 813 under the v0.19 header; §v0.37.5 note 3): `string-downcase`/`string-upcase` exist since v0.19, and `string-append`/`string-ref`/`string-length` are the last three un-normalized names the brief names (`str-substr`, line 1615, is a fourth un-normalized `str-*` name left as-is — out of scope, the feature set is fixed; §v0.37.5 note 4).

**Helpers and originals reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.13 — strArity (line 94) — the arity helper strlen/str-ref/string-downcase call;
// stringAppendFn, stringRefFn and stringLengthFn call it with their names. It stays
// byte-identical:
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}
//   n=2 → `string-append expects 2 arguments, got 1` · n=1 → `string-length expects 1 argument, got 0`

// v0.13 — checkString (line 106) — the string-type check the table's inline entries
//   call; it stays byte-identical:
function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}
//   → `string-append expects a string, got 5` · `string-length expects a string, got 5`
//   (format renders strings RAW — src/ast.js line 71 `if (typeof v === 'string') return v;` —
//    so checkString('x', "a") composes `x expects a string, got a`, no quotes)

// v0.1 — the table's inline strlen/str-append/str-ref entries (lines 1596–1614) — the
//   exact check stacks and bodies the three new consts mirror; all three stay
//   byte-identical:
  strlen: (args) => {
    strArity('strlen', args, 1);
    checkString('strlen', args[0]);
    return args[0].length;
  },
  'str-append': (args) => {
    args.forEach((v) => checkString('str-append', v));
    return args.join('');
  },
  'str-ref': (args) => {
    strArity('str-ref', args, 2);
    const [s, i] = args;
    if (typeof s !== 'string') throw new SxprError('builtin', `str-ref expects a string as its first argument, got ${format(s)}`);
    if (typeof i !== 'number') throw new SxprError('builtin', `str-ref expects a number as its second argument, got ${format(i)}`);
    if (!Number.isInteger(i) || i < 0 || i >= s.length) {
      throw new SxprError('builtin', `str-ref: index ${format(i)} out of range for string of length ${s.length}`);
    }
    return s[i];
  },

// v0.19 — the alias pattern itself (the brief's "v0.20 alias pattern", §v0.37.5 note 3):
// stringDowncaseFn (line 813) is a SEPARATE named const that copies str-downcase's
// body (lines 1637–1640: strArity + checkString + toLowerCase) with the name swapped
// into every message — NOT a shared reference. stringAppendFn/stringRefFn/
// stringLengthFn follow the same pattern; str-append/str-ref/strlen stay byte-identical:
const stringDowncaseFn = (args) => {
  strArity('string-downcase', args, 1); // `string-downcase expects 1 argument, got <n>` — the v0.13 helper, exact match
  checkString('string-downcase', args[0]); // `string-downcase expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].toLowerCase(); // JS toLowerCase
};
```

### v0.37.1 `string-append` — the modern alias of §v0.1 `str-append` (src/builtins.js)

`(string-append a b)` — exactly two arguments (else `builtin: string-append expects 2 arguments, got <n>` — the §v0.13 `strArity` wording with the name swapped; **the shipped `str-append` itself has no arity check** — it is variadic (`args.forEach((v) => checkString('str-append', v)); return args.join('');`, line 1601, pinned by the §v0.2 builtin table as "≥0, variadic … no arity error") — the brief nonetheless pins the arity check for the alias and the fixed test contract depends on it; §v0.37.5 note 1); then `a` (`args[0]`) must be a string (else `builtin: string-append expects a string, got <formatted>` — `checkString` at line 106 with the name swapped; **a checked BEFORE b** — `str-append`'s `forEach` order, first offending argument wins); then `b` (`args[1]`) likewise. Returns `args[0] + args[1]` — for the checked two-argument case this is exactly `str-append`'s `args.join('')` (`("ab" "c")` → `abc`; `format` renders strings RAW — no quotes — so `(display (string-append "ab" "c"))` prints `abc`). The §v0.19.1 alias pattern (the brief's "v0.20 alias pattern"): a separate named const `stringAppendFn` that copies the original's check stack with the name swapped into every message, NOT a shared reference; `str-append` (line 1601) stays byte-identical.

**Reference implementation (a new module const appended after `filterMapFn` at line 1558; the §v0.19–§v0.36 named-const precedent — existing entries byte-identical):**

```js
// v0.37 — string-append (the modern alias of §v0.1 str-append — the table's inline
// entry at line 1601, which stays byte-identical; the §v0.19.1 stringDowncaseFn alias
// pattern — a separate named const, the name swapped into every message, NOT a shared
// reference). The brief's pinned stack — strArity 2 + checkString a-then-b + a + b;
// str-append itself has NO arity check (variadic join — §v0.37.5 note 1):
const stringAppendFn = (args) => {
  strArity('string-append', args, 2); // `string-append expects 2 arguments, got <n>` — the v0.13 helper, exact wording with the name swapped
  checkString('string-append', args[0]); // a BEFORE b — str-append's forEach order; `string-append expects a string, got <format(a)>`
  checkString('string-append', args[1]); // `string-append expects a string, got <format(b)>`
  return args[0] + args[1]; // ≡ str-append's args.join('') for the checked 2-arg case; renders RAW per §3 format
};
```

Table entry (appended after `'filter-map': filterMapFn,`): `'string-append': stringAppendFn,`

**Pinned value rows.** `(string-append "ab" "c")` → `abc` (format renders strings RAW — no quotes) · `(string-append "" "a")` → `a` · `(string-append "a" "")` → `a` · `(string-append "a" "b")` → `ab` · `(display (string-append "ab" "c"))` prints `abc`.

**Pinned error rows.** `(string-append)` → `builtin: string-append expects 2 arguments, got 0` · `(string-append "a")` → `builtin: string-append expects 2 arguments, got 1` (the original `str-append` would return `a` — §v0.37.5 note 1) · `(string-append "a" "b" "c")` → `builtin: string-append expects 2 arguments, got 3` (the original would return `abc`) · `(string-append 5 "b")` → `builtin: string-append expects a string, got 5` (**a checked first** — the `forEach` order; `b` never checked) · `(string-append "a" 5)` → `builtin: string-append expects a string, got 5` · `(string-append 5 5)` → `builtin: string-append expects a string, got 5` (both args bad — a's error wins, the v0.35 `[5, 5]` pattern).

### v0.37.2 `string-ref` — the modern alias of §v0.1 `str-ref` (src/builtins.js)

`(string-ref s i)` — exactly two arguments (else `builtin: string-ref expects 2 arguments, got <n>` — the §v0.13 `strArity` wording, `str-ref`'s own arity form with the name swapped); then `s` (`args[0]`) must be a string (else `builtin: string-ref expects a string, got <formatted>` — `checkString` at line 106 with the name swapped; **s checked first** — the `str-ref` line 1608 order; the shipped `str-ref`'s own s-check is inline with the wording `str-ref expects a string as its first argument, got <formatted>`, and the brief pins the `checkString` form for the alias — §v0.37.5 note 2); then `i` is validated by `str-ref`'s own index checks copied verbatim with the name swapped: non-number → `builtin: string-ref expects a number as its second argument, got <formatted>` (line 1609's exact wording); integer-but-out-of-range → `builtin: string-ref: index <formatted i> out of range for string of length <s.length>` (line 1611's exact wording — note the colon form, no `expects`; the `!Number.isInteger(i) || i < 0 || i >= s.length` condition is copied whole, so a non-integer number like `1.5` passes the `typeof` check and reports the OUT-OF-RANGE message — the `str-ref` quirk preserved). Returns `s[i]` — a one-character string, which `format` renders RAW (`(display (string-ref "abc" 1))` prints `b`). The §v0.19.1 alias pattern; `str-ref` (line 1605) stays byte-identical.

**Reference implementation (appended after `stringAppendFn`):**

```js
// v0.37 — string-ref (the modern alias of §v0.1 str-ref — the table's inline entry at
// line 1605, which stays byte-identical; the §v0.19.1 stringDowncaseFn alias pattern).
// str-ref's exact check stack with the name swapped — strArity 2 + the s-check (the
// brief pins checkString; str-ref's own s-check is inline, §v0.37.5 note 2) +
// str-ref's exact non-integer and out-of-range wordings + return s[i]:
const stringRefFn = (args) => {
  strArity('string-ref', args, 2); // `string-ref expects 2 arguments, got <n>` — the v0.13 helper, str-ref's own arity form with the name swapped
  const [s, i] = args; // str-ref's destructure (line 1607)
  checkString('string-ref', args[0]); // s checked FIRST — `string-ref expects a string, got <format(s)>` (the v0.13 helper wording; str-ref's own s-check is inline — §v0.37.5 note 2)
  if (typeof i !== 'number') throw new SxprError('builtin', `string-ref expects a number as its second argument, got ${format(i)}`); // str-ref's exact non-integer wording (line 1609), name swapped
  if (!Number.isInteger(i) || i < 0 || i >= s.length) {
    throw new SxprError('builtin', `string-ref: index ${format(i)} out of range for string of length ${s.length}`); // str-ref's exact out-of-range wording (line 1611), name swapped — the colon form; also catches non-integer numbers (the str-ref quirk)
  }
  return s[i]; // one-char string — format renders strings RAW (§3)
};
```

Table entry: `'string-ref': stringRefFn,`

**Pinned value rows.** `(string-ref "abc" 1)` → `b` · `(string-ref "abc" 0)` → `a` · `(string-ref "abc" 2)` → `c` · `(string-ref "a" 0)` → `a` · `(display (string-ref "abc" 1))` prints `b` (one-char string renders RAW).

**Pinned error rows.** `(string-ref)` → `builtin: string-ref expects 2 arguments, got 0` · `(string-ref "abc")` → `builtin: string-ref expects 2 arguments, got 1` · `(string-ref "abc" 1 2)` → `builtin: string-ref expects 2 arguments, got 3` · `(string-ref 5 0)` → `builtin: string-ref expects a string, got 5` (s checked first; the shipped `str-ref` words this `str-ref expects a string as its first argument, got 5` — §v0.37.5 note 2) · `(string-ref 5 "a")` → `builtin: string-ref expects a string, got 5` (both args bad — s's error wins) · `(string-ref "abc" 3)` → `builtin: string-ref: index 3 out of range for string of length 3` · `(string-ref "abc" -1)` → `builtin: string-ref: index -1 out of range for string of length 3` · `(string-ref "abc" "a")` → `builtin: string-ref expects a number as its second argument, got a` (`format` renders the string raw — no quotes) · `(string-ref "abc" 1.5)` → `builtin: string-ref: index 1.5 out of range for string of length 3` (the `str-ref` quirk — `typeof 1.5 === 'number'` passes the type check; `!Number.isInteger(1.5)` fires the range message).

### v0.37.3 `string-length` — the modern alias of §v0.1 `strlen` (src/builtins.js)

`(string-length s)` — exactly one argument (else `builtin: string-length expects 1 argument, got <n>` — the §v0.13 `strArity` wording, `strlen`'s own arity form with the name swapped; arity before type — the §v0.13 contract); `s` must be a string (else `builtin: string-length expects a string, got <formatted>` — `checkString` at line 106 with the name swapped — `strlen` uses `checkString` and the alias copies it exactly, no divergence). Returns `args[0].length` — JS `.length` (UTF-16 code units — the `strlen` precedent). The §v0.19.1 alias pattern; `strlen` (line 1596) stays byte-identical.

**Reference implementation (appended after `stringRefFn`):**

```js
// v0.37 — string-length (the modern alias of §v0.1 strlen — the table's inline entry
// at line 1596, which stays byte-identical; the §v0.19.1 stringDowncaseFn alias
// pattern — a separate named const, the name swapped into every message, NOT a shared
// reference). strlen's stack byte-faithfully with the name swapped:
const stringLengthFn = (args) => {
  strArity('string-length', args, 1); // `string-length expects 1 argument, got <n>` — the v0.13 helper, strlen's own form with the name swapped
  checkString('string-length', args[0]); // `string-length expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].length; // JS .length — UTF-16 code units (the strlen precedent)
};
```

Table entry: `'string-length': stringLengthFn,`

**Pinned value rows.** `(string-length "abc")` → `3` · `(string-length "")` → `0` · `(string-length "a")` → `1` · `(string-length "hello world")` → `11` · `(display (string-length "abc"))` prints `3`.

**Pinned error rows.** `(string-length)` → `builtin: string-length expects 1 argument, got 0` · `(string-length 5)` → `builtin: string-length expects a string, got 5` · `(string-length "a" "b")` → `builtin: string-length expects 1 argument, got 2` (arity before type — the §v0.13 contract).

### v0.37.4 Exact-errors table (every v0.37 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('string-append')([])` | `builtin: string-append expects 2 arguments, got 0` |
| builtin | `env.get('string-append')(["a"])` | `builtin: string-append expects 2 arguments, got 1` (the `(string-append "a")` row — the original `str-append` would return `a`; §v0.37.5 note 1) |
| builtin | `env.get('string-append')(["a", "b", "c"])` | `builtin: string-append expects 2 arguments, got 3` (the `(string-append "a" "b" "c")` row — the original would return `abc`) |
| builtin | `env.get('string-append')([5, "b"])` | `builtin: string-append expects a string, got 5` (a checked first — the `forEach` order; b never checked) |
| builtin | `env.get('string-append')(["a", 5])` | `builtin: string-append expects a string, got 5` (the `(string-append "a" 5)` row) |
| builtin | `env.get('string-append')([5, 5])` | `builtin: string-append expects a string, got 5` (both args bad — a's error wins; the v0.35 `[5, 5]` pattern) |
| builtin | `env.get('string-ref')([])` | `builtin: string-ref expects 2 arguments, got 0` |
| builtin | `env.get('string-ref')(["abc"])` | `builtin: string-ref expects 2 arguments, got 1` (the `(string-ref "abc")` row) |
| builtin | `env.get('string-ref')(["abc", 1, 2])` | `builtin: string-ref expects 2 arguments, got 3` |
| builtin | `env.get('string-ref')([5, 0])` | `builtin: string-ref expects a string, got 5` (the `(string-ref 5 0)` row — `checkString` wording; `str-ref`'s own s-check words it `...as its first argument...`; §v0.37.5 note 2) |
| builtin | `env.get('string-ref')([5, "a"])` | `builtin: string-ref expects a string, got 5` (both args bad — s's error wins) |
| builtin | `env.get('string-ref')(["abc", 3])` | `builtin: string-ref: index 3 out of range for string of length 3` (the `(string-ref "abc" 3)` row — the colon-form wording copied from line 1611) |
| builtin | `env.get('string-ref')(["abc", -1])` | `builtin: string-ref: index -1 out of range for string of length 3` (the `(string-ref "abc" -1)` row) |
| builtin | `env.get('string-ref')(["abc", "a"])` | `builtin: string-ref expects a number as its second argument, got a` (the `(string-ref "abc" "a")` row — `format` renders the string raw, no quotes) |
| builtin | `env.get('string-ref')(["abc", 1.5])` | `builtin: string-ref: index 1.5 out of range for string of length 3` (the `str-ref` quirk — `typeof` passes, `!Number.isInteger` fires the range message) |
| builtin | `env.get('string-length')([])` | `builtin: string-length expects 1 argument, got 0` (the `(string-length)` row) |
| builtin | `env.get('string-length')([5])` | `builtin: string-length expects a string, got 5` (the `(string-length 5)` row) |
| builtin | `env.get('string-length')(["a", "b"])` | `builtin: string-length expects 1 argument, got 2` (the `(string-length "a" "b")` row — arity before type) |

(All v0.37 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(string-append "a")`, `(string-ref 5 0)` or `(string-length 5)` reach the table entries and produce the same messages as the direct calls above. `string-append` composes `strArity` (line 94) + `checkString` (line 106) twice — zero new wording (the arity message is the v0.13 helper's own, emitted by `str-ref`/`strlen`/`string-downcase` et al.); `string-ref` composes `strArity` + `checkString` + `str-ref`'s two inline index checks with the name swapped — zero new wording; `string-length` composes `strArity` + `checkString` — `strlen`'s exact stack, zero new wording.)

### v0.37.5 `examples/v37.sxpr` — feature tour with pinned stdout

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; every displayed value is non-empty). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.37 brief — do not alter it. File content (pinned):

```
; v37.sxpr — v0.37 feature tour (SPEC.md §v0.37)
; Run: node bin/sxpr.js examples/v37.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; abc
; a
; b
; a
; 3
; 0
; ABc
; 4

(display (string-append "ab" "c"))
(display (string-append "" "a"))
(display (string-ref "abc" 1))
(display (string-ref "abc" 0))
(display (string-length "abc"))
(display (string-length ""))
(display (string-append (string-upcase "ab") "c"))
(display (string-length (string-append "ab" "cd")))
(define v37 "hello")
```

Derivation notes: line 1 `(string-append "ab" "c")` → `"abc"` → `abc` (strings render RAW per §3 `format`); line 2 `(string-append "" "a")` → `"a"` → `a`; line 3 `(string-ref "abc" 1)` → `"b"` → `b`; line 4 `(string-ref "abc" 0)` → `"a"` → `a`; line 5 `(string-length "abc")` → `3` (numbers render via `String(v)`); line 6 `(string-length "")` → `0`; line 7 `(string-append (string-upcase "ab") "c")` → `(string-upcase "ab")` → `"AB"` → `"AB" + "c"` → `"ABc"` → `ABc` (the v0.19 alias composes with the v0.37 alias); line 8 `(string-length (string-append "ab" "cd"))` → `"abcd"` → `4`; line 9 `(define v37 "hello")` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped notes (the standing "the codebase wins" lesson).** The v0.37 brief was pre-grounded against the shipped code and every pinned row above was re-derived against `src/builtins.js`. Four documentation notes, none a semantic change to the feature set:

1. **`str-append` has no arity check (the v0.36.5-note-2-class wording correction).** The brief's feature-1 stack reads `'string-append expects 2 arguments, got <n>' + checkString('string-append', args[0]) then checkString('string-append', args[1]) + return args[0] + args[1]`, and its error rows pin `(string-append "a")` → `...got 1` and `(string-append "a" "b" "c")` → `...got 3`. The shipped `str-append` (line 1601) has **no arity check at all** — it is variadic (`args.forEach((v) => checkString('str-append', v)); return args.join('');`), exactly as the §v0.2 builtin table pins it (SPEC line 384: "≥0, variadic … no arity error"): `(str-append "a")` → `a`, `(str-append "a" "b" "c")` → `abc`, `(str-append)` → `""`. The brief's explicit stack and its fixed test contract both pin the arity-check form (and `return args[0] + args[1]`), so `stringAppendFn` follows the brief's explicit form — adding the v0.13 `strArity` check the original lacks; `string-append` is therefore **stricter** than `str-append` (exactly 2 args vs. any arity), and for exactly two arguments the two agree (`args[0] + args[1]` ≡ `args.join('')`). The arity message wording is the v0.13 helper's own (`<name> expects <n> argument(s), got <m>` — emitted by `str-ref`, `strlen`, `string-downcase` et al.), so no wording is invented. `test/stringaliases.test.js` pins `(string-append "a")` → `string-append expects 2 arguments, got 1` and `(string-append "a" "b" "c")` → `...got 3` per the fixed contract.
2. **`str-ref`'s s-check wording.** The brief pins `checkString('string-ref', args[0])` → `string-ref expects a string, got 5` for the `(5 0)` row; the shipped `str-ref`'s own s-check is inline (line 1608) with the wording `str-ref expects a string as its first argument, got ${format(s)}`. The brief's explicit instruction and the fixed test row pin the `checkString` form (the §v0.19.1 pattern — `stringDowncaseFn` uses `checkString` because `str-downcase` does; `str-ref` does not), so the alias's s-check diverges from the original's wording while the i-checks are copied verbatim (`string-ref expects a number as its second argument, got <v>` from line 1609; `string-ref: index <i> out of range for string of length <n>` from line 1611). Consequence pinned: `(string-ref 5 0)` → `string-ref expects a string, got 5` while `(str-ref 5 0)` → `str-ref expects a string as its first argument, got 5`.
3. **The "v0.20 alias pattern" label.** The brief cites "the v0.20 alias pattern itself from `stringDowncaseFn` (line 813)". `stringDowncaseFn` ships at line 813 exactly as the brief says — under the **v0.19** header (§v0.19.1, the case-ops section; the §v0.20 section is `apply`/`gcd`/`lcm`). The pattern is the §v0.19.1 named-const alias precedent; the brief's "v0.20" is a version-number slip, not a second pattern.
4. **`str-substr` remains un-normalized.** The brief's family list ("string-downcase/string-upcase/…/symbol->string but no string-append, no string-ref and no string-length") omits `str-substr` (line 1615), which also has no `string-substr` twin. v0.37 normalizes the three names the brief names; `str-substr` is a fourth un-normalized `str-*` name left as-is (out of scope — the feature set is fixed).

The prior open discrepancies (the §v0.36 `fold` value, §v0.30 `("banana","a")` → `3`-vs-`2`, §v0.29 `(list-tail (quote (a b)) 5)` → `()`, §v0.27 `("HELLO","LO")` → `#f`, §v0.26 `("ababab","b")` → `3`) are unchanged and none of them touches v0.37. The v0.28/v0.31–v0.35 rounds shipped with zero corrections; v0.37 ships with the four documentation notes above (the brief's own pre-grounding instruction: "the codebase wins and the spec section documents the truth").

### v0.37.6 v0.1–v0.36 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.36 precedent); `strArity` (line 94), `checkString` (line 106), `format` and the `SxprError` import are reused with their exact templates, not refactored.
- `test/stringaliases.test.js`: created in v0.37 — the §v0.37.1–§v0.37.3 batteries (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson).
- `test/strings.test.js` / `test/stringext.test.js` / `test/casing.test.js`: the v0.1 `strlen`/`str-append`/`str-ref` entries (lines 1596–1614) and the v0.19 `stringUpcaseFn`/`stringDowncaseFn` consts (lines 807/813) stay byte-identical → pass; the three new consts mirror their stacks with new names, not a refactor (the §v0.19 `stringUpcaseFn`-mirrors-`str-upcase` precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `string-append`, `string-ref`, `string-length` in sorted position (the §v0.12–§v0.36 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`) — no barrel change.

## v0.38 — assv, string-copy, substring

**Scope.** v0.38 adds exactly three features — **`assv`** (a new `BUILTIN_TABLE` entry, 192 → 195: the eqv-sibling alias of §v0.1 `assq` — the named const `assqFn` at line 691, whose table entry `'assq': assqFn,` (line 1881) stays byte-identical. Racket's `assv` is the `eqv?`-based assoc; the dialect's `eqValues` (lines 669–675, the §v0.17.1 `eq?` rules — numbers by value, symbols by identity, strings by value, containers by reference identity) already IS the `eqv?` collapse, so `assv` copies `assq`'s behavior EXACTLY with the name swapped — the §v0.19.1 `stringDowncaseFn` alias pattern (a separate named const `assvFn`, NOT a shared reference): `assqFn`'s exact stack — `listArity('assv', args, 2)` → `assv expects 2 arguments, got <n>` + `k` NEVER type-checked (the `assq` precedent — `(assv (vector) (quote ()))` returns `#f` with no error) + `checkListArg('assv', '', lst)` → `assv expects a list, got <format(lst)>` + the loop (`if (!Array.isArray(el)) continue` — the §v0.6 `assoc` precedent; `if (eqValues(k, el[0])) return el` — returns the PAIR, not the value, the `assq` return shape) + `return false` when no match), **`string-copy`** (a new entry: the string sibling of the copy family — `list-copy` (const `listCopyFn` at line 616, table entry line 1872), `vector-copy` (line 1896), `hash-copy` (line 1878) — and Racket's `(string-copy s)`; JS strings are immutable, so the copy is the SAME value (documented at §v0.38.5 note 2: `list-copy` returns a new array; `string-copy` returns the identical string, which is the correct semantics for an immutable type); stack: `strArity('string-copy', args, 1)` → `string-copy expects 1 argument, got <n>` + `checkString('string-copy', args[0])` → `string-copy expects a string, got <format(s)>` + `return args[0]`), and **`substring`** (a new entry: the modern alias of §v0.1 `str-substr` — the table's inline entry at lines 1653–1669, which stays byte-identical — Racket's `(substring s start end)`; `str-substr`'s EXACT stack copied with the name swapped, quirks and all (the §v0.37 `stringRefFn` quirk-copy precedent): the arity check `if (args.length !== 3)` with the message `substring expects 2 arguments, got <n>` (the v0.1 quirk — checks 3 but says 2; §v0.38.5 note 1) + `substring expects a string as its first argument, got <format(s)>` + `substring expects a number as its second argument, got <format(f)>` + `substring: from <format(f)> out of range for string of length <s.length>` + `substring expects a number as its third argument, got <format(t)>` + `substring: to must be an integer, got <format(t)>` + `t` CLAMPED (`Math.min(Math.max(t, 0), s.length)` — no to-range error ever) + `return s.slice(f, clampedT)`) — three new `BUILTIN_TABLE` entries and nothing else. §1–§7 and §v0.2–§v0.37 remain in force verbatim; this section extends §3.10 (builtin table: 192 → 195 entries); it adds no new value class, no new `format` case, no new error phase (every v0.38 builtin error uses the existing `'builtin'` phase), no new guard constant, and `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js` and `package.json` stay byte-identical to v0.37.

**Files touched by v0.38** (every other path in the tree stays byte-identical to v0.37):

| path | change |
|---|---|
| `src/builtins.js` | modify — three entries appended to `BUILTIN_TABLE` (192 → 195: `'assv': assvFn,` · `'string-copy': stringCopyFn,` · `'substring': substringFn,` after `'string-length': stringLengthFn,` at line 1946); the 192 existing entries and every existing module helper byte-identical incl. v0.1's pinned quirks (`assq: assqFn` line 1881, `'str-substr'` lines 1653–1669, `'list-copy': listCopyFn` line 1872 untouched); the new consts append after `stringLengthFn` (line 1607) per the §v0.19–§v0.37 named-const precedent — `assvFn` (`listArity('assv', args, 2)` + `const [k, lst] = args;` (k NEVER type-checked) + `checkListArg('assv', '', lst)` + the `if (!Array.isArray(el)) continue` / `if (eqValues(k, el[0])) return el` loop + `return false;` — `assqFn`'s exact stack and loop, name swapped), `stringCopyFn` (`strArity('string-copy', args, 1)` + `checkString('string-copy', args[0])` + `return args[0];` — the same value, §v0.38.5 note 2), `substringFn` (`str-substr`'s exact stack incl. the arity-message quirk and the clamped `t`, name swapped); **no import changes** — `SxprError` and `format` are already imported (lines 1–2) and `strArity` (line 94) / `listArity` (line 100) / `checkString` (line 106) / `checkListArg` (line 112) / `eqValues` (line 669) are this module's own helpers |
| `test/assv.test.js` | create — the §v0.38.1 battery: value rows (`k=1` with `((1 a) (2 b))` → `(1 a)` (the pair renders as a list); `k=(quote a)` with `((a x) (b y))` → `(a x)`; `k="a"` with `(("a" x))` → `(a x)` (strings by value — the `eqValues` rule; the string renders RAW inside the list); `k=3` with `((1 a))` → `#f`; `k=1` with `(5 6)` → `#f` (non-array entries skipped); `k=(vector)` with `(quote ())` → `#f` (`k` never checked — the `(assv (vector) (quote ()))` row runs via `runSource`, the `(vector)` builtin producing the Vector instance; a direct-call variant imports `Vector` from `../src/ast.js` — the barrel exports `runSource`/`installGlobals`/`SxprError`/`format`/`Sym` but not `Vector`)) + error rows (`(assv 1)` → `assv expects 2 arguments, got 1`; `(assv 1 5)` → `assv expects a list, got 5`; `(assv 1 (quote ((1 a))) 2)` → `...got 3`) — all via direct + `runSource` (state built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, the §v0.29 integrate-round lesson) |
| `test/stringcopy.test.js` | create — the §v0.38.2–§v0.38.3 batteries in one file (per the brief's fixed work-item list): `string-copy` value rows (`("abc")` → `"abc"`; `("")` → `""`; `("hello world")` → `"hello world"`) + error rows (`()` → `string-copy expects 1 argument, got 0`; `(5)` → `string-copy expects a string, got 5`; `("a" "b")` → `...got 2`) AND `substring` value rows (`("abcdef",1,3)` → `"bc"`; `("abcdef",0,6)` → `"abcdef"`; `("hello",3,5)` → `"lo"`; `("abc",0,99)` → `"abc"` (`t` clamped); `("abc",0,0)` → `""`) + error rows (`("abc",1)` → `substring expects 2 arguments, got 2` (the quirk, §v0.38.5 note 1); `(5,0,1)` → `substring expects a string as its first argument, got 5`; `("abc","x",1)` → `substring expects a number as its second argument, got x`; `("abc",5,6)` → `substring: from 5 out of range for string of length 3`; `("abc",0,1.5)` → `substring: to must be an integer, got 1.5`) — all via direct + `runSource` |
| `examples/v38.sxpr` | create — the §v0.38.5 program (FIXED by the brief); header comment pins the 8-line expected stdout (line 4 empty — the `(string-copy "")` row) |
| `src/eval.js`, `src/ast.js`, `src/lexer.js`, `src/parser.js`, `src/env.js`, `src/errors.js`, `src/index.js`, `bin/sxpr.js`, `package.json`, every other v0.1–v0.37 test and example | **unchanged** — `installGlobals` iterates `Object.entries(BUILTIN_TABLE)`, so the three new names are auto-defined with no barrel or bin change (the §v0.13–§v0.37 precedent) |

**Name-collision check (re-verified against the current 192-key table).** All three names — `assv`, `string-copy`, `substring` — are **NOT** existing `BUILTIN_TABLE` keys. Re-verified here against `src/builtins.js` (the §v0.26/§v0.30/§v0.34/§v0.36/§v0.37 method): a programmatic extraction of the `BUILTIN_TABLE` object literal counts exactly **192** keys and finds zero occurrences of the keys `'assv'`, `'string-copy'` or `'substring'` — and zero of the camelCase const names `assvFn`/`stringCopyFn`/`substringFn` — anywhere in the module. The assoc family carries `assoc` and `assq` (the named const `assqFn` at line 691, table entry `'assq': assqFn,` at line 1881) but no `assv`; the copy family carries `list-copy` (const at line 616, table entry at line 1872), `vector-copy` (line 1896) and `hash-copy` (line 1878) but no `string-copy`; `str-substr` exists (the inline entry at lines 1653–1669) but `substring` does not. This confirms the orchestrator's check of the current 192-key table. The three new keys add no aliasing conflict and change no existing lookup. Table count: 192 → 195.

**ALIAS CONVENTION.** v0.38 ships exactly three keys — `assv`, `string-copy`, `substring` — with no alternate twins, following the §v0.23–§v0.37 single-key precedent. All three are quoted in the table exactly as `'string-length': stringLengthFn,` is spelled: `'assv': assvFn,` · `'string-copy': stringCopyFn,` · `'substring': substringFn,`. `assv` is the eqv-sibling of `assq` in the Racket `assq`/`assv`/`assoc` sense: the dialect has no separate `eqv?` comparator — `eqValues` (lines 669–675) already IS the `eqv?` collapse — so `assv` ≡ `assq` behaviorally and ships as the §v0.19.1 named-const alias (a separate const with the name swapped into every message, NOT a shared reference — the `stringDowncaseFn`/`string-upcase` precedent). `string-copy` is the string sibling of the copy family and Racket's `(string-copy s)`; its return-shape divergence from `list-copy` (same value vs. new array) is forced by string immutability and documented at §v0.38.5 note 2. `substring` ≡ `str-substr` — Racket's modern `(substring s start end)` name — with the original's stack copied verbatim including the arity-message quirk (§v0.38.5 note 1); this closes the §v0.37.5 note 4 gap (`str-substr` was the last un-normalized `str-*` name — the brief pins the modern name `substring`, not `string-substr`).

**Helpers and originals reused — exact wording copied from `src/builtins.js` (none is refactored):**

```js
// v0.2 — listArity (line 100) — the arity helper assq/member/list-copy call; assvFn
// calls it with its name. It stays byte-identical:
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}
//   n=2 → `assv expects 2 arguments, got 1` · `assv expects 2 arguments, got 3`

// v0.2 — checkListArg (line 112) — the list-type check assq calls; assvFn calls it
//   with its name and the empty-pos form (the `assq expects a list, got …` shape).
//   It stays byte-identical:
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

// v0.17 — eqValues (lines 669–675) — the §v0.17.1 eq? rules (numbers/strings/booleans
//   by value within their own type, Sym by name, everything else by reference) —
//   already Racket's eqv? collapse; assvFn calls it exactly as assqFn does:
function eqValues(a, b) {
  if (typeof a === 'number' || typeof a === 'string' || typeof a === 'boolean') {
    return typeof b === typeof a && a === b; // primitives match only within their own type — cross-type → false
  }
  if (a instanceof Sym) return b instanceof Sym && a.name === b.name; // value-identified by name (the parser/assoc/deepEqual rule)
  return a === b; // Array/HashMap/Vector/Closure/Macro/Fiber/Watcher/builtin — reference identity; cross-type pairs → false
}

// v0.1 — assqFn (lines 691–700) — the exact stack and loop assvFn copies with the
//   name swapped; the table entry 'assq': assqFn (line 1881) stays byte-identical:
const assqFn = (args) => {
  listArity('assq', args, 2); // `assq expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [k, lst] = args;
  checkListArg('assq', '', lst); // `assq expects a list, got <format(lst)>` — the v0.2 helper, assoc's wording with the name replaced
  for (const el of lst) {
    if (!Array.isArray(el)) continue; // non-list entries have no car — the §v0.6 assoc precedent
    if (eqValues(k, el[0])) return el; // eq? rules (§v0.17.1) — NOT deepEqual (the assoc difference)
  }
  return false; // no match → #f
};

// v0.2 — listCopyFn (lines 616–620) — the copy-family shape stringCopyFn follows
//   (its table entry 'list-copy': listCopyFn at line 1872 stays byte-identical; the
//   return-shape divergence is §v0.38.5 note 2):
const listCopyFn = (args) => {
  listArity('list-copy', args, 1); // `list-copy expects 1 argument, got <n>` — the v0.2 helper, exact match
  checkListArg('list-copy', '', args[0]); // `list-copy expects a list, got <format(v)>`
  return args[0].slice(); // shallow copy: new array, same element references
};

// v0.1 — the table's inline str-substr entry (lines 1653–1669) — the exact check
//   stack and body substringFn copies with the name swapped; it stays byte-identical,
//   quirks and all (the arity check requires 3 but its message says 2 — §v0.38.5 note 1):
  'str-substr': (args) => {
    if (args.length !== 3) {
      throw new SxprError('builtin', `str-substr expects 2 arguments, got ${args.length}`);
    }
    const [s, f, t] = args;
    if (typeof s !== 'string') throw new SxprError('builtin', `str-substr expects a string as its first argument, got ${format(s)}`);
    if (typeof f !== 'number') throw new SxprError('builtin', `str-substr expects a number as its second argument, got ${format(f)}`);
    if (!Number.isInteger(f) || f < 0 || f > s.length) {
      throw new SxprError('builtin', `str-substr: from ${format(f)} out of range for string of length ${s.length}`);
    }
    if (typeof t !== 'number') throw new SxprError('builtin', `str-substr expects a number as its third argument, got ${format(t)}`);
    if (!Number.isInteger(t)) {
      throw new SxprError('builtin', `str-substr: to must be an integer, got ${format(t)}`);
    }
    const clampedT = Math.min(Math.max(t, 0), s.length);
    return s.slice(f, clampedT);
  },

// v0.13 — strArity (line 94) and checkString (line 106) — the helpers stringCopyFn
//   calls with its name; both stay byte-identical (their exact bodies are quoted in
//   §v0.37's helpers block — `strArity('string-copy', args, 1)` composes
//   `string-copy expects 1 argument, got <n>`; `checkString('string-copy', args[0])`
//   composes `string-copy expects a string, got <format(s)>` — format renders strings
//   RAW, src/ast.js line 71):
```

### v0.38.1 `assv` — the eqv-sibling alias of §v0.1 `assq` (src/builtins.js)

`(assv k lst)` — exactly two arguments (else `builtin: assv expects 2 arguments, got <n>` — the §v0.2 `listArity` wording with the name swapped, `assq`'s own arity form; arity before the list check — the `assq` order); `k` is **NEVER type-checked** (the `assq` precedent — `assqFn` destructures `const [k, lst] = args;` and passes `k` straight to `eqValues`, so any value is a legal key: `(assv (vector) (quote ()))` returns `#f` with no error); `lst` must be a list (else `builtin: assv expects a list, got <formatted>` — `checkListArg('assv', '', lst)` at line 112 with the name swapped — `assq`'s wording, itself `assoc`'s wording with the name replaced). The loop copies `assqFn`'s exactly: non-array entries are skipped (`if (!Array.isArray(el)) continue` — the §v0.6 `assoc` precedent: `(assv 1 (quote (5 6)))` → `#f`); the first entry whose `car` matches `k` via `eqValues` is RETURNED AS THE PAIR (`if (eqValues(k, el[0])) return el` — the `assq` return shape: `(assv 1 (quote ((1 a) (2 b))))` → `(1 a)`, the pair renders as a list, not just the value); no match → `false` → `#f`. `eqValues` is the §v0.17.1 `eq?` rules (numbers by value, symbols by identity, strings by value, containers by reference) — already Racket's `eqv?` collapse, which is why `assv` needs no separate comparison logic and copies `assq` verbatim. The §v0.19.1 alias pattern: a separate named const `assvFn` that copies `assqFn`'s body with the name swapped into every message, NOT a shared reference; `assq: assqFn` (line 1881) stays byte-identical.

**Reference implementation (a new module const appended after `stringLengthFn` at line 1607; the §v0.19–§v0.37 named-const precedent — existing entries byte-identical):**

```js
// v0.38 — assv (the eqv-sibling alias of §v0.1 assq — the named const assqFn at line
// 691 and its table entry 'assq': assqFn at line 1881, both byte-identical; the
// §v0.19.1 stringDowncaseFn alias pattern — a separate named const, the name swapped
// into every message, NOT a shared reference). Racket's assv is the eqv?-based assoc;
// eqValues (lines 669–675) already IS the eqv? collapse, so assv copies assq's stack
// exactly — k NEVER type-checked, the non-array-skip loop, the PAIR returned:
const assvFn = (args) => {
  listArity('assv', args, 2); // `assv expects 2 arguments, got <n>` — the v0.2 helper, assq's wording with the name swapped
  const [k, lst] = args; // k NEVER type-checked — the assq precedent
  checkListArg('assv', '', lst); // `assv expects a list, got <format(lst)>` — the v0.2 helper, assq's wording with the name swapped
  for (const el of lst) {
    if (!Array.isArray(el)) continue; // non-list entries have no car — the §v0.6 assoc precedent
    if (eqValues(k, el[0])) return el; // eq? rules (§v0.17.1) — returns the PAIR, not the value
  }
  return false; // no match → #f
};
```

Table entry (appended after `'string-length': stringLengthFn,`): `'assv': assvFn,`

**Pinned value rows.** `(assv 1 (quote ((1 a) (2 b))))` → `(1 a)` (the pair renders as a list) · `(assv (quote a) (quote ((a x) (b y))))` → `(a x)` (symbols by identity — the `eqValues` rule) · `(assv "a" (quote (("a" x))))` → `(a x)` (strings by value — the `eqValues` rule; the string renders RAW inside the list) · `(assv 3 (quote ((1 a))))` → `#f` · `(assv 1 (quote (5 6)))` → `#f` (non-array entries skipped — the §v0.6 `assoc` precedent) · `(assv (vector) (quote ()))` → `#f` (`k` never type-checked — the `assq` precedent; a Vector key against the empty list matches nothing and raises nothing).

**Pinned error rows.** `(assv 1)` → `builtin: assv expects 2 arguments, got 1` · `(assv 1 5)` → `builtin: assv expects a list, got 5` · `(assv 1 (quote ((1 a))) 2)` → `builtin: assv expects 2 arguments, got 3` (arity before the list check — the `assq` order).

### v0.38.2 `string-copy` — the string sibling of the copy family (src/builtins.js)

`(string-copy s)` — exactly one argument (else `builtin: string-copy expects 1 argument, got <n>` — the §v0.13 `strArity` wording with the name swapped; arity before type — the §v0.13 contract); `s` must be a string (else `builtin: string-copy expects a string, got <formatted>` — `checkString` at line 106 with the name swapped). Returns `args[0]` — the SAME string value. JS strings are immutable, so there is no separate mutable string object to produce: returning the identical value IS the correct copy semantics for an immutable type (the §v0.38.5 note 2 divergence from `list-copy`, which returns `args[0].slice()` — a new array — because arrays are mutable; `vector-copy` and `hash-copy` likewise build new containers). Racket's `(string-copy s)` likewise returns an equal string. The §v0.19.1 alias pattern (a separate named const `stringCopyFn`, NOT a shared reference); the copy family (`list-copy` const line 616 / table line 1872, `vector-copy` line 1896, `hash-copy` line 1878) stays byte-identical.

**Reference implementation (appended after `assvFn`):**

```js
// v0.38 — string-copy (the string sibling of the copy family — list-copy (const at
// line 616, table entry line 1872), vector-copy and hash-copy, all byte-identical;
// the §v0.19.1 stringDowncaseFn alias pattern — a separate named const, the name
// swapped into every message, NOT a shared reference). JS strings are immutable —
// the copy is the SAME value (§v0.38.5 note 2; list-copy returns args[0].slice()
// because arrays are mutable):
const stringCopyFn = (args) => {
  strArity('string-copy', args, 1); // `string-copy expects 1 argument, got <n>` — the v0.13 helper, exact wording with the name swapped
  checkString('string-copy', args[0]); // `string-copy expects a string, got <format(s)>` — the v0.13 helper, exact match
  return args[0]; // the identical string — correct copy semantics for an immutable type
};
```

Table entry: `'string-copy': stringCopyFn,`

**Pinned value rows.** `(string-copy "abc")` → `abc` (strings render RAW per §3 `format`) · `(string-copy "")` → `""` (empty — renders as a blank line) · `(string-copy "hello world")` → `hello world`.

**Pinned error rows.** `(string-copy)` → `builtin: string-copy expects 1 argument, got 0` · `(string-copy 5)` → `builtin: string-copy expects a string, got 5` · `(string-copy "a" "b")` → `builtin: string-copy expects 1 argument, got 2` (arity before type — the §v0.13 contract).

### v0.38.3 `substring` — the modern alias of §v0.1 `str-substr` (src/builtins.js)

`(substring s f t)` — Racket's `(substring s start end)`. The arity check is copied from `str-substr` (line 1654) verbatim with the name swapped — INCLUDING the v0.1 quirk: the check is `if (args.length !== 3)` but the message says `substring expects 2 arguments, got <n>` (checks 3, says 2; §v0.38.5 note 1 — the §v0.37 `stringRefFn` quirk-copy precedent: aliases copy quirks whole, they never "fix" them). Then `s` must be a string (else `builtin: substring expects a string as its first argument, got <formatted>` — the inline s-check wording copied from line 1658); then `f` must be a number (else `builtin: substring expects a number as its second argument, got <formatted>` — line 1659); then `f` is range-checked with `str-substr`'s exact condition and wording (`!Number.isInteger(f) || f < 0 || f > s.length` → `builtin: substring: from <formatted f> out of range for string of length <s.length>` — line 1661; note `f > s.length`, not `>=`, so `f === s.length` is legal and yields the empty slice); then `t` must be a number (else `builtin: substring expects a number as its third argument, got <formatted>` — line 1663); then `t` must be an integer (else `builtin: substring: to must be an integer, got <formatted>` — line 1665). `t` is then CLAMPED (`Math.min(Math.max(t, 0), s.length)` — line 1667 — no to-range error ever fires; `(substring "abc" 0 99)` → `abc`) and the result is `s.slice(f, clampedT)` (line 1668). The §v0.19.1 alias pattern; `'str-substr'` (the inline entry at lines 1653–1669) stays byte-identical.

**Reference implementation (appended after `stringCopyFn`):**

```js
// v0.38 — substring (the modern alias of §v0.1 str-substr — the table's inline entry
// at lines 1653–1669, which stays byte-identical; the §v0.19.1 stringDowncaseFn alias
// pattern — a separate named const, the name swapped into every message, NOT a shared
// reference). str-substr's EXACT stack copied with the name swapped, quirks and all
// (the §v0.37 stringRefFn quirk-copy precedent): the arity check `args.length !== 3`
// whose message says "expects 2 arguments" (the v0.1 quirk — §v0.38.5 note 1) and the
// clamped t (Math.min(Math.max(t, 0), s.length) — no to-range error ever):
const substringFn = (args) => {
  if (args.length !== 3) {
    throw new SxprError('builtin', `substring expects 2 arguments, got ${args.length}`); // the v0.1 quirk — checks 3, says 2 (§v0.38.5 note 1)
  }
  const [s, f, t] = args;
  if (typeof s !== 'string') throw new SxprError('builtin', `substring expects a string as its first argument, got ${format(s)}`);
  if (typeof f !== 'number') throw new SxprError('builtin', `substring expects a number as its second argument, got ${format(f)}`);
  if (!Number.isInteger(f) || f < 0 || f > s.length) {
    throw new SxprError('builtin', `substring: from ${format(f)} out of range for string of length ${s.length}`);
  }
  if (typeof t !== 'number') throw new SxprError('builtin', `substring expects a number as its third argument, got ${format(t)}`);
  if (!Number.isInteger(t)) {
    throw new SxprError('builtin', `substring: to must be an integer, got ${format(t)}`);
  }
  const clampedT = Math.min(Math.max(t, 0), s.length); // t CLAMPED — no to-range error ever
  return s.slice(f, clampedT);
};
```

Table entry: `'substring': substringFn,`

**Pinned value rows.** `(substring "abcdef" 1 3)` → `bc` · `(substring "abcdef" 0 6)` → `abcdef` · `(substring "hello" 3 5)` → `lo` · `(substring "abc" 0 99)` → `abc` (`t` clamped to `s.length`) · `(substring "abc" 0 0)` → `""` (empty) · `(display (substring "abcdef" 1 3))` prints `bc`.

**Pinned error rows.** `(substring "abc" 1)` → `builtin: substring expects 2 arguments, got 2` (the quirk — the check requires 3 args; the message says 2; §v0.38.5 note 1) · `(substring 5 0 1)` → `builtin: substring expects a string as its first argument, got 5` · `(substring "abc" "x" 1)` → `builtin: substring expects a number as its second argument, got x` (`format` renders the string raw — no quotes) · `(substring "abc" 5 6)` → `builtin: substring: from 5 out of range for string of length 3` · `(substring "abc" 0 1.5)` → `builtin: substring: to must be an integer, got 1.5` (the `typeof` check passes; `!Number.isInteger(1.5)` fires the `to must be an integer` wording — the `str-substr` behavior copied whole).

### v0.38.4 Exact-errors table (every v0.38 error case)

| phase | source | composed message |
|---|---|---|
| builtin | `env.get('assv')([1])` | `builtin: assv expects 2 arguments, got 1` (the `(assv 1)` row — the §v0.2 `listArity` wording, `assq`'s own form with the name swapped) |
| builtin | `env.get('assv')([1, 5])` | `builtin: assv expects a list, got 5` (the `(assv 1 5)` row — `checkListArg` with the name swapped) |
| builtin | `env.get('assv')([1, [[1, "a"]], 2])` | `builtin: assv expects 2 arguments, got 3` (the `(assv 1 (quote ((1 a))) 2)` row — arity before the list check) |
| builtin | `env.get('string-copy')([])` | `builtin: string-copy expects 1 argument, got 0` (the `(string-copy)` row) |
| builtin | `env.get('string-copy')([5])` | `builtin: string-copy expects a string, got 5` (the `(string-copy 5)` row) |
| builtin | `env.get('string-copy')(["a", "b"])` | `builtin: string-copy expects 1 argument, got 2` (the `(string-copy "a" "b")` row — arity before type) |
| builtin | `env.get('substring')(["abc", 1])` | `builtin: substring expects 2 arguments, got 2` (the `(substring "abc" 1)` row — the v0.1 arity quirk copied: the check requires 3 args, the message says 2; §v0.38.5 note 1) |
| builtin | `env.get('substring')([5, 0, 1])` | `builtin: substring expects a string as its first argument, got 5` (the `(substring 5 0 1)` row — the inline s-check wording copied from line 1658) |
| builtin | `env.get('substring')(["abc", "x", 1])` | `builtin: substring expects a number as its second argument, got x` (the `(substring "abc" "x" 1)` row — `format` renders the string raw, no quotes) |
| builtin | `env.get('substring')(["abc", 5, 6])` | `builtin: substring: from 5 out of range for string of length 3` (the `(substring "abc" 5 6)` row — the colon-form wording copied from line 1661) |
| builtin | `env.get('substring')(["abc", 0, 1.5])` | `builtin: substring: to must be an integer, got 1.5` (the `(substring "abc" 0 1.5)` row — `typeof 1.5 === 'number'` passes the type check; `!Number.isInteger(1.5)` fires the integer wording) |

(All v0.38 rows are `builtin` phase — none of the three names is a special form, so source-form calls like `(assv 1)`, `(string-copy 5)` or `(substring "abc" 1)` reach the table entries and produce the same messages as the direct calls above. `assv` composes `listArity` (line 100) + `checkListArg` (line 112) + `eqValues` (line 669) — zero new wording; `string-copy` composes `strArity` (line 94) + `checkString` (line 106) — zero new wording; `substring` copies `str-substr`'s five inline messages with the name swapped — zero new wording (the arity message is the original's own quirk, §v0.38.5 note 1).)

### v0.38.5 `examples/v38.sxpr` — feature tour with pinned stdout + brief-vs-shipped notes

Every line of the program is a `display` or `define` form, so the §5 echo rule adds nothing — the 9-form program yields exactly 8 stdout lines (the `define` line computes but prints nothing; line 4 is empty — `(display (string-copy ""))` writes the empty string plus its newline). `bin/sxpr.js` is untouched (the v0.21 lesson: the program contains no bare value or mutation form, so no echo line exists to dispute). The program is FIXED by the v0.38 brief — do not alter it. File content (pinned):

```
; v38.sxpr — v0.38 feature tour (SPEC.md §v0.38)
; Run: node bin/sxpr.js examples/v38.sxpr
; Pinned expected stdout — exactly the 8 lines after this comment block:
; (1 a)
; #f
; abc
;
; bc
; abcdef
; (a x)
; lo

(display (assv 1 (quote ((1 a) (2 b)))))
(display (assv 3 (quote ((1 a)))))
(display (string-copy "abc"))
(display (string-copy ""))
(display (substring "abcdef" 1 3))
(display (substring "abcdef" 0 6))
(display (assv (quote a) (quote ((a x) (b y)))))
(display (substring "hello" 3 5))
(define v38 (quote ((1 a))))
```

Derivation notes: line 1 `(assv 1 (quote ((1 a) (2 b))))` → the pair `[1, "a"]` → `(1 a)` (the PAIR renders as a list — the `assq` return shape; the string `a` inside renders RAW per §3 `format`); line 2 `(assv 3 (quote ((1 a))))` → `false` → `#f`; line 3 `(string-copy "abc")` → `"abc"` → `abc`; line 4 `(string-copy "")` → `""` → the empty line; line 5 `(substring "abcdef" 1 3)` → `"bc"` → `bc`; line 6 `(substring "abcdef" 0 6)` → `"abcdef"` → `abcdef`; line 7 `(assv (quote a) (quote ((a x) (b y))))` → the pair `[a, x]` → `(a x)` (symbols by identity — the `eqValues` rule); line 8 `(substring "hello" 3 5)` → `"lo"` → `lo`; line 9 `(define v38 (quote ((1 a))))` prints nothing (the §5 echo rule silences `define`).

**Brief-vs-shipped notes (the standing "the codebase wins" lesson).** The v0.38 brief was pre-grounded against the shipped code this session, and every line reference and pinned row above was re-derived against `src/builtins.js` with ZERO corrections: the table holds exactly 192 keys; `assqFn` is at line 691 with its table entry at line 1881; `str-substr` is the inline entry at lines 1653–1669; `listCopyFn` is at line 616 with its table entry at line 1872; `stringDowncaseFn` is at line 813 — all exactly as the brief states (the v0.37 lesson — where the workflow text once listed line 7 as `ABC` and the shipped example correctly rendered `ABc`, here the brief and the file agree). Two documentation notes, neither a semantic change to the feature set:

1. **The `substring` arity-message quirk (the v0.1 quirk copied whole).** `str-substr` (line 1654) checks `if (args.length !== 3)` but throws `str-substr expects 2 arguments, got ${args.length}` — it requires three arguments and its message says two. `substringFn` copies the check and the message verbatim with the name swapped, so `(substring "abc" 1)` → `substring expects 2 arguments, got 2` — the message says "2" while reporting "got 2" for a call that supplies two of the three required arguments. The §v0.37 `stringRefFn` precedent (the `str-ref` `1.5` quirk was copied whole, never "fixed"): aliases copy quirks, they don't repair them. The original's wording is preserved; no wording is invented.
2. **`string-copy` returns the same value.** `list-copy` (line 616) returns `args[0].slice()` — a NEW array with the same element references — because lists are mutable; `vector-copy` and `hash-copy` likewise build new containers. JS strings are immutable, so `stringCopyFn` returns `args[0]` — the identical string value. This is the correct copy semantics for an immutable type (there is no separate mutable string object to produce; Racket's `(string-copy s)` likewise returns an equal string), and the divergence from the copy family's new-container shape is forced by the type, not a deviation from the brief (which pins `return args[0]`).

The prior open discrepancies (the §v0.36 `fold` value, §v0.30 `("banana","a")` → `3`-vs-`2`, §v0.29 `(list-tail (quote (a b)) 5)` → `()`, §v0.27 `("HELLO","LO")` → `#f`, §v0.26 `("ababab","b")` → `3`) are unchanged and none of them touches v0.38. The v0.28/v0.31–v0.35 rounds shipped with zero corrections; v0.37 shipped four documentation notes; v0.38 ships with ZERO corrections — the brief's line references and pinned rows all match the shipped file, and the two notes above document the originals' quirks per the brief's instruction ("the codebase wins and the spec section documents the truth").

### v0.38.6 v0.1–v0.37 compatibility matrix

- `test/builtins.test.js`: fixed table — appending three keys cannot break it (the §v0.13–§v0.37 precedent); `listArity` (line 100), `strArity` (line 94), `checkString` (line 106), `checkListArg` (line 112), `eqValues` (line 669), `format` and the `SxprError` import are reused with their exact templates, not refactored.
- `test/assv.test.js`: created in v0.38 — the §v0.38.1 battery (direct-call value + error rows via the `env.get(name)(args)` pattern, plus `runSource` rows — the §v0.32 `test/index.test.js` shape). Test state is built via `runSource` (`define ...`) or direct API calls, never `env.set` — `Environment` defines only `define()`/`get()`, and `runSource` always evaluates against a fresh `installGlobals()` environment (the §v0.29 integrate-round lesson). The `(assv (vector) (quote ()))` row runs via `runSource` (the `(vector)` builtin produces the Vector instance — the barrel exports `runSource`/`installGlobals`/`SxprError`/`format`/`Sym` but not `Vector`; a direct-call variant imports `Vector` from `../src/ast.js`).
- `test/stringcopy.test.js`: created in v0.38 — the §v0.38.2–§v0.38.3 batteries in one file (both `string-copy` and `substring` rows, per the brief's fixed work-item list), same direct + `runSource` shape.
- `test/assoc.test.js` / `test/stringext.test.js` / `test/listmut.test.js`: the §v0.1 `assq: assqFn` entry (line 1881), the `'str-substr'` inline entry (lines 1653–1669) and `'list-copy': listCopyFn` (line 1872) stay byte-identical → pass; the three new consts mirror their stacks with new names, not a refactor (the §v0.19 `stringDowncaseFn`-mirrors-`str-downcase` precedent).
- `test/cli.test.js`: `bin/sxpr.js` and `package.json` untouched → `sxpr 0.1.0`, the usage text, and the square/fib stdouts unaffected.
- `test/heap.test.js`: `typeName` untouched and the test computes names dynamically (sorted-keys assertion) → `heap-dump` output gains `assv`, `string-copy`, `substring` in sorted position (the §v0.12–§v0.37 precedent).
- `src/index.js` unchanged: the barrel already exports every name the new tests import from it (`runSource`, `SxprError`, `installGlobals`, `format`) — no barrel change.
