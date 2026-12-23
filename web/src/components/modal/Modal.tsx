import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Card } from "../card/Card";
import "./modal.css";

type Props = { title: string; status?: string; actions?: ComponentChildren; mayClose?: () => boolean; onClose: () => void; children: ComponentChildren };

/** A card over the page. The browser keeps the keyboard inside and puts focus back afterwards. `mayClose` can stop it from closing. */
export function Modal({ title, status, actions, mayClose = () => true, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current!.showModal(), []);
  const close = () => { if (mayClose()) dialog.current!.close(); };
  return (
    <dialog ref={dialog} class="modal" aria-label={title} closedby="any" onClose={onClose}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }} // the browser's own Escape closes for sure the second time, without asking
      onCancel={(e) => { if (!mayClose()) e.preventDefault(); }}>
      <Card title={title} status={status} actions={<>{actions}<button type="button" class="button small" onClick={close}>Close</button></>}>{children}</Card>
    </dialog>
  );
}
