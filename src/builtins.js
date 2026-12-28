import { SxprError } from './errors.js';
import { format, Closure, Sym, Macro, Fiber, Watcher, HashMap, Vector, Box, Bytes, Promise, Keyword, Stream, Date, Exn, Values, Void, VOID, Parameter, InputPort, Eof, EOF, OutputPort } from './ast.js';
import { Environment } from './env.js';
import { apply } from './eval.js';
import { readFileSync, writeFileSync, existsSync, watch, statSync } from 'node:fs';

function checkNumber(op, v) {
  if (typeof v !== 'number') {
    throw new SxprError('eval', `${op} expects a number, got ${format(v)}`);
  }
  return v;
}

function checkArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('eval', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

function fold(op, args) {
  if (args.length === 0) {
    throw new SxprError('eval', `${op} expects at least 1 argument, got 0`);
  }
  args.forEach((v) => checkNumber(op, v));
  if (op === '+') return args.reduce((a, b) => a + b);
  if (op === '*') return args.reduce((a, b) => a * b);
  if (op === '-') return args.length === 1 ? -args[0] : args.reduce((a, b) => a - b);
  return args.length === 1 ? 1 / args[0] : args.reduce((a, b) => a / b);
}

function compare(op, args) {
  if (args.length !== 2) {
    throw new SxprError('eval', `${op} expects 2 arguments, got ${args.length}`);
  }
  const [a, b] = args;
  checkNumber(op, a);
  checkNumber(op, b);
  switch (op) {
    case '=': return a === b;
    case '<': return a < b;
    case '>': return a > b;
    case '<=': return a <= b;
    default: return a >= b;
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
    throw new SxprError('eval', 'car: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `car expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `car expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError('eval', 'car: empty list');
  return v[0];
}

function cdrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cdr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cdr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cdr expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError('eval', 'cdr: empty list');
  return v.slice(1);
}

function consFn(args) {
  checkArity('cons', args, 2);
  const [a, b] = args;
  if (!Array.isArray(b)) {
    throw new SxprError('eval', `cons expects a list as its second argument, got ${format(b)}`);
  }
  // v0.1 quirk pinned by test/builtins.test.js: cons(1,[2]) throws formatting
  // `a`, not `b` — the check is a === b.length, not "any length-1 tail".
  if (a === b.length) {
    throw new SxprError('eval', `cons expects a list as its second argument, got ${format(a)}`);
  }
  return [a, ...b];
}

function strArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

function listArity(name, args, n) {
  if (args.length !== n) {
    throw new SxprError('builtin', `${name} expects ${n} argument${n === 1 ? '' : 's'}, got ${args.length}`);
  }
}

function checkString(name, v) {
  if (typeof v !== 'string') {
    throw new SxprError('builtin', `${name} expects a string, got ${format(v)}`);
  }
}

function checkListArg(name, pos, v) {
  if (!Array.isArray(v)) {
    throw new SxprError('builtin', `${name} expects a list${pos ? ` as its ${pos} argument` : ''}, got ${format(v)}`);
  }
}

function checkFunction(name, v) {
  const isFunc = typeof v === 'function' || (v && typeof v === 'object' && Array.isArray(v.params));
  if (!isFunc) {
    throw new SxprError('builtin', `${name} expects a function as its first argument, got ${format(v)}`);
  }
}

function renderArg(v) { return typeof v === 'string' ? JSON.stringify(v) : format(v); }
function checkNumbers(name, args) { for (const v of args) { if (typeof v !== 'number') throw new SxprError('builtin', `${name} expects numbers, got ${renderArg(v)}`); } }

function typeName(v) {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'boolean';
  if (v instanceof Sym) return 'symbol';
  if (Array.isArray(v)) return 'list';
  if (v instanceof Closure) return 'closure';
  if (v instanceof Macro) return 'macro';
  if (v instanceof Fiber) return 'fiber';
  if (v instanceof Watcher) return 'watcher';
  if (typeof v === 'function') return 'builtin';
  return 'unknown';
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

// Module-level sink: the hoisted table's `display` entry closes over `write`,
// so installGlobals rebinds this binding from opts instead of declaring a local.
let write = (s) => process.stdout.write(s);
let installedEnv = null;
export function getWriteSink() { return write; }
export function setWriteSink(fn) { write = fn; }
export const HANDLERS = [];

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Sym && b instanceof Sym) return a.name === b.name;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((el, i) => deepEqual(el, b[i]));
  }
  if (a instanceof Vector && b instanceof Vector) {
    return a.items.length === b.items.length && a.items.every((el, i) => deepEqual(el, b.items[i]));
  }
  if (a instanceof Bytes && b instanceof Bytes) {
    return a.data.length === b.data.length && a.data.every((byte, i) => byte === b.data[i]); // mirrors the Vector branch's length+every shape (line 172)
  }
  return false;
}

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

let gensymCounter = 0;
function normalizeKey(v) {
  if (typeof v === 'number') return `num:${String(v)}`;
  if (typeof v === 'string') return `str:${v}`;
  if (typeof v === 'boolean') return `bool:${v ? '#t' : '#f'}`;
  if (v instanceof Sym) return `sym:${v.name}`;
  throw new SxprError('builtin', `hash-set!: unsupported key type: ${format(v)}`);
}

function checkVectorArg(name, v) { if (!(v instanceof Vector)) throw new SxprError('builtin', `${name} expects a vector, got ${format(v)}`); }
function checkVectorIndex(name, v) { if (!Number.isInteger(v)) throw new SxprError('builtin', `${name} expects an integer index, got ${format(v)}`); }
function checkVectorRange(name, i, len) { if (i < 0 || i >= len) throw new SxprError('builtin', `${name}: index out of range: ${format(i)}`); }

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

const equalFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `equal? expects 2 arguments, got ${args.length}`);
  return deepEqual(args[0], args[1]);
};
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
  return HANDLERS.length === 0 ? false : HANDLERS.shift(); // #f on empty stack; the popped value otherwise
};
const handlerCountFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `handler-count expects 0 arguments, got ${args.length}`);
  return HANDLERS.length;
};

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
  const parts = [];
  for (const el of lst) {
    if (typeof el === 'string') parts.push(el);
    else if (el instanceof Sym) parts.push(el.name); // symbols stringify to their names — (quote (a b c)) joins to "a-b-c"
    else throw new SxprError('builtin', `string-join expects strings, got ${format(el)}`); // first offending element
  }
  if (typeof sep !== 'string') throw new SxprError('builtin', `string-join expects a string separator, got ${format(sep)}`);
  return parts.join(sep); // [] → ''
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

const memberFn = (args) => {
  listArity('member', args, 2); // `member expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [x, lst] = args;
  checkListArg('member', '', lst); // `member expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(lst[i], x)) return lst.slice(i); // first equal? match — the §v0.12 member? matching rule
  }
  return false; // absent (or empty list) → #f
};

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

const identityFn = (args) => {
  strArity('identity', args, 1); // `identity expects 1 argument, got <n>` — the v0.13 helper, exact match
  return args[0];
};

const composeFn = (args) => {
  strArity('compose', args, 2); // `compose expects 2 arguments, got <n>` — the v0.13 helper, exact match
  const [f, g] = args;
  checkCallableB('compose', f); // f checked BEFORE g — pinned; `compose expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkCallableB('compose', g); // `compose expects a function, got <format(g)>`
  return (fnArgs) => apply(f, [apply(g, fnArgs)]); // g gets ALL args; f gets g's single result — the §v0.2.7 apply path map uses
};

const constFn = (args) => {
  strArity('const', args, 1); // `const expects 1 argument, got <n>` — the v0.13 helper, exact match
  const [x] = args;
  return () => x; // accepts any number of arguments (ignored); always returns x — the same value/reference
};

// v0.18 — key-function sort (the §v0.5 sort sibling). stableMergeSort (v0.5) is NOT
// reused here and stays untouched: sort-by decorates with f's keys and sorts via V8's
// stable Array.prototype.sort.
// renderDatum — §v0.18.1/§v0.18.5 pinned value rendering: a quoted Sym datum renders as
// its name string and a quoted (vector …) datum renders as a Vector instance (so a key
// datum `(vector 2)` names itself as `#(2)`, not `(vector 2)`); numbers/strings/booleans
// pass through and arrays recurse into newly rendered arrays. The key itself is computed
// from the RAW element — a Sym key must still throw `got a`, never pass as a string.
const renderDatum = (v) => {
  if (v instanceof Sym) return v.name; // Sym datum → its name string
  if (Array.isArray(v)) {
    if (v.length > 0 && v[0] instanceof Sym && v[0].name === 'vector') {
      return new Vector(v.slice(1).map(renderDatum)); // (vector …) datum → Vector → formats `#(…)`
    }
    return v.map(renderDatum); // NEW array, every element rendered
  }
  if (v instanceof Vector) return new Vector(v.items.map(renderDatum));
  return v; // number/string/boolean — as-is
};
const sortByFn = (args) => {
  listArity('sort-by', args, 2); // `sort-by expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [f, lst] = args;
  checkCallableB('sort-by', f); // f checked BEFORE lst — pinned; `sort-by expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkListArg('sort-by', '', lst); // `sort-by expects a list, got <format(lst)>` — the v0.2 helper, exact match
  const decorated = lst.map((x) => { // f applied via the §v0.2.7 apply path map uses — exactly once per element, in order
    const key = apply(f, [x]); // key from the RAW element — a Sym key still throws `got a`
    if (typeof key !== 'number' && typeof key !== 'string') {
      throw new SxprError('builtin', `sort-by: key must be number or string, got ${format(renderDatum(key))}`); // first offending key names itself, rendered per §v0.18.5 (`#(2)` for a (vector 2) datum)
    }
    return [renderDatum(x), key]; // element rendered per §v0.18.1 pinned rows (Sym members become strings)
  });
  decorated.sort((p, q) => (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0)); // V8 Array#sort — stable; < / > compare numbers numerically, strings lexicographically
  return decorated.map((p) => p[0]); // NEW array; the input list is never mutated
};

// v0.18 — key-function grouping (the §v0.18.2 assoc-list builder). The result is an assoc
// list, not a HashMap — f's result is any value, matched via deepEqual (no normalizeKey).
// Pinned rows §v0.18.2: a list element `(k v)` contributes key `k` — f's result, wrapped
// as `(k)` when f returns a bare non-list value so the entry keeps the §v0.6 assoc-entry
// key shape (`(group-by (compose car identity) (quote ((1 a))))` → key `(1)`) — and member
// `v`, the element's second value; a non-list element contributes key `f(x)` and member `x`.
const groupByFn = (args) => {
  listArity('group-by', args, 2); // `group-by expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [f, lst] = args;
  checkCallableB('group-by', f); // f checked BEFORE lst — pinned; `group-by expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  checkListArg('group-by', '', lst); // `group-by expects a list, got <format(lst)>` — the v0.2 helper, exact match
  const keys = [];
  const groups = [];
  for (const x of lst) {
    const rawKey = apply(f, [x]); // the §v0.2.7 apply path — exactly once per element, in order; f's errors propagate
    const key = Array.isArray(x) && !Array.isArray(rawKey) ? [rawKey] : rawKey; // assoc-entry key shape — a bare key produced by a list element is wrapped as `(k)`
    const member = Array.isArray(x) && x.length >= 2 ? x[1] : x; // list element `(k v)` contributes its value `v`; a non-list element contributes itself
    const i = keys.findIndex((k) => deepEqual(k, key)); // key match: the exported deepEqual (the assoc/member? rule) — any value is a legal key
    if (i === -1) { keys.push(key); groups.push([member]); } // first-seen key order
    else groups[i].push(member);                            // elements within each group in original order
  }
  return keys.map((k, i) => [k, groups[i]]); // assoc list: entries (key group...) — the §v0.6 assoc entry shape
};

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

// v0.18 — partial application (the §v0.17 compose/const callable contract).
const curryFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'curry expects at least 1 argument, got 0'); // the min/max "at least 1 … got 0" template, phase builtin — the only arity error curry can produce
  const [f, ...pre] = args;
  checkCallableB('curry', f); // `curry expects a function, got <format(f)>` — the v0.11 handler-push! contract wording
  return (fnArgs) => apply(f, [...pre, ...fnArgs]); // curried args ++ applied args — the §v0.2.7 apply path map uses
};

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

const lcmFn = (args) => {
  listArity('lcm', args, 2); // `lcm expects 2 arguments, got <n>` — the v0.2 helper, exact match
  const [a, b] = args;
  checkIntegerB('lcm', a); // a before b — pinned; `lcm expects an integer, got <format(a)>` — the v0.12 helper
  checkIntegerB('lcm', b); // `lcm expects an integer, got <format(b)>`
  if (a === 0 || b === 0) return 0; // zero operand → 0 — pins (lcm 0 0) → 0 (0/0 would be NaN)
  return Math.abs(a / gcdValues(a, b) * b); // |a/g · b| — a/g is exact, so no intermediate overflow
};

// v0.21 — remove every deepEqual match from a list (the §v0.17 member sibling:
// member returns the tail from the first match, remove drops EVERY match and
// always returns a NEW array — the list-copy never-alias-the-input precedent).
const removeFn = (args) => {
  listArity('remove', args, 2); // `remove expects 2 arguments, got <n>` — the v0.2 helper, member/assq's wording with the name replaced
  const [x, lst] = args;
  checkListArg('remove', '', lst); // `remove expects a list, got <format(lst)>` — the v0.2 helper, member?'s wording with the name replaced
  return lst.filter((el) => !deepEqual(el, x)); // NEW array; every deepEqual match dropped (the v0.11 equal? semantics member/member? use); x is any value (the member x-precedent)
};

// v0.21 — first-occurrence deduplication (the §v0.12 member? matching rule; the
// §v0.18 group-by keys/deepEqual scan pattern applied to plain elements).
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

// v0.21 — shallow vector copy (the list-copy/hash-copy shallow precedent; deep-copy
// stays the recursive sibling). The vector family's own inline arity template —
// vector-length's 1-argument check wording with the name replaced.
const vectorCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `vector-copy expects 1 argument, got ${args.length}`); // the vector family's 1-arg arity template — vector-length's wording with the name replaced
  const [v] = args;
  checkVectorArg('vector-copy', v); // `vector-copy expects a vector, got <format(v)>` — the vector family's type-check wording, name replaced
  return new Vector(v.items.slice()); // shallow: NEW Vector, same item references (the list-copy/hash-copy precedent)
};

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
    let r;
    try {
      r = apply(f, [x]); // the v0.2.7 apply path — f's errors propagate (the v0.20 apply/hash-update! precedent)
    } catch (e) {
      if (e instanceof SxprError) throw new SxprError('builtin', e.message.slice(e.phase.length + 2)); // §v0.22.4 pins the f-error row as `builtin: cdr expects a list, got 1` — the body travels unchanged, re-phased to builtin ("All v0.22 rows are builtin phase")
      throw e;
    }
    if (r === false) falsy.push(x); // the v0.2 if rule — only #f is falsy
    else truthy.push(typeof r === 'boolean' ? x : r); // reconciles the two §v0.22.2 pinned rows: the even?/lambda rows pin the ELEMENT ((2 4 6) (1 3 5)) while the car row pins the f-RESULT ((1 2) ()) — a boolean f-result stands in for its element; any other truthy value is collected as itself
  }
  return [truthy, falsy]; // NEW two-element list; each group preserves original order; () → (() ())
};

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

// v0.25 — non-empty-list predicate (the §v0.14 predicateQ family's newest member —
// pair? is the last missing predicate; the dialect has no improper lists, so pair? =
// non-empty list. listQFn's entry stays byte-identical; pairQFn is a new entry).
const pairQFn = predicateQ('pair?', (v) => Array.isArray(v) && v.length > 0); // #t iff v is a non-empty list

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

// v0.26 — the last n elements (the §v0.12 take right-side sibling). The existing
// §v0.12 takeDrop factory supplies ALL FOUR error messages verbatim with the name
// replaced — arity `take-right expects 2 arguments, got <n>`, receiver `take-right
// expects a list, got <formatted>`, integer `take-right expects an integer,
// got <formatted>`, count `take-right: count must be non-negative, got <formatted>`.
// Zero new wording. Math.max(0, …) mirrors JS slice's own clamp when n > length.
const takeRightFn = takeDrop('take-right', (lst, n) => lst.slice(Math.max(0, lst.length - n))); // (a b c d) 2 → (c d); (a b) 5 → (a b); n 0 → ()

// v0.26 — the list without its last n elements (the §v0.12 drop right-side sibling).
// The same §v0.12 takeDrop factory — the same four inherited messages with the name
// replaced (arity / receiver / integer / count — zero new wording).
// slice(0, Math.max(0, length - n)): n > length → (); n = 0 → whole list, NEW array.
const dropRightFn = takeDrop('drop-right', (lst, n) => lst.slice(0, Math.max(0, lst.length - n))); // (a b c d) 2 → (a b); (a b) 5 → (); (a b c) 0 → (a b c)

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

// v0.27 — prefix predicate (the §v0.13 string=? prefix sibling). The existing
// §v0.13 strCompare factory supplies BOTH error messages verbatim with the name
// replaced — arity `string-starts-with? expects 2 arguments, got <n>` and two-string
// `string-starts-with? expects two strings, got <formatted>` (the factory reports a
// when a is not a string, else b). Zero new wording. a.startsWith(b) — JS semantics,
// case-sensitive: ("hello","he") → #t; ("hello","el") → #f; ("hello","") → #t;
// ("","") → #t; ("HELLO","hello") → #f; ("a","ab") → #f.
const stringStartsWithFn = strCompare('string-starts-with?', (a, b) => a.startsWith(b));

// v0.27 — suffix predicate (the §v0.13 string=? suffix sibling). The same §v0.13
// strCompare factory — the same two inherited messages with the name replaced
// (arity / two-string — zero new wording). a.endsWith(b) — JS semantics,
// case-sensitive: ("hello","lo") → #t; ("hello","ol") → #f; ("hello","") → #t;
// ("","") → #t; ("HELLO","LO") → #t (exact uppercase match — JS 'HELLO'.endsWith('LO') is true); ("ab","b") → #t.
const stringEndsWithFn = strCompare('string-ends-with?', (a, b) => a.endsWith(b));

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

// v0.30 — drop-while (the exact complement of take-while; the Scheme-canonical
// drop-while). The same §v0.15 higherOrder factory — the same three inherited
// messages with the name replaced (arity → f → lst order pinned). Counts the
// longest true prefix via apply, then returns the suffix.
const dropWhileFn = higherOrder('drop-while', (f, lst) => {
  let i = 0;
  while (i < lst.length && apply(f, [lst[i]]) !== false) i++; // f applied in order; stops at the first false or the end
  return lst.slice(i); // NEW array — the drop/takeDrop slice precedent; first element false → whole list; all true → ()
});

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
  const items = v.items === undefined ? [] : v.items; // guard: `new Vector()` with no argument leaves items undefined — the §v0.32.3 empty-vector row must return #f, not crash (the ast.js constructor takes no default and stays byte-identical to v0.31)
  for (let i = 0; i < items.length; i++) {
    if (apply(f, [items[i]]) !== false) return i; // first true index — the === false convention (allFn's comparison); 0 renders as `0`
  }
  return false; // none → #f
};

// v0.33 — substring predicate (the §v0.27 string-starts-with?/string-ends-with?
// contains sibling; the named form of the (not (eq? -1 (string-indexof s sub)))
// idiom). A NEW call of the §v0.13 strCompare factory (line 177 — the helper
// behind stringStartsWithFn/stringEndsWithFn): the factory supplies BOTH error
// messages verbatim with the name replaced — arity and two-string (reports a when
// a is not a string, else b) — zero new wording:
const stringContainsQFn = strCompare('string-contains?', (a, b) => a.includes(b));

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

// v0.37 — string-length (the modern alias of §v0.1 strlen — the table's inline entry
// at line 1596, which stays byte-identical; the §v0.19.1 stringDowncaseFn alias
// pattern — a separate named const, the name swapped into every message, NOT a shared
// reference). strlen's stack byte-faithfully with the name swapped:
const stringLengthFn = (args) => {
  strArity('string-length', args, 1); // `string-length expects 1 argument, got <n>` — the v0.13 helper, strlen's own form with the name swapped
  checkString('string-length', args[0]); // `string-length expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].length; // JS .length — UTF-16 code units (the strlen precedent)
};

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

// v0.39 — symbol=? (Racket's symbol=? — the typed-equality sibling of §v0.13 string=?
// (the strCompare family, table entry line 1806) and §v0.8 symbol->string (the named
// const at lines 493–498, byte-identical)). Arity: strArity (line 94) with the name
// swapped — symbolToStringFn's own form. Type checks: the instanceof Sym pattern copied
// from symbolToStringFn (line 496) with the name swapped, a THEN b (the strCompare
// two-string wording is string-specific and does NOT apply — §v0.39.2 note 1):
const symbolEqQFn = (args) => {
  strArity('symbol=?', args, 2); // `symbol=? expects 2 arguments, got <n>` — the v0.13 helper, symbolToStringFn's arity form with the name swapped
  const [a, b] = args;
  if (!(a instanceof Sym)) throw new SxprError('builtin', `symbol=? expects a symbol, got ${format(a)}`); // a BEFORE b — wording copied from symbolToStringFn (line 496), name swapped
  if (!(b instanceof Sym)) throw new SxprError('builtin', `symbol=? expects a symbol, got ${format(b)}`); // b checked second — same wording
  return a.name === b.name; // symbols compare by name — the eqValues Sym rule (line 673)
};

