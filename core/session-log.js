/**
 * SessionLog — append-only event log for a graph session.
 *
 * A session is the raw, complete record of everything that happened on a graph:
 * mutations, interactions, cursor movements, agent actions, external events.
 * The graph itself is a curated projection of semantically significant events.
 * The session is the superset.
 *
 * Design principles:
 *   - Append-only: events are never modified or removed (immutable historical record)
 *   - Independent: works with or without a live GraphStore
 *   - If a GraphStore is provided, auto-captures all mutation events
 *   - Accepts external events via record() — cursors, selections, network events, etc.
 *   - Emits 'session:event' on every append so downstream consumers (PresenceState,
 *     analytics, replay) can react without polling
 *
 * ─── Event schema ─────────────────────────────────────────────────────────────
 *
 *   {
 *     id        {string}       — monotonic session-scoped identifier
 *     type      {string}       — event type string (see types below)
 *     actorId   {string|null}  — who caused this event; null = system / unknown
 *     t         {number}       — when, epoch ms (graph-player's input names it the same: a log plays as recorded)
 *     payload   {object}       — type-specific data (see types below)
 *     cause     {string}       — present only when a deed caused it: that act's id (@wity.ai/dial-act) — a change
 *                                executed, a state declared. Most events have none (a cursor, a reveal, a tick):
 *                                the graph's own time needs no performative; the link is followed where one exists
 *   }
 *
 * ─── Built-in event types ─────────────────────────────────────────────────────
 *
 * Auto-captured from GraphStore (when store option is provided):
 *   'nodes:changed'       payload: { uids: string[] }
 *   'node:removed'        payload: { uid, descendantUids: string[] }
 *   'node:moved'          payload: { uid, x, y }           ← SVG coordinate space
 *   'node:status-changed' payload: { uid, status }
 *   'edges:changed'       payload: { uids: string[] }
 *   'layout:computed'     payload: { nodeCount, edgeCount }
 *
 * Recorded by the presentation layer via record():
 *   'cursor:moved'        payload: { x, y }                ← SVG coordinate space
 *   'selection:changed'   payload: { uids: string[] }
 *   'viewport:panned'     payload: { x, y }
 *   'viewport:zoomed'     payload: { zoom }
 *
 * Any application-defined type string is accepted — the log is open.
 */

import { EventBus } from './event-bus.js';

let _counter = 0;
function nextId() { return `se-${++_counter}`; }

export class SessionLog extends EventBus {
    #events        = [];   // append-only array of event objects
    #unsubscribers = [];   // teardown handles for GraphStore subscriptions

    /**
     * @param {object}      [options]
     * @param {object}      [options.store]    GraphStore instance to auto-subscribe to.
     *                                         All mutation events are captured automatically.
     * @param {string|null} [options.actorId]  Default actorId stamped on auto-captured
     *                                         store events. Override per-record() call as needed.
     */
    constructor(options = {}) {
        super();
        if (options.store) {
            this.#subscribeToStore(options.store, options.actorId ?? null);
        }
    }

    /**
     * Record a single event into the log.
     *
     * This is the primary ingestion point for all event sources:
     * auto-captured store mutations, local cursor tracking, remote network events,
     * agent actions — anything that happened in this session.
     *
     * @param {object}      event
     * @param {string}      event.type
     * @param {object}      [event.payload={}]
     * @param {string|null} [event.actorId=null]
     * @param {number}      [event.t]           When, epoch ms. Defaults to Date.now(). Pass an explicit
     *                                           value when ingesting historical/remote events.
     * @param {number}      [event.timestamp]   The same, as it was named before 0.4.8 — read where t is not given.
     * @param {string}      [event.cause]       The id of the act that caused it, where a deed did.
     * @returns {object}  The stored event (id stamped)
     */
    record({ type, payload = {}, actorId = null, t, timestamp, cause }) {
        const event = { id: nextId(), type, actorId, t: t ?? timestamp ?? Date.now(), payload };
        if (cause != null) event.cause = cause;
        this.#events.push(event);
        this.emit('session:event', event);
        return event;
    }

    /**
     * Query the log with optional filters.
     * Returns a new array — the internal log is never exposed directly.
     *
     * @param {object}      [filters={}]
     * @param {string}      [filters.actorId]    — exact match on actorId
     * @param {string}      [filters.type]       — exact match on event type
     * @param {string}      [filters.typePrefix] — prefix match (e.g. 'node:' matches all node events)
     * @param {number}      [filters.since]      — epoch ms lower bound (inclusive)
     * @param {number}      [filters.until]      — epoch ms upper bound (inclusive)
     * @param {string}      [filters.cause]      — the events one act caused
     * @returns {object[]}
     */
    getEvents(filters = {}) {
        return this.#events.filter(e => {
            if (filters.actorId    != null && e.actorId  !== filters.actorId)          return false;
            if (filters.type       != null && e.type     !== filters.type)             return false;
            if (filters.typePrefix != null && !e.type.startsWith(filters.typePrefix))  return false;
            if (filters.since      != null && e.t < filters.since)                     return false;
            if (filters.until      != null && e.t > filters.until)                     return false;
            if (filters.cause      != null && e.cause !== filters.cause)               return false;
            return true;
        });
    }

    /** @returns {number} Total number of events recorded */
    get size() {
        return this.#events.length;
    }

    /**
     * Unsubscribe from a connected GraphStore and remove all listeners.
     * The historical event log is preserved — call getEvents() after destroy() if needed.
     */
    destroy() {
        this.#unsubscribers.forEach(fn => fn());
        this.#unsubscribers = [];
        this.clear();  // EventBus: removes all registered listeners
    }

    // ─── Private ──────────────────────────────────────────────────────────────

    #subscribeToStore(store, defaultActorId) {
        // Helper: subscribe and return unsubscriber; slim payloads only (no full node objects)
        const sub = (type, mapper) =>
            store.on(type, payload =>
                this.record({ type, payload: mapper(payload), actorId: defaultActorId })
            );

        this.#unsubscribers = [
            // Node mutations
            sub('nodes:changed',
                ({ nodes })              => ({ uids: nodes.map(n => n.uid) })),
            sub('node:removed',
                ({ uid, descendants })   => ({ uid, descendantUids: descendants.map(n => n.uid) })),
            sub('node:moved',
                ({ uid, x, y })          => ({ uid, x, y })),
            sub('node:status-changed',
                ({ uid, status })        => ({ uid, status })),
            // Edge mutations
            sub('edges:changed',
                ({ edges })              => ({ uids: edges.map(e => e.uid) })),
            // Layout
            sub('layout:computed',
                ({ nodes, edges })       => ({ nodeCount: nodes.length, edgeCount: edges.length })),
        ];
    }
}
