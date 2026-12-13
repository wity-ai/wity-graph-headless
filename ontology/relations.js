/**
 * Relations — what an edge means, as a vocabulary a domain declares and checks its own edges against.
 *
 * An edge's `type` is a free string, and stays one: each domain names its own edges (a system map's connection types,
 * a document's `contains`, a game's `at`), and nothing here changes how any graph stores or reads them. A domain whose
 * edges are *relations* — links a person or an assistant says the meaning of — declares its vocabulary here and uses it
 * to check what it is given, the way `checkJoins` takes rules passed in (nothing is registered globally).
 *
 * A relation id is a core relation, or `<namespace>:<name>` for one a domain adds (each part: lower-case letters,
 * digits and hyphens, starting with a letter). An id without a namespace that is not a core relation is refused, so a
 * typo never becomes a relation; a domain's own relations always carry its namespace.
 *
 * The core relations are general to any graph, each grounded in the OBO Relation Ontology / BFO (`ro`):
 * related (the plain link), part-of / has-part, precedes / preceded-by, causes, depends-on, derives-from,
 * participates-in, located-in, and a process's inputs and outputs: has-input / input-of, has-output / output-of (what
 * a process — an occurant: a run, an event — took and made).
 *
 *   const vocab = relations({ extensions: [{ id: 'script:cuts-to', label: 'cuts to' }] });
 *   vocab.has('causes')                 // true
 *   vocab.problems('cuases')            // ["'cuases' is not a relation — …"]
 *   checkJoins(graph, vocab.joinRules())
 */

const PART = '[a-z][a-z0-9-]*';
const CORE_ID = new RegExp(`^${PART}$`);
const EXTENSION_ID = new RegExp(`^${PART}:${PART}$`);

/** Whether a string has the shape of a relation id: a bare name, or `<namespace>:<name>`. */
export function isRelationId(id) {
    return typeof id === 'string' && (CORE_ID.test(id) || EXTENSION_ID.test(id));
}

/** The namespace of a relation id (`script` of `script:cuts-to`), or null for a core one. */
export function namespaceOf(id) {
    return isRelationId(id) && id.includes(':') ? id.slice(0, id.indexOf(':')) : null;
}

const core = (id, label, ro, more = {}) => Object.freeze({ id, label, ro, ...more });

/** The core relations, in the order a picker lists them. */
export const CORE_RELATIONS = Object.freeze([
    core('related',         'related to',        null),
    core('part-of',         'part of',           'BFO:0000050', { inverse: 'has-part' }),
    core('has-part',        'has part',          'BFO:0000051', { inverse: 'part-of' }),
    core('precedes',        'precedes',          'BFO:0000063', { inverse: 'preceded-by' }),
    core('preceded-by',     'preceded by',       'BFO:0000062', { inverse: 'precedes' }),
    core('causes',          'causes',            'RO:0002411'),
    core('depends-on',      'depends on',        'RO:0002502'),
    core('derives-from',    'derives from',      'RO:0001000'),
    core('participates-in', 'participates in',   'RO:0000056'),
    core('located-in',      'located in',        'RO:0001025'),
    core('has-input',       'has input',         'RO:0002233', { inverse: 'input-of' }),
    core('input-of',        'input of',          'RO:0002352', { inverse: 'has-input' }),
    core('has-output',      'has output',        'RO:0002234', { inverse: 'output-of' }),
    core('output-of',       'output of',         'RO:0002353', { inverse: 'has-output' }),
]);

const CORE_BY_ID = new Map(CORE_RELATIONS.map((r) => [r.id, r]));

