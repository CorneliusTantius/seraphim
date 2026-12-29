import type { Named, Profile } from "../profiles/types.ts";
import type { Round } from "../tasks/types.ts";

/** A finished task, with what its agent ran for the last request. `workspace` is empty for work outside of any. `chat` is the workspace it was started from, `profile` what its agent worked by, and `main` that of the main agent that handed it over. */
export type Work = { id: number; title: string; folder?: string; rounds: Round[]; steps: string[]; workspace: string; chat: string; profile: By; main: By };
export type By = Pick<Profile, "name" | "version">;
/** From 1 to 5, and the habits that cost points. */
export type Verdict = { score: number; why: string; flaws: { agent?: Named; main?: Named } };
/** What the judge gave a task that worked by one `version` of something, on one `model`. Those from before it was noted have none. */
export type Score = { task: number; version: string; model?: string; score: number; why: string };
