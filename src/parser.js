import { SxprError } from './errors.js';
import { Sym } from './ast.js';

/**
 * Reads exactly one form at tokens[pos]; returns [value, indexAfterForm].
 * Mapping per SPEC §2: lparen → Value[] array, num → number, str → string,
 * sym '#t' → true, '#f' → false, any other sym → new Sym(name).
 */
export function parse(tokens, pos) {
  if (pos >= tokens.length) {
    throw new SxprError('parse', 'unexpected end of input');
  }
  const tok = tokens[pos];
  if (tok.type === 'rparen') {
    throw new SxprError('parse', 'unexpected )', { line: tok.line, col: tok.col });
  }
  if (tok.type === 'lparen') {
    const list = [];
    let i = pos + 1;
    while (i < tokens.length && tokens[i].type !== 'rparen') {
      const [value, next] = parse(tokens, i);
      list.push(value);
      i = next;
    }
    if (i >= tokens.length) {
      throw new SxprError('parse', 'unbalanced parentheses', { line: tok.line, col: tok.col });
    }
    return [list, i + 1];
  }
  if (tok.type === 'backtick') {
    const [datum, next] = parse(tokens, pos + 1);
    return [[new Sym('quasiquote'), datum], next];
  }
  if (tok.type === 'comma') {
    const [expr, next] = parse(tokens, pos + 1);
    return [[new Sym('unquote'), expr], next];
  }
  if (tok.type === 'num' || tok.type === 'str') {
    return [tok.value, pos + 1];
  }
  // sym
  if (tok.value === '#t') {
    return [true, pos + 1];
  }
  if (tok.value === '#f') {
    return [false, pos + 1];
  }
  return [new Sym(tok.value), pos + 1];
}

/** One value per top-level form; parseAll([]) → []. */
export function parseAll(tokens) {
  const forms = [];
  let pos = 0;
  while (pos < tokens.length) {
    const [value, next] = parse(tokens, pos);
    forms.push(value);
    pos = next;
  }
  return forms;
}