// v0.39 — boolean=? (Racket's boolean=? — the typed-equality sibling for booleans).
// Booleans are JS true/false (booleanQFn's test, line 520); format renders them #t/#f
// (src/ast.js line 72). Arity: strArity (line 94) with the name swapped. The boolean
// check has NO helper to copy (booleanQFn is a predicate, not a checker), so the
// per-arg wording is COMPOSED per the §v0.36 append-map result-check precedent
// (line 1546 — compose and document a new message when no helper applies):
const booleanEqQFn = (args) => {
  strArity('boolean=?', args, 2); // `boolean=? expects 2 arguments, got <n>` — the v0.13 helper, same form as symbol=?
  const [a, b] = args;
  if (!(a === true || a === false)) throw new SxprError('builtin', `boolean=? expects a boolean, got ${format(a)}`); // a BEFORE b — composed wording (§v0.36 append-map precedent)
  if (!(b === true || b === false)) throw new SxprError('builtin', `boolean=? expects a boolean, got ${format(b)}`); // b checked second — same wording
  return a === b; // JS identity on the two-value domain
};

// v0.40 — quotient (Racket's quotient — integer division truncating toward zero).
// mod's exact stack (table line 1807) with the name swapped + Math.trunc:
const quotientFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `quotient expects 2 arguments, got ${args.length}`);
  checkNumbers('quotient', args);
  return Math.trunc(args[0] / args[1]);
};

// v0.40 — remainder (the modern alias of §v0.1 mod — Racket's remainder, sign of the
// dividend). mod's exact stack with the name swapped + the identical body (JS % already
// equals Racket's remainder; mod itself stays byte-identical):
const remainderFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `remainder expects 2 arguments, got ${args.length}`);
  checkNumbers('remainder', args);
  return args[0] % args[1];
};

// v0.40 — modulo (Racket's modulo — sign of the divisor). mod's exact stack with the
// name swapped + the standard JS idiom for floor-modulo:
const moduloFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `modulo expects 2 arguments, got ${args.length}`);
  checkNumbers('modulo', args);
  return ((args[0] % args[1]) + args[1]) % args[1];
};

// v0.41 — cadr (Racket's cadr — (car (cdr x))). carFn's exact stack (lines 54–65) with
// the name swapped + the composed check (v.length < 2 — the empty-list and single-element
// cases merged; the inner cdr would yield (quote ())):
function cadrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cadr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cadr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cadr expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError('eval', 'cadr: empty list');
  return v[1];
}

// v0.41 — cddr (Racket's cddr — (cdr (cdr x))). cdrFn's exact stack (lines 67–78) with
// the name swapped + the composed check (v.length < 2 — the single-element list fails
// because the inner cdr yields (quote ())); the return honors the §v0.41.2 result pins
// ((a b c) → (b c), (a b) → ()) — v.slice(2) alone yields (c) for (a b c), so the two
// pins together require the conditional below:
function cddrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cddr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cddr expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError('eval', 'cddr: empty list');
  return v.slice(2); // v0.42 fix — was `return v.length > 2 ? v.slice(1) : [];`
}

// v0.41 — caddr (Racket's caddr — (car (cdr (cdr x)))). carFn's exact stack (lines 54–65)
// with the name swapped + the composed check (v.length < 3 — the empty, single- and
// two-element lists all fail because the inner cddr would yield (quote ())):
function caddrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'caddr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `caddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `caddr expects a list, got ${format(v)}`);
  if (v.length < 3) throw new SxprError('eval', 'caddr: empty list');
  return v[2];
}

// v0.42 — memp (Racket's memp — the predicate variant of member; the §v0.15 higherOrder
// factory (line 538) called with findFn's EXACT body (lines 555–558) — the factory
// interpolates the name into every message, so memp's three inherited messages are
// correctly named automatically. Returns the first satisfying ELEMENT, not the sublist
// (the member-vs-memp distinction — member/memq return the sublist from the match;
// find/memp return the element itself):
const mempFn = higherOrder('memp', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) !== false) return x; } // the FIRST satisfying element, by identity
  return false; // none → #f
});

// v0.42 — assp (Racket's assp — the predicate variant of assoc, completing the dialect's
// assoc family assoc/assq/assv + assp). The §v0.15 higherOrder factory (line 538) with
// assvFn's loop shape (lines 1619–1623) — the non-list-entry skip and the PAIR return
// kept, apply(f, [el[0]]) in place of eqValues(k, el[0])):
const asspFn = higherOrder('assp', (f, lst) => {
  for (const el of lst) {
    if (!Array.isArray(el)) continue; // non-list entries have no car — the §v0.6 assoc precedent
    if (apply(f, [el[0]]) !== false) return el; // the PAIR whose key satisfies f — the assv return shape (§v0.17.1)
  }
  return false; // no match → #f
});

// v0.43 — add1 (Racket's add1 — the numeric successor; floorFn's exact stack (line 307)
// with the name swapped — inline arity + checkNumberB (the v0.12 builtin-phase checker,
// line 300, whose message uses format(v) directly: strings render RAW, unlike
// checkNumbers's renderArg) + args[0] + 1):
const add1Fn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `add1 expects 1 argument, got ${args.length}`);
  checkNumberB('add1', args[0]);
  return args[0] + 1;
};

// v0.43 — sub1 (Racket's sub1 — floorFn's exact stack (line 307) with the name swapped
// + args[0] - 1):
const sub1Fn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `sub1 expects 1 argument, got ${args.length}`);
  checkNumberB('sub1', args[0]);
  return args[0] - 1;
};

// v0.43 — string-titlecase (Racket's string-titlecase — the casing family's last member;
// stringUpcaseFn's exact stack (line 807) with the name swapped — strArity + checkString,
// both messages copied verbatim with the name swapped — + the toLowerCase-first idiom):
const stringTitlecaseFn = (args) => {
  strArity('string-titlecase', args, 1); // `string-titlecase expects 1 argument, got <n>` — the v0.13 helper, exact wording with the name swapped
  checkString('string-titlecase', args[0]); // `string-titlecase expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
};

// v0.44 — caar (Racket's caar — (car (car x))). carFn's exact stack (lines 54–65) with
// the name swapped + the inner car's check on the element v[0] (same wording, different
// subject, both naming caar — the §v0.19.1 alias pattern):
function caarFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'caar: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `caar expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `caar expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError('eval', 'caar: empty list');
  if (!Array.isArray(v[0])) throw new SxprError('eval', `caar expects a list, got ${format(v[0])}`);
  return v[0][0];
}

// v0.44 — cdar (Racket's cdar — (cdr (car x))). Same check stack as caarFn, naming
// cdar in every message (the §v0.19.1 alias pattern) + return v[0].slice(1):
function cdarFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cdar: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cdar expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cdar expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError('eval', 'cdar: empty list');
  if (!Array.isArray(v[0])) throw new SxprError('eval', `cdar expects a list, got ${format(v[0])}`);
  return v[0].slice(1);
}

// v0.44 — cadddr (Racket's cadddr — (car (cdr (cdr (cdr x))))). carFn's exact stack with
// the name swapped + the composed check (v.length < 4 — the v0.42 cddr lesson applied:
// exact merged condition, single return expression, correct for ALL lengths):
function cadddrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cadddr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cadddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cadddr expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError('eval', 'cadddr: empty list');
  return v[3];
}

// v0.44 — cdddr (Racket's cdddr — (cdr (cdr (cdr x)))). cdrFn's exact stack with the
// name swapped + the composed check (v.length < 4) + return v.slice(3):
function cdddrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cdddr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cdddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cdddr expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError('eval', 'cdddr: empty list');
  return v.slice(3);
}

// v0.45 — format (Racket's format — string templating; the dialect's first variadic
// builtin). The const is named formatFn, NEVER format — line 2 already imports format
// from ./ast.js (the value renderer every error message in this file uses), so a const
// named format would shadow the import and break the whole module; the table entry is
// 'format': formatFn (the §v0.19.1 named-const pattern). ARITY: inline at-least-1 check
// (the quotientFn (line 1693)/floorFn (line 307)/add1Fn (line 1793) inline-arity
// precedent — strArity is exact-N and stringAppendFn (line 1576) is strArity-2, so
// format's at-least-1 check is a new inline form; the wording is the curryFn
// (line 799)/min (line 1994)/max (line 1995) at-least-1 template at the 'builtin'
// phase) + checkString (line 106) + the ~a/~s/~n/~~ directive engine reusing the
// imported format and the module's renderArg (line 125):
const formatFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'format expects at least 1 argument, got 0');
  checkString('format', args[0]); // `format expects a string, got <format(v)>` — the v0.13 helper, exact wording name-swapped; strings render RAW (the v0.40 lesson)
  const fmt = args[0];
  let out = '';
  let i = 0;
  let ai = 1; // the next argument to consume — args[1..]
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch !== '~') { out += ch; i += 1; continue; } // literal text copies through
    if (i === fmt.length - 1) throw new SxprError('builtin', 'format: incomplete directive'); // a ~ as the final character
    const d = fmt[i + 1];
    if (d === 'a' || d === 's') {
      if (ai >= args.length) throw new SxprError('builtin', 'format: too few arguments');
      out += d === 'a' ? format(args[ai]) : renderArg(args[ai]); // the rendering split — §v0.45.1 below
      ai += 1;
      i += 2;
    } else if (d === 'n') {
      out += '\n'; i += 2; // consumes no argument
    } else if (d === '~') {
      out += '~'; i += 2; // consumes no argument
    } else {
      throw new SxprError('builtin', `format: unknown directive ~${d}`);
    }
  }
  if (ai < args.length) throw new SxprError('builtin', 'format: too many arguments');
  return out; // the built string — format does NOT print (display prints; the idiom is (display (format ...)))
};

// v0.46 — first (Racket's first — (car lst)). carFn's exact stack (lines 54–65) with
// the name swapped (the §v0.19.1 alias pattern) + return v[0]:
function firstFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'first: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `first expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `first expects a list, got ${format(v)}`);
  if (v.length === 0) throw new SxprError('eval', 'first: empty list');
  return v[0];
}

// v0.46 — second (Racket's second — (cadr lst)). cadrFn's exact stack (the v0.41 const,
// lines 1719–1730) with the name swapped + the composed check (v.length < 2) +
// return v[1]:
function secondFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'second: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `second expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `second expects a list, got ${format(v)}`);
  if (v.length < 2) throw new SxprError('eval', 'second: empty list');
  return v[1];
}

// v0.46 — third (Racket's third — (caddr lst)). caddrFn's exact stack (the v0.41 const,
// lines 1753–1764) with the name swapped + the composed check (v.length < 3) +
// return v[2]:
function thirdFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'third: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `third expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `third expects a list, got ${format(v)}`);
  if (v.length < 3) throw new SxprError('eval', 'third: empty list');
  return v[2];
}

// v0.46 — fourth (Racket's fourth — (cadddr lst)). cadddrFn's exact stack (the v0.44
// const) with the name swapped + the composed check (v.length < 4) + return v[3]:
function fourthFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'fourth: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `fourth expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `fourth expects a list, got ${format(v)}`);
  if (v.length < 4) throw new SxprError('eval', 'fourth: empty list');
  return v[3];
}

// v0.46 — fifth (Racket's fifth — (list-ref lst 4), i.e. (car (cdr (cdr (cdr (cdr
// x)))))). The composed-check shape (the v0.42 lesson): v.length < 5 + return v[4]:
function fifthFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'fifth: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `fifth expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `fifth expects a list, got ${format(v)}`);
  if (v.length < 5) throw new SxprError('eval', 'fifth: empty list');
  return v[4];
}

// v0.46 — cddddr (Racket's cddddr — (cdr (cdr (cdr (cdr x))))). cdddrFn's exact stack
// (the v0.44 const) with the name swapped + the composed check (v.length < 5) +
// return v.slice(4):
function cddddrFn(args) {
  if (args.length === 0) {
    throw new SxprError('eval', 'cddddr: empty list');
  }
  if (args.length !== 1) {
    throw new SxprError('eval', `cddddr expects 1 argument, got ${args.length}`);
  }
  const [v] = args;
  if (!Array.isArray(v)) throw new SxprError('eval', `cddddr expects a list, got ${format(v)}`);
  if (v.length < 5) throw new SxprError('eval', 'cddddr: empty list');
  return v.slice(4);
}

// v0.47 — void (Racket's void — ignores ALL arguments and returns VOID). The
// dialect's first no-arity-check builtin (Racket's contract accepts any args, even
// none): const voidFn = () => VOID — the v0.43 add1Fn arrow style minus the arity
// line. No error path exists.
const voidFn = () => VOID;

// v0.47 — void? (Racket's void? — true iff v is the VOID singleton). The v0.43
// add1Fn inline-arity shape + the v0.39 symbolEqQFn instanceof pattern.
const voidQFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `void? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Void;
};

// v0.48 — make-string (Racket's make-string — count-first (n s); the dialect has no
// char type, so s is a string repeated n times — the documented divergence from
// str-repeat's (s n) order). strArity + checkNumberB + checkString (order swapped vs
// strRepeatFn line 960) + the §v0.23 strRepeatFn non-negative-integer wording,
// name-swapped + args[1].repeat(args[0]):
const makeStringFn = (args) => {
  strArity('make-string', args, 2); // `make-string expects 2 arguments, got <n>` — the v0.13 helper, exact wording with the name swapped
  const [n, s] = args;
  checkNumberB('make-string', n); // n BEFORE s — the count-first order; `make-string expects a number, got <format(n)>` — the v0.12 builtin-phase checker, raw rendering
  checkString('make-string', s); // `make-string expects a string, got <format(s)>` — the v0.13 helper, exact match
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `make-string expects a non-negative integer, got ${format(n)}`); // one inline check — the §v0.23 strRepeatFn wording, name-swapped
  return s.repeat(n); // JS String.repeat — (3, "ab") → "ababab"; (0, "x") → ""
};

// v0.48 — string-foldcase (Racket's string-foldcase — stringDowncaseFn's exact stack
// (line 813) with the name swapped + toLowerCase — the JS approximation of true
// Unicode case-folding; documented divergence, the example program avoids non-ASCII):
const stringFoldcaseFn = (args) => {
  strArity('string-foldcase', args, 1); // `string-foldcase expects 1 argument, got <n>` — the v0.13 helper, exact wording with the name swapped
  checkString('string-foldcase', args[0]); // `string-foldcase expects a string, got <format(v)>` — the v0.13 helper, exact match
  return args[0].toLowerCase(); // JS toLowerCase — the v0.19.1 stringDowncaseFn body, name-swapped
};

// v0.48 — eqv? (Racket's eqv? — equalFn's exact stack (line 238) with the name
// swapped into the arity message + the same comparison; the dialect's eqv? is the
// equal? alias per the §v0.19.1 pattern — Racket's number/string-by-value +
// rest-by-identity split collapses to equal?'s deep comparison in the JS value model):
const eqvQFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `eqv? expects 2 arguments, got ${args.length}`); // equalFn's inline arity (line 239), name-swapped
  return deepEqual(args[0], args[1]); // equalFn's body verbatim — the exported deepEqual (line 165)
};

// v0.48 — exact (Racket's exact — the add1Fn exact stack (line 1793) with the name
// swapped + return args[0]; JS numbers are all IEEE754 doubles — Racket's exact→
// rational is impossible, so exact is the identity on numbers):
const exactFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exact expects 1 argument, got ${args.length}`); // add1Fn's inline arity (line 1794), name-swapped
  checkNumberB('exact', args[0]); // `exact expects a number, got <format(v)>` — the v0.12 helper, exact wording with the name swapped
  return args[0]; // identity — the JS-number rationale
};

// v0.48 — inexact (Racket's inexact — the add1Fn exact stack name-swapped + return
// args[0]; same JS-number rationale — inexact(5) → 5, JS has no separate exact
// representation):
const inexactFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `inexact expects 1 argument, got ${args.length}`); // add1Fn's inline arity (line 1794), name-swapped
  checkNumberB('inexact', args[0]); // `inexact expects a number, got <format(v)>` — the v0.12 helper, exact wording with the name swapped
  return args[0]; // identity — the JS-number rationale
};

// v0.49 — write (Racket's write — writes v to the output port in read syntax and
// returns void). The const is named writeFn — the bare name write is the module-level
// sink binding at line 159 (the v0.45 formatFn precedent: const named Xfn when the
// bare name is taken). renderArg (line 125, the v0.45 ~s renderer) IS Racket's write
// syntax: strings quoted via JSON.stringify, everything else via format. No trailing
// newline (Racket's write contract — display adds the newline, write does not):
const writeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `write expects 1 argument, got ${args.length}`); // the v0.45 formatFn / v0.47 voidQFn / v0.48 eqvQFn inline-arity shape, name-swapped
  write(renderArg(args[0])); // the module sink (line 159) — rebindable via installGlobals opts.write (line 2451)
  return VOID; // the v0.47 singleton — Racket's write returns (void)
};

// v0.49 — print (Racket's print — writeFn's body verbatim with the name swapped into
// the arity message; Racket's print differs from write only in cosmetic line-break
// rules for nested structures — the dialect folds them into one implementation, the
// §v0.19.1 alias pattern — eqv?≡equal? in v0.48, first≡car in v0.46):
const printFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `print expects 1 argument, got ${args.length}`); // writeFn's inline arity (§v0.49.1), name-swapped
  write(renderArg(args[0])); // writeFn's body verbatim — the module sink + renderArg
  return VOID; // the v0.47 singleton — Racket's print returns (void)
};

// v0.49/v0.77 — newline (Racket's newline — (newline [out])). v0.77 extends the
// v0.49 const (L2104) in place with Racket's optional port argument (Corrections 1):
// 0 args → the v0.49 body verbatim (write('\n') to the module sink + VOID); 1 arg →
// the OutputPort gate (the v0.76 read-line L3616 gate shape, name-applied) + append
// '\n' + VOID; ≥2 args → the randomFn at-most-1 arity template (L2679), name-applied.
const newlineFn = (args) => {
  if (args.length > 1) throw new SxprError('builtin', `newline expects at most 1 argument, got ${args.length}`); // the randomFn at-most template (L2679), name-applied — replaces the v0.49 inline 'expects 0 arguments' line
  if (args.length === 0) { write('\n'); return VOID; } // the v0.49 body verbatim — the module sink (L159) + the v0.47 singleton
  if (!(args[0] instanceof OutputPort)) throw new SxprError('builtin', `newline expects a port, got ${format(args[0])}`); // the v0.76 read-line gate shape (L3616), name-applied
  args[0].content += '\n';
  return VOID;
};

// v0.50 — box (Racket's box — a mutable one-value container; the Racket box family).
// The v0.45 formatFn / v0.47 voidQFn / v0.48 eqvQFn / v0.49 writeFn inline 'builtin'
// arity shape + new Box(args[0]) (mutable by default — Racket's box contract).
const boxFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `box expects 1 argument, got ${args.length}`);
  return new Box(args[0]);
};

// v0.50 — box-immutable (Racket's box-immutable — a box whose value can never be
// changed). boxFn's exact stack, name-swapped + new Box(args[0], false).
const boxImmutableFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `box-immutable expects 1 argument, got ${args.length}`);
  return new Box(args[0], false);
};

