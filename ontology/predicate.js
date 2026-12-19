/**
 * @file ontology/predicate.js
 *
 * A tiny **declarative predicate language** over the values a graph's nodes hold — what a system map's modes and
 * events, a decision's options and a simulation's rules are conditioned on. Deliberately bounded to
 * **propositional logic + a fixed set of bounded graph quantifiers**: decidable,
 * terminating, serializable (a plain data AST), and authorable. It is *not* a
 * general rules engine or a programmable DSL — that boundedness is what keeps it
 * robust.
 *
 * A predicate is plain data:
 *
 *   atom (compare)   { feature, op: '>'|'>='|'<'|'<='|'=='|'!=', value }
 *                    value: { mine: feature } compares with the asker's own — of the things counted or chosen among,
 *                    those cheaper than what I have (ctx.asker)
 *   atom (band)      { feature, in: [min, max] }
 *   connective       { all: [pred, …] } | { any: [pred, …] } | { not: pred }
 *   mode reference    { mode: 'overload' }                     ← composes modes from modes
 *   graph quantifier  { anyNeighbor: pred } | { allNeighbors: pred }
 *                     { anySource: pred }   | { allSources: pred }
 *   count             { count: { of: 'neighbors'|'sources'|<relation>, where?: pred, op, value } }
 *                       a relation: any name the context can follow (ctx.graph.related)
 *   lasting           { since: feature, op, value }            ← how long ago that value last changed
 *   the whole         { measure: name, op, value }             ← a number about all of it, not about one node
 *
 * Evaluation is pure: `evaluatePredicate(pred, ctx)`. The caller supplies the context, so
 * this module never imports a graph or a runtime — keeping it composable and testable.
 *
 *   ctx.state              — the subject's feature values `{ featureId: value }`
 *   ctx.modes              — `{ name: predicate }` (for `{ mode }` references)
 *   ctx.graph.neighbors(uid) / .sources() / .stateOf(uid)   — for quantifiers
 *   ctx.graph.related(uid, name)   — for a count over a relation
 *   ctx.since(uid, feature)        — for lasting
 *   ctx.measure(name)              — for the whole
 *   ctx.self               — the subject's uid (for graph traversal)
 *   ctx.asker              — the values of whoever asks, for { mine }
 * What a context does not supply is not so: the condition is false.
 */

