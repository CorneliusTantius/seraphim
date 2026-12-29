import { useEffect, useRef } from "preact/hooks";
import { APP } from "../../../server/core/app";
import type { Shown } from "../../../server/core/chat/types";
import { Icon } from "../../ui/icon/Icon";
import { Markdown } from "../../ui/markdown/Markdown";
import { Modal } from "../../ui/modal/Modal";
import { useTyped } from "../useTyped";
import { Far, how } from "./Card";
import { askedFor, isOn, isOver, stateOf } from "./cards";
import { byOf, Request, Thinking, Under } from "./Message";
import { Steps } from "./Steps";
import type { View } from "./Transcript";
import { Used } from "./Used";
import { useSeen } from "./useSeen";

/** What there is to check and what is at work, or with `past` what is concluded, one card at a time and in the order of the chat. `at` is the message on the card. */
export function Deck({ messages, live, workspace, nameOf, at, past, onAt, onPick, onStop, onConclude, onSeen, onClose }: View & { at: number; past: boolean; onAt: (id: number) => void; onClose: () => void }) {
  const been = useRef(new Set<number>()).current.add(at), ending = useRef(false);
  const cards = messages.filter((m) => m.id === at || (past ? isOver(m, live) : stateOf(m, live)) || (!m.task && been.has(m.id))); // one that is over once it was seen stays until the cards are closed
  const i = cards.findIndex((m) => m.id === at), message = cards[i], back = cards[i - 1], next = cards[i + 1];
  useSeen(message?.fresh ? [at] : [], onSeen);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const to = e.key === "ArrowLeft" ? back : e.key === "ArrowRight" ? next : undefined; if (to && !(e.target as Element).closest("video,audio,pre,.diagram")) onAt(to.id); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [back?.id, next?.id]);
  if (!message) return null; // a new chat was started elsewhere
  const { task, concluded } = message, after = next ?? back, by = task && byOf(task, nameOf);
  const foot = (
    <>
      {task && <p class="state"><i class={`light ${task.state}`} />{concluded ? "Concluded" : how(task)}{task.state !== "running" && <small>{by}</small>}</p>}
      {task?.state === "running" && <Far task={task} by={by!} />}
      <form method="dialog" class="turn">
        {cards.length > 1 && <>
          <button type="button" class="button icon" aria-label="Previous" disabled={!back} onClick={() => onAt(back.id)}><Icon name="back" /></button>
          <span>{i + 1} of {cards.length}</span>
          <button type="button" class="button icon" aria-label="Next" disabled={!next} onClick={() => onAt(next.id)}><Icon name="open" /></button>
        </>}
        {task && (isOn(task) ? <button type="button" class="button quiet" onClick={() => onStop(task.id)}>Stop</button>
          : concluded ? <button type="submit" class="button" onClick={() => { ending.current = true; }}>Reopen</button>
          : !live.includes(at) && <button type={after ? "button" : "submit"} class="button primary" onClick={() => { if (after) { onConclude(at, true); onAt(after.id); } else ending.current = true; }}>Conclude</button>)}
      </form>
    </>
  );
  return (
    <Modal title={task?.title ?? APP.name} page={at} foot={(task || cards.length > 1) && foot} onClose={() => { if (ending.current) onConclude(at, !concluded); onClose(); }}>
      {isOn(task) ? <Steps key={at} id={task!.id} workspace={workspace} /> : <Answer key={at} message={message} asked={askedFor(messages, at)} live={live.includes(at)} workspace={workspace} onPick={(text) => { onPick(text, at); onClose(); }} />}
    </Modal>
  );
}

function Answer({ message, asked, live, workspace, onPick }: { message: Shown; asked?: string; live: boolean; workspace: string; onPick: (text: string) => void }) {
  const text = useTyped(message.text, live), { error, show, task } = message;
  return (
    <>
      {asked && <Request look="asked" text={asked} />}
      {text ? <Markdown text={text} /> : live || (task?.state === "done" && !error && !show) ? <Thinking /> : !error && !show && <p class="dim">No answer</p>}
      <Under message={message} workspace={workspace} onPick={onPick} />
      {task && <div class="by"><Used task={task} /></div>}
    </>
  );
}
