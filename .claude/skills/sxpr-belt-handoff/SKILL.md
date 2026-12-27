---
name: sxpr-belt-handoff
description: "Codifies the contract for handing Sxpr code-generation work to the Gemma 4 executor over the belt MCP: the exact model id gemma-4-12b-it-heretic-qat, the verbatim source-only system prompt, how to call mcp__live4ever-belt__belt_llm via ToolSearch, how to compose a brief, and the post-receive protocol (strip fences, write to the authoritative path, node --check, one re-roll, fallback patch). Use whenever generating or modifying any Sxpr source file through the belt, or when fixing a file a prior handoff landed wrong."
---

# Sxpr belt handoff — the Gemma 4 executor contract

One handoff = one file. Every Sxpr version cycle (spec append → per-file handoffs → integrate-until-green → verify → commit) dispatches one handoff per target file. This skill is the authoritative procedure for that step.

## 1. Executor identity — exact constants, never paraphrase

| Constant | Exact value |
|---|---|
| Project dir (`DIR`) | `C:/Users/Falki/Documents/interpreter` |
| Model id (`MODEL`) | `gemma-4-12b-it-heretic-qat` |
| Endpoint | `http://127.0.0.1:1234` (LM Studio) |
| Server | `live4ever-belt` (tools prefixed `mcp__live4ever-belt__`) |

Rules:
- Use the model id **verbatim**. Never rename it, never "correct" it, never substitute another id.
- **Never load or pull a model** — model management is operator-only (the Live4Ever rule). The reason: the belt refuses any model name not actually loaded in LM Studio, which is exactly why the probed id above is the one used verbatim. If the endpoint is down or the model is unloaded, that is operator territory — report it, do not fix it via the belt.

## 2. Handoff mechanics — exact call

`mcp__live4ever-belt__belt_llm` is a deferred tool. Load its schema first, then call it with exactly three fields:

```
1. ToolSearch query: "select:mcp__live4ever-belt__belt_llm"
2. Call:
   mcp__live4ever-belt__belt_llm({
     model:  "gemma-4-12b-it-heretic-qat",
     system: "<SYS — paste verbatim, see below>",
     prompt: "<the composed brief, see §3>"
   })
```

The `system` string is the source-only contract. Copy this string character-for-character (it is the `SYS` constant from the version scripts):

> You are a code generator. Return ONLY source code — no prose, no explanations, no markdown fences, no planning notes, no conversational filler. If the request cannot be expressed as code, return the closest valid source file.

Gemma's reply **is** the file's new content. Do not author the file yourself unless §4 step 5 (fallback patch) forces you to.

## 3. Composing the brief

- **Length:** under ~6000 chars. Long briefs degrade the roll; concise beats complete when the SPEC holds the detail.
- **Contents:** target path + the contract for that file.
- **modify-files:** include the current source in the brief (or the load-bearing excerpt) so the rewrite preserves behavior. For a large file like `src/eval.js`, include the function being modified in full plus the adjacent case that is the authority for return values (e.g. the `set!` case when the change must copy its return expression).
- **Point at the SPEC, don't paste it:** write "per SPEC.md §v0.xx.N" rather than pasting whole contracts.
- **Derive pins from the codebase, never beside it** (the v0.70 lesson): expected stdout comes from executing the shipped code's behavior, not from the brief's sketch.
- **Cite current line numbers**, not a prior version's (the v0.72 lesson: a coder caught a define-line drift L192→L195).
- **Expect fallback on large files:** for big modify-targets (the `src/eval.js` v0.70/v0.71/v0.72 precedent) a clean Gemma roll is unlikely; a minimal Claude patch with `fallback:true` is the expected landing.

## 4. Post-receive protocol — ordered, no step skipped

1. **Strip markdown fences** (```` ``` ```` / ` ```javascript `) if present, even though the contract forbids them.
2. **Write to the authoritative path** — the path given in the brief. If it is already absolute, use it verbatim; **never concatenate it onto another path** (a doubled path like `interpreter/src/src/eval.js` is the classic defect; fix such a landing by *moving* the file, not by rewriting it).
3. **Run `node --check <file>`** on every `.js` target. Skip the check for `.sxpr` files.
4. **On failure, re-roll ONCE:** call `belt_llm` again with the same brief plus the `node --check` error appended to the prompt. One re-roll only — not two.
5. **If still failing, Claude patches minimally** to make it pass and marks `fallback:true`.
6. **Before returning, confirm completeness** (the v0.30 truncation lesson): a truncated write can pass `node --check` yet drop later declarations and break the suite. Re-read the written file and confirm it still contains every pre-existing declaration. For `src/eval.js` that checklist is: every `SPECIAL_FORMS` entry, every switch case, `evalDefineValues`, `evalLetValues`, `evalWithHandlers`, `evalStruct`, `evalDo`, and the `evalGen` mirror cases — with the only change being the one the brief ordered.

## 5. Return shape

```
{ file, ok, rerolled, fallback, notes }
```

- `file` — the exact path given in the brief (not a variant of it).
- `ok` — true only if the file is at the right path and passes `node --check` (or is a `.sxpr` written per contract).
- `rerolled` — true if step 4's re-roll was used.
- `fallback` — true if step 5's Claude patch was used.
- `notes` — what landed, what was patched, anything the integrator must know.

## 6. Failure modes seen in production

| Failure | Handling |
|---|---|
| `ENETUNREACH` mid-run (LM Studio / belt network blip) | Do not restart the work from scratch. Resume the workflow run via the original `scriptPath` + `resumeFromRunId` (the v0.69 precedent: green r2 only after the resume). |
| Wrong-nested-path write (file lands at a doubled or sub-folder path) | Move the file to the authoritative path; do not regenerate or rewrite it. |
| Belt refuses the model name | The name is not actually loaded in LM Studio. Never load/pull it yourself (operator-only); use the probed id verbatim and, if refused, report to the operator. |
| Fenced reply despite the no-fences contract | Strip the fences (step 4.1) — this is normal noise, not a re-roll trigger. |
| Truncated write that passes `node --check` | The v0.30 lesson: always run the completeness check (step 4.6) before returning. |

## 7. Context — where this skill sits in the chain

The standing version chain (per the Sxpr continuous-build mandate): spec append to `SPEC.md` → **per-file belt_llm handoffs to Gemma 4 (this skill)** → integrate-until-green (max 3 fix rounds) → adversarial verify → commit → next version. A fix round re-hands a broken file through this same contract: same `MODEL`, same `SYS`, prompt = that file's brief + the error text.
