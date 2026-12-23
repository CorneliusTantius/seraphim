import type { ComponentChildren, Ref } from "preact";
import "./card.css";

type Props = { title: string; status?: string; actions?: ComponentChildren; footer?: ComponentChildren; body?: Ref<HTMLDivElement>; children: ComponentChildren };

// Every card on the page. It owns the size, padding, title and scrolling, so what goes inside sets none of them. The footer does not scroll.
export function Card({ title, status, actions, footer, body, children }: Props) {
  return (
    <section class="card" aria-label={title}>
      <header><h2>{title}</h2><span role="status">{status}</span>{actions}</header>
      <div ref={body} class="body" tabIndex={0}>{children}</div>
      {footer && <footer>{footer}</footer>}
    </section>
  );
}
