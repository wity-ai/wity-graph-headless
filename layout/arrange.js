/**
 * Arrangements — where a set of boxes goes, as pure geometry. Domain-agnostic: a box is { uid, x?, y?, w, h } (a card,
 * a thought, a node — whatever the caller lays out); nothing here knows what it stands for. Each returns new top-lefts
 * (Map<uid, { x, y }>) and changes nothing; the caller applies them as its own edit.
 *
 *   flowLayout(boxes, kind, opts)       grid · row · column — the boxes' reading order, from where they already are
 *   fanLayout(anchor, boxes, opts)      boxes spread evenly beside an anchor, balanced on its middle, in the nearest
 *                                       space no obstacle takes (obstacles never move)
 *
 * Collision is spatial.js's rectsOverlap — the one overlap test.
 */

import { rectsOverlap } from './spatial.js';

const DEFAULT_GAP = 40;
const R = Math.round;

/** The kinds of flow. */
export const FLOW_KINDS = ['grid', 'row', 'column'];

/**
 * Boxes in reading order (top→bottom, then left→right), from the group's own top-left: a grid (uniform columns of the
 * widest box, each row as tall as its tallest), a row (side by side) or a column (stacked).
 *
 * @param {{ uid: string, x: number, y: number, w: number, h: number }[]} boxes
 * @param {'grid'|'row'|'column'} kind
 * @param {{ gap?: number, cols?: number }} [opts]  cols: a grid's columns (default: about the square root of the count)
 * @returns {Map<string, { x: number, y: number }>} — empty for fewer than two boxes or a kind not known
 */
export function flowLayout(boxes, kind, opts = {}) {
    const out = new Map();
    if (!Array.isArray(boxes) || boxes.length < 2 || !FLOW_KINDS.includes(kind)) return out;

    const gap = opts.gap ?? DEFAULT_GAP;
    const anchorX = Math.min(...boxes.map((b) => b.x));
    const anchorY = Math.min(...boxes.map((b) => b.y));
    const ordered = [...boxes].sort((a, b) => (a.y - b.y) || (a.x - b.x));

    if (kind === 'column') {
        let y = anchorY;
        for (const b of ordered) { out.set(b.uid, { x: R(anchorX), y: R(y) }); y += b.h + gap; }
    } else if (kind === 'row') {
        let x = anchorX;
        for (const b of ordered) { out.set(b.uid, { x: R(x), y: R(anchorY) }); x += b.w + gap; }
    } else {
        const n = ordered.length;
        const cols = Math.max(1, opts.cols || Math.ceil(Math.sqrt(n)));
        const colW = Math.max(...ordered.map((b) => b.w));
        let y = anchorY;
        for (let start = 0; start < n; start += cols) {
            const row = ordered.slice(start, start + cols);
            let x = anchorX;
            for (const b of row) { out.set(b.uid, { x: R(x), y: R(y) }); x += colW + gap; }
            y += Math.max(...row.map((b) => b.h)) + gap;
        }
    }
    return out;
}

/** The sides a fan opens to. */
export const FAN_SIDES = ['right', 'left', 'down', 'up'];

/** How far a fan looks for free space, and how many rows/columns out it goes. */
const SEARCH_STEPS = 400;
const RINGS = 6;

/**
 * Boxes spread beside an anchor, as a tree's children beside their parent: a column to its right or left (a row
 * below or above it), in the order given, balanced on the anchor's middle. Where obstacles take that place, the fan
 * slides along its column to the nearest free place — down first, then up, alternately, by `spacing` — and, with
 * none near, opens one column further out. Obstacles (and the anchor) are never moved.
 *
 * @param {{ x: number, y: number, w: number, h: number }} anchor
 * @param {{ uid: string, w: number, h: number }[]} boxes
 * @param {{ side?: 'right'|'left'|'down'|'up', gap?: number, spacing?: number,
 *           obstacles?: { x: number, y: number, w: number, h: number }[] }} [opts]
 *   gap: from the anchor to the fan (default 60) · spacing: between the fan's boxes, and kept clear of obstacles (40)
 * @returns {Map<string, { x: number, y: number }>}
 */
export function fanLayout(anchor, boxes, opts = {}) {
    const out = new Map();
    if (!anchor || !Array.isArray(boxes) || !boxes.length) return out;
    const side = FAN_SIDES.includes(opts.side) ? opts.side : 'right';
    const gap = opts.gap ?? 60;
    const spacing = opts.spacing ?? DEFAULT_GAP;
    const across = side === 'right' || side === 'left';   // the fan is a column (else a row)

    // what is in the way, kept `spacing` clear of
    const half = spacing / 2;
    const blocked = [anchor, ...(opts.obstacles ?? [])]
        .filter((o) => o && Number.isFinite(o.x) && Number.isFinite(o.y))
        .map((o) => ({ x: o.x - half, y: o.y - half, w: (o.w ?? 0) + spacing, h: (o.h ?? 0) + spacing }));

    // the fan where it would be with nothing in the way: along its axis, centred on the anchor's middle
    const length = boxes.reduce((s, b) => s + (across ? b.h : b.w), 0) + spacing * (boxes.length - 1);
    const depth = Math.max(...boxes.map((b) => (across ? b.w : b.h)));
    const start = across ? anchor.y + anchor.h / 2 - length / 2 : anchor.x + anchor.w / 2 - length / 2;
    const placeAt = (ring, shift) => {
        let at = start + shift;
        return boxes.map((b) => {
            const off = ring * (depth + gap);
            let x, y;
            if (side === 'right') { x = anchor.x + anchor.w + gap + off; y = at; at += b.h + spacing; }
            else if (side === 'left') { x = anchor.x - gap - off - b.w; y = at; at += b.h + spacing; }
            else if (side === 'down') { y = anchor.y + anchor.h + gap + off; x = at; at += b.w + spacing; }
            else { y = anchor.y - gap - off - b.h; x = at; at += b.w + spacing; }
            return { uid: b.uid, x, y, w: b.w, h: b.h };
        });
    };
    const free = (placed) => placed.every((p) => !blocked.some((o) => rectsOverlap(p, o)));

    for (let ring = 0; ring < RINGS; ring++) {
        for (let i = 0; i <= SEARCH_STEPS; i++) {
            const shift = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * spacing;   // 0, +s, −s, +2s, −2s …
            const placed = placeAt(ring, shift);
            if (free(placed)) {
                for (const p of placed) out.set(p.uid, { x: R(p.x), y: R(p.y) });
                return out;
            }
        }
    }
    // nowhere free near: where it would be with nothing in the way
    for (const p of placeAt(0, 0)) out.set(p.uid, { x: R(p.x), y: R(p.y) });
    return out;
}
