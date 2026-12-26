export type Point = { x: number; y: number };
/** A `loose` one is on its way out or back in, and does not pull on the middle, which would shake it. */
export type Body = Point & { vx: number; vy: number; loose?: boolean };

/** How hard each is drawn to its place, how much the angels pull on the middle, and what slows them down. With these they swing past once, softly. */
const HOLD = 60, PULL = 9, SLOW = 9;
/** Where one floats around its place, each at its own pace. */
const sway = (n: number, t: number): Point => ({ x: 6 * Math.sin(t * (.5 + .07 * (n % 5)) + n * 2.4), y: 6 * Math.cos(t * (.6 + .06 * (n % 4)) + n * 1.7) });

/** Moves all of them on by `dt` seconds. The first is the middle, and the others hang on it by springs, so they come along when it is dragged. `held` is at the pointer. */
export function step(all: Body[], homes: Point[], t: number, dt: number, held?: Point & { n: number }): void {
  const mid = { x: all[0].x, y: all[0].y }, pull = { x: 0, y: 0 };
  all.forEach((b, n) => { if (n && !b.loose) for (const k of ["x", "y"] as const) pull[k] += b[k] - mid[k] - homes[n][k]; });
  all.forEach((b, n) => {
    if (held?.n === n) { // it keeps its speed when it is let go
      b.vx = Math.max(-1500, Math.min(1500, (held.x - b.x) / dt)); b.vy = Math.max(-1500, Math.min(1500, (held.y - b.y) / dt));
      b.x = held.x; b.y = held.y;
      return;
    }
    const at = sway(n, t), hold = HOLD * (1 - .06 * (n % 5)); // not all alike, or they would move as one
    b.vx += (hold * (homes[n].x + at.x + (n ? mid.x : 0) - b.x) + (n ? 0 : PULL * pull.x) - SLOW * b.vx) * dt;
    b.vy += (hold * (homes[n].y + at.y + (n ? mid.y : 0) - b.y) + (n ? 0 : PULL * pull.y) - SLOW * b.vy) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
  });
}

/** A number from 0 to 1 that looks random, but is the same each time for the same two. */
const random = (a: number, b: number) => { const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return n - Math.floor(n); };

/** Where the angel of a task floats, as parts of the way from the middle to the edges: anywhere around it, near or far, with room to the `others`. When it gets tight, the best there is. */
export function spot(task: number, others: Point[]): Point {
  let best: Point = { x: 0, y: 0 }, most = -1;
  for (let i = 0; i < 60 && most < .62; i++) {
    const turn = random(task, i) * 2 * Math.PI, far = .7 + .3 * random(task, i + .5), p = { x: Math.cos(turn) * far, y: Math.sin(turn) * far };
    const room = Math.min(...others.map((o) => Math.hypot(o.x - p.x, o.y - p.y)), 9);
    if (room > most) { best = p; most = room; }
  }
  return best;
}
