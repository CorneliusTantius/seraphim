import type { ComponentChildren } from "preact";
import "./bar.css";

/** The line at the top: the name, what belongs next to it, and the page's buttons. */
export const Bar = ({ title, beside, children }: { title: string; beside?: ComponentChildren; children: ComponentChildren }) => <header class="bar"><h1>{title}</h1><div class="beside">{beside}</div>{children}</header>;