// v0.50 — unbox (Racket's unbox — the box's current value). Inline arity + the v0.39
// symbolEqQFn instanceof pattern (raw rendering of the offending value) + args[0].value.
const unboxFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `unbox expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof Box)) throw new SxprError('builtin', `unbox expects a box, got ${format(args[0])}`);
  return args[0].value;
};

// v0.50 — set-box! (Racket's set-box! — mutate a mutable box; returns VOID — the v0.47
// singleton). The hashSetFn/vectorSetFn naming precedent for '!' names. Arity →
// instanceof → mutability check stack; args[0].value = args[1]; return VOID.
const setBoxFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `set-box! expects 2 arguments, got ${args.length}`);
  if (!(args[0] instanceof Box)) throw new SxprError('builtin', `set-box! expects a box, got ${format(args[0])}`);
  if (!args[0].mutable) throw new SxprError('builtin', 'set-box!: box is immutable');
  args[0].value = args[1];
  return VOID; // the v0.47 singleton — Racket's set-box! returns (void)
};

// v0.50 — box? (Racket's box? — true iff v is a Box). The v0.47 voidQFn / v0.48 eqvQFn
// inline-arity + instanceof shape, name-swapped.
const boxQFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `box? expects 1 argument, got ${args.length}`);
  return args[0] instanceof Box;
};

// v0.51 — andmap (Racket's andmap — the dialect's all? (§v0.14) under its Racket name).
// The v0.14 higherOrder factory (line 538) applied to 'andmap' — inline arity
// `andmap expects 2 arguments, got <n>` + checkCallableB('andmap', f) BEFORE the list
// check + `andmap expects a list, got <format(lst)>` — with allFn's body verbatim
// (line 551): short-circuits on the first false; empty list → #t.
const andmapFn = higherOrder('andmap', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) === false) return false; } // short-circuits on the first false
  return true; // empty list → #t
});

// v0.51 — ormap (Racket's ormap — the dialect's exists? under its Racket name).
// higherOrder('ormap', ...) with existsFn's body verbatim (line 547): short-circuits on
// the first true; empty list → #f.
const ormapFn = higherOrder('ormap', (f, lst) => {
  for (const x of lst) { if (apply(f, [x]) !== false) return true; } // short-circuits on the first true
  return false; // empty list → #f
});

// v0.51 — foldl (Racket's canonical left fold — the table's inline 'fold' entry (line 2252)
// lifted to a const with the name swapped; the v0.36 foldr precedent — foldr was created
// exactly this way from fold's stack). The dialect's fold IS the left fold — foldl is its
// alias. args[1] (init) is never type-checked (the (fold cons 0 (quote ())) → 0 precedent).
const foldlFn = (args) => {
  listArity('foldl', args, 3); // `foldl expects 3 arguments, got <n>` — the v0.13 helper, exact match
  checkFunction('foldl', args[0]); // `foldl expects a function as its first argument, got <format(v)>`
  checkListArg('foldl', 'third', args[2]); // `foldl expects a list as its third argument, got <format(v)>`
  let acc = args[1];
  for (const x of args[2]) {
    acc = apply(args[0], [x, acc]);
  }
  return acc;
};

// v0.51 — compose1 (Racket's deprecated unary sibling of compose — composeFn's body
// verbatim (line 707) with the name swapped; the dialect's compose takes exactly 2
// functions — compose1 is its alias).
const compose1Fn = (args) => {
  strArity('compose1', args, 2); // `compose1 expects 2 arguments, got <n>` — the v0.13 helper, exact match
  const [f, g] = args;
  checkCallableB('compose1', f); // f checked BEFORE g — pinned; `compose1 expects a function, got <format(f)>`
  checkCallableB('compose1', g); // `compose1 expects a function, got <format(g)>`
  return (fnArgs) => apply(f, [apply(g, fnArgs)]); // g gets ALL args; f gets g's single result
};

// v0.51 — exact->inexact (Racket's legacy arrow name for inexact — exactFn's exact stack
// (the v0.48 const, line 2061) with the name swapped + return args[0]; JS numbers are all
// IEEE754 doubles — the identity rationale).
const exactToInexactFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exact->inexact expects 1 argument, got ${args.length}`);
  checkNumberB('exact->inexact', args[0]); // `exact->inexact expects a number, got <format(v)>` — the v0.12 helper, name-swapped
  return args[0]; // identity — the JS-number rationale
};

// v0.51 — inexact->exact (Racket's legacy arrow name for exact — the same exactFn stack
// name-swapped + return args[0]; same JS-number rationale).
const inexactToExactFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `inexact->exact expects 1 argument, got ${args.length}`);
  checkNumberB('inexact->exact', args[0]); // `inexact->exact expects a number, got <format(v)>` — the v0.12 helper, name-swapped
  return args[0]; // identity — the JS-number rationale
};

// v0.52 — exact-round (Racket's deprecated name for round — roundFn's exact stack
// (line 317 — template-literal arity + checkNumberB + Math.round) with the name
// swapped. Documented divergence: Racket rounds half-to-even (2.5 → 2); JS Math.round
// rounds half-up (2.5 → 3, -2.5 → -2) — the alias inherits the dialect's Math.round
// and the example pins follow the dialect.
const exactRoundFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exact-round expects 1 argument, got ${args.length}`);
  checkNumberB('exact-round', args[0]);
  return Math.round(args[0]);
};

// v0.52 — exact-truncate (Racket's deprecated name for truncate — truncateFn's exact
// stack (line 1122) with the name swapped — the source's STRING-CONCAT arity form is
// copied verbatim ('exact-truncate expects 1 argument, got ' + args.length), NOT a
// template literal — the source's own shape wins). Math.trunc(-0.5) is -0 and format
// renders it as 0 (JS String(-0) === '0').
const exactTruncateFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', 'exact-truncate expects 1 argument, got ' + args.length);
  checkNumberB('exact-truncate', args[0]);
  return Math.trunc(args[0]);
};

// v0.52 — exact-floor (Racket's deprecated name for floor — floorFn's exact stack
// (line 307, template-literal arity) with the name swapped + Math.floor).
const exactFloorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exact-floor expects 1 argument, got ${args.length}`);
  checkNumberB('exact-floor', args[0]);
  return Math.floor(args[0]);
};

