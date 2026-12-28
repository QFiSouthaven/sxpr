// src/ast.js
var Sym = class {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
  }
};
var Closure = class {
  /**
   * @param {string[]} params
   * @param {Value[]} body
   * @param {Environment} env
   */
  constructor(params, body, env) {
    this.params = params;
    this.body = body;
    this.env = env;
  }
};
var Macro = class {
  /** @param {string} name @param {string[]} params @param {Value[]} body @param {Environment} env */
  constructor(name, params, body, env) {
    this.name = name;
    this.params = params;
    this.body = body;
    this.env = env;
  }
};
var Fiber = class {
  /** @param {Value[]} forms @param {Environment} env @param {Generator} gen */
  constructor(forms, env, gen) {
    this.forms = forms;
    this.env = env;
    this.gen = gen;
    this.state = "new";
  }
};
var Watcher = class {
  /** @param {string} path @param {import('node:fs').FSWatcher} handle */
  constructor(path, handle) {
    this.path = path;
    this.handle = handle;
    this.closed = false;
    this.events = [];
  }
};
var HashMap = class {
  /** @param {Map<string, [Value, Value]>} map */
  constructor(map = /* @__PURE__ */ new Map()) {
    this.map = map;
  }
};
var Vector = class {
  /** @param {Value[]} items */
  constructor(items) {
    this.items = items;
  }
};
var Box = class {
  /** @param {Value} value @param {boolean} mutable */
  constructor(value, mutable = true) {
    this.value = value;
    this.mutable = mutable;
  }
};
var Bytes = class {
  /** @param {Uint8Array} data */
  constructor(data) {
    this.data = data;
  }
};
var Promise2 = class {
  /** @param {Closure|Function} thunk */
  constructor(thunk) {
    this.thunk = thunk;
    this.forced = false;
    this.value = VOID;
  }
};
var Keyword = class {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
  }
};
var Stream = class {
  /** @param {Value[]} items */
  constructor(items) {
    this.items = items;
  }
};
var Date = class {
  /** @param {number} year @param {number} month @param {number} day @param {number} hour @param {number} minute @param {number} second @param {number} weekDay @param {number} yearDay @param {number} zoneOffset */
  constructor(year, month, day, hour, minute, second, weekDay, yearDay, zoneOffset) {
    this.year = year;
    this.month = month;
    this.day = day;
    this.hour = hour;
    this.minute = minute;
    this.second = second;
    this.weekDay = weekDay;
    this.yearDay = yearDay;
    this.zoneOffset = zoneOffset;
  }
};
var Exn = class {
  /** @param {string} message */
  constructor(message) {
    this.message = message;
  }
};
var Values = class {
  /** @param {Value[]} values */
  constructor(values) {
    this.values = values;
  }
};
var Struct = class {
  /** @param {string} name @param {Value[]} fields */
  constructor(name, fields) {
    this.name = name;
    this.fields = fields;
  }
};
var Parameter = class {
  /** @param {Value} value */
  constructor(value) {
    this.value = value;
  }
};
var InputPort = class {
  constructor(content) {
    this.content = content;
    this.position = 0;
    this.closed = false;
  }
};
var Eof = class {
};
var EOF = new Eof();
var OutputPort = class {
  constructor() {
    this.content = "";
    this.closed = false;
  }
};
var Void = class {
};
var VOID = new Void();
function format(v) {
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "#t" : "#f";
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return `(${v.map(format).join(" ")})`;
  if (v instanceof Closure) return `#<closure (${v.params.join(" ")})>`;
  if (v instanceof Macro) return `#<macro ${v.name}>`;
  if (v instanceof Fiber) return `#<fiber ${v.state}>`;
  if (v instanceof Watcher) return `#<watcher ${v.path}>`;
  if (v instanceof HashMap) return `#<hashmap ${v.map.size}>`;
  if (v instanceof Vector) return `#(${v.items.map(format).join(" ")})`;
  if (v instanceof Box) return v.mutable ? `#<box ${format(v.value)}>` : `#<box-immutable ${format(v.value)}>`;
  if (v instanceof Bytes) return `#u(${v.data.join(" ")})`;
  if (v instanceof Promise2) return "#<promise>";
  if (v instanceof Keyword) return "#:" + v.name;
  if (v instanceof Stream) return v.items.length === 0 ? "#<stream>" : "#<stream " + v.items.map(format).join(" ") + ">";
  if (v instanceof Date) return "#<date " + String(v.year) + "-" + String(v.month).padStart(2, "0") + "-" + String(v.day).padStart(2, "0") + " " + String(v.hour).padStart(2, "0") + ":" + String(v.minute).padStart(2, "0") + ":" + String(v.second).padStart(2, "0") + ">";
  if (v instanceof Exn) return "#<exn " + format(v.message) + ">";
  if (v instanceof Values) return v.values.length === 0 ? "#<values>" : "#<values " + v.values.map(format).join(" ") + ">";
  if (v instanceof Struct) return v.fields.length === 0 ? "#<" + v.name + ">" : "#<" + v.name + " " + v.fields.map(format).join(" ") + ">";
  if (v instanceof Parameter) return "#<parameter " + format(v.value) + ">";
  if (v instanceof InputPort) return "#<input-port " + format(v.position) + " " + format(v.content.length) + ">";
  if (v instanceof Eof) return "#<eof>";
  if (v instanceof OutputPort) return "#<output-port " + format(v.content.length) + ">";
  if (v instanceof Void) return "#<void>";
  if (typeof v === "function") return "#<builtin>";
  return String(v);
}

// src/errors.js
var SxprError = class extends Error {
  constructor(phase, message, opts = {}) {
    const line = opts.line ?? null;
    const col = opts.col ?? null;
    let msg = `${phase}: ${message}`;
    if (line !== null && col !== null) {
      msg += ` (line ${line}, col ${col})`;
    } else if (line !== null) {
      msg += ` (line ${line})`;
    }
    super(msg);
    this.name = "SxprError";
    this.phase = phase;
    this.line = line;
    this.col = col;
    this.value = opts instanceof Exn ? opts : opts.value ?? void 0;
  }
};

