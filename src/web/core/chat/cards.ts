import type { Shown, TaskCard } from "../../../server/core/chat/types.ts";

export const isOn = (task?: TaskCard) => task?.state === "running" || task?.state === "waiting";

/** Whether the person still has to look at an answer, or it is being worked on. Neither for what they are finished with. One without a task is over once they have seen it. */
export function stateOf(m: Shown, live: number[]): "due" | "working" | undefined {
  if (m.from === "you") return;
  if (!m.task) return m.fresh ? "due" : undefined;
  return isOn(m.task) || live.includes(m.id) ? "working" : m.concluded ? undefined : "due";
}

/** Whether it is a task the person is finished with. */
export const isOver = (m: Shown, live: number[]) => !!m.task && !!m.concluded && !stateOf(m, live);

/** The card of each task the person is not finished with, by its seat. `was` has the tasks as they sat before: those stay, and a new one takes the first free seat. shortcut: without a free one it is only in the cards until another is concluded; more seats if that is missed. */
export function seated(messages: Shown[], live: number[], was: (number | undefined)[]): (Shown | undefined)[] {
  const open = new Map(messages.flatMap((m) => (m.task && stateOf(m, live) ? [[m.task.id, m] as const] : []))), now = was.map((id) => (id !== undefined && open.has(id) ? id : undefined));
  for (const id of [...open.keys()].sort((a, b) => a - b)) if (!now.includes(id) && now.includes(undefined)) now[now.indexOf(undefined)] = id;
  return now.map((id) => (id === undefined ? undefined : open.get(id)));
}

/** What the person had written before the answer `id`. */
export const askedFor = (messages: Shown[], id: number) => messages.slice(0, messages.findIndex((m) => m.id === id)).findLast((m) => m.from === "you")?.text;
