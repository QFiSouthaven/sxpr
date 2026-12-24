import test from 'node:test';
import assert from 'node:assert/strict';
import { runSource, SxprError } from '../src/index.js';

const run = (src) => { const out = []; const results = runSource(src, { write: (s) => out.push(s) }); return { results, capture: out.join('') }; };
const throws = (src, message) => assert.throws(() => run(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; });
const genResult = (src) => runSource(`(define f (fiber ${src})) (resume f)`)[1];
const evalResult = (src) => runSource(src).at(-1);

const LET_STAR_VALUES = [
['(let* ((x 1) (y (+ x 1))) y)', 2],
['(let ((x 1) (y 2)) (let* ((x 5)) y))', 2],
['(let* ((a 1) (a 2)) a)', 2],
['(let* () 5)', 5],
['(let* ())', false],
['(let* ((x 1)) (set! x 9) x)', 9],
['(let* ((x 1)) (let* ((x (+ x 1))) (let* ((x (+ x 1))) x)))', 3],
['(define z 1) (let* ((z 2)) z)', 2],
['(let* ((x 1) (y 2)) x y)', 2],
['(let* ((x 1)))', false],
];

const LET_STAR_ERRORS = [
['(let* ((x nope)) 1)', 'eval: unbound symbol: nope'],
['(let* ((x (error "boom"))) 1)', 'user: boom'],
['(let* ((1 2)) 3)', 'eval: let* binding must be a (symbol expr) pair, got (1 2)'],
['(let* x 1)', 'eval: let* expects a list of bindings, got x'],
['(let*)', 'eval: let* expects at least 2 arguments, got 0'],
['(let* ((x (error "boom"))))', 'user: boom'],
];

const LETREC_VALUES = [
['(letrec ((e (lambda (n) (if (= n 0) #t (o (- n 1))))) (o (lambda (n) (if (= n 0) #f (e (- n 1)))))) (e 6))', true],
['(letrec ((e (lambda (n) (if (= n 0) #t (o (- n 1))))) (o (lambda (n) (if (= n 0) #f (e (- n 1)))))) (o 6))', false],
['(letrec ((fact (lambda (n) (if (= n 0) 1 (* n (fact (- n 1))))))) (fact 5))', 120],
['(letrec ((fact (lambda (n) (if (= n 0) 1 (* n (fact (- n 1))))))) (fact 10))', 3628800],
['(letrec ((x 1) (y x)) y)', 1],
['(letrec ((x 1) (y 2)) (+ x y))', 3],
['(letrec ((x 1) (y 2)) (set! x 9) (+ x y))', 11],
['(letrec ((x 1)))', false],
['(letrec () 5)', 5],
['(letrec ())', false],
['(letrec ((x y) (y 2)) x)', false],
['(letrec ((x (set! y 3)) (y 2)) y)', 2],
];

const LETREC_ERRORS = [
['(letrec ((1 2)) 3)', 'eval: letrec binding must be a (symbol expr) pair, got (1 2)'],
['(letrec x 1)', 'eval: letrec expects a list of bindings, got x'],
['(letrec)', 'eval: letrec expects at least 2 arguments, got 0'],
];

test('let*: sequential visibility', () => { assert.equal(run(LET_STAR_VALUES[0][0]).results[0], LET_STAR_VALUES[0][1]); assert.equal(run(LET_STAR_VALUES[1][0]).results[0], LET_STAR_VALUES[1][1]); });
test('let*: duplicate shadowing', () => { assert.equal(run(LET_STAR_VALUES[2][0]).results[0], LET_STAR_VALUES[2][1]); });
test('let*: empty bindings', () => { assert.equal(run(LET_STAR_VALUES[3][0]).results[0], LET_STAR_VALUES[3][1]); assert.equal(run(LET_STAR_VALUES[4][0]).results[0], LET_STAR_VALUES[4][1]); });
test('let*: set! on a binding', () => { assert.equal(run(LET_STAR_VALUES[5][0]).results[0], LET_STAR_VALUES[5][1]); });
test('let*: nested 3 deep', () => { assert.equal(run(LET_STAR_VALUES[6][0]).results[0], LET_STAR_VALUES[6][1]); });
test('let*: unbound-init error propagation', () => { throws(LET_STAR_ERRORS[0][0], LET_STAR_ERRORS[0][1]); throws(LET_STAR_ERRORS[1][0], LET_STAR_ERRORS[1][1]); });
test('let*: malformed binding and arity errors', () => { throws(LET_STAR_ERRORS[2][0], LET_STAR_ERRORS[2][1]); throws(LET_STAR_ERRORS[3][0], LET_STAR_ERRORS[3][1]); throws(LET_STAR_ERRORS[4][0], LET_STAR_ERRORS[4][1]); });
test('let*: empty body', () => { assert.equal(run(LET_STAR_VALUES[9][0]).results[0], LET_STAR_VALUES[9][1]); throws(LET_STAR_ERRORS[5][0], LET_STAR_ERRORS[5][1]); });
test('let*: shadows a global', () => { const { results, capture } = run('(define z 1) (let* ((z 2)) z) (display z)'); assert.equal(results[1], 2); assert.equal(capture, '1\n'); });
test('let*: multi-body returns last value', () => { assert.equal(run(LET_STAR_VALUES[8][0]).results[0], LET_STAR_VALUES[8][1]); });
test('letrec: mutual recursion both directions', () => { assert.equal(run(LETREC_VALUES[0][0]).results[0], LETREC_VALUES[0][1]); assert.equal(run(LETREC_VALUES[1][0]).results[0], LETREC_VALUES[1][1]); });
test('letrec: factorial', () => { assert.equal(run(LETREC_VALUES[2][0]).results[0], LETREC_VALUES[2][1]); assert.equal(run(LETREC_VALUES[3][0]).results[0], LETREC_VALUES[3][1]); });
test('letrec: non-lambda inits', () => { assert.equal(run(LETREC_VALUES[4][0]).results[0], LETREC_VALUES[4][1]); assert.equal(run(LETREC_VALUES[5][0]).results[0], LETREC_VALUES[5][1]); });
test('letrec: set! on a binding', () => { assert.equal(run(LETREC_VALUES[6][0]).results[0], LETREC_VALUES[6][1]); });
test('letrec: empty body and empty bindings', () => { assert.equal(run(LETREC_VALUES[7][0]).results[0], LETREC_VALUES[7][1]); assert.equal(run(LETREC_VALUES[8][0]).results[0], LETREC_VALUES[8][1]); assert.equal(run(LETREC_VALUES[9][0]).results[0], LETREC_VALUES[9][1]); });
test('letrec: malformed binding and arity errors', () => { throws(LETREC_ERRORS[0][0], LETREC_ERRORS[0][1]); throws(LETREC_ERRORS[1][0], LETREC_ERRORS[1][1]); throws(LETREC_ERRORS[2][0], LETREC_ERRORS[2][1]); });
test('letrec: placeholder forward reference', () => { assert.equal(run(LETREC_VALUES[10][0]).results[0], LETREC_VALUES[10][1]); });
test('letrec: set! during init phase', () => { assert.equal(run(LETREC_VALUES[11][0]).results[0], LETREC_VALUES[11][1]); });
test('evalGen parity: let*/letrec', () => { for (const [src] of [...LET_STAR_VALUES, ...LETREC_VALUES]) { assert.strictEqual(evalResult(src), genResult(src), src); } for (const [src, message] of [...LET_STAR_ERRORS, ...LETREC_ERRORS]) { throws(src, message); assert.throws(() => genResult(src), (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); return true; }); } });
