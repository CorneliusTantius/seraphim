import type { Score } from "../../core/judge/types.ts";
import type { Round } from "../../core/tasks/types.ts";

/** How to do one kind of work. `workspace` is the folder it belongs to, or empty when it holds everywhere; `file` is its SKILL.md, and `version` changes with every change to it. */
export type Skill = { name: string; workspace: string; description: string; text: string; file: string; version: string; scores: Score[] };
/** One that a task opened, as it was then. */
export type Opened = { file: string; version: string };
/** A round with the ones it opened. */
export type Used = Round & { skills?: Opened[] };
