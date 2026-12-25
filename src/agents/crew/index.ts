import { markMemories, readMemories } from "../../knowledge/memory/index.ts";
import { addProfileScore, keepFlaw, noteFlaw } from "../profiles/index.ts";
import type { Named } from "../profiles/types.ts";
import { addScore, skillsOf } from "../../knowledge/skills/index.ts";
import type { Used, Work } from "./ask.ts";
import { improveProfile, improveSkills } from "./builder.ts";
import { judge, type Verdict } from "./judge.ts";
import { reviewTask, tidyMemory } from "./librarian.ts";

/** After every finished task: first the judge, then those who put things right. One that fails changes nothing for the others, nor for the task. */
export async function afterTask(work: Work) {
  const could = <T>(what: string, job: Promise<T>) => job.catch((e: Error) => { console.error(`${what} task ${work.id}: ${e.message}`); });
  const opened = new Map(work.rounds.flatMap((r) => r.skills ?? []).map((s) => [s.file, s.version]));
  const verdict = await could("The judge could not look at", judge(work));
  if (verdict) {
    work.rounds.at(-1)!.verdict = { score: verdict.score, why: verdict.why };
    markMemories(work.id, verdict.memories);
  }
  const why = new Map(verdict?.memories.flatMap((m) => (m.helped ? [] : [[m.id, m.why]])));
  const wrong = readMemories().filter((m) => m.workspace && m.workspace === work.workspace && why.has(m.id)).map((m) => ({ ...m, why: why.get(m.id)! })); // a shared one changes only when the person says so
  await Promise.all([could("The librarian could not review", reviewTask(work, wrong)), ...(verdict ? [
    could("The skills could not be looked at after", judgeSkills(work, verdict, opened)),
    could("The profile could not be looked at after", judgeProfile(work, verdict, work.profile, verdict.flaws.agent)),
    could("The main agent could not be looked at after", judgeProfile(work, verdict, work.main, verdict.flaws.main)),
  ] : [])]);
  await could("The memory could not be tidied after", tidyMemory(work));
}

/** The builder is called only if there was something to do better. */
async function judgeSkills(work: Work, verdict: Verdict, opened: Map<string, string>) {
  const used = () => skillsOf(work.workspace).filter((s) => opened.has(s.file));
  for (const { file } of used()) addScore(file, { task: work.id, version: opened.get(file)!, score: verdict.score, why: verdict.why });
  const own = used().filter((s) => s.workspace === work.workspace); // here too
  if (verdict.score < 5 && own.length) await improveSkills(work, verdict, own);
}

/** Of the task's agent, or of the main agent. The builder is called only once a flaw was seen often enough, or when the last change did no good. */
async function judgeProfile({ id, chat, ...work }: Work, { score, why }: Verdict, { name, version }: Used, named?: Named) {
  addProfileScore(chat, name, { task: id, version, score, why });
  const flaw = named && noteFlaw(chat, name, id, named);
  await improveProfile({ id, chat, ...work }, name, flaw).catch((e: Error) => { if (flaw) keepFlaw(chat, name, flaw); throw e; });
}