/** What is wrong with one extension's declaration, in words — [] when nothing is. */
function declarationProblems(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return ['A relation is declared as { id, label, inverse?, joins? }'];
    const problems = [];
    for (const key of Object.keys(r)) if (!['id', 'label', 'inverse', 'joins'].includes(key)) problems.push(`'${key}' is not part of a relation (id, label, inverse, joins)`);
    if (!EXTENSION_ID.test(r.id ?? '')) problems.push(`'${r.id}': a domain's relation is '<namespace>:<name>' (e.g. 'script:cuts-to') — core relations are not redeclared`);
    if (typeof r.label !== 'string' || !r.label.trim()) problems.push(`'${r.id}': label is the words it is read as (e.g. 'cuts to')`);
    if (r.inverse !== undefined && !isRelationId(r.inverse)) problems.push(`'${r.id}': inverse is a relation id`);
    if (r.joins !== undefined) {
        const j = r.joins;
        const list = (v) => Array.isArray(v) && v.length && v.every((t) => typeof t === 'string' && t);
        const ok = j && typeof j === 'object' && (Array.isArray(j.pairs) ? j.pairs.length && j.pairs.every((p) => Array.isArray(p) && p.length === 2 && p.every((t) => typeof t === 'string' && t)) : list(j.from) && list(j.to));
        if (!ok) problems.push(`'${r.id}': joins is { pairs: [[fromKind, toKind], …] } or { from: [kinds], to: [kinds] } (as checkJoins takes)`);
    }
    return problems;
}

/**
 * A vocabulary: the core relations and a domain's own. Frozen; build another to change it.
 *
 * @param {{ extensions?: { id: string, label: string, inverse?: string, joins?: object }[], joins?: { [coreId: string]: object } }} [declared]
 *        extensions: the domain's own relations (namespaced); joins: the kinds of node a core relation may join in
 *        this domain (as checkJoins takes) — none: any.
 * @throws when a declaration is malformed, repeated, or names an inverse the vocabulary does not have
 */
export function relations({ extensions = [], joins = {} } = {}) {
    const problems = [];
    const byId = new Map(CORE_BY_ID);
    for (const r of extensions) {
        const wrong = declarationProblems(r);
        if (wrong.length) { problems.push(...wrong); continue; }
        if (byId.has(r.id)) { problems.push(`'${r.id}' is declared twice`); continue; }
        byId.set(r.id, Object.freeze({ id: r.id, label: r.label.trim(), ro: null, ...(r.inverse ? { inverse: r.inverse } : {}), ...(r.joins ? { joins: r.joins } : {}) }));
    }
    for (const r of byId.values()) if (r.inverse && !byId.has(r.inverse)) problems.push(`'${r.id}': its inverse '${r.inverse}' is not in the vocabulary`);
    for (const [id, rule] of Object.entries(joins)) {
        if (!CORE_BY_ID.has(id)) problems.push(`joins: '${id}' is not a core relation (a domain's own relation says its joins in its declaration)`);
        else if (declarationProblems({ id: `x:${id}`, label: id, joins: rule }).length) problems.push(`joins: '${id}' is { pairs } or { from, to } (as checkJoins takes)`);
    }
    if (problems.length) throw new Error(`[graph-headless] relations: ${problems.join('; ')}`);

    const rules = {};
    for (const r of byId.values()) if (r.joins) rules[r.id] = r.joins;
    for (const [id, rule] of Object.entries(joins)) rules[id] = rule;
    const list = Object.freeze([...byId.values()]);
    Object.freeze(rules);

    return Object.freeze({
        /** Whether this is one of its relations. */
        has: (id) => byId.has(id),
        /** The relation, or null. */
        get: (id) => byId.get(id) ?? null,
        /** Every relation: the core ones first, then the domain's, as declared. */
        list: () => list,
        /** The inverse's id, or null. */
        inverseOf: (id) => byId.get(id)?.inverse ?? null,
        /**
         * What is wrong with using this id as a relation, in words — [] when nothing is. A namespaced id this
         * vocabulary does not declare is accepted when `unknownExtensions` is 'keep' (a newer writer's relation, kept
         * and drawn plain by an older reader); refused by default.
         */
        problems(id, { unknownExtensions = 'refuse' } = {}) {
            if (byId.has(id)) return [];
            if (!isRelationId(id)) return [`'${id}' is not a relation id — a core relation, or '<namespace>:<name>'`];
            if (!id.includes(':')) return [`'${id}' is not a relation — one of: ${list.filter((r) => !r.id.includes(':')).map((r) => r.id).join(', ')}, or '<namespace>:<name>'`];
            return unknownExtensions === 'keep' ? [] : [`'${id}' is not a relation of this vocabulary`];
        },
        /** The kinds of node each relation may join, as checkJoins takes them. */
        joinRules: () => rules,
    });
}
