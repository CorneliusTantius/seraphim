import type { Shown, TaskCard } from "../../../server/core/chat/types.ts";

export const isOn = (task?: TaskCard) => task?.state === "running" || task?.state === "waiting";

/** Whether the person still has to look at an answer, or it is being worked on. Neither for what they are finished with. One without a task is over once they have seen it. */
export function stateOf(m: Shown, live: number[]): "due" | "working" | undefined {
  if (m.from === "you") return;
  if (!m.task) return m.fresh ? "due" : undefined;
  return isOn(m.task) || live.includes(m.id) ? "working" : m.concluded ? undefined : "due";
}

/** The last card of each task, by its seat. A task keeps its seat. shortcut: with more tasks than seats a newer one takes that of an older one, which is then only in the cards; more seats if that is missed. */
export function seated(messages: Shown[], seats: number): (Shown | undefined)[] {
  const last = new Map(messages.flatMap((m) => (m.task ? [[m.task.id, m] as const] : []))), all: (Shown | undefined)[] = Array(seats).fill(undefined);
  [...last].sort(([a], [b]) => a - b).forEach(([, m], i) => { all[i % seats] = m; });
  return all;
}

/** What the person had written before the answer `id`. */
export const askedFor = (messages: Shown[], id: number) => messages.slice(0, messages.findIndex((m) => m.id === id)).findLast((m) => m.from === "you")?.text;
