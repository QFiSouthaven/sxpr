/**
 * Sxpr evaluator (SPEC.md §v0.2.1–§v0.2.5): the v0.1 evaluator restructured
 * into a tail loop — TCO, `set!`, `let`, `cond`/`when`/`unless`, `begin`, the
 * `apply` export consumed by builtins.js, and the MAX_TAIL_ITERATIONS cap that
 * keeps v0.1's `(boom 0)` guard test terminating with the exact v0.1 error.
 *
 * Exported as `evaluate`, not `eval` — `function eval` is a SyntaxError in
 * ESM strict mode (finalization note 1, verified on Node v24.21.0).
 * `evaluate` and `apply` must stay function declarations: the
 * eval.js↔builtins.js ESM cycle depends on hoisting (§v0.2.7).
 *
 * Updated for v0.3: Added Macro support (§v0.3.3).
 * Updated for v0.4: Added quasiquote/unquote, for, while (SPEC.md §v0.4.3–§v0.4.4).
 * Updated for v0.5: apply/try special forms (SPEC.md §v0.5.1, §v0.5.3)
 * Updated for v0.6: eval special form (SPEC.md §v0.6.1)
 * Updated for v0.7: import/case special forms (SPEC.md §v0.7.1–§v0.7.2)
 * Updated for v0.8: do special form (SPEC.md §v0.8.3)
 * Updated for v0.9: fibers — fiber/resume/yield + evalGen mirror (SPEC.md §v0.9.1)
 * Updated for v0.10: with-output-to-string special form (SPEC.md §v0.10.3)
 * Updated for v0.11: equal?/vectors/handler stack — try-form handler invocation (SPEC.md §v0.11.3)
 * Updated for v0.16: let*\/letrec scoping forms (SPEC.md §v0.16)
 */
import { SxprError } from './errors.js';
import { Sym, Closure, format, Macro, Fiber, Values, Exn, Struct, Parameter } from './ast.js';
import { Environment } from './env.js';
import { installGlobals, BUILTIN_TABLE, deepEqual, setWriteSink, getWriteSink, HANDLERS } from './builtins.js';
import { readFileSync } from 'node:fs';
import { tokenize } from './lexer.js';
import { parseAll } from './parser.js';

const MAX_DEPTH = 1000;
const MAX_TAIL_ITERATIONS = 100_000;
let depth = 0;

// Spec pins 1000, but on this Node build (v24.21.0/Windows) the default ~1MB
// stack overflows well before 1000 expansions × 2 frames (measured ceiling is
// ~810 pairs), so both the spec's 1000 and the earlier 900 let a native
// RangeError win instead of the SxprError. 700 keeps the guard firing first —
// the recursive-macro chain still throws `macro: macro expansion limit
// exceeded` — with margin.
const MAX_MACRO_EXPANSIONS = 700;
let expansionChain = null;

const MAX_WHILE_ITERATIONS = 1_000_000;
const MAX_DO_ITERATIONS = 1_000_000;

const activeImports = [];
let activeFiber = null;

const SPECIAL_FORMS = [
  'define',
  'lambda',
  'quote',
  'if',
  'set!',
  'let',
  'let*',
  'letrec',
  'cond',
  'when',
  'unless',
  'begin',
  'macro',
  'quasiquote',
  'unquote',
  'for',
  'while',
  'apply',
  'try',
  'eval',
  'import',
  'case',
  'do',
  'fiber',
  'resume',
  'yield',
  'with-output-to-string',
  'define-values',
  'let-values',
  'with-handlers',
  'struct',
  'parameterize',
];

/** Every entry of a parameter list must be a Sym (SPEC §3.7). */
function checkParams(params) {
  for (const p of params) {
    if (!(p instanceof Sym)) {
      throw new SxprError('eval', `define parameter must be a symbol, got ${format(p)}`);
    }
  }
}

/** The ONLY non-tail entry point: recurses into the tail loop under the depth guard. */
function evalOperand(exp, env) {
  if (depth >= MAX_DEPTH) {
    throw new SxprError('eval', 'maximum recursion depth exceeded');
  }
  depth++;
  try {
    return runLoop(exp, env);
  } finally {
    depth--;
  }
}

/**
 * v0.4 quasiquote walker (SPEC §v0.4.3): rebuilds the template datum as a NEW
 * array — (unquote e) nodes are replaced by e's VALUE, nested quasiquote
 * templates are rebuilt with their own unquotes resolved (unquote binds to the
 * nearest enclosing quasiquote), and every other element is walked
 * element-wise. Atoms (number | string | boolean | Sym | Closure | Macro)
 * self-evaluate into the template; symbols are NOT looked up. The input datum
 * is never mutated.
 */
function resolveQuasiquote(node, frame) {
  if (Array.isArray(node)) {
    if (node[0] instanceof Sym && node[0].name === 'unquote' && node.length >= 2) {
      return evalOperand(node[1], frame); // (unquote e) → e's VALUE; extra elements ignored
    }
    if (node[0] instanceof Sym && node[0].name === 'quasiquote' && node.length >= 2) {
      return [new Sym('quasiquote'), resolveQuasiquote(node[1], frame)];
    }
    return node.map((el) => resolveQuasiquote(el, frame)); // NEW array, input never mutated
  }
  return node; // self-evaluating atom
}

function clauseLabels(c) {
  return Array.isArray(c[0]) ? [c[0], ...c[0]] : [c[0]];
}

/**
 * Tail loop (SPEC §v0.2.1): keeps the working pair (expr, frame) and, whenever
 * the next expression is itself in tail position, reassigns (expr, frame) and
 * continues the loop instead of recursing. Only non-tail subexpressions
 * recurse, through evalOperand. `evaluate(exp, env)` is a thin wrapper over
 * this core, and every nested entry (evalOperand, apply, macro body/template
 * evaluation) calls runLoop directly instead of re-entering evaluate — so a
 * nested entry reuses the caller's JS frame instead of stacking a new one
 * (SPEC §v0.2.1: "reassigns (expr, frame) and CONTINUES the loop instead of
 * making a JS recursive call"). This is what lets the MAX_MACRO_EXPANSIONS /
 * MAX_DEPTH guards fire before the JS stack overflows.
 *
 * v0.9 (§v0.9.1): gains the fiber/resume/yield cases. The plain path never
 * suspends — `case 'yield'` is arity-checked and then throws
 * `yield outside of fiber`; only evalGen (the generator mirror below) can
 * suspend, and it is entered only through a Fiber's body generator.
 */
