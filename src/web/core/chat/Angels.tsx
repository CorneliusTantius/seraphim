import { useState } from "preact/hooks";
import { APP } from "../../../server/core/app";
import { seated, stateOf } from "./cards";
import { how } from "./Card";
import { Deck } from "./Deck";
import type { View } from "./Transcript";
import "./angels.css";

/** The left half of the lesser angel, with the column in its middle. One eye like the logo, and two wings instead of six. */
const HALF = ["#........", "##.#.....", ".##.#....", "..##.#.##", "##.##.#..", ".####.#.#", "......#..", ".####..##", "##.#.....", "..#......"];
const SHAPE = HALF.flatMap((row, y) => [...row, ...[...row].reverse().slice(1)].map((c, x) => (c === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("");
/** Where they are around the middle, as parts of the way to the edge. In this order, so that few of them are balanced too. */
const SEATS = [[-.6, -.4], [.62, .36], [.58, -.46], [-.62, .44], [-.92, .02], [.94, -.05], [-.22, -.78], [.26, .8], [.2, -.92], [-.3, .86], [-.96, -.8], [.96, .84], [.92, -.86], [-.94, .82]];

/** The chat without its text: Seraphim, and an angel for each task. A light runs to those at work. What they answer is in the cards. */
export function Angels(view: View) {
  const { messages, live, busy } = view, [at, setAt] = useState<number>();
  const angels = seated(messages, SEATS.length), said = messages.findLast((m) => m.from === "ai" && !m.task);
  const due = messages.filter((m) => stateOf(m, live) === "due"), working = messages.filter((m) => stateOf(m, live) === "working");
  const place = (n: number) => `${50 + n * 50}%`;
  return (
    <main class="angels">
      <div class="host">
        <svg class="links" aria-hidden="true">
          {SEATS.map(([x, y], i) => {
            const m = angels[i], state = m && stateOf(m, live), line = { x1: "50%", y1: "50%", x2: place(x), y2: place(y) };
            return <g key={i} class={state}><line {...line} />{state === "working" && m!.task!.state !== "waiting" && <line {...line} class="run" pathLength={100} style={{ animationDelay: `${i * -.7}s` }} />}</g>;
          })}
        </svg>
        <button type="button" class={busy ? "lead busy" : "lead"} aria-label={said ? `Last answer of ${APP.name}` : APP.name} aria-haspopup="dialog" disabled={!said} onClick={() => setAt(said!.id)}><i style={{ maskImage: "url(/logo.svg)" }} /></button>
        {SEATS.map(([x, y], i) => {
          const m = angels[i], state = m && stateOf(m, live), style = { left: place(x), top: place(y) };
          const angel = <svg viewBox="0 0 17 10" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><path d={SHAPE} /></svg>;
          if (!m) return <span key={i} class="angel" style={style}>{angel}</span>;
          return (
            <button key={i} type="button" class={`angel ${state ?? "over"}`} style={style} aria-label={`${m.task!.title}: ${state ? how(m.task!) : "Concluded"}`} aria-haspopup="dialog" onClick={() => setAt(m.id)}>
              {angel}{state && <i class={`light ${state === "working" && m.task!.state !== "waiting" ? "running" : m.task!.state}`} />}<small>{m.task!.title}</small>
            </button>
          );
        })}
      </div>
      {!!(due.length || working.length) && (
        <button type="button" class="button away" aria-haspopup="dialog" onClick={() => setAt((due[0] ?? working[0]).id)}>
          {!!due.length && <span><i class="light" />{due.length} to check</span>}{!!working.length && <span><i class="light running" />{working.length} working</span>}
        </button>
      )}
      {at !== undefined && <Deck {...view} at={at} onAt={setAt} onClose={() => setAt(undefined)} />}
    </main>
  );
}
