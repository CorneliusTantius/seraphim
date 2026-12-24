import type { Choice } from "../settings/types.ts";
import type { Opened } from "../skills/types.ts";

/** How far its agent says it is: at which `step` `of` how many, and what that is. */
export type Progress = { step: number; of: number; doing: string };
/** One request to a task's agent, and what came of it. `version` is the app's own commit that ran it, so that results from before and after a change to the app can be compared. */
export type Round = {
  /** What a follow-up is called; the first round goes by the title of the task. */
  title?: string;
  goal: string; model: string; thinking: string; version: string;
  /** What it was meant to run on, if that failed and the fallback took over. */
  instead?: Choice;
  startedAt: number; endedAt?: number;
  /** The last thing its agent wrote; once it is done, the report. */
  report: string; error?: string;
  /** Only while it is at work. */
  progress?: Progress;
  /** It only looks and changes nothing, so others may work in the same folder. */
  reads?: boolean;
  /** The skills it opened. */
  skills?: Opened[];
  /** How well it went, says the judge. Only if it had a skill or a memory to go by. */
  verdict?: { score: number; why: string };
};
/** One task is one session: a follow-up is another round with the same agent, which remembers the ones before. Kept for good. */
export type Task = {
  id: number; title: string;
  /** The one whose chat it was started from. */
  workspace: string;
  /** One that waits starts by itself, once there is room and nobody is in its way. */
  state: "waiting" | "running" | "done" | "failed" | "stopped";
  rounds: Round[];
  /** Where it works. Gone when that was a folder of its own and nothing was left in it. */
  folder?: string;
  /** What its SDK keeps its session under, to continue it after a restart. */
  session?: string;
};
