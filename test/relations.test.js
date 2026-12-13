import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphAbstract, CORE_RELATIONS, relations, isRelationId, namespaceOf, checkJoins } from '../index.js';

test('relation ids: a core name or <namespace>:<name>', () => {
    for (const id of ['causes', 'part-of', 'script:cuts-to', 'a1:b-2']) assert.equal(isRelationId(id), true, id);
    for (const id of ['', 'Causes', '1x', 'a:b:c', ':x', 'x:', 'has part', null, 3]) assert.equal(isRelationId(id), false, String(id));
    assert.equal(namespaceOf('script:cuts-to'), 'script');
    assert.equal(namespaceOf('causes'), null);
});

test('the core relations: each grounded, each inverse in the set, frozen', () => {
    const ids = CORE_RELATIONS.map((r) => r.id);
    assert.deepEqual(ids, ['related', 'part-of', 'has-part', 'precedes', 'preceded-by', 'causes', 'depends-on', 'derives-from', 'participates-in', 'located-in', 'has-input', 'input-of', 'has-output', 'output-of']);
    for (const r of CORE_RELATIONS) {
        if (r.id !== 'related') assert.match(r.ro, /^(BFO|RO):\d{7}$/, r.id);
        if (r.inverse) assert.equal(CORE_RELATIONS.find((x) => x.id === r.inverse)?.inverse, r.id, `${r.id} ↔ ${r.inverse}`);
    }
    assert.ok(Object.isFrozen(CORE_RELATIONS) && CORE_RELATIONS.every(Object.isFrozen));
});

test('a vocabulary: core + a domain\'s own; a typo refused; unknown namespaced refused or kept', () => {
    const v = relations({ extensions: [
        { id: 'script:cuts-to', label: 'cuts to' },
        { id: 'arg:supports', label: 'supports', inverse: 'arg:supported-by' },
        { id: 'arg:supported-by', label: 'supported by', inverse: 'arg:supports' },
    ] });
    assert.equal(v.has('causes'), true);
    assert.equal(v.get('script:cuts-to').label, 'cuts to');
    assert.equal(v.inverseOf('arg:supports'), 'arg:supported-by');
    assert.equal(v.inverseOf('part-of'), 'has-part');
    assert.deepEqual(v.list().slice(-3).map((r) => r.id), ['script:cuts-to', 'arg:supports', 'arg:supported-by']);
    assert.deepEqual(v.problems('causes'), []);
    assert.match(v.problems('cuases')[0], /is not a relation — one of: related, part-of/);
    assert.match(v.problems('Causes')[0], /not a relation id/);
    assert.match(v.problems('acme:x')[0], /not a relation of this vocabulary/);
    assert.deepEqual(v.problems('acme:x', { unknownExtensions: 'keep' }), []);
    assert.match(v.problems('cuases', { unknownExtensions: 'keep' })[0], /is not a relation/, 'keep is only for namespaced ids');
    assert.ok(Object.isFrozen(v) && Object.isFrozen(v.list()));
});

test('declarations are checked: namespaced, labelled, once, inverses present; core never redeclared', () => {
    assert.throws(() => relations({ extensions: [{ id: 'causes', label: 'x' }] }), /'<namespace>:<name>'/);
    assert.throws(() => relations({ extensions: [{ id: 'cuts-to', label: 'x' }] }), /'<namespace>:<name>'/);
    assert.throws(() => relations({ extensions: [{ id: 's:a' }] }), /label/);
    assert.throws(() => relations({ extensions: [{ id: 's:a', label: 'a' }, { id: 's:a', label: 'a' }] }), /declared twice/);
    assert.throws(() => relations({ extensions: [{ id: 's:a', label: 'a', inverse: 's:b' }] }), /inverse 's:b' is not in the vocabulary/);
    assert.throws(() => relations({ extensions: [{ id: 's:a', label: 'a', colour: 'red' }] }), /'colour' is not part of a relation/);
    assert.throws(() => relations({ joins: { 'script:x': { from: ['a'], to: ['b'] } } }), /not a core relation/);
    assert.throws(() => relations({ joins: { causes: { from: [] } } }), /\{ pairs \} or \{ from, to \}/);
});

test('joins feed checkJoins: a relation used between kinds it may not join is found', () => {
    const v = relations({
        extensions: [{ id: 'script:cuts-to', label: 'cuts to', joins: { from: ['scene'], to: ['scene'] } }],
        joins: { 'part-of': { pairs: [['scene', 'episode']] } },
    });
    const g = new GraphAbstract();
    g.addNode({ uid: 's1', type: 'scene' }); g.addNode({ uid: 's2', type: 'scene' }); g.addNode({ uid: 'c', type: 'character' }); g.addNode({ uid: 'e', type: 'episode' });
    g.addEdge({ srcUid: 's1', targetUid: 's2', type: 'script:cuts-to' });
    g.addEdge({ srcUid: 's1', targetUid: 'c', type: 'script:cuts-to' });
    g.addEdge({ srcUid: 's1', targetUid: 'e', type: 'part-of' });
    g.addEdge({ srcUid: 'c', targetUid: 'e', type: 'part-of' });
    g.addEdge({ srcUid: 'c', targetUid: 's1', type: 'road' });          // a domain's own edge type: not governed, untouched
    assert.deepEqual(checkJoins(g, v.joinRules()).map((x) => x.edge), ['script:cuts-to:s1→c', 'part-of:c→e']);
});

test('edges of any type are stored and read as before: the vocabulary is opt-in', () => {
    const g = new GraphAbstract();
    g.addNode({ uid: 'a' }); g.addNode({ uid: 'b' });
    for (const type of ['road', 'contains', 'at', 'default', 'Not A Relation']) g.addEdge({ srcUid: 'a', targetUid: 'b', type });
    assert.deepEqual(g.getEdges().map((e) => e.type), ['road', 'contains', 'at', 'default', 'Not A Relation']);
});