function runLoop(exp, env) {
  let expr = exp;
  let frame = env;
  let tailCalls = 0;

  for (;;) {
    // -- self-evaluating atoms ----------------------------------------------
    if (typeof expr === 'number' || typeof expr === 'string' || typeof expr === 'boolean') {
      return expr;
    }

    // -- symbol lookup (walks the lexical scope chain) -----------------------
    if (expr instanceof Sym) {
      return frame.get(expr.name);
    }

    // -- a closure evaluates to itself ---------------------------------------
    if (expr instanceof Closure) {
      return expr;
    }

    // -- anything else that isn't a list is not a Value ----------------------
    if (!Array.isArray(expr)) {
      throw new SxprError('eval', `cannot evaluate: ${format(expr)}`);
    }

    const head = expr[0];

    // Special forms are recognized by name BEFORE operator lookup, so a
    // user-defined `define` cannot shadow the special form (SPEC §3.9).
    if (head instanceof Sym && SPECIAL_FORMS.includes(head.name)) {
      const form = head.name;
      switch (form) {
        case 'define': {
          // (define (name p…) body…) sugar → Closure + define, return it
          if (Array.isArray(expr[1])) {
            checkParams(expr[1]);
            const name = expr[1][0].name;
            const params = expr[1].slice(1).map((p) => p.name);
            const closure = new Closure(params, expr.slice(2), frame);
            frame.define(name, closure);
            return closure;
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          const value = evalOperand(expr[2], frame);
          frame.define(expr[1].name, value);
          return value;
        }
        case 'lambda': {
          if (!Array.isArray(expr[1])) {
            throw new SxprError('eval', `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          checkParams(expr[1]);
          return new Closure(expr[1].map((p) => p.name), expr.slice(2), frame);
        }
        case 'quote': {
          // (quote datum …) → first datum unevaluated; extras ignored
          if (expr.length < 2) {
            throw new SxprError('eval', `quote expects exactly one datum, got ${expr.length - 1}`);
          }
          return expr[1];
        }
        case 'set!': {
          // (set! name expr) — overwrite the EXISTING binding in the frame
          // that owns it; env.js is not modified, the chain is walked directly.
          if (expr.length !== 3) {
            throw new SxprError('eval', `set! expects 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `set! expects a symbol as its first argument, got ${format(expr[1])}`);
          }
          const value = evalOperand(expr[2], frame);
          let owner = frame;
          while (owner && !owner.bindings.has(expr[1].name)) {
            owner = owner.parent;
          }
          if (!owner) {
            throw new SxprError('eval', `set!: unbound symbol: ${expr[1].name}`);
          }
          owner.bindings.set(expr[1].name, value);
          return value;
        }
        case 'if': {
          // (if test then [else]) — the taken branch is the tail
          const argc = expr.length - 1;
          if (argc !== 2 && argc !== 3) {
            throw new SxprError('eval', `if expects 2 or 3 arguments, got ${argc}`);
          }
          if (evalOperand(expr[1], frame) !== false) {
            expr = expr[2];
          } else if (argc === 3) {
            expr = expr[3];
          } else {
            return false;
          }
          break; // switch — fall through to the loop's continue
        }
        case 'begin': {
          // (begin e1 e2 …) — all but the last via evalOperand; last is tail
          if (expr.length === 1) {
            return false;
          }
          for (let i = 1; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case 'let': {
          // (let ((x 1) (y 2)) body…) — PARALLEL semantics: every binding
          // expression is evaluated in the OUTER frame before any binding
          // exists; the body's last expression is the tail.
          if (expr.length < 2) {
            throw new SxprError('eval', `let expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!Array.isArray(expr[1])) {
            throw new SxprError('eval', `let expects a list of bindings, got ${format(expr[1])}`);
          }
          const pairs = [];
          for (const b of expr[1]) {
            if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
              throw new SxprError('eval', `let binding must be a (symbol expr) pair, got ${format(b)}`);
            }
            pairs.push([b[0].name, evalOperand(b[1], frame)]);
          }
          if (expr.length === 2) {
            return false; // empty body
          }
          const scope = new Environment(frame);
          for (const [name, value] of pairs) {
            scope.define(name, value);
          }
          frame = scope;
          for (let i = 2; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case 'let*': {
          // (let* ((x 1) (y (+ x 1))) body…) — v0.16 SEQUENTIAL semantics: the
          // body lives in evalLetStar (below), following the `case 'do'`/evalDo
          // and `case 'fiber'`/makeFiber precedent — inline locals (scope/b)
          // enlarge runLoop's JS frame at every nesting level and let a native
          // RangeError win over the MAX_DEPTH SxprError on 1001-paren non-tail
          // nesting (tco.test.js regression). Behavior unchanged: ONE new
          // scope, inits evaluated sequentially in it, the body's last
          // expression is the result (returns directly, like evalDo).
          return evalLetStar(expr, frame);
        }
        case 'letrec': {
          // (letrec ((x 1) (y 2)) body…) — v0.16: same lift as 'let*' — the
          // locals (bindings/scope) live in evalLetRec (below). Behavior
          // unchanged: every name gets the placeholder false first, then each
          // init is evaluated in the new scope and assigned in order (mutual
          // recursion); the body's last expression is the result.
          return evalLetRec(expr, frame);
        }
        case 'cond': {
          // (cond (p e…) (p2 e…) (else e…)) — first truthy clause wins; its
          // last expression is the tail. `else` is legal only as final clause.
          if (expr.length < 2) {
            throw new SxprError('eval', `cond expects at least 1 argument, got ${expr.length - 1}`);
          }
          const clauses = expr.slice(1);
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError('eval', `cond clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === 'else' && i !== clauses.length - 1) {
              throw new SxprError('eval', 'cond: else clause must be last');
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === 'else';
            if (isElse || evalOperand(c[0], frame) !== false) {
              matched = c;
              break;
            }
          }
          if (matched === null || matched.length === 1) {
            return false; // no clause matched, or winning clause has empty body
          }
          for (let i = 1; i <= matched.length - 2; i++) {
            evalOperand(matched[i], frame);
          }
          expr = matched[matched.length - 1];
          continue;
        }
        case 'macro': {
          if (expr.length < 3) {
            throw new SxprError('eval', `macro expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `macro name must be a symbol, got ${format(expr[1])}`);
          }
          if (!Array.isArray(expr[2])) {
            throw new SxprError('eval', `macro parameter list must be a list, got ${format(expr[2])}`);
          }
          for (const p of expr[2]) {
            if (!(p instanceof Sym)) {
              throw new SxprError('eval', `macro parameter must be a symbol, got ${format(p)}`);
            }
          }
          const macro = new Macro(expr[1].name, expr[2].map(p => p.name), expr.slice(3), frame);
          frame.define(expr[1].name, macro);
          return macro;
        }
        case 'quasiquote': {
          // (quasiquote datum …) — v0.4: resolve the template against the
          // current frame; returns directly, NOT TCO-looped.
          if (expr.length < 2) {
            throw new SxprError('eval', `quasiquote expects exactly one datum, got ${expr.length - 1}`);
          }
          return resolveQuasiquote(expr[1], frame);
        }
        case 'unquote': {
          // Reached only when an unquote list is evaluated OUTSIDE a
          // quasiquote walk — the walker consumes nested unquote nodes itself.
          throw new SxprError('eval', 'unquote outside of quasiquote');
        }
        case 'for': {
          // (for (i start end) body…) — v0.4: half-open start..end-1; the
          // loop var lives only in a scope parented to the global env, so it
          // is invisible after the loop. No TCO; returns directly.
          if (expr.length < 2) {
            throw new SxprError('eval', `for expects at least 2 arguments, got ${expr.length - 1}`);
          }
          const spec = expr[1];
          if (!(Array.isArray(spec) && spec.length === 3 && spec[0] instanceof Sym)) {
            throw new SxprError('eval', `for expects a (symbol start end) binding list, got ${format(spec)}`);
          }
          const start = evalOperand(spec[1], frame);
          const end = evalOperand(spec[2], frame);
          if (!(Number.isInteger(start) && Number.isInteger(end))) {
            throw new SxprError('eval', 'for expects integer bounds');
          }
          let root = frame;
          while (root.parent) root = root.parent;
          const scope = new Environment(root);
          let result = false;
          for (let v = start; v < end; v++) {
            scope.define(spec[0].name, v); // rebinds i each pass (define overwrites in scope only)
            for (let k = 2; k < expr.length; k++) {
              result = evalOperand(expr[k], scope);
            }
          }
          return result; // zero iterations (start >= end) → false
        }
        case 'while': {
          // (while cond body…) — v0.4: body runs in the current frame (binds
          // nothing); (while #t) throws at the 1,000,001st pass. No TCO.
          if (expr.length < 2) {
            throw new SxprError('eval', `while expects at least 1 argument, got ${expr.length - 1}`);
          }
          let result = false;
          let iterations = 0;
          for (;;) {
            const cond = evalOperand(expr[1], frame);
            if (cond === false) break;
            iterations++;
            if (iterations > MAX_WHILE_ITERATIONS) {
              throw new SxprError('eval', 'while exceeded 1000000 iterations');
            }
            result = false; // empty body → pass value false
            for (let k = 2; k < expr.length; k++) {
              result = evalOperand(expr[k], frame);
            }
          }
          return result; // zero passes → false
        }
        case 'apply': {
          if (expr.length !== 3) throw new SxprError('eval', `apply expects 2 arguments, got ${expr.length - 1}`);
          let fn;
          if (expr[1] instanceof Sym && Object.prototype.hasOwnProperty.call(BUILTIN_TABLE, expr[1].name)) {
            fn = BUILTIN_TABLE[expr[1].name];
          } else if (expr[1] instanceof Sym) {
            fn = frame.get(expr[1].name);
            if (fn === undefined) throw new SxprError('eval', `unbound symbol: ${expr[1].name}`);
          } else if (expr[1] instanceof Closure || typeof expr[1] === 'function') {
            fn = expr[1];
          } else {
            fn = evalOperand(expr[1], frame);
          }
          if (!(fn instanceof Closure || typeof fn === 'function')) {
            throw new SxprError('eval', `apply expects a function, got ${format(fn)}`);
          }
          const argsValue = evalOperand(expr[2], frame);
          if (!Array.isArray(argsValue)) throw new SxprError('eval', `apply expects a list of arguments, got ${format(argsValue)}`);
          return apply(fn, argsValue, expr[1] instanceof Sym ? expr[1].name : 'closure');
        }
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
        case 'eval': {
          if (expr.length !== 2) {
            throw new SxprError('eval', `eval expects 1 argument, got ${expr.length - 1}`);
          }
          const value = evalOperand(expr[1], frame);
          if (typeof value === 'string') {
            const forms = parseAll(tokenize(value));
            if (forms.length === 0) {
              throw new SxprError('eval', 'eval: empty program');
            }
            // Every parsed form runs in the CURRENT frame, in order; the LAST
            // form's value is the result of eval (SPEC §v0.6.1).
            let result = false;
            for (const form of forms) {
              result = evalOperand(form, frame);
            }
            return result;
          }
          return evalOperand(value, frame); // number | boolean | Sym | array datum → re-evaluated
        }
        case 'import': {
          // (import path) — v0.7 §v0.7.1: operand evaluated first; module
          // forms run in the CURRENT frame; the form's value is the path.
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
              evalOperand(form, frame); // module forms run in the CURRENT frame, in order
            }
          } finally {
            activeImports.pop();
          }
          return value; // the import form's own value is the path string
        }
        case 'case': {
          // (case key clause…) — v0.7 §v0.7.2: labels are data, never
          // evaluated; first matching clause wins; last body value returned.
          if (expr.length < 3) {
            throw new SxprError('eval', 'case requires at least 1 clause');
          }
          const key = evalOperand(expr[1], frame);
          let clauses = expr.slice(2);
          // A lone list operand whose elements are all lists is a clause
          // GROUP — `(case 5 ((1 "one") (5 "five") (else "x")))`, the
          // §v0.7.5 example shape — and its elements are the clauses. Spread
          // clauses (`(case 2 ((1 2 3) "low") (else "hi"))`) and lone
          // non-list operands (`(case 5 5)`) are already the clause list.
          if (clauses.length === 1 && Array.isArray(clauses[0]) && clauses[0].length > 0 && clauses[0].every((el) => Array.isArray(el))) {
            clauses = clauses[0];
          }
          for (let i = 0; i < clauses.length; i++) {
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
          if (matched === null) return false; // no match and no else → #f
          if (matched.length === 1) return false; // matched clause with empty body → #f
          let result = false;
          for (let i = 1; i < matched.length; i++) {
            result = evalOperand(matched[i], frame); // body forms run in order
          }
          return result; // LAST body value is the case result
        }
        case 'do': {
          // (do ((var init step) …) (test result…) body…) — v0.8 §v0.8.3. The
          // pinned §v0.8.3 body lives in evalDo (below) rather than inline here
          // so its locals don't enlarge runLoop's JS frame at every nesting
          // level: inline, the v0.8 frame pushed 1001-paren non-tail nesting
          // past the default stack and a native RangeError won over the
          // MAX_DEPTH SxprError (tco.test.js regression). Behavior unchanged.
          return evalDo(expr, frame);
        }
        case 'yield': {
          // (yield v) — v0.9 §v0.9.1: arity first, then the error — the plain
          // path never suspends; only evalGen (fiber bodies) can yield.
          if (expr.length !== 2) {
            throw new SxprError('eval', `yield expects 1 argument, got ${expr.length - 1}`);
          }
          throw new SxprError('eval', 'yield outside of fiber');
        }
        case 'fiber': {
          // (fiber body…) — v0.9 §v0.9.1: the body lives in makeFiber (below),
          // following the `case 'do'`/evalDo precedent — inline locals
          // (forms/root) enlarge runLoop's JS frame at every nesting level and
          // let a native RangeError win over the MAX_DEPTH SxprError on
          // 1001-paren non-tail nesting (tco.test.js regression). Behavior
          // unchanged: zero or more unevaluated datums (no arity error), the
          // body runs in the global env via fiberBodyGen (lazy — creating the
          // generator evaluates nothing), the Fiber starts in state 'new', and
          // the form returns directly (not TCO-looped).
          return makeFiber(expr, frame);
        }
        case 'resume': {
          // (resume f) — v0.9 §v0.9.1: same lift as 'fiber' — the value/prev/it
          // locals live in resumeFiber (below) so runLoop's frame stays at its
          // v0.8 size. Check order pinned: arity → operand eval → Fiber type →
          // already-running → exhausted → advance. Returns directly.
          return resumeFiber(expr, frame);
        }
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
        case 'define-values': {
          // (define-values (names…) expr) — v0.70: the body lives in
          // evalDefineValues (below) — the case 'let*'/evalLetStar lift precedent
          // (inline locals inflate runLoop's JS frame; the v0.16 tco.test.js
          // regression). Returns the expression's value (the define precedent).
          return evalDefineValues(expr, frame);
        }
        case 'let-values': {
          // (let-values (((names…) expr) …) body…) — v0.70: same lift — the body
          // lives in evalLetValues (below).
          return evalLetValues(expr, frame);
        }
        case 'with-handlers': {
          // (with-handlers ((pred handler) …) body…) — v0.71: the body lives in
          // evalWithHandlers (below) — the case 'define-values'/evalDefineValues lift
          // precedent (the v0.70 release; the v0.16 tco.test.js regression). Returns
          // directly (not TCO-looped), like evalDefineValues.
          return evalWithHandlers(expr, frame);
        }
        case 'struct': {
          // (struct name (field …)) — v0.72: the body lives in evalStruct (below) —
          // the case 'define-values'/evalDefineValues lift precedent (the v0.70
          // release; the v0.16 tco.test.js regression). Returns the constructor
          // directly (not TCO-looped), like evalDefineValues returns the expression's
          // value (the define `return value` precedent — §v0.72.3).
          return evalStruct(expr, frame);
        }
        case 'parameterize': return evalParameterize(expr, frame);
      }
      // the 'if' case broke out of the switch — continue the tail loop
      continue;
    }

    // -- application ----------------------------------------------------------
    // Operator first, then operands left-to-right (SPEC §3.8). A compound
    // (array) head is evaluated through the depth-guarded evalOperand so
    // non-tail nesting like `((((… f 0 …))))` trips MAX_DEPTH; atomic and
    // lambda-literal heads are evaluated directly (no depth cost).
    const operator = Array.isArray(head) ? evalOperand(head, frame) : evaluate(head, frame);

    if (operator instanceof Macro) {
      return expandMacroCall(operator, expr.slice(1), frame);
    }

    const args = expr.slice(1).map((arg) => evalOperand(arg, frame));

    if (operator instanceof Parameter) {
      // v0.75 — (p) → the cell's current value; (p v) → store + return the ASSIGNED
      // value (the set! case's `return value;` at L231 — the v0.73 correction); >1
      // argument → eval-phase error (the arity-check position the Closure branch uses, L688).
      if (args.length > 1) {
        throw new SxprError('eval', `parameter application expects at most 1 argument, got ${args.length}`);
      }
      if (args.length === 1) operator.value = args[0]; // in-place store — the Box set! precedent, no copy-on-write
      return operator.value; // (p) → current value; (p v) → args[0], the assigned value (L231)
    }

    if (operator instanceof Closure) {
      const label = head instanceof Sym ? head.name : 'closure';
      if (args.length !== operator.params.length) {
        throw new SxprError('eval', `${label} expects ${operator.params.length} argument(s), got ${args.length}`);
      }
      tailCalls++;
      if (tailCalls > MAX_TAIL_ITERATIONS) {
        throw new SxprError('eval', 'maximum recursion depth exceeded');
      }
      frame = new Environment(operator.env);
      operator.params.forEach((p, i) => frame.define(p, args[i]));
      if (operator.body.length === 0) {
        return false; // empty body → false
      }
      for (let i = 0; i <= operator.body.length - 2; i++) {
        evalOperand(operator.body[i], frame);
      }
      expr = operator.body[operator.body.length - 1];
      continue; // TCO step — no JS recursion, no depth++
    }

    if (typeof operator === 'function') {
      return operator(args); // builtin: no loop, no depth change
    }

    if (args.length === 0) {
      // (x) / ((…)) — a lone value wrapped in parens evaluates to the operator's
      // value; a non-callable ATOM head ((1), ("a"), #t…) yields the datum itself.
      return head instanceof Sym || Array.isArray(head) ? operator : expr;
    }

    throw new SxprError('eval', `not a function: ${format(operator)}`);
  }
}

/** Public entry (SPEC §3.7): a thin wrapper over the shared tail-loop core. */
export function evaluate(exp, env) {
  return runLoop(exp, env);
}

/**
 * v0.16 `let*` (SPEC.md §v0.16.1) — the pinned §v0.16.1 body, lifted out of
 * runLoop's switch per the `case 'do'`/evalDo precedent so its locals
 * (scope/b) don't inflate runLoop's JS frame on non-tail nesting (tco.test.js
 * regression). Returns directly (no TCO), like evalDo: the body's last
 * expression is the result.
 */
function evalLetStar(expr, frame) {
  // (let* ((x 1) (y (+ x 1))) body…) — v0.16 SEQUENTIAL semantics: ONE new
  // scope; each init is evaluated in the scope as it stands (seeing the
  // bindings before it) and defined before the next init runs.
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
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = evalOperand(expr[i], scope);
  }
  return result; // LAST body value
}

/**
 * v0.16 `letrec` (SPEC.md §v0.16.2) — the pinned §v0.16.2 body, lifted out of
 * runLoop's switch per the same precedent (the bindings/scope locals live
 * here, not in runLoop's frame). Returns directly (no TCO), like evalDo.
 */
function evalLetRec(expr, frame) {
  // (letrec ((x 1) (y 2)) body…) — v0.16: ONE new scope; every name is
  // first bound to the placeholder false, then each init is evaluated in
  // the new scope and immediately assigned in order (mutual recursion).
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
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = evalOperand(expr[i], scope);
  }
  return result; // LAST body value
}

function evalDefineValues(expr, frame) {
  // (define-values (a b …) expr) — v0.70: the single-name shape (define-values (x) 5) and
  // the multi-name shape both validate expr[1] is a non-empty array of Syms; the body lives
  // here, not in runLoop's frame (the case 'let*'/evalLetStar lift precedent — the v0.16
  // tco.test.js regression). Returns the EXPRESSION'S VALUE (the shipped define's
  // `return value` at L193 — documented divergence from Racket's void).
  if (!(Array.isArray(expr[1]) && expr[1].length > 0 && expr[1].every((s) => s instanceof Sym))) {
    throw new SxprError('eval', `define-values bindings must be a list of symbols, got ${format(expr[1])}`);
  }
  const value = evalOperand(expr[2], frame); // the shipped define's evaluate site (L191) — the depth-guarded entry
  const names = expr[1].map((s) => s.name);
  if (value instanceof Values) {
    if (value.values.length !== names.length) throw new SxprError('eval', `define-values: expected ${names.length} values, got ${value.values.length}`);
    names.forEach((n, i) => frame.define(n, value.values[i])); // every name bound via frame.define (the L192 pattern)
  } else {
    if (names.length !== 1) throw new SxprError('eval', `define-values: expected ${names.length} values, got 1`); // non-Values → the pattern must be exactly one name (the define-equivalent)
    frame.define(names[0], value);
  }
  return value; // the shipped define's `return value` (L193) — NOT Racket's VOID; this is why the v70 example's first line echoes #<values 3 1>
}

function evalLetValues(expr, frame) {
  // (let-values ([(a b) expr] …) body…) — v0.70: the let case's PARALLEL semantics copied
  // (every binding expr evaluated in the OUTER frame before any binding exists — the L270
  // pairs pattern); each binding is ([names…] expr) (array of Syms + expr) or the
  // single-name (name expr) form; ONE new Environment(frame) scope (the L275 pattern); the
  // body's last expression is the tail (the L283 pattern); empty body → false (the L273
  // pattern). The body lives here, not in runLoop's frame (the case 'let*'/evalLetStar lift
  // precedent — the v0.16 tco.test.js regression).
  if (expr.length < 2) throw new SxprError('eval', `let-values expects at least 2 arguments, got ${expr.length - 1}`); // the let L259–261 template, name-applied
  if (!Array.isArray(expr[1])) throw new SxprError('eval', `let-values expects a list of bindings, got ${format(expr[1])}`); // the let L262–264 template, name-applied
  const pairs = [];
  for (const b of expr[1]) {
    const isPair = Array.isArray(b) && b.length === 2 && (b[0] instanceof Sym || (Array.isArray(b[0]) && b[0].length > 0 && b[0].every((s) => s instanceof Sym)));
    if (!isPair) throw new SxprError('eval', `let-values binding must be a ([symbols…] expr) pair, got ${format(b)}`); // the let L267–269 pair-check template, generalized to the ([names…] expr) shape
    const names = Array.isArray(b[0]) ? b[0].map((s) => s.name) : [b[0].name];
    const value = evalOperand(b[1], frame); // OUTER frame — the L270 parallel pattern (no binding exists yet)
    if (value instanceof Values) {
      if (value.values.length !== names.length) throw new SxprError('eval', `let-values: expected ${names.length} values, got ${value.values.length}`); // the same destructure rule as §v0.70.4
      names.forEach((n, i) => pairs.push([n, value.values[i]]));
    } else {
      if (names.length !== 1) throw new SxprError('eval', `let-values: expected ${names.length} values, got 1`);
      pairs.push([names[0], value]);
    }
  }
  if (expr.length === 2) return false; // empty body — the L273 pattern
  const scope = new Environment(frame); // ONE new scope — the L275 pattern
  for (const [name, value] of pairs) scope.define(name, value); // the L276–278 pattern
  let result = false;
  for (let i = 2; i < expr.length; i++) result = evalOperand(expr[i], scope); // the body's last value is the form's value (the L283 tail)
  return result;
}

function evalWithHandlers(expr, frame) {
  // (with-handlers ((pred handler) …) body…) — v0.71: Racket's with-handlers. The body
  // lives here, not in runLoop's frame (the case 'let*'/evalLetStar and case
  // 'define-values'/evalDefineValues lift precedent — the v0.16 tco.test.js regression).
  // The body is evaluated first; if it raises an SxprError, the first clause whose
  // predicate accepts the raised value runs its handler and the handler's result is the
  // form's value (the body's remaining exprs are skipped); if no clause matches, the
  // original SxprError is rethrown unchanged. Only SxprError is catchable — a native JS
  // error rethrows unchanged (error/raise are the dialect's only raisers; the try form
  // normalizes JS errors, with-handlers does not — §v0.71.4). Pred/handler errors
  // propagate (not caught by the same form — the Racket rule).
  if (!Array.isArray(expr[1])) {
    throw new SxprError('eval', `with-handlers clause must be a (predicate handler) pair, got ${format(expr[1])}`);
  }
  for (const clause of expr[1]) {
    if (!(Array.isArray(clause) && clause.length === 2)) {
      throw new SxprError('eval', `with-handlers clause must be a (predicate handler) pair, got ${format(clause)}`);
    }
  }
  if (expr.length < 3) {
    throw new SxprError('eval', 'with-handlers expected a body expression');
  }
  const clauses = expr[1];
  let bodyValue;
  try {
    // the begin pattern (the case 'begin' L246–256 shape): every body expr via
    // evalOperand, the last is the body's value
    bodyValue = false;
    for (let i = 2; i < expr.length; i++) {
      bodyValue = evalOperand(expr[i], frame);
    }
  } catch (err) {
    if (!(err instanceof SxprError)) throw err; // only SxprError is catchable (error/raise are the dialect's only raisers)
    const value = err.value !== undefined ? err.value : new Exn(err.message); // the raised-value rule — err.value when set (raise's arg; error's new Exn(msg)), else an Exn wrapping the composed message (§v0.71.4)
    for (const clause of clauses) {
      const pred = evalOperand(clause[0], frame); // pred evaluated in the OUTER frame; pred errors propagate (the Racket rule)
      if (apply(pred, [value]) !== false) {
        const handler = evalOperand(clause[1], frame); // handler errors propagate too
        return apply(handler, [value]); // first match wins — the handler's result is the form's value
      }
    }
    throw err; // no clause matched — rethrow the original SxprError unchanged
  }
  return bodyValue; // no error → the body's value is returned
}

function evalStruct(expr, frame) {
  // (struct name (field …)) — v0.72: Racket's struct definition, part 1 (the
  // mutators set-name-field!… and the struct-type descriptor are deferred to
  // v0.73 — §v0.72.8). The body lives here, not in runLoop's frame (the case
  // 'define-values'/evalDefineValues lift precedent — the v0.70 release; the v0.16
  // tco.test.js regression). Validate the shape, install the generated procedures in
  // the CURRENT frame via frame.define (the `define` L195 mechanism — the brief's
  // "L192", the v0.70-era line the evalDefineValues comment cites; the generated
  // procedures are plain JS functions in the frame, like the BUILTIN_TABLE install;
  // no BUILTIN_TABLE entry, no builtins.js const), and return the CONSTRUCTOR (the
  // shipped define's `return value` L196 precedent — format renders a JS function
  // '#<builtin>', so a top-level (struct point (x y)) echoes #<builtin>; documented
  // divergence: Racket's struct form is a definition form whose value is a
  // struct-type descriptor — §v0.72.4).
  if (!(expr[1] instanceof Sym)) {
    throw new SxprError('eval', `struct name must be a symbol, got ${format(expr[1])}`);
  }
  if (!Array.isArray(expr[2])) {
    throw new SxprError('eval', `struct field list must be a list of symbols, got ${format(expr[2])}`);
  }
  for (const f of expr[2]) {
    if (!(f instanceof Sym)) {
      throw new SxprError('eval', `struct field must be a symbol, got ${format(f)}`);
    }
  }
  const seen = new Set();
  for (const f of expr[2]) {
    if (seen.has(f.name)) throw new SxprError('eval', `struct field duplicated: ${f.name}`);
    seen.add(f.name);
  }
  const name = expr[1].name;
  const fields = expr[2].map((f) => f.name);
  // 1. the constructor — the shipped inline template-literal arity (the v0.40
  //    quotientFn form at builtins.js L1697 / the strArity helper L96:
  //    `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`),
  //    name-applied with the field count → new Struct(name, args.slice()) — the
  //    Values constructor's array store, fed from the arguments.
  const ctor = (args) => {
    if (args.length !== fields.length) {
      throw new SxprError('builtin', `${name} expects ${fields.length} argument${fields.length === 1 ? '' : 's'}, got ${args.length}`);
    }
    return new Struct(name, args.slice());
  };
  // 2. the predicate name? — the v0.69 exnQFn test shape (predicateQ('exn?', (v) =>
  //    v instanceof Exn), builtins.js L3481), name-applied with the inline 1-arg
  //    arity (the keywordToStringFn L3175 template): args[0] instanceof Struct &&
  //    args[0].name === name — name dispatch by this.name, so a DIFFERENT struct's
  //    value is #f.
  const predicate = (args) => {
    if (args.length !== 1) {
      throw new SxprError('builtin', `${name}? expects 1 argument, got ${args.length}`);
    }
    return args[0] instanceof Struct && args[0].name === name;
  };
  // 3. one accessor name-field per field — the v0.69 exnMessageFn shape (L3486–3491:
  //    inline 1-arg arity + the type gate + the stored-field read), name-applied:
  //    the gate wording `point-x expects a point, got <format(v)>` (the v0.69
  //    `exn-message expects an exn, got …` gate with the type slot filled by the
  //    struct name — the article is the literal `a`, §v0.72.4) → returns v.fields[i].
  frame.define(name, ctor);
  frame.define(`${name}?`, predicate);
  fields.forEach((field, i) => {
    const accessorName = `${name}-${field}`;
    frame.define(accessorName, (args) => {
      if (args.length !== 1) {
        throw new SxprError('builtin', `${accessorName} expects 1 argument, got ${args.length}`);
      }
      const v = args[0];
      if (!(v instanceof Struct) || v.name !== name) {
        throw new SxprError('builtin', `${accessorName} expects a ${name}, got ${format(v)}`);
      }
      return v.fields[i];
    });
    // v0.73 — the mutator set-<name>-<field>! (§v0.73.1) — Racket's set-point-x!
    // naming, appended inside the existing loop after the accessor's define.
    const mutatorName = `set-${name}-${field}!`;
    frame.define(mutatorName, (args) => {
      if (args.length !== 2) {
        // the shipped inline template-literal arity (the v0.40 quotientFn L1697 /
        // v0.69 keywordToStringFn L3175 template `${n} argument${n === 1 ? '' : 's'}`
        // with n = 2 → 'arguments'; the shipped 2-arg entries hardcode `arguments`)
        throw new SxprError('builtin', `${mutatorName} expects 2 arguments, got ${args.length}`);
      }
      const v = args[0];
      if (!(v instanceof Struct) || v.name !== name) {
        // the v0.72 accessor gate name-applied (the v0.69 exnMessageFn gate with the
        // type slot filled by the struct name — the article is the literal `a`)
        throw new SxprError('builtin', `${mutatorName} expects a ${name}, got ${format(v)}`);
      }
      v.fields[i] = args[1]; // in-place store — the fields array is a plain JS array (the Box set! precedent; no copy-on-write)
      return args[1]; // the shipped set! case's return expression (eval.js L231 `return value;`) — the ASSIGNED VALUE, not VOID (Corrections row 1)
    });
  });
  return ctor; // the shipped define's `return value` (L196) — format renders it '#<builtin>' — UNCHANGED from v0.72
}

function evalParameterize(expr, frame) {
  // (parameterize ((p v) …) body…) — v0.75: Racket's parameterize. The body lives
  // here, not in runLoop's frame (the v0.16 frame-size lesson — the case
  // 'define-values'/evalDefineValues lift precedent, the v0.70 release; the
  // tco.test.js regression). The binding operands are evaluated in the OUTER frame
  // first (the let L270 parallel pattern), each must be a Parameter instance, then
  // every prior value is saved and stored, the body runs (the with-handlers
  // L879–881 body shape), and the prior values are restored in a finally block in
  // reverse order — even if the body raises (the with-output-to-string L593–599 /
  // resumeFiber L1087–1091 finally precedent). Returns the body's last value (the
  // evalWithHandlers `return bodyValue;` L894 precedent) — NOT VOID.
  if (!Array.isArray(expr[1])) {
    throw new SxprError('eval', `parameterize bindings must be a list of (parameter value) pairs, got ${format(expr[1])}`);
  }
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2)) {
      throw new SxprError('eval', `parameterize binding must be a (parameter value) pair, got ${format(b)}`);
    }
  }
  if (expr.length < 3) {
    throw new SxprError('eval', 'parameterize expected a body expression'); // the with-handlers L870–872 template, name-applied
  }
  const pairs = [];
  for (const b of expr[1]) {
    const param = evalOperand(b[0], frame); // the operand is EVALUATED (Racket's shape) — a symbol resolves via the frame to the Parameter cell
    if (!(param instanceof Parameter)) {
      throw new SxprError('eval', `parameterize: expected a parameter, got ${format(param)}`);
    }
    pairs.push([param, evalOperand(b[1], frame)]); // value expr evaluated in the OUTER frame — the let L270 parallel pattern (no binding exists yet)
  }
  const restore = [];
  for (const [param, value] of pairs) {
    restore.push([param, param.value]); // save the prior value BEFORE the store — duplicate params restore in reverse (Racket's stack semantics)
    param.value = value; // the Box set! in-place store — the Parameter object itself is the binding (no new Environment)
  }
  try {
    let bodyValue = false;
    for (let i = 2; i < expr.length; i++) {
      bodyValue = evalOperand(expr[i], frame); // the with-handlers body pattern L879–881 — every body expr via evalOperand, the last is the form's value
    }
    return bodyValue; // the evalWithHandlers `return bodyValue;` L894 precedent — NOT VOID
  } finally {
    for (let i = restore.length - 1; i >= 0; i--) {
      restore[i][0].value = restore[i][1]; // reverse-order restore — correct even when the same param is bound twice
    }
  }
}

/**
 * v0.8 `do` (SPEC §v0.8.3) — the pinned §v0.8.3 body verbatim, lifted out of
 * runLoop's switch so its locals don't inflate runLoop's frame on non-tail
 * nesting (see the `case 'do'` note). Returns directly (no TCO), like
 * for/while.
 */
function evalDo(expr, frame) {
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

/**
 * v0.9 `(fiber body…)` (SPEC §v0.9.1) — lifted out of runLoop's switch per the
 * `case 'do'`/evalDo precedent so its locals (forms/root) don't inflate
 * runLoop's JS frame on non-tail nesting (tco.test.js regression). Returns
 * directly (no TCO); the Fiber starts in state 'new'.
 */
function makeFiber(expr, frame) {
  const forms = expr.slice(1);
  let root = frame;
  while (root.parent) root = root.parent;
  return new Fiber(forms, root, fiberBodyGen(forms, root));
}

/**
 * v0.9 `(resume f)` (SPEC §v0.9.1) — lifted out of runLoop's switch per the
 * same precedent (the value/prev/it locals live here, not in runLoop's frame).
 * Check order pinned: arity → operand eval → Fiber type → already-running →
 * exhausted → advance. Returns directly (no TCO).
 */
function resumeFiber(expr, frame) {
  if (expr.length !== 2) {
    throw new SxprError('eval', `resume expects 1 argument, got ${expr.length - 1}`);
  }
  const value = evalOperand(expr[1], frame);
  if (!(value instanceof Fiber)) {
    throw new SxprError('eval', `resume expects a fiber, got ${format(value)}`);
  }
  if (value === activeFiber) {
    throw new SxprError('eval', 'resume: fiber is already running');
  }
  if (value.state === 'done') {
    throw new SxprError('eval', 'resume: fiber is exhausted');
  }
  const prev = activeFiber;
  activeFiber = value;
  let it;
  try {
    it = value.gen.next();
  } finally {
    activeFiber = prev;
  }
  if (it.done) {
    value.state = 'done';
    return it.value; // LAST body value (false for an empty body)
  }
  value.state = 'suspended';
  return it.value; // the yielded value
}

function expandMacroCall(macro, argDatums, callFrame) {
  const root = expansionChain === null;
  if (root) expansionChain = { count: 0 };
  try {
    if (argDatums.length !== macro.params.length) {
      throw new SxprError('eval', `macro ${macro.name} expects ${macro.params.length} argument(s), got ${argDatums.length}`);
    }
    if (expansionChain.count >= MAX_MACRO_EXPANSIONS) {
      throw new SxprError('macro', 'macro expansion limit exceeded');
    }
    expansionChain.count++;
    const scope = new Environment(macro.env);
    macro.params.forEach((p, i) => scope.define(p, argDatums[i]));
    // Body and template run through the shared core directly (not evalOperand,
    // not the evalProgram/map wrapper): a 1000-expansion chain costs ~2 JS
    // frames per expansion (this one + runLoop), so the MAX_MACRO_EXPANSIONS
    // guard fires before the default JS stack overflows.
    let template = false;
    for (const form of macro.body) {
      template = runLoop(form, scope);
    }
    return runLoop(template, callFrame);
  } finally {
    if (root) expansionChain = null;
  }
}

/**
 * Apply a function value to an already-evaluated args array (SPEC §v0.2.7),
 * consumed by builtins.js map/filter/fold. Must stay a function declaration —
 * the eval.js↔builtins.js ESM cycle depends on hoisting.
 */
export function apply(fn, args, label = 'closure') {
  if (typeof fn === 'function') {
    return fn(args); // builtin: checks its own arity
  }
  if (fn instanceof Closure) {
    if (args.length !== fn.params.length) {
      throw new SxprError('eval', `${label} expects ${fn.params.length} argument(s), got ${args.length}`);
    }
    if (depth >= MAX_DEPTH) {
      throw new SxprError('eval', 'maximum recursion depth exceeded');
    }
    depth++;
    try {
      const frame = new Environment(fn.env);
      fn.params.forEach((p, i) => frame.define(p, args[i]));
      // Body runs through the shared core directly (not evaluate) so
      // map/filter/fold recursion costs one JS frame per call, not two.
      let result = false; // empty body → false
      for (const form of fn.body) {
        result = runLoop(form, frame);
      }
      return result;
    } finally {
      depth--;
    }
  }
  throw new SxprError('eval', `not a function: ${format(fn)}`);
}

/** Evaluate top-level forms in order; one result per form (SPEC §3.8). */
export function evalProgram(forms, env) {
  return forms.map((form) => evaluate(form, env));
}

/**
 * v0.9 evalGen (SPEC §v0.9.1): the exact generator mirror of runLoop — same
 * `for (;;) { expr/frame/tailCalls }` structure, same case order, same
 * validation and messages. Every non-tail sub-evaluation goes through
 * evalOperandGen so a fiber's body can suspend at (yield v); every direct
 * `evaluate(head, frame)` call site (atomic application heads) becomes
 * `yield* evalGen(head, frame)`. The plain evaluate/runLoop path is untouched
 * — evalGen is additive and is entered only via fiberBodyGen (i.e. by
 * resuming a Fiber). Dispatch has no Fiber/Watcher self-eval cases (the v0.3
 * Macro precedent: those values are reached via frame.get/args, never as
 * expr). The only semantic difference from runLoop is `case 'yield'`, which
 * suspends here instead of throwing.
 */
function* evalGen(exp, env) {
  let expr = exp;
  let frame = env;
  let tailCalls = 0;

  for (;;) {
    // -- self-evaluating atoms ----------------------------------------------
    if (typeof expr === 'number' || typeof expr === 'string' || typeof expr === 'boolean') {
      return expr;
    }

    // -- symbol lookup (walks the lexical scope chain) -----------------------
    if (expr instanceof Sym) {
      return frame.get(expr.name);
    }

    // -- a closure evaluates to itself ---------------------------------------
    if (expr instanceof Closure) {
      return expr;
    }

    // -- anything else that isn't a list is not a Value ----------------------
    if (!Array.isArray(expr)) {
      throw new SxprError('eval', `cannot evaluate: ${format(expr)}`);
    }

    const head = expr[0];

    if (head instanceof Sym && SPECIAL_FORMS.includes(head.name)) {
      const form = head.name;
      switch (form) {
        case 'define': {
          // (define (name p…) body…) sugar → Closure + define, return it
          if (Array.isArray(expr[1])) {
            checkParams(expr[1]);
            const name = expr[1][0].name;
            const params = expr[1].slice(1).map((p) => p.name);
            const closure = new Closure(params, expr.slice(2), frame);
            frame.define(name, closure);
            return closure;
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          const value = yield* evalOperandGen(expr[2], frame);
          frame.define(expr[1].name, value);
          return value;
        }
        case 'lambda': {
          if (!Array.isArray(expr[1])) {
            throw new SxprError('eval', `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          checkParams(expr[1]);
          return new Closure(expr[1].map((p) => p.name), expr.slice(2), frame);
        }
        case 'quote': {
          // (quote datum …) → first datum unevaluated; extras ignored
          if (expr.length < 2) {
            throw new SxprError('eval', `quote expects exactly one datum, got ${expr.length - 1}`);
          }
          return expr[1];
        }
        case 'set!': {
          // (set! name expr) — overwrite the EXISTING binding in the frame
          // that owns it; env.js is not modified, the chain is walked directly.
          if (expr.length !== 3) {
            throw new SxprError('eval', `set! expects 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `set! expects a symbol as its first argument, got ${format(expr[1])}`);
          }
          const value = yield* evalOperandGen(expr[2], frame);
          let owner = frame;
          while (owner && !owner.bindings.has(expr[1].name)) {
            owner = owner.parent;
          }
          if (!owner) {
            throw new SxprError('eval', `set!: unbound symbol: ${expr[1].name}`);
          }
          owner.bindings.set(expr[1].name, value);
          return value;
        }
        case 'if': {
          // (if test then [else]) — the taken branch is the tail
          const argc = expr.length - 1;
          if (argc !== 2 && argc !== 3) {
            throw new SxprError('eval', `if expects 2 or 3 arguments, got ${argc}`);
          }
          if ((yield* evalOperandGen(expr[1], frame)) !== false) {
            expr = expr[2];
          } else if (argc === 3) {
            expr = expr[3];
          } else {
            return false;
          }
          break; // switch — fall through to the loop's continue
        }
        case 'begin': {
          // (begin e1 e2 …) — all but the last via evalOperandGen; last is tail
          if (expr.length === 1) {
            return false;
          }
          for (let i = 1; i <= expr.length - 2; i++) {
            yield* evalOperandGen(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case 'let': {
          // (let ((x 1) (y 2)) body…) — PARALLEL semantics: every binding
          // expression is evaluated in the OUTER frame before any binding
          // exists; the body's last expression is the tail.
          if (expr.length < 2) {
            throw new SxprError('eval', `let expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!Array.isArray(expr[1])) {
            throw new SxprError('eval', `let expects a list of bindings, got ${format(expr[1])}`);
          }
          const pairs = [];
          for (const b of expr[1]) {
            if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
              throw new SxprError('eval', `let binding must be a (symbol expr) pair, got ${format(b)}`);
            }
            pairs.push([b[0].name, yield* evalOperandGen(b[1], frame)]);
          }
          if (expr.length === 2) {
            return false; // empty body
          }
          const scope = new Environment(frame);
          for (const [name, value] of pairs) {
            scope.define(name, value);
          }
          frame = scope;
          for (let i = 2; i <= expr.length - 2; i++) {
            yield* evalOperandGen(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case 'let*': {
          // (let* ((x 1) (y (+ x 1))) body…) — v0.16: the generator mirror of
          // evalLetStar; same validation and sequential-init semantics, every
          // evalOperand( call site becomes yield* evalOperandGen(. Returns
          // directly (no TCO), like evalLetStar.
          return yield* evalLetStarGen(expr, frame);
        }
        case 'letrec': {
          // (letrec ((x 1) (y 2)) body…) — v0.16: the generator mirror of
          // evalLetRec. Returns directly (no TCO), like evalLetRec.
          return yield* evalLetRecGen(expr, frame);
        }
        case 'cond': {
          // (cond (p e…) (p2 e…) (else e…)) — first truthy clause wins; its
          // last expression is the tail. `else` is legal only as final clause.
          if (expr.length < 2) {
            throw new SxprError('eval', `cond expects at least 1 argument, got ${expr.length - 1}`);
          }
          const clauses = expr.slice(1);
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError('eval', `cond clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === 'else' && i !== clauses.length - 1) {
              throw new SxprError('eval', 'cond: else clause must be last');
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === 'else';
            if (isElse || (yield* evalOperandGen(c[0], frame)) !== false) {
              matched = c;
              break;
            }
          }
          if (matched === null || matched.length === 1) {
            return false; // no clause matched, or winning clause has empty body
          }
          for (let i = 1; i <= matched.length - 2; i++) {
            yield* evalOperandGen(matched[i], frame);
          }
          expr = matched[matched.length - 1];
          continue;
        }
        case 'macro': {
          if (expr.length < 3) {
            throw new SxprError('eval', `macro expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError('eval', `macro name must be a symbol, got ${format(expr[1])}`);
          }
          if (!Array.isArray(expr[2])) {
            throw new SxprError('eval', `macro parameter list must be a list, got ${format(expr[2])}`);
          }
          for (const p of expr[2]) {
            if (!(p instanceof Sym)) {
              throw new SxprError('eval', `macro parameter must be a symbol, got ${format(p)}`);
            }
          }
          const macro = new Macro(expr[1].name, expr[2].map(p => p.name), expr.slice(3), frame);
          frame.define(expr[1].name, macro);
          return macro;
        }
        case 'quasiquote': {
          // (quasiquote datum …) — v0.4: resolve the template against the
          // current frame; returns directly, NOT TCO-looped.
          if (expr.length < 2) {
            throw new SxprError('eval', `quasiquote expects exactly one datum, got ${expr.length - 1}`);
          }
          return yield* resolveQuasiquoteGen(expr[1], frame);
        }
        case 'unquote': {
          // Reached only when an unquote list is evaluated OUTSIDE a
          // quasiquote walk — the walker consumes nested unquote nodes itself.
          throw new SxprError('eval', 'unquote outside of quasiquote');
        }
        case 'for': {
          // (for (i start end) body…) — v0.4: half-open start..end-1; the
          // loop var lives only in a scope parented to the global env, so it
          // is invisible after the loop. No TCO; returns directly.
          if (expr.length < 2) {
            throw new SxprError('eval', `for expects at least 2 arguments, got ${expr.length - 1}`);
          }
          const spec = expr[1];
          if (!(Array.isArray(spec) && spec.length === 3 && spec[0] instanceof Sym)) {
            throw new SxprError('eval', `for expects a (symbol start end) binding list, got ${format(spec)}`);
          }
          const start = yield* evalOperandGen(spec[1], frame);
          const end = yield* evalOperandGen(spec[2], frame);
          if (!(Number.isInteger(start) && Number.isInteger(end))) {
            throw new SxprError('eval', 'for expects integer bounds');
          }
          let root = frame;
          while (root.parent) root = root.parent;
          const scope = new Environment(root);
          let result = false;
          for (let v = start; v < end; v++) {
            scope.define(spec[0].name, v); // rebinds i each pass (define overwrites in scope only)
            for (let k = 2; k < expr.length; k++) {
              result = yield* evalOperandGen(expr[k], scope);
            }
          }
          return result; // zero iterations (start >= end) → false
        }
        case 'while': {
          // (while cond body…) — v0.4: body runs in the current frame (binds
          // nothing); (while #t) throws at the 1,000,001st pass. No TCO.
          if (expr.length < 2) {
            throw new SxprError('eval', `while expects at least 1 argument, got ${expr.length - 1}`);
          }
          let result = false;
          let iterations = 0;
          for (;;) {
            const cond = yield* evalOperandGen(expr[1], frame);
            if (cond === false) break;
            iterations++;
            if (iterations > MAX_WHILE_ITERATIONS) {
              throw new SxprError('eval', 'while exceeded 1000000 iterations');
            }
            result = false; // empty body → pass value false
            for (let k = 2; k < expr.length; k++) {
              result = yield* evalOperandGen(expr[k], frame);
            }
          }
          return result; // zero passes → false
        }
        case 'apply': {
          if (expr.length !== 3) throw new SxprError('eval', `apply expects 2 arguments, got ${expr.length - 1}`);
          let fn;
          if (expr[1] instanceof Sym && Object.prototype.hasOwnProperty.call(BUILTIN_TABLE, expr[1].name)) {
            fn = BUILTIN_TABLE[expr[1].name];
          } else if (expr[1] instanceof Sym) {
            fn = frame.get(expr[1].name);
            if (fn === undefined) throw new SxprError('eval', `unbound symbol: ${expr[1].name}`);
          } else if (expr[1] instanceof Closure || typeof expr[1] === 'function') {
            fn = expr[1];
          } else {
            fn = yield* evalOperandGen(expr[1], frame);
          }
          if (!(fn instanceof Closure || typeof fn === 'function')) {
            throw new SxprError('eval', `apply expects a function, got ${format(fn)}`);
          }
          const argsValue = yield* evalOperandGen(expr[2], frame);
          if (!Array.isArray(argsValue)) throw new SxprError('eval', `apply expects a list of arguments, got ${format(argsValue)}`);
          return apply(fn, argsValue, expr[1] instanceof Sym ? expr[1].name : 'closure');
        }
        case 'try': {
          if (expr.length !== 2) throw new SxprError('eval', `try expects exactly 1 argument, got ${expr.length - 1}`);
          try {
            return yield* evalOperandGen(expr[1], frame);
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
        case 'eval': {
          if (expr.length !== 2) {
            throw new SxprError('eval', `eval expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
          if (typeof value === 'string') {
            const forms = parseAll(tokenize(value));
            if (forms.length === 0) {
              throw new SxprError('eval', 'eval: empty program');
            }
            // Every parsed form runs in the CURRENT frame, in order; the LAST
            // form's value is the result of eval (SPEC §v0.6.1).
            let result = false;
            for (const form of forms) {
              result = yield* evalOperandGen(form, frame);
            }
            return result;
          }
          return yield* evalOperandGen(value, frame); // number | boolean | Sym | array datum → re-evaluated
        }
        case 'import': {
          // (import path) — v0.7 §v0.7.1: operand evaluated first; module
          // forms run in the CURRENT frame; the form's value is the path.
          if (expr.length !== 2) {
            throw new SxprError('eval', `import expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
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
              yield* evalOperandGen(form, frame); // module forms run in the CURRENT frame, in order
            }
          } finally {
            activeImports.pop();
          }
          return value; // the import form's own value is the path string
        }
        case 'case': {
          // (case key clause…) — v0.7 §v0.7.2: labels are data, never
          // evaluated; first matching clause wins; last body value returned.
          if (expr.length < 3) {
            throw new SxprError('eval', 'case requires at least 1 clause');
          }
          const key = yield* evalOperandGen(expr[1], frame);
          let clauses = expr.slice(2);
          // A lone list operand whose elements are all lists is a clause
          // GROUP — `(case 5 ((1 "one") (5 "five") (else "x")))`, the
          // §v0.7.5 example shape — and its elements are the clauses. Spread
          // clauses (`(case 2 ((1 2 3) "low") (else "hi"))`) and lone
          // non-list operands (`(case 5 5)`) are already the clause list.
          if (clauses.length === 1 && Array.isArray(clauses[0]) && clauses[0].length > 0 && clauses[0].every((el) => Array.isArray(el))) {
            clauses = clauses[0];
          }
          for (let i = 0; i < clauses.length; i++) {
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
          if (matched === null) return false; // no match and no else → #f
          if (matched.length === 1) return false; // matched clause with empty body → #f
          let result = false;
          for (let i = 1; i < matched.length; i++) {
            result = yield* evalOperandGen(matched[i], frame); // body forms run in order
          }
          return result; // LAST body value is the case result
        }
        case 'do': {
          // (do ((var init step) …) (test result…) body…) — v0.8 §v0.8.3.
          // The generator mirror of evalDo; same validation and cap.
          return yield* evalDoGen(expr, frame);
        }
        case 'yield': {
          // (yield v) — v0.9 §v0.9.1: THE one semantic difference from
          // runLoop. The operand is evaluated (it may itself contain nested
          // yields), then the generator SUSPENDS yielding v; when the fiber
          // is next resumed, the (yield v) expression evaluates to v (the
          // value passed to next() is ignored — resume takes no value arg).
          if (expr.length !== 2) {
            throw new SxprError('eval', `yield expects 1 argument, got ${expr.length - 1}`);
          }
          const v = yield* evalOperandGen(expr[1], frame);
          yield v;
          return v;
        }
        case 'fiber': {
          // (fiber body…) — v0.9 §v0.9.1: mirrors the runLoop case (operand
          // datums via slice; root = bottom of the frame chain). Returns
          // directly (not TCO-looped); the Fiber starts in state 'new'.
          const forms = expr.slice(1);
          let root = frame;
          while (root.parent) root = root.parent;
          return new Fiber(forms, root, fiberBodyGen(forms, root));
        }
        case 'resume': {
          // (resume f) — v0.9 §v0.9.1: mirrors the runLoop case (operand via
          // yield* evalOperandGen; same activeFiber checks and check order:
          // arity → operand eval → Fiber type → already-running → exhausted
          // → advance). Returns directly.
          if (expr.length !== 2) {
            throw new SxprError('eval', `resume expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
          if (!(value instanceof Fiber)) {
            throw new SxprError('eval', `resume expects a fiber, got ${format(value)}`);
          }
          if (value === activeFiber) {
            throw new SxprError('eval', 'resume: fiber is already running');
          }
          if (value.state === 'done') {
            throw new SxprError('eval', 'resume: fiber is exhausted');
          }
          const prev = activeFiber;
          activeFiber = value;
          let it;
          try {
            it = value.gen.next();
          } finally {
            activeFiber = prev;
          }
          if (it.done) {
            value.state = 'done';
            return it.value; // LAST body value (false for an empty body)
          }
          value.state = 'suspended';
          return it.value; // the yielded value
        }
        case 'with-output-to-string': {
          if (expr.length < 2) {
            throw new SxprError('eval', 'with-output-to-string requires at least 1 body form');
          }
          const prev = getWriteSink();
          const chunks = [];
          setWriteSink((s) => { chunks.push(s); });
          try {
            for (let i = 1; i < expr.length; i++) {
              yield* evalOperandGen(expr[i], frame);
            }
          } finally {
            setWriteSink(prev);
          }
          return chunks.join('');
        }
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
        case 'define-values': return evalDefineValues(expr, frame); // v0.70 mirror — plain function (a yield inside throws `eval: yield outside of fiber`)
        case 'let-values': return evalLetValues(expr, frame); // v0.70 mirror — plain function
        case 'with-handlers': return evalWithHandlers(expr, frame); // v0.71 mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary, same class as the v0.70 mirrors)
        case 'struct': return evalStruct(expr, frame); // v0.72 mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary, same class as the v0.70/v0.71 mirrors)
        case 'parameterize': return evalParameterize(expr, frame); // v0.75 mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary, same class as the v0.70/v0.71/v0.72 mirrors)
      }
      // the 'if' case broke out of the switch — continue the tail loop
      continue;
    }

    // -- application ----------------------------------------------------------
    // Operator first, then operands left-to-right (SPEC §3.8). A compound
    // (array) head goes through the depth-guarded evalOperandGen; atomic and
    // lambda-literal heads are evaluated directly via evalGen (no depth cost).
    const operator = Array.isArray(head) ? yield* evalOperandGen(head, frame) : yield* evalGen(head, frame);

    // Macro templates evaluate via the PLAIN expander: a (yield) inside a
    // macro template called from a fiber throws `eval: yield outside of
    // fiber` — documented boundary, same class as builtins (§v0.9.1).
    if (operator instanceof Macro) {
      return expandMacroCall(operator, expr.slice(1), frame);
    }

    const args = [];
    for (const arg of expr.slice(1)) {
      args.push(yield* evalOperandGen(arg, frame)); // .map cannot host yield*
    }

    if (operator instanceof Parameter) {
      // v0.75 — (p) → the cell's current value; (p v) → store + return the ASSIGNED
      // value (the set! case's `return value;` at L231 — the v0.73 correction); >1
      // argument → eval-phase error (the arity-check position the Closure branch uses, L688).
      if (args.length > 1) {
        throw new SxprError('eval', `parameter application expects at most 1 argument, got ${args.length}`);
      }
      if (args.length === 1) operator.value = args[0]; // in-place store — the Box set! precedent, no copy-on-write
      return operator.value; // (p) → current value; (p v) → args[0], the assigned value (L231)
    }

    if (operator instanceof Closure) {
      const label = head instanceof Sym ? head.name : 'closure';
      if (args.length !== operator.params.length) {
        throw new SxprError('eval', `${label} expects ${operator.params.length} argument(s), got ${args.length}`);
      }
      tailCalls++;
      if (tailCalls > MAX_TAIL_ITERATIONS) {
        throw new SxprError('eval', 'maximum recursion depth exceeded');
      }
      frame = new Environment(operator.env);
      operator.params.forEach((p, i) => frame.define(p, args[i]));
      if (operator.body.length === 0) {
        return false; // empty body → false
      }
      for (let i = 0; i <= operator.body.length - 2; i++) {
        yield* evalOperandGen(operator.body[i], frame);
      }
      expr = operator.body[operator.body.length - 1];
      continue; // TCO step — closure bodies apply via the generator path
    }

    if (typeof operator === 'function') {
      return operator(args); // builtin: invoked normally once args are evaluated
    }

    if (args.length === 0) {
      // (x) / ((…)) — a lone value wrapped in parens evaluates to the operator's
      // value; a non-callable ATOM head ((1), ("a"), #t…) yields the datum itself.
      return head instanceof Sym || Array.isArray(head) ? operator : expr;
    }

    throw new SxprError('eval', `not a function: ${format(operator)}`);
  }
}

/** Generator mirror of evalOperand (SPEC §v0.9.1): the depth-guarded entry. */
function* evalOperandGen(exp, env) {
  if (depth >= MAX_DEPTH) {
    throw new SxprError('eval', 'maximum recursion depth exceeded');
  }
  depth++;
  try {
    return yield* evalGen(exp, env);
  } finally {
    depth--;
  }
}

/**
 * Generator mirror of resolveQuasiquote (SPEC §v0.9.1): (unquote e) nodes
 * evaluate via yield* evalOperandGen(e, env); nested quasiquote templates are
 * rebuilt; arrays are rebuilt element-wise (node.map cannot host yield*, so
 * the new array is built with a for…of loop). Atoms self-evaluate; the input
 * datum is never mutated.
 */
function* resolveQuasiquoteGen(node, env) {
  if (Array.isArray(node)) {
    if (node[0] instanceof Sym && node[0].name === 'unquote' && node.length >= 2) {
      return yield* evalOperandGen(node[1], env); // (unquote e) → e's VALUE; extra elements ignored
    }
    if (node[0] instanceof Sym && node[0].name === 'quasiquote' && node.length >= 2) {
      return [new Sym('quasiquote'), yield* resolveQuasiquoteGen(node[1], env)];
    }
    const out = [];
    for (const el of node) {
      out.push(yield* resolveQuasiquoteGen(el, env)); // NEW array, input never mutated
    }
    return out;
  }
  return node; // self-evaluating atom
}

/**
 * Generator mirror of evalDo (SPEC §v0.9.1): same validation messages, same
 * MAX_DO_ITERATIONS cap; every evalOperand call site becomes
 * yield* evalOperandGen. Returns directly (no TCO), like evalDo.
 */
function* evalDoGen(expr, env) {
  // (do ((var init step) …) (test result…) body…)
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
  let root = env;
  while (root.parent) root = root.parent;
  let scope = new Environment(root);
  for (const b of bindings) {
    scope.define(b[0].name, yield* evalOperandGen(b[1], env)); // inits: enclosing frame, left-to-right
  }
  let iterations = 0;
  for (;;) {
    iterations++;
    if (iterations > MAX_DO_ITERATIONS) {
      throw new SxprError('eval', 'do exceeded 1000000 iterations');
    }
    if ((yield* evalOperandGen(testClause[0], scope)) !== false) {
      let result = false; // (test) with no results → #f
      for (let i = 1; i < testClause.length; i++) {
        result = yield* evalOperandGen(testClause[i], scope);
      }
      return result; // LAST result value
    }
    for (let k = 3; k < expr.length; k++) {
      yield* evalOperandGen(expr[k], scope); // body runs in the current iteration scope
    }
    const next = [];
    for (const b of bindings) {
      next.push(b.length === 3
        ? [b[0].name, yield* evalOperandGen(b[2], scope)] // step evaluated in the current scope
        : [b[0].name, scope.get(b[0].name)]);              // no step → carry the current value (incl. set!)
    }
    scope = new Environment(root);
    for (const [name, value] of next) scope.define(name, value);
  }
}

/**
 * Generator mirror of evalLetStar (SPEC.md §v0.16.1): same validation and
 * sequential-init semantics; every evalOperand call site becomes
 * yield* evalOperandGen. Returns directly (no TCO), like evalLetStar.
 */
function* evalLetStarGen(expr, env) {
  // (let* ((x 1) (y (+ x 1))) body…)
  if (expr.length < 2) {
    throw new SxprError('eval', `let* expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError('eval', `let* expects a list of bindings, got ${format(expr[1])}`);
  }
  const scope = new Environment(env);
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError('eval', `let* binding must be a (symbol expr) pair, got ${format(b)}`);
    }
    scope.define(b[0].name, yield* evalOperandGen(b[1], scope));
  }
  if (expr.length === 2) {
    return false; // empty body — matches let's empty-body behavior
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = yield* evalOperandGen(expr[i], scope);
  }
  return result; // LAST body value
}

/**
 * Generator mirror of evalLetRec (SPEC.md §v0.16.2): same validation and
 * placeholder-then-assign semantics; every evalOperand call site becomes
 * yield* evalOperandGen. Returns directly (no TCO), like evalLetRec.
 */
function* evalLetRecGen(expr, env) {
  // (letrec ((x 1) (y 2)) body…)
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
  const scope = new Environment(env);
  for (const b of bindings) {
    scope.define(b[0].name, false); // placeholder — set! finds the name from here on
  }
  for (const b of bindings) {
    scope.bindings.set(b[0].name, yield* evalOperandGen(b[1], scope)); // assign in place, in order
  }
  if (expr.length === 2) {
    return false; // empty body — matches let's empty-body behavior
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = yield* evalOperandGen(expr[i], scope);
  }
  return result; // LAST body value
}

/**
 * Fiber body generator (SPEC §v0.9.1): evaluates the fiber's body forms in
 * order through evalGen and returns the last value (empty body → false).
 * Creating the generator evaluates nothing (generators are lazy), so a fiber
 * starts in state 'new' with nothing evaluated.
 */
function* fiberBodyGen(forms, env) {
  let result = false;
  for (const form of forms) {
    result = yield* evalGen(form, env);
  }
  return result;
}