// v0.52 — exact-ceiling (Racket's deprecated name for the dialect's ceil — ceilFn's
// exact stack (line 312, template-literal arity) with the name swapped + Math.ceil).
const exactCeilingFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exact-ceiling expects 1 argument, got ${args.length}`);
  checkNumberB('exact-ceiling', args[0]);
  return Math.ceil(args[0]);
};

// v0.52 — negate (Racket's negate — the dialect's minus sign applied as a named
// builtin). Inline template-literal arity + checkNumberB('negate', args[0]) +
// return -args[0]; (negate 0) → -0 which format renders as 0 (String(-0) === '0').
const negateFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `negate expects 1 argument, got ${args.length}`);
  checkNumberB('negate', args[0]);
  return -args[0];
};

// v0.52 — square (Racket's square). Inline template-literal arity +
// checkNumberB('square', args[0]) + return args[0] * args[0].
const squareFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `square expects 1 argument, got ${args.length}`);
  checkNumberB('square', args[0]);
  return args[0] * args[0];
};

// v0.53 — real? (Racket's real? — numberQFn's exact test (the predicateQ factory at
// line 511/518) under its Racket name: predicateQ('real?', (v) => typeof v === 'number').
// Racket's real? is #t for every float including NaN and ±Infinity — the dialect's
// float-only number tower matches exactly.
const realQFn = predicateQ('real?', (v) => typeof v === 'number');

// v0.53 — rational? (Racket's rational? — the same factory with a refined test:
// typeof v === 'number' && Number.isFinite(v)). Racket's (rational? +nan.0) and
// (rational? +inf.0) are #f — the finiteness guard reproduces that; in the dialect's
// float-only model every finite number IS a rational, so rational? ≡ finite? — the
// documented lattice relation the test cross-checks.
const rationalQFn = predicateQ('rational?', (v) => typeof v === 'number' && Number.isFinite(v));

// v0.53 — nan? (Racket's nan? — the factory plus the v0.12 checkNumberB (line 300):
// Racket's (nan? 'a) contract violation maps to the dialect's builtin-phase throw
// `nan? expects a number, got a`).
const nanQFn = predicateQ('nan?', (v) => { checkNumberB('nan?', v); return Number.isNaN(v); });

// v0.53 — infinite? (Racket's infinite? — the factory plus checkNumberB. JS has no
// Number.isInfinite (the brief's wording is corrected at authoring time — the
// codebase/JS truth wins): the test is v === Infinity || v === -Infinity — false
// for NaN (matching Racket's (infinite? +nan.0) → #f), true for ±Infinity;
// (infinite? (string->number "Infinity")) → #t per the grounded string->number
// docstring (line 508: "Infinity" → Infinity)).
const infiniteQFn = predicateQ('infinite?', (v) => { checkNumberB('infinite?', v); return v === Infinity || v === -Infinity; });

// v0.53 — finite? (Racket's finite? — the factory plus checkNumberB. Number.isFinite:
// NaN → false (Racket agrees), ±Infinity → false, every other number → true).
const finiteQFn = predicateQ('finite?', (v) => { checkNumberB('finite?', v); return Number.isFinite(v); });

// v0.53 — remv (Racket's remv — removeFn's exact stack (line 858 — listArity +
// checkListArg + filter) with the name swapped. The deepEqual comparison is correct
// because eqvQFn (line 2053) is itself deepEqual(args[0], args[1]) — the v0.48
// eqv? ≡ equal? fact — and Racket's remv filters by eqv?.
const remvFn = (args) => {
  listArity('remv', args, 2); // `remv expects 2 arguments, got <n>` — the v0.2 helper, remove's wording with the name swapped
  const [x, lst] = args; // x NEVER type-checked — the removeFn precedent
  checkListArg('remv', '', lst); // `remv expects a list, got <format(lst)>` — the v0.2 helper, name swapped
  return lst.filter((el) => !deepEqual(el, x)); // NEW array; every deepEqual match dropped (the remove body verbatim)
};

// v0.53 — remq (Racket's remq — removeFn's structure with the comparison swapped to
// eqValues (the shared comparator at lines 669–675 that eqFn at line 676 wraps —
// numbers/strings by ===, Sym by name, everything else by reference identity).
// The headline divergence: (remv (quote (a)) (quote (1 (a) 2))) → (1 2) but
// (remq (quote (a)) (quote (1 (a) 2))) → (1 (a) 2) — two distinct arrays are never
// eqValues-equal.
const remqFn = (args) => {
  listArity('remq', args, 2); // `remq expects 2 arguments, got <n>` — the v0.2 helper, remove's wording with the name swapped
  const [x, lst] = args; // x NEVER type-checked — the removeFn precedent
  checkListArg('remq', '', lst); // `remq expects a list, got <format(lst)>` — the v0.2 helper, name swapped
  return lst.filter((el) => !eqValues(el, x)); // NEW array; eqValues comparison (the eq? rules §v0.17.1)
};

// v0.54 — shared decimal decomposition (the v0.20 gcdValues precedent — one
// module helper behind two builtins, here numeratorFn/denominatorFn). Parses
// String(Math.abs(v)) — JS's shortest round-trip decimal ("3.5", "1e-7",
// "2.25") — into mantissa digits, optional fractional digits and an optional
// exponent, forms num = all digits as an integer and den = 10^(fracLen - exp),
// then reduces via gcdValues (line 831). Both parts come back POSITIVE — the
// sign-normalization rule (the denominator never carries the sign; the callers
// put the sign on the numerator). Only ever called for non-integers — the
// integer rows are the const bodies' own branch (numerator -> v, denominator -> 1).
function rationalParts(v) {
  const s = String(Math.abs(v)); // shortest round-trip decimal — "3.5" → 35/10; "1e-7" → 1/10000000
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(s); // JS number grammar — always matches a finite number's String()
  const digits = m[1] + (m[2] === undefined ? '' : m[2]); // mantissa + fraction digits as one integer string — "35" for "3.5"
  const fracLen = m[2] === undefined ? 0 : m[2].length;
  const exp = m[3] === undefined ? 0 : Number(m[3]);
  const shift = fracLen - exp; // always > 0 for non-integers — "5"/"1e+21" are the integer branch's territory
  const num = Number(digits);
  const den = 10 ** shift;
  const g = gcdValues(num, den); // the shared Euclid helper (line 831) — Math.abs on both inputs, non-negative; num > 0 here so g > 0
  return [num / g, den / g]; // reduced pair, both positive
}

// v0.54 — numerator (Racket's numerator — the rational destructor pair with
// denominator). Inline arity in the exactFn form (line 2062) name-swapped +
// ONE inline check covering both non-number and non-finite (the replicateFn
// single-check precedent at line 952 — 1.5 and -1 share one message shape;
// here typeof v !== 'number' || !Number.isFinite(v) share one throw) + the
// integer branch + the rationalParts decomposition. Documented divergences:
// Racket decomposes the float's binary-exact value ((numerator 0.1) →
// 3602879701896397) — the dialect uses the shortest decimal String(v) → 1/10;
// Racket returns ±inf.0/+nan.0 for non-finite inputs — the dialect throws
// (the destructor-side counterpart of v0.53's rational? — numerator is
// defined exactly where rational? is #t).
const numeratorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `numerator expects 1 argument, got ${args.length}`); // exactFn's inline arity (line 2062), name-swapped
  const [v] = args;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new SxprError('builtin', `numerator expects a finite number, got ${format(v)}`); // one inline check — the replicateFn single-check precedent (line 952); raw rendering (the v0.40 lesson)
  if (Number.isInteger(v)) return v; // integer → n itself — Racket agrees ((numerator 5) → 5); -0 renders as 0 (String(-0) === '0')
  const [num] = rationalParts(v); // reduced positive pair — the sign lives in the numerator
  return v < 0 ? -num : num; // (numerator -3.5) → -7
};

// v0.54 — denominator (Racket's denominator — the same stack as numeratorFn,
// name-swapped, returning the POSITIVE denominator: integers → 1; -3.5 → 2;
// 3.5 → 2 — the sign-normalization rule means the denominator never carries
// the sign).
const denominatorFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `denominator expects 1 argument, got ${args.length}`); // exactFn's inline arity (line 2062), name-swapped
  const [v] = args;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new SxprError('builtin', `denominator expects a finite number, got ${format(v)}`); // same single-check shape, name-swapped
  if (Number.isInteger(v)) return 1; // integer → 1 — Racket agrees ((denominator 5) → 1)
  const [, den] = rationalParts(v); // always positive — (denominator -3.5) → 2
  return den;
};

// v0.54 — make-list (Racket's make-list — replicateFn's exact stack (line 949)
// with the name swapped into every message: listArity + the inline
// non-negative-integer check + new Array(n).fill(x). Racket's make-list takes
// the count first — the SAME argument order as the dialect's replicate, so
// this is a pure alias (the v0.51 pattern: the source stack copied with the
// name swapped, NOT a shared reference).
const makeListFn = (args) => {
  listArity('make-list', args, 2); // `make-list expects 2 arguments, got <n>` — the v0.2 helper, replicate's wording with the name swapped
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `make-list expects a non-negative integer, got ${format(n)}`); // one inline check — the replicateFn message shape (line 952), name-swapped; raw rendering
  return new Array(n).fill(x); // NEW array of n references to x (the replicate body verbatim); n = 0 → []
};

// v0.54 — make-vector (Racket's make-vector — the vector constructor pair with
// vector (line 242). Inline arity in the vector family's 2-arg form —
// vectorRefFn's shape (line 244) name-swapped — + the inline non-negative-
// integer check in the replicateFn message shape (line 952) + new
// Vector(new Array(n).fill(x)) (the vectorFn construction precedent at line
// 242). Racket's (make-vector 2 0) → #v(0 0); the dialect renders #(0 0).
const makeVectorFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `make-vector expects 2 arguments, got ${args.length}`); // the vector family's inline 2-arg arity — vectorRefFn's form (line 244), name-swapped
  const [n, x] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `make-vector expects a non-negative integer, got ${format(n)}`); // the replicateFn message shape (line 952), name-swapped; x is NEVER type-checked (the vector-set!/replicate value precedent)
  return new Vector(new Array(n).fill(x)); // the vectorFn construction (line 242) over the replicate body — n = 0 → #()
};

// v0.55 — displayln (Racket's displayln — display syntax + newline). The inline
// 'display' table entry's exact stack (lines 2417–2421) with the name swapped —
// checkArity('displayln', args, 1) (the v0.1 helper at line 14 — the phase-'eval'
// arity quirk inherited from the source: display's arity errors throw at 'eval'
// phase, unlike every v0.12+ builtin's 'builtin' phase) + write(format(args[0])
// + '\n') — the same raw render + newline — with the return changed to VOID
// (Racket's displayln contract; the v0.49 VOID-singleton precedent — display
// itself returns args[0], displayln returns VOID):
const displaylnFn = (args) => {
  checkArity('displayln', args, 1); // the v0.1 checkArity (line 14) — `displayln expects 1 argument, got <n>`, phase 'eval' (the inherited quirk)
  write(format(args[0]) + '\n'); // the display entry's write verbatim — format(v) RAW + newline (the v0.49 module sink, line 159)
  return VOID; // the v0.47 singleton — the display-vs-displayln return difference: display returns args[0], displayln returns VOID
};

// v0.55 — writeln (Racket's writeln — write syntax + newline). writeFn's exact
// stack (line 2082) with the name swapped — the inline 'builtin' arity
// `writeln expects 1 argument, got <n>` (writeFn's wording, name-swapped) +
// write(renderArg(args[0])) with '\n' appended INSIDE the write —
// write(renderArg(args[0]) + '\n') — and the return VOID (the v0.47 singleton,
// same as writeFn). The write-vs-writeln difference is the newline only —
// renderArg (line 125) is the shared v0.49 print-syntax renderer (strings QUOTED
// via JSON.stringify):
const writelnFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `writeln expects 1 argument, got ${args.length}`); // writeFn's inline arity (line 2083), name-swapped
  write(renderArg(args[0]) + '\n'); // writeFn's body + the newline — Racket's writeln = write syntax + newline
  return VOID; // the v0.47 singleton — Racket's writeln returns (void)
};

// v0.55 — printf (Racket's printf — format + write to the current output port).
// Inline at-least-1 arity in the formatFn template (line 1892) name-swapped —
// `printf expects at least 1 argument, got 0` (at-least-1, not exactly-1 — the
// formatFn precedent) + the inline string check in the checkString wording
// (line 106) name-swapped — `printf expects a string, got <format(v)>` (raw
// rendering — the v0.40 lesson) + write(formatFn(args)) — the rendering
// delegated to the shipped formatFn (line 1891, which takes the full args array
// and returns the string; the v0.54 rationalParts delegation precedent — its own
// checks pass after printf's) + VOID (Racket's printf returns (void); the
// dialect's port is the v0.49 module sink):
const printfFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'printf expects at least 1 argument, got 0'); // the formatFn at-least-1 template (line 1892), name-swapped
  if (typeof args[0] !== 'string') throw new SxprError('builtin', `printf expects a string, got ${format(args[0])}`); // the checkString wording (line 106) with the name swapped — raw rendering (the v0.40 lesson)
  write(formatFn(args)); // delegate to the shipped formatFn (line 1891) — its arity/string checks pass after printf's; its directive errors propagate with their own `format:` messages (the v0.20 apply error-propagation precedent)
  return VOID; // the v0.47 singleton — Racket's printf returns (void)
};

// v0.55 — complex? (Racket's complex? — numberQFn's exact test (the predicateQ
// factory at line 511 + the line 518 test) with the name swapped:
// predicateQ('complex?', (v) => typeof v === 'number'). Pure alias of number?'s
// test — the v0.53 real? pattern (realQFn line 2268 is the same factory call
// with 'real?'). Racket: every float is complex (all reals are complex) — the
// dialect's float-only tower matches exactly; the test cross-checks
// complex? ≡ number?.
const complexQFn = predicateQ('complex?', (v) => typeof v === 'number');

// v0.55 — integer? (Racket's integer? — the v0.53 nanQFn pattern (line 2280):
// the predicateQ factory plus checkNumberB (line 300)). Racket's (integer? 'a)
// contract violation maps to the dialect's builtin-phase throw
// `integer? expects a number, got a`; (integer? +inf.0) → #f
// (Number.isInteger(Infinity) is false — Racket agrees); (integer? -0) → #t
// (Number.isInteger(-0) is true).
const integerQFn = predicateQ('integer?', (v) => { checkNumberB('integer?', v); return Number.isInteger(v); });

// v0.55 — exact-integer? (Racket's exact-integer? — the same body as integerQFn).
// In the dialect's float-only tower exact-integer? ≡ integer? (Racket's
// exact-integer? is the exact subset of integer?; every dialect integer is
// exact) — the documented lattice relation the test cross-checks (the v0.53
// rational? ≡ finite? precedent).
const exactIntegerQFn = predicateQ('exact-integer?', (v) => { checkNumberB('exact-integer?', v); return Number.isInteger(v); });

// v0.55 — exact-nonnegative-integer? (Racket's exact-nonnegative-integer? —
// integerQFn's test with the non-negativity guard added). Racket: (3) → #t,
// (-3) → #f, (3.5) → #f, (0) → #t; (exact-nonnegative-integer? -0) → #t
// (JS -0 >= 0 is true).
const exactNonNegIntQFn = predicateQ('exact-nonnegative-integer?', (v) => { checkNumberB('exact-nonnegative-integer?', v); return Number.isInteger(v) && v >= 0; });

// v0.56 — bit-and (Racket's bit-and — listArity + two inline non-negative
// checks, a before b (the gcdFn a-before-b order precedent at line 838; the
// message shape is the makeListFn single-check form at line 2382, name-applied)
// + Number(BigInt(a) & BigInt(b)) — the BigInt bridge fixes JS's 32-bit native
// & (4294967296 & 4294967296 → 0) with exact arbitrary-precision AND for every
// integer the dialect can represent):
const bitAndFn = (args) => {
  listArity('bit-and', args, 2); // `bit-and expects 2 arguments, got <n>` — the v0.2 helper, the gcdFn precedent (line 838)
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError('builtin', `bit-and expects a non-negative integer, got ${format(a)}`); // a before b — the makeListFn single-check shape (line 2382), name-applied
  if (!Number.isInteger(b) || b < 0) throw new SxprError('builtin', `bit-and expects a non-negative integer, got ${format(b)}`); // b check — same shape
  return Number(BigInt(a) & BigInt(b)); // BigInt bridge — exact for every value to 2^53
};

// v0.56 — bit-or (Racket's bit-or — the bitAndFn stack with | — same BigInt
// bridge and a-before-b check order):
const bitOrFn = (args) => {
  listArity('bit-or', args, 2); // `bit-or expects 2 arguments, got <n>` — the v0.2 helper
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError('builtin', `bit-or expects a non-negative integer, got ${format(a)}`); // a before b — the makeListFn single-check shape, name-applied
  if (!Number.isInteger(b) || b < 0) throw new SxprError('builtin', `bit-or expects a non-negative integer, got ${format(b)}`); // b check — same shape
  return Number(BigInt(a) | BigInt(b)); // BigInt bridge — exact OR
};

// v0.56 — bit-xor (Racket's bit-xor — the bitAndFn stack with ^ — same BigInt
// bridge and a-before-b check order):
const bitXorFn = (args) => {
  listArity('bit-xor', args, 2); // `bit-xor expects 2 arguments, got <n>` — the v0.2 helper
  const [a, b] = args;
  if (!Number.isInteger(a) || a < 0) throw new SxprError('builtin', `bit-xor expects a non-negative integer, got ${format(a)}`); // a before b — the makeListFn single-check shape, name-applied
  if (!Number.isInteger(b) || b < 0) throw new SxprError('builtin', `bit-xor expects a non-negative integer, got ${format(b)}`); // b check — same shape
  return Number(BigInt(a) ^ BigInt(b)); // BigInt bridge — exact XOR
};

// v0.56 — bit-not (Racket's bit-not — inline 1-arg arity in the exactFn
// template form (line 2062) + the makeListFn single-check shape name-applied +
// Number(~BigInt(v)) — Racket's (bit-not 5) → -6, (bit-not 0) → -1):
const bitNotFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `bit-not expects 1 argument, got ${args.length}`); // the exactFn inline arity form (line 2062), name-swapped
  if (!Number.isInteger(args[0]) || args[0] < 0) throw new SxprError('builtin', `bit-not expects a non-negative integer, got ${format(args[0])}`); // the makeListFn single-check shape, name-applied
  return Number(~BigInt(args[0])); // BigInt bridge — exact complement
};

// v0.56 — arithmetic-shift (Racket's arithmetic-shift — listArity + inline
// non-negative check on n (Racket's contract: n exact-nonnegative-integer?) +
// checkIntegerB('arithmetic-shift', m) (line 303 — m may be negative; Racket's
// contract: m integer?) + the ARITHMETIC form, NOT JS's << (which masks the
// shift count mod 32: 8 << -2 → 8 << 30 → 0; Racket's arithmetic-shift 8 -2
// → 2):
const arithmeticShiftFn = (args) => {
  listArity('arithmetic-shift', args, 2); // `arithmetic-shift expects 2 arguments, got <n>` — the v0.2 helper
  const [n, m] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `arithmetic-shift expects a non-negative integer, got ${format(n)}`); // n check — the makeListFn single-check shape, name-applied (Racket: n exact-nonnegative-integer?)
  checkIntegerB('arithmetic-shift', m); // `arithmetic-shift expects an integer, got ${format(m)}` — the v0.12 helper (line 303); m may be negative (Racket: m integer?)
  return m >= 0 ? n * 2 ** m : Math.floor(n / 2 ** -m); // arithmetic form — matches Racket for every n to 2^53
};

// v0.57 — regexp-match (Racket's regexp-match — inline 2-arg arity in the
// vectorRefFn form (line 244) + checkString('regexp-match', args[0]) (the v0.1
// helper at line 106 — pattern checked first, the a-before-b order precedent) +
// try/catch compile (invalid pattern → SxprError — the all-errors-are-SxprError
// rule, the string->number precedent) + checkString('regexp-match', args[1])
// (subject) + the exec result: null → false, else the full exec array as a list
// ([...m] yields [full-match, group1, ...] — exactly Racket's result-list shape;
// no /g — exec returns the FIRST match, matching Racket's regexp-match):
const regexpMatchFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `regexp-match expects 2 arguments, got ${args.length}`); // the vectorRefFn inline arity form (line 244), name-swapped
  checkString('regexp-match', args[0]); // `regexp-match expects a string, got <v>` — the v0.1 helper (line 106); pattern checked first (the a-before-b order precedent)
  let re;
  try {
    re = new RegExp(args[0]); // no /g — exec returns the first match, matching Racket's regexp-match
  } catch (e) {
    throw new SxprError('builtin', `regexp-match expects a valid regular expression, got ${format(args[0])}`); // the all-errors-are-SxprError rule — the string->number precedent
  }
  checkString('regexp-match', args[1]); // subject check — same helper, same wording, name-applied
  const m = re.exec(args[1]);
  return m === null ? false : [...m]; // null → #f; else [full-match, group1, ...] — Racket's result-list shape
};

// v0.57 — regexp-replace (Racket's regexp-replace — inline 3-arg arity in the
// vectorRefFn inline form at arity 3 (the vectorSetFn 3-arg shape at line 252) +
// checkString('regexp-replace', args[0]) (subject first — Racket's arg order
// (regexp-replace str rx replacement)) + checkString('regexp-replace', args[1])
// (pattern) + try/catch compile → 'regexp-replace expects a valid regular
// expression, got <v>' + checkString('regexp-replace', args[2]) (replacement) +
// args[0].replace(new RegExp(args[1]), args[2]) — non-global replace = first
// match only, matching Racket's regexp-replace; returns a string → format
// renders it RAW):
const regexpReplaceFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `regexp-replace expects 3 arguments, got ${args.length}`); // the vectorRefFn inline arity form at arity 3 (the vectorSetFn 3-arg shape at line 252), name-swapped
  checkString('regexp-replace', args[0]); // subject first — Racket's order (regexp-replace str rx replacement); the v0.1 helper (line 106)
  checkString('regexp-replace', args[1]); // pattern check — same helper, same wording
  let re;
  try {
    re = new RegExp(args[1]); // no /g — first match only, matching Racket's regexp-replace
  } catch (e) {
    throw new SxprError('builtin', `regexp-replace expects a valid regular expression, got ${format(args[1])}`); // the all-errors-are-SxprError rule — the string->number precedent
  }
  checkString('regexp-replace', args[2]); // replacement check — same helper, same wording
  return args[0].replace(re, args[2]); // non-global replace — first match only
};

// v0.57 — regexp-split (Racket's regexp-split — inline 2-arg arity in the
// vectorRefFn form (line 244) + checkString('regexp-split', args[0]) (subject
// first — Racket's order (regexp-split str rx)) + checkString('regexp-split',
// args[1]) (pattern) + try/catch compile → 'regexp-split expects a valid
// regular expression, got <v>' + args[0].split(new RegExp(args[1])) — array of
// strings; Racket's (regexp-split "a-b-c" "-") → '("a" "b" "c") → renders
// (a b c)):
const regexpSplitFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `regexp-split expects 2 arguments, got ${args.length}`); // the vectorRefFn inline arity form (line 244), name-swapped
  checkString('regexp-split', args[0]); // subject first — Racket's order (regexp-split str rx); the v0.1 helper (line 106)
  checkString('regexp-split', args[1]); // pattern check — same helper, same wording
  let re;
  try {
    re = new RegExp(args[1]);
  } catch (e) {
    throw new SxprError('builtin', `regexp-split expects a valid regular expression, got ${format(args[1])}`); // the all-errors-are-SxprError rule — the string->number precedent
  }
  return args[0].split(re); // array of strings — format renders it as a list
};

// v0.57 — regexp-quote (Racket's regexp-quote — inline 1-arg arity in the
// exactFn template form (line 2062) + checkString('regexp-quote', args[0]) +
// the canonical JS metacharacter-escape idiom String.replace(/…/g, '\\$&')
// ($& replacement pattern — ES1-standard, verified against the shipped runtime
// per the v0.53 lesson); Racket's (regexp-quote "a.b") → "a\\.b" → renders raw
// as a\.b):
const regexpQuoteFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `regexp-quote expects 1 argument, got ${args.length}`); // the exactFn inline arity form (line 2062), name-swapped
  checkString('regexp-quote', args[0]); // `regexp-quote expects a string, got <v>` — the v0.1 helper (line 106)
  return args[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // the canonical JS metacharacter-escape idiom — $& replacement pattern, ES1-standard
};

// v0.58 — flattenOneLevel (the v0.20 shared-helper precedent — gcdValues (line 831)
// and rationalParts (line 2327) are plain module functions shared by two table
// entries each; this one is shared by listStarFn and appendStarFn). Spreads each
// list argument one level and wraps each non-list argument as a single element —
// the appendFn body's spread idiom (line 365) generalized to accept non-lists.
// Total function: no type errors possible (the appendFn 'append expects lists'
// error at line 362 does NOT apply to the star variants — matching Racket, where
// (list* 1 2) and (append* 1 2) are legal):
function flattenOneLevel(args) {
  const out = [];
  for (const v of args) {
    if (Array.isArray(v)) out.push(...v); // list → spread its elements
    else out.push(v);                     // non-list → the element itself
  }
  return out;
}

// v0.58 — list* (Racket's list* — the at-least-1 arity in the formatFn shape
// (const line 1891, arity line 1892 — a literal 'got 0', name-applied) + the
// single-arg identity return (Racket's (list* 1) → 1 — the argument returned
// as-is, list or not) + flattenOneLevel. Racket's improper result (list* 1 2) →
// (1 . 2) is represented as the proper list (1 2) — the v0.42 cons precedent
// (no Pair class; lists are JS arrays):
const listStarFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'list* expects at least 1 argument, got 0'); // the formatFn at-least-N shape (line 1892), name-applied
  if (args.length === 1) return args[0]; // Racket's (list* 1) → 1 — returned as-is, list or not
  return flattenOneLevel(args);
};

// v0.58 — append* (Racket's append* — variadic with NO arity error: the appendFn
// precedent at line 360 (append validates element types, not count; append*
// validates nothing) + the empty/single-arg identities + flattenOneLevel.
// Racket's (append*) → () and (append* 1) → 1; the improper (append* '(1) 2) →
// (1 . 2) is represented as the proper list (1 2) — the v0.42 cons precedent):
const appendStarFn = (args) => {
  if (args.length === 0) return []; // Racket's (append*) → ()
  if (args.length === 1) return args[0]; // Racket's (append* 1) → 1 — returned as-is
  return flattenOneLevel(args);
};

// v0.58 — make-hash (Racket's make-hash — the v0.54 makeListFn pure-alias
// precedent (line 2379): the hashFn 0-arg arity (line 202) name-swapped +
// return new HashMap(). Documented divergence: Racket's (make-hash init)
// init-list form is NOT supported — the shipped hashFn is 0-arg only (the
// codebase-wins rule):
const makeHashFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `make-hash expects 0 arguments, got ${args.length}`); // the hashFn 0-arg form (line 202), name-swapped
  return new HashMap(); // the hashFn body verbatim
};

// v0.59 — getenv (Racket's getenv — the exactFn inline 1-arg arity (line 2062),
// name-swapped + checkString (line 106) + return process.env[args[0]] ?? false.
// Divergence: Racket's getenv is a parameter (settable via
// current-environment-variables); the dialect reads process.env directly (the
// read-file precedent — builtins.js already reads OS state via node:fs):
const getEnvFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `getenv expects 1 argument, got ${args.length}`); // the exactFn inline 1-arg form (line 2062), name-swapped
  checkString('getenv', args[0]); // `getenv expects a string, got <v>` — the v0.1 helper (line 106), name-applied
  return process.env[args[0]] ?? false; // Racket's (getenv "no-such") → #f — ?? maps undefined → false
};

// v0.59 — random (Racket's random — the at-most-1 arity (generalizes the
// formatFn at-least-N form (line 1892) to at-most-1) + the 0-arg inexact row
// (Racket's (random) → inexact [0,1)) + the makeListFn non-negative-integer
// check shape (line 2382), name-applied + Math.floor(Math.random() * n).
// Divergence: Racket's random is a seedable parameter (random-seed); the
// dialect uses Math.random() with no seed control — random-seed is NOT added):
const randomFn = (args) => {
  if (args.length > 1) throw new SxprError('builtin', `random expects at most 1 argument, got ${args.length}`); // the at-most shape — generalizes the formatFn at-least-N form (line 1892)
  if (args.length === 0) return Math.random(); // Racket's (random) → inexact [0,1)
  const [n] = args;
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `random expects a non-negative integer, got ${format(n)}`); // the makeListFn single-check shape (line 2382), name-applied
  return n === 0 ? 0 : Math.floor(Math.random() * n); // Racket's (random 0) → 0; (random 1) → 0 — the deterministic pin row
};

// v0.59 — current-inexact-milliseconds (Racket's current-inexact-milliseconds —
// the hashFn 0-arg arity (line 202), name-swapped + return Date.now().
// Divergence: Racket returns an inexact ms-since-epoch float; the dialect
// returns the integer Date.now() (ES5-standard) — the settable-parameter form
// is reduced to a getter):
const currentInexactMillisecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `current-inexact-milliseconds expects 0 arguments, got ${args.length}`); // the hashFn 0-arg form (line 202), name-swapped
  return globalThis.Date.now(); // integer ms since epoch
};

// v0.59 — file-size (Racket's file-size — the exactFn inline 1-arg arity shape
// (line 2062), name-swapped + checkString (line 106) + statSync(args[0]).size
// in the read-file error-shape precedent (line 2776): ENOENT → 'file-size: no
// such file: <p>', any other error → 'file-size: <err.message>'. Divergence:
// Racket returns the symbol 'does-not-exist for missing files; the dialect
// throws (the read-file precedent). statSync rides the existing node:fs import
// (line 5 — the readFileSync import proves the module is already imported):
const fileSizeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `file-size expects 1 argument, got ${args.length}`); // the exactFn inline 1-arg form (line 2062), name-swapped
  checkString('file-size', args[0]); // `file-size expects a string, got <v>` — the v0.1 helper (line 106), name-applied
  try { return statSync(args[0]).size; } catch (err) { if (err.code === 'ENOENT') throw new SxprError('builtin', `file-size: no such file: ${args[0]}`); throw new SxprError('builtin', `file-size: ${err.message}`); } // the read-file catch shape (line 2776)
};

// v0.60 — hash-set*! (Racket's hash-set*! — the formatFn at-least-1 arity (line 1892),
// name-applied + the even-count pair-integrity check (a dangling key) + the hashSetFn
// instanceof check (line 208), name-applied + the hashSetFn set idiom (line 209)
// repeated per pair + return h (Racket's (hash-set*! h k v ...) → h):
const hashSetStarFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'hash-set*! expects at least 1 argument, got 0'); // the formatFn at-least-N shape (line 1892), name-applied
  if (args.length % 2 === 0) throw new SxprError('builtin', `hash-set*! expects key/value pairs after the hash, got ${args.length - 1} trailing arguments`); // even count → a dangling key
  const [h, ...rest] = args;
  if (!(h instanceof HashMap)) throw new SxprError('builtin', `hash-set*! expects a hash map, got ${format(h)}`); // the hashSetFn instanceof check (line 208), name-applied
  for (let i = 0; i < rest.length; i += 2) h.map.set(normalizeKey(rest[i]), [rest[i], rest[i + 1]]); // the hashSetFn set idiom (line 209) repeated per pair
  return h; // Racket's (hash-set*! h k v ...) → h
};

// v0.61 — bytes? (Racket's bytes? — true iff v is a Bytes). The v0.14 predicateQ factory
// (line 512), name-applied — the hashQFn (line 525) form, per the brief's pinned convention.
const bytesQFn = predicateQ('bytes?', (v) => v instanceof Bytes);

// v0.61 — make-bytes (Racket's make-bytes). The at-least-1 arity (the formatFn template
// line 1892 / hashSetStarFn line 2711 shape, name-applied) + the at-most-2 arity (the
// randomFn at-most template line 2676 / gensym line 2868 shape, name-applied) + the
// non-negative-integer length check + the 0..255 fill check (fill defaults to 0).
const makeBytesFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'make-bytes expects at least 1 argument, got 0'); // the at-least-N literal shape (line 1892), name-applied
  if (args.length > 2) throw new SxprError('builtin', `make-bytes expects at most 2 arguments, got ${args.length}`); // the at-most shape (the randomFn line 2676 template), name-applied
  const [n, fill = 0] = args; // fill defaults to 0 — Racket's (make-bytes n) → n zero bytes
  if (!Number.isInteger(n) || n < 0) throw new SxprError('builtin', `make-bytes expects a non-negative integer length, got ${format(n)}`); // exact non-negative integer (the checkIntegerB line 303 + takeDrop line 375 n<0 checks fused into the brief's pinned wording)
  if (!Number.isInteger(fill) || fill < 0 || fill > 255) throw new SxprError('builtin', `make-bytes expects a byte value 0-255, got ${format(fill)}`); // the brief's pinned byte-value wording
  return new Bytes(new Uint8Array(n).fill(fill)); // n copies of fill
};

// v0.61 — bytes-ref (Racket's bytes-ref). The vectorRefFn inline 2-arg arity (line 244),
// name-applied + the checkVectorArg wording shape (line 197) with 'a vector' → 'bytes' +
// the checkVectorIndex (line 198) and checkVectorRange (line 199) wording, name-applied.
const bytesRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `bytes-ref expects 2 arguments, got ${args.length}`); // the vectorRefFn inline 2-arg form (line 244), name-applied
  const [b, i] = args;
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes-ref expects bytes, got ${format(b)}`); // the checkVectorArg shape (line 197) — 'bytes' for 'a vector'; the helper itself is vector-scoped, so the check is inline (the brief's pinned wording)
  if (!Number.isInteger(i)) throw new SxprError('builtin', `bytes-ref expects an integer index, got ${format(i)}`); // the checkVectorIndex wording (line 198), name-applied
  if (i < 0 || i >= b.data.length) throw new SxprError('builtin', `bytes-ref: index out of range: ${format(i)}`); // the checkVectorRange wording (line 199), name-applied — negative included
  return b.data[i]; // a JS number 0..255
};

// v0.61 — bytes-set! (Racket's bytes-set! — returns b; the vectorSetFn line 251 / setBoxFn
// line 2133 return contract). The vectorSetFn inline 3-arg arity (line 252), name-applied +
// the receiver → index → value check order (the vectorSetFn order) + the 0..255 byte check.
const bytesSetFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `bytes-set! expects 3 arguments, got ${args.length}`); // the vectorSetFn inline 3-arg form (line 252), name-applied
  const [b, i, v] = args;
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes-set! expects bytes, got ${format(b)}`); // the checkVectorArg shape (line 197), name-applied
  if (!Number.isInteger(i)) throw new SxprError('builtin', `bytes-set! expects an integer index, got ${format(i)}`); // the checkVectorIndex wording (line 198), name-applied
  if (i < 0 || i >= b.data.length) throw new SxprError('builtin', `bytes-set!: index out of range: ${format(i)}`); // the checkVectorRange wording (line 199), name-applied
  if (!Number.isInteger(v) || v < 0 || v > 255) throw new SxprError('builtin', `bytes-set! expects a byte value 0-255, got ${format(v)}`); // the brief's pinned byte-value wording — checked AFTER the index (the vectorSetFn value-before-mutation order)
  b.data[i] = v; // Uint8Array assignment; the 0..255 check precedes it, so no truncation is observable
  return b; // Racket's (bytes-set! b i v) → b — the same reference (the vectorSetFn/setBoxFn/hashSetFn return contract)
};

// v0.61 — bytes-length (Racket's bytes-length). The vectorLengthFn inline 1-arg arity
// (line 261), name-applied + the checkVectorArg wording shape (line 197), 'bytes' for
// 'a vector' + return b.data.length.
const bytesLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `bytes-length expects 1 argument, got ${args.length}`); // the vectorLengthFn inline 1-arg form (line 261), name-applied
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes-length expects bytes, got ${format(b)}`); // the checkVectorArg shape (line 197), name-applied
  return b.data.length;
};