const COMPARATORS = {
    '>':  (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '<':  (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '==': (a, b) => a === b,
    '!=': (a, b) => a !== b,
};

function evalAtom(pred, state, asker) {
    const v = state?.[pred.feature];
    if (v === undefined) return false;
    if (Array.isArray(pred.in)) return v >= pred.in[0] && v <= pred.in[1];
    const cmp = COMPARATORS[pred.op];
    if (!cmp) return false;
    if (!isMine(pred.value)) return cmp(v, pred.value);
    const mine = asker?.[pred.value.mine];
    return mine !== undefined && cmp(v, mine);
}

const isMine = (v) => !!v && typeof v === 'object' && 'mine' in v;

function neighborUids(ctx) {
    return ctx.graph && ctx.self != null ? (ctx.graph.neighbors(ctx.self) ?? []) : [];
}
function sourceUids(ctx) {
    return ctx.graph ? (ctx.graph.sources() ?? []) : [];
}
// what a count is over: the two it always knew, or a relation the context can follow
function countedUids(of, ctx) {
    if (of === 'sources') return sourceUids(ctx);
    // a context that follows no relations counts neighbours, whatever the name — as it always has
    if (of === undefined || of === 'neighbors' || !ctx.graph?.related) return neighborUids(ctx);
    return ctx.self != null ? (ctx.graph.related(ctx.self, of) ?? []) : [];
}
function compareTo(v, { op, value }) {
    const cmp = COMPARATORS[op];
    return v !== undefined && cmp ? cmp(v, value) : false;
}
// Re-root the context at another asset (its state), preserving graph/modes.
function atAsset(ctx, uid) {
    return { ...ctx, self: uid, state: ctx.graph?.stateOf(uid) ?? {} };
}

/**
 * Evaluate a predicate against a context. Pure, decidable, terminating.
 * Unknown/malformed nodes evaluate to `false` (never throws).
 */
export function evaluatePredicate(pred, ctx = {}) {
    if (!pred || typeof pred !== 'object') return false;

    if (Array.isArray(pred.all)) return pred.all.every((p) => evaluatePredicate(p, ctx));
    if (Array.isArray(pred.any)) return pred.any.some((p) => evaluatePredicate(p, ctx));
    if ('not' in pred)           return !evaluatePredicate(pred.not, ctx);

    if ('mode' in pred) {
        const sub = ctx.modes?.[pred.mode];
        if (!sub) return false;
        // Cycle guard — a mode referencing itself (directly or transitively) resolves to false
        // rather than looping.
        const seen = ctx._seen ?? new Set();
        if (seen.has(pred.mode)) return false;
        return evaluatePredicate(sub, { ...ctx, _seen: new Set(seen).add(pred.mode) });
    }

    if ('anyNeighbor' in pred)  return neighborUids(ctx).some((u) => evaluatePredicate(pred.anyNeighbor, atAsset(ctx, u)));
    if ('allNeighbors' in pred) { const ns = neighborUids(ctx); return ns.length > 0 && ns.every((u) => evaluatePredicate(pred.allNeighbors, atAsset(ctx, u))); }
    if ('anySource' in pred)    return sourceUids(ctx).some((u) => evaluatePredicate(pred.anySource, atAsset(ctx, u)));
    if ('allSources' in pred)   { const ss = sourceUids(ctx); return ss.length > 0 && ss.every((u) => evaluatePredicate(pred.allSources, atAsset(ctx, u))); }

    if ('count' in pred) {
        const { of, where } = pred.count;
        let n = 0;
        for (const u of countedUids(of, ctx)) if (where === undefined || evaluatePredicate(where, atAsset(ctx, u))) n++;
        return compareTo(n, pred.count);
    }

    if ('since' in pred)   return ctx.self != null ? compareTo(ctx.since?.(ctx.self, pred.since), pred) : false;
    if ('measure' in pred) return compareTo(ctx.measure?.(pred.measure), pred);

    if ('feature' in pred) return evalAtom(pred, ctx.state, ctx.asker);

    return false;
}

/**
 * Validate a predicate. Never throws — returns `[{ path, message }]` (empty = valid).
 * `ctx.featureExists(featureId)`, `ctx.modeExists(name)` and `ctx.relationExists(name)` are optional reference checks.
 * `ctx.sinceExists(name)`, `ctx.measureExists(name)` and `ctx.mineExists(name)` say that the context answers `since`,
 * `measure` and `{ mine }`, and for what:
 * without them, those conditions are not ones here.
 */
export function validatePredicate(pred, ctx = {}, path = 'predicate') {
    const errors = [];
    const add = (p, m) => errors.push({ path: p, message: m });
    const recurse = (p, pth) => errors.push(...validatePredicate(p, ctx, pth));

    if (!pred || typeof pred !== 'object') { add(path, 'predicate must be an object'); return errors; }

    if (Array.isArray(pred.all)) { pred.all.forEach((p, i) => recurse(p, `${path}.all[${i}]`)); return errors; }
    if (Array.isArray(pred.any)) { pred.any.forEach((p, i) => recurse(p, `${path}.any[${i}]`)); return errors; }
    if ('not' in pred)           { recurse(pred.not, `${path}.not`); return errors; }

    if ('mode' in pred) {
        if (ctx.modeExists && !ctx.modeExists(pred.mode)) add(path, `unknown mode: ${pred.mode}`);
        return errors;
    }

    for (const q of ['anyNeighbor', 'allNeighbors', 'anySource', 'allSources']) {
        if (q in pred) { recurse(pred[q], `${path}.${q}`); return errors; }
    }
    if ('count' in pred) {
        if (!COMPARATORS[pred.count?.op]) add(path, `count: unknown operator '${pred.count?.op}'`);
        const of = pred.count?.of;
        if (of !== undefined && of !== 'neighbors' && of !== 'sources' && ctx.relationExists && !ctx.relationExists(of)) add(path, `count: unknown relation '${of}'`);
        if (pred.count?.where !== undefined) recurse(pred.count.where, `${path}.count.where`);
        return errors;
    }
    // only where the context can answer them: elsewhere they would be saved and never be so
    for (const [key, exists] of [['since', ctx.sinceExists], ['measure', ctx.measureExists]]) {
        if (!(key in pred) || !exists) continue;
        if (!exists(pred[key])) add(path, `${key}: nothing here is called '${pred[key]}'`);
        if (!COMPARATORS[pred.op]) add(path, `${key}: unknown operator '${pred.op}'`);
        if (typeof pred.value !== 'number') add(path, `${key}: value must be a number`);
        return errors;
    }

    if ('feature' in pred) {
        if (ctx.featureExists && !ctx.featureExists(pred.feature)) add(path, `unknown feature: ${pred.feature}`);
        if (!Array.isArray(pred.in) && !COMPARATORS[pred.op]) add(path, `atom needs a valid op or 'in' band`);
        // likewise only where there is an asker to compare with
        if (isMine(pred.value) && !ctx.mineExists?.(pred.value.mine)) add(path, `mine: whoever asks has no '${pred.value.mine}'`);
        return errors;
    }

    add(path, 'unrecognised predicate node');
    return errors;
}
