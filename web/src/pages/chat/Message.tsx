import { useState } from "preact/hooks";
import type { Shown } from "../../../../src/chat/types";
import { Markdown } from "../../components/markdown/Markdown";
import { Modal } from "../../components/modal/Modal";
import { gist, opening, points } from "../../lib/markdown";
import { useTyped } from "../../lib/useTyped";
import { Card } from "./Card";
import { Pieces } from "./Pieces";

type Props = { message: Shown; nameOf: (model: string) => string; finished?: string; live: boolean; onPick: (text: string) => void; onStop: (id: number) => void; onConclude: (concluded: boolean) => void };

/** The answer about a task opens over the chat. Of a long one without a task only the start stays once the person has gone on. Both keep a long chat easy to look through. */
export function Message({ message, nameOf, finished, live, onPick, onStop, onConclude }: Props) {
  const text = useTyped(message.text, live), [open, setOpen] = useState(false);
  if (message.from === "you") return finished ? null : <Request look="message you" text={message.text} />;
  const { id, old, error, show = [], task, concluded } = message, start = gist(message.text), said = !!text || !!show.length || !!error;
  const pieces = <>{error && <p class="danger">{error}</p>}{!!show.length && <Pieces show={show} picked={message.picked} onPick={(answer) => { setOpen(false); onPick(answer); }} />}</>;
  const dots = <span class="dots" role="status" aria-label="Thinking"><i /><i /><i /></span>;
  const told = !!show.length && message.text.trim().split("\n").every((l, i) => i < 3 && /^[-*] .{1,40}$/.test(l)); // the card has room for all of it, so it is not said twice
  const conclude = !live && <button type="button" class="button" onClick={() => { setOpen(false); onConclude(!concluded); }}>{concluded ? "Reopen" : "Conclude"}</button>;
  const instead = message.by && <p class="by">Answered by {nameOf(message.by)}, your fallback</p>, by = task && `${nameOf(task.model)}${task.thinking && ` · ${task.thinking}`}${task.instead ? `, since ${nameOf(task.instead)} failed` : ""}`;
  if (task) return (
    <>
      <Card at={id} task={task} by={by!} concluded={concluded} onOpen={() => setOpen(true)} onStop={() => onStop(task.id)}>
        {(said || live) && (text ? points(text).map((p) => <span key={p}>{p}</span>) : live ? dots : error ?? "Tap to see it")}
      </Card>
      {open && <Modal title={task.title} action={conclude} onClose={() => setOpen(false)}>{finished && <Request look="asked" text={finished} />}{text ? !told && <Markdown text={text} /> : live && dots}{pieces}<p class="by">{by}</p></Modal>}
    </>
  );
  const long = old && !!start && (message.text.length > 300 ? start !== message.text.trim() : !!show.length), folded = long && !open;
  return (
    <div class="message ai" data-at={id}>
      {text ? <Markdown text={folded ? start : text} /> : live ? dots : !said && <span class="dim">No answer</span>}
      {!folded && pieces}
      {!folded && instead}
      {long && <button type="button" class="button quiet fold" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button>}
    </div>
  );
}

/** What the person wrote. Of a long one, such as a pasted prompt, only the start shows until they open it. */
function Request({ look, text }: { look: string; text: string }) {
  const [open, setOpen] = useState(false), start = opening(text);
  return (
    <div class={look}>
      <div>{open ? text : start}</div>
      {start !== text && <button type="button" class="button quiet fold" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button>}
    </div>
  );
}
