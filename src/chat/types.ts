import type { Choice } from "../settings/types.ts";
import type { Progress } from "../tasks/types.ts";

/** What the main agent can put under its text instead of writing it out. Buttons say what the person would answer, and `connect` names services they can sign in to right there. */
export type Piece =
  | { kind: "buttons"; options: string[] }
  | { kind: "connect"; services: string[] }
  | { kind: "rows"; title?: string; rows: { name: string; value?: string; more?: string }[] }
  | { kind: "bars"; title?: string; bars: { name: string; text: string; value: number }[] }
  | { kind: "files"; title?: string; files: ShownFile[] }
  | { kind: "diagram"; title?: string; svg: string; wide: number };
/** A file as it was when it was shown. Those with a `look` are played or seen in place, any other opens by itself. */
export type ShownFile = { path: string; name: string; size: string; look?: "video" | "image" | "audio" };
/** What the person wrote, or an answer. One with a `task` is that task's card: it is there from the start, and once that round of the task is done the main agent writes the answer on it. `fresh` until the person has seen it, `old` once they have gone on, `picked` is the button they tapped, and `concluded` when they are finished with the card. */
export type Message = { id: number; from: "you" | "ai"; text: string; error?: string; show?: Piece[]; picked?: string; task?: { id: number; round: number }; fresh?: boolean; old?: boolean; concluded?: boolean };
/** What the page needs to know of a task. What it reports is for the main agent. */
export type TaskCard = { id: number; title: string; state: "waiting" | "running" | "done" | "failed" | "stopped"; startedAt: number; endedAt?: number; profile?: string; model: string; thinking: string; progress?: Progress };
export type Shown = Omit<Message, "task"> & { task?: TaskCard };
/** The chat of one workspace. `live` are the answers being written or waiting for their turn. `elsewhere` has the other workspaces where something is going on or came in unseen. `sdk` is the one that keeps this chat; a model of another one cannot continue it. `choice` is the model for the next message. */
export type Chat = { messages: Shown[]; live: number[]; sdk?: string; choice: Choice; elsewhere: Record<string, "working" | "new"> };
