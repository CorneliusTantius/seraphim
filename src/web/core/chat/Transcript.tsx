import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Shown } from "../../../server/core/chat/types";
import { isOn } from "./cards";
import { Message } from "./Message";
import { useSeen } from "./useSeen";

/** What both ways to look at a chat get. `onPick` is a tap on a button under the answer `about`. */
export type View = { messages: Shown[]; live: number[]; busy: boolean; workspace: string; nameOf: (model: string) => string; onPick: (text: string, about: number) => void; onStop: (task: number) => void; onConclude: (id: number, concluded: boolean) => void; onSeen: (ids: number[]) => void };

/** The chat as text, with the cards of the tasks. As `children` what shows while it is empty. */
export function Transcript({ messages, live, busy, workspace, nameOf, onPick, onStop, onConclude, onSeen, children }: View & { children?: ComponentChildren }) {
  const box = useRef<HTMLElement>(null), atEnd = useRef(true);
  const [seen, setSeen] = useState<number[]>([]); // the answers on the screen
  const fresh = messages.flatMap((m) => (m.fresh ? [m.id] : [])), unseen = fresh.filter((i) => !seen.includes(i)), working = messages.flatMap((m) => (isOn(m.task) && !seen.includes(m.id) ? [m.id] : []));

  useLayoutEffect(() => { atEnd.current = true; }, [messages.filter((m) => m.from === "you").length]); // who sends something wants to see it
  useEffect(() => { // follow the answer, unless the reader scrolled up or just opened something
    let opened = false, room = 0; // how far down it went when the page last looked: what came in since is not the reader scrolling up
    const el = box.current!, note = () => { atEnd.current = Math.min(room, el.scrollHeight - el.clientHeight) - el.scrollTop < 40; };
    const grown = new ResizeObserver(() => { room = el.scrollHeight - el.clientHeight; if (opened) { opened = false; note(); } else if (atEnd.current) el.scrollTop = el.scrollHeight; });
    const click = (e: Event) => { const on = e.target as Element; if (on.closest("summary,.fold") && !on.closest("dialog")) opened = true; };
    el.addEventListener("scroll", note); el.addEventListener("click", click); grown.observe(el); grown.observe(el.firstElementChild!);
    return () => { el.removeEventListener("scroll", note); el.removeEventListener("click", click); grown.disconnect(); };
  }, []);

  useEffect(() => {
    const on = new Set<number>(), look = new IntersectionObserver((all) => { for (const e of all) on[e.isIntersecting ? "add" : "delete"](Number((e.target as HTMLElement).dataset.at)); setSeen([...on]); }, { root: box.current, rootMargin: "-24px 0px" });
    for (const el of box.current!.querySelectorAll("[data-at]")) look.observe(el);
    return () => look.disconnect();
  }, [messages.map((m) => m.id).join()]);
  useSeen(fresh.filter((i) => seen.includes(i)), onSeen);
  const jump = () => box.current!.querySelector(`[data-at="${unseen[0] ?? working[0]}"]`)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });

  /** The request the message at `i` belongs to, once every card under it is concluded. The chat leaves it out then, and the popups of its cards show it. */
  const finished = (i: number) => {
    const at = messages.findLastIndex((m, n) => n <= i && m.from === "you"), next = messages.findIndex((m, n) => n > at && m.from === "you"), answers = messages.slice(at + 1, next < 0 ? undefined : next);
    return at >= 0 && answers.length && answers.every((m) => m.concluded) ? messages[at].text : undefined;
  };

  return (
    <>
      <main ref={box} class="talk" tabIndex={0}>
        <div class="column" role="log" aria-label="Chat" aria-busy={busy}>
          {messages.map((m, i) => <Message key={m.id} message={m} workspace={workspace} nameOf={nameOf} finished={finished(i)} live={live.includes(m.id)} onPick={(text) => onPick(text, m.id)} onStop={onStop} onConclude={(concluded) => onConclude(m.id, concluded)} />)}
          {children}
        </div>
      </main>
      {!!(unseen.length || working.length) && <button type="button" class="button away" onClick={jump}>{[working.length && `${working.length} working`, unseen.length && `${unseen.length} new`].filter(Boolean).join(" · ")}</button>}
    </>
  );
}
