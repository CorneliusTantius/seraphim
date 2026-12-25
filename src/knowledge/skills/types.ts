/** How to do one kind of work. `workspace` is the folder it belongs to, or empty when it holds everywhere; `file` is its SKILL.md, and `version` changes with every change to it. */
export type Skill = { name: string; workspace: string; description: string; text: string; file: string; version: string; scores: Score[] };
/** What the judge gave a task that worked by it, from 1 to 5. */
export type Score = { task: number; version: string; score: number; why: string };
/** One that a task opened, as it was then. */
export type Opened = { file: string; version: string };
