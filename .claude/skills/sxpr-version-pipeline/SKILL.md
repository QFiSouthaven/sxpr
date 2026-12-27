---
name: sxpr-version-pipeline
description: Codifies the Sxpr version pipeline — the canonical Workflow script shape (meta block, DIR/MODEL/SYS constants, six schemas, and the architect → per-file Gemma coder → integrate → fixer → verify stages), the orchestrator's pre-commit verification batch, commit-message anatomy, script-authoring gotchas, and the chain-without-waiting cadence. Use when building, launching, resuming, or committing any Sxpr version (vNN) in C:/Users/Falki/Documents/interpreter.
---

# Sxpr version pipeline

Recipe for shipping one Sxpr version (vNN). Author each new Workflow script by copying the most recent one in `C:/Users/Falki/.claude/projects/C--Users-Falki-Documents-interpreter/<session>/workflows/scripts/` (latest: `sxpr-v73-wf_992d4800-e80.js`) and substituting the version's FEATURES/PROGRAM/PIN/file list.

## 1. Canonical Workflow script shape

**meta** — pure literal, no interpolation:

```js
export const meta = {
  name: 'sxpr-vNN',
  description: 'Sxpr v0.NN — <feature>: <one-line detail>. Claude specs it, Gemma 4 writes the code via belt_llm, integrate until green, verify against pinned outputs',
  phases: [
    { title: 'Plan', detail: 'architect appends v0.NN contracts to SPEC.md, emits per-file work items' },
    { title: 'Implement', detail: 'one belt_llm handoff per file: <exact file list>' },
    { title: 'Integrate', detail: 'full suite incl. v0.1-v0.(NN-1) regression, fix rounds until green (max 3)' },
    { title: 'Verify', detail: 'vNN example + v0.1-v0.(NN-1) pinned examples + adversarial checks' },
  ],
}
```

**constants** (exact values, every version):

```js
const DIR = 'C:/Users/Falki/Documents/interpreter'
const MODEL = 'gemma-4-12b-it-heretic-qat'
const SYS = 'You are a code generator. Return ONLY source code — no prose, no explanations, no markdown fences, no planning notes, no conversational filler. If the request cannot be expressed as code, return the closest valid source file.'
```

Then `const FEATURES` (the fixed feature-set contract), `const PROGRAM` (the exact example program), `const PIN` (its exact expected stdout).

**six schemas** (exact shapes, every version):

```js
const WORK_ITEM = { type: 'object', properties: { file: { type: 'string' }, action: { type: 'string', enum: ['modify', 'create'] }, brief: { type: 'string' } }, required: ['file', 'action', 'brief'] }
const PLAN_SCHEMA = { type: 'object', properties: { workItems: { type: 'array', items: WORK_ITEM } }, required: ['workItems'] }
const CODE_SCHEMA = { type: 'object', properties: { file: { type: 'string' }, ok: { type: 'boolean' }, rerolled: { type: 'boolean' }, fallback: { type: 'boolean' }, notes: { type: 'string' } }, required: ['file', 'ok', 'notes'] }
const TEST_SCHEMA = { type: 'object', properties: { passed: { type: 'boolean' }, summary: { type: 'string' }, failures: { type: 'array', items: { type: 'string' } } }, required: ['passed', 'summary', 'failures'] }
const FIX_SCHEMA = { type: 'object', properties: { fixed: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } }, required: ['fixed', 'notes'] }
const VERIFY_SCHEMA = { type: 'object', properties: { works: { type: 'boolean' }, examplesRun: { type: 'array', items: { type: 'string' } }, observations: { type: 'string' } }, required: ['works', 'examplesRun', 'observations'] }
```

**statement order**: meta → constants → FEATURES/PROGRAM/PIN → schemas → `phase('Plan')` + `log(...)` → plan agent → `phase('Implement')` + log → `coderPrompt` → parallel build → failedBuilds log → `phase('Integrate')` loop → `phase('Verify')` → return block:

```js
return {
  workItems: plan.workItems.map(w => w.file),
  built: built.map(b => ({ file: b.file, ok: b.ok, rerolled: !!b.rerolled, fallback: !!b.fallback })),
  testsGreen: green,
  finalTests,
  acceptance: verify,
}
```

