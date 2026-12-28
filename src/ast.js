/**
 * @typedef {number | string | boolean | Sym | Value[] | Closure | Macro | Fiber | Watcher | HashMap | Vector} Value
 */

export class Sym {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
  }
}

export class Closure {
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
}

export class Macro {
  /** @param {string} name @param {string[]} params @param {Value[]} body @param {Environment} env */
  constructor(name, params, body, env) {
    this.name = name;
    this.params = params;
    this.body = body;
    this.env = env;
  }
}

export class Fiber {
  /** @param {Value[]} forms @param {Environment} env @param {Generator} gen */
  constructor(forms, env, gen) {
    this.forms = forms;
    this.env = env;
    this.gen = gen;
    this.state = 'new';
  }
}

export class Watcher {
  /** @param {string} path @param {import('node:fs').FSWatcher} handle */
  constructor(path, handle) {
    this.path = path;
    this.handle = handle;
    this.closed = false;
    this.events = [];
  }
}

export class HashMap {
  /** @param {Map<string, [Value, Value]>} map */
  constructor(map = new Map()) {
    this.map = map;
  }
}

export class Vector {
  /** @param {Value[]} items */
  constructor(items) {
    this.items = items;
  }
}

export class Box {
  /** @param {Value} value @param {boolean} mutable */
  constructor(value, mutable = true) {
    this.value = value;
    this.mutable = mutable;
  }
}

export class Bytes {
  /** @param {Uint8Array} data */
  constructor(data) {
    this.data = data;
  }
}

export class Promise {
  /** @param {Closure|Function} thunk */
  constructor(thunk) {
    this.thunk = thunk;
    this.forced = false;
    this.value = VOID;
  }
}

export class Keyword {
  /** @param {string} name */
  constructor(name) {
    this.name = name;
  }
}

export class Stream {
  /** @param {Value[]} items */
  constructor(items) {
    this.items = items;
  }
}

export class Date {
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
}

export class Exn {
  /** @param {string} message */
  constructor(message) {
    this.message = message;
  }
}

export class Values {
  /** @param {Value[]} values */
  constructor(values) {
    this.values = values;
  }
}

export class Struct {
  /** @param {string} name @param {Value[]} fields */
  constructor(name, fields) {
    this.name = name;     // the type name string — the dispatch tag every generated procedure checks
    this.fields = fields; // the array of member values — the Values class's array field, paired with a name
  }
}

export class Parameter {
  /** @param {Value} value */
  constructor(value) {
    this.value = value; // the current value — the Box class's `value` field (L70–75) single-field shape; Racket's parameter cell
  }
}

export class InputPort { constructor(content) { this.content = content; this.position = 0; this.closed = false; } }

export class Eof {}
export const EOF = new Eof();

export class OutputPort { constructor() { this.content = ''; this.closed = false; } }

export class Void {}
export const VOID = new Void();

export function format(v) {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? '#t' : '#f';
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return `(${v.map(format).join(' ')})`;
  if (v instanceof Closure) return `#<closure (${v.params.join(' ')})>`;
  if (v instanceof Macro) return `#<macro ${v.name}>`;
  if (v instanceof Fiber) return `#<fiber ${v.state}>`;
  if (v instanceof Watcher) return `#<watcher ${v.path}>`;
  if (v instanceof HashMap) return `#<hashmap ${v.map.size}>`;
  if (v instanceof Vector) return `#(${v.items.map(format).join(' ')})`;
  if (v instanceof Box) return v.mutable ? `#<box ${format(v.value)}>` : `#<box-immutable ${format(v.value)}>`;
  if (v instanceof Bytes) return `#u(${v.data.join(' ')})`;
  if (v instanceof Promise) return '#<promise>'; // Racket's rendering — the forced value is NOT shown (unlike the Box branch `#<box 5>`); unforced and forced render identically
  if (v instanceof Keyword) return '#:' + v.name; // Racket's rendering — a keyword renders as its literal text (e.g. #:foo); unlike the Box branch `#<box 5>` the content IS the rendering
  if (v instanceof Stream) return v.items.length === 0 ? '#<stream>' : '#<stream ' + v.items.map(format).join(' ') + '>'; // Racket's rendering — (stream 1 2 3) prints as #<stream 1 2 3>; the empty stream renders #<stream> — the ternary shape of the Box branch
  if (v instanceof Date) return '#<date ' + String(v.year) + '-' + String(v.month).padStart(2, '0') + '-' + String(v.day).padStart(2, '0') + ' ' + String(v.hour).padStart(2, '0') + ':' + String(v.minute).padStart(2, '0') + ':' + String(v.second).padStart(2, '0') + '>'; // v0.68 — year renders as-is; month/day/hour/minute/second zero-pad to two digits; weekDay/yearDay/zoneOffset stored but NOT rendered
  if (v instanceof Exn) return '#<exn ' + format(v.message) + '>'; // v0.69 — the brief's pinned '#<exn ' + format(this.message) + '>' (this.message = the instance's message field — v.message in format's scope); the Box branch's raw-content rendering (`#<box hi>` via `format(v.value)`) applied to the message — strings render RAW (the v0.61 rule), so the message content IS the rendering between the brackets
  if (v instanceof Values) return v.values.length === 0 ? '#<values>' : '#<values ' + v.values.map(format).join(' ') + '>'; // v0.70 — the Stream branch's ternary shape name-applied: empty → '#<values>'; else '#<values ' + members joined by spaces + '>' — members rendered via format (strings RAW — the v0.61 rule)
  if (v instanceof Struct) return v.fields.length === 0 ? '#<' + v.name + '>' : '#<' + v.name + ' ' + v.fields.map(format).join(' ') + '>'; // v0.72 — the Stream/Values branches' ternary shape name-applied: fieldless → '#<point>'; else '#<point ' + fields joined by spaces + '>' — fields rendered via format (strings RAW — the v0.61 rule)
  if (v instanceof Parameter) return '#<parameter ' + format(v.value) + '>'; // v0.75 — the Box branch's raw-content rendering (`#<box 5>` via `format(v.value)`) applied to the parameter's current value (strings RAW — the v0.61 rule)
  if (v instanceof InputPort) return '#<input-port ' + format(v.position) + ' ' + format(v.content.length) + '>';
  if (v instanceof Eof) return '#<eof>';
  if (v instanceof OutputPort) return '#<output-port ' + format(v.content.length) + '>';
  if (v instanceof Void) return '#<void>';
  if (typeof v === 'function') return '#<builtin>';
  return String(v);
}
