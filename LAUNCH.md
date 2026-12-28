# LAUNCH.md — Sxpr launch copy

Repo: https://github.com/QFiSouthaven/sxpr · Playground: https://qfisouthaven.github.io/sxpr/
Facts used throughout: 366 builtins · 1,432 passing tests · 126 test files · 80 examples · v0.1–v0.76 · 17 value types (Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Exn, Values, Struct, Void)

---

## 1. Repo metadata

**Description (129 chars):**
Sxpr: a zero-dependency Lisp whose value model is the AST — 17 value classes, 366 builtins, and 1,432 passing tests across 76 versions.

**Topics:**
`lisp` `programming-language` `interpreter` `homoiconic` `ast` `javascript` `nodejs` `esm` `zero-dependency` `functional-programming` `language-implementation` `playground`

**License:** MIT

---

## 2. Show HN post (~150 words)

**Title:** Show HN: Sxpr – a zero-dependency Lisp whose value model is the AST

**Body:**

Sxpr is a pure Node.js ESM Lisp with zero dependencies — no npm install, no build step. The twist is the value model: it *is* the AST. Every value is one of 17 classes (Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Exn, Values, Struct, Void), and code is literally the same structure. A struct renders as data:

```lisp
(struct point (x y))
(define p (point 3 4))
(display p)   ; → #<point 3 4>
```

Stats: 366 builtins, 1,432 passing tests across 126 test files, 80 examples, shipped in 76 versions from v0.1 to v0.76. Every example pins its expected stdout byte-for-byte, so "green" is the contract.

Build story: I'm a vibe coder working with two agents — Claude Code reviews and lands the work, Gemma 4 writes the feature rolls. One standing order: verify, commit, next version.

Playground: https://qfisouthaven.github.io/sxpr/ — try it, then tell me what's missing.

---

## 3. r/programming + r/lisp post (~200 words)

**Title:** Sxpr: a zero-dependency Lisp where the value model is the AST — 17 value types, 366 builtins, 1,432 tests

**Body:**

Hi r/lisp — this is a Lisp I built with two AI agents, Claude Code and Gemma 4, with me as the human in the loop. Pure Node.js ESM, zero dependencies, one interpreter. 17 value types: Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Exn, Values, Struct, Void. The value model is the AST — code and data are the same structure — and 1,432 tests across 126 files keep it honest.

To the Racket purists, honestly:

- **No quote sugar.** You write `(quote (1 2 3))`, not `'(1 2 3)`. The sugar would hide the one thing this language is about: the reader's output *is* eval's input.
- **A render convention instead of print forms.** Values render as `#<point 3 4>`, `#<closure>`, `#<builtin>` — one uniform `#<...>` convention for every value class, not Racket's per-type print forms. It exists so every example can pin its stdout byte-for-byte.
- **No dotted pairs.** `cons` requires a list tail.
- **It's an interpreter, not a compiler.** No module system, no syntax system, no contracts. It isn't trying to be Racket; it's a language that fits in one repo and runs anywhere Node runs.

Playground: https://qfisouthaven.github.io/sxpr/ · Repo: https://github.com/QFiSouthaven/sxpr — criticism welcome, especially from people who've written a Lisp before.

---

## 4. X / Twitter thread (6 tweets)

**1/**
I built a Lisp. Not a toy one: 366 builtins, 17 value types, 1,432 passing tests, 76 versions. The twist is the value model — it IS the AST. Code and data are literally the same structure. How a vibe coder shipped a real language with two AI agents:

**2/**
In Sxpr every value is one of 17 classes: Sym, Closure, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Exn, Values, Struct, Void. A struct renders as data:

(struct point (x y))
(define p (point 3 4))
(display p) → #<point 3 4>

**3/**
1,432 tests across 126 test files. Every example pins its expected stdout byte-for-byte — run `node bin/sxpr.js examples/v72.sxpr` and the output must match the comment block exactly. Green tests are the contract.

**4/**
Built by a two-agent pipeline: Claude Code plans, reviews and lands the patches; Gemma 4 writes the feature rolls. I'm the human in the middle — I read the SPEC, run the tests, ship. 76 versions, one standing order: verify, commit, next.

**5/**
No install, no build step. Pure Node.js ESM, zero dependencies. There's a browser playground — type an expression, watch the value render: https://qfisouthaven.github.io/sxpr/
Repo: https://github.com/QFiSouthaven/sxpr

**6/**
v0.1 → v0.76, one continuous chain. Each version: one feature, one pinned example, tests green, commit, next. 80 examples, 76 versions, still going — v0.77 is next.
