import type { ComponentChildren } from "preact";
import "./fold.css";

/** One line that opens to show the rest. */
export function Fold({ head, children }: { head: ComponentChildren; children: ComponentChildren }) {
  return <details class="fold"><summary>{head}</summary><div>{children}</div></details>;
}
