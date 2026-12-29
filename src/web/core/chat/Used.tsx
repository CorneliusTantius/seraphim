import type { TaskCard } from "../../../server/core/chat/types";

type By = keyof NonNullable<TaskCard["used"]>;
const names: Record<By, string> = { agent: "Task", main: "Main agent", judge: "Judge", librarian: "Librarian", builder: "Builder" };
const many = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const words = ({ tokens, cost }: { tokens: number; cost?: number }) => `${many.format(tokens)} tokens${cost === undefined ? "" : ` · $${cost.toFixed(cost < 0.1 ? 3 : 2)}`}`;

/** What a task took, in one line that opens for who took it. The sum has no cost if that of one of them is not known. */
export function Used({ task: { used } }: { task: TaskCard }) {
  const parts = (Object.keys(names) as By[]).flatMap((by) => (used?.[by] ? [{ by, ...used[by] }] : []));
  if (!parts.length) return null;
  const all = { tokens: parts.reduce((n, p) => n + p.tokens, 0), cost: parts.every((p) => p.cost !== undefined) ? parts.reduce((n, p) => n + p.cost!, 0) : undefined };
  return (
    <details class="used">
      <summary>Used {words(all)}</summary>
      <dl>{parts.map((p) => <div key={p.by}><dt>{names[p.by]}</dt><dd>{words(p)}</dd></div>)}</dl>
      {all.cost !== undefined && <p>At API prices. On a plan it counts towards your limits instead.</p>}
    </details>
  );
}
