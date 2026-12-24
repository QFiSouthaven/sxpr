import { SxprError } from './errors.js';

export const TOKEN = { LPAREN: 'lparen', RPAREN: 'rparen', NUM: 'num', STR: 'str', SYM: 'sym', BACKTICK: 'backtick', COMMA: 'comma' };

export function tokenize(src) {
  const tokens = [];
  let pos = 0;
  let line = 1;
  let col = 1;

  while (pos < src.length) {
    const char = src[pos];

    if (/\s/.test(char)) {
      if (char === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      pos++;
      continue;
    }

    if (char === ';') {
      pos++;
      while (pos < src.length && src[pos] !== '\n') pos++;
      continue;
    }

    if (char === '(') {
      tokens.push({ type: TOKEN.LPAREN, value: '(', line, col });
      pos++; col++;
      continue;
    }

    if (char === ')') {
      tokens.push({ type: TOKEN.RPAREN, value: ')', line, col });
      pos++; col++;
      continue;
    }

    if (char === '`') {
      tokens.push({ type: TOKEN.BACKTICK, value: '`', line, col });
      pos++; col++;
      continue;
    }

    if (char === ',') {
      tokens.push({ type: TOKEN.COMMA, value: ',', line, col });
      pos++; col++;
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
      pos++; col++;
      let str = '';
      let closed = false;

      while (pos < src.length) {
        const c = src[pos];
        if (c === '"') {
          closed = true;
          pos++; col++;
          break;
        } else if (c === '\\') {
          pos++; col++;
          const next = src[pos];
          if (next === undefined) {
            throw new SxprError('lex', 'unterminated string', { line: startLine, col: startCol });
          }
          if (next === 'n') { str += '\n'; pos++; col++; }
          else if (next === 't') { str += '\t'; pos++; col++; }
          else if (next === '"') { str += '"'; pos++; col++; }
          else if (next === '\\') { str += '\\'; pos++; col++; }
          else {
            throw new SxprError('lex', `invalid escape sequence \\${next}`, { line, col: col - 1 });
          }
        } else {
          str += c;
          pos++; col++;
        }
      }
      if (!closed) {
        throw new SxprError('lex', 'unterminated string', { line: startLine, col: startCol });
      }
      tokens.push({ type: TOKEN.STR, value: str, line: startLine, col: startCol });
      continue;
    }

    const symStartCol = col;
    let sym = '';
    while (pos < src.length && !/[\s()"`,]/.test(src[pos])) {
      sym += src[pos];
      pos++; col++;
    }
    tokens.push({ type: TOKEN.SYM, value: sym, line, col: symStartCol });
  }

  return tokens;
}
