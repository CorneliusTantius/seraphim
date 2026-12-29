import type { Used } from "../providers/types.ts";
import type { Helper } from "../settings/types.ts";

/** How far its agent says it is: at which `step` `of` how many, and what that is. */
export type Progress = { step: number; of: number; doing: string };
/** What an agent did, in order: something it wrote, or a command it ran `at` some moment, with what came `out` and how long it `took`, which are missing while it runs. */
export type Step = { said: string } | { ran: string; call?: string; at: number; out?: string; took?: number };
/** What the page shows of a task at work. `earlier` is how many steps were left out because there are many. */
export type Steps = { goal: string; steps: Step[]; earlier: number };
/** What a request took: by its agent, by the main agent that wrote its card, and by the crew that looked at it. */
export type Spent = Partial<Record<"agent" | "main" | Helper, Used>>;
/** One request to a task's agent, and what came of it. `version` is the app's own commit that ran it, so that results from before and after a change to the app can be compared. A module may keep something of its own on it. */
export type Round = {
  /** What a follow-up is called; the first round goes by the title of the task. */
  title?: string;
  goal: string;
  /** What the person wrote last before it, and how hard the main agent said it is. For the judge. */
  wrote?: string; level?: string;
  /** The model of the next level has taken over, because the judge was not content. */
  up?: boolean;
  model: string; thinking: string; version: string;
  startedAt: number; endedAt?: number;
  /** The last thing its agent wrote; once it is done, the report. */
  report: string; error?: string;
  /** Only while it is at work. */
  progress?: Progress;
  /** It only looks and changes nothing, so others may work in the same folder. */
  reads?: boolean;
  used?: Spent;
  /** How well it went, says the judge. */
  verdict?: { score: number; why: string };
};
/** One task is one session: a follow-up is another round with the same agent, which remembers the ones before. Kept for good. */
export type Task = {
  id: number; title: string;
  /** The one whose chat it was started from. */
  workspace: string;
  /** The name of the one its agent works by. */
  profile?: string;
  /** One that waits starts by itself, once there is room and nobody is in its way. */
  state: "waiting" | "running" | "done" | "failed" | "stopped";
  rounds: Round[];
  /** Where it works. Gone when that was a folder of its own and nothing was left in it. */
  folder?: string;
  /** What its SDK keeps its session under, to continue it after a restart. */
  session?: string;
};
