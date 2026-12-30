/**
 * What changed between two snapshots of a graph (GraphAbstract#serialise: { version, nodes, edges }), and that change
 * applied — exactly: applySnapshotDelta(a, snapshotDelta(a, b)) is b, nodes and edges in b's order. Pure, on plain
 * snapshots; any graph's (a board's document, a map, a thought map).
 *
 *   snapshotDelta(a, b) → { nodes: { set, drop, order? }, edges: { set, drop, order? } }
 *     set    the nodes / edges new in b or changed since a, whole
 *     drop   the uids of those a had and b has not
 *     order  b's uids in order — only where patching would not already give it (kept in place, new ones after)
 *   applySnapshotDelta(a, delta) → b
 *   deltaUids(delta) → the node and edge uids it touches (what a change was about)
 *   isEmptyDelta(delta) → nothing changed
 */

const same = (x, y) => x === y || JSON.stringify(x) === JSON.stringify(y);

function part(before = [], after = []) {
    const was = new Map(before.map((x) => [x.uid, x]));
    const now = new Set(after.map((x) => x.uid));
    const set = after.filter((x) => !was.has(x.uid) || !same(was.get(x.uid), x));
    const drop = before.filter((x) => !now.has(x.uid)).map((x) => x.uid);
    const patched = patchOrder(before, set, drop);
    const order = after.map((x) => x.uid);
    const d = { set, drop };
    if (patched.length !== order.length || patched.some((uid, i) => uid !== order[i])) d.order = order;
    return d;
}

// the uids in the order patching gives: kept where they were, what is dropped gone, what is new after, as given
function patchOrder(before, set, drop) {
    const gone = new Set(drop), had = new Set(before.map((x) => x.uid));
    return [...before.map((x) => x.uid).filter((uid) => !gone.has(uid)), ...set.map((x) => x.uid).filter((uid) => !had.has(uid))];
}

function apply(before = [], { set = [], drop = [], order } = {}) {
    const byUid = new Map(before.map((x) => [x.uid, x]));
    for (const uid of drop) byUid.delete(uid);
    for (const x of set) byUid.set(x.uid, x);
    const uids = order ?? patchOrder(before, set, drop);
    return uids.map((uid) => {
        const x = byUid.get(uid);
        if (!x) throw new Error(`snapshot delta: ${uid} is in its order but in neither snapshot`);
        return x;
    });
}

export function snapshotDelta(a, b) {
    return { nodes: part(a?.nodes, b?.nodes), edges: part(a?.edges, b?.edges) };
}

export function applySnapshotDelta(a, delta) {
    return { version: a?.version ?? 1, nodes: apply(a?.nodes, delta?.nodes), edges: apply(a?.edges, delta?.edges) };
}

export function deltaUids(delta) {
    const of = (d) => [...(d?.set ?? []).map((x) => x.uid), ...(d?.drop ?? [])];
    return [...new Set([...of(delta?.nodes), ...of(delta?.edges)])];
}

export function isEmptyDelta(delta) {
    const empty = (d) => !d?.set?.length && !d?.drop?.length && !d?.order;
    return empty(delta?.nodes) && empty(delta?.edges);
}
