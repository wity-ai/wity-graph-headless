import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowLayout, fanLayout, rectsOverlap } from '../index.js';

const boxes = [
    { uid: 'a', x: 300, y: 40, w: 320, h: 120 }, { uid: 'b', x: 100, y: 40, w: 200, h: 300 },
    { uid: 'c', x: 50, y: 500, w: 260, h: 90 }, { uid: 'd', x: 700, y: 200, w: 320, h: 160 },
    { uid: 'e', x: 10, y: 900, w: 100, h: 60 },
];

// what the thoughtbook editor's Arrange gave for these boxes before flowLayout took its place (wity-app arrange-layouts.js)
const BEFORE = {"grid{}":[["b",{"x":10,"y":40}],["a",{"x":370,"y":40}],["d",{"x":730,"y":40}],["c",{"x":10,"y":380}],["e",{"x":370,"y":380}]],"grid{\"gap\":12}":[["b",{"x":10,"y":40}],["a",{"x":342,"y":40}],["d",{"x":674,"y":40}],["c",{"x":10,"y":352}],["e",{"x":342,"y":352}]],"grid{\"cols\":2}":[["b",{"x":10,"y":40}],["a",{"x":370,"y":40}],["d",{"x":10,"y":380}],["c",{"x":370,"y":380}],["e",{"x":10,"y":580}]],"row{}":[["b",{"x":10,"y":40}],["a",{"x":250,"y":40}],["d",{"x":610,"y":40}],["c",{"x":970,"y":40}],["e",{"x":1270,"y":40}]],"row{\"gap\":12}":[["b",{"x":10,"y":40}],["a",{"x":222,"y":40}],["d",{"x":554,"y":40}],["c",{"x":886,"y":40}],["e",{"x":1158,"y":40}]],"row{\"cols\":2}":[["b",{"x":10,"y":40}],["a",{"x":250,"y":40}],["d",{"x":610,"y":40}],["c",{"x":970,"y":40}],["e",{"x":1270,"y":40}]],"column{}":[["b",{"x":10,"y":40}],["a",{"x":10,"y":380}],["d",{"x":10,"y":540}],["c",{"x":10,"y":740}],["e",{"x":10,"y":870}]],"column{\"gap\":12}":[["b",{"x":10,"y":40}],["a",{"x":10,"y":352}],["d",{"x":10,"y":484}],["c",{"x":10,"y":656}],["e",{"x":10,"y":758}]],"column{\"cols\":2}":[["b",{"x":10,"y":40}],["a",{"x":10,"y":380}],["d",{"x":10,"y":540}],["c",{"x":10,"y":740}],["e",{"x":10,"y":870}]]};

test('flow: grid, row, column — as the editor arranged them before', () => {
    for (const kind of ['grid', 'row', 'column']) {
        for (const opts of [{}, { gap: 12 }, { cols: 2 }]) {
            assert.deepEqual([...flowLayout(boxes, kind, opts)], BEFORE[kind + JSON.stringify(opts)], `${kind} ${JSON.stringify(opts)}`);
        }
    }
    assert.equal(flowLayout(boxes.slice(0, 1), 'grid').size, 0);
    assert.equal(flowLayout(boxes, 'tree').size, 0);
});

const rect = (m, b) => ({ ...m.get(b.uid), w: b.w, h: b.h });

test('fan: balanced on the anchor, to its right, in order', () => {
    const anchor = { x: 100, y: 400, w: 300, h: 100 };
    const kids = [{ uid: '1', w: 300, h: 80 }, { uid: '2', w: 300, h: 80 }, { uid: '3', w: 300, h: 80 }];
    const m = fanLayout(anchor, kids);
    assert.equal(m.get('1').x, 460);
    const mid = (m.get('1').y + m.get('3').y + 80) / 2;
    assert.equal(mid, 450, 'centred on the anchor middle');
    assert.ok(m.get('1').y < m.get('2').y && m.get('2').y < m.get('3').y);
});

test('fan: slides to the nearest free place; never over an obstacle; opens further out when boxed in', () => {
    const anchor = { x: 100, y: 400, w: 300, h: 100 };
    const kids = [{ uid: '1', w: 300, h: 80 }, { uid: '2', w: 300, h: 80 }];
    const taken = [{ x: 460, y: 330, w: 300, h: 240 }];
    const m = fanLayout(anchor, kids, { obstacles: taken });
    for (const k of kids) assert.ok(!rectsOverlap(rect(m, k), taken[0]), 'not over what is there');
    assert.equal(m.get('1').x, 460, 'still the first column');
    const wall = [{ x: 420, y: -100000, w: 400, h: 200000 }];
    const out = fanLayout(anchor, kids, { obstacles: wall });
    assert.ok(out.get('1').x > 820, 'a column further out');
    for (const side of ['left', 'down', 'up']) {
        const s = fanLayout(anchor, kids, { side });
        for (const k of kids) assert.ok(!rectsOverlap(rect(s, k), anchor), side);
    }
    assert.equal(fanLayout(anchor, []).size, 0);
});

test('fan in lines: at most perLine in each, further lines further out, each balanced on the anchor', () => {
    const anchor = { x: 100, y: 400, w: 300, h: 100 };
    const kids = Array.from({ length: 6 }, (_, i) => ({ uid: String(i), w: 300, h: 80 }));
    const m = fanLayout(anchor, kids, { perLine: 4 });
    assert.deepEqual([0, 1, 2, 3].map((i) => m.get(String(i)).x), [460, 460, 460, 460], 'the first line');
    assert.deepEqual([4, 5].map((i) => m.get(String(i)).x), [820, 820], 'the next, one line further out');
    const mid = (a, b) => (m.get(a).y + m.get(b).y + 80) / 2;
    assert.equal(mid('0', '3'), 450, 'the first balanced on the anchor');
    assert.equal(mid('4', '5'), 450, 'and the next');
    const all = kids.map((k) => rect(m, k));
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!rectsOverlap(a, b), 'none over another')));
});

test('fan around: lines alternate right and left, each further out on its side', () => {
    const anchor = { x: 1000, y: 400, w: 300, h: 100 };
    const kids = Array.from({ length: 10 }, (_, i) => ({ uid: String(i), w: 300, h: 80 }));
    const m = fanLayout(anchor, kids, { side: 'around', perLine: 4 });
    assert.equal(m.get('0').x, 1360, 'first line: right');
    assert.equal(m.get('4').x, 1000 - 60 - 300, 'second: left');
    assert.equal(m.get('8').x, 1360 + 300 + 60, 'third: right again, further out');
    const all = [anchor, ...kids.map((k) => rect(m, k))];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!rectsOverlap(a, b), 'none over another, nor the anchor')));
    // four or fewer: one line, to the right — as a plain fan
    const few = fanLayout(anchor, kids.slice(0, 3), { side: 'around', perLine: 4 });
    assert.deepEqual([...few], [...fanLayout(anchor, kids.slice(0, 3))]);
    // boxed in on the right: still never over what is there
    const taken = [{ x: 1340, y: 200, w: 400, h: 500 }];
    const t = fanLayout(anchor, kids, { side: 'around', perLine: 4, obstacles: taken });
    for (const k of kids) assert.ok(!rectsOverlap(rect(t, k), taken[0]));
});
