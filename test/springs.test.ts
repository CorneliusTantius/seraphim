import assert from "node:assert/strict";
import { test } from "node:test";
import { type Body, type Point, spot, step } from "../src/web/core/chat/springs.ts";

const homes = [{ x: 0, y: 0 }, ...Array.from({ length: 14 }, (_, i) => ({ x: 300 * Math.cos(i), y: 300 * Math.sin(i) }))];
const start = (): Body[] => homes.map(({ x, y }) => ({ x: x * .7, y: y * .7, vx: 0, vy: 0 }));
const run = (all: Body[], seconds: number, held?: { n: number; x: number; y: number }, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) step(all, homes, t, dt, held); return all; };
const off = (all: Body[], from = { x: 0, y: 0 }) => Math.max(...all.map((b, n) => Math.hypot(b.x - homes[n].x - from.x, b.y - homes[n].y - from.y)));

test("they come to their places and only float there, also on a slow phone", () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 30]) assert.ok(off(run(start(), 5, undefined, dt)) < 25, `${dt}`);
});

test("one that is dragged is at the pointer and pulls the middle along a little, and swings back when it is let go", () => {
  const all = run(start(), 5), held = { n: 1, x: homes[1].x + 250, y: homes[1].y };
  run(all, 3, held);
  assert.deepEqual([all[1].x, all[1].y], [held.x, held.y]);
  assert.ok(all[0].x > 10 && all[0].x < 100, `${all[0].x}`);
  assert.ok(off(run(all, 5)) < 25);
});

test("all come along with the middle", () => {
  assert.ok(off(run(start(), 5, { n: 0, x: 200, y: 100 }), { x: 200, y: 100 }) < 25);
});

test("each angel has a spot of its own, away from the middle and from the others, and the same again after a reload", () => {
  const lay = (first: number) => { const all: Point[] = []; for (let i = 0; i < 14; i++) all.push(spot(first + i, all)); return all; };
  for (let first = 0; first < 200; first++) for (const [i, p] of lay(first).entries()) {
    const far = Math.hypot(p.x, p.y);
    assert.ok(far >= .699 && far <= 1.001, "around the middle, and on the screen");
    for (const o of lay(first).slice(0, i)) assert.ok(Math.hypot(o.x - p.x, o.y - p.y) > .25);
  }
  assert.deepEqual(lay(5), lay(5));
  assert.notDeepEqual(lay(5)[0], lay(6)[0]);
});

test("one that flies out does not shake the middle", () => {
  const run = (loose: boolean) => { const all = [{ x: 0, y: 0, vx: 0, vy: 0 }, { x: 0, y: 0, vx: 1800, vy: 0, loose }]; let most = 0; for (let i = 0; i < 60; i++) { step(all, [{ x: 0, y: 0 }, { x: 300, y: 0 }], 0, 1 / 60); most = Math.max(most, Math.abs(all[0].x)); } return most; };
  assert.ok(run(true) < 7, "only its own floating");
  assert.ok(run(false) > 10);
});
