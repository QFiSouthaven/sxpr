#!/usr/bin/env node
import fs from 'node:fs';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { SxprError, Sym, format } from '../src/index.js';
import { TOKEN, tokenize } from '../src/index.js';
import { parseAll, parse } from '../src/index.js';
import { Environment } from '../src/index.js';
import { installGlobals } from '../src/index.js';
import { evaluate, evalProgram } from '../src/index.js';

export function chunkIsComplete(src) {
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const char = src[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inStr = !inStr;
      continue;
    }
    if (!inStr) {
      if (char === '(') depth++;
      else if (char === ')') depth--;
    }
  }
  return depth === 0 && !inStr;
}

export function main(argv) {
  const arg1 = argv[1];
  if (arg1 === '--version' || arg1 === '-v') {
    process.stdout.write('sxpr 0.1.0\n');
    process.exitCode = 0;
  } else if (arg1 === '--help' || arg1 === '-h') {
    process.stdout.write('usage: sxpr [file.sxpr]\n       sxpr --version | --help\n');
    process.exitCode = 0;
  } else if (arg1 && arg1.startsWith('-')) {
    process.stderr.write('usage: sxpr [file.sxpr]\n       sxpr --version | --help\n');
    process.exitCode = 1;
  } else if (arg1) {
    try {
      const content = fs.readFileSync(arg1, 'utf8');
      const forms = parseAll(tokenize(content));
      const env = installGlobals();
      // Echo rule (§5) applied per form: evaluate one form, echo its result
      // (unless silent), then move on — so (macro …) echoes interleave with
      // display output as examples/v03.sxpr's pinned stdout requires. The old
      // evalProgram + post-loop order wrote every echo line after ALL display
      // lines, appending #<macro …> lines to the end instead of interleaving.
      for (const form of forms) {
        const res = evaluate(form, env);
        const isSilent = Array.isArray(form) && form[0] instanceof Sym && (form[0].name === 'define' || form[0].name === 'display');
        if (!isSilent) process.stdout.write(format(res) + '\n');
      }
      process.exitCode = 0;
    } catch (err) {
      if (err.code === 'ENOENT') {
        process.stderr.write(`error: cannot read file: ${arg1}\n`);
        process.exitCode = 1;
      } else {
        process.stderr.write(`error: ${err.message}\n`);
        process.exitCode = 1;
      }
    }
  } else {
    startRepl();
  }
}

export function startRepl(input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input, output, prompt: 'sxpr> ' });
  let buffer = '';
  const env = installGlobals();
  rl.prompt();
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (buffer === '' && (trimmed === '.quit' || trimmed === '.exit')) {
      rl.close();
    } else if (buffer === '' && trimmed === '') {
      rl.prompt();
    } else {
      buffer += line + '\n';
      if (chunkIsComplete(buffer)) {
        try {
          const forms = parseAll(tokenize(buffer));
          const result = evaluate(forms[0], env);
          const isSilent = Array.isArray(forms[0]) && forms[0][0] instanceof Sym && (forms[0][0].name === 'define' || forms[0][0].name === 'display');
          if (!isSilent) output.write(format(result) + '\n');
          buffer = '';
          rl.prompt();
        } catch (err) {
          if (err instanceof SxprError) {
            output.write(`error: ${err.message}\n`);
          }
          buffer = '';
          rl.prompt();
        }
      } else {
        rl.prompt();
      }
    }
  });
  rl.on('SIGINT', () => rl.close());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(1));
}
