import type { After } from "../modules.ts";
import { addProfileScore, keepFlaw, noteFlaw } from "../profiles/index.ts";
import type { Named } from "../profiles/types.ts";
import { improveProfile } from "./improve.ts";
import { judge } from "./judge.ts";
import type { By, Verdict, Work } from "./types.ts";

/** After every finished task: first the judge, then those who put things right, the modules' `jobs` among them. One that fails changes nothing for the others, nor for the task. `judged` hears that the score is in. */
export async function afterTask(work: Work, jobs: After[], judged: () => Promise<void>) {
  const could = async <T>(cannot: string, run: () => Promise<T>) => { try { return await run(); } catch (e) { console.error(`${cannot} task ${work.id}: ${(e as Error).message}`); } };
  const verdict = await could("The judge could not look at", () => judge(work, jobs.flatMap((j) => j.asks ?? [])));
  if (verdict) { work.rounds.at(-1)!.verdict = { score: verdict.score, why: verdict.why }; await could("No stronger model could take over", judged); }
  const all = (some: "judged" | "last") => jobs.flatMap((j) => { const job = j[some]; return job ? [could(job.cannot, () => job.run(verdict))] : []; });
  await Promise.all([...all("judged"), ...(verdict ? [
    could("The profile could not be looked at after", () => judgeProfile(work, verdict, work.profile, verdict.flaws.agent)),
    could("The main agent could not be looked at after", () => judgeProfile(work, verdict, work.main, verdict.flaws.main)),
  ] : [])]);
  await Promise.all(all("last"));
}

/** Of the task's agent, or of the main agent. The builder is called only once a flaw was seen often enough, or when the last change did no good. */
async function judgeProfile({ id, chat, ...work }: Work, { score, why }: Verdict, { name, version }: By, named?: Named) {
  addProfileScore(chat, name, { task: id, version, model: work.rounds.at(-1)!.model, score, why });
  const flaw = named && noteFlaw(chat, name, id, named);
  await improveProfile({ id, chat, ...work }, name, flaw).catch((e: Error) => { if (flaw) keepFlaw(chat, name, flaw); throw e; });
}