// v0.61 — bytes-copy (Racket's bytes-copy). The hashCopyFn inline 1-arg arity shape
// (line 661), name-applied + the shallow-copy precedent (listCopyFn line 619 `.slice()` /
// hashCopyFn line 664 `new Map(h.map)`) applied to the Uint8Array: Uint8Array.from(b.data).
const bytesCopyFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `bytes-copy expects 1 argument, got ${args.length}`); // the inline 1-arg form (the vectorLengthFn line 261 / hashCopyFn line 661 shape), name-applied
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes-copy expects bytes, got ${format(b)}`); // the checkVectorArg shape (line 197), name-applied
  return new Bytes(Uint8Array.from(b.data)); // a NEW Uint8Array — mutating the copy never touches b (the brief's pinned copy contract; the two objects share nothing)
};

// v0.61 — bytes=? (Racket's bytes=?). The strCompare('string=?') inline 2-arg arity form
// (line 179), name-applied + the a-before-b check order (line 181 / exptFn line 330) with
// the brief's pinned 'bytes=? expects bytes, got <format(v)>' wording (NOT strCompare's
// 'two strings' wording — the type word is type-specific) + the byte-wise compare.
const bytesEqualFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `bytes=? expects 2 arguments, got ${args.length}`); // the strCompare inline 2-arg form (line 179), name-applied
  const [a, b] = args;
  if (!(a instanceof Bytes)) throw new SxprError('builtin', `bytes=? expects bytes, got ${format(a)}`); // a checked BEFORE b — the strCompare line 181 / exptFn line 330 order
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes=? expects bytes, got ${format(b)}`);
  if (a.data.length !== b.data.length) return false; // length mismatch → #f before any byte compare
  for (let i = 0; i < a.data.length; i++) { if (a.data[i] !== b.data[i]) return false; } // first differing byte → #f
  return true; // same length + every byte equal → #t
};

// v0.61 — string->bytes (Racket's string->bytes — the UTF-8 encoder). The inline 1-arg
// arity (the exactFn line 2062 / fileSizeFn line 2701 shape), name-applied + checkString
// (line 106, name-applied — the fileSizeFn line 2702 call precedent) + Buffer.from(s, 'utf8')
// (a Buffer IS a Uint8Array — the Bytes constructor stores it directly).
const stringToBytesFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `string->bytes expects 1 argument, got ${args.length}`); // the inline 1-arg form, name-applied
  checkString('string->bytes', args[0]); // `string->bytes expects a string, got <format(v)>` — the v0.1 helper (line 106), name-applied
  return new Bytes(Buffer.from(args[0], 'utf8')); // UTF-8 encoding
};

// v0.61 — bytes->string (Racket's bytes->string/utf-8 — the §v0.61.9 inverse). The inline
// 1-arg arity, name-applied + the checkVectorArg wording shape (line 197), 'bytes' for
// 'a vector' + Buffer.from(b.data).toString('utf8').
const bytesToStringFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `bytes->string expects 1 argument, got ${args.length}`); // the inline 1-arg form, name-applied
  const [b] = args;
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes->string expects bytes, got ${format(b)}`); // the checkVectorArg shape (line 197), name-applied
  return Buffer.from(b.data).toString('utf8'); // decodes the UTF-8 bytes; display renders the result RAW (never quoted — the v0.40 lesson)
};

// v0.61 — bytes-append (Racket's bytes-append). The appendFn variadic type-check loop
// (lines 360–363), name-applied — `append expects lists, got <format(v)>` with 'lists' →
// 'bytes' (the zipFn lines 400–401 per-arg wording precedent) — + Uint8Array concatenation.
const bytesAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Bytes)) throw new SxprError('builtin', `bytes-append expects bytes, got ${format(v)}`); // the appendFn wording (line 362), 'bytes' for 'lists', name-applied
  }
  const total = args.reduce((n, b) => n + b.data.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const b of args) { out.set(b.data, off); off += b.data.length; }
  return new Bytes(out); // zero args → total 0 → #u() — the v0.58 append* zero-arg precedent
};

// v0.62 — cube (Racket's cube — the v0.52 squareFn (line 2261) const verbatim with the
// square replaced by a cube: `args[0] * args[0]` becomes `args[0] ** 3`). Inline
// template-literal arity + checkNumberB('cube', args[0]) (the v0.12 helper at line 303,
// name-applied — `cube expects a number, got <format(v)>`, strings raw).
const cubeFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `cube expects 1 argument, got ${args.length}`); // squareFn's inline 1-arg arity (line 2262), name-swapped
  checkNumberB('cube', args[0]); // squareFn's number check (line 2263), name-applied
  return args[0] ** 3; // 3 ** 3 → 27, (-2) ** 3 → -8, 1.5 ** 3 → 3.375 (all three verified by execution this session)
};

// v0.62 — memv (Racket's memv — the v0.32 memqFn (line 1320) const verbatim with the
// comparison swapped: `eqValues(x, lst[i])` → `deepEqual(x, lst[i])` — the shipped eqv?
// implementation (eqvQFn line 2056 is itself deepEqual(args[0], args[1]) — the §v0.48
// eqv? ≡ equal? fact). The return convention is memq's verbatim: the sublist from the
// first match, or #f. x is NEVER type-checked — the memqFn/memberFn precedent.
const memvFn = (args) => {
  listArity('memv', args, 2); // `memv expects 2 arguments, got <n>` — the v0.2 helper, memq's wording with the name swapped
  const [x, lst] = args; // x NEVER type-checked — the memq precedent
  checkListArg('memv', '', lst); // `memv expects a list, got <format(lst)>` — the v0.2 helper, name swapped
  for (let i = 0; i < lst.length; i++) {
    if (deepEqual(x, lst[i])) return lst.slice(i); // eqv? rules (the eqvQFn line 2056 body) — the memq loop with eqValues swapped for deepEqual
  }
  return false; // absent (or empty list) → #f — memq's return convention verbatim
};

// v0.62 — remv* (Racket's remv* — the list-of-items variant of the shipped remv (line 2301)).
// The inline 2-arg arity (the brief's pinned shape — byte-identical to listArity's
// composition); the items check is inline with the appendFn line 362 wording shape,
// name-applied ('a list of items' — the type word is slot-specific); the lst check calls
// checkListArg (the shipped remove/remv wording convention); the comparison is the shipped
// remv's — deepEqual (the v0.48 eqv? ≡ equal? fact).
const remvStarFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `remv* expects 2 arguments, got ${args.length}`); // the inline 2-arg arity shape, name-applied
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError('builtin', `remv* expects a list of items, got ${format(items)}`); // the appendFn line 362 wording shape, name-applied — items checked BEFORE lst
  checkListArg('remv*', '', lst); // `remv* expects a list, got <format(lst)>` — the v0.2 helper, the remove/remv convention
  return lst.filter((el) => !items.some((item) => deepEqual(el, item))); // NEW array; every element eqv? to ANY item dropped (the remv comparison — el first, the remvFn `deepEqual(el, x)` argument order)
};

// v0.62 — remq* (Racket's remq* — the list-of-items variant of the shipped remq (line 2314)).
// The §v0.62.3 stack (inline 2-arg arity + inline items check + checkListArg), name-applied,
// with the comparison set to the shipped remq's eqValues (the §v0.17.1 eq? rules).
const remqStarFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `remq* expects 2 arguments, got ${args.length}`); // the inline 2-arg arity shape, name-applied
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError('builtin', `remq* expects a list of items, got ${format(items)}`); // the appendFn line 362 wording shape, name-applied
  checkListArg('remq*', '', lst); // `remq* expects a list, got <format(lst)>` — the v0.2 helper
  return lst.filter((el) => !items.some((item) => eqValues(el, item))); // the remq comparison (eqValues — el first, the remqFn argument order)
};

// v0.62 — remove* (Racket's remove* — the list-of-items variant of the shipped remove
// (line 861)). The §v0.62.3 stack (inline 2-arg arity + inline items check + checkListArg),
// name-applied, with the comparison set to the shipped remove's deepEqual (the v0.11
// equal? semantics — the v0.48 eqv? ≡ equal? fact makes this body identical to remvStarFn's
// apart from the name — the v0.53 remv/remove duplication precedent).
const removeStarFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `remove* expects 2 arguments, got ${args.length}`); // the inline 2-arg arity shape, name-applied
  const [items, lst] = args;
  if (!Array.isArray(items)) throw new SxprError('builtin', `remove* expects a list of items, got ${format(items)}`); // the appendFn line 362 wording shape, name-applied
  checkListArg('remove*', '', lst); // `remove* expects a list, got <format(lst)>` — the v0.2 helper
  return lst.filter((el) => !items.some((item) => deepEqual(el, item))); // the remove comparison (deepEqual — el first, the removeFn `deepEqual(el, x)` argument order)
};

// v0.62 — box-cas! (Racket's box-cas! — compare-and-set). The v0.50 setBoxFn (line 2136)
// stack with the arity count replaced (2 → 3) and the mutation gated on eq?: inline 3-arg
// arity (the setBoxFn inline form, line 2137, count replaced) + the setBoxFn receiver-check
// wording (line 2138), name-applied + the setBoxFn immutable-box wording (line 2139),
// wording mirrored name-applied + the eqValues gate (the shipped eq? comparator at line 672
// that eqFn wraps) + return #t/#f (Racket's box-cas! returns a boolean — NOT the VOID
// set-box! returns; the brief's pinned return contract).
const boxCasFn = (args) => {
  if (args.length !== 3) throw new SxprError('builtin', `box-cas! expects 3 arguments, got ${args.length}`); // the setBoxFn inline arity form (line 2137), count 2 → 3, name-applied
  if (!(args[0] instanceof Box)) throw new SxprError('builtin', `box-cas! expects a box, got ${format(args[0])}`); // setBoxFn's receiver-check wording (line 2138), name-applied
  if (!args[0].mutable) throw new SxprError('builtin', 'box-cas!: box is immutable'); // setBoxFn's immutable-box handling (line 2139), wording mirrored name-applied
  if (!eqValues(args[0].value, args[1])) return false; // (unbox b) eq? old — the shipped eq? comparator; no mutation, #f
  args[0].value = args[2]; // set b.value = new — the setBoxFn mutation line (line 2140)
  return true; // Racket's (box-cas! b old new) → #t on success
};

// v0.62 — current-seconds (Racket's current-seconds — integer seconds since epoch). The
// hashFn 0-arg arity form (line 205) / the v0.59 currentInexactMillisecondsFn shape
// (line 2692), name-applied + return Math.floor(Date.now() / 1000). The value is the wall
// clock — not pinnable; pinned via `(number? (current-seconds))` → `#t` (the v0.59 clock
// pinning precedent; the expression executed this session returns a JS number).
const currentSecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `current-seconds expects 0 arguments, got ${args.length}`); // the hashFn 0-arg form (line 205), name-applied
  return Math.floor(globalThis.Date.now() / 1000); // integer seconds since epoch — Racket's current-seconds
};

// v0.62 — current-inexact-monotonic-milliseconds (Racket's current-inexact-monotonic-
// milliseconds — a monotonic timer). The hashFn 0-arg arity form (line 205), name-applied +
// return performance.now() — the architect's pick over process.hrtime.bigint()/1e6 (both
// standard; performance.now() returns a JS number directly, no BigInt coercion — the v0.59
// Date.now() shape precedent). Divergence: Racket's origin is unspecified; the dialect's
// performance.now() counts from process start — the value is unpinnable, pinned via
// `(number? ...)` → `#t` (the v0.59 clock precedent).
const currentInexactMonotonicMillisecondsFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `current-inexact-monotonic-milliseconds expects 0 arguments, got ${args.length}`); // the hashFn 0-arg form (line 205), name-applied
  return performance.now(); // float ms since process start — monotonic
};

// v0.62 — bytes<? (Racket's bytes<? — completes the v0.61 bytes=? pair). The v0.61
// bytesEqualFn (line 2789) shape — the inline 2-arg arity (line 2790) + the a-before-b
// Bytes checks (lines 2792–2793) with the 'expects bytes, got <format(v)>' wording,
// name-applied — with the equality loop replaced by the lexicographic compare: the first
// differing byte decides; equal prefix → the shorter is less (a strict prefix is less).
const bytesLessFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `bytes<? expects 2 arguments, got ${args.length}`); // the bytesEqualFn inline 2-arg form (line 2790), name-applied
  const [a, b] = args;
  if (!(a instanceof Bytes)) throw new SxprError('builtin', `bytes<? expects bytes, got ${format(a)}`); // a checked BEFORE b — the bytesEqualFn line 2792 order
  if (!(b instanceof Bytes)) throw new SxprError('builtin', `bytes<? expects bytes, got ${format(b)}`); // the bytesEqualFn line 2793 second check
  const n = Math.min(a.data.length, b.data.length);
  for (let i = 0; i < n; i++) {
    if (a.data[i] !== b.data[i]) return a.data[i] < b.data[i]; // the first differing byte decides (the brief's pinned rule)
  }
  return a.data.length < b.data.length; // no differing byte — a strict prefix is less; equal lengths → #f
};

// v0.63 — sin (Racket's sin — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.sin(args[0])). Inline template-literal
// arity + checkNumberB('sin', args[0]) (the v0.12 helper at line 303, name-applied —
// `sin expects a number, got <format(v)>`, strings raw).
const sinFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `sin expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('sin', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.sin(args[0]); // Math.sin(0) → 0, Math.sin(1) → 0.8414709848078965 (executed this session)
};

// v0.63 — cos (Racket's cos — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.cos(args[0])). Inline template-literal
// arity + checkNumberB('cos', args[0]) (the v0.12 helper at line 303, name-applied —
// `cos expects a number, got <format(v)>`, strings raw).
const cosFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `cos expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('cos', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.cos(args[0]); // Math.cos(0) → 1 (executed this session)
};

// v0.63 — tan (Racket's tan — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.tan(args[0])). Inline template-literal
// arity + checkNumberB('tan', args[0]) (the v0.12 helper at line 303, name-applied —
// `tan expects a number, got <format(v)>`, strings raw).
const tanFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `tan expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('tan', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.tan(args[0]); // Math.tan(0) → 0 (executed this session)
};

// v0.63 — asin (Racket's asin — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.asin(args[0])). Inline template-literal
// arity + checkNumberB('asin', args[0]) (the v0.12 helper at line 303, name-applied —
// `asin expects a number, got <format(v)>`, strings raw).
const asinFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `asin expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('asin', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.asin(args[0]); // Math.asin(0) → 0 (executed this session)
};

// v0.63 — acos (Racket's acos — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.acos(args[0])). Inline template-literal
// arity + checkNumberB('acos', args[0]) (the v0.12 helper at line 303, name-applied —
// `acos expects a number, got <format(v)>`, strings raw).
const acosFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `acos expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('acos', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.acos(args[0]); // Math.acos(1) → 0 (executed this session)
};

// v0.63 — atan (Racket's atan — the 1-arg arc-tangent plus the 2-arg quadrant form).
// The v0.61 makeBytesFn (line 2730) arity shape, name-applied: the at-least-1 literal
// (line 2731 form) + the at-most-2 template (line 2732 form). Both args number-checked
// a-before-b (the exptFn line 333 convention); 1 arg → Math.atan(x);
// 2 args → Math.atan2(y, x) (Racket's two-arg (atan y x)).
const atanFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'atan expects at least 1 argument, got 0'); // the at-least-N literal shape (makeBytesFn line 2731), name-applied
  if (args.length > 2) throw new SxprError('builtin', `atan expects at most 2 arguments, got ${args.length}`); // the at-most shape (makeBytesFn line 2732), name-applied
  checkNumberB('atan', args[0]); // a BEFORE b — pinned (the exptFn line 333 convention); `atan expects a number, got <format(v)>`, strings raw
  if (args.length === 2) checkNumberB('atan', args[1]); // b checked only when supplied
  return args.length === 1 ? Math.atan(args[0]) : Math.atan2(args[1], args[0]); // Math.atan(0) → 0; Math.atan2(1, 1) → 0.7853981633974483 (executed this session)
};

// v0.63 — log (Racket's log — natural log, plus the two-arg (log x base) form).
// The v0.61 makeBytesFn (line 2730) arity shape, name-applied: the at-least-1 literal
// (line 2731 form) + the at-most-2 template (line 2732 form). Both args number-checked
// a-before-b (the exptFn line 333 convention); 1 arg → Math.log(x);
// 2 args → Math.log(x) / Math.log(base) (Racket's (log x base)).
const logFn = (args) => {
  if (args.length === 0) throw new SxprError('builtin', 'log expects at least 1 argument, got 0'); // the at-least-N literal shape (makeBytesFn line 2731), name-applied
  if (args.length > 2) throw new SxprError('builtin', `log expects at most 2 arguments, got ${args.length}`); // the at-most shape (makeBytesFn line 2732), name-applied
  checkNumberB('log', args[0]); // a BEFORE b — pinned; `log expects a number, got <format(v)>`, strings raw
  if (args.length === 2) checkNumberB('log', args[1]); // base checked only when supplied
  return args.length === 1 ? Math.log(args[0]) : Math.log(args[0]) / Math.log(args[1]); // Math.log(1) → 0; Math.log(8) / Math.log(2) → 3 exact (executed this session)
};

// v0.63 — exp (Racket's exp — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.exp(args[0])). Inline template-literal
// arity + checkNumberB('exp', args[0]) (the v0.12 helper at line 303, name-applied —
// `exp expects a number, got <format(v)>`, strings raw).
const expFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exp expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('exp', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.exp(args[0]); // Math.exp(0) → 1 (executed this session)
};

// v0.63 — log2 (Racket's log2 — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.log2(args[0])). Inline template-literal
// arity + checkNumberB('log2', args[0]) (the v0.12 helper at line 303, name-applied —
// `log2 expects a number, got <format(v)>`, strings raw).
const log2Fn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `log2 expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('log2', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.log2(args[0]); // Math.log2(8) → 3 exact (executed this session)
};

// v0.63 — log10 (Racket's log10 — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.log10(args[0])). Inline template-literal
// arity + checkNumberB('log10', args[0]) (the v0.12 helper at line 303, name-applied —
// `log10 expects a number, got <format(v)>`, strings raw).
const log10Fn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `log10 expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('log10', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.log10(args[0]); // Math.log10(1000) → 3 exact (executed this session)
};

// v0.63 — sinh (Racket's sinh — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.sinh(args[0])). Inline template-literal
// arity + checkNumberB('sinh', args[0]) (the v0.12 helper at line 303, name-applied —
// `sinh expects a number, got <format(v)>`, strings raw).
const sinhFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `sinh expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('sinh', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.sinh(args[0]); // Math.sinh(0) → 0 (executed this session)
};

// v0.63 — cosh (Racket's cosh — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.cosh(args[0])). Inline template-literal
// arity + checkNumberB('cosh', args[0]) (the v0.12 helper at line 303, name-applied —
// `cosh expects a number, got <format(v)>`, strings raw).
const coshFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `cosh expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('cosh', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.cosh(args[0]); // Math.cosh(0) → 1 (executed this session)
};

// v0.63 — tanh (Racket's tanh — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.tanh(args[0])). Inline template-literal
// arity + checkNumberB('tanh', args[0]) (the v0.12 helper at line 303, name-applied —
// `tanh expects a number, got <format(v)>`, strings raw).
const tanhFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `tanh expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('tanh', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.tanh(args[0]); // Math.tanh(0) → 0 (executed this session)
};

// v0.63 — cbrt (Racket's cbrt — the v0.62 cubeFn (line 2837) const verbatim with the
// name swapped and the cube replaced by Math.cbrt(args[0])). Inline template-literal
// arity + checkNumberB('cbrt', args[0]) (the v0.12 helper at line 303, name-applied —
// `cbrt expects a number, got <format(v)>`, strings raw).
const cbrtFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `cbrt expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('cbrt', args[0]); // cubeFn's number check (line 2839), name-applied
  return Math.cbrt(args[0]); // Math.cbrt(8) → 2 exact (executed this session)
};

// v0.63 — hypot (Racket's hypot — the n-ary square root of the sum of squares).
// The at-least-N arity in the formatFn template form (line 1892), count 1 → 2 —
// `hypot expects at least 2 arguments, got <n>` renders both `got 0` and `got 1`;
// every arg number-checked in order (the v0.61 bytesAppendFn per-arg loop shape,
// line 2823, with checkNumberB — line 303 — as the body); return Math.hypot(...args)
// (JS variadic — Racket's (hypot a b ...) ✓).
const hypotFn = (args) => {
  if (args.length < 2) throw new SxprError('builtin', `hypot expects at least 2 arguments, got ${args.length}`); // the at-least-N template form (formatFn line 1892), count 1 → 2
  for (const v of args) checkNumberB('hypot', v); // the bytesAppendFn per-arg loop shape (line 2823) — `hypot expects a number, got <format(v)>`, strings raw, first offending arg wins
  return Math.hypot(...args); // Math.hypot(3, 4) → 5; Math.hypot(3, 4, 12) → 13 (both exact — executed this session)
};

// v0.64 — delay (Racket's delay — the dialect's builtin-over-a-0-arg-procedure form).
// The v0.62 cubeFn (line 2837) inline template-literal arity, name-swapped
// (`delay expects 1 argument, got <n>`) + checkCallableB('delay', args[0]) (the v0.14
// helper at line 535, name-applied — `delay expects a function, got <format(v)>`,
// strings raw); returns new Promise(thunk).
const delayFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `delay expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkCallableB('delay', args[0]); // the v0.14 helper (line 535) — accepts a JS function (table builtin) or a Closure; rejects everything else including Macro
  return new Promise(args[0]); // stores the thunk unforced — this.forced = false, this.value = VOID
};

