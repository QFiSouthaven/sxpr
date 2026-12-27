import { Exn } from './ast.js';
export class SxprError extends Error {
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
    this.name = 'SxprError';
    this.phase = phase;
    this.line = line;
    this.col = col;
    this.value = opts instanceof Exn ? opts : (opts.value ?? undefined);
  }
}
