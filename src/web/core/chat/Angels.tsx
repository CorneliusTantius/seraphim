import { useRef, useState } from "preact/hooks";
import { APP } from "../../../server/core/app";
import type { Shown } from "../../../server/core/chat/types";
import { isOver, seated, stateOf } from "./cards";
import { how } from "./Card";
import { Deck } from "./Deck";
import type { View } from "./Transcript";
import { type Point, spot } from "./springs";
import { useSprings } from "./useSprings";
import "./angels.css";

/** The left half of the lesser angel, with the column in its middle. One eye like the logo, and two wings instead of six. */
const HALF = ["#........", "##.#.....", ".##.#....", "..##.#.##", "##.##.#..", ".####.#.#", "......#..", ".####..##", "##.#.....", "..#......"];
/** Its left wing, eye and right wing, as each moves on its own. */
const PARTS = [[0, 6], [6, 11], [11, 17]].map(([from, to]) => HALF.flatMap((row, y) => [...row, ...[...row].reverse().slice(1)].map((c, x) => (c === "#" && x >= from && x < to ? `M${x} ${y}h1v1h-1z` : ""))).join(""));
/** The six wings of the logo and its eye, each as what to cut off around it: top, right, bottom and left, of 32 pixels. A hair more, or the edge of the next one shows. */
const WINGS = [[0, 16, 20, 0], [0, 0, 20, 16], [12, 23, 12, 0], [12, 0, 12, 23], [20, 16, 0, 0], [20, 0, 0, 16], [12, 9, 12, 9]].map((cut) => `inset(${cut.map((n) => `${n && (n + .35) / .32}%`).join(" ")})`);
/** How many angels there is room for. */
const SEATS = 14;

/** The chat without its text: Seraphim, and an angel for each task until that is concluded. They float on springs. Those at work are lit, and a light runs to them. What they answer is in the cards. */
export function Angels(view: View) {
  const { messages, live, busy } = view, [at, setAt] = useState<{ at: number; past: boolean }>(), open = (at: number, past = false) => setAt({ at, past });
  const seats = useRef<(number | undefined)[]>(Array(SEATS).fill(undefined)), spots = useRef<Point[]>(Array(SEATS).fill({ x: 0, y: 0 })).current, angels = seated(messages, live, seats.current), said = messages.findLast((m) => m.from === "ai" && !m.task);
  const due = messages.filter((m) => stateOf(m, live) === "due"), working = messages.filter((m) => stateOf(m, live) === "working"), over = messages.filter((m) => isOver(m, live));
  angels.forEach((m, i) => { if (m && m.task!.id !== seats.current[i]) spots[i] = spot(m.task!.id, spots.filter((_, j) => j < i ? angels[j] : angels[j] && angels[j].task!.id === seats.current[j])); });
  seats.current = angels.map((m) => m?.task!.id);
  /** At work right now, and not waiting in line. */
  const lit = (m?: Shown) => m && m.task!.state !== "waiting" && stateOf(m, live) === "working";
  const host = useRef<HTMLDivElement>(null);
  useSprings(host, spots);
  return (
    <main class="angels">
      <div ref={host} class="host">
        <svg class="links" aria-hidden="true">
          {angels.map((m, i) => <g key={i} data-link class={lit(m) ? "lit" : undefined}><line />{lit(m) && <line class="run" pathLength={100} style={{ animationDelay: `${i * -.7}s` }} />}</g>)}
        </svg>
        <button type="button" data-n={0} class={busy ? "lead busy" : "lead"} aria-label={said ? `Last answer of ${APP.name}` : APP.name} aria-haspopup="dialog" aria-disabled={!said} onClick={() => said && open(said.id)}>
          {WINGS.map((clipPath, i) => <i key={i} style={{ clipPath, maskImage: "url(/logo.svg)" }} />)}
        </button>
        {angels.map((m, i) => (
          <button key={i} type="button" data-n={i + 1} data-here={m && ""} class={`angel ${lit(m) ? "lit" : ""}`} style={{ "--late": `${i * -1.3}s` }} aria-label={m && `${m.task!.title}: ${how(m.task!)}`} aria-haspopup="dialog" aria-hidden={!m} tabIndex={m ? 0 : -1} onClick={() => m && open(m.id)}>
            <svg viewBox="0 0 17 10" fill="currentColor" aria-hidden="true">{PARTS.map((d) => <path key={d} d={d} />)}</svg>
            {m && <><i class={`light ${lit(m) ? "running" : m.task!.state}`} /><small>{m.task!.title}</small></>}
          </button>
        ))}
      </div>
      <div class="below">
        {!!(due.length || working.length) && (
          <button type="button" class="button" aria-haspopup="dialog" onClick={() => open((due[0] ?? working[0]).id)}>
            {!!due.length && <span><i class="light" />{due.length} to check</span>}{!!working.length && <span><i class="light running" />{working.length} working</span>}
          </button>
        )}
        {!!over.length && <button type="button" class="button quiet" aria-haspopup="dialog" onClick={() => open(over.at(-1)!.id, true)}>{over.length} concluded</button>}
      </div>
      {at && <Deck {...view} {...at} onAt={(id) => open(id, at.past)} onClose={() => setAt(undefined)} />}
    </main>
  );
}
