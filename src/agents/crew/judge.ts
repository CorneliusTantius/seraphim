import type { Mark } from "../../knowledge/memory/types.ts";
import { describeProfiles, mainOf, profileOf } from "../profiles/index.ts";
import type { Flaw, Named } from "../profiles/types.ts";
import type { Tool } from "../../access/providers/types.ts";
import { aboutWork, ask, record, type Work } from "./ask.ts";

const RULES = `You are the judge: you say how well another agent did a task. You do no other work, you change nothing, and nobody answers questions.
Go by what the person asked for and what came out. Do not take the report's word for it: what the output does not show was not done or not checked, and saying so honestly is better than hiding it. If a later request corrects or complains about earlier work, that work was not good, even if it is put right now; a later request for something new is no complaint.
5: all of it done and checked, nothing the person would want different
4: good, with small things to do better, such as a detour that cost time
3: usable, but a part is missing, wrong or not checked, or the person had to correct it
2: most of it is missing or wrong
1: it did not do what was asked
Be strict and fair: do not mark it down for what it could not know or do. It may have worked by a guide it was given: a mistake in that is not its fault and not its to put right, but time lost over it still costs a point, so name it. Say why in one or two plain sentences: what cost it points and what would have avoided that, so that the next task of this kind goes better.
If it was given memories, facts that others saved from earlier work, say with judge_memory what they did for this task:
helped: the work shows that it went by it, and that saved it time or a mistake, or gave the person what they like without having to ask again
wrong: what came out, or what the person said, shows that it is not true or no longer true
unused: all others, such as one about something else, one that was not needed or not followed, or when you are not sure. Most are, and you can leave those out
Then say with name_flaw where a lost point came from, but only if it was a habit: a way of working that would cost the next tasks points too, whatever they are about.
agent: how the agent went about it, such as reporting something as checked that it never checked
main: how the main agent handed it over. Hold what the person wrote against what the agent was asked, who it was given to and how hard it was said to be: something they said was left out, something they did not say was added, the wrong one got it, or one task was made of what should have been several
It is not a habit when a memory or a guide was wrong, when the agent had no means to do better, or when it was bad luck or something about this one task. Most tasks have none. Say it so that it is true of any task, without names or details from this one. If it is one that was seen before, give its number and do not say it anew.
Give your score once with give_score, then close with the one word Done.`;

export type Verdict = { score: number; why: string; memories: Mark[]; flaws: { agent?: Named; main?: Named } };

export async function judge(work: Work): Promise<Verdict> {
  let verdict: Omit<Verdict, "memories" | "flaws"> | undefined;
  const marks = new Map<number, Mark>(), flaws: Verdict["flaws"] = {}, before = { agent: profileOf(work.chat, work.profile.name).flaws, main: mainOf(work.chat).flaws };
  const give: Tool = {
    name: "give_score", description: "Gives your score.", fields: { score: { about: "A whole number from 1 to 5" }, why: { about: "One or two sentences" } },
    run: async ({ score, why }) => {
      const n = Number(score);
      if (!Number.isInteger(n) || n < 1 || n > 5 || !why?.trim()) throw new Error("Give a whole number from 1 to 5, and say why");
      verdict = { score: n, why: why.trim().slice(0, 600) };
      return "Noted";
    },
  };
  const mark: Tool = {
    name: "judge_memory", description: "Says what a memory did for this task.", fields: { memory: { about: "Its number" }, verdict: { about: "\"helped\", \"wrong\" or \"unused\"" }, why: { about: "One sentence: what shows it" } },
    run: async ({ memory, verdict, why }) => {
      const id = Number(memory);
      if (!work.memories.some((m) => m.id === id)) throw new Error(`It was not given a memory ${memory}`);
      if (verdict === "unused") { marks.delete(id); return "Noted"; } // without this answer, small models call it wrong
      if (!/^(helped|wrong)$/.test(verdict ?? "") || !why?.trim()) throw new Error("Say helped, wrong or unused, and what shows it");
      marks.set(id, { id, helped: verdict === "helped", why: why.trim().slice(0, 300) });
      return "Noted";
    },
  };
  const name: Tool = {
    name: "name_flaw", description: "Names a habit that cost this task a point. At most one for each of the two.",
    fields: { whose: { about: "\"agent\" or \"main\"" }, flaw: { about: "One sentence. Leave out for one that was seen before", optional: true }, seen: { about: "The number of the one seen before", optional: true }, why: { about: "One sentence: what shows it in this task" } },
    run: async ({ whose, flaw, seen, why }) => {
      if (whose !== "agent" && whose !== "main") throw new Error("Say whose it is: agent or main");
      const old = before[whose].find((f) => f.id === Number(seen)), what = old?.what ?? flaw?.trim().slice(0, 300);
      if (seen?.trim() && !old) throw new Error(`There is no flaw ${seen} of the ${whose}`);
      if (!what || !why?.trim()) throw new Error("Say what the flaw is, or its number, and what shows it");
      flaws[whose] = { what, seen: old?.id, why: why.trim().slice(0, 300) };
      return "Noted";
    },
  };
  const given = work.memories.map((m) => `- [${m.id}] ${m.text}`).join("\n");
  await ask({ rules: RULES, ...aboutWork(work, "judge"), about: undefined, tools: [...(given ? [mark] : []), name, give], prompt: `Another agent has finished a task. How well did it do?\n${record(work)}
${handover(work, before)}${given ? `\nThe memories it was given:\n${given}` : ""}` });
  if (!verdict) throw new Error("it gave no score");
  return { ...verdict, memories: [...marks.values()], flaws };
}

/** How it came to the agent, and what was seen of both before. */
function handover({ chat, rounds, profile }: Work, before: { agent: Flaw[]; main: Flaw[] }) {
  const { wrote, level } = rounds.at(-1)!, seen = (flaws: Flaw[]) => flaws.map((f) => `\n- [${f.id}] ${f.what}`).join("") || " none";
  return `It was given to the agent "${profile.name}"${level ? `, as ${level}` : ""}. There are:\n${describeProfiles(chat)}
${wrote ? `What the person had written last, oldest first:\n----------\n${wrote}\n----------\n` : ""}Flaws seen before, of the agent:${seen(before.agent)}\nOf the main agent:${seen(before.main)}`;
}
