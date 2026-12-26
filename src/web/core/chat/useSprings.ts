import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";
import { type Body, type Point, step } from "./springs";

const MIDDLE: Point = { x: 0, y: 0 };
/** Milliseconds between two that come out, how hard they are thrown, and how near to its place one must be to get its link. */
const APART = 110, THROW = 6, NEAR = 24;

/** Lets what has a `data-n` in the `host` float, and be dragged. 0 is the middle, and each other one comes out of it when it gets `data-here`, and goes back in without. They come one at a time, and get `data-out` here for it; their link gets that once they have arrived. `spots` says where, and may change. The links are the groups in the drawing, in the same order. This writes to the page itself, as going through a render for every frame would be slow. */
export function useSprings(host: RefObject<HTMLElement | null>, spots: Point[]) {
  useLayoutEffect(() => {
    const el = host.current!, nodes = [...el.querySelectorAll<HTMLElement>("[data-n]")], links = [...el.querySelectorAll("g[data-link]")], still = matchMedia("(prefers-reduced-motion:reduce)");
    let size = 0, wide = 0, high = 0, last = 0, frame = 0, next = performance.now() + APART, held: (Point & { n: number }) | undefined, grab: { n: number; from: Point; off: Point } | undefined, dragged = false;
    const measure = () => { size = nodes[0].offsetWidth; wide = el.clientWidth / 2; high = el.clientHeight / 2; };
    measure();
    const all: Body[] = nodes.map(() => ({ ...MIDDLE, vx: 0, vy: 0 }));

    const draw = () => {
      nodes.forEach((node, n) => { node.style.transform = `translate(${all[n].x.toFixed(2)}px,${all[n].y.toFixed(2)}px)`; });
      links.forEach((link, i) => { // it ends before it touches either of them
        const a = all[0], b = all[i + 1], long = Math.hypot(b.x - a.x, b.y - a.y) || 1, x = (b.x - a.x) / long, y = (b.y - a.y) / long, from = Math.min(size * .62, long), to = Math.max(long - size * .22, from);
        for (const line of link.children) for (const [k, v] of [["x1", a.x + x * from], ["y1", a.y + y * from], ["x2", a.x + x * to], ["y2", a.y + y * to]] as const) line.setAttribute(k, v.toFixed(2));
      });
    };
    const move = (now: number) => {
      frame = requestAnimationFrame(move);
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      if (dt <= 0 || document.querySelector("dialog[open]")) return; // nobody sees it behind a popup
      const places = [MIDDLE, ...spots.map(({ x, y }) => ({ x: x * wide, y: y * high }))];
      for (const [i, link] of links.entries()) {
        const { dataset } = nodes[i + 1], here = "here" in dataset;
        if (!here) { delete dataset.out; link.removeAttribute("data-out"); }
        else if (!("out" in dataset)) { if (now >= next || still.matches) { dataset.out = ""; next = now + APART; all[i + 1].vx = places[i + 1].x * THROW; all[i + 1].vy = places[i + 1].y * THROW; } }
        else if (Math.hypot(all[i + 1].x - places[i + 1].x, all[i + 1].y - places[i + 1].y) < NEAR) link.setAttribute("data-out", "");
        all[i + 1].loose = !link.hasAttribute("data-out");
      }
      const homes = places.map((p, n) => ("out" in nodes[n].dataset ? p : MIDDLE));
      if (still.matches) all.forEach((b, n) => Object.assign(b, homes[n], { vx: 0, vy: 0 })); else step(all, homes, now / 1000, dt, held);
      draw();
    };
    draw(); frame = requestAnimationFrame(move);

    const down = (e: PointerEvent) => {
      const node = (e.target as Element).closest<HTMLElement>("[data-n]");
      dragged = false;
      if (!node || e.button) return;
      const n = Number(node.dataset.n);
      grab = { n, from: { x: e.clientX, y: e.clientY }, off: { x: all[n].x - e.clientX, y: all[n].y - e.clientY } };
    };
    const drag = (e: PointerEvent) => {
      if (!grab || still.matches || (!dragged && Math.hypot(e.clientX - grab.from.x, e.clientY - grab.from.y) < 6)) return;
      if (!dragged) { dragged = true; nodes[grab.n].setPointerCapture(e.pointerId); }
      held = { n: grab.n, x: e.clientX + grab.off.x, y: e.clientY + grab.off.y };
    };
    const up = () => { grab = held = undefined; setTimeout(() => { dragged = false; }); };
    const click = (e: Event) => { if (dragged) e.stopPropagation(); }; // letting go is not a tap
    const sized = new ResizeObserver(measure), off = new AbortController(), { signal } = off;
    sized.observe(el);
    el.addEventListener("pointerdown", down, { signal }); el.addEventListener("pointermove", drag, { signal }); el.addEventListener("click", click, { signal, capture: true });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, up, { signal });
    return () => { cancelAnimationFrame(frame); sized.disconnect(); off.abort(); };
  }, []);
}
