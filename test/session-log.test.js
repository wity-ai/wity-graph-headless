import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SessionLog, PresenceState } from '../index.js';

test('an event: when it happened is t — given, or as named before (timestamp), or now', () => {
    const log = new SessionLog();
    const before = Date.now();
    const a = log.record({ type: 'cursor:moved', actorId: 'p1', payload: { x: 1, y: 2 }, t: 100 });
    const b = log.record({ type: 'cursor:moved', actorId: 'p1', payload: { x: 3, y: 4 }, timestamp: 200 });
    const c = log.record({ type: 'selection:changed', actorId: 'p1', payload: { uids: ['n1'] } });
    assert.deepEqual([a.t, b.t], [100, 200]);
    assert.ok(c.t >= before && c.t <= Date.now());
    assert.equal('timestamp' in a, false, 'one name for it');
    assert.equal('cause' in a, false, 'no deed, no cause');
});

test('an event a deed caused names it; the events one act caused are found by it', () => {
    const log = new SessionLog();
    log.record({ type: 'nodes:changed', actorId: 'p1', payload: { uids: ['n1'] }, t: 1, cause: 'act-1' });
    log.record({ type: 'edges:changed', actorId: 'p1', payload: { uids: ['e1'] }, t: 1, cause: 'act-1' });
    log.record({ type: 'cursor:moved', actorId: 'p1', payload: { x: 0, y: 0 }, t: 2 });
    log.record({ type: 'nodes:changed', actorId: 'a1', payload: { uids: ['n2'] }, t: 3, cause: 'act-2' });
    assert.deepEqual(log.getEvents({ cause: 'act-1' }).map((e) => e.type), ['nodes:changed', 'edges:changed']);
    assert.deepEqual(log.getEvents({ since: 2, until: 3 }).map((e) => e.type), ['cursor:moved', 'nodes:changed']);
    assert.deepEqual(log.getEvents({ actorId: 'a1' }).map((e) => e.cause), ['act-2']);
});

test('presence follows the log, whatever its events are named', () => {
    const log = new SessionLog();
    const presence = new PresenceState({ sessionLog: log });
    log.record({ type: 'cursor:moved', actorId: 'p1', payload: { x: 5, y: 6 }, t: 10 });
    assert.deepEqual(presence.getPresence('p1').cursor, { x: 5, y: 6 });
});