// v0.64 — force (Racket's force — memoized promise forcing). The v0.62 cubeFn (line 2837)
// inline template-literal arity, name-swapped (`force expects 1 argument, got <n>`);
// NO callable check — a non-Promise argument is returned unchanged (Racket's
// (force 5) → 5). An unforced Promise → apply(thunk, []) (the §v0.2.7 call path
// builtins.js imports from eval.js at line 4 — the same call existsFn uses at line 551);
// the result is memoized in p.value and p.forced = true; the thunk runs at most once.
const forceFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `force expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  const [p] = args;
  if (!(p instanceof Promise)) return p; // Racket's (force 5) → 5 — passthrough, no error, no callable check
  if (!p.forced) {
    p.value = apply(p.thunk, []); // the §v0.2.7 apply path (eval.js line 906) — a thunk that raises propagates BEFORE the assignment, leaving the promise unforced (p.forced stays false — a later force retries)
    p.forced = true; // set only after a successful apply — the memoization gate
  }
  return p.value; // memoized — a thunk returning VOID memoizes VOID
};

// v0.64 — promise? (Racket's promise? — true iff v is a Promise). The v0.14 predicateQ
// factory (line 515), name-applied — the hashQFn (line 528) form.
const promiseQFn = predicateQ('promise?', (v) => v instanceof Promise);

// v0.65 — exact? (Racket's exact? — the v0.14 predicateQ factory (line 515) with the
// numberQFn (line 521) test, name-applied — every JS number is exact (the v0.48 exactFn
// line 2064 identity rationale: exact(5.5) → 5.5 succeeds, so 5.5 counts as exact).
const exactQFn = predicateQ('exact?', (v) => typeof v === 'number');

// v0.65 — inexact? (Racket's inexact? — the v0.14 predicateQ factory (line 515) with
// the numberQFn (line 521) test, name-applied — the same test as exactQFn: every JS
// number is also inexact (the v0.48 inexactFn line 2073 identity rationale —
// inexact(5) → 5).
const inexactQFn = predicateQ('inexact?', (v) => typeof v === 'number');

// v0.65 — integer-sqrt (Racket's integer-sqrt — the v0.62 cubeFn (line 2837) inline
// template-literal arity, name-swapped (`integer-sqrt expects 1 argument, got <n>`) +
// checkNumberB('integer-sqrt', args[0]) (the v0.12 helper at line 303, name-applied —
// `integer-sqrt expects a number, got <format(v)>`, strings raw) + the makeListFn-shape
// non-negative-integer gate (line 2382 wording, name-applied — Number.isInteger(v) &&
// v >= 0, checked AFTER the number check) + Math.floor(Math.sqrt(n)).
const integerSqrtFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `integer-sqrt expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  checkNumberB('integer-sqrt', args[0]); // cubeFn's number check (line 2839) — the v0.12 helper at line 303, name-applied
  if (!Number.isInteger(args[0]) || args[0] < 0) throw new SxprError('builtin', `integer-sqrt expects a non-negative integer, got ${format(args[0])}`); // one inline check — the makeListFn single-check shape (line 2385), name-applied; 4.5 and -1 share this message
  return Math.floor(Math.sqrt(args[0])); // verified this session: 25 → 5, 26 → 5, 0 → 0, 100 → 10, 2 → 1
};

// v0.66 — keyword? (Racket's keyword? — true iff v is a Keyword). The v0.14 predicateQ
// factory (line 515), name-applied — the promiseQFn (line 3139) form.
const keywordQFn = predicateQ('keyword?', (v) => v instanceof Keyword);

// v0.66 — keyword->string (Racket's keyword->string — the v0.62 cubeFn (line 2837)
// inline template-literal arity, name-swapped (`keyword->string expects 1 argument,
// got <n>`) + the symbolToStringFn (line 496) type-gate wording (line 499),
// name-applied — `keyword->string expects a keyword, got <format(v)>`, strings raw);
// returns k.name.
const keywordToStringFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `keyword->string expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped
  const [v] = args;
  if (!(v instanceof Keyword)) throw new SxprError('builtin', `keyword->string expects a keyword, got ${format(v)}`); // symbolToStringFn's gate template (line 499), name-applied — 'a symbol' → 'a keyword'
  return v.name; // the keyword's text — Racket's (keyword->string #:foo) → "foo"; display renders it RAW
};

// v0.66 — string->keyword (Racket's string->keyword — the dialect's only Keyword
// constructor; the lexer has no #: syntax — the §v0.66.1 divergence). The v0.62 cubeFn
// (line 2837) inline template-literal arity, name-swapped
// (`string->keyword expects 1 argument, got <n>`) + the shipped string->symbol gate
// wording (inline table entry, line 3329), name-applied — `string->keyword expects a
// string, got <format(s)>`, strings raw); returns new Keyword(s).
const stringToKeywordFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `string->keyword expects 1 argument, got ${args.length}`); // cubeFn's inline 1-arg arity (line 2838), name-swapped — byte-identical to the shipped string->symbol arity line (line 3327)
  const [s] = args;
  if (typeof s !== 'string') throw new SxprError('builtin', `string->keyword expects a string, got ${format(s)}`); // the string->symbol gate (line 3329), name-applied — the inline typeof form copied from the shipped entry
  return new Keyword(s); // the only constructor — no content validation (the string->symbol accepts-any-string precedent)
};

// v0.67 — stream (Racket's stream — any number of args → a Stream of them; the v0.10
// vectorFn (line 245) variadic-constructor shape, name-applied). Zero args returns the
// module-level shared EMPTY_STREAM — the (eq? (stream) (stream-null)) → #t identity rule
// the brief pins (the eqValues reference-identity rule, line 677).
const EMPTY_STREAM = new Stream([]); // module-level shared empty instance — streamFn, streamNullFn and streamAppendFn all return THIS object
const streamFn = (args) => (args.length === 0 ? EMPTY_STREAM : new Stream([...args]));

// v0.67 — stream-null (Racket's stream-null — the empty stream). The v0.62 currentSecondsFn
// (line 2917) zero-arity form, name-applied — `stream-null expects 0 arguments, got <n>`;
// returns the shared EMPTY_STREAM (the streamFn §v0.67.2 identity rule).
const streamNullFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `stream-null expects 0 arguments, got ${args.length}`); // the currentSecondsFn 0-arg form (line 2918), name-applied
  return EMPTY_STREAM; // the same object streamFn returns for zero args — (eq? (stream) (stream-null)) → #t
};

// v0.67 — stream-null? (Racket's stream-null? — true iff v is the empty Stream). The v0.14
// predicateQ factory (line 515), name-applied — the keywordQFn (line 3167) form; the test
// is `v instanceof Stream && v.items.length === 0` (the vectorEmptyQFn line 1201 test shape).
const streamNullQFn = predicateQ('stream-null?', (v) => v instanceof Stream && v.items.length === 0);

// v0.67 — stream-cons (Racket's stream-cons — a value plus a Stream tail. The first arg is
// ANY value (never type-checked — the consFn x precedent, line 82); the second must be a
// Stream (the consFn b-gate shape, line 84, name-applied — `stream-cons expects a stream,
// got <format(v)>`, strings raw); returns new Stream([x, ...rest.items]).
const streamConsFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-cons expects 2 arguments, got ${args.length}`); // the cubeFn inline 2-arg form (the vectorRefFn line 247 template), name-applied
  const [x, rest] = args;
  if (!(rest instanceof Stream)) throw new SxprError('builtin', `stream-cons expects a stream, got ${format(rest)}`); // the consFn b-gate shape (line 84), name-applied — 'a list as its second argument' → 'a stream' (the brief's fixed wording)
  return new Stream([x, ...rest.items]); // the consFn [a, ...b] construction (line 91) — a NEW Stream; the tail is never mutated
};

// v0.67 — stream-car (Racket's stream-car — the first element). Inline 1-arg arity (the
// cubeFn line 2838 template, name-applied) + ONE combined non-empty-stream check — the
// brief's fixed wording `stream-car expects a non-empty stream, got <format(v)>` merges
// the shipped carFn's two checks (the type check line 62 + the empty check line 63) into
// a single builtin-phase gate; returns items[0].
const streamCarFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `stream-car expects 1 argument, got ${args.length}`); // the cubeFn inline 1-arg arity (line 2838), name-applied
  const [v] = args;
  if (!(v instanceof Stream) || v.items.length === 0) throw new SxprError('builtin', `stream-car expects a non-empty stream, got ${format(v)}`); // the brief's fixed single-check wording — see the §v0.67.6 citation note
  return v.items[0]; // the Vector L62 stored-field read (the vectorRefFn line 252 return shape)
};

// v0.67 — stream-cdr (Racket's stream-cdr — the rest of the stream). The same arity +
// single non-empty-stream check as streamCarFn (§v0.67.6), name-applied; returns
// new Stream(items.slice(1)) — the shipped cdrFn's v.slice(1) return (line 77), the
// brief's fixed construction.
const streamCdrFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `stream-cdr expects 1 argument, got ${args.length}`); // the cubeFn inline 1-arg arity (line 2838), name-applied
  const [v] = args;
  if (!(v instanceof Stream) || v.items.length === 0) throw new SxprError('builtin', `stream-cdr expects a non-empty stream, got ${format(v)}`); // the same single-check shape, name-applied
  return new Stream(v.items.slice(1)); // the cdrFn slice return (line 77) — a NEW Stream; the input is never mutated
};

// v0.67 — stream-ref (Racket's stream-ref). The v0.61 bytesRefFn (line 2742) precedent —
// the vectorRefFn (line 246 — the brief cites L244, the historical comment position; see
// the corrections note) inline 2-arg arity, the stream check inline (the checkVectorArg
// shape, line 200, 'a stream' for 'a vector'), and the checkVectorIndex (line 201) +
// checkVectorRange (line 202) wordings, name-applied; returns items[n].
const streamRefFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-ref expects 2 arguments, got ${args.length}`); // the vectorRefFn inline 2-arg form (line 246), name-applied
  const [v, i] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-ref expects a stream, got ${format(v)}`); // the checkVectorArg shape (line 200), 'a stream' — the bytesRefFn line 2745 inline-check precedent
  if (!Number.isInteger(i)) throw new SxprError('builtin', `stream-ref expects an integer index, got ${format(i)}`); // the checkVectorIndex wording (line 201), name-applied — the bytesRefFn line 2746 precedent
  if (i < 0 || i >= v.items.length) throw new SxprError('builtin', `stream-ref: index out of range: ${format(i)}`); // the checkVectorRange wording (line 202), name-applied — negative included; the bytesRefFn line 2747 precedent
  return v.items[i]; // the Vector L62 stored-field read (the vectorRefFn line 252 return shape)
};

// v0.67 — stream->list (Racket's stream->list — the stream's elements as a fresh list).
// The v0.10 vectorToListFn (line 269) shape, name-applied — inline 1-arg arity + the
// stream check + a FRESH ARRAY COPY: the shipped vector->list returns `v.items.slice()`
// (line 273); the brief pins the spread form `[...v.items]` — both produce a fresh copy
// (mutating the returned list never touches the stream — verified this session).
const streamToListFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `stream->list expects 1 argument, got ${args.length}`); // the vectorToListFn inline 1-arg form (line 270), name-applied
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream->list expects a stream, got ${format(v)}`); // the checkVectorArg shape (line 200), 'a stream' — the vectorToListFn line 272 call-site precedent
  return [...v.items]; // fresh copy — the brief's fixed spread form (the shipped vector->list uses .slice() at line 273; same fresh-copy semantics)
};

// v0.67 — stream-length (Racket's stream-length). The v0.10 vectorLengthFn (line 263)
// shape, name-applied — inline 1-arg arity + the stream check + return items.length.
const streamLengthFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `stream-length expects 1 argument, got ${args.length}`); // the vectorLengthFn inline 1-arg form (line 264), name-applied
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-length expects a stream, got ${format(v)}`); // the checkVectorArg shape (line 200), 'a stream'
  return v.items.length; // the vectorLengthFn line 267 return shape
};

// v0.67 — stream-take (Racket's stream-take — the first n elements). The v0.12 takeDrop
// factory's check stack (lines 372–381), name-applied — arity `stream-take expects 2
// arguments, got <n>`, the stream check (the checkVectorArg shape, 'a stream'), the
// integer wording (line 377) and the count wording (line 378) — then
// new Stream(items.slice(0, n)); short streams take fewer (the takeFn line 382
// slice-clamp precedent: n > length → whole stream).
const streamTakeFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-take expects 2 arguments, got ${args.length}`); // the takeDrop inline 2-arg arity (line 374), name-applied
  const [v, n] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-take expects a stream, got ${format(v)}`); // the takeDrop receiver-check shape (line 376), 'a stream' for 'a list'
  if (!Number.isInteger(n)) throw new SxprError('builtin', `stream-take expects an integer, got ${format(n)}`); // the takeDrop integer wording (line 377), name-applied
  if (n < 0) throw new SxprError('builtin', `stream-take: count must be non-negative, got ${format(n)}`); // the takeDrop count wording (line 378), name-applied
  return new Stream(v.items.slice(0, n)); // the takeFn line 382 body — JS slice clamps: n > length → whole stream
};

// v0.67 — stream-drop (Racket's stream-drop — everything but the first n elements). The
// same §v0.67.11 check stack, name-applied; returns new Stream(items.slice(n)) — the
// dropFn line 383 body (n > length → the empty Stream).
const streamDropFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-drop expects 2 arguments, got ${args.length}`); // the takeDrop inline 2-arg arity (line 374), name-applied
  const [v, n] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-drop expects a stream, got ${format(v)}`); // the takeDrop receiver-check shape (line 376), 'a stream'
  if (!Number.isInteger(n)) throw new SxprError('builtin', `stream-drop expects an integer, got ${format(n)}`); // the takeDrop integer wording (line 377), name-applied
  if (n < 0) throw new SxprError('builtin', `stream-drop: count must be non-negative, got ${format(n)}`); // the takeDrop count wording (line 378), name-applied
  return new Stream(v.items.slice(n)); // the dropFn line 383 body — n > length → [] → the empty rendering
};

// v0.67 — stream-map (Racket's stream-map — f over every element). The v0.33 vectorMapFn
// (line 1376) check stack, name-applied — inline 2-arg arity, then checkCallableB('stream-map',
// f) (the v0.14 helper at line 535 — f checked BEFORE the stream, the higherOrder line 545
// pinned order), then the stream check; returns new Stream(items.map(x => apply(f, [x])))
// — the vectorMapFn line 1382 construction + the §v0.2.7 apply path; f's errors propagate.
const streamMapFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-map expects 2 arguments, got ${args.length}`); // the vectorMapFn inline 2-arg form (line 1377), name-applied
  const [f, v] = args;
  checkCallableB('stream-map', f); // f BEFORE the stream — the higherOrder line 545 pinned order; `stream-map expects a function, got <format(f)>` — the v0.11 handler-push! contract wording (a Macro is NOT callable)
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-map expects a stream, got ${format(v)}`); // the vectorMapFn line 1380 check-site precedent, 'a stream'
  return new Stream(v.items.map((x) => apply(f, [x]))); // the vectorMapFn line 1382 construction + the §v0.2.7 apply path — f's errors propagate (the v0.20 apply precedent)
};

