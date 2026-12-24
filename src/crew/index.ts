import { markMemories, readMemories } from "../memory/index.ts";
import { addScore, skillsOf } from "../skills/index.ts";
import type { Work } from "./ask.ts";
import { improveSkills } from "./builder.ts";
import { judge, type Verdict } from "./judge.ts";
import { reviewTask } from "./librarian.ts";

/** After every finished task: first the judge, then those who put things right. One that fails changes nothing for the others, nor for the task. */
export async function afterTask(work: Work) {
  const could = <T>(what: string, job: Promise<T>) => job.catch((e: Error) => { console.error(`${what} task ${work.id}: ${e.message}`); });
  const opened = new Map(work.rounds.flatMap((r) => r.skills ?? []).map((s) => [s.file, s.version]));
  const verdict = opened.size || work.memories.length ? await could("The judge could not look at", judge(work)) : undefined; // not without a skill or a memory, since every look costs from the person's plan
  if (verdict) {
    work.rounds.at(-1)!.verdict = { score: verdict.score, why: verdict.why };
    markMemories(work.id, verdict.memories);
  }
  const why = new Map(verdict?.memories.flatMap((m) => (m.helped ? [] : [[m.id, m.why]])));
  const wrong = readMemories().filter((m) => m.workspace && m.workspace === work.workspace && why.has(m.id)).map((m) => ({ ...m, why: why.get(m.id)! })); // a shared one changes only when the person says so
  await Promise.all([could("The librarian could not review", reviewTask(work, wrong)), verdict && could("The skills could not be looked at after", judgeSkills(work, verdict, opened))]);
}

/** The builder is called only if there was something to do better. */
async function judgeSkills(work: Work, verdict: Verdict, opened: Map<string, string>) {
  const used = () => skillsOf(work.workspace).filter((s) => opened.has(s.file));
  for (const { file } of used()) addScore(file, { task: work.id, version: opened.get(file)!, score: verdict.score, why: verdict.why });
  const own = used().filter((s) => s.workspace === work.workspace); // here too
  if (verdict.score < 5 && own.length) await improveSkills(work, verdict, own);
}