// src/lexer.js
var TOKEN = { LPAREN: "lparen", RPAREN: "rparen", NUM: "num", STR: "str", SYM: "sym", BACKTICK: "backtick", COMMA: "comma" };
function tokenize(src) {
  const tokens = [];
  let pos = 0;
  let line = 1;
  let col = 1;
  while (pos < src.length) {
    const char = src[pos];
    if (/\s/.test(char)) {
      if (char === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      pos++;
      continue;
    }
    if (char === ";") {
      pos++;
      while (pos < src.length && src[pos] !== "\n") pos++;
      continue;
    }
    if (char === "(") {
      tokens.push({ type: TOKEN.LPAREN, value: "(", line, col });
      pos++;
      col++;
      continue;
    }
    if (char === ")") {
      tokens.push({ type: TOKEN.RPAREN, value: ")", line, col });
      pos++;
      col++;
      continue;
    }
    if (char === "`") {
      tokens.push({ type: TOKEN.BACKTICK, value: "`", line, col });
      pos++;
      col++;
      continue;
    }
    if (char === ",") {
      tokens.push({ type: TOKEN.COMMA, value: ",", line, col });
      pos++;
      col++;
      continue;
    }
    const numMatch = src.slice(pos).match(/^-?\d+(?:\.\d+)?/);
    if (numMatch) {
      tokens.push({ type: TOKEN.NUM, value: Number(numMatch[0]), line, col });
      pos += numMatch[0].length;
      col += numMatch[0].length;
      continue;
    }
    if (char === '"') {
      const startLine = line;
      const startCol = col;
      pos++;
      col++;
      let str = "";
      let closed = false;
      while (pos < src.length) {
        const c = src[pos];
        if (c === '"') {
          closed = true;
          pos++;
          col++;
          break;
        } else if (c === "\\") {
          pos++;
          col++;
          const next = src[pos];
          if (next === void 0) {
            throw new SxprError("lex", "unterminated string", { line: startLine, col: startCol });
          }
          if (next === "n") {
            str += "\n";
            pos++;
            col++;
          } else if (next === "t") {
            str += "	";
            pos++;
            col++;
          } else if (next === '"') {
            str += '"';
            pos++;
            col++;
          } else if (next === "\\") {
            str += "\\";
            pos++;
            col++;
          } else {
            throw new SxprError("lex", `invalid escape sequence \\${next}`, { line, col: col - 1 });
          }
        } else {
          str += c;
          pos++;
          col++;
        }
      }
      if (!closed) {
        throw new SxprError("lex", "unterminated string", { line: startLine, col: startCol });
      }
      tokens.push({ type: TOKEN.STR, value: str, line: startLine, col: startCol });
      continue;
    }
    const symStartCol = col;
    let sym = "";
    while (pos < src.length && !/[\s()"`,]/.test(src[pos])) {
      sym += src[pos];
      pos++;
      col++;
    }
    tokens.push({ type: TOKEN.SYM, value: sym, line, col: symStartCol });
  }
  return tokens;
}

// src/parser.js
function parse(tokens, pos) {
  if (pos >= tokens.length) {
    throw new SxprError("parse", "unexpected end of input");
  }
  const tok = tokens[pos];
  if (tok.type === "rparen") {
    throw new SxprError("parse", "unexpected )", { line: tok.line, col: tok.col });
  }
  if (tok.type === "lparen") {
    const list = [];
    let i = pos + 1;
    while (i < tokens.length && tokens[i].type !== "rparen") {
      const [value, next] = parse(tokens, i);
      list.push(value);
      i = next;
    }
    if (i >= tokens.length) {
      throw new SxprError("parse", "unbalanced parentheses", { line: tok.line, col: tok.col });
    }
    return [list, i + 1];
  }
  if (tok.type === "backtick") {
    const [datum, next] = parse(tokens, pos + 1);
    return [[new Sym("quasiquote"), datum], next];
  }
  if (tok.type === "comma") {
    const [expr, next] = parse(tokens, pos + 1);
    return [[new Sym("unquote"), expr], next];
  }
  if (tok.type === "num" || tok.type === "str") {
    return [tok.value, pos + 1];
  }
  if (tok.value === "#t") {
    return [true, pos + 1];
  }
  if (tok.value === "#f") {
    return [false, pos + 1];
  }
  return [new Sym(tok.value), pos + 1];
}
function parseAll(tokens) {
  const forms = [];
  let pos = 0;
  while (pos < tokens.length) {
    const [value, next] = parse(tokens, pos);
    forms.push(value);
    pos = next;
  }
  return forms;
}

// src/env.js
var Environment = class {
  constructor(parent = null) {
    this.parent = parent;
    this.bindings = /* @__PURE__ */ new Map();
  }
  define(name, value) {
    this.bindings.set(name, value);
  }
  get(name) {
    if (this.bindings.has(name)) {
      return this.bindings.get(name);
    }
    if (this.parent) {
      return this.parent.get(name);
    }
    throw new SxprError("eval", `unbound symbol: ${name}`);
  }
};

// web/fs-shim.js
var files = new Map(Object.entries({ "examples/closure.sxpr": `; closure.sxpr \u2014 lambda, closure capture, multi-expression bodies, higher-order calls (SPEC \xA73.6, \xA73.7)
; Exercises: immediate application of a lambda, closure capture via chained
; Environment (the call frame's parent is the captured env), a multi-expression
; body (implicit begin \u2014 last value returned), and a string literal with an escape.
;
; expected stdout:
; 25
; 5
; hi	there
; 7

(display ((lambda (x) (* x x)) 5))   ; 25 \u2014 apply a lambda without naming it
(define f (lambda (x) (lambda (y) (+ x y))))
(display ((f 2) 3))                  ; 5  \u2014 (f 2) captures x=2; the inner frame sees it via the chain
(define (add a b)                    ; multi-expression body:
  (display "hi\\tthere")              ;   side effect prints first (tab escape, \xA73.3)
  (+ a b))
(display (add 3 4))                  ; 7  \u2014 body's display runs, then the last value 7 is displayed
`, "examples/data.sxpr": "; data.sxpr \u2014 code-as-data: quote, car/cdr/cons, list, null?, str (SPEC \xA73.1, \xA73.5, \xA73.9, \xA73.10)\n; Exercises: quote returning code as an unconverted value, list destructuring,\n; cons with a list tail, the variadic list constructor, null?, and str formatting.\n;\n; expected stdout:\n; (1 2 3)\n; 1\n; (2 3)\n; (0 1 2 3)\n; (4 5 6)\n; #f\n; (1 2)\n; ()\n; #t\n\n(display (quote (1 2 3)))            ; (1 2 3)     \u2014 the quoted list IS the value (homoiconic)\n(display (car (quote (1 2 3))))      ; 1\n(display (cdr (quote (1 2 3))))      ; (2 3)       \u2014 rest as a list\n(display (cons 0 (quote (1 2 3))))   ; (0 1 2 3)   \u2014 cons requires a list tail (no dotted pairs)\n(display (list 4 5 6))               ; (4 5 6)     \u2014 variadic list constructor\n(display (null? (quote (1))))        ; #f          \u2014 null? is true only for []\n(display (str (quote (1 2))))        ; (1 2)       \u2014 str returns format(v) as a string value\n(display (quote ()))                 ; ()          \u2014 the empty list formats as ()\n(display (null? (quote ())))         ; #t\n", "examples/fib.sxpr": "; fib.sxpr \u2014 recursion demo\n(define (fib n)\n  (if (< n 2)\n      n\n      (+ (fib (- n 1)) (fib (- n 2)))))\n\n(display (fib 15))                         ; 610", "examples/numbers.sxpr": '; numbers.sxpr \u2014 variadic/unary arithmetic, comparison, truthiness (SPEC \xA73.2, \xA73.4)\n; Exercises: variadic +, fractional division, unary - and /, = and <,\n; the "only #f is falsy" rule, and the CLI echo rule for bare non-define/display forms (\xA75).\n;\n; expected stdout \u2014 the CLI echoes per-form in source order (the v0.3 echo\n; implementation in bin/sxpr.js): bare forms echo their value, display lines\n; print their argument:\n; 6\n; 2.5\n; -10\n; 0.125\n; #t\n; #f\n; yes\n; #f\n\n(+ 1 2 3)                      ; 6   \u2014 variadic fold, echoed (bare form, not define/display)\n(/ 10 4)                       ; 2.5 \u2014 IEEE-754 double via JS Number\n(- 10)                         ; -10 \u2014 unary negate\n(/ 8)                          ; 0.125 \u2014 reciprocal\n(display (= 3 3))              ; #t  \u2014 = is strict equality on numbers\n(display (< 2 1))              ; #f\n(display (if 0 "yes" "no"))    ; yes \u2014 0 is truthy; only #f is falsy (\xA73.4)\n(display (not 0))              ; #f  \u2014 not returns args[0] !== false\n', "examples/square.sxpr": '; square.sxpr \u2014 Sxpr MVP demo\n(define (square x) (* x x))\n(define (hyp a b) (+ (square a) (square b)))\n\n(display (square 7))                       ; 49\n(display (hyp 3 4))                        ; 25\n(display (if (> (square 5) 20) "yes" "no"))  ; yes\n(display (car (quote (8 9 10))))           ; 8 \u2014 code-as-data: the quoted list is a value\n', "examples/v02.sxpr": '; v02.sxpr \u2014 v0.2 feature tour (SPEC.md \xA7v0.2)\n; Run: node bin/sxpr.js examples/v02.sxpr\n; Pinned expected stdout \u2014 exactly the 26 lines after this comment block:\n; 0\n; 1\n; 1\n; 5\n; 5\n; 3\n; 10\n; big\n; fallback\n; yes\n; ()\n; 5\n; foobar\n;\n; e\n; ell\n; lo\n; MIXED\n; mixed\n; 3\n; b\n; (3 2 1)\n; (1 4 9)\n; (3 4)\n; 10\n; 3\n\n; --- TCO ------------------------------------------------------------------\n(define (down n) (if (= n 0) 0 (down (- n 1))))\n(display (down 20000))\n\n; --- set! -----------------------------------------------------------------\n(define counter 0)\n(display (set! counter (+ counter 1)))\n(display counter)\n(define acc 0)\n(define (add n) (set! acc (+ acc n)))\n(display (add 5))\n(display acc)\n\n; --- let (parallel semantics) ---------------------------------------------\n(define outer 10)\n(display (let ((x 1) (y 2)) (+ x y)))\n(display (let ((outer 20) (y outer)) y))\n\n; --- cond / when / unless ---------------------------------------------------\n(display (cond ((> 3 2) "big") (else "small")))\n(display (cond (#f 1) (else "fallback")))\n(display (when (> 3 2) "yes"))\n(display (unless (> 3 2) "no"))\n\n; --- string stdlib ----------------------------------------------------------\n(display (strlen "hello"))\n(display (str-append "foo" "bar"))\n(display (str-append))\n(display (str-ref "hello" 1))\n(display (str-substr "hello" 1 4))\n(display (str-substr "hello" 3 99))\n(display (str-upcase "MiXeD"))\n(display (str-downcase "MiXeD"))\n\n; --- list stdlib ------------------------------------------------------------\n(display (length (quote (a b c))))\n(display (list-ref (quote (a b c)) 1))\n(display (reverse (quote (1 2 3))))\n(display (map (lambda (x) (* x x)) (quote (1 2 3))))\n(display (filter (lambda (x) (> x 2)) (quote (1 2 3 4))))\n(display (fold + 0 (quote (1 2 3 4))))\n\n; --- begin ------------------------------------------------------------------\n(display (begin 1 2 3))\n', "examples/v03.sxpr": '; v03.sxpr \u2014 v0.3 feature tour (SPEC.md \xA7v0.3)\n; Run: node bin/sxpr.js examples/v03.sxpr\n; Pinned expected stdout \u2014 exactly the 16 lines after this comment block:\n; 1\n; 3\n; 7\n; 1\n; -1\n; 5\n; 5\n; #<macro twice>\n; 42\n; #<macro inc>\n; #<macro inc2>\n; 7\n; hello sxpr\n; hello sxpr\n; #t\n; #f\n\n; --- numeric stdlib ---------------------------------------------------------\n(display (min 3 1 2))\n(display (max 3 1 2))\n(display (min 7))\n(display (mod 7 2))\n(display (mod -7 2))\n(display (abs -5))\n(display (abs 5))\n\n; --- macros -------------------------------------------------------------------\n(macro twice (x) (list (quote +) x x))\n(display (twice 21))\n(macro inc (x) (list (quote +) x 1))\n(macro inc2 (x) (list (quote inc) (list (quote inc) x)))\n(display (inc2 5))\n\n; --- file I/O -------------------------------------------------------------------\n(display (write-file "v03-out.tmp" "hello sxpr"))\n(display (read-file "v03-out.tmp"))\n(display (file-exists? "v03-out.tmp"))\n(display (file-exists? "no-such-file.sxpr"))\n', "examples/v04.sxpr": '; v04.sxpr \u2014 v0.4 feature tour (SPEC.md \xA7v0.4)\n; Run: node bin/sxpr.js examples/v04.sxpr\n; Pinned expected stdout \u2014 exactly the 17 lines after this comment block:\n; (1 2 3)\n; x\n; (+ 1 7)\n; (a (b 7) c)\n; (a (quasiquote (b 7)))\n; #<macro twice>\n; 42\n; 4\n; 10\n; 10\n; 3\n; 3\n; #f\n; 42\n; -7\n; 3\n; 42\n\n; --- syntax quote / unquote --------------------------------------------------\n(display `(1 2 3))\n(define x 7)\n(display `x)\n(display `(+ 1 ,x))\n(display `(a (b ,x) c))\n(display `(a `(b ,x)))\n\n; --- macro + quasiquote flagship ---------------------------------------------\n(macro twice (x) `(* 2 ,x))\n(display (twice 21))\n\n; --- for -----------------------------------------------------------------------\n(display (for (i 0 5) i))\n(define total 0)\n(display (for (i 1 5) (set! total (+ total i))))\n(display total)\n\n; --- while ---------------------------------------------------------------------\n(define n 0)\n(display (while (< n 3) (set! n (+ n 1))))\n(display n)\n(display (while #f 1))\n\n; --- parse-int -------------------------------------------------------------------\n(display (parse-int "42"))\n(display (parse-int "-7"))\n(display (parse-int "+3"))\n(display (parse-int (str 42)))\n', "examples/v05.sxpr": '; v05.sxpr \u2014 v0.5 feature tour (SPEC.md \xA7v0.5)\n; Run: node bin/sxpr.js examples/v05.sxpr\n; Pinned expected stdout \u2014 exactly the 14 lines after this comment block:\n; 3\n; 24\n; (1 2 3)\n; 81\n; 42\n; (1 2 3)\n; ((0 z) (1 a) (1 b))\n; ()\n; 3\n; boom\n; builtin: parse-int: invalid integer: 1.5\n; eval: unbound symbol: bogus\n; 5\n; negative\n\n; --- apply -------------------------------------------------------------------\n(display (apply + (list 1 2)))\n(display (apply * (list 2 3 4)))\n(display (apply (lambda (a b) (cons a b)) (list 1 (quote (2 3)))))\n(define (square x) (* x x))\n(display (apply square (list 9)))\n(display (apply (lambda () 42) (list)))\n\n; --- sort ----------------------------------------------------------------------\n(display (sort (list 3 1 2) <))\n(display (sort (list (list 1 "a") (list 1 "b") (list 0 "z")) (lambda (a b) (< (car a) (car b)))))\n(display (sort (list) <))\n\n; --- error / try -----------------------------------------------------------------\n(display (try (+ 1 2)))\n(display (try (error "boom")))\n(display (try (parse-int "1.5")))\n(display (try (bogus 1)))\n(define (guarded x) (try (if (> x 0) (str x) (error "negative"))))\n(display (guarded 5))\n(display (guarded -1))\n', "examples/v06.sxpr": '; v06.sxpr \u2014 v0.6 feature tour (SPEC.md \xA7v0.6)\n; Run: node bin/sxpr.js examples/v06.sxpr\n; Pinned expected stdout \u2014 exactly the 13 lines after this comment block:\n; 3\n; 12\n; 42\n; 7\n; 5\n; (2 b)\n; #f\n; (y 2)\n; #t\n; #t\n; #t\n; #t\n; #f\n\n; --- eval -------------------------------------------------------------------\n(define zz 7)\n(display (eval "(+ 1 2)"))\n(display (eval "(+ 1 2) (* 3 4)"))\n(display (eval (quote (* 6 7))))\n(display (eval "zz"))\n(display (eval 5))\n\n; --- assoc --------------------------------------------------------------------\n(define nums (list (list 1 "a") (list 2 "b")))\n(display (assoc 2 nums))\n(display (assoc 9 nums))\n(display (assoc "y" (list (list "x" 1) (list "y" 2))))\n\n; --- string comparisons ---------------------------------------------------------\n(display (string=? "abc" "abc"))\n(display (string<? "Z" "a"))\n(display (string>? "a" "Z"))\n(display (string<=? "" "a"))\n(display (string>=? "a" "ab"))\n', "examples/v07-lib.sxpr": "; v07-lib.sxpr \u2014 library module imported by examples/v07.sxpr (SPEC.md \xA7v0.7.5)\n(define (double x) (* 2 x))\n(define (square x) (* x x))\n", "examples/v07.sxpr": '; v07.sxpr \u2014 v0.7 feature tour (SPEC.md \xA7v0.7)\n; Run: node bin/sxpr.js examples/v07.sxpr\n; Pinned expected stdout \u2014 exactly the 9 lines after this comment block:\n; examples/v07-lib.sxpr\n; 42\n; 81\n; answer\n; b\n; #f\n; fallback\n; g1\n; x2\n\n; --- import -------------------------------------------------------------------\n(display (import "examples/v07-lib.sxpr"))\n(display (double 21))\n(display (square 9))\n\n; --- case -----------------------------------------------------------------------\n(display (case 42 ((1 "one") (42 "answer") (else "other"))))\n(display (case "hi" (("yo" "a") ("hi" "b") (else "c"))))\n(display (case 99 ((1 "one") (2 "two"))))\n(display (case 7 ((5 "five") (else "fallback"))))\n\n; --- gensym -----------------------------------------------------------------------\n(display (gensym))\n(display (gensym "x"))\n', "examples/v08.sxpr": '; v08.sxpr \u2014 v0.8 feature tour (SPEC.md \xA7v0.8)\n; Run: node bin/sxpr.js examples/v08.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 42\n; -7\n; foo\n; (9 2)\n; ((9 2) (9 2))\n; (1 4)\n; 3\n; 16\n\n; --- conversions -----------------------------------------------------------\n(display (number->string 42))\n(display (number->string -7))\n(display (string->symbol "foo"))\n\n; --- destructive mutation ----------------------------------------------------\n(define b (list 1 2))\n(define a (list b b))\n(display (set-car! b 9))\n(display a)\n(define x (list 1 2 3))\n(display (set-cdr! x (list 4)))\n\n; --- do ----------------------------------------------------------------------\n(display (do ((i 0 (+ i 1))) ((= i 3) i)))\n(display (do ((i 0 (+ i 1)) (j 10 (+ j 2))) ((= i 3) j)))\n', "examples/v09.sxpr": '; v09.sxpr \u2014 v0.9 feature tour (SPEC.md \xA7v0.9)\n; Run: node bin/sxpr.js examples/v09.sxpr\n; Pinned expected stdout \u2014 exactly the 9 lines after this comment block:\n; #<fiber new>\n; 1\n; 2\n; 42\n; (f fiber)\n; yes\n; #<watcher examples>\n; #<watcher examples>\n; 8\n\n; --- fibers -------------------------------------------------------------------\n(define f (fiber (yield 1) (yield 2) 42))\n(display f)\n(display (resume f))\n(display (resume f))\n(display (resume f))\n\n; --- heap utilities -------------------------------------------------------------\n(display (assoc (quote f) (heap-dump)))\n(display (if (> (mem-usage) 0) "yes" "no"))\n\n; --- filesystem watcher -----------------------------------------------------------\n(define w (watch-dir "examples"))\n(display w)\n(watch-close w)\n\n; --- nested fiber -----------------------------------------------------------------\n(display (resume (fiber (resume (fiber 7)) (yield 8) 9)))\n', "examples/v10.sxpr": '; v10.sxpr \u2014 v0.10 feature tour (SPEC.md \xA7v0.10)\n; Run: node bin/sxpr.js examples/v10.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block:\n; #<hashmap 0>\n; #<hashmap 1>\n; #<hashmap 2>\n; 1\n; ((a 1) (b 2))\n; a\n; b\n; c\n;\n; x\n;\n;\n\n; --- hash maps -----------------------------------------------------------\n(display (hash))\n(define h (hash))\n(display (hash-set! h "a" 1))\n(display (hash-set! h (quote b) 2))\n(display (hash-ref h "a"))\n(display (hash->list h))\n\n; --- for-each + with-output-to-string -------------------------------------\n(display (with-output-to-string (for-each display (list "a" "b" "c"))))\n\n; --- nested with-output-to-string -------------------------------------------\n(display (with-output-to-string (display (with-output-to-string (display "x")))))\n', "examples/v11.sxpr": '; v11.sxpr \u2014 v0.11 feature tour (SPEC.md \xA7v0.11)\n; Run: node bin/sxpr.js examples/v11.sxpr\n; Pinned expected stdout \u2014 exactly the 17 lines after this comment block:\n; #t\n; #f\n; #f\n; #(1 2 3)\n; 2\n; #(9 2 3)\n; 3\n; (9 2 3)\n; #(a b)\n; #t\n; #f\n; #<builtin>\n; 1\n; boom\n; boom\n; #<builtin>\n; 0\n\n; --- equal? ---------------------------------------------------------------\n(display (equal? (quote (1 2)) (quote (1 2))))\n(display (equal? (quote (1 2)) (quote (1 3))))\n(display (equal? (vector 1 2) (quote (1 2))))\n\n; --- vectors ------------------------------------------------------------------\n(display (vector 1 2 3))\n(define v (vector 1 2 3))\n(display (vector-ref v 1))\n(display (vector-set! v 0 9))\n(display (vector-length v))\n(display (vector->list v))\n(display (list->vector (quote (a b))))\n(display (vector? v))\n(display (vector? (quote ())))\n\n; --- error-handler stack ------------------------------------------------------\n(display (handler-push! display))\n(display (handler-count))\n(display (try (error "boom")))\n(display (handler-pop!))\n(display (handler-count))\n', "examples/v12.sxpr": '; v12.sxpr \u2014 v0.12 feature tour (SPEC.md \xA7v0.12)\n; Run: node bin/sxpr.js examples/v12.sxpr\n; Pinned expected stdout \u2014 exactly the 32 lines after this comment block:\n; 3\n; 4\n; 4\n; 3\n; 1024\n; #t\n; #t\n; #t\n; #f\n; #t\n; (1 2 3 4)\n; ()\n; (1 2)\n; (2 3)\n; (0 1 2 3)\n; (1 2 3)\n; (5 4 3 2 1)\n; ((a 1) (b 2))\n; #t\n; #f\n; 3\n; number\n; string\n; boolean\n; boolean\n; symbol\n; list\n; list\n; vector\n; builtin\n; closure\n; hashmap\n\n(display (floor 3.7))\n(display (ceil 3.2))\n(display (round 3.5))\n(display (sqrt 9))\n(display (expt 2 10))\n(display (even? 4))\n(display (odd? 7))\n(display (zero? 0))\n(display (positive? -3))\n(display (negative? -3))\n(display (append (quote (1 2)) (quote (3 4))))\n(display (append))\n(display (take (quote (1 2)) 2))\n(display (drop (quote (1 2 3)) 1))\n(display (range 4))\n(display (range 1 4))\n(display (range 5 0 -1))\n(display (zip (quote (a b)) (quote (1 2 3))))\n(display (member? (quote (1 2)) 2))\n(display (member? (quote (1 2)) 5))\n(display (last (quote (1 2 3))))\n(display (type-of 1))\n(display (type-of "a"))\n(display (type-of #t))\n(display (type-of #f))\n(display (type-of (quote a)))\n(display (type-of (quote (1))))\n(display (type-of (quote ())))\n(display (type-of (vector 1)))\n(display (type-of car))\n(define f (lambda (x) x))\n(display (type-of f))\n(display (type-of (hash)))\n', "examples/v13.sxpr": '; v13.sxpr \u2014 v0.13 feature tour (SPEC.md \xA7v0.13)\n; Run: node bin/sxpr.js examples/v13.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block:\n; cba\n; hi\n; (a b c)\n; a-b-c\n;\n; 2\n; -1\n; a+b+c\n; foo\n; 3.14\n; 1000\n; 42\n\n(display (string-reverse "abc"))\n(display (string-trim "  hi  "))\n(display (string-split "a,b,c" ","))\n(display (string-join (quote (a b c)) "-"))\n(display (string-join (quote ()) "-"))\n(display (string-indexof "hello" "ll"))\n(display (string-indexof "hello" "z"))\n(display (string-replace "a-b-c" "-" "+"))\n(display (symbol->string (quote foo)))\n(display (string->number "3.14"))\n(display (string->number "1e3"))\n(display (string->number (number->string 42)))\n', "examples/v14.sxpr": '; v14.sxpr \u2014 v0.14 feature tour (SPEC.md \xA7v0.14)\n; Run: node bin/sxpr.js examples/v14.sxpr\n; Pinned expected stdout \u2014 exactly the 20 lines after this comment block:\n; #t\n; #f\n; #t\n; #t\n; #t\n; #t\n; #f\n; #f\n; #t\n; #t\n; #t\n; #t\n; #f\n; #t\n; #t\n; #f\n; 3\n; #f\n; 2\n; 0\n\n(display (number? 1))\n(display (number? "a"))\n(display (string? "a"))\n(display (boolean? #t))\n(display (symbol? (quote a)))\n(display (list? (quote (1))))\n(display (list? (vector 1)))\n(display (closure? car))\n(display (procedure? car))\n(define f (lambda (x) x))\n(display (closure? f))\n(display (procedure? f))\n(display (hash? (hash)))\n(display (exists? (lambda (x) (> x 3)) (quote (1 2 3))))\n(display (exists? (lambda (x) (> x 3)) (quote (1 4))))\n(display (all? (lambda (x) (> x 0)) (quote (1 2 3))))\n(display (all? (lambda (x) (> x 0)) (quote (1 -1))))\n(display (find (lambda (x) (> x 2)) (quote (1 2 3 4))))\n(display (find (lambda (x) (> x 9)) (quote (1 2))))\n(display (count (lambda (x) (> x 1)) (quote (1 2 3))))\n(display (count (lambda (x) (> x 9)) (quote ())))\n', "examples/v15.sxpr": '; v15.sxpr \u2014 v0.15 feature tour (SPEC.md \xA7v0.15)\n; Run: node bin/sxpr.js examples/v15.sxpr\n; Pinned expected stdout \u2014 exactly the 17 lines after this comment block:\n; 42\n; "a"\n; true\n; false\n; "a"\n; [1,2,"a"]\n; [1,2]\n; []\n; {"k":1}\n; 42\n; a\n; (1 2 (3))\n; ()\n; hashmap\n; 1\n; (1 9 3)\n; (1 9 3)\n\n(display (to-json 42))\n(display (to-json "a"))\n(display (to-json #t))\n(display (to-json #f))\n(display (to-json (quote a)))\n(display (to-json (quote (1 2 "a"))))\n(display (to-json (vector 1 2)))\n(display (to-json (quote ())))\n(define h (hash))\n(display (to-json (hash-set! h "k" 1)))\n(display (from-json "42"))\n(display (from-json "\\"a\\""))\n(display (from-json "[1,2,[3]]"))\n(display (from-json "null"))\n(define p (from-json "{\\"a\\":1}"))\n(display (type-of p))\n(display (hash-ref p "a"))\n(define l (quote (1 2 3)))\n(display (list-set! l 1 9))\n(display (list-copy l))\n', "examples/v16.sxpr": '; v16.sxpr \u2014 v0.16 feature tour (SPEC.md \xA7v0.16)\n; Run: node bin/sxpr.js examples/v16.sxpr\n; Pinned expected stdout \u2014 exactly the 17 lines after this comment block:\n; 2\n; 2\n; 5\n; 2\n; 1\n; 120\n; #t\n; 3\n; #<hashmap 1>\n; #<hashmap 2>\n; (a b)\n; (1 2)\n; #<hashmap 2>\n; (11 2)\n; #<hashmap 1>\n; (b)\n; (b)\n\n(display (let* ((x 1) (y (+ x 1))) y))\n(display (let* ((a 1) (a 2)) a))\n(display (let* () 5))\n(define z 1)\n(display (let* ((z 2)) z))\n(display z)\n(display (letrec ((fact (lambda (n) (if (= n 0) 1 (* n (fact (- n 1))))))) (fact 5)))\n(display (letrec ((e (lambda (n) (if (= n 0) #t (o (- n 1))))) (o (lambda (n) (if (= n 0) #f (e (- n 1)))))) (e 6)))\n(display (letrec ((x 1) (y 2)) (+ x y)))\n(define h (hash))\n(display (hash-set! h "a" 1))\n(display (hash-set! h "b" 2))\n(display (hash-keys h))\n(display (hash-values h))\n(display (hash-update! h "a" (lambda (v) (+ v 10))))\n(display (hash-values h))\n(display (hash-remove! h "a"))\n(display (hash-keys h))\n(define h2 (hash-copy h))\n(display (hash-keys h2))\n', "examples/v17.sxpr": '; v17.sxpr \u2014 v0.17 feature tour (SPEC.md \xA7v0.17)\n; Run: node bin/sxpr.js examples/v17.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block:\n; #t\n; #t\n; #t\n; #t\n; #f\n; (b c)\n; #f\n; (b 2)\n; #f\n; 2\n; 5\n; 7\n\n(display (eq? 1 1))\n(display (eq? "a" "a"))\n(display (eq? (quote a) (quote a)))\n(define l (quote (1 2)))\n(display (eq? l l))\n(display (eq? (quote (1 2)) (quote (1 2))))\n(display (member (quote b) (quote (a b c))))\n(display (member (quote z) (quote (a b c))))\n(display (assq (quote b) (quote ((a 1) (b 2)))))\n(display (assq (quote z) (quote ((a 1) (b 2)))))\n(define f (compose car cdr))\n(display (f (quote (1 2 3))))\n(display (identity 5))\n(display ((const 7) 1 2 3))\n', "examples/v18.sxpr": '; v18.sxpr \u2014 v0.18 feature tour (SPEC.md \xA7v0.18)\n; Run: node bin/sxpr.js examples/v18.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (a bb ccc)\n; (1 2 3)\n; ((odd (1 3 5)) (even (2 4 6)))\n; ()\n; (9 2)\n; (1 2)\n; 7\n; (1 2 3)\n\n(display (sort-by (lambda (s) (strlen s)) (quote ("bb" "a" "ccc"))))\n(display (sort-by identity (quote (3 1 2))))\n(display (group-by (lambda (x) (if (even? x) (quote even) (quote odd))) (quote (1 2 3 4 5 6))))\n(display (group-by identity (quote ())))\n(define l (quote ((1 2) (3))))\n(define c (deep-copy l))\n(display (list-set! (car c) 0 9))\n(display (car l))\n(define add2 (curry + 2))\n(display (add2 5))\n(display ((curry list 1 2) 3))\n', "examples/v19.sxpr": '; v19.sxpr \u2014 v0.19 feature tour (SPEC.md \xA7v0.19)\n; Run: node bin/sxpr.js examples/v19.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; HELLO W4RLD\n; hello w4rld\n; 42\n; -3.5\n; 7\n; ()\n; not-big\n; 3\n\n(display (string-upcase (quote "HeLLo W4rld")))\n(display (string-downcase (quote "HeLLo W4rld")))\n(display (number->string 42))\n(display (number->string -3.5))\n(define x 5)\n(display (when (> x 3) (quote big) 7))\n(display (when (< x 3) (quote small)))\n(display (unless (> x 10) (quote not-big)))\n(display (unless (> x 10) 1 2 3))\n', "examples/v20.sxpr": '; v20.sxpr \u2014 v0.20 feature tour (SPEC.md \xA7v0.20)\n; Run: node bin/sxpr.js examples/v20.sxpr\n; Pinned expected stdout \u2014 exactly the 9 lines after this comment block:\n; 6\n; 9\n; (a b)\n; foobar\n; 6\n; 6\n; 5\n; 12\n; 0\n\n(display (apply + (quote (1 2 3))))\n(display (apply max (quote (4 9 2))))\n(display (apply list (quote (a b))))\n(display (apply str-append (quote ("foo" "bar"))))\n(display (gcd 12 18))\n(display (gcd -12 18))\n(display (gcd 0 5))\n(display (lcm 4 6))\n(display (lcm 0 5))\n', "examples/v21.sxpr": "; v21.sxpr \u2014 v0.21 feature tour (SPEC.md \xA7v0.21)\n; Run: node bin/sxpr.js examples/v21.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (2 3)\n; (b c)\n; (1 2 3)\n; (a b (1) c)\n; #(9 2 3)\n; #(9 2 3)\n; #(1 2 3)\n; #(0 0 0)\n\n(display (remove 1 (quote (1 2 1 3))))\n(display (remove (quote a) (quote (a b c))))\n(display (dedupe (quote (1 2 1 3 2))))\n(display (dedupe (quote (a b a (1) (1) c))))\n(define v (vector 1 2 3))\n(define c (vector-copy v))\n(vector-set! c 0 9)\n(display c)\n(display v)\n(display (vector-fill! c 0))\n", "examples/v22.sxpr": "; v22.sxpr \u2014 v0.22 feature tour (SPEC.md \xA7v0.22)\n; Run: node bin/sxpr.js examples/v22.sxpr\n; Pinned expected stdout \u2014 exactly the 7 lines after this comment block:\n; (1 2 3 4 5)\n; ()\n; (a)\n; ((2 4 6) (1 3 5))\n; ((3 5) (1 2))\n; (a a a)\n; ()\n\n(display (flatten (quote (1 (2 (3 4)) 5))))\n(display (flatten (quote ())))\n(display (flatten (quote (a))))\n(display (partition even? (quote (1 2 3 4 5 6))))\n(display (partition (lambda (x) (> x 2)) (quote (1 3 2 5))))\n(define r (replicate 3 (quote a)))\n(display r)\n(display (replicate 0 5))\n", "examples/v23.sxpr": '; v23.sxpr \u2014 v0.23 feature tour (SPEC.md \xA7v0.23)\n; Run: node bin/sxpr.js examples/v23.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; ababab\n; ff\n; 10\n; 0\n; 255\n; 16\n; haha\n;\n\n(display (str-repeat "ab" 3))\n(display (number->hex 255))\n(display (number->hex 16))\n(display (number->hex 0))\n(display (hex->number "ff"))\n(display (hex->number "10"))\n(define s (str-repeat "ha" 2))\n(display s)\n(display (str-repeat "x" 0))\n', "examples/v24.sxpr": '; v24.sxpr \u2014 v0.24 feature tour (SPEC.md \xA7v0.24)\n; Run: node bin/sxpr.js examples/v24.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 101\n; 5\n; 10\n; 8\n; 0\n; 377\n; 11111111\n; 42\n\n(display (number->binary 5))\n(display (binary->number "101"))\n(display (number->octal 8))\n(display (octal->number "10"))\n(display (number->binary 0))\n(display (number->octal 255))\n(define b (number->binary 255))\n(display b)\n(display (binary->number (number->binary 42)))\n', "examples/v25.sxpr": '; v25.sxpr \u2014 v0.25 feature tour (SPEC.md \xA7v0.25)\n; Run: node bin/sxpr.js examples/v25.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; #t\n; #f\n; #f\n; (a b)\n; ()\n; ab   \n; ab-*-*-\n; x000\n\n(display (pair? (quote (1 2))))\n(display (pair? (quote ())))\n(display (pair? 5))\n(display (butlast (quote (a b c))))\n(display (butlast (quote ())))\n(display (string-pad "ab" 5))\n(display (string-pad "ab" 7 "-*"))\n(define s (string-pad "x" 4 "0"))\n(display s)\n', "examples/v26.sxpr": '; v26.sxpr \u2014 v0.26 feature tour (SPEC.md \xA7v0.26)\n; Run: node bin/sxpr.js examples/v26.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (c d)\n; (a b)\n; (a b)\n; ()\n; 5\n; -1\n; (3 4 5)\n; 1\n\n(display (take-right (quote (a b c d)) 2))\n(display (take-right (quote (a b)) 5))\n(display (drop-right (quote (a b c d)) 2))\n(display (drop-right (quote (a b)) 5))\n(display (string-lastindexof "ababab" "b"))\n(display (string-lastindexof "abc" "z"))\n(define t (take-right (quote (1 2 3 4 5)) 3))\n(display t)\n(display (string-lastindexof "aaa" "aa"))', "examples/v27.sxpr": '; v27.sxpr \u2014 v0.27 feature tour (SPEC.md \xA7v0.27)\n; Run: node bin/sxpr.js examples/v27.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; #t\n; #f\n; #t\n; #f\n; #t\n; #t\n; -1\n; #t\n\n(display (string-starts-with? "hello" "he"))\n(display (string-starts-with? "hello" "el"))\n(display (string-ends-with? "hello" "lo"))\n(display (string-ends-with? "hello" "ol"))\n(display (string-starts-with? "hello" ""))\n(display (string-ends-with? "" ""))\n(display (truncate -1.5))\n(define h (string-starts-with? "hi" "h"))\n(display h)\n', "examples/v28.sxpr": '; v28.sxpr \u2014 v0.28 feature tour (SPEC.md \xA7v0.28)\n; Run: node bin/sxpr.js examples/v28.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (a b c)\n; ()\n; abc\n;\n; #t\n; #f\n; (h i)\n; sxpr\n\n(display (string->list "abc"))\n(display (string->list ""))\n(display (list->string (quote (a b c))))\n(display (list->string (quote ())))\n(display (string-empty? ""))\n(display (string-empty? "x"))\n(define l (string->list "hi"))\n(display l)\n(display (list->string (string->list "sxpr")))\n', "examples/v29.sxpr": "; v29.sxpr \u2014 v0.29 feature tour (SPEC.md \xA7v0.29)\n; Run: node bin/sxpr.js examples/v29.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (c d)\n; ()\n; ()\n; (2 3)\n; #t\n; #f\n; #f\n; #t\n\n(display (list-tail (quote (a b c d)) 2))\n(display (list-tail (quote (a b)) 5))\n(display (list-tail (quote (a b c)) 3))\n(display (list-tail (quote (1 2 3)) 1))\n(display (vector-empty? (vector)))\n(display (vector-empty? (vector 1 2)))\n(display (vector-empty? (vector (quote ()))))\n(display (hash-empty? (hash)))\n(define v (vector 1 2 3))", "examples/v30.sxpr": '; v30.sxpr \u2014 v0.30 feature tour (SPEC.md \xA7v0.30)\n; Run: node bin/sxpr.js examples/v30.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (1 2)\n; ()\n; ()\n; (a 3)\n; (a b)\n; 3\n; 2\n; 0\n\n(display (take-while number? (quote (1 2 a 3))))\n(display (take-while number? (quote (a b))))\n(display (take-while number? (quote ())))\n(display (drop-while number? (quote (1 2 a 3))))\n(display (drop-while number? (quote (a b))))\n(display (string-count "banana" "a"))\n(display (string-count "banana" "na"))\n(display (string-count "abc" "z"))\n(define nums (quote (1 2 3)))\n', "examples/v31.sxpr": "; v31.sxpr \u2014 v0.31 feature tour (SPEC.md \xA7v0.31)\n; Run: node bin/sxpr.js examples/v31.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (1 2 3 4)\n; (a b)\n; (a)\n; (2 3)\n; ()\n; (1)\n; ()\n; (1 2)\n\n(display (union (quote (1 2 2 3)) (quote (2 3 4))))\n(display (union (quote ()) (quote (a b))))\n(display (union (quote (a a a)) (quote ())))\n(display (intersection (quote (1 2 2 3)) (quote (2 3 4))))\n(display (intersection (quote (1 2)) (quote (3 4))))\n(display (difference (quote (1 2 2 3)) (quote (2 3 4))))\n(display (difference (quote (a b)) (quote (a b))))\n(display (union (quote (1 2)) (quote (1 2))))\n(define s (quote (1 2 3)))", "examples/v32.sxpr": '; v32.sxpr \u2014 v0.32 feature tour (SPEC.md \xA7v0.32)\n; Run: node bin/sxpr.js examples/v32.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (b c b)\n; #f\n; #f\n; 1\n; 0\n; #f\n; 1\n; 0\n\n(display (memq (quote b) (quote (a b c b))))\n(display (memq (quote z) (quote (a b c))))\n(display (memq "a" (quote (a b))))\n(display (list-index number? (quote (a 1 2))))\n(display (list-index number? (quote (1 2))))\n(display (list-index number? (quote (a b))))\n(display (vector-index number? (vector (quote a) 1)))\n(display (vector-index number? (vector 1 2)))\n(define xs (quote (a b c)))\n', "examples/v33.sxpr": '; v33.sxpr \u2014 v0.33 feature tour (SPEC.md \xA7v0.33)\n; Run: node bin/sxpr.js examples/v33.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; #t\n; #f\n; #t\n; #f\n; #(1 2)\n; #()\n; #f\n; #f\n\n(display (string-contains? "banana" "nan"))\n(display (string-contains? "banana" "xyz"))\n(display (string-contains? "" ""))\n(display (string-contains? "HELLO" "hello"))\n(display (vector-map abs (vector -1 -2)))\n(display (vector-map abs (vector)))\n(display (vector-for-each number? (vector 1 2)))\n(display (vector-for-each number? (vector)))\n(define v33 (vector 1 2))\n', "examples/v34.sxpr": '; v34.sxpr \u2014 v0.34 feature tour (SPEC.md \xA7v0.34)\n; Run: node bin/sxpr.js examples/v34.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; #(1 2)\n; #(1)\n; #()\n; #(1 2 3)\n; ()\n; (1)\n; #f\n; (a)\n\n(define h (hash))\n(display (vector-append (vector 1) (vector 2)))\n(display (vector-append (vector 1) (vector)))\n(display (vector-append (vector) (vector)))\n(display (vector-append (vector 1) (vector 2) (vector 3)))\n(display (hash-map (hash) (lambda (k v) v)))\n(display (hash-map (hash-set! h "a" 1) (lambda (k v) v)))\n(display (hash-for-each h (lambda (k v) v)))\n(display (hash-map h (lambda (k v) k)))\n', "examples/v35.sxpr": "; v35.sxpr \u2014 v0.35 feature tour (SPEC.md \xA7v0.35)\n; Run: node bin/sxpr.js examples/v35.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 2\n; 0\n; 0\n; 1\n; #f\n; #t\n; #f\n; #t\n\n(display (vector-count number? (vector 1 (quote a) 2)))\n(display (vector-count number? (vector)))\n(display (vector-count number? (vector (quote a))))\n(display (vector-member (quote b) (vector (quote a) (quote b) (quote c))))\n(display (vector-member (quote z) (vector (quote a))))\n(display (subset? (quote (1 2)) (quote (1 2 3))))\n(display (subset? (quote (1 4)) (quote (1 2 3))))\n(display (subset? (quote ()) (quote ())))\n(define v35 (vector 1 2))\n", "examples/v36.sxpr": "; v36.sxpr \u2014 v0.36 feature tour (SPEC.md \xA7v0.36)\n; Run: node bin/sxpr.js examples/v36.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (a b c)\n; 6\n; 2\n; (1 1 2 2)\n; ()\n; (1 2)\n; ()\n; ()\n\n(display (foldr cons (quote ()) (quote (a b c))))\n(display (foldr + 0 (quote (1 2 3))))\n(display (foldr - 0 (quote (1 2 3))))\n(display (append-map (lambda (x) (list x x)) (quote (1 2))))\n(display (append-map (lambda (x) (quote ())) (quote (a b))))\n(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (1 a 2))))\n(display (filter-map (lambda (x) (if (number? x) x #f)) (quote (a b))))\n(display (foldr cons (quote ()) (quote ())))\n(define v36 (quote (1 2 3)))\n", "examples/v37.sxpr": '; v37.sxpr \u2014 v0.37 feature tour (SPEC.md \xA7v0.37)\n; Run: node bin/sxpr.js examples/v37.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; abc\n; a\n; b\n; a\n; 3\n; 0\n; ABc\n; 4\n\n(display (string-append "ab" "c"))\n(display (string-append "" "a"))\n(display (string-ref "abc" 1))\n(display (string-ref "abc" 0))\n(display (string-length "abc"))\n(display (string-length ""))\n(display (string-append (string-upcase "ab") "c"))\n(display (string-length (string-append "ab" "cd")))\n(define v37 "hello")\n', "examples/v38.sxpr": '; v38.sxpr \u2014 v0.38 feature tour (SPEC.md \xA7v0.38)\n; Run: node bin/sxpr.js examples/v38.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; (1 a)\n; #f\n; abc\n;\n; bc\n; abcdef\n; (a x)\n; lo\n\n(display (assv 1 (quote ((1 a) (2 b)))))\n(display (assv 3 (quote ((1 a)))))\n(display (string-copy "abc"))\n(display (string-copy ""))\n(display (substring "abcdef" 1 3))\n(display (substring "abcdef" 0 6))\n(display (assv (quote a) (quote ((a x) (b y)))))\n(display (substring "hello" 3 5))\n(define v38 (quote ((1 a))))\n', "examples/v39.sxpr": '; v39.sxpr \u2014 v0.39 feature tour (SPEC.md \xA7v0.39)\n; Run: node bin/sxpr.js examples/v39.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; #t\n; #f\n; #t\n; #t\n; #t\n; #f\n; #t\n; #t\n\n(display (symbol=? (quote a) (quote a)))\n(display (symbol=? (quote a) (quote b)))\n(display (symbol=? (string->symbol "ab") (quote ab)))\n(display (string=? "a" "a"))\n(display (boolean=? #t #t))\n(display (boolean=? #t #f))\n(display (boolean=? #f #f))\n(display (boolean=? (not #f) #t))\n(define v39 (quote ok))\n', "examples/v40.sxpr": "; v40.sxpr \u2014 v0.40 feature tour (SPEC.md \xA7v0.40)\n; Run: node bin/sxpr.js examples/v40.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 3\n; -3\n; -1\n; 1\n; 2\n; 1\n; -1\n; 1\n\n(display (quotient 7 2))\n(display (quotient -7 2))\n(display (remainder -7 2))\n(display (modulo -7 2))\n(display (quotient 6 3))\n(display (remainder 7 2))\n(display (modulo 7 -2))\n(display (mod 7 2))\n(define v40 (quotient 10 3))\n", "examples/v41.sxpr": "; v41.sxpr \u2014 v0.41 feature tour (SPEC.md \xA7v0.41)\n; Run: node bin/sxpr.js examples/v41.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; b\n; (c)\n; c\n; a\n; (b c)\n; 2\n; 3\n; ()\n\n(display (cadr (quote (a b c))))\n(display (cddr (quote (a b c))))\n(display (caddr (quote (a b c))))\n(display (car (quote (a b c))))\n(display (cdr (quote (a b c))))\n(display (cadr (quote (1 2))))\n(display (caddr (quote (1 2 3 4))))\n(display (cddr (quote (a b))))\n(define v41 (cadr (quote (p q))))\n", "examples/v42.sxpr": "; v42.sxpr \u2014 v0.42 feature tour (SPEC.md \xA7v0.42)\n; Run: node bin/sxpr.js examples/v42.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 1\n; a\n; #f\n; (1 a)\n; (x b)\n; #f\n; 1\n; (1 a)\n\n(display (memp number? (quote (a 1 b))))\n(display (memp symbol? (quote (1 a 2 b))))\n(display (memp number? (quote (a b))))\n(display (assp number? (quote ((1 a) (2 b)))))\n(display (assp symbol? (quote ((1 a) (x b)))))\n(display (assp number? (quote ((a b)))))\n(display (find number? (quote (a 1 b))))\n(display (assv 1 (quote ((1 a) (2 b)))))\n(define v42 (memp number? (quote (x 5))))\n", "examples/v43.sxpr": '; v43.sxpr \u2014 v0.43 feature tour (SPEC.md \xA7v0.43)\n; Run: node bin/sxpr.js examples/v43.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; 6\n; -2\n; 4\n; -4\n; 1\n; -1\n; Hello World\n; Abc\n\n(display (add1 5))\n(display (add1 -3))\n(display (sub1 5))\n(display (sub1 -3))\n(display (add1 0))\n(display (sub1 0))\n(display (string-titlecase "hello world"))\n(display (string-titlecase "ABC"))\n(define v43 (add1 41))\n', "examples/v44.sxpr": "; v44.sxpr \u2014 v0.44 feature tour (SPEC.md \xA7v0.44)\n; Run: node bin/sxpr.js examples/v44.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; a\n; (b)\n; d\n; (d)\n; a\n; ()\n; 4\n; (4 5)\n\n(display (caar (quote ((a b) c))))\n(display (cdar (quote ((a b) c))))\n(display (cadddr (quote (a b c d))))\n(display (cdddr (quote (a b c d))))\n(display (caar (quote ((a) (b)))))\n(display (cdar (quote ((a) (b)))))\n(display (cadddr (quote (1 2 3 4 5))))\n(display (cdddr (quote (1 2 3 4 5))))\n(define v44 (caar (quote ((x y)))))\n", "examples/v45.sxpr": '; v45.sxpr \u2014 v0.45 feature tour (SPEC.md \xA7v0.45)\n; Run: node bin/sxpr.js examples/v45.sxpr\n; Pinned expected stdout \u2014 exactly the 7 lines after this comment block:\n; hello world\n; 1 + 2 = 3\n; "hi" says 42\n; 100~\n; no directives here\n; abc\n; (1 2) items\n\n(display (format "hello ~a" "world"))\n(display (format "~a + ~a = ~a" 1 2 3))\n(display (format "~s says ~a" "hi" 42))\n(display (format "100~~"))\n(display (format "no directives here"))\n(display (format "~a~a~a" "a" "b" "c"))\n(display (format "~a items" (quote (1 2))))\n(define v45 (format "v~a" 45))\n', "examples/v46.sxpr": "; v46.sxpr \u2014 v0.46 feature tour (SPEC.md \xA7v0.46)\n; Run: node bin/sxpr.js examples/v46.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; a\n; b\n; c\n; d\n; 5\n; (5)\n; (e f)\n; (x y)\n\n(display (first (quote (a b c))))\n(display (second (quote (a b c))))\n(display (third (quote (a b c))))\n(display (fourth (quote (a b c d))))\n(display (fifth (quote (1 2 3 4 5))))\n(display (cddddr (quote (1 2 3 4 5))))\n(display (cddddr (quote (a b c d e f))))\n(display (first (quote ((x y) z))))\n(define v46 (second (quote (p q))))\n", "examples/v47.sxpr": '; v47.sxpr \u2014 v0.47 feature tour (SPEC.md \xA7v0.47)\n; Run: node bin/sxpr.js examples/v47.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block:\n; #<void>\n; #t\n; #f\n; #f\n; #f\n; #<void>\n\n(display (void))\n(display (void? (void)))\n(display (void? 5))\n(display (void? "x"))\n(display (void? (quote ())))\n(display (void 1 2 3))\n(define v47 (void))\n', "examples/v48.sxpr": '; v48.sxpr \u2014 v0.48 feature tour (SPEC.md \xA7v0.48)\n; Run: node bin/sxpr.js examples/v48.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block:\n; ababab\n;\n; hello\n; abc\n; #t\n; #t\n; 5\n; 5\n\n(display (make-string 3 "ab"))\n(display (make-string 0 "x"))\n(display (string-foldcase "Hello"))\n(display (string-foldcase "ABC"))\n(display (eqv? 1 1))\n(display (eqv? "a" "a"))\n(display (exact 5))\n(display (inexact 5))\n(define v48 (make-string 2 "z"))\n', "examples/v49.sxpr": '; v49.sxpr \u2014 v0.49 feature tour (SPEC.md \xA7v0.49)\n; Run: node bin/sxpr.js examples/v49.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block:\n; "ab"#<void>\n; (1 2)#<void>\n; ()#<void>\n; "hi"#<void>\n; "z"\n; #<void>\n\n(write "ab")\n(write (quote (1 2)))\n(write (quote ()))\n(print "hi")\n(define v49 (write "z"))\n(newline)\n', "examples/v50.sxpr": '; v50.sxpr \u2014 v0.50 feature tour (SPEC.md \xA7v0.50)\n; Run: node bin/sxpr.js examples/v50.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block\n; (the (define b (box 1)) line prints nothing):\n; #<box 5>\n; hi\n; #<void>\n; 2\n; #<box-immutable 7>\n; #f\n\n(box 5)\n(unbox (box "hi"))\n(define b (box 1))\n(set-box! b 2)\n(unbox b)\n(box-immutable 7)\n(box? (quote a))\n', "examples/v51.sxpr": "; v51.sxpr \u2014 v0.51 feature tour (SPEC.md \xA7v0.51)\n; Run: node bin/sxpr.js examples/v51.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (the (define v51 (compose1 abs -)) line prints nothing):\n; #t\n; #t\n; #t\n; #f\n; 6\n; 5\n; -3.5\n; #<builtin>\n\n(display (andmap odd? (quote (1 3 5))))\n(display (andmap odd? (quote ())))\n(display (ormap odd? (quote (2 4 3))))\n(display (ormap odd? (quote (2 4))))\n(display (foldl + 0 (quote (1 2 3))))\n(display (exact->inexact 5))\n(display (inexact->exact -3.5))\n(define v51 (compose1 abs -))\n(display v51)\n", "examples/v52.sxpr": "; v52.sxpr \u2014 v0.52 feature tour (SPEC.md \xA7v0.52)\n; Run: node bin/sxpr.js examples/v52.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (the (define v52 (square 7)) line prints nothing):\n; 3\n; -2\n; -3\n; -4\n; 4\n; -5\n; 3.5\n; 49\n\n(display (exact-round 2.5))\n(display (exact-round -2.5))\n(display (exact-truncate -3.7))\n(display (exact-floor -3.7))\n(display (exact-ceiling 3.2))\n(display (negate 5))\n(display (negate -3.5))\n(define v52 (square 7))\n(display v52)\n", "examples/v53.sxpr": '; v53.sxpr \u2014 v0.53 feature tour (SPEC.md \xA7v0.53)\n; Run: node bin/sxpr.js examples/v53.sxpr\n; Pinned expected stdout \u2014 exactly the 10 lines after this comment block\n; (the (define kept (remv 2 (quote (1 2 3 2)))) line prints nothing):\n; #t\n; #f\n; #t\n; #f\n; #t\n; #f\n; #t\n; #f\n; (1 3)\n; (1 3)\n\n(display (real? 5))\n(display (real? "five"))\n(display (rational? 3.5))\n(display (rational? (/ 0 0)))\n(display (nan? (/ 0 0)))\n(display (nan? 5))\n(display (infinite? (string->number "Infinity")))\n(display (finite? (string->number "Infinity")))\n(define kept (remv 2 (quote (1 2 3 2))))\n(display kept)\n(display (remq 2 (quote (1 2 3))))\n', "examples/v54.sxpr": '; v54.sxpr \u2014 v0.54 feature tour (SPEC.md \xA7v0.54)\n; Run: node bin/sxpr.js examples/v54.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (the (define vs (make-list 3 "ab")) line prints nothing):\n; 7\n; 2\n; 5\n; 1\n; -7\n; 2\n; (ab ab ab)\n; #(0 0)\n\n(display (numerator 3.5))\n(display (denominator 3.5))\n(display (numerator 5))\n(display (denominator 5))\n(display (numerator -3.5))\n(display (denominator -3.5))\n(define vs (make-list 3 "ab"))\n(display vs)\n(display (make-vector 2 0))\n', "examples/v55.sxpr": '; v55.sxpr \u2014 v0.55 feature tour (SPEC.md \xA7v0.55)\n; Run: node bin/sxpr.js examples/v55.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block\n; (the (define n55 (integer? 5)) line prints nothing; displayln/writeln emit\n; their own newline, so their echo lands on the FOLLOWING line; only the\n; printf line merges with its echo):\n; 5\n; #<void>\n; hi\n; #<void>\n; "hi"\n; #<void>\n; #t\n; #f\n; #f\n; #t\n; #f\n; 42#<void>\n\n(displayln 5)\n(displayln "hi")\n(writeln "hi")\n(define n55 (integer? 5))\n(display n55)\n(display (integer? 5.5))\n(display (complex? "x"))\n(display (exact-integer? -3))\n(display (exact-nonnegative-integer? -3))\n(printf "~a" 42)\n', "examples/v56.sxpr": "; v56.sxpr \u2014 v0.56 feature tour (SPEC.md \xA7v0.56)\n; Run: node bin/sxpr.js examples/v56.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block\n; (the (define shifted (arithmetic-shift 1 3)) line prints nothing; every other\n; line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; 8\n; 14\n; 6\n; -6\n; 8\n; 2\n\n(display (bit-and 12 10))\n(display (bit-or 12 10))\n(display (bit-xor 12 10))\n(display (bit-not 5))\n(define shifted (arithmetic-shift 1 3))\n(display shifted)\n(display (arithmetic-shift 8 -2))\n", "examples/v57.sxpr": '; v57.sxpr \u2014 v0.57 feature tour (SPEC.md \xA7v0.57)\n; Run: node bin/sxpr.js examples/v57.sxpr\n; Pinned expected stdout \u2014 exactly the 5 lines after this comment block\n; (the (define r (regexp-replace "abc" "b" "X")) line prints nothing; every other\n; line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; (b)\n; #f\n; aXc\n; (a b c)\n; a\\.b\n\n(display (regexp-match "b" "abc"))\n(display (regexp-match "z" "abc"))\n(define r (regexp-replace "abc" "b" "X"))\n(display r)\n(display (regexp-split "a-b-c" "-"))\n(display (regexp-quote "a.b"))\n', "examples/v58.sxpr": "; v58.sxpr \u2014 v0.58 feature tour (SPEC.md \xA7v0.58)\n; Run: node bin/sxpr.js examples/v58.sxpr\n; Pinned expected stdout \u2014 exactly the 5 lines after this comment block\n; (the (define h (make-hash)) line prints nothing; every other\n; line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; 0\n; (1 2 3)\n; (1 2 3)\n; (1 2)\n; 1\n\n(define h (make-hash))\n(display (hash-size h))\n(display (list* 1 (quote (2 3))))\n(display (append* (quote (1)) (quote (2 3))))\n(display (list* 1 2))\n(display (list* 1))\n", "examples/v59.sxpr": '; v59.sxpr \u2014 v0.59 feature tour (SPEC.md \xA7v0.59)\n; Run: node bin/sxpr.js examples/v59.sxpr\n; Pinned expected stdout \u2014 exactly the 4 lines after this comment block\n; (the (define g (getenv "PATH")) line prints nothing; every other line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; #t\n; 0\n; #t\n; 517\n\n(define g (getenv "PATH"))\n(display (string? g))\n(display (random 1))\n(display (number? (current-inexact-milliseconds)))\n(display (file-size "examples/v58.sxpr"))\n', "examples/v60.sxpr": "; v60.sxpr \u2014 v0.60 feature tour (SPEC.md \xA7v0.60)\n; Run: node bin/sxpr.js examples/v60.sxpr\n; Pinned expected stdout \u2014 exactly the 4 lines after this comment block\n; (the three define lines print nothing; every other line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; (a b)\n; (1 2)\n; 2\n; 0\n\n(define h (make-hash))\n(define h2 (hash-set*! h (quote a) 1 (quote b) 2))\n(display (hash-keys h))\n(display (hash-values h))\n(define h3 (hash-copy h))\n(display (hash-size h3))\n(define h4 (hash-clear! h))\n(display (hash-size h))\n", "examples/v61.sxpr": '; v61.sxpr \u2014 v0.61 feature tour (SPEC.md \xA7v0.61)\n; Run: node bin/sxpr.js examples/v61.sxpr\n; Pinned expected stdout \u2014 exactly the 9 lines after this comment block\n; (the three define lines print nothing; every other line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; #u(97 98 99)\n; 3\n; 98\n; abc\n; #t\n; #t\n; #u(98 98 99)\n; #u(97 98 99 100)\n; #u(97 97)\n(define b (string->bytes "abc"))\n(display b)\n(display (bytes-length b))\n(display (bytes-ref b 1))\n(display (bytes->string b))\n(display (bytes? b))\n(define b2 (bytes-copy b))\n(display (bytes=? b b2))\n(display (bytes-set! b2 0 98))\n(define b3 (bytes-append b (string->bytes "d")))\n(display b3)\n(display (make-bytes 2 97))\n', "examples/v62.sxpr": '; v62.sxpr \u2014 v0.62 feature tour (SPEC.md \xA7v0.62)\n; Run: node bin/sxpr.js examples/v62.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block\n; (the one define line prints nothing; every other line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; 27\n; (1 2 3)\n; (3 4)\n; (b c)\n; (y)\n; #t\n; #t\n; 6\n; #f\n; 6\n; #t\n; #t\n\n(define b (box 5))\n(display (cube 3))\n(display (memv 1 (quote (1 2 3))))\n(display (remv* (quote (1 2)) (quote (1 2 3 4))))\n(display (remq* (quote (a)) (quote (a b c))))\n(display (remove* (quote ("x")) (quote ("x" "y"))))\n(display (bytes<? (string->bytes "ab") (string->bytes "ac")))\n(display (box-cas! b 5 6))\n(display (unbox b))\n(display (box-cas! b 5 7))\n(display (unbox b))\n(display (number? (current-seconds)))\n(display (number? (current-inexact-monotonic-milliseconds)))\n', "examples/v63.sxpr": "; v63.sxpr \u2014 v0.63 feature tour (SPEC.md \xA7v0.63)\n; Run: node bin/sxpr.js examples/v63.sxpr\n; Pinned expected stdout \u2014 exactly the 15 lines after this comment block\n; (the program has no define lines; every line is a display form, so no \xA75 echo lines are emitted and nothing merges):\n; 0\n; 1\n; 0\n; 0\n; 0\n; 0\n; 0\n; 1\n; 3\n; 3\n; 0\n; 1\n; 0\n; 2\n; 5\n\n(display (sin 0))\n(display (cos 0))\n(display (tan 0))\n(display (asin 0))\n(display (acos 1))\n(display (atan 0))\n(display (log 1))\n(display (exp 0))\n(display (log2 8))\n(display (log10 1000))\n(display (sinh 0))\n(display (cosh 0))\n(display (tanh 0))\n(display (cbrt 8))\n(display (hypot 3 4))\n", "examples/v64.sxpr": "; v64.sxpr \u2014 v0.64 feature tour (SPEC.md \xA7v0.64)\n; Run: node bin/sxpr.js examples/v64.sxpr\n; Pinned expected stdout \u2014 exactly the 5 lines after this comment block\n; (the two define lines are silent per the \xA75 echo rule; the five display lines each emit their own value):\n; #t\n; 1\n; 1\n; 1\n; #f\n\n(define b (box 0))\n(define p (delay (lambda () (set-box! b (+ (unbox b) 1)) (unbox b))))\n(display (promise? p))\n(display (force p))\n(display (force p))\n(display (unbox b))\n(display (promise? 5))\n", "examples/v65.sxpr": '; v65.sxpr \u2014 v0.65 feature tour (SPEC.md \xA7v0.65)\n; Run: node bin/sxpr.js examples/v65.sxpr\n; Pinned expected stdout \u2014 exactly the 9 lines after this comment block\n; (every line is a display form, each emitting its own value):\n; #t\n; #t\n; #f\n; #t\n; #f\n; 5\n; 5\n; 0\n; 10\n\n(display (exact? 5))\n(display (exact? 5.5))\n(display (exact? "x"))\n(display (inexact? 5))\n(display (inexact? "x"))\n(display (integer-sqrt 25))\n(display (integer-sqrt 26))\n(display (integer-sqrt 0))\n(display (integer-sqrt 100))\n', "examples/v66.sxpr": '; v66.sxpr \u2014 v0.66 feature tour (SPEC.md \xA7v0.66)\n; Run: node bin/sxpr.js examples/v66.sxpr\n; Pinned expected stdout \u2014 exactly the 5 lines after this comment block\n; (the define line is silent per the \xA75 echo rule; each display emits its own value):\n; #t\n; foo\n; #t\n; #f\n; #f\n\n(define k (string->keyword "foo"))\n(display (keyword? k))\n(display (keyword->string k))\n(display (keyword? (string->keyword "bar")))\n(display (keyword? "foo"))\n(display (keyword? (quote foo)))\n', "examples/v67.sxpr": "; v67.sxpr \u2014 v0.67 feature tour (SPEC.md \xA7v0.67)\n; Run: node bin/sxpr.js examples/v67.sxpr\n; Pinned expected stdout \u2014 exactly the 13 lines after this comment block\n; (the define line is silent per the \xA75 echo rule; each display emits its own value):\n; 4\n; 1\n; #<stream 2 3 4>\n; 3\n; (1 2)\n; (3 4)\n; (1 4 9 16)\n; (1 3)\n; (0 1 2 3 4)\n; (4 3 2 1)\n; (1 2 3 4 1 2 3 4)\n; #f\n; #t\n\n(define s (stream 1 2 3 4))\n(display (stream-length s))\n(display (stream-car s))\n(display (stream-cdr s))\n(display (stream-ref s 2))\n(display (stream->list (stream-take s 2)))\n(display (stream->list (stream-drop s 2)))\n(display (stream->list (stream-map (lambda (x) (* x x)) s)))\n(display (stream->list (stream-filter odd? s)))\n(display (stream->list (stream-cons 0 s)))\n(display (stream->list (stream-reverse s)))\n(display (stream->list (stream-append s s)))\n(display (stream-null? s))\n(display (stream-null? (stream-null)))\n", "examples/v68.sxpr": "; v68.sxpr \u2014 v0.68 feature tour (SPEC.md \xA7v0.68)\n; Run: node bin/sxpr.js examples/v68.sxpr\n; Pinned expected stdout \u2014 exactly the 12 lines after this comment block\n; (the define line is silent per the \xA75 echo rule; each display emits its own value):\n; #<date 2024-01-15 10:30:00>\n; 2024\n; 1\n; 15\n; 10\n; 30\n; 0\n; 1\n; 15\n; -300\n; #t\n; #f\n\n(define d (date 2024 1 15 10 30 0 1 15 -300))\n(display d)\n(display (date-year d))\n(display (date-month d))\n(display (date-day d))\n(display (date-hour d))\n(display (date-minute d))\n(display (date-second d))\n(display (date-week-day d))\n(display (date-year-day d))\n(display (date-zone-offset d))\n(display (date? d))\n(display (date? 5))\n", "examples/v69.sxpr": '; v69.sxpr \u2014 v0.69 feature tour (SPEC.md \xA7v0.69)\n; Run: node bin/sxpr.js examples/v69.sxpr\n; Pinned expected stdout \u2014 exactly the 4 lines after this comment block\n; (the define line is silent per the \xA75 echo rule; each display emits its own value):\n; #<exn boom>\n; boom\n; #t\n; #f\n\n(define e (exn "boom"))\n(display e)\n(display (exn-message e))\n(display (exn? e))\n(display (exn? 5))\n', "examples/v70.sxpr": "; v70.sxpr \u2014 v0.70 feature tour (SPEC.md \xA7v0.70)\n; Run: node bin/sxpr.js examples/v70.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (define-values line echoes its value per the \xA75 echo rule; each display emits its own value; the let-values line echoes (display a)'s return value 8)\n; #<values 3 1>\n; 3\n; 1\n; #<values 1 2>\n; #<values 3 1>\n; #<values>\n; 8\n; 8\n\n(define-values (q r) (quotient/remainder 7 2))\n(display q)\n(display r)\n(display (values 1 2))\n(display (quotient/remainder 10 3))\n(display (values))\n(let-values (((a b) (values 8 9))) (display a))\n", "examples/v71.sxpr": '; v71.sxpr \u2014 v0.71 feature tour (SPEC.md \xA7v0.71)\n; Run: node bin/sxpr.js examples/v71.sxpr\n; Pinned expected stdout \u2014 exactly the 3 lines after this comment block\n; (the define line is silent; each display emits its own value)\n; boom\n; caught\n; kaboom\n\n(define caught (with-handlers (((lambda (e) #t) (lambda (e) (exn-message e)))) (error "boom")))\n(display caught)\n(display (with-handlers (((lambda (e) #t) (lambda (e) (quote caught)))) (error "boom")))\n(display (with-handlers (((lambda (e) (exn? e)) (lambda (e) (exn-message e)))) (raise (exn "kaboom"))))\n', "examples/v72.sxpr": "; v72.sxpr \u2014 v0.72 feature tour (SPEC.md \xA7v0.72)\n; Run: node bin/sxpr.js examples/v72.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block\n; (the struct line echoes #<builtin> \u2014 the form returns the constructor; the define line is silent; each display emits its own value)\n; #<builtin>\n; #<point 3 4>\n; 3\n; 4\n; #t\n; #f\n\n(struct point (x y))\n(define p (point 3 4))\n(display p)\n(display (point-x p))\n(display (point-y p))\n(display (point? p))\n(display (point? 5))\n", "examples/v73.sxpr": "; v73.sxpr \u2014 v0.73 feature tour (SPEC.md \xA7v0.73)\n; Run: node bin/sxpr.js examples/v73.sxpr\n; Pinned expected stdout \u2014 exactly the 4 lines after this comment block\n; (the struct line echoes #<builtin> \u2014 the form returns the constructor; the define line is silent; the set-point-x! line echoes its return value \u2014 the assigned value 9, NOT #<void>; each display emits its own value)\n; #<builtin>\n; 9\n; #<point 9 4>\n; 9\n\n(struct point (x y))\n(define p (point 3 4))\n(set-point-x! p 9)\n(display p)\n(display (point-x p))\n", "examples/v74.sxpr": '; v74.sxpr \u2014 v0.74 feature tour (SPEC.md \xA7v0.74)\n; Run: node bin/sxpr.js examples/v74.sxpr\n; Pinned expected stdout \u2014 exactly the 4 lines after this comment block\n; (both define lines silent; each display emits its own RAW string \u2014 the \xA75 echo rule, bin/sxpr.js untouched)\n; 2024-01-15 10:30:00\n; 15/01/2024\n; 2024-01-15 10:30:00\n; 2024\n\n(define d (date 2024 1 15 10 30 0 1 15 -300))\n(display (date->string d))\n(display (date->string d "~d/~m/~Y"))\n(define p (string->date "2024-01-15 10:30:00" "~Y-~m-~d ~H:~M:~S"))\n(display (date->string p))\n(display (date-year p))\n', "examples/v75.sxpr": "; v75.sxpr \u2014 v0.75 feature tour (SPEC.md \xA7v0.75)\n; Run: node bin/sxpr.js examples/v75.sxpr\n; Pinned expected stdout \u2014 exactly the 6 lines after this comment block\n; (the \xA75 echo rule, bin/sxpr.js untouched: exact define and display heads are silent; every other top-level form echoes its value \u2014 so the (p 7) line echoes 7 and the parameterize form echoes its body's last value 10)\n; 5\n; 7\n; 10\n; 10\n; #<parameter 7>\n; #t\n\n(define p (make-parameter 5))\n(display (p))\n(p 7)\n(parameterize ((p 10)) (display (p)))\n(display p)\n(display (parameter? p))\n", "examples/v76.sxpr": '; v76.sxpr \u2014 v0.76 feature tour (SPEC.md \xA7v0.76)\n; Run: node bin/sxpr.js examples/v76.sxpr\n; Pinned expected stdout \u2014 exactly the 7 lines after this comment block\n; (both define lines silent; each display emits its own value raw \u2014 the two eof rows render #<eof>)\n; hello\n; world\n; #<eof>\n; ab\n; c\n; def\n; #<eof>\n\n(define p (open-input-string "hello\\nworld"))\n(display (read-line p))\n(display (read-line p))\n(display (read-line p))\n(define q (open-input-string "abcdef"))\n(display (read-string 2 q))\n(display (read-char q))\n(display (read-string 99 q))\n(display (read-string 1 q))\n', "examples/v77.sxpr": '; v77.sxpr \u2014 v0.77 feature tour (SPEC.md \xA7v0.77)\n; Run: node bin/sxpr.js examples/v77.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (the define line silent; the four write ops echo their VOID returns; the two\n; display lines emit their values raw \u2014 the get-output-string row contains the\n; written newline, so line 7 is empty)\n; #<output-port 0>\n; #<void>\n; #<void>\n; #<void>\n; #<void>\n; hello !\n;\n; #<output-port 8>\n\n(define p (open-output-string))\n(display p)\n(display-to-port "hello" p)\n(write-string " " p)\n(write-char "!" p)\n(newline p)\n(display (get-output-string p))\n(display p)\n', "examples/v78.sxpr": '; v78.sxpr \u2014 v0.78 feature tour (SPEC.md \xA7v0.78)\n; Run: node bin/sxpr.js examples/v78.sxpr\n; Pinned expected stdout \u2014 exactly the 8 lines after this comment block\n; (the two define lines silent; the two close lines echo their VOID returns;\n; the four display lines emit their values raw)\n; #<output-port 0>\n; #<void>\n; #<output-port 2>\n; #<void>\n; #t\n; #t\n; #<void>\n; #f\n\n(define p (open-output-string))\n(display p)\n(write-string "hi" p)\n(display p)\n(close-output-port p)\n(display (port? p))\n(define q (open-input-string "ab"))\n(display (port? q))\n(close-input-port q)\n(display (port? 5))\n' }));
var encoder = new TextEncoder();
function enoent(path) {
  const err = new Error("ENOENT: no such file or directory, open '" + path + "'");
  err.code = "ENOENT";
  return err;
}
function readFileSync(path, options) {
  const key = String(path);
  if (!files.has(key)) throw enoent(key);
  const content = files.get(key);
  if (options && options.encoding === "buffer") return encoder.encode(content);
  return content;
}
function writeFileSync(path, data) {
  files.set(String(path), String(data));
}
function existsSync(path) {
  return files.has(String(path));
}
function statSync(path) {
  const key = String(path);
  if (!files.has(key)) throw enoent(key);
  return { size: encoder.encode(files.get(key)).length };
}
function watch(path) {
  String(path);
  return { close() {
  } };
}

// src/eval.js
var MAX_DEPTH = 1e3;
var MAX_TAIL_ITERATIONS = 1e5;
var depth = 0;
var MAX_MACRO_EXPANSIONS = 700;
var expansionChain = null;
var MAX_WHILE_ITERATIONS = 1e6;
var MAX_DO_ITERATIONS = 1e6;
var activeImports = [];
var activeFiber = null;
var SPECIAL_FORMS = [
  "define",
  "lambda",
  "quote",
  "if",
  "set!",
  "let",
  "let*",
  "letrec",
  "cond",
  "when",
  "unless",
  "begin",
  "macro",
  "quasiquote",
  "unquote",
  "for",
  "while",
  "apply",
  "try",
  "eval",
  "import",
  "case",
  "do",
  "fiber",
  "resume",
  "yield",
  "with-output-to-string",
  "define-values",
  "let-values",
  "with-handlers",
  "struct",
  "parameterize"
];
function checkParams(params) {
  for (const p of params) {
    if (!(p instanceof Sym)) {
      throw new SxprError("eval", `define parameter must be a symbol, got ${format(p)}`);
    }
  }
}
function evalOperand(exp, env) {
  if (depth >= MAX_DEPTH) {
    throw new SxprError("eval", "maximum recursion depth exceeded");
  }
  depth++;
  try {
    return runLoop(exp, env);
  } finally {
    depth--;
  }
}
function resolveQuasiquote(node, frame) {
  if (Array.isArray(node)) {
    if (node[0] instanceof Sym && node[0].name === "unquote" && node.length >= 2) {
      return evalOperand(node[1], frame);
    }
    if (node[0] instanceof Sym && node[0].name === "quasiquote" && node.length >= 2) {
      return [new Sym("quasiquote"), resolveQuasiquote(node[1], frame)];
    }
    return node.map((el) => resolveQuasiquote(el, frame));
  }
  return node;
}
function clauseLabels(c) {
  return Array.isArray(c[0]) ? [c[0], ...c[0]] : [c[0]];
}
function runLoop(exp, env) {
  let expr = exp;
  let frame = env;
  let tailCalls = 0;
  for (; ; ) {
    if (typeof expr === "number" || typeof expr === "string" || typeof expr === "boolean") {
      return expr;
    }
    if (expr instanceof Sym) {
      return frame.get(expr.name);
    }
    if (expr instanceof Closure) {
      return expr;
    }
    if (!Array.isArray(expr)) {
      throw new SxprError("eval", `cannot evaluate: ${format(expr)}`);
    }
    const head = expr[0];
    if (head instanceof Sym && SPECIAL_FORMS.includes(head.name)) {
      const form = head.name;
      switch (form) {
        case "define": {
          if (Array.isArray(expr[1])) {
            checkParams(expr[1]);
            const name = expr[1][0].name;
            const params = expr[1].slice(1).map((p) => p.name);
            const closure = new Closure(params, expr.slice(2), frame);
            frame.define(name, closure);
            return closure;
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          const value = evalOperand(expr[2], frame);
          frame.define(expr[1].name, value);
          return value;
        }
        case "lambda": {
          if (!Array.isArray(expr[1])) {
            throw new SxprError("eval", `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          checkParams(expr[1]);
          return new Closure(expr[1].map((p) => p.name), expr.slice(2), frame);
        }
        case "quote": {
          if (expr.length < 2) {
            throw new SxprError("eval", `quote expects exactly one datum, got ${expr.length - 1}`);
          }
          return expr[1];
        }
        case "set!": {
          if (expr.length !== 3) {
            throw new SxprError("eval", `set! expects 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `set! expects a symbol as its first argument, got ${format(expr[1])}`);
          }
          const value = evalOperand(expr[2], frame);
          let owner = frame;
          while (owner && !owner.bindings.has(expr[1].name)) {
            owner = owner.parent;
          }
          if (!owner) {
            throw new SxprError("eval", `set!: unbound symbol: ${expr[1].name}`);
          }
          owner.bindings.set(expr[1].name, value);
          return value;
        }
        case "if": {
          const argc = expr.length - 1;
          if (argc !== 2 && argc !== 3) {
            throw new SxprError("eval", `if expects 2 or 3 arguments, got ${argc}`);
          }
          if (evalOperand(expr[1], frame) !== false) {
            expr = expr[2];
          } else if (argc === 3) {
            expr = expr[3];
          } else {
            return false;
          }
          break;
        }
        case "begin": {
          if (expr.length === 1) {
            return false;
          }
          for (let i = 1; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "let": {
          if (expr.length < 2) {
            throw new SxprError("eval", `let expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!Array.isArray(expr[1])) {
            throw new SxprError("eval", `let expects a list of bindings, got ${format(expr[1])}`);
          }
          const pairs = [];
          for (const b of expr[1]) {
            if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
              throw new SxprError("eval", `let binding must be a (symbol expr) pair, got ${format(b)}`);
            }
            pairs.push([b[0].name, evalOperand(b[1], frame)]);
          }
          if (expr.length === 2) {
            return false;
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
        case "let*": {
          return evalLetStar(expr, frame);
        }
        case "letrec": {
          return evalLetRec(expr, frame);
        }
        case "cond": {
          if (expr.length < 2) {
            throw new SxprError("eval", `cond expects at least 1 argument, got ${expr.length - 1}`);
          }
          const clauses = expr.slice(1);
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError("eval", `cond clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === "else" && i !== clauses.length - 1) {
              throw new SxprError("eval", "cond: else clause must be last");
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === "else";
            if (isElse || evalOperand(c[0], frame) !== false) {
              matched = c;
              break;
            }
          }
          if (matched === null || matched.length === 1) {
            return false;
          }
          for (let i = 1; i <= matched.length - 2; i++) {
            evalOperand(matched[i], frame);
          }
          expr = matched[matched.length - 1];
          continue;
        }
        case "macro": {
          if (expr.length < 3) {
            throw new SxprError("eval", `macro expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `macro name must be a symbol, got ${format(expr[1])}`);
          }
          if (!Array.isArray(expr[2])) {
            throw new SxprError("eval", `macro parameter list must be a list, got ${format(expr[2])}`);
          }
          for (const p of expr[2]) {
            if (!(p instanceof Sym)) {
              throw new SxprError("eval", `macro parameter must be a symbol, got ${format(p)}`);
            }
          }
          const macro = new Macro(expr[1].name, expr[2].map((p) => p.name), expr.slice(3), frame);
          frame.define(expr[1].name, macro);
          return macro;
        }
        case "quasiquote": {
          if (expr.length < 2) {
            throw new SxprError("eval", `quasiquote expects exactly one datum, got ${expr.length - 1}`);
          }
          return resolveQuasiquote(expr[1], frame);
        }
        case "unquote": {
          throw new SxprError("eval", "unquote outside of quasiquote");
        }
        case "for": {
          if (expr.length < 2) {
            throw new SxprError("eval", `for expects at least 2 arguments, got ${expr.length - 1}`);
          }
          const spec = expr[1];
          if (!(Array.isArray(spec) && spec.length === 3 && spec[0] instanceof Sym)) {
            throw new SxprError("eval", `for expects a (symbol start end) binding list, got ${format(spec)}`);
          }
          const start = evalOperand(spec[1], frame);
          const end = evalOperand(spec[2], frame);
          if (!(Number.isInteger(start) && Number.isInteger(end))) {
            throw new SxprError("eval", "for expects integer bounds");
          }
          let root = frame;
          while (root.parent) root = root.parent;
          const scope = new Environment(root);
          let result = false;
          for (let v = start; v < end; v++) {
            scope.define(spec[0].name, v);
            for (let k = 2; k < expr.length; k++) {
              result = evalOperand(expr[k], scope);
            }
          }
          return result;
        }
        case "while": {
          if (expr.length < 2) {
            throw new SxprError("eval", `while expects at least 1 argument, got ${expr.length - 1}`);
          }
          let result = false;
          let iterations = 0;
          for (; ; ) {
            const cond = evalOperand(expr[1], frame);
            if (cond === false) break;
            iterations++;
            if (iterations > MAX_WHILE_ITERATIONS) {
              throw new SxprError("eval", "while exceeded 1000000 iterations");
            }
            result = false;
            for (let k = 2; k < expr.length; k++) {
              result = evalOperand(expr[k], frame);
            }
          }
          return result;
        }
        case "apply": {
          if (expr.length !== 3) throw new SxprError("eval", `apply expects 2 arguments, got ${expr.length - 1}`);
          let fn;
          if (expr[1] instanceof Sym && Object.prototype.hasOwnProperty.call(BUILTIN_TABLE, expr[1].name)) {
            fn = BUILTIN_TABLE[expr[1].name];
          } else if (expr[1] instanceof Sym) {
            fn = frame.get(expr[1].name);
            if (fn === void 0) throw new SxprError("eval", `unbound symbol: ${expr[1].name}`);
          } else if (expr[1] instanceof Closure || typeof expr[1] === "function") {
            fn = expr[1];
          } else {
            fn = evalOperand(expr[1], frame);
          }
          if (!(fn instanceof Closure || typeof fn === "function")) {
            throw new SxprError("eval", `apply expects a function, got ${format(fn)}`);
          }
          const argsValue = evalOperand(expr[2], frame);
          if (!Array.isArray(argsValue)) throw new SxprError("eval", `apply expects a list of arguments, got ${format(argsValue)}`);
          return apply(fn, argsValue, expr[1] instanceof Sym ? expr[1].name : "closure");
        }
        case "try": {
          if (expr.length !== 2) throw new SxprError("eval", `try expects exactly 1 argument, got ${expr.length - 1}`);
          try {
            return evalOperand(expr[1], frame);
          } catch (err) {
            if (err instanceof SxprError) {
              const message = err.phase === "user" ? err.message.slice(err.phase.length + 2) : err.message;
              for (let i = HANDLERS.length - 1; i >= 0; i--) {
                apply(HANDLERS[i], [message]);
              }
              return message;
            }
            return typeof err?.message === "string" ? err.message : String(err);
          }
        }
        case "eval": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `eval expects 1 argument, got ${expr.length - 1}`);
          }
          const value = evalOperand(expr[1], frame);
          if (typeof value === "string") {
            const forms = parseAll(tokenize(value));
            if (forms.length === 0) {
              throw new SxprError("eval", "eval: empty program");
            }
            let result = false;
            for (const form2 of forms) {
              result = evalOperand(form2, frame);
            }
            return result;
          }
          return evalOperand(value, frame);
        }
        case "import": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `import expects 1 argument, got ${expr.length - 1}`);
          }
          const value = evalOperand(expr[1], frame);
          if (typeof value !== "string") {
            throw new SxprError("eval", `import: expects a string path, got ${format(value)}`);
          }
          if (activeImports.includes(value)) {
            throw new SxprError("eval", `import: circular import: ${value}`);
          }
          activeImports.push(value);
          try {
            let source;
            try {
              source = readFileSync(value, "utf8");
            } catch (err) {
              if (err.code === "ENOENT") throw new SxprError("eval", `import: no such file: ${value}`);
              throw new SxprError("eval", `import: ${err.message}`);
            }
            for (const form2 of parseAll(tokenize(source))) {
              evalOperand(form2, frame);
            }
          } finally {
            activeImports.pop();
          }
          return value;
        }
        case "case": {
          if (expr.length < 3) {
            throw new SxprError("eval", "case requires at least 1 clause");
          }
          const key = evalOperand(expr[1], frame);
          let clauses = expr.slice(2);
          if (clauses.length === 1 && Array.isArray(clauses[0]) && clauses[0].length > 0 && clauses[0].every((el) => Array.isArray(el))) {
            clauses = clauses[0];
          }
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError("eval", `case clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === "else" && i !== clauses.length - 1) {
              throw new SxprError("eval", "case: else clause must be last");
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === "else";
            if (isElse || clauseLabels(c).some((label) => deepEqual(key, label))) {
              matched = c;
              break;
            }
          }
          if (matched === null) return false;
          if (matched.length === 1) return false;
          let result = false;
          for (let i = 1; i < matched.length; i++) {
            result = evalOperand(matched[i], frame);
          }
          return result;
        }
        case "do": {
          return evalDo(expr, frame);
        }
        case "yield": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `yield expects 1 argument, got ${expr.length - 1}`);
          }
          throw new SxprError("eval", "yield outside of fiber");
        }
        case "fiber": {
          return makeFiber(expr, frame);
        }
        case "resume": {
          return resumeFiber(expr, frame);
        }
        case "with-output-to-string": {
          if (expr.length < 2) {
            throw new SxprError("eval", "with-output-to-string requires at least 1 body form");
          }
          const prev = getWriteSink();
          const chunks = [];
          setWriteSink((s) => {
            chunks.push(s);
          });
          try {
            for (let i = 1; i < expr.length; i++) {
              evalOperand(expr[i], frame);
            }
          } finally {
            setWriteSink(prev);
          }
          return chunks.join("");
        }
        case "when": {
          if (expr.length < 2) {
            throw new SxprError("eval", `when expects at least 1 argument, got ${expr.length - 1}`);
          }
          if (evalOperand(expr[1], frame) === false) {
            return [];
          }
          if (expr.length === 2) {
            return false;
          }
          for (let i = 2; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "unless": {
          if (expr.length < 2) {
            throw new SxprError("eval", `unless expects at least 1 argument, got ${expr.length - 1}`);
          }
          if (evalOperand(expr[1], frame) !== false) {
            return [];
          }
          if (expr.length === 2) {
            return false;
          }
          for (let i = 2; i <= expr.length - 2; i++) {
            evalOperand(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "define-values": {
          return evalDefineValues(expr, frame);
        }
        case "let-values": {
          return evalLetValues(expr, frame);
        }
        case "with-handlers": {
          return evalWithHandlers(expr, frame);
        }
        case "struct": {
          return evalStruct(expr, frame);
        }
        case "parameterize":
          return evalParameterize(expr, frame);
      }
      continue;
    }
    const operator = Array.isArray(head) ? evalOperand(head, frame) : evaluate(head, frame);
    if (operator instanceof Macro) {
      return expandMacroCall(operator, expr.slice(1), frame);
    }
    const args = expr.slice(1).map((arg) => evalOperand(arg, frame));
    if (operator instanceof Parameter) {
      if (args.length > 1) {
        throw new SxprError("eval", `parameter application expects at most 1 argument, got ${args.length}`);
      }
      if (args.length === 1) operator.value = args[0];
      return operator.value;
    }
    if (operator instanceof Closure) {
      const label = head instanceof Sym ? head.name : "closure";
      if (args.length !== operator.params.length) {
        throw new SxprError("eval", `${label} expects ${operator.params.length} argument(s), got ${args.length}`);
      }
      tailCalls++;
      if (tailCalls > MAX_TAIL_ITERATIONS) {
        throw new SxprError("eval", "maximum recursion depth exceeded");
      }
      frame = new Environment(operator.env);
      operator.params.forEach((p, i) => frame.define(p, args[i]));
      if (operator.body.length === 0) {
        return false;
      }
      for (let i = 0; i <= operator.body.length - 2; i++) {
        evalOperand(operator.body[i], frame);
      }
      expr = operator.body[operator.body.length - 1];
      continue;
    }
    if (typeof operator === "function") {
      return operator(args);
    }
    if (args.length === 0) {
      return head instanceof Sym || Array.isArray(head) ? operator : expr;
    }
    throw new SxprError("eval", `not a function: ${format(operator)}`);
  }
}
function evaluate(exp, env) {
  return runLoop(exp, env);
}
function evalLetStar(expr, frame) {
  if (expr.length < 2) {
    throw new SxprError("eval", `let* expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `let* expects a list of bindings, got ${format(expr[1])}`);
  }
  const scope = new Environment(frame);
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError("eval", `let* binding must be a (symbol expr) pair, got ${format(b)}`);
    }
    scope.define(b[0].name, evalOperand(b[1], scope));
  }
  if (expr.length === 2) {
    return false;
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = evalOperand(expr[i], scope);
  }
  return result;
}
function evalLetRec(expr, frame) {
  if (expr.length < 2) {
    throw new SxprError("eval", `letrec expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `letrec expects a list of bindings, got ${format(expr[1])}`);
  }
  const bindings = expr[1];
  for (const b of bindings) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError("eval", `letrec binding must be a (symbol expr) pair, got ${format(b)}`);
    }
  }
  const scope = new Environment(frame);
  for (const b of bindings) {
    scope.define(b[0].name, false);
  }
  for (const b of bindings) {
    scope.bindings.set(b[0].name, evalOperand(b[1], scope));
  }
  if (expr.length === 2) {
    return false;
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = evalOperand(expr[i], scope);
  }
  return result;
}
function evalDefineValues(expr, frame) {
  if (!(Array.isArray(expr[1]) && expr[1].length > 0 && expr[1].every((s) => s instanceof Sym))) {
    throw new SxprError("eval", `define-values bindings must be a list of symbols, got ${format(expr[1])}`);
  }
  const value = evalOperand(expr[2], frame);
  const names = expr[1].map((s) => s.name);
  if (value instanceof Values) {
    if (value.values.length !== names.length) throw new SxprError("eval", `define-values: expected ${names.length} values, got ${value.values.length}`);
    names.forEach((n, i) => frame.define(n, value.values[i]));
  } else {
    if (names.length !== 1) throw new SxprError("eval", `define-values: expected ${names.length} values, got 1`);
    frame.define(names[0], value);
  }
  return value;
}
function evalLetValues(expr, frame) {
  if (expr.length < 2) throw new SxprError("eval", `let-values expects at least 2 arguments, got ${expr.length - 1}`);
  if (!Array.isArray(expr[1])) throw new SxprError("eval", `let-values expects a list of bindings, got ${format(expr[1])}`);
  const pairs = [];
  for (const b of expr[1]) {
    const isPair = Array.isArray(b) && b.length === 2 && (b[0] instanceof Sym || Array.isArray(b[0]) && b[0].length > 0 && b[0].every((s) => s instanceof Sym));
    if (!isPair) throw new SxprError("eval", `let-values binding must be a ([symbols\u2026] expr) pair, got ${format(b)}`);
    const names = Array.isArray(b[0]) ? b[0].map((s) => s.name) : [b[0].name];
    const value = evalOperand(b[1], frame);
    if (value instanceof Values) {
      if (value.values.length !== names.length) throw new SxprError("eval", `let-values: expected ${names.length} values, got ${value.values.length}`);
      names.forEach((n, i) => pairs.push([n, value.values[i]]));
    } else {
      if (names.length !== 1) throw new SxprError("eval", `let-values: expected ${names.length} values, got 1`);
      pairs.push([names[0], value]);
    }
  }
  if (expr.length === 2) return false;
  const scope = new Environment(frame);
  for (const [name, value] of pairs) scope.define(name, value);
  let result = false;
  for (let i = 2; i < expr.length; i++) result = evalOperand(expr[i], scope);
  return result;
}
function evalWithHandlers(expr, frame) {
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `with-handlers clause must be a (predicate handler) pair, got ${format(expr[1])}`);
  }
  for (const clause of expr[1]) {
    if (!(Array.isArray(clause) && clause.length === 2)) {
      throw new SxprError("eval", `with-handlers clause must be a (predicate handler) pair, got ${format(clause)}`);
    }
  }
  if (expr.length < 3) {
    throw new SxprError("eval", "with-handlers expected a body expression");
  }
  const clauses = expr[1];
  let bodyValue;
  try {
    bodyValue = false;
    for (let i = 2; i < expr.length; i++) {
      bodyValue = evalOperand(expr[i], frame);
    }
  } catch (err) {
    if (!(err instanceof SxprError)) throw err;
    const value = err.value !== void 0 ? err.value : new Exn(err.message);
    for (const clause of clauses) {
      const pred = evalOperand(clause[0], frame);
      if (apply(pred, [value]) !== false) {
        const handler = evalOperand(clause[1], frame);
        return apply(handler, [value]);
      }
    }
    throw err;
  }
  return bodyValue;
}
function evalStruct(expr, frame) {
  if (!(expr[1] instanceof Sym)) {
    throw new SxprError("eval", `struct name must be a symbol, got ${format(expr[1])}`);
  }
  if (!Array.isArray(expr[2])) {
    throw new SxprError("eval", `struct field list must be a list of symbols, got ${format(expr[2])}`);
  }
  for (const f of expr[2]) {
    if (!(f instanceof Sym)) {
      throw new SxprError("eval", `struct field must be a symbol, got ${format(f)}`);
    }
  }
  const seen = /* @__PURE__ */ new Set();
  for (const f of expr[2]) {
    if (seen.has(f.name)) throw new SxprError("eval", `struct field duplicated: ${f.name}`);
    seen.add(f.name);
  }
  const name = expr[1].name;
  const fields = expr[2].map((f) => f.name);
  const ctor = (args) => {
    if (args.length !== fields.length) {
      throw new SxprError("builtin", `${name} expects ${fields.length} argument${fields.length === 1 ? "" : "s"}, got ${args.length}`);
    }
    return new Struct(name, args.slice());
  };
  const predicate = (args) => {
    if (args.length !== 1) {
      throw new SxprError("builtin", `${name}? expects 1 argument, got ${args.length}`);
    }
    return args[0] instanceof Struct && args[0].name === name;
  };
  frame.define(name, ctor);
  frame.define(`${name}?`, predicate);
  fields.forEach((field, i) => {
    const accessorName = `${name}-${field}`;
    frame.define(accessorName, (args) => {
      if (args.length !== 1) {
        throw new SxprError("builtin", `${accessorName} expects 1 argument, got ${args.length}`);
      }
      const v = args[0];
      if (!(v instanceof Struct) || v.name !== name) {
        throw new SxprError("builtin", `${accessorName} expects a ${name}, got ${format(v)}`);
      }
      return v.fields[i];
    });
    const mutatorName = `set-${name}-${field}!`;
    frame.define(mutatorName, (args) => {
      if (args.length !== 2) {
        throw new SxprError("builtin", `${mutatorName} expects 2 arguments, got ${args.length}`);
      }
      const v = args[0];
      if (!(v instanceof Struct) || v.name !== name) {
        throw new SxprError("builtin", `${mutatorName} expects a ${name}, got ${format(v)}`);
      }
      v.fields[i] = args[1];
      return args[1];
    });
  });
  return ctor;
}
function evalParameterize(expr, frame) {
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `parameterize bindings must be a list of (parameter value) pairs, got ${format(expr[1])}`);
  }
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2)) {
      throw new SxprError("eval", `parameterize binding must be a (parameter value) pair, got ${format(b)}`);
    }
  }
  if (expr.length < 3) {
    throw new SxprError("eval", "parameterize expected a body expression");
  }
  const pairs = [];
  for (const b of expr[1]) {
    const param = evalOperand(b[0], frame);
    if (!(param instanceof Parameter)) {
      throw new SxprError("eval", `parameterize: expected a parameter, got ${format(param)}`);
    }
    pairs.push([param, evalOperand(b[1], frame)]);
  }
  const restore = [];
  for (const [param, value] of pairs) {
    restore.push([param, param.value]);
    param.value = value;
  }
  try {
    let bodyValue = false;
    for (let i = 2; i < expr.length; i++) {
      bodyValue = evalOperand(expr[i], frame);
    }
    return bodyValue;
  } finally {
    for (let i = restore.length - 1; i >= 0; i--) {
      restore[i][0].value = restore[i][1];
    }
  }
}
function evalDo(expr, frame) {
  const bindings = expr[1];
  if (!Array.isArray(bindings)) {
    throw new SxprError("eval", "do: binding must be (var init) or (var init step)");
  }
  for (const b of bindings) {
    if (!(Array.isArray(b) && (b.length === 2 || b.length === 3) && b[0] instanceof Sym)) {
      throw new SxprError("eval", "do: binding must be (var init) or (var init step)");
    }
  }
  const testClause = expr[2];
  if (!(Array.isArray(testClause) && testClause.length >= 1)) {
    throw new SxprError("eval", "do: test clause must be a list");
  }
  let root = frame;
  while (root.parent) root = root.parent;
  let scope = new Environment(root);
  for (const b of bindings) {
    scope.define(b[0].name, evalOperand(b[1], frame));
  }
  let iterations = 0;
  for (; ; ) {
    iterations++;
    if (iterations > MAX_DO_ITERATIONS) {
      throw new SxprError("eval", "do exceeded 1000000 iterations");
    }
    if (evalOperand(testClause[0], scope) !== false) {
      let result = false;
      for (let i = 1; i < testClause.length; i++) {
        result = evalOperand(testClause[i], scope);
      }
      return result;
    }
    for (let k = 3; k < expr.length; k++) {
      evalOperand(expr[k], scope);
    }
    const next = [];
    for (const b of bindings) {
      next.push(b.length === 3 ? [b[0].name, evalOperand(b[2], scope)] : [b[0].name, scope.get(b[0].name)]);
    }
    scope = new Environment(root);
    for (const [name, value] of next) scope.define(name, value);
  }
}
function makeFiber(expr, frame) {
  const forms = expr.slice(1);
  let root = frame;
  while (root.parent) root = root.parent;
  return new Fiber(forms, root, fiberBodyGen(forms, root));
}
function resumeFiber(expr, frame) {
  if (expr.length !== 2) {
    throw new SxprError("eval", `resume expects 1 argument, got ${expr.length - 1}`);
  }
  const value = evalOperand(expr[1], frame);
  if (!(value instanceof Fiber)) {
    throw new SxprError("eval", `resume expects a fiber, got ${format(value)}`);
  }
  if (value === activeFiber) {
    throw new SxprError("eval", "resume: fiber is already running");
  }
  if (value.state === "done") {
    throw new SxprError("eval", "resume: fiber is exhausted");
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
    value.state = "done";
    return it.value;
  }
  value.state = "suspended";
  return it.value;
}
function expandMacroCall(macro, argDatums, callFrame) {
  const root = expansionChain === null;
  if (root) expansionChain = { count: 0 };
  try {
    if (argDatums.length !== macro.params.length) {
      throw new SxprError("eval", `macro ${macro.name} expects ${macro.params.length} argument(s), got ${argDatums.length}`);
    }
    if (expansionChain.count >= MAX_MACRO_EXPANSIONS) {
      throw new SxprError("macro", "macro expansion limit exceeded");
    }
    expansionChain.count++;
    const scope = new Environment(macro.env);
    macro.params.forEach((p, i) => scope.define(p, argDatums[i]));
    let template = false;
    for (const form of macro.body) {
      template = runLoop(form, scope);
    }
    return runLoop(template, callFrame);
  } finally {
    if (root) expansionChain = null;
  }
}
function apply(fn, args, label = "closure") {
  if (typeof fn === "function") {
    return fn(args);
  }
  if (fn instanceof Closure) {
    if (args.length !== fn.params.length) {
      throw new SxprError("eval", `${label} expects ${fn.params.length} argument(s), got ${args.length}`);
    }
    if (depth >= MAX_DEPTH) {
      throw new SxprError("eval", "maximum recursion depth exceeded");
    }
    depth++;
    try {
      const frame = new Environment(fn.env);
      fn.params.forEach((p, i) => frame.define(p, args[i]));
      let result = false;
      for (const form of fn.body) {
        result = runLoop(form, frame);
      }
      return result;
    } finally {
      depth--;
    }
  }
  throw new SxprError("eval", `not a function: ${format(fn)}`);
}
function evalProgram(forms, env) {
  return forms.map((form) => evaluate(form, env));
}
function* evalGen(exp, env) {
  let expr = exp;
  let frame = env;
  let tailCalls = 0;
  for (; ; ) {
    if (typeof expr === "number" || typeof expr === "string" || typeof expr === "boolean") {
      return expr;
    }
    if (expr instanceof Sym) {
      return frame.get(expr.name);
    }
    if (expr instanceof Closure) {
      return expr;
    }
    if (!Array.isArray(expr)) {
      throw new SxprError("eval", `cannot evaluate: ${format(expr)}`);
    }
    const head = expr[0];
    if (head instanceof Sym && SPECIAL_FORMS.includes(head.name)) {
      const form = head.name;
      switch (form) {
        case "define": {
          if (Array.isArray(expr[1])) {
            checkParams(expr[1]);
            const name = expr[1][0].name;
            const params = expr[1].slice(1).map((p) => p.name);
            const closure = new Closure(params, expr.slice(2), frame);
            frame.define(name, closure);
            return closure;
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          const value = yield* evalOperandGen(expr[2], frame);
          frame.define(expr[1].name, value);
          return value;
        }
        case "lambda": {
          if (!Array.isArray(expr[1])) {
            throw new SxprError("eval", `define parameter must be a symbol, got ${format(expr[1])}`);
          }
          checkParams(expr[1]);
          return new Closure(expr[1].map((p) => p.name), expr.slice(2), frame);
        }
        case "quote": {
          if (expr.length < 2) {
            throw new SxprError("eval", `quote expects exactly one datum, got ${expr.length - 1}`);
          }
          return expr[1];
        }
        case "set!": {
          if (expr.length !== 3) {
            throw new SxprError("eval", `set! expects 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `set! expects a symbol as its first argument, got ${format(expr[1])}`);
          }
          const value = yield* evalOperandGen(expr[2], frame);
          let owner = frame;
          while (owner && !owner.bindings.has(expr[1].name)) {
            owner = owner.parent;
          }
          if (!owner) {
            throw new SxprError("eval", `set!: unbound symbol: ${expr[1].name}`);
          }
          owner.bindings.set(expr[1].name, value);
          return value;
        }
        case "if": {
          const argc = expr.length - 1;
          if (argc !== 2 && argc !== 3) {
            throw new SxprError("eval", `if expects 2 or 3 arguments, got ${argc}`);
          }
          if ((yield* evalOperandGen(expr[1], frame)) !== false) {
            expr = expr[2];
          } else if (argc === 3) {
            expr = expr[3];
          } else {
            return false;
          }
          break;
        }
        case "begin": {
          if (expr.length === 1) {
            return false;
          }
          for (let i = 1; i <= expr.length - 2; i++) {
            yield* evalOperandGen(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "let": {
          if (expr.length < 2) {
            throw new SxprError("eval", `let expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!Array.isArray(expr[1])) {
            throw new SxprError("eval", `let expects a list of bindings, got ${format(expr[1])}`);
          }
          const pairs = [];
          for (const b of expr[1]) {
            if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
              throw new SxprError("eval", `let binding must be a (symbol expr) pair, got ${format(b)}`);
            }
            pairs.push([b[0].name, yield* evalOperandGen(b[1], frame)]);
          }
          if (expr.length === 2) {
            return false;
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
        case "let*": {
          return yield* evalLetStarGen(expr, frame);
        }
        case "letrec": {
          return yield* evalLetRecGen(expr, frame);
        }
        case "cond": {
          if (expr.length < 2) {
            throw new SxprError("eval", `cond expects at least 1 argument, got ${expr.length - 1}`);
          }
          const clauses = expr.slice(1);
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError("eval", `cond clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === "else" && i !== clauses.length - 1) {
              throw new SxprError("eval", "cond: else clause must be last");
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === "else";
            if (isElse || (yield* evalOperandGen(c[0], frame)) !== false) {
              matched = c;
              break;
            }
          }
          if (matched === null || matched.length === 1) {
            return false;
          }
          for (let i = 1; i <= matched.length - 2; i++) {
            yield* evalOperandGen(matched[i], frame);
          }
          expr = matched[matched.length - 1];
          continue;
        }
        case "macro": {
          if (expr.length < 3) {
            throw new SxprError("eval", `macro expects at least 2 arguments, got ${expr.length - 1}`);
          }
          if (!(expr[1] instanceof Sym)) {
            throw new SxprError("eval", `macro name must be a symbol, got ${format(expr[1])}`);
          }
          if (!Array.isArray(expr[2])) {
            throw new SxprError("eval", `macro parameter list must be a list, got ${format(expr[2])}`);
          }
          for (const p of expr[2]) {
            if (!(p instanceof Sym)) {
              throw new SxprError("eval", `macro parameter must be a symbol, got ${format(p)}`);
            }
          }
          const macro = new Macro(expr[1].name, expr[2].map((p) => p.name), expr.slice(3), frame);
          frame.define(expr[1].name, macro);
          return macro;
        }
        case "quasiquote": {
          if (expr.length < 2) {
            throw new SxprError("eval", `quasiquote expects exactly one datum, got ${expr.length - 1}`);
          }
          return yield* resolveQuasiquoteGen(expr[1], frame);
        }
        case "unquote": {
          throw new SxprError("eval", "unquote outside of quasiquote");
        }
        case "for": {
          if (expr.length < 2) {
            throw new SxprError("eval", `for expects at least 2 arguments, got ${expr.length - 1}`);
          }
          const spec = expr[1];
          if (!(Array.isArray(spec) && spec.length === 3 && spec[0] instanceof Sym)) {
            throw new SxprError("eval", `for expects a (symbol start end) binding list, got ${format(spec)}`);
          }
          const start = yield* evalOperandGen(spec[1], frame);
          const end = yield* evalOperandGen(spec[2], frame);
          if (!(Number.isInteger(start) && Number.isInteger(end))) {
            throw new SxprError("eval", "for expects integer bounds");
          }
          let root = frame;
          while (root.parent) root = root.parent;
          const scope = new Environment(root);
          let result = false;
          for (let v = start; v < end; v++) {
            scope.define(spec[0].name, v);
            for (let k = 2; k < expr.length; k++) {
              result = yield* evalOperandGen(expr[k], scope);
            }
          }
          return result;
        }
        case "while": {
          if (expr.length < 2) {
            throw new SxprError("eval", `while expects at least 1 argument, got ${expr.length - 1}`);
          }
          let result = false;
          let iterations = 0;
          for (; ; ) {
            const cond = yield* evalOperandGen(expr[1], frame);
            if (cond === false) break;
            iterations++;
            if (iterations > MAX_WHILE_ITERATIONS) {
              throw new SxprError("eval", "while exceeded 1000000 iterations");
            }
            result = false;
            for (let k = 2; k < expr.length; k++) {
              result = yield* evalOperandGen(expr[k], frame);
            }
          }
          return result;
        }
        case "apply": {
          if (expr.length !== 3) throw new SxprError("eval", `apply expects 2 arguments, got ${expr.length - 1}`);
          let fn;
          if (expr[1] instanceof Sym && Object.prototype.hasOwnProperty.call(BUILTIN_TABLE, expr[1].name)) {
            fn = BUILTIN_TABLE[expr[1].name];
          } else if (expr[1] instanceof Sym) {
            fn = frame.get(expr[1].name);
            if (fn === void 0) throw new SxprError("eval", `unbound symbol: ${expr[1].name}`);
          } else if (expr[1] instanceof Closure || typeof expr[1] === "function") {
            fn = expr[1];
          } else {
            fn = yield* evalOperandGen(expr[1], frame);
          }
          if (!(fn instanceof Closure || typeof fn === "function")) {
            throw new SxprError("eval", `apply expects a function, got ${format(fn)}`);
          }
          const argsValue = yield* evalOperandGen(expr[2], frame);
          if (!Array.isArray(argsValue)) throw new SxprError("eval", `apply expects a list of arguments, got ${format(argsValue)}`);
          return apply(fn, argsValue, expr[1] instanceof Sym ? expr[1].name : "closure");
        }
        case "try": {
          if (expr.length !== 2) throw new SxprError("eval", `try expects exactly 1 argument, got ${expr.length - 1}`);
          try {
            return yield* evalOperandGen(expr[1], frame);
          } catch (err) {
            if (err instanceof SxprError) {
              const message = err.phase === "user" ? err.message.slice(err.phase.length + 2) : err.message;
              for (let i = HANDLERS.length - 1; i >= 0; i--) {
                apply(HANDLERS[i], [message]);
              }
              return message;
            }
            return typeof err?.message === "string" ? err.message : String(err);
          }
        }
        case "eval": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `eval expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
          if (typeof value === "string") {
            const forms = parseAll(tokenize(value));
            if (forms.length === 0) {
              throw new SxprError("eval", "eval: empty program");
            }
            let result = false;
            for (const form2 of forms) {
              result = yield* evalOperandGen(form2, frame);
            }
            return result;
          }
          return yield* evalOperandGen(value, frame);
        }
        case "import": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `import expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
          if (typeof value !== "string") {
            throw new SxprError("eval", `import: expects a string path, got ${format(value)}`);
          }
          if (activeImports.includes(value)) {
            throw new SxprError("eval", `import: circular import: ${value}`);
          }
          activeImports.push(value);
          try {
            let source;
            try {
              source = readFileSync(value, "utf8");
            } catch (err) {
              if (err.code === "ENOENT") throw new SxprError("eval", `import: no such file: ${value}`);
              throw new SxprError("eval", `import: ${err.message}`);
            }
            for (const form2 of parseAll(tokenize(source))) {
              yield* evalOperandGen(form2, frame);
            }
          } finally {
            activeImports.pop();
          }
          return value;
        }
        case "case": {
          if (expr.length < 3) {
            throw new SxprError("eval", "case requires at least 1 clause");
          }
          const key = yield* evalOperandGen(expr[1], frame);
          let clauses = expr.slice(2);
          if (clauses.length === 1 && Array.isArray(clauses[0]) && clauses[0].length > 0 && clauses[0].every((el) => Array.isArray(el))) {
            clauses = clauses[0];
          }
          for (let i = 0; i < clauses.length; i++) {
            const c = clauses[i];
            if (!(Array.isArray(c) && c.length > 0)) {
              throw new SxprError("eval", `case clause must be a list, got ${format(c)}`);
            }
            if (c[0] instanceof Sym && c[0].name === "else" && i !== clauses.length - 1) {
              throw new SxprError("eval", "case: else clause must be last");
            }
          }
          let matched = null;
          for (const c of clauses) {
            const isElse = c[0] instanceof Sym && c[0].name === "else";
            if (isElse || clauseLabels(c).some((label) => deepEqual(key, label))) {
              matched = c;
              break;
            }
          }
          if (matched === null) return false;
          if (matched.length === 1) return false;
          let result = false;
          for (let i = 1; i < matched.length; i++) {
            result = yield* evalOperandGen(matched[i], frame);
          }
          return result;
        }
        case "do": {
          return yield* evalDoGen(expr, frame);
        }
        case "yield": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `yield expects 1 argument, got ${expr.length - 1}`);
          }
          const v = yield* evalOperandGen(expr[1], frame);
          yield v;
          return v;
        }
        case "fiber": {
          const forms = expr.slice(1);
          let root = frame;
          while (root.parent) root = root.parent;
          return new Fiber(forms, root, fiberBodyGen(forms, root));
        }
        case "resume": {
          if (expr.length !== 2) {
            throw new SxprError("eval", `resume expects 1 argument, got ${expr.length - 1}`);
          }
          const value = yield* evalOperandGen(expr[1], frame);
          if (!(value instanceof Fiber)) {
            throw new SxprError("eval", `resume expects a fiber, got ${format(value)}`);
          }
          if (value === activeFiber) {
            throw new SxprError("eval", "resume: fiber is already running");
          }
          if (value.state === "done") {
            throw new SxprError("eval", "resume: fiber is exhausted");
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
            value.state = "done";
            return it.value;
          }
          value.state = "suspended";
          return it.value;
        }
        case "with-output-to-string": {
          if (expr.length < 2) {
            throw new SxprError("eval", "with-output-to-string requires at least 1 body form");
          }
          const prev = getWriteSink();
          const chunks = [];
          setWriteSink((s) => {
            chunks.push(s);
          });
          try {
            for (let i = 1; i < expr.length; i++) {
              yield* evalOperandGen(expr[i], frame);
            }
          } finally {
            setWriteSink(prev);
          }
          return chunks.join("");
        }
        case "when": {
          if (expr.length < 2) {
            throw new SxprError("eval", `when expects at least 1 argument, got ${expr.length - 1}`);
          }
          if ((yield* evalOperandGen(expr[1], frame)) === false) {
            return [];
          }
          if (expr.length === 2) {
            return false;
          }
          for (let i = 2; i <= expr.length - 2; i++) {
            yield* evalOperandGen(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "unless": {
          if (expr.length < 2) {
            throw new SxprError("eval", `unless expects at least 1 argument, got ${expr.length - 1}`);
          }
          if ((yield* evalOperandGen(expr[1], frame)) !== false) {
            return [];
          }
          if (expr.length === 2) {
            return false;
          }
          for (let i = 2; i <= expr.length - 2; i++) {
            yield* evalOperandGen(expr[i], frame);
          }
          expr = expr[expr.length - 1];
          continue;
        }
        case "define-values":
          return evalDefineValues(expr, frame);
        // v0.70 mirror — plain function (a yield inside throws `eval: yield outside of fiber`)
        case "let-values":
          return evalLetValues(expr, frame);
        // v0.70 mirror — plain function
        case "with-handlers":
          return evalWithHandlers(expr, frame);
        // v0.71 mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary, same class as the v0.70 mirrors)
        case "struct":
          return evalStruct(expr, frame);
        // v0.72 mirror — plain function (a yield inside throws `eval: yield outside of fiber` — the v0.9 class boundary, same class as the v0.70/v0.71 mirrors)
        case "parameterize":
          return evalParameterize(expr, frame);
      }
      continue;
    }
    const operator = Array.isArray(head) ? yield* evalOperandGen(head, frame) : yield* evalGen(head, frame);
    if (operator instanceof Macro) {
      return expandMacroCall(operator, expr.slice(1), frame);
    }
    const args = [];
    for (const arg of expr.slice(1)) {
      args.push(yield* evalOperandGen(arg, frame));
    }
    if (operator instanceof Parameter) {
      if (args.length > 1) {
        throw new SxprError("eval", `parameter application expects at most 1 argument, got ${args.length}`);
      }
      if (args.length === 1) operator.value = args[0];
      return operator.value;
    }
    if (operator instanceof Closure) {
      const label = head instanceof Sym ? head.name : "closure";
      if (args.length !== operator.params.length) {
        throw new SxprError("eval", `${label} expects ${operator.params.length} argument(s), got ${args.length}`);
      }
      tailCalls++;
      if (tailCalls > MAX_TAIL_ITERATIONS) {
        throw new SxprError("eval", "maximum recursion depth exceeded");
      }
      frame = new Environment(operator.env);
      operator.params.forEach((p, i) => frame.define(p, args[i]));
      if (operator.body.length === 0) {
        return false;
      }
      for (let i = 0; i <= operator.body.length - 2; i++) {
        yield* evalOperandGen(operator.body[i], frame);
      }
      expr = operator.body[operator.body.length - 1];
      continue;
    }
    if (typeof operator === "function") {
      return operator(args);
    }
    if (args.length === 0) {
      return head instanceof Sym || Array.isArray(head) ? operator : expr;
    }
    throw new SxprError("eval", `not a function: ${format(operator)}`);
  }
}
function* evalOperandGen(exp, env) {
  if (depth >= MAX_DEPTH) {
    throw new SxprError("eval", "maximum recursion depth exceeded");
  }
  depth++;
  try {
    return yield* evalGen(exp, env);
  } finally {
    depth--;
  }
}
function* resolveQuasiquoteGen(node, env) {
  if (Array.isArray(node)) {
    if (node[0] instanceof Sym && node[0].name === "unquote" && node.length >= 2) {
      return yield* evalOperandGen(node[1], env);
    }
    if (node[0] instanceof Sym && node[0].name === "quasiquote" && node.length >= 2) {
      return [new Sym("quasiquote"), yield* resolveQuasiquoteGen(node[1], env)];
    }
    const out = [];
    for (const el of node) {
      out.push(yield* resolveQuasiquoteGen(el, env));
    }
    return out;
  }
  return node;
}
function* evalDoGen(expr, env) {
  const bindings = expr[1];
  if (!Array.isArray(bindings)) {
    throw new SxprError("eval", "do: binding must be (var init) or (var init step)");
  }
  for (const b of bindings) {
    if (!(Array.isArray(b) && (b.length === 2 || b.length === 3) && b[0] instanceof Sym)) {
      throw new SxprError("eval", "do: binding must be (var init) or (var init step)");
    }
  }
  const testClause = expr[2];
  if (!(Array.isArray(testClause) && testClause.length >= 1)) {
    throw new SxprError("eval", "do: test clause must be a list");
  }
  let root = env;
  while (root.parent) root = root.parent;
  let scope = new Environment(root);
  for (const b of bindings) {
    scope.define(b[0].name, yield* evalOperandGen(b[1], env));
  }
  let iterations = 0;
  for (; ; ) {
    iterations++;
    if (iterations > MAX_DO_ITERATIONS) {
      throw new SxprError("eval", "do exceeded 1000000 iterations");
    }
    if ((yield* evalOperandGen(testClause[0], scope)) !== false) {
      let result = false;
      for (let i = 1; i < testClause.length; i++) {
        result = yield* evalOperandGen(testClause[i], scope);
      }
      return result;
    }
    for (let k = 3; k < expr.length; k++) {
      yield* evalOperandGen(expr[k], scope);
    }
    const next = [];
    for (const b of bindings) {
      next.push(b.length === 3 ? [b[0].name, yield* evalOperandGen(b[2], scope)] : [b[0].name, scope.get(b[0].name)]);
    }
    scope = new Environment(root);
    for (const [name, value] of next) scope.define(name, value);
  }
}
function* evalLetStarGen(expr, env) {
  if (expr.length < 2) {
    throw new SxprError("eval", `let* expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `let* expects a list of bindings, got ${format(expr[1])}`);
  }
  const scope = new Environment(env);
  for (const b of expr[1]) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError("eval", `let* binding must be a (symbol expr) pair, got ${format(b)}`);
    }
    scope.define(b[0].name, yield* evalOperandGen(b[1], scope));
  }
  if (expr.length === 2) {
    return false;
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = yield* evalOperandGen(expr[i], scope);
  }
  return result;
}
function* evalLetRecGen(expr, env) {
  if (expr.length < 2) {
    throw new SxprError("eval", `letrec expects at least 2 arguments, got ${expr.length - 1}`);
  }
  if (!Array.isArray(expr[1])) {
    throw new SxprError("eval", `letrec expects a list of bindings, got ${format(expr[1])}`);
  }
  const bindings = expr[1];
  for (const b of bindings) {
    if (!(Array.isArray(b) && b.length === 2 && b[0] instanceof Sym)) {
      throw new SxprError("eval", `letrec binding must be a (symbol expr) pair, got ${format(b)}`);
    }
  }
  const scope = new Environment(env);
  for (const b of bindings) {
    scope.define(b[0].name, false);
  }
  for (const b of bindings) {
    scope.bindings.set(b[0].name, yield* evalOperandGen(b[1], scope));
  }
  if (expr.length === 2) {
    return false;
  }
  let result = false;
  for (let i = 2; i < expr.length; i++) {
    result = yield* evalOperandGen(expr[i], scope);
  }
  return result;
}
function* fiberBodyGen(forms, env) {
  let result = false;
  for (const form of forms) {
    result = yield* evalGen(form, env);
  }
  return result;
}

// src/builtins.js
function checkNumber(op, v) {
  if (typeof v !== "number") {
    throw new SxprError("eval", `${op} expects a number, got ${format(v)}`);
  }
  return v;
}
function checkArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError("eval", `${name} expects ${n} argument${n === 1 ? "" : "s"}, got ${args.length}`);
  }
}
function fold(op, args) {
  if (args.length === 0) {
    throw new SxprError("eval", `${op} expects at least 1 argument, got 0`);
  }
  args.forEach((v) => checkNumber(op, v));
  if (op === "+") return args.reduce((a, b) => a + b);
  if (op === "*") return args.reduce((a, b) => a * b);
  if (op === "-") return args.length === 1 ? -args[0] : args.reduce((a, b) => a - b);
  return args.length === 1 ? 1 / args[0] : args.reduce((a, b) => a / b);
}
function compare(op, args) {
  if (args.length !== 2) {
    throw new SxprError("eval", `${op} expects 2 arguments, got ${args.length}`);
  }
  const [a, b] = args;
  checkNumber(op, a);
  checkNumber(op, b);
  switch (op) {
    case "=":
      return a === b;
    case "<":
      return a < b;
    case ">":
      return a > b;
    case "<=":
      return a <= b;
    default:
      return a >= b;
  }
}
function listOp(name, fn) {
  return (args) => {
    checkArity(name, args, 1);
    return fn(args[0]);
  };
}
function carFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "car: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `car expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `car expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError("eval", "car: empty list");
  return v[0];
}
function cdrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cdr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cdr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cdr expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError("eval", "cdr: empty list");
  return v.slice(1);
}
function consFn(args) {
  checkArity("cons", args, 2);
  const [a, b] = args;
  if (!Array.isArray(b)) {
    throw new SxprError("eval", `cons expects a list as its second argument, got ${format(b)}`);
  }
  if (a === b.length) {
    throw new SxprError("eval", `cons expects a list as its second argument, got ${format(a)}`);
  }
  return [a, ...b];
}
function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError("builtin", `${name} expects ${n} argument${n === 1 ? "" : "s"}, got ${args.length}`);
  }
}
function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError("builtin", `${name} expects ${n} argument${n === 1 ? "" : "s"}, got ${args.length}`);
  }
}
function checkString(name, v) {
  if (typeof v !== "string") {
    throw new SxprError("builtin", `${name} expects a string, got ${format(v)}`);
  }
}
function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError("builtin", `${name} expects a list${pos ? ` as its ${pos} argument` : ""}, got ${format(v)}`);
  }
}
function checkFunction(name, v) {
  const isFunc = typeof v === "function" || v && typeof v === "object" && Array.isArray(v.params);
  if (!isFunc) {
    throw new SxprError("builtin", `${name} expects a function as its first argument, got ${format(v)}`);
  }
}
function renderArg(v) {
  return typeof v === "string" ? JSON.stringify(v) : format(v);
}
function checkNumbers(name, args) {
  for (const v of args) {
    if (typeof v !== "number") throw new SxprError("builtin", `${name} expects numbers, got ${renderArg(v)}`);
  }
}
function typeName(v) {
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "string";
  if (typeof v === "boolean") return "boolean";
  if (v instanceof Sym) return "symbol";
  if (Array.isArray(v)) return "list";
  if (v instanceof Closure) return "closure";
  if (v instanceof Macro) return "macro";
  if (v instanceof Fiber) return "fiber";
  if (v instanceof Watcher) return "watcher";
  if (typeof v === "function") return "builtin";
  return "unknown";
}
function stableMergeSort(arr, less) {
  if (arr.length <= 1) return arr.slice();
  const mid = Math.floor(arr.length / 2);
  const left = stableMergeSort(arr.slice(0, mid), less);
  const right = stableMergeSort(arr.slice(mid), less);
  const out = new Array(arr.length);
  let i = 0, j = 0, k = 0;
  while (i < left.length && j < right.length) {
    out[k++] = less(right[j], left[i]) ? right[j++] : left[i++];
  }
  while (i < left.length) out[k++] = left[i++];
  while (j < right.length) out[k++] = right[j++];
  return out;
}
var write = (s) => process.stdout.write(s);
var installedEnv = null;
function getWriteSink() {
  return write;
}
function setWriteSink(fn) {
  write = fn;
}
var HANDLERS = [];
function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
  if (a instanceof Bytes && b instanceof Bytes) {
    return a.data.length === b.data.length && a.data.every((byte, i) => byte === b.data[i]);
  }
  return false;
}
function strCompare(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `${name} expects 2 arguments, got ${args.length}`);
    const [a, b] = args;
    if (typeof a !== "string" || typeof b !== "string") {
      throw new SxprError("builtin", `${name} expects two strings, got ${format(typeof a === "string" ? b : a)}`);
    }
    return fn(a, b);
  };
}
var gensymCounter = 0;
function normalizeKey(v) {
  if (typeof v === "number") return `num:${String(v)}`;
  if (typeof v === "string") return `str:${v}`;
  if (typeof v === "boolean") return `bool:${v ? "#t" : "#f"}`;
  if (v instanceof Sym) return `sym:${v.name}`;
  throw new SxprError("builtin", `hash-set!: unsupported key type: ${format(v)}`);
}
function checkVectorArg(name, v) {
  if (!(v instanceof Vector)) throw new SxprError("builtin", `${name} expects a vector, got ${format(v)}`);
}
function checkVectorIndex(name, v) {
  if (!Number.isInteger(v)) throw new SxprError("builtin", `${name} expects an integer index, got ${format(v)}`);
}
function checkVectorRange(name, i, len) {
  if (i < 0 || i >= len) throw new SxprError("builtin", `${name}: index out of range: ${format(i)}`);
}
var hashFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `hash expects 0 arguments, got ${args.length}`);
  return new HashMap();
};
var hashSetFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `hash-set! expects 3 arguments, got ${args.length}`);
  const [h, k, v] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-set! expects a hash map, got ${format(h)}`);
  h.map.set(normalizeKey(k), [k, v]);
  return h;
};
var hashRefFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `hash-ref expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-ref expects a hash map, got ${format(h)}`);
  const entry = h.map.get(normalizeKey(k));
  return entry === void 0 ? false : entry[1];
};
var hashHasFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `hash-has? expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-has? expects a hash map, got ${format(h)}`);
  return h.map.has(normalizeKey(k));
};
var hashSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-size expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-size expects a hash map, got ${format(h)}`);
  return h.map.size;
};
var hashToListFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash->list expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash->list expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => [k, v]);
};
var equalFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `equal? expects 2 arguments, got ${args.length}`);
  return deepEqual(args[0], args[1]);
};
var vectorFn = (args) => new Vector([...args]);
var vectorRefFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-ref expects 2 arguments, got ${args.length}`);
  const [v, i] = args;
  checkVectorArg("vector-ref", v);
  checkVectorIndex("vector-ref", i);
  checkVectorRange("vector-ref", i, v.items.length);
  return v.items[i];
};
var vectorSetFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `vector-set! expects 3 arguments, got ${args.length}`);
  const [v, i, x] = args;
  checkVectorArg("vector-set!", v);
  checkVectorIndex("vector-set!", i);
  checkVectorRange("vector-set!", i, v.items.length);
  v.items[i] = x;
  return v;
};
var vectorLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `vector-length expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg("vector-length", v);
  return v.items.length;
};
var vectorToListFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `vector->list expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg("vector->list", v);
  return v.items.slice();
};
var listToVectorFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `list->vector expects 1 argument, got ${args.length}`);
  const [l] = args;
  if (!Array.isArray(l)) throw new SxprError("builtin", `list->vector expects a list, got ${format(l)}`);
  return new Vector(l.slice());
};
var vectorQFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `vector? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Vector;
};
var handlerPushFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `handler-push! expects 1 argument, got ${args.length}`);
  const [f] = args;
  if (!(typeof f === "function" || f instanceof Closure)) {
    throw new SxprError("builtin", `handler-push! expects a function, got ${format(f)}`);
  }
  HANDLERS.push(f);
  return f;
};
var handlerPopFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `handler-pop! expects 0 arguments, got ${args.length}`);
  return HANDLERS.length === 0 ? false : HANDLERS.shift();
};
var handlerCountFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `handler-count expects 0 arguments, got ${args.length}`);
  return HANDLERS.length;
};
function checkNumberB(name, v) {
  if (typeof v !== "number") throw new SxprError("builtin", `${name} expects a number, got ${format(v)}`);
}
function checkIntegerB(name, v) {
  if (!Number.isInteger(v)) throw new SxprError("builtin", `${name} expects an integer, got ${format(v)}`);
}
var floorFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `floor expects 1 argument, got ${args.length}`);
  checkNumberB("floor", args[0]);
  return Math.floor(args[0]);
};
var ceilFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `ceil expects 1 argument, got ${args.length}`);
  checkNumberB("ceil", args[0]);
  return Math.ceil(args[0]);
};
var roundFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `round expects 1 argument, got ${args.length}`);
  checkNumberB("round", args[0]);
  return Math.round(args[0]);
};
var sqrtFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `sqrt expects 1 argument, got ${args.length}`);
  checkNumberB("sqrt", args[0]);
  if (args[0] < 0) throw new SxprError("builtin", `sqrt: domain error: ${format(args[0])}`);
  return Math.sqrt(args[0]);
};
var exptFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `expt expects 2 arguments, got ${args.length}`);
  checkNumberB("expt", args[0]);
  checkNumberB("expt", args[1]);
  return Math.pow(args[0], args[1]);
};
var evenFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `even? expects 1 argument, got ${args.length}`);
  checkIntegerB("even?", args[0]);
  return args[0] % 2 === 0;
};
var oddFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `odd? expects 1 argument, got ${args.length}`);
  checkIntegerB("odd?", args[0]);
  return args[0] % 2 !== 0;
};
var zeroFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `zero? expects 1 argument, got ${args.length}`);
  checkNumberB("zero?", args[0]);
  return args[0] === 0;
};
var positiveFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `positive? expects 1 argument, got ${args.length}`);
  checkNumberB("positive?", args[0]);
  return args[0] > 0;
};
var negativeFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `negative? expects 1 argument, got ${args.length}`);
  checkNumberB("negative?", args[0]);
  return args[0] < 0;
};
var appendFn = (args) => {
  for (const v of args) {
    if (!Array.isArray(v)) throw new SxprError("builtin", `append expects lists, got ${format(v)}`);
  }
  const out = [];
  for (const l of args) out.push(...l);
  return out;
};
function takeDrop(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `${name} expects 2 arguments, got ${args.length}`);
    const [lst, n] = args;
    if (!Array.isArray(lst)) throw new SxprError("builtin", `${name} expects a list, got ${format(lst)}`);
    if (!Number.isInteger(n)) throw new SxprError("builtin", `${name} expects an integer, got ${format(n)}`);
    if (n < 0) throw new SxprError("builtin", `${name}: count must be non-negative, got ${format(n)}`);
    return fn(lst, n);
  };
}
var takeFn = takeDrop("take", (lst, n) => lst.slice(0, n));
var dropFn = takeDrop("drop", (lst, n) => lst.slice(n));
var rangeFn = (args) => {
  if (args.length < 1 || args.length > 3) throw new SxprError("builtin", `range expects 1 to 3 arguments, got ${args.length}`);
  for (const v of args) {
    if (!Number.isInteger(v)) throw new SxprError("builtin", `range expects integers, got ${format(v)}`);
  }
  const start = args.length === 1 ? 0 : args[0];
  const stop = args.length === 1 ? args[0] : args[1];
  const step = args.length === 3 ? args[2] : 1;
  if (step === 0) throw new SxprError("builtin", "range: step must be non-zero");
  const out = [];
  if (step > 0) {
    for (let i = start; i < stop; i += step) out.push(i);
  } else {
    for (let i = start; i > stop; i += step) out.push(i);
  }
  return out;
};
var zipFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `zip expects 2 arguments, got ${args.length}`);
  const [a, b] = args;
  if (!Array.isArray(a)) throw new SxprError("builtin", `zip expects lists, got ${format(a)}`);
  if (!Array.isArray(b)) throw new SxprError("builtin", `zip expects lists, got ${format(b)}`);
  const out = [];
  for (let i = 0, n = Math.min(a.length, b.length); i < n; i++) out.push([a[i], b[i]]);
  return out;
};
var memberQFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `member? expects 2 arguments, got ${args.length}`);
  const [lst, v] = args;
  if (!Array.isArray(lst)) throw new SxprError("builtin", `member? expects a list, got ${format(lst)}`);
  return lst.some((el) => deepEqual(el, v));
};
var lastFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `last expects 1 argument, got ${args.length}`);
  const [lst] = args;
  if (!Array.isArray(lst)) throw new SxprError("builtin", `last expects a list, got ${format(lst)}`);
  if (lst.length === 0) throw new SxprError("builtin", "last: empty list");
  return lst[lst.length - 1];
};
var typeOfFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `type-of expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (v instanceof Sym) return "symbol";
  if (v instanceof Closure) return "closure";
  if (v instanceof Macro) return "macro";
  if (v instanceof Fiber) return "fiber";
  if (v instanceof Watcher) return "watcher";
  if (v instanceof HashMap) return "hashmap";
  if (v instanceof Vector) return "vector";
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "string";
  if (typeof v === "boolean") return "boolean";
  if (Array.isArray(v)) return "list";
  if (typeof v === "function") return "builtin";
  throw new SxprError("builtin", `type-of: unknown value: ${format(v)}`);
};
var stringReverseFn = (args) => {
  strArity("string-reverse", args, 1);
  checkString("string-reverse", args[0]);
  return [...args[0]].reverse().join("");
};
var stringTrimFn = (args) => {
  strArity("string-trim", args, 1);
  checkString("string-trim", args[0]);
  return args[0].trim();
};
var stringSplitFn = (args) => {
  strArity("string-split", args, 2);
  const [s, sep] = args;
  checkString("string-split", s);
  checkString("string-split", sep);
  if (sep === "") throw new SxprError("builtin", "string-split: separator must be non-empty");
  return s.split(sep);
};
var stringJoinFn = (args) => {
  strArity("string-join", args, 2);
  const [lst, sep] = args;
  checkListArg("string-join", "", lst);
  const parts = [];
  for (const el of lst) {
    if (typeof el === "string") parts.push(el);
    else if (el instanceof Sym) parts.push(el.name);
    else throw new SxprError("builtin", `string-join expects strings, got ${format(el)}`);
  }
  if (typeof sep !== "string") throw new SxprError("builtin", `string-join expects a string separator, got ${format(sep)}`);
  return parts.join(sep);
};
var stringIndexofFn = (args) => {
  strArity("string-indexof", args, 2);
  const [s, sub] = args;
  checkString("string-indexof", s);
  checkString("string-indexof", sub);
  return s.indexOf(sub);
};
var stringReplaceFn = (args) => {
  strArity("string-replace", args, 3);
  const [s, from, to] = args;
  checkString("string-replace", s);
  checkString("string-replace", from);
  checkString("string-replace", to);
  if (from === "") throw new SxprError("builtin", "string-replace: search must be non-empty");
  return s.split(from).join(to);
};
var symbolToStringFn = (args) => {
  strArity("symbol->string", args, 1);
  const [v] = args;
  if (!(v instanceof Sym)) throw new SxprError("builtin", `symbol->string expects a symbol, got ${format(v)}`);
  return v.name;
};
var stringToNumberFn = (args) => {
  strArity("string->number", args, 1);
  const [s] = args;
  checkString("string->number", s);
  const t = s.trim();
  if (t === "") throw new SxprError("builtin", `string->number: not a number: ${format(s)}`);
  const n = Number(t);
  if (Number.isNaN(n)) throw new SxprError("builtin", `string->number: not a number: ${format(s)}`);
  return n;
};
function predicateQ(name, test) {
  return (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `${name} expects 1 argument, got ${args.length}`);
    return test(args[0]);
  };
}
var numberQFn = predicateQ("number?", (v) => typeof v === "number");
var stringQFn = predicateQ("string?", (v) => typeof v === "string");
var booleanQFn = predicateQ("boolean?", (v) => v === true || v === false);
var symbolQFn = predicateQ("symbol?", (v) => v instanceof Sym);
var listQFn = predicateQ("list?", (v) => Array.isArray(v));
var closureQFn = predicateQ("closure?", (v) => v instanceof Closure);
var macroQFn = predicateQ("macro?", (v) => v instanceof Macro);
var hashQFn = predicateQ("hash?", (v) => v instanceof HashMap);
var fiberQFn = predicateQ("fiber?", (v) => v instanceof Fiber);
var watcherQFn = predicateQ("watcher?", (v) => v instanceof Watcher);
var procedureQFn = predicateQ("procedure?", (v) => typeof v === "function" || v instanceof Closure);
function checkCallableB(name, v) {
  if (!(typeof v === "function" || v instanceof Closure)) {
    throw new SxprError("builtin", `${name} expects a function, got ${format(v)}`);
  }
}
function higherOrder(name, fn) {
  return (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `${name} expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    checkCallableB(name, f);
    if (!Array.isArray(lst)) throw new SxprError("builtin", `${name} expects a list, got ${format(lst)}`);
    return fn(f, lst);
  };
}
var existsFn = higherOrder("exists?", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) !== false) return true;
  }
  return false;
});
var allFn = higherOrder("all?", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) === false) return false;
  }
  return true;
});
var findFn = higherOrder("find", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) !== false) return x;
  }
  return false;
});
var countFn = higherOrder("count", (f, lst) => {
  let n = 0;
  for (const x of lst) {
    if (apply(f, [x]) !== false) n++;
  }
  return n;
});
function toJsonValue(v) {
  if (typeof v === "number") return JSON.stringify(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return v === true ? "true" : "false";
  if (v instanceof Sym) return JSON.stringify(v.name);
  if (Array.isArray(v)) return `[${v.map(toJsonValue).join(",")}]`;
  if (v instanceof Vector) return `[${v.items.map(toJsonValue).join(",")}]`;
  if (v instanceof HashMap) {
    const parts = [...v.map.values()].map(([k, val]) => `${toJsonValue(k)}:${toJsonValue(val)}`);
    return `{${parts.join(",")}}`;
  }
  if (v instanceof Closure) throw new SxprError("builtin", "to-json: cannot serialize: closure");
  if (v instanceof Macro) throw new SxprError("builtin", "to-json: cannot serialize: macro");
  if (v instanceof Fiber) throw new SxprError("builtin", "to-json: cannot serialize: fiber");
  if (v instanceof Watcher) throw new SxprError("builtin", "to-json: cannot serialize: watcher");
  if (typeof v === "function") throw new SxprError("builtin", "to-json: cannot serialize: builtin");
  throw new SxprError("builtin", "to-json: cannot serialize: unknown");
}
var toJsonFn = (args) => {
  strArity("to-json", args, 1);
  return toJsonValue(args[0]);
};
function fromJsonValue(v) {
  if (v === null) return [];
  if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.map(fromJsonValue);
  const h = new HashMap();
  for (const [k, val] of Object.entries(v)) h.map.set(normalizeKey(k), [k, fromJsonValue(val)]);
  return h;
}
var fromJsonFn = (args) => {
  strArity("from-json", args, 1);
  const [s] = args;
  checkString("from-json", s);
  let parsed;
  try {
    parsed = JSON.parse(s);
  } catch {
    throw new SxprError("builtin", `from-json: invalid JSON: ${s}`);
  }
  return fromJsonValue(parsed);
};
var listSetFn = (args) => {
  listArity("list-set!", args, 3);
  const [lst, i, v] = args;
  checkListArg("list-set!", "", lst);
  if (!Number.isInteger(i)) throw new SxprError("builtin", `list-set! expects an integer index, got ${format(i)}`);
  if (i < 0 || i >= lst.length) throw new SxprError("builtin", `list-set!: index out of range: ${format(i)}`);
  lst[i] = v;
  return lst;
};
var listCopyFn = (args) => {
  listArity("list-copy", args, 1);
  checkListArg("list-copy", "", args[0]);
  return args[0].slice();
};
var hashKeysFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-keys expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-keys expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => k);
};
var hashValuesFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-values expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-values expects a hash map, got ${format(h)}`);
  return [...h.map.values()].map(([k, v]) => v);
};
var hashRemoveFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `hash-remove! expects 2 arguments, got ${args.length}`);
  const [h, k] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-remove! expects a hash map, got ${format(h)}`);
  h.map.delete(normalizeKey(k));
  return h;
};
var hashUpdateFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `hash-update! expects 3 arguments, got ${args.length}`);
  const [h, k, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-update! expects a hash map, got ${format(h)}`);
  const tag = normalizeKey(k);
  const entry = h.map.get(tag);
  if (entry === void 0) throw new SxprError("builtin", `hash-update!: key not found: ${format(k)}`);
  checkCallableB("hash-update!", f);
  const next = apply(f, [entry[1]]);
  h.map.set(tag, [entry[0], next]);
  return h;
};
var hashClearFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-clear! expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-clear! expects a hash map, got ${format(h)}`);
  h.map.clear();
  return h;
};
var hashCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-copy expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-copy expects a hash map, got ${format(h)}`);
  return new HashMap(new Map(h.map));
};
function eqValues(a, b) {
  if (typeof a === "number" || typeof a === "string" || typeof a === "boolean") {
    return typeof b === typeof a && a === b;
  }
  if (a instanceof Sym) return b instanceof Sym && a.name === b.name;
  return a === b;
}
var eqFn = (args) => {
  strArity("eq?", args, 2);
  return eqValues(args[0], args[1]);
};
var memberFn = (args) => {
  listArity("member", args, 2);
  const [x, lst] = args;
  checkListArg("member", "", lst);
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i);
  }
  return false;
};
var assqFn = (args) => {
  listArity("assq", args, 2);
  const [k, lst] = args;
  checkListArg("assq", "", lst);
  for (const el of lst) {
    if (!Array.isArray(el)) continue;
    if (eqValues(k, el[0])) return el;
  }
  return false;
};
var identityFn = (args) => {
  strArity("identity", args, 1);
  return args[0];
};
var composeFn = (args) => {
  strArity("compose", args, 2);
  const [f, g] = args;
  checkCallableB("compose", f);
  checkCallableB("compose", g);
  return (fnArgs) => apply(f, [apply(g, fnArgs)]);
};
var constFn = (args) => {
  strArity("const", args, 1);
  const [x] = args;
  return () => x;
};
var renderDatum = (v) => {
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) {
    if (v.length > 0 && v[0] instanceof Sym && v[0].name === "vector") {
      return new Vector(v.slice(1).map(renderDatum));
    }
    return v.map(renderDatum);
  }
  if (v instanceof Vector) return new Vector(v.items.map(renderDatum));
  return v;
};
var sortByFn = (args) => {
  listArity("sort-by", args, 2);
  const [f, lst] = args;
  checkCallableB("sort-by", f);
  checkListArg("sort-by", "", lst);
  const decorated = lst.map((x) => {
    const key = apply(f, [x]);
    if (typeof key !== "number" && typeof key !== "string") {
      throw new SxprError("builtin", `sort-by: key must be number or string, got ${format(renderDatum(key))}`);
    }
    return [renderDatum(x), key];
  });
  decorated.sort((p, q) => p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0);
  return decorated.map((p) => p[0]);
};
var groupByFn = (args) => {
  listArity("group-by", args, 2);
  const [f, lst] = args;
  checkCallableB("group-by", f);
  checkListArg("group-by", "", lst);
  const keys = [];
  const groups = [];
  for (const x of lst) {
    const rawKey = apply(f, [x]);
    const key = Array.isArray(x) && !Array.isArray(rawKey) ? [rawKey] : rawKey;
    const member = Array.isArray(x) && x.length >= 2 ? x[1] : x;
    const i = keys.findIndex((k) => deepEqual(k, key));
    if (i === -1) {
      keys.push(key);
      groups.push([member]);
    } else groups[i].push(member);
  }
  return keys.map((k, i) => [k, groups[i]]);
};
function deepCopyValue(v) {
  if (Array.isArray(v)) return v.map((el) => deepCopyValue(el));
  if (v instanceof Vector) return new Vector(v.items.map((el) => deepCopyValue(el)));
  if (v instanceof HashMap) {
    const copy = new HashMap();
    for (const [tag, entry] of v.map.entries()) copy.map.set(tag, [entry[0], deepCopyValue(entry[1])]);
    return copy;
  }
  return v;
}
var deepCopyFn = (args) => {
  strArity("deep-copy", args, 1);
  return deepCopyValue(args[0]);
};
var curryFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "curry expects at least 1 argument, got 0");
  const [f, ...pre] = args;
  checkCallableB("curry", f);
  return (fnArgs) => apply(f, [...pre, ...fnArgs]);
};
var stringUpcaseFn = (args) => {
  strArity("string-upcase", args, 1);
  checkString("string-upcase", args[0]);
  return args[0].toUpperCase();
};
var stringDowncaseFn = (args) => {
  strArity("string-downcase", args, 1);
  checkString("string-downcase", args[0]);
  return args[0].toLowerCase();
};
var applyFn = (args) => {
  listArity("apply", args, 2);
  const [f, lst] = args;
  checkCallableB("apply", f);
  checkListArg("apply", "", lst);
  return apply(f, lst);
};
function gcdValues(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}
var gcdFn = (args) => {
  listArity("gcd", args, 2);
  const [a, b] = args;
  checkIntegerB("gcd", a);
  checkIntegerB("gcd", b);
  return gcdValues(a, b);
};
var lcmFn = (args) => {
  listArity("lcm", args, 2);
  const [a, b] = args;
  checkIntegerB("lcm", a);
  checkIntegerB("lcm", b);
  if (a === 0 || b === 0) return 0;
  return Math.abs(a / gcdValues(a, b) * b);
};
var removeFn = (args) => {
  listArity("remove", args, 2);
  const [x, lst] = args;
  checkListArg("remove", "", lst);
  return lst.filter((el) => !deepEqual(el, x));
};
var dedupeFn = (args) => {
  if (!Array.isArray(args)) checkListArg("dedupe", "", args);
  listArity("dedupe", args, 1);
  checkListArg("dedupe", "", args[0]);
  const out = [];
  for (const el of args[0]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el);
  }
  return out;
};
var vectorCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `vector-copy expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg("vector-copy", v);
  return new Vector(v.items.slice());
};
var vectorFillFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-fill! expects 2 arguments, got ${args.length}`);
  const [v, x] = args;
  checkVectorArg("vector-fill!", v);
  v.items.fill(x);
  return v;
};
function flattenValue(v) {
  if (Array.isArray(v)) {
    const out = [];
    for (const el of v) out.push(...flattenValue(el));
    return out;
  }
  return [v];
}
var flattenFn = (args) => {
  if (!Array.isArray(args)) checkListArg("flatten", "", args);
  listArity("flatten", args, 1);
  checkListArg("flatten", "", args[0]);
  return flattenValue(args[0]);
};
var partitionFn = (args) => {
  listArity("partition", args, 2);
  const [f, lst] = args;
  checkCallableB("partition", f);
  checkListArg("partition", "", lst);
  const truthy = [];
  const falsy = [];
  for (const x of lst) {
    let r;
    try {
      r = apply(f, [x]);
    } catch (e) {
      if (e instanceof SxprError) throw new SxprError("builtin", e.message.slice(e.phase.length + 2));
      throw e;
    }
    if (r === false) falsy.push(x);
    else truthy.push(typeof r === "boolean" ? x : r);
  }
  return [truthy, falsy];
};
var replicateFn = (args) => {
  listArity("replicate", args, 2);
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `replicate expects a non-negative integer, got ${format(n)}`);
  return new Array(n).fill(x);
};
var strRepeatFn = (args) => {
  listArity("str-repeat", args, 2);
  const [s, n] = args;
  checkString("str-repeat", s);
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `str-repeat expects a non-negative integer, got ${format(n)}`);
  return s.repeat(n);
};
var numberHexFn = (args) => {
  strArity("number->hex", args, 1);
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `number->hex expects a non-negative integer, got ${format(n)}`);
  return n.toString(16);
};
var hexNumberFn = (args) => {
  strArity("hex->number", args, 1);
  const [s] = args;
  if (typeof s !== "string" || !/^[0-9a-fA-F]+$/.test(s)) throw new SxprError("builtin", `hex->number expects a hex string, got ${format(s)}`);
  return parseInt(s, 16);
};
var numberBinaryFn = (args) => {
  strArity("number->binary", args, 1);
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `number->binary expects a non-negative integer, got ${format(n)}`);
  return n.toString(2);
};
var binaryNumberFn = (args) => {
  strArity("binary->number", args, 1);
  const [s] = args;
  if (typeof s !== "string" || !/^[01]+$/.test(s)) throw new SxprError("builtin", `binary->number expects a binary string, got ${format(s)}`);
  return parseInt(s, 2);
};
var numberOctalFn = (args) => {
  strArity("number->octal", args, 1);
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `number->octal expects a non-negative integer, got ${format(n)}`);
  return n.toString(8);
};
var octalNumberFn = (args) => {
  strArity("octal->number", args, 1);
  const [s] = args;
  if (typeof s !== "string" || !/^[0-7]+$/.test(s)) throw new SxprError("builtin", `octal->number expects an octal string, got ${format(s)}`);
  return parseInt(s, 8);
};
var pairQFn = predicateQ("pair?", (v) => Array.isArray(v) && v.length > 0);
var butlastFn = (args) => {
  strArity("butlast", args, 1);
  const [lst] = args;
  checkListArg("butlast", "", lst);
  return lst.slice(0, -1);
};
var stringPadFn = (args) => {
  if (args.length < 2 || args.length > 3) throw new SxprError("builtin", `string-pad expects 2 to 3 arguments, got ${args.length}`);
  const [s, n, pad] = args;
  checkString("string-pad", s);
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `string-pad expects a non-negative integer, got ${format(n)}`);
  if (args.length === 3) checkString("string-pad", pad);
  if (s.length >= n) return s;
  const need = n - s.length;
  const p = args.length === 3 ? pad : " ";
  if (p === "") return s;
  return s + p.repeat(Math.ceil(need / p.length)).slice(0, need);
};
var takeRightFn = takeDrop("take-right", (lst, n) => lst.slice(Math.max(0, lst.length - n)));
var dropRightFn = takeDrop("drop-right", (lst, n) => lst.slice(0, Math.max(0, lst.length - n)));
var stringLastindexofFn = (args) => {
  strArity("string-lastindexof", args, 2);
  const [s, sub] = args;
  checkString("string-lastindexof", s);
  checkString("string-lastindexof", sub);
  return s.lastIndexOf(sub);
};
var stringStartsWithFn = strCompare("string-starts-with?", (a, b) => a.startsWith(b));
var stringEndsWithFn = strCompare("string-ends-with?", (a, b) => a.endsWith(b));
var truncateFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", "truncate expects 1 argument, got " + args.length);
  checkNumberB("truncate", args[0]);
  return Math.trunc(args[0]);
};
var stringToListFn = (args) => {
  strArity("string->list", args, 1);
  checkString("string->list", args[0]);
  return args[0].split("");
};
var listToStringFn = (args) => {
  strArity("list->string", args, 1);
  const [lst] = args;
  checkListArg("list->string", "", lst);
  const parts = [];
  for (const el of lst) {
    if (typeof el === "string") parts.push(el);
    else if (el instanceof Sym) parts.push(el.name);
    else throw new SxprError("builtin", `list->string expects strings, got ${format(el)}`);
  }
  return parts.join("");
};
var stringEmptyQFn = (args) => {
  strArity("string-empty?", args, 1);
  checkString("string-empty?", args[0]);
  return args[0] === "";
};
var listTailFn = takeDrop("list-tail", (lst, n) => lst.slice(n));
var vectorEmptyQFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `vector-empty? expects 1 argument, got ${args.length}`);
  const [v] = args;
  checkVectorArg("vector-empty?", v);
  return v.items.length === 0;
};
var hashEmptyQFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `hash-empty? expects 1 argument, got ${args.length}`);
  const [h] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-empty? expects a hash map, got ${format(h)}`);
  return h.map.size === 0;
};
var takeWhileFn = higherOrder("take-while", (f, lst) => {
  const out = [];
  for (const x of lst) {
    if (apply(f, [x]) === false) break;
    out.push(x);
  }
  return out;
});
var dropWhileFn = higherOrder("drop-while", (f, lst) => {
  let i = 0;
  while (i < lst.length && apply(f, [lst[i]]) !== false) i++;
  return lst.slice(i);
});
var stringCountFn = (args) => {
  strArity("string-count", args, 2);
  const [s, sub] = args;
  checkString("string-count", s);
  checkString("string-count", sub);
  return s.split(sub).length - 1;
};
var unionFn = (args) => {
  listArity("union", args, 2);
  const [a, b] = args;
  checkListArg("union", "", a);
  checkListArg("union", "", b);
  const out = [];
  for (const el of [...a, ...b]) {
    if (!out.some((kept) => deepEqual(kept, el))) out.push(el);
  }
  return out;
};
var intersectionFn = (args) => {
  listArity("intersection", args, 2);
  const [a, b] = args;
  checkListArg("intersection", "", a);
  checkListArg("intersection", "", b);
  const deduped = [];
  for (const el of a) {
    if (!deduped.some((kept) => deepEqual(kept, el))) deduped.push(el);
  }
  return deduped.filter((el) => b.some((y) => deepEqual(el, y)));
};
var differenceFn = (args) => {
  listArity("difference", args, 2);
  const [a, b] = args;
  checkListArg("difference", "", a);
  checkListArg("difference", "", b);
  const deduped = [];
  for (const el of a) {
    if (!deduped.some((kept) => deepEqual(kept, el))) deduped.push(el);
  }
  return deduped.filter((el) => !b.some((y) => deepEqual(el, y)));
};
var memqFn = (args) => {
  listArity("memq", args, 2);
  const [x, lst] = args;
  checkListArg("memq", "", lst);
  for (let i = 0; i < lst.length; i++) {
    if (eqValues(x, lst[i])) return lst.slice(i);
  }
  return false;
};
var listIndexFn = higherOrder("list-index", (f, lst) => {
  for (let i = 0; i < lst.length; i++) {
    if (apply(f, [lst[i]]) !== false) return i;
  }
  return false;
});
var vectorIndexFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-index expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("vector-index", f);
  checkVectorArg("vector-index", v);
  const items = v.items === void 0 ? [] : v.items;
  for (let i = 0; i < items.length; i++) {
    if (apply(f, [items[i]]) !== false) return i;
  }
  return false;
};
var stringContainsQFn = strCompare("string-contains?", (a, b) => a.includes(b));
var vectorMapFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-map expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("vector-map", f);
  checkVectorArg("vector-map", v);
  const items = v.items === void 0 ? [] : v.items;
  return new Vector(items.map((x) => apply(f, [x])));
};
var vectorForEachFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-for-each expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("vector-for-each", f);
  checkVectorArg("vector-for-each", v);
  const items = v.items === void 0 ? [] : v.items;
  for (const x of items) {
    apply(f, [x]);
  }
  return false;
};
var vectorAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Vector)) throw new SxprError("builtin", `vector-append expects vectors, got ${format(v)}`);
  }
  return new Vector(args.flatMap((v) => v.items === void 0 ? [] : v.items));
};
var hashMapFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `hash-map expects 2 arguments, got ${args.length}`);
  const [h, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-map expects a hash map, got ${format(h)}`);
  checkCallableB("hash-map", f);
  const out = [];
  for (const [k, v] of h.map.values()) {
    out.push(apply(f, [k, v]));
  }
  return out;
};
var hashForEachFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `hash-for-each expects 2 arguments, got ${args.length}`);
  const [h, f] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-for-each expects a hash map, got ${format(h)}`);
  checkCallableB("hash-for-each", f);
  for (const [k, v] of h.map.values()) {
    apply(f, [k, v]);
  }
  return false;
};
var vectorCountFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-count expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("vector-count", f);
  checkVectorArg("vector-count", v);
  const items = v.items === void 0 ? [] : v.items;
  let n = 0;
  for (const x of items) {
    if (apply(f, [x]) !== false) n++;
  }
  return n;
};
var vectorMemberFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `vector-member expects 2 arguments, got ${args.length}`);
  const [x, v] = args;
  checkVectorArg("vector-member", v);
  const items = v.items === void 0 ? [] : v.items;
  for (let i = 0; i < items.length; i++) {
    if (deepEqual(items[i], x)) return i;
  }
  return false;
};
var subsetQFn = (args) => {
  listArity("subset?", args, 2);
  const [a, b] = args;
  checkListArg("subset?", "", a);
  checkListArg("subset?", "", b);
  return a.every((el) => b.some((y) => deepEqual(el, y)));
};
var foldrFn = (args) => {
  listArity("foldr", args, 3);
  checkFunction("foldr", args[0]);
  checkListArg("foldr", "third", args[2]);
  let acc = args[1];
  for (let i = args[2].length - 1; i >= 0; i--) {
    acc = apply(args[0], [args[2][i], acc]);
  }
  return acc;
};
var appendMapFn = (args) => {
  listArity("append-map", args, 2);
  checkFunction("append-map", args[0]);
  checkListArg("append-map", "second", args[1]);
  const [f, lst] = args;
  const out = [];
  for (const x of lst) {
    const r = apply(f, [x]);
    if (!Array.isArray(r)) throw new SxprError("builtin", "append-map expects a list, got " + format(r));
    out.push(...r);
  }
  return out;
};
var filterMapFn = (args) => {
  listArity("filter-map", args, 2);
  checkFunction("filter-map", args[0]);
  checkListArg("filter-map", "second", args[1]);
  const [f, lst] = args;
  const out = [];
  for (const x of lst) {
    const r = apply(f, [x]);
    if (r !== false) out.push(r);
  }
  return out;
};
var stringAppendFn = (args) => {
  strArity("string-append", args, 2);
  checkString("string-append", args[0]);
  checkString("string-append", args[1]);
  return args[0] + args[1];
};
var stringRefFn = (args) => {
  strArity("string-ref", args, 2);
  const [s, i] = args;
  checkString("string-ref", args[0]);
  if (typeof i !== "number") throw new SxprError("builtin", `string-ref expects a number as its second argument, got ${format(i)}`);
  if (!Number.isInteger(i) || i < 0 || i >= s.length) {
    throw new SxprError("builtin", `string-ref: index ${format(i)} out of range for string of length ${s.length}`);
  }
  return s[i];
};
var stringLengthFn = (args) => {
  strArity("string-length", args, 1);
  checkString("string-length", args[0]);
  return args[0].length;
};
var assvFn = (args) => {
  listArity("assv", args, 2);
  const [k, lst] = args;
  checkListArg("assv", "", lst);
  for (const el of lst) {
    if (!Array.isArray(el)) continue;
    if (eqValues(k, el[0])) return el;
  }
  return false;
};
var stringCopyFn = (args) => {
  strArity("string-copy", args, 1);
  checkString("string-copy", args[0]);
  return args[0];
};
var substringFn = (args) => {
  if (args.length !== 3) {
    throw new SxprError("builtin", `substring expects 2 arguments, got ${args.length}`);
  }
  const [s, f, t] = args;
  if (typeof s !== "string") throw new SxprError("builtin", `substring expects a string as its first argument, got ${format(s)}`);
  if (typeof f !== "number") throw new SxprError("builtin", `substring expects a number as its second argument, got ${format(f)}`);
  if (!Number.isInteger(f) || f < 0 || f > s.length) {
    throw new SxprError("builtin", `substring: from ${format(f)} out of range for string of length ${s.length}`);
  }
  if (typeof t !== "number") throw new SxprError("builtin", `substring expects a number as its third argument, got ${format(t)}`);
  if (!Number.isInteger(t)) {
    throw new SxprError("builtin", `substring: to must be an integer, got ${format(t)}`);
  }
  const clampedT = Math.min(Math.max(t, 0), s.length);
  return s.slice(f, clampedT);
};
var symbolEqQFn = (args) => {
  strArity("symbol=?", args, 2);
  const [a, b] = args;
  if (!(a instanceof Sym)) throw new SxprError("builtin", `symbol=? expects a symbol, got ${format(a)}`);
  if (!(b instanceof Sym)) throw new SxprError("builtin", `symbol=? expects a symbol, got ${format(b)}`);
  return a.name === b.name;
};
var booleanEqQFn = (args) => {
  strArity("boolean=?", args, 2);
  const [a, b] = args;
  if (!(a === true || a === false)) throw new SxprError("builtin", `boolean=? expects a boolean, got ${format(a)}`);
  if (!(b === true || b === false)) throw new SxprError("builtin", `boolean=? expects a boolean, got ${format(b)}`);
  return a === b;
};
var quotientFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `quotient expects 2 arguments, got ${args.length}`);
  checkNumbers("quotient", args);
  return Math.trunc(args[0] / args[1]);
};
var remainderFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `remainder expects 2 arguments, got ${args.length}`);
  checkNumbers("remainder", args);
  return args[0] % args[1];
};
var moduloFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `modulo expects 2 arguments, got ${args.length}`);
  checkNumbers("modulo", args);
  return (args[0] % args[1] + args[1]) % args[1];
};
function cadrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cadr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cadr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cadr expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError("eval", "cadr: empty list");
  return v[1];
}
function cddrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cddr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cddr expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError("eval", "cddr: empty list");
  return v.slice(2);
}
function caddrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "caddr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `caddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `caddr expects a list, got ${format(v)}`);
  if (v.length < 3) throw new SxprError("eval", "caddr: empty list");
  return v[2];
}
var mempFn = higherOrder("memp", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) !== false) return x;
  }
  return false;
});
var asspFn = higherOrder("assp", (f, lst) => {
  for (const el of lst) {
    if (!Array.isArray(el)) continue;
    if (apply(f, [el[0]]) !== false) return el;
  }
  return false;
});
var add1Fn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `add1 expects 1 argument, got ${args.length}`);
  checkNumberB("add1", args[0]);
  return args[0] + 1;
};
var sub1Fn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `sub1 expects 1 argument, got ${args.length}`);
  checkNumberB("sub1", args[0]);
  return args[0] - 1;
};
var stringTitlecaseFn = (args) => {
  strArity("string-titlecase", args, 1);
  checkString("string-titlecase", args[0]);
  return args[0].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
};
function caarFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "caar: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `caar expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `caar expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError("eval", "caar: empty list");
  if (!Array.isArray(v[0])) throw new SxprError("eval", `caar expects a list, got ${format(v[0])}`);
  return v[0][0];
}
function cdarFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cdar: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cdar expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cdar expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError("eval", "cdar: empty list");
  if (!Array.isArray(v[0])) throw new SxprError("eval", `cdar expects a list, got ${format(v[0])}`);
  return v[0].slice(1);
}
function cadddrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cadddr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cadddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cadddr expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError("eval", "cadddr: empty list");
  return v[3];
}
function cdddrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cdddr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cdddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cdddr expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError("eval", "cdddr: empty list");
  return v.slice(3);
}
var formatFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "format expects at least 1 argument, got 0");
  checkString("format", args[0]);
  const fmt = args[0];
  let out = "";
  let i = 0;
  let ai = 1;
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch !== "~") {
      out += ch;
      i += 1;
      continue;
    }
    if (i === fmt.length - 1) throw new SxprError("builtin", "format: incomplete directive");
    const d = fmt[i + 1];
    if (d === "a" || d === "s") {
      if (ai >= args.length) throw new SxprError("builtin", "format: too few arguments");
      out += d === "a" ? format(args[ai]) : renderArg(args[ai]);
      ai += 1;
      i += 2;
    } else if (d === "n") {
      out += "\n";
      i += 2;
    } else if (d === "~") {
      out += "~";
      i += 2;
    } else {
      throw new SxprError("builtin", `format: unknown directive ~${d}`);
    }
  }
  if (ai < args.length) throw new SxprError("builtin", "format: too many arguments");
  return out;
};
function firstFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "first: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `first expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `first expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError("eval", "first: empty list");
  return v[0];
}
function secondFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "second: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `second expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `second expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError("eval", "second: empty list");
  return v[1];
}
function thirdFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "third: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `third expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `third expects a list, got ${format(v)}`);
  if (v.length < 3) throw new SxprError("eval", "third: empty list");
  return v[2];
}
function fourthFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "fourth: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `fourth expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `fourth expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError("eval", "fourth: empty list");
  return v[3];
}
function fifthFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "fifth: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `fifth expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `fifth expects a list, got ${format(v)}`);
  if (v.length < 5) throw new SxprError("eval", "fifth: empty list");
  return v[4];
}
function cddddrFn(args) {
  if (args.length === 0) {
    throw new SxprError("eval", "cddddr: empty list");
  }
  if (args.length !== 1) {
    throw new SxprError("eval", `cddddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError("eval", `cddddr expects a list, got ${format(v)}`);
  if (v.length < 5) throw new SxprError("eval", "cddddr: empty list");
  return v.slice(4);
}
var voidFn = () => VOID;
var voidQFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `void? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Void;
};
var makeStringFn = (args) => {
  strArity("make-string", args, 2);
  const [n, s] = args;
  checkNumberB("make-string", n);
  checkString("make-string", s);
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `make-string expects a non-negative integer, got ${format(n)}`);
  return s.repeat(n);
};
var stringFoldcaseFn = (args) => {
  strArity("string-foldcase", args, 1);
  checkString("string-foldcase", args[0]);
  return args[0].toLowerCase();
};
var eqvQFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `eqv? expects 2 arguments, got ${args.length}`);
  return deepEqual(args[0], args[1]);
};
var exactFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exact expects 1 argument, got ${args.length}`);
  checkNumberB("exact", args[0]);
  return args[0];
};
var inexactFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `inexact expects 1 argument, got ${args.length}`);
  checkNumberB("inexact", args[0]);
  return args[0];
};
var writeFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `write expects 1 argument, got ${args.length}`);
  write(renderArg(args[0]));
  return VOID;
};
var printFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `print expects 1 argument, got ${args.length}`);
  write(renderArg(args[0]));
  return VOID;
};
var newlineFn = (args) => {
  if (args.length > 1) throw new SxprError("builtin", `newline expects at most 1 argument, got ${args.length}`);
  if (args.length === 0) {
    write("\n");
    return VOID;
  }
  if (!(args[0] instanceof OutputPort)) throw new SxprError("builtin", `newline expects a port, got ${format(args[0])}`);
  args[0].content += "\n";
  return VOID;
};
var boxFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `box expects 1 argument, got ${args.length}`);
  return new Box(args[0]);
};
var boxImmutableFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `box-immutable expects 1 argument, got ${args.length}`);
  return new Box(args[0], false);
};
var unboxFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `unbox expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof Box)) throw new SxprError("builtin", `unbox expects a box, got ${format(args[0])}`);
  return args[0].value;
};
var setBoxFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `set-box! expects 2 arguments, got ${args.length}`);
  if (!(args[0] instanceof Box)) throw new SxprError("builtin", `set-box! expects a box, got ${format(args[0])}`);
  if (!args[0].mutable) throw new SxprError("builtin", "set-box!: box is immutable");
  args[0].value = args[1];
  return VOID;
};
var boxQFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `box? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Box;
};
var andmapFn = higherOrder("andmap", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) === false) return false;
  }
  return true;
});
var ormapFn = higherOrder("ormap", (f, lst) => {
  for (const x of lst) {
    if (apply(f, [x]) !== false) return true;
  }
  return false;
});
var foldlFn = (args) => {
  listArity("foldl", args, 3);
  checkFunction("foldl", args[0]);
  checkListArg("foldl", "third", args[2]);
  let acc = args[1];
  for (const x of args[2]) {
    acc = apply(args[0], [x, acc]);
  }
  return acc;
};
var compose1Fn = (args) => {
  strArity("compose1", args, 2);
  const [f, g] = args;
  checkCallableB("compose1", f);
  checkCallableB("compose1", g);
  return (fnArgs) => apply(f, [apply(g, fnArgs)]);
};
var exactToInexactFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exact->inexact expects 1 argument, got ${args.length}`);
  checkNumberB("exact->inexact", args[0]);
  return args[0];
};
var inexactToExactFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `inexact->exact expects 1 argument, got ${args.length}`);
  checkNumberB("inexact->exact", args[0]);
  return args[0];
};
var exactRoundFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exact-round expects 1 argument, got ${args.length}`);
  checkNumberB("exact-round", args[0]);
  return Math.round(args[0]);
};
var exactTruncateFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", "exact-truncate expects 1 argument, got " + args.length);
  checkNumberB("exact-truncate", args[0]);
  return Math.trunc(args[0]);
};
var exactFloorFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exact-floor expects 1 argument, got ${args.length}`);
  checkNumberB("exact-floor", args[0]);
  return Math.floor(args[0]);
};
var exactCeilingFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exact-ceiling expects 1 argument, got ${args.length}`);
  checkNumberB("exact-ceiling", args[0]);
  return Math.ceil(args[0]);
};
var negateFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `negate expects 1 argument, got ${args.length}`);
  checkNumberB("negate", args[0]);
  return -args[0];
};
var squareFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `square expects 1 argument, got ${args.length}`);
  checkNumberB("square", args[0]);
  return args[0] * args[0];
};
var realQFn = predicateQ("real?", (v) => typeof v === "number");
var rationalQFn = predicateQ("rational?", (v) => typeof v === "number" && Number.isFinite(v));
var nanQFn = predicateQ("nan?", (v) => {
  checkNumberB("nan?", v);
  return Number.isNaN(v);
});
var infiniteQFn = predicateQ("infinite?", (v) => {
  checkNumberB("infinite?", v);
  return v === Infinity || v === -Infinity;
});
var finiteQFn = predicateQ("finite?", (v) => {
  checkNumberB("finite?", v);
  return Number.isFinite(v);
});
var remvFn = (args) => {
  listArity("remv", args, 2);
  const [x, lst] = args;
  checkListArg("remv", "", lst);
  return lst.filter((el) => !deepEqual(el, x));
};
var remqFn = (args) => {
  listArity("remq", args, 2);
  const [x, lst] = args;
  checkListArg("remq", "", lst);
  return lst.filter((el) => !eqValues(el, x));
};
function rationalParts(v) {
  const s = String(Math.abs(v));
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(s);
  const digits = m[1] + (m[2] === void 0 ? "" : m[2]);
  const fracLen = m[2] === void 0 ? 0 : m[2].length;
  const exp = m[3] === void 0 ? 0 : Number(m[3]);
  const shift = fracLen - exp;
  const num = Number(digits);
  const den = 10 ** shift;
  const g = gcdValues(num, den);
  return [num / g, den / g];
}
var numeratorFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `numerator expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new SxprError("builtin", `numerator expects a finite number, got ${format(v)}`);
  if (Number.isInteger(v)) return v;
  const [num] = rationalParts(v);
  return v < 0 ? -num : num;
};
var denominatorFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `denominator expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new SxprError("builtin", `denominator expects a finite number, got ${format(v)}`);
  if (Number.isInteger(v)) return 1;
  const [, den] = rationalParts(v);
  return den;
};
var makeListFn = (args) => {
  listArity("make-list", args, 2);
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `make-list expects a non-negative integer, got ${format(n)}`);
  return new Array(n).fill(x);
};
var makeVectorFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `make-vector expects 2 arguments, got ${args.length}`);
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `make-vector expects a non-negative integer, got ${format(n)}`);
  return new Vector(new Array(n).fill(x));
};
var displaylnFn = (args) => {
  checkArity("displayln", args, 1);
  write(format(args[0]) + "\n");
  return VOID;
};
var writelnFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `writeln expects 1 argument, got ${args.length}`);
  write(renderArg(args[0]) + "\n");
  return VOID;
};
var printfFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "printf expects at least 1 argument, got 0");
  if (typeof args[0] !== "string") throw new SxprError("builtin", `printf expects a string, got ${format(args[0])}`);
  write(formatFn(args));
  return VOID;
};
var complexQFn = predicateQ("complex?", (v) => typeof v === "number");
var integerQFn = predicateQ("integer?", (v) => {
  checkNumberB("integer?", v);
  return Number.isInteger(v);
});
var exactIntegerQFn = predicateQ("exact-integer?", (v) => {
  checkNumberB("exact-integer?", v);
  return Number.isInteger(v);
});
var exactNonNegIntQFn = predicateQ("exact-nonnegative-integer?", (v) => {
  checkNumberB("exact-nonnegative-integer?", v);
  return Number.isInteger(v) && v >= 0;
});
var bitAndFn = (args) => {
  listArity("bit-and", args, 2);
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError("builtin", `bit-and expects a non-negative integer, got ${format(a)}`);
  if (!Number.isInteger(b) || b < 0) throw new SxprError("builtin", `bit-and expects a non-negative integer, got ${format(b)}`);
  return Number(BigInt(a) & BigInt(b));
};
var bitOrFn = (args) => {
  listArity("bit-or", args, 2);
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError("builtin", `bit-or expects a non-negative integer, got ${format(a)}`);
  if (!Number.isInteger(b) || b < 0) throw new SxprError("builtin", `bit-or expects a non-negative integer, got ${format(b)}`);
  return Number(BigInt(a) | BigInt(b));
};
var bitXorFn = (args) => {
  listArity("bit-xor", args, 2);
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError("builtin", `bit-xor expects a non-negative integer, got ${format(a)}`);
  if (!Number.isInteger(b) || b < 0) throw new SxprError("builtin", `bit-xor expects a non-negative integer, got ${format(b)}`);
  return Number(BigInt(a) ^ BigInt(b));
};
var bitNotFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `bit-not expects 1 argument, got ${args.length}`);
  if (!Number.isInteger(args[0]) || args[0] < 0) throw new SxprError("builtin", `bit-not expects a non-negative integer, got ${format(args[0])}`);
  return Number(~BigInt(args[0]));
};
var arithmeticShiftFn = (args) => {
  listArity("arithmetic-shift", args, 2);
  const [n, m] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `arithmetic-shift expects a non-negative integer, got ${format(n)}`);
  checkIntegerB("arithmetic-shift", m);
  return m >= 0 ? n * 2 ** m : Math.floor(n / 2 ** -m);
};
var regexpMatchFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `regexp-match expects 2 arguments, got ${args.length}`);
  checkString("regexp-match", args[0]);
  let re;
  try {
    re = new RegExp(args[0]);
  } catch (e) {
    throw new SxprError("builtin", `regexp-match expects a valid regular expression, got ${format(args[0])}`);
  }
  checkString("regexp-match", args[1]);
  const m = re.exec(args[1]);
  return m === null ? false : [...m];
};
var regexpReplaceFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `regexp-replace expects 3 arguments, got ${args.length}`);
  checkString("regexp-replace", args[0]);
  checkString("regexp-replace", args[1]);
  let re;
  try {
    re = new RegExp(args[1]);
  } catch (e) {
    throw new SxprError("builtin", `regexp-replace expects a valid regular expression, got ${format(args[1])}`);
  }
  checkString("regexp-replace", args[2]);
  return args[0].replace(re, args[2]);
};
var regexpSplitFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `regexp-split expects 2 arguments, got ${args.length}`);
  checkString("regexp-split", args[0]);
  checkString("regexp-split", args[1]);
  let re;
  try {
    re = new RegExp(args[1]);
  } catch (e) {
    throw new SxprError("builtin", `regexp-split expects a valid regular expression, got ${format(args[1])}`);
  }
  return args[0].split(re);
};
var regexpQuoteFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `regexp-quote expects 1 argument, got ${args.length}`);
  checkString("regexp-quote", args[0]);
  return args[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};
function flattenOneLevel(args) {
  const out = [];
  for (const v of args) {
    if (Array.isArray(v)) out.push(...v);
    else out.push(v);
  }
  return out;
}
var listStarFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "list* expects at least 1 argument, got 0");
  if (args.length === 1) return args[0];
  return flattenOneLevel(args);
};
var appendStarFn = (args) => {
  if (args.length === 0) return [];
  if (args.length === 1) return args[0];
  return flattenOneLevel(args);
};
var makeHashFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `make-hash expects 0 arguments, got ${args.length}`);
  return new HashMap();
};
var getEnvFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `getenv expects 1 argument, got ${args.length}`);
  checkString("getenv", args[0]);
  return process.env[args[0]] ?? false;
};
var randomFn = (args) => {
  if (args.length > 1) throw new SxprError("builtin", `random expects at most 1 argument, got ${args.length}`);
  if (args.length === 0) return Math.random();
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `random expects a non-negative integer, got ${format(n)}`);
  return n === 0 ? 0 : Math.floor(Math.random() * n);
};
var currentInexactMillisecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `current-inexact-milliseconds expects 0 arguments, got ${args.length}`);
  return globalThis.Date.now();
};
var fileSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `file-size expects 1 argument, got ${args.length}`);
  checkString("file-size", args[0]);
  try {
    return statSync(args[0]).size;
  } catch (err) {
    if (err.code === "ENOENT") throw new SxprError("builtin", `file-size: no such file: ${args[0]}`);
    throw new SxprError("builtin", `file-size: ${err.message}`);
  }
};
var hashSetStarFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "hash-set*! expects at least 1 argument, got 0");
  if (args.length % 2 === 0) throw new SxprError("builtin", `hash-set*! expects key/value pairs after the hash, got ${args.length - 1} trailing arguments`);
  const [h, ...rest] = args;
  if (!(h instanceof HashMap)) throw new SxprError("builtin", `hash-set*! expects a hash map, got ${format(h)}`);
  for (let i = 0; i < rest.length; i += 2) h.map.set(normalizeKey(rest[i]), [rest[i], rest[i + 1]]);
  return h;
};
var bytesQFn = predicateQ("bytes?", (v) => v instanceof Bytes);
var makeBytesFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "make-bytes expects at least 1 argument, got 0");
  if (args.length > 2) throw new SxprError("builtin", `make-bytes expects at most 2 arguments, got ${args.length}`);
  const [n, fill = 0] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError("builtin", `make-bytes expects a non-negative integer length, got ${format(n)}`);
  if (!Number.isInteger(fill) || fill < 0 || fill > 255) throw new SxprError("builtin", `make-bytes expects a byte value 0-255, got ${format(fill)}`);
  return new Bytes(new Uint8Array(n).fill(fill));
};
var bytesRefFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `bytes-ref expects 2 arguments, got ${args.length}`);
  const [b, i] = args;
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes-ref expects bytes, got ${format(b)}`);
  if (!Number.isInteger(i)) throw new SxprError("builtin", `bytes-ref expects an integer index, got ${format(i)}`);
  if (i < 0 || i >= b.data.length) throw new SxprError("builtin", `bytes-ref: index out of range: ${format(i)}`);
  return b.data[i];
};
var bytesSetFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `bytes-set! expects 3 arguments, got ${args.length}`);
  const [b, i, v] = args;
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes-set! expects bytes, got ${format(b)}`);
  if (!Number.isInteger(i)) throw new SxprError("builtin", `bytes-set! expects an integer index, got ${format(i)}`);
  if (i < 0 || i >= b.data.length) throw new SxprError("builtin", `bytes-set!: index out of range: ${format(i)}`);
  if (!Number.isInteger(v) || v < 0 || v > 255) throw new SxprError("builtin", `bytes-set! expects a byte value 0-255, got ${format(v)}`);
  b.data[i] = v;
  return b;
};
var bytesLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `bytes-length expects 1 argument, got ${args.length}`);
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes-length expects bytes, got ${format(b)}`);
  return b.data.length;
};
var bytesCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `bytes-copy expects 1 argument, got ${args.length}`);
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes-copy expects bytes, got ${format(b)}`);
  return new Bytes(Uint8Array.from(b.data));
};
var bytesEqualFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `bytes=? expects 2 arguments, got ${args.length}`);
  const [a, b] = args;
  if (!(a instanceof Bytes)) throw new SxprError("builtin", `bytes=? expects bytes, got ${format(a)}`);
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes=? expects bytes, got ${format(b)}`);
  if (a.data.length !== b.data.length) return false;
  for (let i = 0; i < a.data.length; i++) {
    if (a.data[i] !== b.data[i]) return false;
  }
  return true;
};
var stringToBytesFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `string->bytes expects 1 argument, got ${args.length}`);
  checkString("string->bytes", args[0]);
  return new Bytes(Buffer.from(args[0], "utf8"));
};
var bytesToStringFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `bytes->string expects 1 argument, got ${args.length}`);
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes->string expects bytes, got ${format(b)}`);
  return Buffer.from(b.data).toString("utf8");
};
var bytesAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Bytes)) throw new SxprError("builtin", `bytes-append expects bytes, got ${format(v)}`);
  }
  const total = args.reduce((n, b) => n + b.data.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const b of args) {
    out.set(b.data, off);
    off += b.data.length;
  }
  return new Bytes(out);
};
var cubeFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `cube expects 1 argument, got ${args.length}`);
  checkNumberB("cube", args[0]);
  return args[0] ** 3;
};
var memvFn = (args) => {
  listArity("memv", args, 2);
  const [x, lst] = args;
  checkListArg("memv", "", lst);
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(x, lst[i])) return lst.slice(i);
  }
  return false;
};
var remvStarFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `remv* expects 2 arguments, got ${args.length}`);
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError("builtin", `remv* expects a list of items, got ${format(items)}`);
  checkListArg("remv*", "", lst);
  return lst.filter((el) => !items.some((item) => deepEqual(el, item)));
};
var remqStarFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `remq* expects 2 arguments, got ${args.length}`);
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError("builtin", `remq* expects a list of items, got ${format(items)}`);
  checkListArg("remq*", "", lst);
  return lst.filter((el) => !items.some((item) => eqValues(el, item)));
};
var removeStarFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `remove* expects 2 arguments, got ${args.length}`);
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError("builtin", `remove* expects a list of items, got ${format(items)}`);
  checkListArg("remove*", "", lst);
  return lst.filter((el) => !items.some((item) => deepEqual(el, item)));
};
var boxCasFn = (args) => {
  if (args.length !== 3) throw new SxprError("builtin", `box-cas! expects 3 arguments, got ${args.length}`);
  if (!(args[0] instanceof Box)) throw new SxprError("builtin", `box-cas! expects a box, got ${format(args[0])}`);
  if (!args[0].mutable) throw new SxprError("builtin", "box-cas!: box is immutable");
  if (!eqValues(args[0].value, args[1])) return false;
  args[0].value = args[2];
  return true;
};
var currentSecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `current-seconds expects 0 arguments, got ${args.length}`);
  return Math.floor(globalThis.Date.now() / 1e3);
};
var currentInexactMonotonicMillisecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `current-inexact-monotonic-milliseconds expects 0 arguments, got ${args.length}`);
  return performance.now();
};
var bytesLessFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `bytes<? expects 2 arguments, got ${args.length}`);
  const [a, b] = args;
  if (!(a instanceof Bytes)) throw new SxprError("builtin", `bytes<? expects bytes, got ${format(a)}`);
  if (!(b instanceof Bytes)) throw new SxprError("builtin", `bytes<? expects bytes, got ${format(b)}`);
  const n = Math.min(a.data.length, b.data.length);
  for (let i = 0; i < n; i++) {
    if (a.data[i] !== b.data[i]) return a.data[i] < b.data[i];
  }
  return a.data.length < b.data.length;
};
var sinFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `sin expects 1 argument, got ${args.length}`);
  checkNumberB("sin", args[0]);
  return Math.sin(args[0]);
};
var cosFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `cos expects 1 argument, got ${args.length}`);
  checkNumberB("cos", args[0]);
  return Math.cos(args[0]);
};
var tanFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `tan expects 1 argument, got ${args.length}`);
  checkNumberB("tan", args[0]);
  return Math.tan(args[0]);
};
var asinFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `asin expects 1 argument, got ${args.length}`);
  checkNumberB("asin", args[0]);
  return Math.asin(args[0]);
};
var acosFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `acos expects 1 argument, got ${args.length}`);
  checkNumberB("acos", args[0]);
  return Math.acos(args[0]);
};
var atanFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "atan expects at least 1 argument, got 0");
  if (args.length > 2) throw new SxprError("builtin", `atan expects at most 2 arguments, got ${args.length}`);
  checkNumberB("atan", args[0]);
  if (args.length === 2) checkNumberB("atan", args[1]);
  return args.length === 1 ? Math.atan(args[0]) : Math.atan2(args[1], args[0]);
};
var logFn = (args) => {
  if (args.length === 0) throw new SxprError("builtin", "log expects at least 1 argument, got 0");
  if (args.length > 2) throw new SxprError("builtin", `log expects at most 2 arguments, got ${args.length}`);
  checkNumberB("log", args[0]);
  if (args.length === 2) checkNumberB("log", args[1]);
  return args.length === 1 ? Math.log(args[0]) : Math.log(args[0]) / Math.log(args[1]);
};
var expFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exp expects 1 argument, got ${args.length}`);
  checkNumberB("exp", args[0]);
  return Math.exp(args[0]);
};
var log2Fn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `log2 expects 1 argument, got ${args.length}`);
  checkNumberB("log2", args[0]);
  return Math.log2(args[0]);
};
var log10Fn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `log10 expects 1 argument, got ${args.length}`);
  checkNumberB("log10", args[0]);
  return Math.log10(args[0]);
};
var sinhFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `sinh expects 1 argument, got ${args.length}`);
  checkNumberB("sinh", args[0]);
  return Math.sinh(args[0]);
};
var coshFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `cosh expects 1 argument, got ${args.length}`);
  checkNumberB("cosh", args[0]);
  return Math.cosh(args[0]);
};
var tanhFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `tanh expects 1 argument, got ${args.length}`);
  checkNumberB("tanh", args[0]);
  return Math.tanh(args[0]);
};
var cbrtFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `cbrt expects 1 argument, got ${args.length}`);
  checkNumberB("cbrt", args[0]);
  return Math.cbrt(args[0]);
};
var hypotFn = (args) => {
  if (args.length < 2) throw new SxprError("builtin", `hypot expects at least 2 arguments, got ${args.length}`);
  for (const v of args) checkNumberB("hypot", v);
  return Math.hypot(...args);
};
var delayFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `delay expects 1 argument, got ${args.length}`);
  checkCallableB("delay", args[0]);
  return new Promise2(args[0]);
};
var forceFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `force expects 1 argument, got ${args.length}`);
  const [p] = args;
  if (!(p instanceof Promise2)) return p;
  if (!p.forced) {
    p.value = apply(p.thunk, []);
    p.forced = true;
  }
  return p.value;
};
var promiseQFn = predicateQ("promise?", (v) => v instanceof Promise2);
var exactQFn = predicateQ("exact?", (v) => typeof v === "number");
var inexactQFn = predicateQ("inexact?", (v) => typeof v === "number");
var integerSqrtFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `integer-sqrt expects 1 argument, got ${args.length}`);
  checkNumberB("integer-sqrt", args[0]);
  if (!Number.isInteger(args[0]) || args[0] < 0) throw new SxprError("builtin", `integer-sqrt expects a non-negative integer, got ${format(args[0])}`);
  return Math.floor(Math.sqrt(args[0]));
};
var keywordQFn = predicateQ("keyword?", (v) => v instanceof Keyword);
var keywordToStringFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `keyword->string expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Keyword)) throw new SxprError("builtin", `keyword->string expects a keyword, got ${format(v)}`);
  return v.name;
};
var stringToKeywordFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `string->keyword expects 1 argument, got ${args.length}`);
  const [s] = args;
  if (typeof s !== "string") throw new SxprError("builtin", `string->keyword expects a string, got ${format(s)}`);
  return new Keyword(s);
};
var EMPTY_STREAM = new Stream([]);
var streamFn = (args) => args.length === 0 ? EMPTY_STREAM : new Stream([...args]);
var streamNullFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `stream-null expects 0 arguments, got ${args.length}`);
  return EMPTY_STREAM;
};
var streamNullQFn = predicateQ("stream-null?", (v) => v instanceof Stream && v.items.length === 0);
var streamConsFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-cons expects 2 arguments, got ${args.length}`);
  const [x, rest] = args;
  if (!(rest instanceof Stream)) throw new SxprError("builtin", `stream-cons expects a stream, got ${format(rest)}`);
  return new Stream([x, ...rest.items]);
};
var streamCarFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `stream-car expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Stream) || v.items.length === 0) throw new SxprError("builtin", `stream-car expects a non-empty stream, got ${format(v)}`);
  return v.items[0];
};
var streamCdrFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `stream-cdr expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Stream) || v.items.length === 0) throw new SxprError("builtin", `stream-cdr expects a non-empty stream, got ${format(v)}`);
  return new Stream(v.items.slice(1));
};
var streamRefFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-ref expects 2 arguments, got ${args.length}`);
  const [v, i] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-ref expects a stream, got ${format(v)}`);
  if (!Number.isInteger(i)) throw new SxprError("builtin", `stream-ref expects an integer index, got ${format(i)}`);
  if (i < 0 || i >= v.items.length) throw new SxprError("builtin", `stream-ref: index out of range: ${format(i)}`);
  return v.items[i];
};
var streamToListFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `stream->list expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream->list expects a stream, got ${format(v)}`);
  return [...v.items];
};
var streamLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `stream-length expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-length expects a stream, got ${format(v)}`);
  return v.items.length;
};
var streamTakeFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-take expects 2 arguments, got ${args.length}`);
  const [v, n] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-take expects a stream, got ${format(v)}`);
  if (!Number.isInteger(n)) throw new SxprError("builtin", `stream-take expects an integer, got ${format(n)}`);
  if (n < 0) throw new SxprError("builtin", `stream-take: count must be non-negative, got ${format(n)}`);
  return new Stream(v.items.slice(0, n));
};
var streamDropFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-drop expects 2 arguments, got ${args.length}`);
  const [v, n] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-drop expects a stream, got ${format(v)}`);
  if (!Number.isInteger(n)) throw new SxprError("builtin", `stream-drop expects an integer, got ${format(n)}`);
  if (n < 0) throw new SxprError("builtin", `stream-drop: count must be non-negative, got ${format(n)}`);
  return new Stream(v.items.slice(n));
};
var streamMapFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-map expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("stream-map", f);
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-map expects a stream, got ${format(v)}`);
  return new Stream(v.items.map((x) => apply(f, [x])));
};
var streamFilterFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `stream-filter expects 2 arguments, got ${args.length}`);
  const [f, v] = args;
  checkCallableB("stream-filter", f);
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-filter expects a stream, got ${format(v)}`);
  return new Stream(v.items.filter((x) => apply(f, [x]) !== false));
};
var streamAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-append expects a stream, got ${format(v)}`);
  }
  if (args.length === 0) return EMPTY_STREAM;
  return new Stream(args.flatMap((v) => v.items));
};
var streamReverseFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `stream-reverse expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError("builtin", `stream-reverse expects a stream, got ${format(v)}`);
  return new Stream([...v.items].reverse());
};
var dateFn = (args) => {
  if (args.length !== 9) throw new SxprError("builtin", `date expects 9 arguments, got ${args.length}`);
  for (const v of args) checkNumberB("date", v);
  return new Date(args[0], args[1], args[2], args[3], args[4], args[5], args[6], args[7], args[8]);
};
var dateQFn = predicateQ("date?", (v) => v instanceof Date);
var dateYearFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-year expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-year expects a date, got ${format(v)}`);
  return v.year;
};
var dateMonthFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-month expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-month expects a date, got ${format(v)}`);
  return v.month;
};
var dateDayFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-day expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-day expects a date, got ${format(v)}`);
  return v.day;
};
var dateHourFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-hour expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-hour expects a date, got ${format(v)}`);
  return v.hour;
};
var dateMinuteFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-minute expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-minute expects a date, got ${format(v)}`);
  return v.minute;
};
var dateSecondFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-second expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-second expects a date, got ${format(v)}`);
  return v.second;
};
var dateWeekDayFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-week-day expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-week-day expects a date, got ${format(v)}`);
  return v.weekDay;
};
var dateYearDayFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-year-day expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-year-day expects a date, got ${format(v)}`);
  return v.yearDay;
};
var dateZoneOffsetFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `date-zone-offset expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date-zone-offset expects a date, got ${format(v)}`);
  return v.zoneOffset;
};
var exnFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exn expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (typeof v !== "string") throw new SxprError("builtin", `exn expects a string, got ${format(v)}`);
  return new Exn(v);
};
var exnQFn = predicateQ("exn?", (v) => v instanceof Exn);
var exnMessageFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `exn-message expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Exn)) throw new SxprError("builtin", `exn-message expects an exn, got ${format(v)}`);
  return v.message;
};
var raiseFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `raise expects 1 argument, got ${args.length}`);
  const [v] = args;
  throw new SxprError("user", v instanceof Exn ? v.message : format(v), { value: v });
};
var valuesFn = (args) => new Values([...args]);
var quotientRemainderFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `quotient/remainder expects 2 arguments, got ${args.length}`);
  checkNumbers("quotient/remainder", args);
  return new Values([quotientFn(args), remainderFn(args)]);
};
var dateToStringFn = (args) => {
  if (args.length < 1 || args.length > 2) throw new SxprError("builtin", `date->string expects 1 or 2 arguments, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError("builtin", `date->string expects a date, got ${format(v)}`);
  const fmt = args.length === 2 ? args[1] : "~Y-~m-~d ~H:~M:~S";
  if (args.length === 2) checkString("date->string", args[1]);
  let out = "";
  let i = 0;
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch !== "~") {
      out += ch;
      i += 1;
      continue;
    }
    if (i === fmt.length - 1) throw new SxprError("builtin", "date->string: incomplete directive");
    const dir = fmt[i + 1];
    if (dir === "Y") {
      out += String(v.year);
      i += 2;
    } else if (dir === "m") {
      out += String(v.month).padStart(2, "0");
      i += 2;
    } else if (dir === "d") {
      out += String(v.day).padStart(2, "0");
      i += 2;
    } else if (dir === "H") {
      out += String(v.hour).padStart(2, "0");
      i += 2;
    } else if (dir === "M") {
      out += String(v.minute).padStart(2, "0");
      i += 2;
    } else if (dir === "S") {
      out += String(v.second).padStart(2, "0");
      i += 2;
    } else if (dir === "~") {
      out += "~";
      i += 2;
    } else throw new SxprError("builtin", `date->string: unknown directive ~${dir}`);
  }
  return out;
};
var stringToDateFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `string->date expects 2 arguments, got ${args.length}`);
  const [s, fmt] = args;
  checkString("string->date", s);
  checkString("string->date", fmt);
  let pattern = "^";
  const groups = {};
  let gi = 0;
  let i = 0;
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch !== "~") {
      pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      i += 1;
      continue;
    }
    if (i === fmt.length - 1) throw new SxprError("builtin", "string->date: incomplete directive");
    const dir = fmt[i + 1];
    if (dir === "~") {
      pattern += "~";
      i += 2;
      continue;
    }
    if (dir === "Y") {
      pattern += "(\\d{4})";
      groups.Y = ++gi;
      i += 2;
      continue;
    }
    if (dir === "m" || dir === "d" || dir === "H" || dir === "M" || dir === "S") {
      pattern += "(\\d{2})";
      groups[dir] = ++gi;
      i += 2;
      continue;
    }
    throw new SxprError("builtin", `string->date: unknown directive ~${dir}`);
  }
  pattern += "$";
  const m = new RegExp(pattern).exec(s);
  if (m === null) throw new SxprError("builtin", `string->date: string ${format(s)} does not match format ${format(fmt)}`);
  const num = (letter) => groups[letter] === void 0 ? 0 : Number(m[groups[letter]]);
  const year = num("Y"), month = num("m"), day = num("d"), hour = num("H"), minute = num("M"), second = num("S");
  const utc = globalThis.Date.UTC(year, month - 1, day);
  const weekDay = new globalThis.Date(utc).getUTCDay();
  const yearDay = Math.floor((utc - globalThis.Date.UTC(year, 0, 1)) / 864e5) + 1;
  return dateFn([year, month, day, hour, minute, second, weekDay, yearDay, 0]);
};
var makeParameterFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `make-parameter expects 1 argument, got ${args.length}`);
  return new Parameter(args[0]);
};
var parameterQFn = predicateQ("parameter?", (v) => v instanceof Parameter);
var openInputStringFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `open-input-string expects 1 argument, got ${args.length}`);
  checkString("open-input-string", args[0]);
  return new InputPort(args[0]);
};
var readLineFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `read-line expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError("builtin", `read-line expects a port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError("builtin", "read-line: port is closed");
  const port = args[0];
  if (port.position >= port.content.length) return EOF;
  const line = /^[^\n\r]*/.exec(port.content.slice(port.position))[0];
  port.position += line.length;
  if (port.position < port.content.length) {
    port.position += port.content[port.position] === "\r" && port.content[port.position + 1] === "\n" ? 2 : 1;
  }
  return line;
};
var readStringFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `read-string expects 2 arguments, got ${args.length}`);
  checkNumberB("read-string", args[0]);
  const [count, port] = args;
  if (!(port instanceof InputPort)) throw new SxprError("builtin", `read-string expects a port, got ${format(port)}`);
  if (port.closed) throw new SxprError("builtin", "read-string: port is closed");
  if (count === 0) return "";
  if (count < 0) {
    const whole = port.content;
    port.position = port.content.length;
    return whole;
  }
  if (port.position >= port.content.length) return EOF;
  const s = port.content.slice(port.position, port.position + count);
  port.position += s.length;
  return s;
};
var readCharFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `read-char expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError("builtin", `read-char expects a port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError("builtin", "read-char: port is closed");
  const port = args[0];
  if (port.position >= port.content.length) return EOF;
  const ch = port.content[port.position];
  port.position += 1;
  return ch;
};
var eofFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `eof expects 0 arguments, got ${args.length}`);
  return EOF;
};
var eofQFn = predicateQ("eof?", (v) => v instanceof Eof);
var openOutputStringFn = (args) => {
  if (args.length !== 0) throw new SxprError("builtin", `open-output-string expects 0 arguments, got ${args.length}`);
  return new OutputPort();
};
var outputPortQFn = predicateQ("output-port?", (v) => v instanceof OutputPort);
var getOutputStringFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `get-output-string expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof OutputPort)) throw new SxprError("builtin", `get-output-string expects a port, got ${format(args[0])}`);
  return args[0].content;
};
var displayToPortFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `display-to-port expects 2 arguments, got ${args.length}`);
  if (!(args[1] instanceof OutputPort)) throw new SxprError("builtin", `display-to-port expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError("builtin", "display-to-port: port is closed");
  args[1].content += format(args[0]);
  return VOID;
};
var writeStringFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `write-string expects 2 arguments, got ${args.length}`);
  checkString("write-string", args[0]);
  if (!(args[1] instanceof OutputPort)) throw new SxprError("builtin", `write-string expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError("builtin", "write-string: port is closed");
  args[1].content += args[0];
  return VOID;
};
var writeCharFn = (args) => {
  if (args.length !== 2) throw new SxprError("builtin", `write-char expects 2 arguments, got ${args.length}`);
  checkString("write-char", args[0]);
  if (args[0].length !== 1) throw new SxprError("builtin", `write-char expects a single character, got ${format(args[0])}`);
  if (!(args[1] instanceof OutputPort)) throw new SxprError("builtin", `write-char expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError("builtin", "write-char: port is closed");
  args[1].content += args[0];
  return VOID;
};
var closeInputPortFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `close-input-port expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError("builtin", `close-input-port expects an input port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError("builtin", "close-input-port: port is already closed");
  args[0].closed = true;
  return VOID;
};
var closeOutputPortFn = (args) => {
  if (args.length !== 1) throw new SxprError("builtin", `close-output-port expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof OutputPort)) throw new SxprError("builtin", `close-output-port expects an output port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError("builtin", "close-output-port: port is already closed");
  args[0].closed = true;
  return VOID;
};
var portQFn = predicateQ("port?", (v) => v instanceof InputPort || v instanceof OutputPort);
var BUILTIN_TABLE = {
  "+": (args) => fold("+", args),
  "-": (args) => fold("-", args),
  "*": (args) => fold("*", args),
  "/": (args) => fold("/", args),
  "=": (args) => compare("=", args),
  "<": (args) => compare("<", args),
  ">": (args) => compare(">", args),
  "<=": (args) => compare("<=", args),
  ">=": (args) => compare(">=", args),
  not: listOp("not", (v) => v === false),
  cons: consFn,
  car: carFn,
  cdr: cdrFn,
  list: (args) => [...args],
  "null?": listOp("null?", (v) => Array.isArray(v) && v.length === 0),
  display: (args) => {
    checkArity("display", args, 1);
    write(format(args[0]) + "\n");
    return args[0];
  },
  str: listOp("str", (v) => format(v)),
  strlen: (args) => {
    strArity("strlen", args, 1);
    checkString("strlen", args[0]);
    return args[0].length;
  },
  "str-append": (args) => {
    args.forEach((v) => checkString("str-append", v));
    return args.join("");
  },
  "str-ref": (args) => {
    strArity("str-ref", args, 2);
    const [s, i] = args;
    if (typeof s !== "string") throw new SxprError("builtin", `str-ref expects a string as its first argument, got ${format(s)}`);
    if (typeof i !== "number") throw new SxprError("builtin", `str-ref expects a number as its second argument, got ${format(i)}`);
    if (!Number.isInteger(i) || i < 0 || i >= s.length) {
      throw new SxprError("builtin", `str-ref: index ${format(i)} out of range for string of length ${s.length}`);
    }
    return s[i];
  },
  "str-substr": (args) => {
    if (args.length !== 3) {
      throw new SxprError("builtin", `str-substr expects 2 arguments, got ${args.length}`);
    }
    const [s, f, t] = args;
    if (typeof s !== "string") throw new SxprError("builtin", `str-substr expects a string as its first argument, got ${format(s)}`);
    if (typeof f !== "number") throw new SxprError("builtin", `str-substr expects a number as its second argument, got ${format(f)}`);
    if (!Number.isInteger(f) || f < 0 || f > s.length) {
      throw new SxprError("builtin", `str-substr: from ${format(f)} out of range for string of length ${s.length}`);
    }
    if (typeof t !== "number") throw new SxprError("builtin", `str-substr expects a number as its third argument, got ${format(t)}`);
    if (!Number.isInteger(t)) {
      throw new SxprError("builtin", `str-substr: to must be an integer, got ${format(t)}`);
    }
    const clampedT = Math.min(Math.max(t, 0), s.length);
    return s.slice(f, clampedT);
  },
  "str-upcase": (args) => {
    strArity("str-upcase", args, 1);
    checkString("str-upcase", args[0]);
    return args[0].toUpperCase();
  },
  "str-downcase": (args) => {
    strArity("str-downcase", args, 1);
    checkString("str-downcase", args[0]);
    return args[0].toLowerCase();
  },
  length: (args) => {
    listArity("length", args, 1);
    checkListArg("length", "", args[0]);
    return args[0].length;
  },
  "list-ref": (args) => {
    listArity("list-ref", args, 2);
    checkListArg("list-ref", "first", args[0]);
    const [list, i] = args;
    if (typeof i !== "number") throw new SxprError("builtin", `list-ref expects a number as its second argument, got ${format(i)}`);
    const n = list.length;
    if (!Number.isInteger(i) || i < 0 || i >= n) {
      throw new SxprError("builtin", `list-ref: index ${format(i)} out of range for list of length ${n}`);
    }
    return list[i];
  },
  reverse: (args) => {
    listArity("reverse", args, 1);
    checkListArg("reverse", "", args[0]);
    return args[0].slice().reverse();
  },
  map: (args) => {
    listArity("map", args, 2);
    checkFunction("map", args[0]);
    checkListArg("map", "second", args[1]);
    return args[1].map((x) => apply(args[0], [x]));
  },
  filter: (args) => {
    listArity("filter", args, 2);
    checkFunction("filter", args[0]);
    checkListArg("filter", "second", args[1]);
    return args[1].filter((x) => apply(args[0], [x]) !== false);
  },
  fold: (args) => {
    listArity("fold", args, 3);
    checkFunction("fold", args[0]);
    checkListArg("fold", "third", args[2]);
    let acc = args[1];
    for (const x of args[2]) {
      acc = apply(args[0], [x, acc]);
    }
    return acc;
  },
  min: (args) => {
    if (args.length === 0) throw new SxprError("builtin", "min expects at least 1 argument, got 0");
    checkNumbers("min", args);
    return Math.min(...args);
  },
  max: (args) => {
    if (args.length === 0) throw new SxprError("builtin", "max expects at least 1 argument, got 0");
    checkNumbers("max", args);
    return Math.max(...args);
  },
  mod: (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `mod expects 2 arguments, got ${args.length}`);
    checkNumbers("mod", args);
    return args[0] % args[1];
  },
  abs: (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `abs expects 1 argument, got ${args.length}`);
    checkNumbers("abs", args);
    return Math.abs(args[0]);
  },
  "read-file": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `read-file expects 1 argument, got ${args.length}`);
    const [p] = args;
    if (typeof p !== "string") throw new SxprError("builtin", `read-file expects a string as its first argument, got ${renderArg(p)}`);
    try {
      return readFileSync(p, "utf8");
    } catch (err) {
      if (err.code === "ENOENT") throw new SxprError("builtin", `read-file: no such file: ${p}`);
      throw new SxprError("builtin", `read-file: ${err.message}`);
    }
  },
  "write-file": (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `write-file expects 2 arguments, got ${args.length}`);
    const [p, c] = args;
    if (typeof p !== "string") throw new SxprError("builtin", `write-file expects a string as its first argument, got ${renderArg(p)}`);
    if (typeof c !== "string") throw new SxprError("builtin", `write-file expects a string as its second argument, got ${renderArg(c)}`);
    try {
      writeFileSync(p, c, "utf8");
    } catch (err) {
      throw new SxprError("builtin", `write-file: ${err.message}`);
    }
    return c;
  },
  "file-exists?": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `file-exists? expects 1 argument, got ${args.length}`);
    const [p] = args;
    if (typeof p !== "string") throw new SxprError("builtin", `file-exists? expects a string as its first argument, got ${renderArg(p)}`);
    return existsSync(p);
  },
  "parse-int": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `parse-int expects 1 argument, got ${args.length}`);
    const [s] = args;
    if (typeof s !== "string") throw new SxprError("builtin", `parse-int expects a string, got ${format(s)}`);
    if (!/^[+-]?\d+$/.test(s)) throw new SxprError("builtin", `parse-int: invalid integer: ${s}`);
    const n = Number(s);
    return n === 0 ? 0 : n;
  },
  sort: (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `sort expects 2 arguments, got ${args.length}`);
    const [lst, cmp] = args;
    if (!Array.isArray(lst)) throw new SxprError("builtin", `sort expects a list, got ${format(lst)}`);
    if (!(typeof cmp === "function" || cmp instanceof Closure)) throw new SxprError("builtin", `sort expects a comparator function, got ${format(cmp)}`);
    return stableMergeSort(lst, (a, b) => apply(cmp, [a, b]) !== false);
  },
  error: (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `error expects 1 argument, got ${args.length}`);
    const [msg] = args;
    if (typeof msg !== "string") throw new SxprError("builtin", `error expects a string, got ${format(msg)}`);
    throw new SxprError("user", msg, new Exn(msg));
  },
  assoc: (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `assoc expects 2 arguments, got ${args.length}`);
    const [key, alist] = args;
    if (!Array.isArray(alist)) throw new SxprError("builtin", `assoc expects a list, got ${format(alist)}`);
    for (const el of alist) {
      if (!Array.isArray(el)) continue;
      if (deepEqual(key, el[0])) return el;
    }
    return false;
  },
  "string=?": strCompare("string=?", (a, b) => a === b),
  "string<?": strCompare("string<?", (a, b) => a < b),
  "string>?": strCompare("string>?", (a, b) => a > b),
  "string<=?": strCompare("string<=?", (a, b) => a <= b),
  "string>=?": strCompare("string>=?", (a, b) => a >= b),
  gensym: (args) => {
    if (args.length > 1) throw new SxprError("builtin", `gensym expects at most 1 argument, got ${args.length}`);
    const prefix = args.length === 1 ? args[0] : "g";
    if (typeof prefix !== "string") throw new SxprError("builtin", `gensym expects a string prefix, got ${format(prefix)}`);
    gensymCounter++;
    return new Sym(`${prefix}${gensymCounter}`);
  },
  "number->string": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `number->string expects 1 argument, got ${args.length}`);
    const [n] = args;
    if (typeof n !== "number") throw new SxprError("builtin", `number->string expects a number, got ${format(n)}`);
    return String(n);
  },
  "string->symbol": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `string->symbol expects 1 argument, got ${args.length}`);
    const [s] = args;
    if (typeof s !== "string") throw new SxprError("builtin", `string->symbol expects a string, got ${format(s)}`);
    return new Sym(s);
  },
  "set-car!": (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `set-car! expects 2 arguments, got ${args.length}`);
    const [lst, v] = args;
    if (!Array.isArray(lst)) throw new SxprError("builtin", `set-car! expects a list, got ${format(lst)}`);
    if (lst.length === 0) throw new SxprError("builtin", "set-car!: cannot set car of an empty list");
    lst[0] = v;
    return lst;
  },
  "set-cdr!": (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `set-cdr! expects 2 arguments, got ${args.length}`);
    const [lst, v] = args;
    if (!Array.isArray(lst)) throw new SxprError("builtin", `set-cdr! expects a list, got ${format(lst)}`);
    if (lst.length === 0) throw new SxprError("builtin", "set-cdr!: cannot set cdr of an empty list");
    if (!Array.isArray(v)) throw new SxprError("builtin", `set-cdr! expects a list value, got ${format(v)}`);
    lst.length = 1;
    for (const el of v) lst.push(el);
    return lst;
  },
  "watch-dir": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `watch-dir expects 1 argument, got ${args.length}`);
    const [p] = args;
    if (typeof p !== "string") throw new SxprError("builtin", `watch-dir expects a string, got ${format(p)}`);
    if (!existsSync(p)) throw new SxprError("builtin", `watch-dir: no such directory: ${p}`);
    const watcher = new Watcher(p, null);
    watcher.handle = watch(p, { persistent: false }, (eventType) => {
      if (!watcher.closed) watcher.events.push(eventType);
    });
    return watcher;
  },
  "watch-events": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `watch-events expects 1 argument, got ${args.length}`);
    const [w] = args;
    if (!(w instanceof Watcher)) throw new SxprError("builtin", `watch-events expects a watcher, got ${format(w)}`);
    if (w.closed) throw new SxprError("builtin", "watch-events: watcher is closed");
    const events = w.events.slice();
    w.events.length = 0;
    return events;
  },
  "watch-close": (args) => {
    if (args.length !== 1) throw new SxprError("builtin", `watch-close expects 1 argument, got ${args.length}`);
    const [w] = args;
    if (!(w instanceof Watcher)) throw new SxprError("builtin", `watch-close expects a watcher, got ${format(w)}`);
    if (w.closed) throw new SxprError("builtin", "watch-close: watcher is already closed");
    w.handle.close();
    w.closed = true;
    return w;
  },
  "heap-dump": (args) => {
    if (args.length !== 0) throw new SxprError("builtin", `heap-dump expects 0 arguments, got ${args.length}`);
    return [...installedEnv.bindings.keys()].sort().map((name) => [new Sym(name), typeName(installedEnv.bindings.get(name))]);
  },
  "mem-usage": (args) => {
    if (args.length !== 0) throw new SxprError("builtin", `mem-usage expects 0 arguments, got ${args.length}`);
    return process.memoryUsage().heapUsed;
  },
  hash: hashFn,
  "hash-set!": hashSetFn,
  "hash-ref": hashRefFn,
  "hash-has?": hashHasFn,
  "hash-size": hashSizeFn,
  "hash->list": hashToListFn,
  "for-each": (args) => {
    if (args.length !== 2) throw new SxprError("builtin", `for-each expects 2 arguments, got ${args.length}`);
    const [f, lst] = args;
    if (!(typeof f === "function" || f instanceof Closure)) {
      throw new SxprError("builtin", `for-each expects a function, got ${format(f)}`);
    }
    if (!Array.isArray(lst)) throw new SxprError("builtin", `for-each expects a list, got ${format(lst)}`);
    for (const x of lst) {
      apply(f, [x]);
    }
    return false;
  },
  "equal?": equalFn,
  vector: vectorFn,
  "vector-ref": vectorRefFn,
  "vector-set!": vectorSetFn,
  "vector-length": vectorLengthFn,
  "vector->list": vectorToListFn,
  "list->vector": listToVectorFn,
  "vector?": vectorQFn,
  "handler-push!": handlerPushFn,
  "handler-pop!": handlerPopFn,
  "handler-count": handlerCountFn,
  floor: floorFn,
  ceil: ceilFn,
  round: roundFn,
  sqrt: sqrtFn,
  expt: exptFn,
  "even?": evenFn,
  "odd?": oddFn,
  "zero?": zeroFn,
  "positive?": positiveFn,
  "negative?": negativeFn,
  append: appendFn,
  take: takeFn,
  drop: dropFn,
  range: rangeFn,
  zip: zipFn,
  "member?": memberQFn,
  last: lastFn,
  "type-of": typeOfFn,
  "string-reverse": stringReverseFn,
  "string-trim": stringTrimFn,
  "string-split": stringSplitFn,
  "string-join": stringJoinFn,
  "string-indexof": stringIndexofFn,
  "string-replace": stringReplaceFn,
  "symbol->string": symbolToStringFn,
  "string->number": stringToNumberFn,
  "number?": numberQFn,
  "string?": stringQFn,
  "boolean?": booleanQFn,
  "symbol?": symbolQFn,
  "list?": listQFn,
  "closure?": closureQFn,
  "macro?": macroQFn,
  "hash?": hashQFn,
  "fiber?": fiberQFn,
  "watcher?": watcherQFn,
  "procedure?": procedureQFn,
  "exists?": existsFn,
  "all?": allFn,
  "find": findFn,
  "count": countFn,
  "to-json": toJsonFn,
  "from-json": fromJsonFn,
  "list-set!": listSetFn,
  "list-copy": listCopyFn,
  "hash-keys": hashKeysFn,
  "hash-values": hashValuesFn,
  "hash-remove!": hashRemoveFn,
  "hash-update!": hashUpdateFn,
  "hash-clear!": hashClearFn,
  "hash-copy": hashCopyFn,
  "eq?": eqFn,
  member: memberFn,
  assq: assqFn,
  identity: identityFn,
  compose: composeFn,
  const: constFn,
  "sort-by": sortByFn,
  "group-by": groupByFn,
  "deep-copy": deepCopyFn,
  "curry": curryFn,
  "string-upcase": stringUpcaseFn,
  "string-downcase": stringDowncaseFn,
  "apply": applyFn,
  "gcd": gcdFn,
  "lcm": lcmFn,
  "remove": removeFn,
  "dedupe": dedupeFn,
  "vector-copy": vectorCopyFn,
  "vector-fill!": vectorFillFn,
  "flatten": flattenFn,
  "partition": partitionFn,
  "replicate": replicateFn,
  "str-repeat": strRepeatFn,
  "number->hex": numberHexFn,
  "hex->number": hexNumberFn,
  "number->binary": numberBinaryFn,
  "binary->number": binaryNumberFn,
  "number->octal": numberOctalFn,
  "octal->number": octalNumberFn,
  "pair?": pairQFn,
  "butlast": butlastFn,
  "string-pad": stringPadFn,
  "take-right": takeRightFn,
  "drop-right": dropRightFn,
  "string-lastindexof": stringLastindexofFn,
  "string-starts-with?": stringStartsWithFn,
  "string-ends-with?": stringEndsWithFn,
  truncate: truncateFn,
  "string->list": stringToListFn,
  "list->string": listToStringFn,
  "string-empty?": stringEmptyQFn,
  "list-tail": listTailFn,
  "vector-empty?": vectorEmptyQFn,
  "hash-empty?": hashEmptyQFn,
  "take-while": takeWhileFn,
  "drop-while": dropWhileFn,
  "string-count": stringCountFn,
  "union": unionFn,
  "intersection": intersectionFn,
  "difference": differenceFn,
  "memq": memqFn,
  "list-index": listIndexFn,
  "vector-index": vectorIndexFn,
  "string-contains?": stringContainsQFn,
  "vector-map": vectorMapFn,
  "vector-for-each": vectorForEachFn,
  "vector-append": vectorAppendFn,
  "hash-map": hashMapFn,
  "hash-for-each": hashForEachFn,
  "vector-count": vectorCountFn,
  "vector-member": vectorMemberFn,
  "subset?": subsetQFn,
  "foldr": foldrFn,
  "append-map": appendMapFn,
  "filter-map": filterMapFn,
  "string-append": stringAppendFn,
  "string-ref": stringRefFn,
  "string-length": stringLengthFn,
  "assv": assvFn,
  "string-copy": stringCopyFn,
  "substring": substringFn,
  "symbol=?": symbolEqQFn,
  "boolean=?": booleanEqQFn,
  "quotient": quotientFn,
  "remainder": remainderFn,
  "modulo": moduloFn,
  "cadr": cadrFn,
  "cddr": cddrFn,
  "caddr": caddrFn,
  "memp": mempFn,
  "assp": asspFn,
  "add1": add1Fn,
  "sub1": sub1Fn,
  "string-titlecase": stringTitlecaseFn,
  "caar": caarFn,
  "cdar": cdarFn,
  "cadddr": cadddrFn,
  "cdddr": cdddrFn,
  "format": formatFn,
  "first": firstFn,
  "second": secondFn,
  "third": thirdFn,
  "fourth": fourthFn,
  "fifth": fifthFn,
  "cddddr": cddddrFn,
  "void": voidFn,
  "void?": voidQFn,
  "make-string": makeStringFn,
  "string-foldcase": stringFoldcaseFn,
  "eqv?": eqvQFn,
  "exact": exactFn,
  "inexact": inexactFn,
  "write": writeFn,
  "print": printFn,
  "newline": newlineFn,
  "box": boxFn,
  "box-immutable": boxImmutableFn,
  "unbox": unboxFn,
  "set-box!": setBoxFn,
  "box?": boxQFn,
  "andmap": andmapFn,
  "ormap": ormapFn,
  "foldl": foldlFn,
  "compose1": compose1Fn,
  "exact->inexact": exactToInexactFn,
  "inexact->exact": inexactToExactFn,
  "exact-round": exactRoundFn,
  "exact-truncate": exactTruncateFn,
  "exact-floor": exactFloorFn,
  "exact-ceiling": exactCeilingFn,
  "negate": negateFn,
  "square": squareFn,
  "real?": realQFn,
  "rational?": rationalQFn,
  "nan?": nanQFn,
  "infinite?": infiniteQFn,
  "finite?": finiteQFn,
  "remv": remvFn,
  "remq": remqFn,
  "numerator": numeratorFn,
  "denominator": denominatorFn,
  "make-list": makeListFn,
  "make-vector": makeVectorFn,
  "displayln": displaylnFn,
  "writeln": writelnFn,
  "printf": printfFn,
  "complex?": complexQFn,
  "integer?": integerQFn,
  "exact-integer?": exactIntegerQFn,
  "exact-nonnegative-integer?": exactNonNegIntQFn,
  "bit-and": bitAndFn,
  "bit-or": bitOrFn,
  "bit-xor": bitXorFn,
  "bit-not": bitNotFn,
  "arithmetic-shift": arithmeticShiftFn,
  "regexp-match": regexpMatchFn,
  "regexp-replace": regexpReplaceFn,
  "regexp-split": regexpSplitFn,
  "regexp-quote": regexpQuoteFn,
  "list*": listStarFn,
  "append*": appendStarFn,
  "make-hash": makeHashFn,
  "getenv": getEnvFn,
  "random": randomFn,
  "current-inexact-milliseconds": currentInexactMillisecondsFn,
  "file-size": fileSizeFn,
  "hash-set*!": hashSetStarFn,
  "bytes?": bytesQFn,
  "make-bytes": makeBytesFn,
  "bytes-ref": bytesRefFn,
  "bytes-set!": bytesSetFn,
  "bytes-length": bytesLengthFn,
  "bytes-copy": bytesCopyFn,
  "bytes=?": bytesEqualFn,
  "string->bytes": stringToBytesFn,
  "bytes->string": bytesToStringFn,
  "bytes-append": bytesAppendFn,
  "cube": cubeFn,
  "memv": memvFn,
  "remv*": remvStarFn,
  "remq*": remqStarFn,
  "remove*": removeStarFn,
  "box-cas!": boxCasFn,
  "current-seconds": currentSecondsFn,
  "current-inexact-monotonic-milliseconds": currentInexactMonotonicMillisecondsFn,
  "bytes<?": bytesLessFn,
  "sin": sinFn,
  "cos": cosFn,
  "tan": tanFn,
  "asin": asinFn,
  "acos": acosFn,
  "atan": atanFn,
  "log": logFn,
  "exp": expFn,
  "log2": log2Fn,
  "log10": log10Fn,
  "sinh": sinhFn,
  "cosh": coshFn,
  "tanh": tanhFn,
  "cbrt": cbrtFn,
  "hypot": hypotFn,
  "delay": delayFn,
  "force": forceFn,
  "promise?": promiseQFn,
  "exact?": exactQFn,
  "inexact?": inexactQFn,
  "integer-sqrt": integerSqrtFn,
  "keyword?": keywordQFn,
  "keyword->string": keywordToStringFn,
  "string->keyword": stringToKeywordFn,
  "stream": streamFn,
  "stream-null": streamNullFn,
  "stream-null?": streamNullQFn,
  "stream-cons": streamConsFn,
  "stream-car": streamCarFn,
  "stream-cdr": streamCdrFn,
  "stream-ref": streamRefFn,
  "stream->list": streamToListFn,
  "stream-length": streamLengthFn,
  "stream-take": streamTakeFn,
  "stream-drop": streamDropFn,
  "stream-map": streamMapFn,
  "stream-filter": streamFilterFn,
  "stream-append": streamAppendFn,
  "stream-reverse": streamReverseFn,
  "date": dateFn,
  "date?": dateQFn,
  "date-year": dateYearFn,
  "date-month": dateMonthFn,
  "date-day": dateDayFn,
  "date-hour": dateHourFn,
  "date-minute": dateMinuteFn,
  "date-second": dateSecondFn,
  "date-week-day": dateWeekDayFn,
  "date-year-day": dateYearDayFn,
  "date-zone-offset": dateZoneOffsetFn,
  "exn": exnFn,
  "exn?": exnQFn,
  "exn-message": exnMessageFn,
  "raise": raiseFn,
  "values": valuesFn,
  "quotient/remainder": quotientRemainderFn,
  "date->string": dateToStringFn,
  "string->date": stringToDateFn,
  "make-parameter": makeParameterFn,
  "parameter?": parameterQFn,
  "open-input-string": openInputStringFn,
  "read-line": readLineFn,
  "read-string": readStringFn,
  "read-char": readCharFn,
  "eof": eofFn,
  "eof?": eofQFn,
  "open-output-string": openOutputStringFn,
  "output-port?": outputPortQFn,
  "get-output-string": getOutputStringFn,
  "display-to-port": displayToPortFn,
  "write-string": writeStringFn,
  "write-char": writeCharFn,
  "close-input-port": closeInputPortFn,
  "close-output-port": closeOutputPortFn,
  "port?": portQFn
};
function installGlobals(opts = {}) {
  write = opts.write ?? ((s) => process.stdout.write(s));
  const env = new Environment(null);
  installedEnv = env;
  for (const [name, fn] of Object.entries(BUILTIN_TABLE)) {
    env.define(name, fn);
  }
  return env;
}

// src/index.js
function runSource(source, opts = {}) {
  const forms = parseAll(tokenize(source));
  return evalProgram(forms, installGlobals(opts));
}
export {
  Box,
  Closure,
  Environment,
  SxprError,
  Sym,
  TOKEN,
  VOID,
  Void,
  evalProgram,
  evaluate,
  format,
  installGlobals,
  parse,
  parseAll,
  runSource,
  tokenize
};
