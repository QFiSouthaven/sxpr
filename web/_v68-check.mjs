// _v68-check.mjs — runs examples/v68.sxpr (leading ';' lines stripped) through
// the bundle's runSource and compares the captured output to the file's pinned
// expected-stdout header (the 12 lines starting '#<date 2024-01-15 10:30:00>').
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(here, '..', 'examples', 'v68.sxpr'), 'utf8');
const lines = raw.split(/\r?\n/);

// Leading ';' comment block, then the program (skip blank separator line).
const comments = [];
let i = 0;
while (i < lines.length && lines[i].startsWith(';')) { comments.push(lines[i]); i++; }
while (i < lines.length && lines[i].trim() === '') i++;
const program = lines.slice(i).join('\n');

// Pinned header = first comment line whose body starts '#<date', plus next 11.
const strip = (l) => l.replace(/^;\s?/, '');
const start = comments.findIndex((l) => strip(l).startsWith('#<date'));
const expectedLines = comments.slice(start, start + 12).map(strip);
const expected = expectedLines.join('\n') + '\n'; // each display emits value + '\n'

const m = await import('./sxpr.bundle.js');
const out = [];
m.runSource(program, { write: (s) => out.push(s) });
const actual = out.join('');

console.log('expected lines:', expectedLines.length);
console.log('MATCH:', actual === expected);
if (actual !== expected) {
  console.log('--- expected ---\n' + JSON.stringify(expected));
  console.log('--- actual ---\n' + JSON.stringify(actual));
}
