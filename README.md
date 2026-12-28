# Sxpr

**A zero-dependency Lisp whose value model is the AST — 17 value classes, 375 builtins, and 1,454 passing tests across 78 versions.**

From v0.1 to v0.78: 128 test files, 82 examples and 375 builtins in a pure Node.js ESM Lisp with zero dependencies, built continuously by a two-agent pipeline.

**Live demo:** [https://qfisouthaven.github.io/sxpr/](https://qfisouthaven.github.io/sxpr/) — the browser playground, running the same `src/index.js` as the CLI.

## What it is, in three sentences

Sxpr is a Lisp written in pure Node.js ESM with zero dependencies — no packages, no devDependencies, no build toolchain, just `node`. Its core idea is homoiconicity taken literally: the value model *is* the AST (numbers are JS numbers, identifiers are `Sym` instances, lists are JS arrays, functions are `Closure` instances), so `car`/`cdr`/`cons` read and write executable structure and `quote` returns code as data with zero conversion. It is a niche dialect, not a Scheme or Racket replacement — a spec-driven build that grew from a ~600-line MVP into 356 builtins and 17 value classes, and we are proud of exactly that: every version is pinned by tests and byte-exact example output.

## Quickstart

```sh
git clone https://github.com/QFiSouthaven/sxpr.git
cd sxpr
node bin/sxpr.js examples/v78.sxpr
```

Run the test suite (Node's own runner, no test framework installed):

```sh
npm test        # → node --test
```

Rebuild the playground bundle from source (the only build step in the repo, and it exists only for the web demo):

```sh
npx --yes esbuild@0.24.0 src/index.js --bundle --format=esm --outfile=web/sxpr.bundle.js --alias:node:fs=./web/fs-shim.js
```

## Dialect contract

Five rules the dialect never breaks, whatever it grows:

1. **No quote sugar.** There is no `'x` reader shorthand — the lexer has no apostrophe token. Quote is written in full: `(quote x)`. (Backtick and comma were added in v0.4 for `quasiquote`/`unquote`; plain quote still has no sugar.)
2. **No bare empty list.** `()` is not a datum literal; the empty list is written `(quote ())`.
3. **`format` renders strings raw.** `(display "hi")` prints `hi` — no quotes, no escaping. Later value classes reuse this rule verbatim: `Box`, `Exn`, `Values` and `Struct` all render their contents raw.
4. **The echo rule.** In file mode a top-level form's result is printed **only if the form is neither a `define` form nor a `(display …)` call** — which is what keeps every example's stdout pinned exactly.
5. **Booleans are JS `true`/`false`.** `#t` and `#f` are the JS booleans themselves, not a boxed class, and only `#f` is falsy — `0`, `""` and `()` are all truthy in test position.

## Value model

Every value class in `src/ast.js` and its exact `format()` rendering:

| Value class | Rendered as | Example output |
|---|---|---|
| `number` | `String(n)` | `42`, `-3.5` |
| `string` | raw characters — no quotes, no escapes | `hello` |
| `boolean` | `#t` / `#f` (JS `true` / `false`) | `#t` |
| `Sym` | the bare name | `foo` |
| list (`Value[]`) | `(a b c)`, recursive; `[]` → `()` | `(1 2 3)` |
| `Closure` | `#<closure (params…)>` | `#<closure (x y)>` |
| `Macro` | `#<macro name>` | `#<macro twice>` |
| `Fiber` | `#<fiber state>` | `#<fiber new>` |
| `Watcher` | `#<watcher path>` | `#<watcher examples>` |
| `HashMap` | `#<hashmap entry-count>` | `#<hashmap 3>` |
| `Vector` | `#(items…)` | `#(1 2 3)` |
| `Box` | `#<box value>` / `#<box-immutable value>` | `#<box 5>` |
| `Bytes` | `#u(bytes…)` | `#u(104 105)` |
| `Promise` | `#<promise>` — forced value not shown; unforced and forced render identically | `#<promise>` |
| `Keyword` | `#:name` | `#:foo` |
| `Stream` | `#<stream items…>`; empty → `#<stream>` | `#<stream 1 2 3>` |
| `Date` | `#<date YYYY-MM-DD HH:MM:SS>` (month/day/time zero-padded; weekday/year-day/zone stored but not rendered) | `#<date 2026-12-26 09:05:00>` |
| `Exn` | `#<exn message>` (message rendered raw) | `#<exn boom>` |
| `Values` | `#<values items…>`; empty → `#<values>` | `#<values 1 2>` |
| `Struct` | `#<name fields…>`; fieldless → `#<name>` | `#<point 1 2>` |
| `Void` | `#<void>` | `#<void>` |
| JS function (builtin) | `#<builtin>` | `#<builtin>` |

## Feature history

Every version, one line each, from the SPEC headings:

| Version | Shipped |
|---|---|
| v0.1 | Sxpr — Language Specification v0.1.0 (core language: lexer, parser, evaluator, four special forms, 17 builtins) |
| v0.2 | Extensions |
| v0.3 | Macros, numeric stdlib, file I/O |
| v0.4 | Syntax-quote/unquote, iteration forms, parse-int |
| v0.5 | apply, sort, error/try |
| v0.6 | eval, assoc, string comparisons |
| v0.7 | import, case, gensym |
| v0.8 | Conversions, destructive mutation, do |
| v0.9 | Fibers, filesystem watcher, heap utilities |
| v0.10 | Hash maps, for-each, with-output-to-string |
| v0.11 | equal?, vectors, error-handler stack |
| v0.12 | numeric stdlib, list stdlib, type-of |
| v0.13 | string stdlib completion |
| v0.14 | predicate set and higher-order predicates |
| v0.15 | JSON serialization and list mutation helpers |
| v0.16 | let*/letrec scoping forms and hash library completion |
| v0.17 | identity equality, search, and combinators |
| v0.18 | sort-by, group-by, deep-copy, curry |
| v0.19 | string-upcase, string-downcase, number->string, when/unless |
| v0.20 | apply, gcd, lcm |
| v0.21 | remove, dedupe, vector-copy, vector-fill! |
| v0.22 | flatten, partition, replicate |
| v0.23 | str-repeat, number->hex, hex->number |
| v0.24 | number->binary, binary->number, number->octal, octal->number |
| v0.25 | pair?, butlast, string-pad |
| v0.26 | take-right, drop-right, string-lastindexof |
| v0.27 | string-starts-with?, string-ends-with?, truncate |
| v0.28 | string->list, list->string, string-empty? |
| v0.29 | list-tail, vector-empty?, hash-empty? |
| v0.30 | take-while, drop-while, string-count |
| v0.31 | union, intersection, difference |
| v0.32 | memq, list-index, vector-index |
| v0.33 | string-contains?, vector-map, vector-for-each |
| v0.34 | vector-append, hash-map, hash-for-each |
| v0.35 | vector-count, vector-member, subset? |
| v0.36 | foldr, append-map, filter-map |
| v0.37 | string-append, string-ref, string-length |
| v0.38 | assv, string-copy, substring |
| v0.39 | symbol=?, boolean=? |
| v0.40 | quotient, remainder, modulo |
| v0.41 | cadr, cddr, caddr |
| v0.42 | memp, assp (+ the v0.41 cddr correction) |
| v0.43 | add1, sub1, string-titlecase |
| v0.44 | caar, cdar, cadddr, cdddr |
| v0.45 | format (the template builtin) |
| v0.46 | cddddr + the first/second/third/fourth/fifth positional aliases |
| v0.47 | void/void? (the Void value class) |
| v0.48 | make-string, string-foldcase, eqv?, exact, inexact (the final pure Racket names) |
| v0.49 | write, print, newline (the Racket port trio) |
| v0.50 | box, unbox, set-box!, box?, box-immutable (the Racket box family) |
| v0.51 | andmap, ormap, foldl, compose1, exact->inexact, inexact->exact (the Racket alias batch) |
| v0.52 | exact-round, exact-truncate, exact-floor, exact-ceiling, negate, square (Racket alias batch #2) |
| v0.53 | real?, rational?, nan?, infinite?, finite?, remv, remq (number-predicate tower + removal aliases) |
| v0.54 | numerator, denominator, make-list, make-vector (rational destructors + constructor pair) |
| v0.55 | displayln, writeln, printf, complex?, integer?, exact-integer?, exact-nonnegative-integer? (output-family completion + predicate batch #2) |
| v0.56 | bit-and, bit-or, bit-xor, bit-not, arithmetic-shift (Racket bitwise family) |
| v0.57 | regexp-match, regexp-replace, regexp-split, regexp-quote (Racket regexp family on the JS RegExp engine) |
| v0.58 | list*, append*, make-hash (list/hash family completion) |
| v0.59 | getenv, random, current-inexact-milliseconds, file-size (system introspection) |
| v0.60 | hash-set*!, hash-keys, hash-values, hash-copy, hash-clear! (hash family completion #2) |
| v0.61 | bytes family (Bytes value class + ten builtins) |
| v0.62 | long-tail parity #1 (cube, memv, remv*, remq*, remove*, box-cas!, current-seconds, current-inexact-monotonic-milliseconds, bytes<?) |
| v0.63 | math functions (sin, cos, tan, asin, acos, atan, log, exp, log2, log10, sinh, cosh, tanh, cbrt, hypot) |
| v0.64 | delay, force, promise? (the Promise value type) |
| v0.65 | exact?, inexact?, integer-sqrt (long-tail parity #2) |
| v0.66 | keyword?, keyword->string, string->keyword (the Keyword value type) |
| v0.67 | the stream family (stream, stream-null, stream-null?, stream-cons, stream-car, stream-cdr, stream-ref, stream->list, stream-length, stream-take, stream-drop, stream-map, stream-filter, stream-append, stream-reverse) |
| v0.68 | the date family (date, date?, date-year, date-month, date-day, date-hour, date-minute, date-second, date-week-day, date-year-day, date-zone-offset) |
| v0.69 | the exn family (exn, exn?, exn-message, raise) |
| v0.70 | the values protocol (values, quotient/remainder, define-values, let-values) |
| v0.71 | with-handlers (the catch story) |
| v0.72 | struct part 1 (the Struct value type + the struct special form) |
| v0.73 | struct part 2 (the mutators) |
| v0.74 | date utilities (date->string + string->date) |
| v0.75 | parameters (Parameter class, make-parameter/parameter?, parameterize) |
| v0.76 | input ports (InputPort class, open-input-string/read-line/read-string/read-char, eof/eof?) |
| v0.77 | output ports (OutputPort class, open-output-string/output-port?/get-output-string, display-to-port/write-string/write-char, newline port arg) |
| v0.78 | port close (close-input-port/close-output-port, port?, closed fields + closed-checks) |

## Testing

- **1,454 passing tests across 128 test files**, run by `node --test` with `node:test` + `node:assert/strict` — zero test-framework dependencies.
- **82 example programs**, each with its stdout pinned byte-for-byte in the spec; the examples are the contract, not decoration.
- **Adversarial verification:** every version's implementation is checked against its spec section before it is accepted — the verifier's job is to find where the code diverges from the pinned contract (exact error strings, exact stdout), not to confirm it runs.

## Build method

Sxpr is built by a two-agent pipeline: Claude Code writes the spec for each version — exact contracts, error strings, pinned example stdout — and then verifies the implementation against it; Gemma 4 writes the implementation code, handed off through the `belt_llm` MCP tool. When Gemma's output fails verification, the pipeline either rerolls the generation or Claude patches it directly. The spec, not the implementer, is the source of truth.

## License

MIT — see [LICENSE](LICENSE). Use it, fork it, build on it; the record of how it was built is the part that can't be forked.