## 2. The five stages

### architect (Plan) — `agent(prompt, { label: 'architect', phase: 'Plan', schema: PLAN_SCHEMA, effort: 'high' })`
Prompt, in order:
1. `You are the v0.NN architect for the Sxpr language at ${DIR}. Read ${DIR}/SPEC.md (v0.1 through v0.(NN-1) sections), read <each modify-target> in full (<preserve-verbatim clause naming the shipped precedents>)`.
2. NAME-COLLISION CHECK (the v0.60 lesson — extract from the live table, never from grepping quoted forms): the table is 356 keys since v0.70 (v0.69's 354 plus values and quotient/remainder); for a special form verify the SPECIAL_FORMS array (eval.js L50) lacks the name and state the result in the spec section.
3. `Function names are FIXED by the orchestrator: <names>` and `Copy the EXACT style from the shipped code the brief names with line numbers: <precedents>`.
4. STANDING LESSONS block (apply them): (1) The §5 echo rule (bin/sxpr.js L61) echoes every top-level form EXCEPT exact `define` and `display` heads; the example program is FIXED; never touch bin/sxpr.js; the shipped display returns its ARGUMENT (displayln returns VOID — the v0.70 pin correction). (2) Correction history chain v0.44→v0.72 (v0.44 cdddr row; v0.53's `Number.isInfinite` — JS HAS NO SUCH METHOD, §v0.53.4; v0.55's 9-vs-12-line pin miss, §v0.55.10; v0.60 shipped ONE builtin under a five-name headline, amended c620f6a; v0.61's `got "x"` vs raw-x lesson; v0.63 two fallback:true read in full; v0.64 green r2, amended cdea742; v0.65 green r2; v0.66 bff4e89; v0.67 92a54ac — throws rows need the `builtin: ` prefix; v0.68 1a09420 — globalThis.Date.now() shadowing fix; v0.69 073a8b5 — ENETUNREACH resume; v0.70 — first eval.js form, cases in BOTH evaluators (runLoop + evalGen), the precedent for every later form; v0.71 — errors.js real signature is `opts {line, col}`, the value param adapted to `opts instanceof Exn ? opts : opts.value ?? undefined`; v0.72 green r2 — cite CURRENT line numbers (the L192→L195 drift), integrate agent said "120 files" where the truth is 122). The v0.51 count lesson: current truth 122 test files / 1396 tests (v0.72) — recount every version. The v0.53 lesson: verify every JS API claim against the shipped runtime. Master rule: when the codebase contradicts the brief, the codebase wins and the spec documents the truth; derive pin rows FROM the prose/codebase, never beside it (execute the spec's own algorithm on each example line). (3) The v0.27 lesson: keep each work-item brief under ~800 chars and point at the SPEC section rather than pasting the whole contract. (4) The v0.29 lesson: test files build state via runSource (define ...) or direct API calls, never env.set (Environment defines only define()/get()).
5. `The orchestrator has FIXED the v0.NN feature set (do not expand or shrink it): ${FEATURES}`
6. Two tasks: APPEND a `## v0.NN — <feature>` section to SPEC.md (prior spec intact; exact semantics + documented divergences + exact-errors table + the example program exactly `${PROGRAM}` with pinned expected stdout of exactly N lines `${PIN}`); return workItems — EXACTLY the listed files, one item each, brief = the contract for that file.
7. Guard: `if (!plan) throw new Error('v0.NN planning failed')`.

### per-file coder (Implement) — one agent per work item
```js
const built = (await parallel(plan.workItems.map(w => () =>
  agent(coderPrompt(w), { label: `gemma:${w.file}`, phase: 'Implement', schema: CODE_SCHEMA })
))).filter(Boolean)
const failedBuilds = built.filter(b => !b.ok)
if (failedBuilds.length) log(`${failedBuilds.length} file(s) did not land clean: ${failedBuilds.map(b => b.file).join(', ')}`)
```
coderPrompt template (a JS template literal — `${...}` interpolate; fences written as backslash-backtick):

```
You are the codegen handoff for ONE file of the Sxpr v0.NN upgrade at ${DIR}.
File: ${w.file} (${w.action})
Brief (authoritative, from the SPEC.md v0.NN section): ${w.brief}
IMPORTANT: the file path above is authoritative — if it is already absolute use it verbatim; never concatenate it onto another path.

Do exactly this, nothing else:
1. Read ${DIR}/SPEC.md.${w.action === 'modify' ? ` Read the current ${w.file} in full — the new version must preserve ALL prior behavior.` : ''}
2. Compose a codegen brief (under ~6000 chars): target path, the contract, and for modify-items include the current file source so the rewrite preserves existing behavior (for large files — src/eval.js, src/builtins.js — include the excerpt regions the brief names; a clean Gemma roll is unlikely there and a minimal Claude patch with fallback:true is the expected landing — the v0.70/v0.71/v0.72 precedent).
3. HANDOFF TO THE EXECUTOR: load mcp__live4ever-belt__belt_llm via ToolSearch, then call it with EXACTLY:
   model: "${MODEL}"
   system: "${SYS}"
   prompt: <your brief>
   Gemma 4's reply IS the file's new content. Do not author it yourself unless step 4 forces you to.
4. Strip \`\`\` fences if present. Write to the file path given above, then run node --check on it (skip the check for .sxpr). On failure re-roll ONCE with the error appended to the brief; if still failing, patch minimally yourself and set fallback=true.
5. Return {file, ok, rerolled, fallback, notes} with file = the exact path given above.
SAFETY (the v0.30 lesson): write the COMPLETE file content — a truncated write that passes node --check but drops later declarations will break the suite; before returning, confirm the file still contains every pre-v0.NN declaration (enumerate them per file — e.g. src/eval.js: every SPECIAL_FORMS entry, every switch case, evalDefineValues, evalLetValues, evalWithHandlers, evalStruct, evalDo and the evalGen mirror cases).
```

### integrate loop (Integrate) — max 3 rounds
```js
for (let round = 1; round <= 3 && !green; round++) {
  const t = await agent(<integrate prompt>, { label: `integrate:r${round}`, phase: 'Integrate', schema: TEST_SCHEMA })
  if (!t) continue
  finalTests = t
  if (t.passed) { green = true; log(`Green on integration round ${round}`); break }
  log(`Round ${round}: ${t.failures.length} failure(s) — dispatching fixer`)
  await agent(<fixer prompt>, { label: `fix:r${round}`, phase: 'Integrate', schema: FIX_SCHEMA })
}
if (!green && finalTests) log('Not green after 3 fix rounds — reporting honestly')
```
Integrate prompt, in order:
1. Verify every v0.NN target file exists at its exact path; stray-file check: no stray nested copies or stray dot-files anywhere under ${DIR} (root dot-files matching .gitignore patterns are pre-existing workflow scratch; `.patch-v047.mjs`, `.patch-v057.mjs`, `.patch-v068.mjs` and `.verify-v068.mjs` are known leftovers awaiting the user's deletion approval — do NOT delete them; any NEW untracked dot-file this run creates is removed if possible, else reported); a target file written to a wrong nested path is moved to the correct path.
2. Verify the untouched source files are byte-identical to HEAD and the modified file's diff touches ONLY the sanctioned lines.
3. `run node --test with EXPLICIT paths for EVERY file in test/` (all v0.1-v0.(NN-1) suites plus the new one) — never a bare glob.
4. Smoke-run from the repo root ALL examples with their pinned outputs (table in §3); `Do NOT fix anything else.`
5. `Return {passed, summary, failures[]} — one entry per failing test or output mismatch, with file and message.`

### fixer (Integrate) — `{ label: `fix:r${round}`, phase: 'Integrate', schema: FIX_SCHEMA }`
Prompt: `Fix Sxpr v0.NN at ${DIR}. Failures: ${JSON.stringify(t.failures, null, 2)}` + read SPEC.md (v0.1 through v0.NN) and the failing files + `Fix the SOURCE directly; keep prior behavior intact (the existing NNNN+ tests are the regression net — every pre-vNN builtin, class, special form and error message must stay byte-identical; <list the files that must stay byte-identical to HEAD>; <the one file that may change> may gain ONLY <the sanctioned change>)` + the throws-rule (`tests must assert err.message === 'builtin: <body>' or 'eval: <body>' or 'user: <body>' as appropriate — SxprError composes the phase prefix into message`) + `For a file whose whole content is wrong, re-hand it to the executor: load mcp__live4ever-belt__belt_llm via ToolSearch and call it with model "${MODEL}", system "${SYS}", prompt = that file's brief + the error text. Return {fixed[], notes}.`

### verify (Verify) — `agent(prompt, { label: 'verify', phase: 'Verify', schema: VERIFY_SCHEMA, effort: 'high' })`
Prompt, in order:
1. Byte-compare: run examples/vNN.sxpr through the CLI from the repo root; compare actual stdout to its pinned header comment, byte-for-byte.
2. Regression: every prior example with its pinned outputs (§3 table) + examples/square.sxpr (must print 49/25/yes/8) + examples/fib.sxpr (must print 610).
3. Adversarial (use the src API or temp files; clean up any scratch created; the dialect has NO quote sugar — write (quote x), never 'x; NO bare () — write (quote ()); format() prints strings RAW but the checkNumbers gates render string args via renderArg — JSON-quoted, per the v0.3 contract): (a) the new family's rows; (b)–(e) the prior versions' pin rows, copied forward from the prior script.
4. `Run node --test over every file in test/ and report the pass count (the v0.(NN-1) truth was NNNN across NNN files; the v0.NN suite adds test/<name>.test.js).`
5. `Return {works, examplesRun[], observations}. works=true only if ALL of the above pass.`

## 3. The pinned-example table (copy forward verbatim from the prior script; prepend the new example)

v73: 4 lines `#<builtin> / #<void> / #<point 9 4> / 9` · v72: 6 lines `#<builtin> / #<point 3 4> / 3 / 4 / #t / #f` · v71: 3 lines `boom / caught / kaboom` · v70: 8 lines `#<values 3 1> / 3 / 1 / #<values 1 2> / #<values 3 1> / #<values> / 8 / 8` · v69: 4 lines `#<exn boom> / boom / #t / #f` · v68: 12 lines `#<date 2024-01-15 10:30:00> / 2024 / 1 / 15 / 10 / 30 / 0 / 1 / 15 / -300 / #t / #f` · v67: 13 lines `4 / 1 / #<stream 2 3 4> / 3 / (1 2) / (3 4) / (1 4 9 16) / (1 3) / (0 1 2 3 4) / (4 3 2 1) / (1 2 3 4 1 2 3 4) / #f / #t` · v66: 5 lines `#t / foo / #t / #f / #f` · v65: 9 lines `#t / #t / #f / #t / #f / 5 / 5 / 0 / 10` · v64: 5 lines `#t / 1 / 1 / 1 / #f` · v63: 15 lines `0 / 1 / 0 / 0 / 0 / 0 / 0 / 1 / 3 / 3 / 0 / 1 / 0 / 2 / 5` · v62: 12 lines `27 / (1 2 3) / (3 4) / (b c) / (y) / #t / #t / 6 / #f / 6 / #t / #t` · v61: 9 lines `#u(97 98 99) / 3 / 98 / abc / #t / #t / #u(98 98 99) / #u(97 98 99 100) / #u(97 97)` · v60: 4 lines `(a b) / (1 2) / 2 / 0` · v59: 4 lines `#t / 0 / #t / 517` · v58: 5 lines `0 / (1 2 3) / (1 2 3) / (1 2) / 1` · v57: 5 lines `(b) / #f / aXc / (a b c) / a\.b` · v56: 6 lines `8 / 14 / 6 / -6 / 8 / 2` · v55: 12 lines `5 / #<void> / hi / #<void> / "hi" / #<void> / #t / #f / #f / #t / #f / 42#<void>` · v54: 8 lines `7 / 2 / 5 / 1 / -7 / 2 / (ab ab ab) / #(0 0)` · v53: 10 lines `#t / #f / #t / #f / #t / #f / #t / #f / (1 3) / (1 3)` · v52: 8 lines `3 / -2 / -3 / -4 / 4 / -5 / 3.5 / 49` · v51: 8 lines `#t/#t/#t/#f/6/5/-3.5/#<builtin>` · v50: 6 lines `#<box 5>/hi/#<void>/2/#<box-immutable 7>/#f` · v49: 6 lines `"ab"#<void> / (1 2)#<void> / ()#<void> / "hi"#<void> / "z" / #<void>` · v48: 8 lines, line 2 empty · v47: 6 lines `#<void>/#t/#f/#f/#f/#<void>` · v46: 8 lines `a/b/c/d/5/(5)/(e f)/(x y)` · v45: 7 lines `hello world / 1 + 2 = 3 / "hi" says 42 / 100~ / no directives here / abc / (1 2) items` · v44: 8 lines `a/(b)/d/(d)/a/()/4/(4 5)` · v43: 8 lines `6/-2/4/-4/1/-1/Hello World/Abc` · v42: 8 lines `1/a/#f/(1 a)/(x b)/#f/1/(1 a)` · v41: 8 lines `b/(c)/c/a/(b c)/2/3/()` · v40: 8 lines `3/-3/-1/1/2/1/-1/1` · v39: 8 lines `#t/#f/#t/#t/#t/#f/#t/#t` · v38: its fourth output line is empty · v37–v02: each must match its pinned capture (v28: fourth line empty; v25: the `ab   ` line keeps its three trailing spaces) · square.sxpr: `49/25/yes/8` · fib.sxpr: `610`.

## 4. Orchestrator pre-commit verification (run yourself as one parallel batch, before committing)
- `git status` + `git diff --stat` — the changed-file set must equal the expected set (catches stray files).
- `node --test` over the test glob + count the test files — your count is the arbiter (the v0.51 lesson).
- `cat -A examples/vNN.sxpr` (trailing spaces / line endings) + live-run `node bin/sxpr.js examples/vNN.sxpr` + spot-check the prior version's example + `examples/fib.sxpr` (610).
- Read EVERY `fallback: true` file in full via `git diff` (a fallback patch is Claude's own code — full read, not a skim; the v0.63+ rule).
- Commit with explicit paths — never `git add -A`.
- Launch the next version's Workflow in the same message.

## 5. Commit-message anatomy
- Subject: `Sxpr vNN — <feature>: <one-line summary>` (em dash).
- Body: one section per changed file with line counts (+N/−M) and the reason for the change; a workflow-result paragraph (rounds to green; per-file ok/rerolled/fallback outcomes); an independent-verification paragraph (the §4 batch results — suite count, example outputs).
- Trailer (last line): `Co-Authored-By: Claude Code <noreply@anthropic.com>`

## 6. Workflow-script authoring gotchas
- Plain JavaScript, not TypeScript — the script is a `.js` file starting with `export const meta = {...}`.
- NO raw backticks inside template literals — the v0.73 first launch died on exactly this. Write fences as backslash-backtick (`\`\`\``) inside template literals; write literal patterns like `set-<name>-<field>!` with angle placeholders, never `${...}` that would interpolate; escape apostrophes inside single-quoted strings (`spec\'s`).
- `meta` must be a pure literal — no template strings or interpolation anywhere in it.
- The script auto-persists to `.../workflows/scripts/sxpr-vNN-wf_<runid>.js`; re-invoke a failed run via `scriptPath` + `resumeFromRunId` — cached agent results replay up to the first changed/failed call (the v0.69 ENETUNREACH resume).
- Agents miscount files (the v0.51 lesson; v0.72's integrate agent reported "120 files" where the truth is 122) — the orchestrator's own count is the arbiter.

## 7. Cadence rule (standing order, 2026-12-24)
When a version's workflow returns green AND the §4 batch passes: commit and launch the next version's Workflow in the same message — chain without waiting for the user ("if everything passes do not stop, continue to through and on. dont stop until i say so."). The next version's feature is chosen by the orchestrator from remaining language gaps (the v0.72→v0.73 pattern: split a big feature into parts). If verification fails: fix and re-verify before continuing the chain. Stop only when the user explicitly says so.
