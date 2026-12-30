import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphAbstract, snapshotDelta, applySnapshotDelta, deltaUids, isEmptyDelta, seededRandom } from '../index.js';

const n = (uid, label = uid) => ({ uid, type: 'continuant', label, data: {} });
const e = (uid, src, target) => ({ uid, src, target, type: 'relates', data: {} });
const snap = (nodes, edges = []) => ({ version: 1, nodes, edges });

test('a change, kept as what changed: new and changed whole, dropped by uid, no order where patching keeps it', () => {
    const a = snap([n('a'), n('b'), n('c')], [e('e1', 'a', 'b')]);
    const b = snap([n('a'), n('b', 'B!'), n('d')], [e('e1', 'a', 'b'), e('e2', 'b', 'd')]);
    const d = snapshotDelta(a, b);
    assert.deepEqual(d.nodes, { set: [n('b', 'B!'), n('d')], drop: ['c'] });
    assert.deepEqual(d.edges, { set: [e('e2', 'b', 'd')], drop: [] });
    assert.deepEqual(applySnapshotDelta(a, d), b);
    assert.deepEqual(deltaUids(d), ['b', 'd', 'c', 'e2']);
});

test('an order changed is kept, and given back', () => {
    const a = snap([n('a'), n('b'), n('c')]);
    const b = snap([n('c'), n('a'), n('b')]);
    const d = snapshotDelta(a, b);
    assert.deepEqual(d.nodes, { set: [], drop: [], order: ['c', 'a', 'b'] });
    assert.deepEqual(applySnapshotDelta(a, d), b);
    assert.equal(isEmptyDelta(d), false);
});

test('nothing changed: an empty delta; from nothing: everything new', () => {
    const a = snap([n('a')], [e('e1', 'a', 'a')]);
    assert.equal(isEmptyDelta(snapshotDelta(a, structuredClone(a))), true);
    const d = snapshotDelta(null, a);
    assert.deepEqual(applySnapshotDelta(null, d), a);
});

test('a delta naming what neither snapshot has is refused', () => {
    assert.throws(() => applySnapshotDelta(snap([n('a')]), { nodes: { set: [], drop: [], order: ['a', 'x'] } }), /x is in its order/);
});

test('any change to a real graph comes back exactly (1,000 random edits, through GraphAbstract)', () => {
    const rand = seededRandom(7);
    const pick = (xs) => xs[Math.floor(rand() * xs.length)];
    const g = new GraphAbstract();
    let next = 0;
    for (let i = 0; i < 20; i++) g.addNode({ uid: `n${next++}`, label: `n${i}` });
    let edgeRounds = 0;
    for (let round = 0; round < 1000; round++) {
        const before = g.serialise();
        const nodes = g.getNodes().map((x) => x.uid);
        const op = rand();
        if (op < 0.3 || nodes.length < 3) g.addNode({ uid: `n${next++}`, label: 'new' });
        else if (op < 0.5) g.removeNode(pick(nodes));
        else if (op < 0.8) g.updateNode(pick(nodes), { label: `L${round}` });
        else if (op < 0.9) g.addEdge({ uid: `e${round}`, srcUid: pick(nodes), targetUid: pick(nodes), type: 'relates' });
        else if (g.getEdges().length) g.removeEdge(pick(g.getEdges()).uid);
        const after = structuredClone(g.serialise());
        assert.deepEqual(applySnapshotDelta(structuredClone(before), snapshotDelta(before, after)), after, `round ${round}`);
        if (JSON.stringify(before.edges) !== JSON.stringify(after.edges)) edgeRounds++;
    }
    assert.ok(edgeRounds > 100, `rounds that changed edges: ${edgeRounds}`);
});
