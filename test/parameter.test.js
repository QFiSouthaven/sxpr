// v0.75 — parameters — the §v0.75.6 battery
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, runSource, SxprError, tokenize, parseAll, evalProgram } from '../src/index.js';
import { Parameter, format } from '../src/ast.js';
import { BUILTIN_TABLE } from '../src/builtins.js';

const sink = [];
const env = installGlobals({ write: (s) => sink.push(s) });
const run = (src) => { sink.length = 0; evalProgram(parseAll(tokenize(src)), env); return sink.join(''); };
const throws = (fn, message, phase = 'builtin') => assert.throws(fn, (err) => { assert.ok(err instanceof SxprError); assert.equal(err.message, message); assert.equal(err.phase, phase); return true; });

test('make-parameter (§v0.75.6)', () => {
  const p = env.get('make-parameter')([5]);
  assert.ok(p instanceof Parameter);
  assert.strictEqual(format(p), '#<parameter 5>');
  throws(() => env.get('make-parameter')([]), 'builtin: make-parameter expects 1 argument, got 0');
  throws(() => env.get('make-parameter')([1, 2]), 'builtin: make-parameter expects 1 argument, got 2');
  assert.strictEqual(format(env.get('make-parameter')([env.get('make-parameter')([5])])), '#<parameter #<parameter 5>>');
});

test('parameter? (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  assert.strictEqual(env.get('parameter?')([env.get('p')]), true);
  assert.strictEqual(env.get('parameter?')([5]), false);
  assert.strictEqual(env.get('parameter?')(['x']), false);
  assert.strictEqual(env.get('parameter?')([env.get('box')([1])]), false);
});

test('application (p)/(p 7) (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  assert.strictEqual(run('(display (p))'), '5\n');
  assert.strictEqual(run('(display (p 7))'), '7\n');
  assert.strictEqual(run('(display (p))'), '7\n');
  assert.strictEqual(format(env.get('p')), '#<parameter 7>');
  throws(() => run('(p 1 2)'), 'eval: parameter application expects at most 1 argument, got 2', 'eval');
});

test('application via evalGen mirror (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  const results = evalProgram(parseAll(tokenize('(define f (fiber (p 7))) (resume f)')), env);
  assert.strictEqual(results[1], 7);
});

test('parameterize value + restore (§v0.75.6)', () => {
  run('(define p (make-parameter 5)) (p 7)');
  const results = evalProgram(parseAll(tokenize('(parameterize ((p 10)) (display (p)))')), env);
  assert.strictEqual(results[0], 10);
  assert.strictEqual(sink.join(''), '10\n');
  assert.strictEqual(format(env.get('p')), '#<parameter 7>');
});

test('parameterize in-body mutation (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  const results = evalProgram(parseAll(tokenize('(parameterize ((p 10)) (p 3) (p))')), env);
  assert.strictEqual(results[0], 3);
  assert.strictEqual(run('(display (p))'), '5\n');
});

test('parameterize nested (§v0.75.6)', () => {
  run('(define p (make-parameter 5)) (parameterize ((p 20)) (display (parameterize ((p 10)) (p))) (display (p)))');
  assert.strictEqual(sink.join(''), '10\n20\n');
  assert.strictEqual(run('(display (p))'), '5\n');
});

test('parameterize duplicate binding (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  const results = evalProgram(parseAll(tokenize('(parameterize ((p 10) (p 20)) (p))')), env);
  assert.strictEqual(results[0], 20);
  assert.strictEqual(run('(display (p))'), '5\n');
});

test('parameterize shape errors (§v0.75.6)', () => {
  throws(() => run('(parameterize ())'), 'eval: parameterize expected a body expression', 'eval');
  throws(() => run('(parameterize 5 (display 1))'), 'eval: parameterize bindings must be a list of (parameter value) pairs, got 5', 'eval');
  throws(() => run('(define p (make-parameter 5)) (parameterize ((5 1)) (display 1))'), 'eval: parameterize: expected a parameter, got 5', 'eval');
  throws(() => run('(define p (make-parameter 5)) (parameterize ((p)) (display 1))'), 'eval: parameterize binding must be a (parameter value) pair, got (p)', 'eval');
});

test('parameterize raising body (§v0.75.6)', () => {
  run('(define p (make-parameter 5))');
  const results = evalProgram(parseAll(tokenize('(with-handlers ((exn? (lambda (e) (quote caught)))) (parameterize ((p 10)) (car 5)))')), env);
  assert.strictEqual(format(results[0]), 'caught');
  assert.strictEqual(run('(display (p))'), '5\n');
});

test('parameterize as an expression (§v0.75.6)', () => {
  run('(define p (make-parameter 5)) (display (parameterize ((p 10)) 42))');
  assert.strictEqual(sink.join(''), '42\n');
  assert.strictEqual(format(env.get('p')), '#<parameter 5>');
});

test('apply row (§v0.75.6)', () => {
  throws(() => run("(define p (make-parameter 5)) (apply p (quote (7)))"), 'eval: apply expects a function, got #<parameter 5>', 'eval');
});

test('v0.74 date regression (§v0.75.6)', () => {
  assert.strictEqual(run('(define d (date 2024 1 15 10 30 0 1 15 -300)) (display (date->string d))'), '2024-01-15 10:30:00\n');
});

test('table row (§v0.75.6)', () => {
  assert.strictEqual(Object.keys(BUILTIN_TABLE).length, 360);
});
