import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePredicate, validatePredicate, seededRandom, seedFrom } from '../index.js';

const nodes = { a: { x: 1, s: 'ill' }, b: { x: 5, s: 'well' }, c: { x: 9, s: 'ill' } };
const graph = {
    neighbors: (u) => ({ a: ['b'], b: ['a', 'c'], c: ['b'] })[u],
    sources: () => ['a'],
    stateOf: (u) => nodes[u],
};
const ctx = (self, more = {}) => ({ self, state: nodes[self], graph, ...more });

test('atoms, bands and connectives', () => {
    assert.equal(evaluatePredicate({ feature: 'x', op: '>', value: 3 }, ctx('b')), true);
    assert.equal(evaluatePredicate({ feature: 'x', in: [2, 5] }, ctx('b')), true);
    assert.equal(evaluatePredicate({ all: [{ feature: 'x', op: '>', value: 3 }, { not: { feature: 's', op: '==', value: 'ill' } }] }, ctx('b')), true);
    assert.equal(evaluatePredicate({ feature: 'none', op: '!=', value: 1 }, ctx('b')), false, 'a value that is not there satisfies nothing');
});

test('a count: neighbours, sources, or a relation the context can follow', () => {
    const ill = { feature: 's', op: '==', value: 'ill' };
    assert.equal(evaluatePredicate({ count: { of: 'neighbors', where: ill, op: '==', value: 2 } }, ctx('b')), true);
    assert.equal(evaluatePredicate({ count: { of: 'sources', where: ill, op: '==', value: 1 } }, ctx('b')), true);
    const related = { ...graph, related: (u, name) => (name === 'here' ? ['c'] : []) };
    assert.equal(evaluatePredicate({ count: { of: 'here', op: '==', value: 1 } }, ctx('b', { graph: related })), true, 'no where: all of them');
    assert.equal(evaluatePredicate({ count: { of: 'here', where: ill, op: '==', value: 2 } }, ctx('b')), true, 'a context that follows no relations counts neighbours, as before');
});

test('lasting and the whole: what the context supplies; without it, not so', () => {
    const more = { since: (u, f) => (f === 's' ? 14 : undefined), measure: (m) => ({ ill: 0.05 })[m] };
    assert.equal(evaluatePredicate({ since: 's', op: '>=', value: 14 }, ctx('a', more)), true);
    assert.equal(evaluatePredicate({ since: 'x', op: '>=', value: 0 }, ctx('a', more)), false);
    assert.equal(evaluatePredicate({ measure: 'ill', op: '>=', value: 0.05 }, ctx('a', more)), true);
    assert.equal(evaluatePredicate({ measure: 'ill', op: '>=', value: 0 }, ctx('a')), false);
    assert.equal(evaluatePredicate({ count: { of: 'neighbors', where: { since: 's', op: '>=', value: 14 }, op: '==', value: 2 } }, ctx('b', more)), true, 'asked of each one counted');
});

test("mine: compared with the asker's own value, whoever is being asked about", () => {
    const pred = { count: { of: 'neighbors', where: { feature: 'x', op: '>', value: { mine: 'x' } }, op: '==', value: 1 } };
    assert.equal(evaluatePredicate(pred, ctx('b', { asker: nodes.b })), true, 'one neighbour of b has more than b');
    assert.equal(evaluatePredicate(pred, ctx('b')), false, 'no asker: not so');
    assert.deepEqual(validatePredicate(pred, { mineExists: (f) => f === 'x' }), []);
    assert.equal(validatePredicate(pred, {}).length, 1, 'refused where nobody asks');
});

test('validation says what is wrong, and where', () => {
    const refs = { featureExists: (f) => f === 'x', sinceExists: (f) => f === 'x', relationExists: (r) => r === 'here', measureExists: (m) => m === 'ill' };
    assert.deepEqual(validatePredicate({ all: [{ since: 'x', op: '>', value: 1 }, { measure: 'ill', op: '<', value: 1 }, { count: { of: 'here', op: '>', value: 0 } }] }, refs), []);
    const messages = (p) => validatePredicate(p, refs).map((e) => e.message).join('; ');
    assert.match(messages({ since: 'y', op: '>', value: 1 }), /since: nothing here is called 'y'/);
    assert.match(messages({ measure: 'well', op: '>', value: 1 }), /measure: nothing here is called 'well'/);
    assert.match(messages({ measure: 'ill', op: '~', value: 'a' }), /operator.*number/);
    for (const p of [{ since: 'x', op: '>', value: 1 }, { measure: 'ill', op: '>', value: 1 }]) assert.equal(validatePredicate(p, {}).length, 1, 'refused where the context does not answer it');
    assert.match(messages({ count: { of: 'there', op: '>', value: 0 } }), /unknown relation 'there'/);
});

test('a seed draws the same numbers every time, and near seeds nothing alike', () => {
    const draws = (seed) => { const r = seededRandom(seed); return Array.from({ length: 5 }, r); };
    assert.deepEqual(draws(7), draws(7));
    assert.equal(seedFrom(1, 2, 3), seedFrom(1, 2, 3));
    assert.notEqual(seedFrom(1, 2, 3), seedFrom(1, 3, 2));
    const first = Array.from({ length: 4000 }, (_, i) => seededRandom(seedFrom(1, i, 0))());
    const mean = first.reduce((a, b) => a + b, 0) / first.length;
    assert.ok(Math.abs(mean - 0.5) < 0.02, `first draws over the steps are even (mean ${mean})`);
    const lag = first.slice(1).reduce((a, v, i) => a + (v - 0.5) * (first[i] - 0.5), 0) / first.length / (1 / 12);
    assert.ok(Math.abs(lag) < 0.06, `and one step says nothing of the next (${lag})`);
});
