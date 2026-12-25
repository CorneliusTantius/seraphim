import type { Verdict, Work } from "../../core/judge/types.ts";
import type { After } from "../../core/modules.ts";
import { improveSkills } from "./builder.ts";
import { addScore, skillsOf } from "./store.ts";
import type { Used } from "./types.ts";

/** The skills a task opened get its score, and are improved if it went less than well. */
export function afterWork(work: Work): After {
  const opened = new Map(work.rounds.flatMap((r: Used) => r.skills ?? []).map((s) => [s.file, s.version]));
  return { judged: { cannot: "The skills could not be looked at after", run: async (verdict) => { if (verdict) await judgeSkills(work, verdict, opened); } } };
}

/** The builder is called only if there was something to do better. */
async function judgeSkills(work: Work, verdict: Verdict, opened: Map<string, string>) {
  const used = () => skillsOf(work.workspace).filter((s) => opened.has(s.file));
  for (const { file } of used()) addScore(file, { task: work.id, version: opened.get(file)!, score: verdict.score, why: verdict.why });
  const own = used().filter((s) => s.workspace === work.workspace); // here too
  if (verdict.score < 5 && own.length) await improveSkills(work, verdict, own);
}
