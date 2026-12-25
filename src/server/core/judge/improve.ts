import { changeProfile, isWorse, profileOf, takeBack } from "../profiles/index.ts";
import type { Flaw } from "../profiles/types.ts";
import type { Tool } from "../providers/types.ts";
import { aboutWork, ask } from "./ask.ts";
import type { Work } from "./types.ts";

/** The builder's other job: the only one that changes profiles. */
const RULES = `You look after the profiles of other agents: short texts that say how an agent works, which it is given with every single task. You do no other work, and nobody answers questions.
You are called when tasks show that one falls short. Find the passage it comes from, or the one it belongs to, and put that right with change_profile, in as few words as it takes. It has to be true of any task that agent may get: nothing about one project, no names, no facts, and no steps for one kind of work, since memories and skills are for those. Do not make it stricter than what went wrong asks for, and keep what works.
If the text says it already, make it clearer instead of saying it twice. If no words could have helped, because the agent lacked the means or it was chance, change nothing. A text that grows with every flaw gets worse.
Write for a reader who never saw another version: say what to do, never what was changed.
Close with one short sentence: what you did.`;

/** After a flaw showed up in enough tasks, or when an agent does worse since its profile was changed. */
export async function improveProfile(work: Work, name: string, flaw?: Flaw) {
  const profile = profileOf(work.chat, name), { scores, version, before, last } = profile, worse = isWorse(profile);
  if (profile.name !== name || !(flaw || worse)) return;
  let done = false;
  const once = (run: (values: Record<string, string | undefined>) => void): Tool["run"] => async (values) => {
    if (done) throw new Error("It was changed already. The rest can wait.");
    run(values); done = true;
    return "Changed";
  };
  await ask({ rules: RULES, ...aboutWork(work, "builder"), about: undefined, tools: [
    { name: "change_profile", description: "Replaces one passage of the profile with a better one. Only once, so pick what matters most.",
      fields: { passage: { about: "The passage as it is now, letter by letter. To add something, take the line it belongs to" }, better: { about: "What stands there instead. Leave out to take the passage away", optional: true } },
      run: once((values) => changeProfile(work.chat, name, values, flaw?.what ?? "It did worse since the last change")) },
    ...(worse ? [{ name: "take_back", description: "Brings back the text from before the last change.", fields: {}, run: once(() => takeBack(work.chat, name, "It did worse since the last change")) }] : []),
  ], prompt: `The profile is that of "${name}": ${profile.about}
${flaw ? `A judge saw the same flaw in ${flaw.tasks.length} tasks: ${flaw.what}\n${flaw.tasks.map((t) => `- Task ${t.task}: ${t.why}`).join("\n")}\n` : ""}${worse ? `It has done worse since it was last changed${last?.why ? `, which was because of this: ${last.why}` : ""}. If that change is to blame, use take_back. The text before it:\n----------\n${before}\n----------\n` : ""}Scores of its tasks, oldest first: ${scores.map((s) => `${s.score}${s.version === version ? "" : " (an earlier text)"}`).join(", ") || "none"}
The profile now:
----------
${profile.text}
----------` });
}
