/**
 * @typedef {number | string | boolean | Sym | Value[] | Closure | Macro} Value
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

export function format(v) {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? '#t' : '#f';
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return `(${v.map(format).join(' ')})`;
  if (v instanceof Closure) return `#<closure (${v.params.join(' ')})>`;
  if (v instanceof Macro) return `#<macro ${v.name}>`;
  if (typeof v === 'function') return '#<builtin>';
  return String(v);
}
