import type { ComponentChildren } from "preact";
import "./stats.css";

type Stat = { label: string; value: string | number; tone?: string };

/** A row of key numbers at the top of a card, with room for a button. */
export function Stats({ items, children }: { items: Stat[]; children?: ComponentChildren }) {
  return (
    <dl class="stats">
      {items.map((s) => <div key={s.label}><dt>{s.label}</dt><dd class={s.tone}>{s.value}</dd></div>)}
      {children}
    </dl>
  );
}
