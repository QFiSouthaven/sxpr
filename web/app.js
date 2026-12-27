// app.js — Sxpr playground logic: header version, editor, Run button,
// examples dropdown, output capture and URL sharing, wired to the bundle.
import { runSource, SxprError } from './sxpr.bundle.js';
import { PROGRAMS } from './programs.js';

const VERSION = 'v0.74';

// Shown on first load; a #hash in the URL overrides this (see initialProgram).
const DEFAULT_PROGRAM = `(define s (stream 1 2 3 4))
(display (stream->list (stream-map square s)))`;

const INDENT = '  '; // Tab inserts spaces, never moves focus

const versionEl = document.getElementById('version');
const editorEl = document.getElementById('editor');
const outputEl = document.getElementById('output');
const runBtn = document.getElementById('run');
const examplesEl = document.getElementById('examples');

// --- header -----------------------------------------------------------------
versionEl.textContent = VERSION;

// --- examples dropdown --------------------------------------------------------
// "Custom" covers the showcase default and any hand-edited source; every file
// in examples/ is an option (PROGRAMS is generated from them, see programs.js).
const customOpt = document.createElement('option');
customOpt.value = '';
customOpt.textContent = 'Custom';
examplesEl.appendChild(customOpt);
for (const name of Object.keys(PROGRAMS)) {
  const opt = document.createElement('option');
  opt.value = name;
  opt.textContent = name;
  examplesEl.appendChild(opt);
}

// --- URL sharing (base64 of the UTF-8 source in location.hash) --------------
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function initialProgram() {
  const hash = location.hash.replace(/^#/, '');
  if (hash) {
    try {
      return base64ToUtf8(hash);
    } catch {
      // Malformed hash — fall through to the default program.
    }
  }
  return DEFAULT_PROGRAM;
}

function syncHash(src) {
  // replaceState keeps the back button out of the way; the hash still updates.
  history.replaceState(null, '', `${location.pathname}${location.search}#${utf8ToBase64(src)}`);
}

function syncSelect() {
  const src = editorEl.value;
  const match = Object.keys(PROGRAMS).find((name) => PROGRAMS[name] === src);
  examplesEl.value = match ?? '';
}

// --- running ------------------------------------------------------------------
function run() {
  const src = editorEl.value;
  const chunks = [];
  let err = null;
  try {
    runSource(src, { write: (s) => chunks.push(String(s)) });
  } catch (e) {
    err = e;
  }
  renderOutput(chunks.join(''), err);
  syncHash(src);
}

function renderOutput(text, err) {
  outputEl.textContent = text; // pre-wrap keeps whitespace/blank lines verbatim
  if (err) {
    const line = document.createElement('div');
    line.className = 'error';
    // SxprError.message already carries the phase prefix, e.g. "builtin: ...".
    line.textContent = err instanceof SxprError ? err.message : String(err);
    outputEl.appendChild(line);
  } else if (text === '') {
    const hint = document.createElement('span');
    hint.className = 'empty';
    hint.textContent = '(no output)';
    outputEl.appendChild(hint);
  }
}

// --- events --------------------------------------------------------------------
runBtn.addEventListener('click', run);

editorEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    run();
    return;
  }
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const start = editorEl.selectionStart;
    const end = editorEl.selectionEnd;
    const v = editorEl.value;
    editorEl.value = v.slice(0, start) + INDENT + v.slice(end);
    editorEl.selectionStart = editorEl.selectionEnd = start + INDENT.length;
    syncSelect();
  }
});

editorEl.addEventListener('input', syncSelect);

examplesEl.addEventListener('change', () => {
  const name = examplesEl.value;
  if (!name) return; // "Custom" — nothing to load
  editorEl.value = PROGRAMS[name];
  syncSelect();
});

// --- boot ------------------------------------------------------------------------
editorEl.value = initialProgram();
syncSelect();
