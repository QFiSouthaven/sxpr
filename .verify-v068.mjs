// v0.68 architect pin-verification: the spec's own Date class + format branch +
// eleven consts, executed against the example program and every error row.
// (The v0.67 practice: shipped format copied verbatim + the new Date branch.)

class Date {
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

// shipped format() copied verbatim from src/ast.js, with the v0.68 Date branch
// inserted adjacent to the Stream branch (before the Void branch)
function format(v) {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? '#t' : '#f';
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return `(${v.map(format).join(' ')})`;
  if (v instanceof Box) return v.mutable ? `#<box ${format(v.value)}>` : `#<box-immutable ${format(v.value)}>`;
  if (v instanceof Bytes) return `#u(${v.data.join(' ')})`;
  if (v instanceof Promise) return '#<promise>';
  if (v instanceof Keyword) return '#:' + v.name;
  if (v instanceof Stream) return v.items.length === 0 ? '#<stream>' : '#<stream ' + v.items.map(format).join(' ') + '>';
  if (v instanceof Date) return '#<date ' + String(v.year) + '-' + String(v.month).padStart(2, '0') + '-' + String(v.day).padStart(2, '0') + ' ' + String(v.hour).padStart(2, '0') + ':' + String(v.minute).padStart(2, '0') + ':' + String(v.second).padStart(2, '0') + '>'; // v0.68 branch — year as-is; month/day/hour/minute/second zero-pad to 2; weekDay/yearDay/zoneOffset stored but NOT rendered
  if (v instanceof Void) return '#<void>';
  if (typeof v === 'function') return '#<builtin>';
  return String(v);
}
// stub classes so instanceof checks below don't crash (only Date/VOID matter here)
class Sym {} class Box {} class Bytes {} class Promise {} class Keyword {} class Stream {} class Void {}

class SxprError extends Error {
  constructor(phase, message) { super(message); this.phase = phase; }
}
const checkNumberB = (name, v) => { if (typeof v !== 'number') throw new SxprError('builtin', `${name} expects a number, got ${format(v)}`); };
const predicateQ = (name, test) => (args) => { if (args.length !== 1) throw new SxprError('builtin', `${name} expects 1 argument, got ${args.length}`); return test(args[0]); };

// 1. date — 9-arity inline + per-arg checkNumberB loop (the v0.63 hypotFn loop shape)
const dateFn = (args) => {
  if (args.length !== 9) throw new SxprError('builtin', `date expects 9 arguments, got ${args.length}`); // the cubeFn/vectorRefFn inline arity template, name-applied
  for (const v of args) checkNumberB('date', v); // the hypotFn per-arg loop (line 3105) — first offender wins
  return new Date(args[0], args[1], args[2], args[3], args[4], args[5], args[6], args[7], args[8]);
};
// 2. date? — predicateQ, test is v instanceof Date (the ast.js class, never the JS global)
const dateQFn = predicateQ('date?', (v) => v instanceof Date);
// 3-11. the nine accessors — the shipped single-accessor shape (streamLengthFn L3276 / vectorLengthFn L263)
const acc = (name, field) => (args) => {
  if (args.length !== 1) throw new SxprError('builtin', `${name} expects 1 argument, got ${args.length}`);
  const [v] = args;
  if (!(v instanceof Date)) throw new SxprError('builtin', `${name} expects a date, got ${format(v)}`);
  return v[field];
};
const dateYearFn = acc('date-year', 'year');
const dateMonthFn = acc('date-month', 'month');
const dateDayFn = acc('date-day', 'day');
const dateHourFn = acc('date-hour', 'hour');
const dateMinuteFn = acc('date-minute', 'minute');
const dateSecondFn = acc('date-second', 'second');
const dateWeekDayFn = acc('date-week-day', 'weekDay');
const dateYearDayFn = acc('date-year-day', 'yearDay');
const dateZoneOffsetFn = acc('date-zone-offset', 'zoneOffset');

const VOID = new Void();
const show = (x) => typeof x === 'boolean' ? (x ? '#t' : '#f') : format(x);

// --- example program: one define (silent) + twelve displays ---
const d = dateFn([2024, 1, 15, 10, 30, 0, 1, 15, -300]);
const got = [
  show(d),
  show(dateYearFn([d])),
  show(dateMonthFn([d])),
  show(dateDayFn([d])),
  show(dateHourFn([d])),
  show(dateMinuteFn([d])),
  show(dateSecondFn([d])),
  show(dateWeekDayFn([d])),
  show(dateYearDayFn([d])),
  show(dateZoneOffsetFn([d])),
  show(dateQFn([d])),
  show(dateQFn([5])),
];
const want = [
  '#<date 2024-01-15 10:30:00>', '2024', '1', '15', '10', '30', '0', '1', '15', '-300', '#t', '#f',
];
let ok = true;
got.forEach((g, i) => { if (g !== want[i]) { ok = false; console.log(`PIN MISMATCH line ${i + 1}: got ${JSON.stringify(g)} want ${JSON.stringify(want[i])}`); } });

// zero-padding proof row from the test battery
const d2 = dateFn([2024, 1, 5, 1, 2, 3, 1, 5, 0]);
if (format(d2) !== '#<date 2024-01-05 01:02:03>') { ok = false; console.log('PAD MISMATCH', format(d2)); }

// --- error rows ---
const errRows = [
  [() => dateFn([]), 'builtin', 'date expects 9 arguments, got 0'],
  [() => dateFn([1, 2, 3, 4, 5, 6, 7, 8]), 'builtin', 'date expects 9 arguments, got 8'],
  [() => dateFn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'builtin', 'date expects 9 arguments, got 10'],
  [() => dateFn([2024, 'x', 15, 10, 30, 0, 1, 15, -300]), 'builtin', 'date expects a number, got x'], // raw string
  [() => dateFn([2024, 13, 45, 99, 99, 99, 9, 999, 0]), null, null], // accepts-any-content row — valid
  [() => dateQFn([]), 'builtin', 'date? expects 1 argument, got 0'],
  [() => dateQFn([1, 2]), 'builtin', 'date? expects 1 argument, got 2'],
  [() => dateYearFn([]), 'builtin', 'date-year expects 1 argument, got 0'],
  [() => dateYearFn([d, 2]), 'builtin', 'date-year expects 1 argument, got 2'],
  [() => dateYearFn([5]), 'builtin', 'date-year expects a date, got 5'],
  [() => dateYearFn(['x']), 'builtin', 'date-year expects a date, got x'], // raw
  [() => dateMonthFn([5]), 'builtin', 'date-month expects a date, got 5'],
  [() => dateDayFn([5]), 'builtin', 'date-day expects a date, got 5'],
  [() => dateHourFn([5]), 'builtin', 'date-hour expects a date, got 5'],
  [() => dateMinuteFn([5]), 'builtin', 'date-minute expects a date, got 5'],
  [() => dateSecondFn([5]), 'builtin', 'date-second expects a date, got 5'],
  [() => dateWeekDayFn([5]), 'builtin', 'date-week-day expects a date, got 5'],
  [() => dateYearDayFn([5]), 'builtin', 'date-year-day expects a date, got 5'],
  [() => dateZoneOffsetFn([5]), 'builtin', 'date-zone-offset expects a date, got 5'],
];
for (const [fn, phase, msg] of errRows) {
  try {
    const r = fn();
    if (msg !== null) { ok = false; console.log('EXPECTED THROW', fn.toString().slice(0, 40)); }
  } catch (e) {
    if (e.phase !== phase || e.message !== msg) { ok = false; console.log(`ERR MISMATCH: got ${e.phase}: ${e.message} want ${phase}: ${msg}`); }
  }
}

// date? cross-type rows — every non-Date answers #f
const cross = [5, 'x', new Sym('a'), VOID, [1], new Box(1), new Bytes(new Uint8Array([1])), new Promise(() => {}), new Stream([1]), new Keyword('a')];
for (const v of cross) {
  if (dateQFn([v]) !== false) { ok = false; console.log('DATE? WRONG #t for', format(v)); }
}

// shadowing proof: the class Date has no static now(); globalThis.Date.now() still works
if (typeof Date.now !== 'undefined') { ok = false; console.log('CLASS Date unexpectedly has .now'); }
if (typeof globalThis.Date.now() !== 'number') { ok = false; console.log('globalThis.Date.now() broken'); }

console.log(ok ? 'ALL PIN ROWS OK' : 'FAILURES ABOVE');
