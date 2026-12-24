import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Icon } from "../icon/Icon";
import "./modal.css";

/** A panel over the page. `action` is a button that stays in reach at the top. The browser keeps the keyboard inside and puts focus back afterwards. */
export function Modal({ title, action, onClose, children }: { title: string; action?: ComponentChildren; onClose: () => void; children: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current!.showModal(), []);
  const closed = () => Promise.allSettled(dialog.current!.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).map((a) => a.finished)).then(onClose); // let it fade out first
  return (
    <dialog ref={dialog} class="modal" aria-label={title} closedby="any" onClose={closed}>
      <header><h2>{title}</h2>{action}<button type="button" class="button quiet icon" aria-label="Close" onClick={() => dialog.current!.close()}><Icon name="close" /></button></header>
      <div class="body">{children}</div>
    </dialog>
  );
}
