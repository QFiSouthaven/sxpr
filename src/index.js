import { SxprError } from './errors.js';
import { Sym, Closure, Box, Void, VOID, format } from './ast.js';
import { TOKEN, tokenize } from './lexer.js';
import { parseAll, parse } from './parser.js';
import { Environment } from './env.js';
import { installGlobals } from './builtins.js';
import { evaluate, evalProgram } from './eval.js';

export {
  SxprError,
  Sym,
  Closure,
  Box,
  Void,
  VOID,
  format,
  TOKEN,
  tokenize,
  parseAll,
  parse,
  Environment,
  installGlobals,
  evaluate,
  evalProgram,
};

export function runSource(source, opts = {}) {
  const forms = parseAll(tokenize(source));
  return evalProgram(forms, installGlobals(opts));
}
