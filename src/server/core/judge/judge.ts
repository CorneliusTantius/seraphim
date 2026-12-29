import type { After } from "../modules.ts";
import { describeProfiles, mainOf, profileOf } from "../profiles/index.ts";
import type { Flaw, Named } from "../profiles/types.ts";
import type { Tool } from "../providers/types.ts";
import { aboutWork, ask, record } from "./ask.ts";
import type { Verdict, Work } from "./types.ts";

const rulesWith = (asks: Asks) => `You are the judge: you say how well another agent did a task. You do no other work, you change nothing, and nobody answers questions.
Go by what the person asked for and what came out. Do not take the report's word for it: what the output does not show was not done or not checked, and saying so honestly is better than hiding it. If a later request corrects or complains about earlier work, that work was not good, even if it is put right now; a later request for something new is no complaint.
5: all of it done and checked, nothing the person would want different
4: good, with small things to do better, such as a detour that cost time
3: usable, but a part is missing, wrong or not checked, or the person had to correct it
2: most of it is missing or wrong
1: it did not do what was asked
Be strict and fair: do not mark it down for what it could not know or do. It may have worked by a guide it was given: a mistake in that is not its fault and not its to put right, but time lost over it still costs a point, so name it. Say why in one or two plain sentences: what cost it points and what would have avoided that, so that the next task of this kind goes better.
${asks.map((a) => `${a.rules}\n`).join("")}Then say with name_flaw where a lost point came from, but only if it was a habit: a way of working that would cost the next tasks points too, whatever they are about.
agent: how the agent went about it, such as reporting something as checked that it never checked
main: how the main agent handed it over. Hold what the person wrote against what the agent was asked, who it was given to and how hard it was said to be: something they said was left out, something they did not say was added, the wrong one got it, or one task was made of what should have been several
It is not a habit when a memory or a guide was wrong, when the agent had no means to do better, or when it was bad luck or something about this one task. Most tasks have none. Say the habit itself in a few words, not the form it took this time: "Leaves out things it could have checked and does not say so" and not "Did not open the attached images". What this task showed goes in the why. If one seen before comes from the same habit, though it looked different there, give its number: only a habit that none of them covers gets new words.
Give your score once with give_score, then close with the one word Done.`;

type Asks = NonNullable<After["asks"]>[];

/** `asks` are what the modules want to know of it too. */
export async function judge(work: Work, asks: Asks): Promise<Verdict> {
  let verdict: Omit<Verdict, "flaws"> | undefined;
  const flaws: Verdict["flaws"] = {}, before = { agent: profileOf(work.chat, work.profile.name).flaws, main: mainOf(work.chat).flaws };
  const give: Tool = {
    name: "give_score", description: "Gives your score.", fields: { score: { about: "A whole number from 1 to 5" }, why: { about: "One or two sentences" } },
    run: async ({ score, why }) => {
      const n = Number(score);
      if (!Number.isInteger(n) || n < 1 || n > 5 || !why?.trim()) throw new Error("Give a whole number from 1 to 5, and say why");
      verdict = { score: n, why: why.trim().slice(0, 600) };
      return "Noted";
    },
  };
  const name: Tool = {
    name: "name_flaw", description: "Names a habit that cost this task a point. At most one for each of the two.",
    fields: { whose: { about: "\"agent\" or \"main\"" }, flaw: { about: "The habit, in one short sentence that fits any task. Leave out for one that was seen before", optional: true }, seen: { about: "The number of the one seen before", optional: true }, why: { about: "One sentence: what shows it in this task" } },
    run: async ({ whose, flaw, seen, why }) => {
      if (whose !== "agent" && whose !== "main") throw new Error("Say whose it is: agent or main");
      const old = before[whose].find((f) => f.id === Number(seen)), what = old?.what ?? flaw?.trim().slice(0, 300);
      if (seen?.trim() && !old) throw new Error(`There is no flaw ${seen} of the ${whose}`);
      if (!what || !why?.trim()) throw new Error("Say what the flaw is, or its number, and what shows it");
      flaws[whose] = { what, seen: old?.id, why: why.trim().slice(0, 300) };
      return "Noted";
    },
  };
  await ask({ rules: rulesWith(asks), ...aboutWork(work, "judge"), about: undefined, tools: [...asks.flatMap((a) => a.tools), name, give], prompt: `Another agent has finished a task. How well did it do?\n${record(work)}
${handover(work, before)}${asks.map((a) => a.told).join("")}` });
  if (!verdict) throw new Error("it gave no score");
  return { ...verdict, flaws };
}

/** How it came to the agent, and what was seen of both before. */
function handover({ chat, rounds, profile }: Work, before: { agent: Flaw[]; main: Flaw[] }) {
  const { wrote, level, up } = rounds.at(-1)!, seen = (flaws: Flaw[]) => flaws.map((f) => `\n- [${f.id}] ${f.what}`).join("") || " none";
  return `It was given to the agent "${profile.name}"${level ? `, as ${level}` : ""}.${up ? " A weaker model did the work before the last request, so score only how all of it stands now." : ""} There are:\n${describeProfiles(chat)}
${wrote ? `What the person had written last, oldest first:\n----------\n${wrote}\n----------\n` : ""}Flaws seen before, of the agent:${seen(before.agent)}\nOf the main agent:${seen(before.main)}`;
}