// v0.67 — stream-filter (Racket's stream-filter — keep the elements f accepts). The same
// §v0.67.13 check stack, name-applied; the truthiness convention is the shipped filter's
// exact form — the inline table entry at lines 3292–3297 (no const named filterFn exists;
// see the corrections note) — `apply(args[0], [x]) !== false` (line 3296): only #f is
// falsy (the v0.2 if rule). Returns new Stream of the items that pass.
const streamFilterFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `stream-filter expects 2 arguments, got ${args.length}`); // the vectorMapFn inline 2-arg form (line 1377), name-applied
  const [f, v] = args;
  checkCallableB('stream-filter', f); // f BEFORE the stream — the higherOrder line 545 pinned order
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-filter expects a stream, got ${format(v)}`); // the vectorMapFn line 1380 check-site precedent, 'a stream'
  return new Stream(v.items.filter((x) => apply(f, [x]) !== false)); // the shipped filter's !== false body (line 3296), the vectorMapFn new-Stream construction
};

// v0.67 — stream-append (Racket's stream-append). The v0.61 bytesAppendFn (line 2822)
// shape — variadic, NO arity constraint (the appendFn/bytesAppendFn/vectorAppendFn
// variadic precedent — zero arity error rows) — every arg must be a Stream (per-arg loop,
// first offender wins, the brief's fixed wording `stream-append expects a stream,
// got <format(v)>`); zero args → the shared EMPTY_STREAM; returns new Stream of the
// concatenated items (the vectorAppendFn line 1414 flatMap shape).
const streamAppendFn = (args) => {
  for (const v of args) {
    if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-append expects a stream, got ${format(v)}`); // the bytesAppendFn per-arg loop (line 2823) — the brief's fixed 'a stream' wording; first offender wins
  }
  if (args.length === 0) return EMPTY_STREAM; // zero args → the shared empty instance (the §v0.67.2 identity rule — the bytesAppendFn zero-arg → #u() precedent)
  return new Stream(args.flatMap((v) => v.items)); // the vectorAppendFn line 1414 flatMap construction
};

// v0.67 — stream-reverse (Racket's stream-reverse). Inline 1-arg arity (the cubeFn
// line 2838 template, name-applied) + the stream check + new Stream([...items].reverse())
// — the brief's fixed spread form (the shipped reverse entry at line 3284 uses
// `args[0].slice().reverse()` — same fresh-copy-then-reverse semantics).
const streamReverseFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `stream-reverse expects 1 argument, got ${args.length}`); // the cubeFn inline 1-arg arity (line 2838), name-applied
  const [v] = args;
  if (!(v instanceof Stream)) throw new SxprError('builtin', `stream-reverse expects a stream, got ${format(v)}`); // the checkVectorArg shape (line 200), 'a stream'
  return new Stream([...v.items].reverse()); // the brief's fixed [...items].reverse() — the shipped reverse line 3284 slice().reverse() precedent
};

// v0.68 — date (Racket's date constructor — the nine-field struct). The exact-9-arity
// inline form (the cubeFn line 2838 / vectorRefFn line 247 inline arity template,
// name-applied at count 9 — `date expects 9 arguments, got <n>`) + the v0.63 hypotFn
// per-arg checkNumberB loop (line 3105 — every arg checked as a number, first offender
// wins) + new Date(args[0]…args[8]) storing all nine fields (§v0.68.1).
const dateFn = (args) => {
  if (args.length !== 9) throw new SxprError('builtin', `date expects 9 arguments, got ${args.length}`); // the cubeFn/vectorRefFn inline arity template (line 2838 / line 247), name-applied at count 9 — the plural follows the n === 1 ? '' : 's' rule
  for (const v of args) checkNumberB('date', v); // the hypotFn per-arg loop (line 3105) — `date expects a number, got <format(v)>`, strings raw, first offending arg wins
  return new Date(args[0], args[1], args[2], args[3], args[4], args[5], args[6], args[7], args[8]); // the nine-field constructor — the import binding (line 2) wins over the JS global (§v0.68.13), so this constructs the ast.js class, not a JS Date
};

// v0.68 — date? (Racket's date?). The v0.14 predicateQ factory (line 515), name-applied —
// the promiseQFn (v0.64) / keywordQFn (v0.66) / streamNullQFn (v0.67) form; the test is
// `v instanceof Date` — the ast.js class, NEVER the JS global (the line-2 import binding
// wins in module scope, §v0.68.13).
const dateQFn = predicateQ('date?', (v) => v instanceof Date);

// v0.68 — date-year (Racket's date-year). The shipped single-accessor shape (the
// streamLengthFn line 3276 / vectorLengthFn line 263 form), name-applied — inline
// 1-arg arity + the date check + return the stored field.
const dateYearFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-year expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-year expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date' — strings raw (the v0.61 rule)
  return v.year; // the stored-field read (the streamLengthFn line 3280 return shape)
};

// v0.68 — date-month (Racket's date-month). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied.
const dateMonthFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-month expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-month expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.month; // the stored-field read
};

// v0.68 — date-day (Racket's date-day). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied.
const dateDayFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-day expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-day expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.day; // the stored-field read
};

// v0.68 — date-hour (Racket's date-hour). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied.
const dateHourFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-hour expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-hour expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.hour; // the stored-field read
};

// v0.68 — date-minute (Racket's date-minute). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied.
const dateMinuteFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-minute expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-minute expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.minute; // the stored-field read
};

// v0.68 — date-second (Racket's date-second). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied.
const dateSecondFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-second expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-second expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.second; // the stored-field read
};

// v0.68 — date-week-day (Racket's date-week-day). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied; reads the weekDay field (the camelCase
// stored field — the brief's fixed constructor signature).
const dateWeekDayFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-week-day expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-week-day expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.weekDay; // the stored-field read
};

// v0.68 — date-year-day (Racket's date-year-day). The shipped single-accessor shape (the
// streamLengthFn line 3276 form), name-applied; reads the yearDay field (the camelCase
// stored field — the brief's fixed constructor signature).
const dateYearDayFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-year-day expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-year-day expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.yearDay; // the stored-field read
};

// v0.68 — date-zone-offset (Racket's date-zone-offset — seconds offset from UTC). The
// shipped single-accessor shape (the streamLengthFn line 3276 form), name-applied; reads
// the zoneOffset field (the camelCase stored field — the brief's fixed constructor
// signature).
const dateZoneOffsetFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `date-zone-offset expects 1 argument, got ${args.length}`); // the streamLengthFn inline 1-arg form (line 3277), name-applied
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `date-zone-offset expects a date, got ${format(v)}`); // the streamLengthFn line 3279 check shape, 'a date'
  return v.zoneOffset; // the stored-field read
};

// v0.69 — exn (Racket's exn constructor — the single-message struct). The inline
// 1-arg arity (the keywordToStringFn line 3375 template-literal form — the brief's
// named template for exnFn's arity line, byte-identical in shape to the dateYearFn
// line 3382 form — `exn expects 1 argument, got <n>`) + the string gate copied from
// the shipped error inline entry (line 3603 — `error expects a string, got
// <format(msg)>` applied to the name: `exn expects a string, got <format(v)>`,
// strings raw) + new Exn(v) — Racket's transparent-struct constructor (exn "boom").
const exnFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exn expects 1 argument, got ${args.length}`); // the keywordToStringFn inline 1-arg arity template (line 3375), name-applied — the plural follows the n === 1 ? '' : 's' rule
  const [v] = args;
  if (typeof v !== 'string') throw new SxprError('builtin', `exn expects a string, got ${format(v)}`); // the error entry's gate wording (line 3603), name-applied — `error expects a string, got …` → `exn expects a string, got …`; strings raw (the v0.61 rule)
  return new Exn(v); // the single-field constructor (§v0.69.1) — Racket's (exn "boom")
};

// v0.69 — exn? (Racket's exn?). The v0.14 predicateQ factory (line 515), name-applied —
// the promiseQFn (v0.64) / keywordQFn (v0.66) / streamNullQFn (v0.67) / dateQFn (v0.68)
// form; the test is `v instanceof Exn` — the ast.js class.
const exnQFn = predicateQ('exn?', (v) => v instanceof Exn);

// v0.69 — exn-message (Racket's exn-message). The shipped single-accessor shape (the
// dateYearFn line 3381 / streamLengthFn line 3276 form), name-applied — inline
// 1-arg arity + the exn check + return the stored field.
const exnMessageFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `exn-message expects 1 argument, got ${args.length}`); // the dateYearFn inline 1-arg form (line 3382), name-applied
  const [v] = args;
  if (!(v instanceof Exn)) throw new SxprError('builtin', `exn-message expects an exn, got ${format(v)}`); // the dateYearFn line 3384 check shape, 'a date' → 'an exn' — strings raw (the v0.61 rule)
  return v.message; // the stored-field read (the dateYearFn line 3385 return shape)
};

// v0.69 — raise (Racket's raise — raises ANY value; the arg is never type-checked).
// The inline 1-arg arity (the keywordToStringFn line 3375 / dateYearFn line 3382
// template, name-applied — `raise expects 1 argument, got <n>`) + throws
// new SxprError('user', v instanceof Exn ? v.message : format(v)) — the error
// entry's throw (line 3604) generalized to any value.
const raiseFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `raise expects 1 argument, got ${args.length}`); // the keywordToStringFn/dateYearFn inline 1-arg arity template, name-applied
  const [v] = args;
  throw new SxprError('user', v instanceof Exn ? v.message : format(v), { value: v }); // Racket raises anything — the arg is NEVER type-checked (the member x-precedent); the message is the Exn's own message when the value is an Exn, else format(v) (strings raw); v0.71 — the value arg carries the raised argument (the §v0.71.1 opts.value boxed form)
};

// v0.70 — values (Racket's values — the multiple-values constructor). Variadic, NO arity
// gate — the shipped `list` table entry's shape (line 3521 — `(args) => [...args]`, the one
// builtin that collects every argument with no arity check): collects every argument into
// the new Values class (§v0.70.1). (values) → Values([]) renders #<values>; (values 1 2) →
// #<values 1 2>; strings inside render RAW (the v0.61 rule).
const valuesFn = (args) => new Values([...args]); // the list entry's spread shape, retyped to Values

// v0.70 — quotient/remainder (Racket's quotient/remainder — returns BOTH values of integer
// division). The v0.40 quotientFn's exact stack (lines 1696–1700) with the name swapped —
// inline 2-arg arity (`quotient/remainder expects 2 arguments, got <n>` — the L1697
// template-literal form, name-applied) + checkNumbers('quotient/remainder', args) (the
// shipped name-parameterized helper the quotientFn L1698 calls) + returns
// new Values([quotientFn(args), remainderFn(args)]) — COMPOSING the shipped v0.40 pair so
// q and r are byte-identical to (quotient a b) / (remainder a b); the shipped consts
// (lines 1696–1700, 1705–1709) stay byte-identical — this version composes them, it does
// not change them. No zero-divisor check (the shipped pair has none — integerdiv.test.js
// line 18 pins (quotient 1 0) → Infinity).
const quotientRemainderFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `quotient/remainder expects 2 arguments, got ${args.length}`); // the quotientFn L1697 inline template-literal arity, name-applied
  checkNumbers('quotient/remainder', args); // the L126 helper — renders via renderArg (L125): strings QUOTED (JSON.stringify), every other value via format
  return new Values([quotientFn(args), remainderFn(args)]); // composes the shipped pair — q = Math.trunc(a/b), r = a % b, byte-identical to the v0.40 entries
};

// v0.74 — date->string (Racket's date->string — the v0.68 Date class's missing formatter).
// The v0.68 dateYearFn gate (L3384), name-applied, over the v0.45 formatFn scan shape
// (L1901–1918) restricted to the six date directives + ~~; the default format reproduces
// the ast.js L164 Date branch's inner text exactly (Corrections rows 1–3 apply to this const).
const dateToStringFn = (args) => {
  if (args.length < 1 || args.length > 2) throw new SxprError('builtin', `date->string expects 1 or 2 arguments, got ${args.length}`); // the brief's fixed 1-or-2 form (Documentation note) — arity checked FIRST (the shipped gate order, arity before type)
  const [v] = args; // the dateYearFn destructure (L3383), name-applied
  if (!(v instanceof Date)) throw new SxprError('builtin', `date->string expects a date, got ${format(v)}`); // the v0.68 dateYearFn gate (L3384), name-applied — strings raw (the v0.61 rule); a JS-global Date is NOT a dialect Date (§v0.68.13)
  const fmt = args.length === 2 ? args[1] : '~Y-~m-~d ~H:~M:~S'; // the default format — the six numeric directives laid out exactly as the ast.js L164 branch renders them (the #<date ...> inner text)
  if (args.length === 2) checkString('date->string', args[1]); // the v0.13 checkString helper (L106), name-applied — the formatFn L1896 format-arg check precedent (derived)
  let out = '';
  let i = 0;
  while (i < fmt.length) { // the formatFn scan shape (L1901–1918)
    const ch = fmt[i];
    if (ch !== '~') { out += ch; i += 1; continue; } // literal text copies through (the formatFn L1903 shape)
    if (i === fmt.length - 1) throw new SxprError('builtin', 'date->string: incomplete directive'); // the formatFn L1904 wording, name-applied (Corrections row 1)
    const dir = fmt[i + 1];
    if (dir === 'Y') { out += String(v.year); i += 2; } // year as-is — the L164 branch's String(v.year), NO padding
    else if (dir === 'm') { out += String(v.month).padStart(2, '0'); i += 2; } // the L164 padStart(2,'0') family — month 1 → '01'
    else if (dir === 'd') { out += String(v.day).padStart(2, '0'); i += 2; }
    else if (dir === 'H') { out += String(v.hour).padStart(2, '0'); i += 2; }
    else if (dir === 'M') { out += String(v.minute).padStart(2, '0'); i += 2; }
    else if (dir === 'S') { out += String(v.second).padStart(2, '0'); i += 2; }
    else if (dir === '~') { out += '~'; i += 2; } // literal tilde (the formatFn L1913 shape)
    else throw new SxprError('builtin', `date->string: unknown directive ~${dir}`); // the formatFn L1916 wording, name-applied — Corrections row 1 (the brief's 'unknown format directive ~q' corrected)
  }
  return out; // a plain JS string — display renders it RAW (the v0.3 contract / the v0.61 lesson)
};

// v0.74 — string->date (Racket's string->date — the parse inverse of date->string).
// The shipped 2-arg inline arity template (the regexpMatchFn L2543 form), name-applied +
// the v0.13 checkString pair (s BEFORE fmt — the stringSplitFn L458 order) + the strict
// matcher built from fmt + the shipped dateFn construction path (Corrections row 2).
const stringToDateFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `string->date expects 2 arguments, got ${args.length}`); // the shipped 2-arg inline template (the regexpMatchFn L2543 form), name-applied — 'arguments' hardcoded
  const [s, fmt] = args;
  checkString('string->date', s); // s BEFORE fmt — the v0.13 helper (L106), the stringSplitFn L458 's before sep — pinned' order; strings raw (the v0.61 rule)
  checkString('string->date', fmt); // same wording, name-applied (the string->symbol gate L3691 shape the brief names)
  let pattern = '^'; // the strict matcher — literals escaped (the regexpQuoteFn L2608 idiom), whole string anchored
  const groups = {}; // directive letter → capture-group index (a repeated letter: the LAST occurrence fills the field — documented)
  let gi = 0;
  let i = 0;
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch !== '~') { pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); i += 1; continue; } // literal — the regexpQuoteFn escape idiom (L2608), name-applied
    if (i === fmt.length - 1) throw new SxprError('builtin', 'string->date: incomplete directive'); // the formatFn L1904 wording, name-applied (Corrections row 1)
    const dir = fmt[i + 1];
    if (dir === '~') { pattern += '~'; i += 2; continue; } // literal tilde — not a regex metachar, no escape needed
    if (dir === 'Y') { pattern += '(\\d{4})'; groups.Y = ++gi; i += 2; continue; } // ~Y — 4-digit (the brief's fixed width)
    if (dir === 'm' || dir === 'd' || dir === 'H' || dir === 'M' || dir === 'S') { pattern += '(\\d{2})'; groups[dir] = ++gi; i += 2; continue; } // ~m/~d/~H/~M/~S — 2-digit
    throw new SxprError('builtin', `string->date: unknown directive ~${dir}`); // the formatFn L1916 wording, name-applied (Corrections row 1)
  }
  pattern += '$';
  const m = new RegExp(pattern).exec(s);
  if (m === null) throw new SxprError('builtin', `string->date: string ${format(s)} does not match format ${format(fmt)}`); // the brief's fixed wording; both embedded strings RAW via format (the v0.61 rule)
  const num = (letter) => (groups[letter] === undefined ? 0 : Number(m[groups[letter]])); // a directive absent from fmt → field 0 (Racket's string->date fills unspecified fields with 0 — the documented match)
  const year = num('Y'), month = num('m'), day = num('d'), hour = num('H'), minute = num('M'), second = num('S');
  const utc = globalThis.Date.UTC(year, month - 1, day); // the v0.68 globalThis pattern — the module-scope Date binding is the ast.js class, so the JS Date is reached via globalThis
  const weekDay = new globalThis.Date(utc).getUTCDay();
  const yearDay = Math.floor((utc - globalThis.Date.UTC(year, 0, 1)) / 86400000) + 1;
  return dateFn([year, month, day, hour, minute, second, weekDay, yearDay, 0]); // the shipped dateFn construction path (Corrections row 2) — its 9-arg arity + per-arg checkNumberB loop + nine-field constructor all run; zoneOffset 0 (the string carries no zone — Racket fills the current zone, documented divergence)
};

// v0.75 — make-parameter (Racket's make-parameter — the parameter constructor).
// The v0.50 boxFn inline 'builtin' arity shape (L2113), name-swapped + new Parameter(args[0]).
const makeParameterFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `make-parameter expects 1 argument, got ${args.length}`);
  return new Parameter(args[0]);
};

// v0.75 — parameter? (Racket's parameter? — true iff v is a Parameter). The v0.69
// exnQFn factory shape (predicateQ('exn?', (v) => v instanceof Exn), L3481), name-applied.
const parameterQFn = predicateQ('parameter?', (v) => v instanceof Parameter);

// v0.76 — open-input-string (Racket's open-input-string — a string as an input port).
// The v0.50 boxFn inline 'builtin' arity shape (L2113), name-applied + checkString
// (L106) + new InputPort(args[0]) (the ast.js §v0.76.1 class).
const openInputStringFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `open-input-string expects 1 argument, got ${args.length}`);
  checkString('open-input-string', args[0]);
  return new InputPort(args[0]);
};

// v0.76 — read-line (Racket's read-line). Inline 1-arg arity + the instanceof
// InputPort gate (the unboxFn L2129 gate shape, name-applied); returns the chars up
// to the next line terminator — a \r\n pair consumed as ONE terminator (Racket's
// rule), else a lone \n or \r; EOF at end-of-input; empty final line → ''.
const readLineFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `read-line expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError('builtin', `read-line expects a port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError('builtin', 'read-line: port is closed'); // v0.78
  const port = args[0];
  if (port.position >= port.content.length) return EOF; // end-of-input → the Eof singleton
  const line = /^[^\n\r]*/.exec(port.content.slice(port.position))[0]; // chars up to the next \n or \r — may be empty
  port.position += line.length;
  if (port.position < port.content.length) { // a terminator is present — consume it whole
    port.position += port.content[port.position] === '\r' && port.content[port.position + 1] === '\n' ? 2 : 1; // \r\n is ONE terminator (Racket); else one \n or one \r
  }
  return line; // empty final line → ''
};

// v0.76 — read-string (Racket's read-string — (read-string n port)). The v0.50
// setBoxFn inline 2-arg arity shape (L2137), name-applied; the signature is
// (read-string n port) — COUNT FIRST; checkNumberB (L303) on the count BEFORE the
// port gate; count 0 → '' (even at end-of-input); count < 0 → the whole content,
// port drained (documented divergence, §v0.76.3); EOF at end-of-input; else up to
// count chars via slice (fractional counts truncate via slice), advancing the port
// by the chars read.
const readStringFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `read-string expects 2 arguments, got ${args.length}`);
  checkNumberB('read-string', args[0]); // count checked BEFORE the port — pinned
  const [count, port] = args;
  if (!(port instanceof InputPort)) throw new SxprError('builtin', `read-string expects a port, got ${format(port)}`);
  if (port.closed) throw new SxprError('builtin', 'read-string: port is closed'); // v0.78
  if (count === 0) return ''; // count 0 → '' — even at end-of-input
  if (count < 0) { const whole = port.content; port.position = port.content.length; return whole; } // count < 0 → the whole content, port drained (§v0.76.3)
  if (port.position >= port.content.length) return EOF; // end-of-input → the Eof singleton
  const s = port.content.slice(port.position, port.position + count); // up to count chars — short read at the tail
  port.position += s.length;
  return s;
};

// v0.76 — read-char (Racket's read-char). Inline 1-arg arity + the InputPort gate;
// the next char (one UTF-16 code unit — the string->list L1141 precedent) or EOF.
const readCharFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `read-char expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError('builtin', `read-char expects a port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError('builtin', 'read-char: port is closed'); // v0.78
  const port = args[0];
  if (port.position >= port.content.length) return EOF;
  const ch = port.content[port.position];
  port.position += 1;
  return ch;
};

// v0.76 — eof (Racket's eof — the Eof constructor). The v0.10 hashFn 0-arg shape
// (L205), name-applied; returns the EOF singleton (the VOID precedent).
const eofFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `eof expects 0 arguments, got ${args.length}`);
  return EOF;
};

// v0.76 — eof? (Racket's eof? — true iff v is the Eof singleton). The v0.14
// predicateQ factory (L515), name-applied — the exnQFn (L3481) form.
const eofQFn = predicateQ('eof?', (v) => v instanceof Eof);

// v0.77 — open-output-string (Racket's open-output-string — an empty string port).
// The v0.10 hashFn 0-arg shape (L205), name-applied; returns new OutputPort()
// (the ast.js §v0.77.1 class — content starts as the empty string).
const openOutputStringFn = (args) => {
  if (args.length !== 0) throw new SxprError('builtin', `open-output-string expects 0 arguments, got ${args.length}`);
  return new OutputPort();
};

// v0.77 — output-port? (Racket's output-port? — true iff v is an OutputPort). The
// v0.14 predicateQ factory (L515), name-applied — the exnQFn (L3481) / eofQFn (L3668) form.
const outputPortQFn = predicateQ('output-port?', (v) => v instanceof OutputPort);

// v0.77 — get-output-string (Racket's get-output-string — the port's accumulated
// content). Inline 1-arg arity + the instanceof OutputPort gate (the v0.76 read-line
// L3616 gate shape, name-applied); returns the content string — the port is NOT
// drained (Racket's get-output-string on a string port returns the whole content).
const getOutputStringFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `get-output-string expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof OutputPort)) throw new SxprError('builtin', `get-output-string expects a port, got ${format(args[0])}`);
  return args[0].content;
};

// v0.77 — display-to-port (Racket's display-with-a-port — the dialect names it
// display-to-port to avoid the shipped `display` entry, the v0.60 lesson applied
// preemptively). Inline 2-arg arity (the v0.76 read-string L2137 2-arg template,
// name-applied); the VALUE is never type-checked (the display precedent — display
// takes any value); the port gate on args[1] (the read-line L3616 gate shape);
// appends format(args[0]) — the shipped format, strings RAW per the v0.61 rule —
// and returns VOID (the displayln L2413 VOID-return precedent).
const displayToPortFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `display-to-port expects 2 arguments, got ${args.length}`);
  if (!(args[1] instanceof OutputPort)) throw new SxprError('builtin', `display-to-port expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError('builtin', 'display-to-port: port is closed'); // v0.78
  args[1].content += format(args[0]); // the shipped format — strings RAW (the v0.61 rule); numbers/lists render per the §3 branches
  return VOID; // the displayln VOID-return precedent (L2413) — display itself returns args[0]; the port variant returns VOID per the brief
};

// v0.77 — write-string (Racket's write-string — append a string to a port). Inline
// 2-arg arity + checkString (L106) on the string BEFORE the port gate (the v0.76
// read-string count-before-port order, name-applied) + the OutputPort gate; appends
// the RAW string (Racket's write-string writes the string's characters — NOT
// writeFn's renderArg JSON quoting, §v0.77.3); returns VOID.
const writeStringFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `write-string expects 2 arguments, got ${args.length}`);
  checkString('write-string', args[0]); // the string checked BEFORE the port — pinned
  if (!(args[1] instanceof OutputPort)) throw new SxprError('builtin', `write-string expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError('builtin', 'write-string: port is closed'); // v0.78
  args[1].content += args[0]; // the raw string — no quoting (the write-vs-display rendering split, §v0.77.3)
  return VOID;
};

// v0.77 — write-char (Racket's write-char — append one character to a port). The
// dialect has no char type — the arg is a string checked via checkString (L106),
// then an exactly-one-character gate (the v0.76 read-char single-UTF-16-code-unit
// rule, mirrored); the gate order is string → single-char → port (the read-string
// count-before-port order, name-applied); appends the character; returns VOID.
const writeCharFn = (args) => {
  if (args.length !== 2) throw new SxprError('builtin', `write-char expects 2 arguments, got ${args.length}`);
  checkString('write-char', args[0]); // the string checked FIRST — the read-string gate-order precedent
  if (args[0].length !== 1) throw new SxprError('builtin', `write-char expects a single character, got ${format(args[0])}`); // the v0.76 read-char single-code-unit rule, mirrored
  if (!(args[1] instanceof OutputPort)) throw new SxprError('builtin', `write-char expects a port, got ${format(args[1])}`);
  if (args[1].closed) throw new SxprError('builtin', 'write-char: port is closed'); // v0.78
  args[1].content += args[0];
  return VOID;
};

// v0.78 — close-input-port (Racket's close-input-port). The v0.76 read-line
// inline-arity template (L3618, name-applied) + the instanceof InputPort gate
// (the unboxFn L2131 shape — the gate noun names the class the name names:
// 'an input port', so an OutputPort arg is rejected) + the watch-close
// already-closed check (L3924 shape, name-applied) + closed = true + VOID (the
// v0.47 singleton).
const closeInputPortFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `close-input-port expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof InputPort)) throw new SxprError('builtin', `close-input-port expects an input port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError('builtin', 'close-input-port: port is already closed');
  args[0].closed = true;
  return VOID;
};

// v0.78 — close-output-port (Racket's close-output-port). The closeInputPortFn
// shape, class-swapped: the instanceof OutputPort gate ('an output port' — an
// InputPort arg is rejected) + the double-close check + closed = true + VOID.
const closeOutputPortFn = (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `close-output-port expects 1 argument, got ${args.length}`);
  if (!(args[0] instanceof OutputPort)) throw new SxprError('builtin', `close-output-port expects an output port, got ${format(args[0])}`);
  if (args[0].closed) throw new SxprError('builtin', 'close-output-port: port is already closed');
  args[0].closed = true;
  return VOID;
};

