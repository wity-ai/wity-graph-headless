/**
 * graph-headless — public API
 *
 * A headless, ontologically-grounded directed graph library.
 * Zero DOM dependencies — pure state, layout, traversal, and geometry.
 *
 * Layered architecture:
 *
 *   ┌──────────────────────────────────────────────────────────┐
 *   │  Rendering Layer  (DOM mutations + event binding only)   │
 *   ├──────────────────────────────────────────────────────────┤
 *   │  GraphCanvasState  (composed state: store + pan/zoom)    │
 *   │  Single source of truth for all computed canvas state.   │
 *   │  getTransform · getNodeScreenRect · getOverlayAnchor     │
 *   │  getPanTargetForNode · isNodeInViewport · screenToSvg    │
 *   ├──────────────────────────┬───────────────────────────────┤
 *   │  GraphStore              │  PanZoomState                 │
 *   │  (node/edge data+layout) │  (pan, zoom, coord math)      │
 *   ├──────────────────────────┴───────────────────────────────┤
 *   │  GraphAbstract                                           │
 *   │  pure combinatorial graph — vertices + typed edges only  │
 *   │  no coordinates, no geometry, no embedding               │
 *   ├──────────┬───────────────────────────┬───────────────────┤
 *   │  Layout  │  Traversal                │  Geometry         │
 *   ├──────────┴───────────────────────────┴───────────────────┤
 *   │  Ontology  (node-types, link-types — BFO grounded)       │
 *   ├──────────────────────────────────────────────────────────┤
 *   │  Serialization  (serialize → XML, parse → snapshot)      │
 *   ├──────────────────────────────────────────────────────────┤
 *   │  Actors & Session                                        │
 *   │  ActorRegistry · SessionLog · PresenceState              │
 *   │  Independent of graph structure; layered on top.         │
 *   ├──────────────────────────────────────────────────────────┤
 *   │  EventBus  ·  BatchProcessor  (infrastructure)           │
 *   └──────────────────────────────────────────────────────────┘
 *
 * All traversal methods return node[] / edge[] (never uid[]) for consistency.
 * Callers needing UIDs only: result.map(n => n.uid)
 */

// ─── Core ─────────────────────────────────────────────────────────────────────

export { GraphAbstract }       from './core/graph-abstract.js';
export { snapshotDelta, applySnapshotDelta, deltaUids, isEmptyDelta } from './core/snapshot-delta.js';
export { GraphStore }          from './core/graph-store.js';
export { EventBus }            from './core/event-bus.js';
export { SelectionManager }    from './core/selection-manager.js';
export { PlaceholderManager }  from './core/placeholder-manager.js';

// ─── Traversal ────────────────────────────────────────────────────────────────

export {
    getChildren,
    getDescendants,
    getParents,
    getAncestors,
    getRoots,
    getEdgesOfNode,
    getOutgoingEdges,
    getIncomingEdges,
    findCommonParent,
    getDepth,
} from './core/graph-traversal.js';

// ─── Algorithms ──────────────────────────────────────────────────────────────

export {
    propagate,
    reachable,
    shortestPath,
    allPaths,
} from './core/graph-algorithms.js';

// ─── Views, order, joins ─────────────────────────────────────────────────────

export { viewOf, ordered, checkJoins } from './core/graph-view.js';

// ─── Layout ───────────────────────────────────────────────────────────────────

export { computeLayout, computeNodePosition } from './layout/horizontal-tree.js';
export { rectsOverlap, getOverlappingNodes, resolveOverlaps, getNodesAroundPoint } from './layout/spatial.js';
// Arrangements — where a set of boxes goes (grid / row / column; a fan beside an anchor), pure geometry.
export { flowLayout, fanLayout, FLOW_KINDS, FAN_SIDES } from './layout/arrange.js';

// ─── Geometry ─────────────────────────────────────────────────────────────────

export { horizontalLinkPath, computeNodeLinkPath }                           from './geometry/link-path.js';
export { polylinePath, smoothPolylinePath, computePolylinePath }             from './geometry/polyline-path.js';
export { getPortSvgPos, getPortDots, getActiveInputPorts,
         getDefaultOutputPortId, getDefaultInputPortId }                     from './geometry/port-geometry.js';
export { getPanTargetForNode, getFitToContent }                              from './geometry/pan-target.js';

// Spatial point/rect queries — pure bounding-box math, no layout or traversal.
export { getNodeAtPoint, getNodesInRect }                                    from './core/geometry.js';

// ─── Pan/Zoom + Canvas ────────────────────────────────────────────────────────

export { PanZoomState }      from './core/pan-zoom-state.js';
export { GraphCanvasState }  from './core/graph-canvas-state.js';

// ─── Ontology ─────────────────────────────────────────────────────────────────

export {
    NODE_TYPES,
    DEFAULT_NODE_TYPE,
    getNodeTypeConfig,
    getDataSchema,
    registerNodeType,
    patchNodeType,
} from './ontology/node-types.js';

export {
    LINK_TYPES,
    DEFAULT_LINK_TYPE,
    getLinkTypeConfig,
    registerLinkType,
} from './ontology/link-types.js';

// Relations: what an edge means — a vocabulary a domain declares and checks its own edges with (opt-in; edge types
// stay free strings for every graph).
export { CORE_RELATIONS, relations, isRelationId, namespaceOf } from './ontology/relations.js';

// Conditions over the values nodes hold, as data — and seeded chance
export { evaluatePredicate, validatePredicate } from './ontology/predicate.js';
export { seededRandom, seedFrom } from './utils/random.js';

// ─── Actors & Session ─────────────────────────────────────────────────────────
// Independent of graph structure. Layered on top without modifying any core state.
//
// ActorRegistry  — lookup store mapping actorId strings to flexible metadata
//                  (nickname, color, avatar, type, etc.). Plain lookup, no reactivity.
//                  The graph layer carries only the opaque string IDs.
//
// SessionLog     — append-only event log. Auto-captures GraphStore mutations if a store
//                  is provided; also accepts external events via record() (cursors, etc.).
//                  Emits 'session:event' on every append.
//
// PresenceState  — live per-actor snapshot derived from session events.
//                  Maintains cursor positions (SVG space) + active selections per actor.
//                  Emits 'presence:updated' for real-time cursor/highlight rendering.

export { ActorRegistry }  from './core/actor-registry.js';
export { SessionLog }     from './core/session-log.js';
export { PresenceState }  from './core/presence-state.js';

// ─── Serialization ────────────────────────────────────────────────────────────

export { serialize }              from './serializer/serialize.js';
export { parse, setXmlParser }    from './serializer/parse.js';

// ─── Utilities ────────────────────────────────────────────────────────────────

export { BatchProcessor } from './utils/batch-processor.js';
