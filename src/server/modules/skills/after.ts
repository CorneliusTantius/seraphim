import type { Verdict, Work } from "../../core/judge/types.ts";
import type { After } from "../../core/modules.ts";
import type { Tool } from "../../core/providers/types.ts";
import { improveSkills, writeSkill } from "./builder.ts";
import { addScore, skillsOf } from "./store.ts";
import type { Used } from "./types.ts";

/** For the judge. */
const RULES = `Say with comes_again if the person will likely want this kind of work again, with other details, and an agent new to it would lose time finding out how: steps in a certain order, commands nobody would guess, something that went wrong first. A release or the same change in one repo after another is such work. A question, a clone, or what any good agent does right at once is not. Most are not.`;

let line: Promise<unknown> = Promise.resolve();
/** The builder does one task after the other: several that end together are often of the same kind, and would each write a skill for it. */
const inTurn = (run: () => Promise<unknown>) => (line = line.then(run, run));

/** The skills a task opened get its score, and are improved if it went less than well. One that went well without any may become a new one. An easy task that went well needs none: a light model can do it already. */
export function afterWork(work: Work): After {
  const opened = new Map(work.rounds.flatMap((r: Used) => r.skills ?? []).map((s) => [s.file, s.version])), fresh = !opened.size && !!work.workspace && work.rounds.at(-1)!.level !== "easy";
  let kind: string | undefined;
  const again: Tool = {
    name: "comes_again", description: "Says that this kind of work will come again.", fields: { kind: { about: "The kind of work, in a few words that fit the next case too" } },
    run: async (values) => { kind = values.kind?.trim().slice(0, 200); return "Noted"; },
  };
  return {
    asks: fresh ? { rules: RULES, tools: [again], told: "" } : undefined,
    judged: { cannot: "The skills could not be looked at after", run: async (verdict) => {
      if (verdict && opened.size) await inTurn(() => judgeSkills(work, verdict, opened));
      if (verdict && kind && verdict.score > 3) await inTurn(() => writeSkill(work, kind!));
    } },
  };
}

/** The builder is called only if there was something to do better. */
async function judgeSkills(work: Work, verdict: Verdict, opened: Map<string, string>) {
  const used = () => skillsOf(work.workspace).filter((s) => opened.has(s.file));
  for (const { file } of used()) addScore(file, { task: work.id, version: opened.get(file)!, model: work.rounds.at(-1)!.model, score: verdict.score, why: verdict.why });
  const own = used().filter((s) => s.workspace === work.workspace); // here too
  if (verdict.score < 5 && own.length) await improveSkills(work, verdict, own);
}
