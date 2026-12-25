import { useMemo } from "preact/hooks";
import { markdown } from "./read";
import "./markdown.css";

export function Markdown({ text }: { text: string }) {
  return <div class="markdown">{useMemo(() => markdown(text), [text])}</div>;
}
