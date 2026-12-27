---
name: sxpr-web-product
description: "Codifies the Sxpr web product track: the public GitHub repo (github.com/QFiSouthaven/sxpr) and its Pages site, the verbatim npx-esbuild bundle command with the ./web/fs-shim.js alias, the Pages / -vs- /docs source constraint, and the per-release playground refresh recipe (regenerate fs-shim, rebuild bundle, add the programs.js entry, bump VERSION, commit, push). Use when shipping a new Sxpr version to the playground, rebuilding web/sxpr.bundle.js, editing anything in web/, or touching the repo's Pages configuration."
---

# Sxpr web product track — repo, Pages, playground refresh

Operational recipe for the shipped web playground. Work from the repo root: `C:/Users/Falki/Documents/interpreter`.

## 1. Shipped surface (exact URLs)

- **Public repo**: `https://github.com/QFiSouthaven/sxpr` (git `origin`: `https://github.com/QFiSouthaven/sxpr.git`). First pushed from the v0.69 tree — commits `073a8b5` (v0.69) + `e4065f7` (playground) + `9e33a52` (root redirect).
- **Pages URL**: `https://qfisouthaven.github.io/sxpr/` — serves the repo-root `index.html`, which is a meta-refresh redirect to `./web/index.html` (with an `<a href="./web/index.html">` fallback for browsers that block meta refresh).
- **`package.json` stays byte-identical**: the repo has no devDependency for the build — the bundle is built via `npx`, never `npm install`. Never add esbuild (or anything else) to `package.json` to build the playground.
- `web/app.js` header (current state): imports `{ runSource, SxprError } from './sxpr.bundle.js'` and `{ PROGRAMS } from './programs.js'`; line 6 is `const VERSION = 'v0.71';`. The playground header link points at the repo URL above.

## 2. Bundle build command (VERBATIM)

```
npx --yes esbuild@0.24.0 src/index.js --bundle --format=esm --outfile=web/sxpr.bundle.js --alias:node:fs=./web/fs-shim.js
```

- The `./` prefix on the alias target is **required**: esbuild reads a bare `web/fs-shim.js` as a *package specifier* (resolution error), not a relative path. Always write `--alias:node:fs=./web/fs-shim.js`.
- Pin the version (`esbuild@0.24.0`); do not let `npx` float to another version.

## 3. GitHub Pages constraints (learned the hard way)

- The Pages API source **path enum is ONLY `/` or `/docs`**. POSTing any other path (e.g. `/web`) returns **422** "not a possible value".
- The update verb is **PUT**, not PATCH.
- Consequence: the playground cannot be published from `web/` directly, so the **repo-root `index.html` is the served entry** (the redirect). If a landing page ever replaces the redirect, the playground path **must stay `./web/index.html`** — every existing link and the Pages URL depend on it.

## 4. Per-release playground refresh recipe (in order)

Run from the repo root, after the new version's `src/` commit exists (the product track runs in parallel with the version chain; publish/refresh from a clean tree):

1. **Regenerate the fs-shim**: `node web/_gen-shim.mjs`
   - Seeds every file in `examples/` into `web/fs-shim.js` as an in-memory `Map` keyed `examples/<filename>`; exports exactly the fs names `src/` imports (`readFileSync`, `writeFileSync`, `existsSync`, `statSync`, `watch`). Output: `wrote web/fs-shim.js with N seeded files`.
2. **Rebuild the bundle**: the exact command from §2 (writes `web/sxpr.bundle.js`).
3. **Add the new version's entry to `web/programs.js`** (format in §5) — key `"vNN"` for the new version.
4. **Bump the VERSION constant** in `web/app.js` line 6: `const VERSION = 'vNN';` (currently `'v0.71'`).
5. **Commit with explicit `web/` paths** — `git add web/app.js web/programs.js web/sxpr.bundle.js web/fs-shim.js` — never a blanket `git add .` (keeps the commit scoped to the product track).
6. **Push** to `origin` (`https://github.com/QFiSouthaven/sxpr.git`). Pages rebuilds automatically from `/`.

## 5. `web/programs.js` entry format

- File shape: `export const PROGRAMS = { "vNN": "<single-line JSON-escaped string>", ... };` — one key per version, ascending.
- The value is a **single-line JSON-escaped string containing the example's CODE lines only** — the example file's leading `;` header comment block is stripped; section comments (`; --- eval ---…`) and everything else are verbatim, with real newlines encoded as `\n` and quotes as `\"`.
- Real entry, copied from the file (the `v06` key):

```
  "v06": "; --- eval -------------------------------------------------------------------\n(define zz 7)\n(display (eval \"(+ 1 2)\"))\n(display (eval \"(+ 1 2) (* 3 4)\"))\n(display (eval (quote (* 6 7))))\n(display (eval \"zz\"))\n(display (eval 5))\n\n; --- assoc --------------------------------------------------------------------\n(define nums (list (list 1 \"a\") (list 2 \"b\")))\n(display (assoc 2 nums))\n(display (assoc 9 nums))\n(display (assoc \"y\" (list (list \"x\" 1) (list \"y\" 2))))\n\n; --- string comparisons ---------------------------------------------------------\n(display (string=? \"abc\" \"abc\"))\n(display (string<? \"Z\" \"a\"))\n(display (string>? \"a\" \"Z\"))\n(display (string<=? \"\" \"a\"))\n(display (string>=? \"a\" \"ab\"))\n",
```

- To produce a new entry from `examples/vNN.sxpr` (or the example file for that version): drop the leading `;` header lines, then JSON-encode the remaining text as one string — e.g. `node -e "const fs=require('fs');const t=fs.readFileSync('examples/<file>','utf8').split('\n');..."` or build it from the same content `web/_gen-shim.mjs` already read.

## 6. Constants quick reference

| Constant | Value |
|---|---|
| Repo | `https://github.com/QFiSouthaven/sxpr` |
| Pages | `https://qfisouthaven.github.io/sxpr/` |
| esbuild pin | `esbuild@0.24.0` via `npx --yes` (no npm install) |
| Bundle entry | `src/index.js` → `web/sxpr.bundle.js` (format `esm`) |
| fs alias | `--alias:node:fs=./web/fs-shim.js` (the `./` is mandatory) |
| Shim generator | `node web/_gen-shim.mjs` (seeds all of `examples/`) |
| Served entry | repo-root `index.html` → redirect to `./web/index.html` |
| Pages source enum | `/` or `/docs` only; update verb PUT |
| VERSION location | `web/app.js` line 6 (`const VERSION = 'vNN';`) |
