import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../../components/icon/Icon";

/** What was typed and not sent, by `draft`, so that it is still there after a look at another chat. */
const drafts = new Map<string, string>();

type Props = { draft: string; busy: boolean; problem?: string; note?: string; onSend: (text: string) => Promise<boolean>; onStop: () => void; children: ComponentChildren };

/** Where the message is written, with what belongs to it as children. */
export function Composer({ draft, busy, problem, note, onSend, onStop, children }: Props) {
  const [text, setText] = useState(drafts.get(draft) ?? "");
  const write = (next: string) => { drafts.set(draft, next); setText(next); };
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (matchMedia("(pointer:fine)").matches) field.current!.focus(); }, []); // on a phone this would open the keyboard
  const send = async () => { if (text.trim() && await onSend(text) && drafts.get(draft) === text) write(""); }; // what was typed meanwhile stays
  return (
    <form class="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {problem && <p class="danger" role="alert">{problem}</p>}
      {note && <p class="dim">{note}</p>}
      <div class="box">
        <textarea ref={field} aria-label="Message" placeholder="Message" rows={1} value={text} onInput={(e) => write(e.currentTarget.value)}
          /* a phone has no shift key to go with enter, so there the button sends */
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches && !e.isComposing) { e.preventDefault(); void send(); } }} />
        <div class="tools">
          {children}
          {busy && !text.trim() ? <button key="stop" type="button" class="button primary icon" aria-label="Stop" onClick={onStop}><Icon name="stop" /></button>
            : <button key="send" type="submit" class="button primary icon" aria-label="Send" disabled={!text.trim()}><Icon name="send" /></button>}
        </div>
      </div>
    </form>
  );
}