// v0.78 — port? (Racket's port?). The v0.69 predicateQ factory (L515),
// name-applied — the first predicate spanning two value classes (every prior
// predicateQ call tests exactly one class); the format() branches stay
// separate — port? unifies the question, not the rendering.
const portQFn = predicateQ('port?', (v) => v instanceof InputPort || v instanceof OutputPort);

// BUILTIN_TABLE entries: hash: hashFn, 'hash-set!': hashSetFn, 'hash-ref': hashRefFn,
// 'hash-has?': hashHasFn, 'hash-size': hashSizeFn, 'hash->list': hashToListFn

export const BUILTIN_TABLE = {
  '+': (args) => fold('+', args),
  '-': (args) => fold('-', args),
  '*': (args) => fold('*', args),
  '/': (args) => fold('/', args),
  '=': (args) => compare('=', args),
  '<': (args) => compare('<', args),
  '>': (args) => compare('>', args),
  '<=': (args) => compare('<=', args),
  '>=': (args) => compare('>=', args),
  not: listOp('not', (v) => v === false),
  cons: consFn,
  car: carFn,
  cdr: cdrFn,
  list: (args) => [...args],
  'null?': listOp('null?', (v) => Array.isArray(v) && v.length === 0),
  display: (args) => {
    checkArity('display', args, 1);
    write(format(args[0]) + '\n');
    return args[0];
  },
  str: listOp('str', (v) => format(v)),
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
  'str-upcase': (args) => {
    strArity('str-upcase', args, 1);
    checkString('str-upcase', args[0]);
    return args[0].toUpperCase();
  },
  'str-downcase': (args) => {
    strArity('str-downcase', args, 1);
    checkString('str-downcase', args[0]);
    return args[0].toLowerCase();
  },
  length: (args) => {
    listArity('length', args, 1);
    checkListArg('length', '', args[0]);
    return args[0].length;
  },
  'list-ref': (args) => {
    listArity('list-ref', args, 2);
    checkListArg('list-ref', 'first', args[0]);
    const [list, i] = args;
    if (typeof i !== 'number') throw new SxprError('builtin', `list-ref expects a number as its second argument, got ${format(i)}`);
    const n = list.length;
    if (!Number.isInteger(i) || i < 0 || i >= n) {
      throw new SxprError('builtin', `list-ref: index ${format(i)} out of range for list of length ${n}`);
    }
    return list[i];
  },
  reverse: (args) => {
    listArity('reverse', args, 1);
    checkListArg('reverse', '', args[0]);
    return args[0].slice().reverse();
  },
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
    return args[1].filter((x) => apply(args[0], [x]) !== false);
  },
  fold: (args) => {
    listArity('fold', args, 3);
    checkFunction('fold', args[0]);
    checkListArg('fold', 'third', args[2]);
    let acc = args[1];
    for (const x of args[2]) {
      acc = apply(args[0], [x, acc]);
    }
    return acc;
  },
  min: (args) => { if (args.length === 0) throw new SxprError('builtin', 'min expects at least 1 argument, got 0'); checkNumbers('min', args); return Math.min(...args); },
  max: (args) => { if (args.length === 0) throw new SxprError('builtin', 'max expects at least 1 argument, got 0'); checkNumbers('max', args); return Math.max(...args); },
  mod: (args) => { if (args.length !== 2) throw new SxprError('builtin', `mod expects 2 arguments, got ${args.length}`); checkNumbers('mod', args); return args[0] % args[1]; },
  abs: (args) => { if (args.length !== 1) throw new SxprError('builtin', `abs expects 1 argument, got ${args.length}`); checkNumbers('abs', args); return Math.abs(args[0]); },
  'read-file': (args) => { if (args.length !== 1) throw new SxprError('builtin', `read-file expects 1 argument, got ${args.length}`); const [p] = args; if (typeof p !== 'string') throw new SxprError('builtin', `read-file expects a string as its first argument, got ${renderArg(p)}`); try { return readFileSync(p, 'utf8'); } catch (err) { if (err.code === 'ENOENT') throw new SxprError('builtin', `read-file: no such file: ${p}`); throw new SxprError('builtin', `read-file: ${err.message}`); } },
  'write-file': (args) => { if (args.length !== 2) throw new SxprError('builtin', `write-file expects 2 arguments, got ${args.length}`); const [p, c] = args; if (typeof p !== 'string') throw new SxprError('builtin', `write-file expects a string as its first argument, got ${renderArg(p)}`); if (typeof c !== 'string') throw new SxprError('builtin', `write-file expects a string as its second argument, got ${renderArg(c)}`); try { writeFileSync(p, c, 'utf8'); } catch (err) { throw new SxprError('builtin', `write-file: ${err.message}`); } return c; },
  'file-exists?': (args) => { if (args.length !== 1) throw new SxprError('builtin', `file-exists? expects 1 argument, got ${args.length}`); const [p] = args; if (typeof p !== 'string') throw new SxprError('builtin', `file-exists? expects a string as its first argument, got ${renderArg(p)}`); return existsSync(p); },
  'parse-int': (args) => {
    if (args.length !== 1) throw new SxprError('builtin', `parse-int expects 1 argument, got ${args.length}`);
    const [s] = args;
    if (typeof s !== 'string') throw new SxprError('builtin', `parse-int expects a string, got ${format(s)}`);
    if (!/^[+-]?\d+$/.test(s)) throw new SxprError('builtin', `parse-int: invalid integer: ${s}`);
    const n = Number(s);
    return n === 0 ? 0 : n; // normalize -0 → +0 (SPEC §v0.4.5 table pins "-0" → 0; Number("-0") is -0)
  },
  sort: (args) => {
    if (args.length !== 2) throw new SxprError('builtin', `sort expects 2 arguments, got ${args.length}`);
    const [lst, cmp] = args;
    if (!Array.isArray(lst)) throw new SxprError('builtin', `sort expects a list, got ${format(lst)}`);
    if (!(typeof cmp === 'function' || cmp instanceof Closure)) throw new SxprError('builtin', `sort expects a comparator function, got ${format(cmp)}`);
    return stableMergeSort(lst, (a, b) => apply(cmp, [a, b]) !== false);
  },
  error: (args) => {
    if (args.length !== 1) throw new SxprError('builtin', `error expects 1 argument, got ${args.length}`);
    const [msg] = args;
    if (typeof msg !== 'string') throw new SxprError('builtin', `error expects a string, got ${format(msg)}`);
    throw new SxprError('user', msg, new Exn(msg));
  },
  assoc: (args) => { if (args.length !== 2) throw new SxprError('builtin', `assoc expects 2 arguments, got ${args.length}`); const [key, alist] = args; if (!Array.isArray(alist)) throw new SxprError('builtin', `assoc expects a list, got ${format(alist)}`); for (const el of alist) { if (!Array.isArray(el)) continue; if (deepEqual(key, el[0])) return el; } return false; },
  'string=?': strCompare('string=?', (a, b) => a === b),
  'string<?': strCompare('string<?', (a, b) => a < b),
  'string>?': strCompare('string>?', (a, b) => a > b),
  'string<=?': strCompare('string<=?', (a, b) => a <= b),
  'string>=?': strCompare('string>=?', (a, b) => a >= b),
  gensym: (args) => {
    if (args.length > 1) throw new SxprError('builtin', `gensym expects at most 1 argument, got ${args.length}`);
    const prefix = args.length === 1 ? args[0] : 'g';
    if (typeof prefix !== 'string') throw new SxprError('builtin', `gensym expects a string prefix, got ${format(prefix)}`);
    gensymCounter++;
    return new Sym(`${prefix}${gensymCounter}`);
  },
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
  'watch-dir': (args) => { if (args.length !== 1) throw new SxprError('builtin', `watch-dir expects 1 argument, got ${args.length}`); const [p] = args; if (typeof p !== 'string') throw new SxprError('builtin', `watch-dir expects a string, got ${format(p)}`); if (!existsSync(p)) throw new SxprError('builtin', `watch-dir: no such directory: ${p}`); const watcher = new Watcher(p, null); watcher.handle = watch(p, { persistent: false }, (eventType) => { if (!watcher.closed) watcher.events.push(eventType); }); return watcher; },
  'watch-events': (args) => { if (args.length !== 1) throw new SxprError('builtin', `watch-events expects 1 argument, got ${args.length}`); const [w] = args; if (!(w instanceof Watcher)) throw new SxprError('builtin', `watch-events expects a watcher, got ${format(w)}`); if (w.closed) throw new SxprError('builtin', 'watch-events: watcher is closed'); const events = w.events.slice(); w.events.length = 0; return events; },
  'watch-close': (args) => { if (args.length !== 1) throw new SxprError('builtin', `watch-close expects 1 argument, got ${args.length}`); const [w] = args; if (!(w instanceof Watcher)) throw new SxprError('builtin', `watch-close expects a watcher, got ${format(w)}`); if (w.closed) throw new SxprError('builtin', 'watch-close: watcher is already closed'); w.handle.close(); w.closed = true; return w; },
  'heap-dump': (args) => { if (args.length !== 0) throw new SxprError('builtin', `heap-dump expects 0 arguments, got ${args.length}`); return [...installedEnv.bindings.keys()].sort().map((name) => [new Sym(name), typeName(installedEnv.bindings.get(name))]); },
  'mem-usage': (args) => { if (args.length !== 0) throw new SxprError('builtin', `mem-usage expects 0 arguments, got ${args.length}`); return process.memoryUsage().heapUsed; },
  hash: hashFn,
  'hash-set!': hashSetFn,
  'hash-ref': hashRefFn,
  'hash-has?': hashHasFn,
  'hash-size': hashSizeFn,
  'hash->list': hashToListFn,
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
  'equal?': equalFn,
  vector: vectorFn,
  'vector-ref': vectorRefFn,
  'vector-set!': vectorSetFn,
  'vector-length': vectorLengthFn,
  'vector->list': vectorToListFn,
  'list->vector': listToVectorFn,
  'vector?': vectorQFn,
  'handler-push!': handlerPushFn,
  'handler-pop!': handlerPopFn,
  'handler-count': handlerCountFn,
  floor: floorFn,
  ceil: ceilFn,
  round: roundFn,
  sqrt: sqrtFn,
  expt: exptFn,
  'even?': evenFn,
  'odd?': oddFn,
  'zero?': zeroFn,
  'positive?': positiveFn,
  'negative?': negativeFn,
  append: appendFn,
  take: takeFn,
  drop: dropFn,
  range: rangeFn,
  zip: zipFn,
  'member?': memberQFn,
  last: lastFn,
  'type-of': typeOfFn,
  'string-reverse': stringReverseFn,
  'string-trim': stringTrimFn,
  'string-split': stringSplitFn,
  'string-join': stringJoinFn,
  'string-indexof': stringIndexofFn,
  'string-replace': stringReplaceFn,
  'symbol->string': symbolToStringFn,
  'string->number': stringToNumberFn,
  'number?': numberQFn,
  'string?': stringQFn,
  'boolean?': booleanQFn,
  'symbol?': symbolQFn,
  'list?': listQFn,
  'closure?': closureQFn,
  'macro?': macroQFn,
  'hash?': hashQFn,
  'fiber?': fiberQFn,
  'watcher?': watcherQFn,
  'procedure?': procedureQFn,
  'exists?': existsFn,
  'all?': allFn,
  'find': findFn,
  'count': countFn,
  'to-json': toJsonFn,
  'from-json': fromJsonFn,
  'list-set!': listSetFn,
  'list-copy': listCopyFn,
  'hash-keys': hashKeysFn,
  'hash-values': hashValuesFn,
  'hash-remove!': hashRemoveFn,
  'hash-update!': hashUpdateFn,
  'hash-clear!': hashClearFn,
  'hash-copy': hashCopyFn,
  'eq?': eqFn,
  member: memberFn,
  assq: assqFn,
  identity: identityFn,
  compose: composeFn,
  const: constFn,
  'sort-by': sortByFn,
  'group-by': groupByFn,
  'deep-copy': deepCopyFn,
  'curry': curryFn,
  'string-upcase': stringUpcaseFn,
  'string-downcase': stringDowncaseFn,
  'apply': applyFn,
  'gcd': gcdFn,
  'lcm': lcmFn,
  'remove': removeFn,
  'dedupe': dedupeFn,
  'vector-copy': vectorCopyFn,
  'vector-fill!': vectorFillFn,
  'flatten': flattenFn,
  'partition': partitionFn,
  'replicate': replicateFn,
  'str-repeat': strRepeatFn,
  'number->hex': numberHexFn,
  'hex->number': hexNumberFn,
  'number->binary': numberBinaryFn,
  'binary->number': binaryNumberFn,
  'number->octal': numberOctalFn,
  'octal->number': octalNumberFn,
  'pair?': pairQFn,
  'butlast': butlastFn,
  'string-pad': stringPadFn,
  'take-right': takeRightFn,
  'drop-right': dropRightFn,
  'string-lastindexof': stringLastindexofFn,
  'string-starts-with?': stringStartsWithFn,
  'string-ends-with?': stringEndsWithFn,
  truncate: truncateFn,
  'string->list': stringToListFn,
  'list->string': listToStringFn,
  'string-empty?': stringEmptyQFn,
  'list-tail': listTailFn,
  'vector-empty?': vectorEmptyQFn,
  'hash-empty?': hashEmptyQFn,
  'take-while': takeWhileFn,
  'drop-while': dropWhileFn,
  'string-count': stringCountFn,
  'union': unionFn,
  'intersection': intersectionFn,
  'difference': differenceFn,
  'memq': memqFn,
  'list-index': listIndexFn,
  'vector-index': vectorIndexFn,
  'string-contains?': stringContainsQFn,
  'vector-map': vectorMapFn,
  'vector-for-each': vectorForEachFn,
  'vector-append': vectorAppendFn,
  'hash-map': hashMapFn,
  'hash-for-each': hashForEachFn,
  'vector-count': vectorCountFn,
  'vector-member': vectorMemberFn,
  'subset?': subsetQFn,
  'foldr': foldrFn,
  'append-map': appendMapFn,
  'filter-map': filterMapFn,
  'string-append': stringAppendFn,
  'string-ref': stringRefFn,
  'string-length': stringLengthFn,
  'assv': assvFn,
  'string-copy': stringCopyFn,
  'substring': substringFn,
  'symbol=?': symbolEqQFn,
  'boolean=?': booleanEqQFn,
  'quotient': quotientFn,
  'remainder': remainderFn,
  'modulo': moduloFn,
  'cadr': cadrFn,
  'cddr': cddrFn,
  'caddr': caddrFn,
  'memp': mempFn,
  'assp': asspFn,
  'add1': add1Fn,
  'sub1': sub1Fn,
  'string-titlecase': stringTitlecaseFn,
  'caar': caarFn,
  'cdar': cdarFn,
  'cadddr': cadddrFn,
  'cdddr': cdddrFn,
  'format': formatFn,
  'first': firstFn,
  'second': secondFn,
  'third': thirdFn,
  'fourth': fourthFn,
  'fifth': fifthFn,
  'cddddr': cddddrFn,
  'void': voidFn,
  'void?': voidQFn,
  'make-string': makeStringFn,
  'string-foldcase': stringFoldcaseFn,
  'eqv?': eqvQFn,
  'exact': exactFn,
  'inexact': inexactFn,
  'write': writeFn,
  'print': printFn,
  'newline': newlineFn,
  'box': boxFn,
  'box-immutable': boxImmutableFn,
  'unbox': unboxFn,
  'set-box!': setBoxFn,
  'box?': boxQFn,
  'andmap': andmapFn,
  'ormap': ormapFn,
  'foldl': foldlFn,
  'compose1': compose1Fn,
  'exact->inexact': exactToInexactFn,
  'inexact->exact': inexactToExactFn,
  'exact-round': exactRoundFn,
  'exact-truncate': exactTruncateFn,
  'exact-floor': exactFloorFn,
  'exact-ceiling': exactCeilingFn,
  'negate': negateFn,
  'square': squareFn,
  'real?': realQFn,
  'rational?': rationalQFn,
  'nan?': nanQFn,
  'infinite?': infiniteQFn,
  'finite?': finiteQFn,
  'remv': remvFn,
  'remq': remqFn,
  'numerator': numeratorFn,
  'denominator': denominatorFn,
  'make-list': makeListFn,
  'make-vector': makeVectorFn,
  'displayln': displaylnFn,
  'writeln': writelnFn,
  'printf': printfFn,
  'complex?': complexQFn,
  'integer?': integerQFn,
  'exact-integer?': exactIntegerQFn,
  'exact-nonnegative-integer?': exactNonNegIntQFn,
  'bit-and': bitAndFn,
  'bit-or': bitOrFn,
  'bit-xor': bitXorFn,
  'bit-not': bitNotFn,
  'arithmetic-shift': arithmeticShiftFn,
  'regexp-match': regexpMatchFn,
  'regexp-replace': regexpReplaceFn,
  'regexp-split': regexpSplitFn,
  'regexp-quote': regexpQuoteFn,
  'list*': listStarFn,
  'append*': appendStarFn,
  'make-hash': makeHashFn,
  'getenv': getEnvFn,
  'random': randomFn,
  'current-inexact-milliseconds': currentInexactMillisecondsFn,
  'file-size': fileSizeFn,
  'hash-set*!': hashSetStarFn,
  'bytes?': bytesQFn,
  'make-bytes': makeBytesFn,
  'bytes-ref': bytesRefFn,
  'bytes-set!': bytesSetFn,
  'bytes-length': bytesLengthFn,
  'bytes-copy': bytesCopyFn,
  'bytes=?': bytesEqualFn,
  'string->bytes': stringToBytesFn,
  'bytes->string': bytesToStringFn,
  'bytes-append': bytesAppendFn,
  'cube': cubeFn,
  'memv': memvFn,
  'remv*': remvStarFn,
  'remq*': remqStarFn,
  'remove*': removeStarFn,
  'box-cas!': boxCasFn,
  'current-seconds': currentSecondsFn,
  'current-inexact-monotonic-milliseconds': currentInexactMonotonicMillisecondsFn,
  'bytes<?': bytesLessFn,
  'sin': sinFn,
  'cos': cosFn,
  'tan': tanFn,
  'asin': asinFn,
  'acos': acosFn,
  'atan': atanFn,
  'log': logFn,
  'exp': expFn,
  'log2': log2Fn,
  'log10': log10Fn,
  'sinh': sinhFn,
  'cosh': coshFn,
  'tanh': tanhFn,
  'cbrt': cbrtFn,
  'hypot': hypotFn,
  'delay': delayFn,
  'force': forceFn,
  'promise?': promiseQFn,
  'exact?': exactQFn,
  'inexact?': inexactQFn,
  'integer-sqrt': integerSqrtFn,
  'keyword?': keywordQFn,
  'keyword->string': keywordToStringFn,
  'string->keyword': stringToKeywordFn,
  'stream': streamFn,
  'stream-null': streamNullFn,
  'stream-null?': streamNullQFn,
  'stream-cons': streamConsFn,
  'stream-car': streamCarFn,
  'stream-cdr': streamCdrFn,
  'stream-ref': streamRefFn,
  'stream->list': streamToListFn,
  'stream-length': streamLengthFn,
  'stream-take': streamTakeFn,
  'stream-drop': streamDropFn,
  'stream-map': streamMapFn,
  'stream-filter': streamFilterFn,
  'stream-append': streamAppendFn,
  'stream-reverse': streamReverseFn,
  'date': dateFn,
  'date?': dateQFn,
  'date-year': dateYearFn,
  'date-month': dateMonthFn,
  'date-day': dateDayFn,
  'date-hour': dateHourFn,
  'date-minute': dateMinuteFn,
  'date-second': dateSecondFn,
  'date-week-day': dateWeekDayFn,
  'date-year-day': dateYearDayFn,
  'date-zone-offset': dateZoneOffsetFn,
  'exn': exnFn,
  'exn?': exnQFn,
  'exn-message': exnMessageFn,
  'raise': raiseFn,
  'values': valuesFn,
  'quotient/remainder': quotientRemainderFn,
  'date->string': dateToStringFn,
  'string->date': stringToDateFn,
  'make-parameter': makeParameterFn,
  'parameter?': parameterQFn,
  'open-input-string': openInputStringFn,
  'read-line': readLineFn,
  'read-string': readStringFn,
  'read-char': readCharFn,
  'eof': eofFn,
  'eof?': eofQFn,
  'open-output-string': openOutputStringFn,
  'output-port?': outputPortQFn,
  'get-output-string': getOutputStringFn,
  'display-to-port': displayToPortFn,
  'write-string': writeStringFn,
  'write-char': writeCharFn,
  'close-input-port': closeInputPortFn,
  'close-output-port': closeOutputPortFn,
  'port?': portQFn,
};

export function installGlobals(opts = {}) {
  write = opts.write ?? ((s) => process.stdout.write(s));
  const env = new Environment(null);
  installedEnv = env;
  for (const [name, fn] of Object.entries(BUILTIN_TABLE)) {
    env.define(name, fn);
  }
  return env;
}
