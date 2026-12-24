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
 */
import { SxprError } from './errors.js';
import { Sym, Closure, format, Macro } from './ast.js';
import { Environment } from './env.js';
import { installGlobals, BUILTIN_TABLE, deepEqual } from './builtins.js';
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

const SPECIAL_FORMS = [
  'define',
  'lambda',
  'quote',
  'if',
  'set!',
  'let',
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
              return err.phase === 'user' ? err.message.slice(err.phase.length + 2) : err.message;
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
        default: {
          // 'when' / 'unless' — (when test body…) ≡ (cond (test body…)),
          // (unless test body…) ≡ (cond ((not test) body…))
          const name = form; // 'when' or 'unless'
          if (expr.length < 2) {
            throw new SxprError('eval', `${name} expects at least 1 argument, got ${expr.length - 1}`);
          }
          const test = evalOperand(expr[1], frame);
          const taken = name === 'when' ? test !== false : test === false;
          if (!taken || expr.length === 2) {
            return false;
          }
          for (let i = 2; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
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
      return operator; // (x) — a lone value wrapped in parens evaluates to itself
    }

    throw new SxprError('eval', `not a function: ${format(operator)}`);
  }
}

/** Public entry (SPEC §3.7): a thin wrapper over the shared tail-loop core. */
export function evaluate(exp, env) {
  return runLoop(exp, env);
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
