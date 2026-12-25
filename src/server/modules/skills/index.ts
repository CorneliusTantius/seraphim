import { Refused } from "../../core/errors.ts";
import type { Module } from "../../core/modules.ts";
import type { Tool } from "../../core/providers/types.ts";
import { modelsFor } from "../../core/settings/index.ts";
import { continueTask } from "../../core/tasks/index.ts";
import { afterWork } from "./after.ts";
import { buildSkill } from "./builder.ts";
import { deleteSkill, listSkills, readSkills, skillFolders, skillsFor, skillsOpened } from "./store.ts";
import type { Used } from "./types.ts";

const MAIN = `
Skills are guides for a kind of work, and every task finds the ones that fit by itself. When the person wants the work of a task kept that way, such as "make this a skill", use make_skill with its number. When they explain how a kind of work is done, step by step, or want a skill changed, use make_skill without one. A single rule or wish is for remember. After a task that used a skill, a judge scores it and the skill is improved if need be, all by itself. They read and delete skills in Settings > Skills.`;

/** Asks the agent of a finished task to write down how such work is done. `note` is what the person said about it. */
const guideWanted = (note: string) => `The person wants what you did here kept as a skill, so that work of this kind goes faster and better next time.${note ? ` They said: ${note}` : ""}
Your last message is the guide itself and nothing else, for an agent that has never done this and gets another case of it, not this one again. At most two pages: when to use it, the steps in order with the exact commands, how to check the result, what went wrong here and how to avoid it, and what the person asked for or corrected. Name the files here that are worth copying or looking at, with their full paths. Leave out what any good agent does anyway, what was only true this time, and passwords or keys.`;

/** Has the agent of a finished task write down how such work is done, which the builder then makes a skill of. Only that agent still knows what went wrong on the way. */
export function makeSkill({ task, note = "" }: Record<string, string | undefined>, chat: string) {
  const said = note.trim();
  return continueTask({ task, title: "Make it a skill", only_reads: "yes", goal: guideWanted(said) }, chat, undefined, (draft, { picked, workspace, stop }) => buildSkill({ draft, note: said }, picked, workspace, stop));
}

const makerFor = (workspace: string): Tool => ({
  name: "make_skill", description: "Has a skill made or changed. Only when the person asks for it.",
  fields: {
    task: { about: "The number of the finished task whose work it is about, from list_tasks. That runs as a follow-up of the task and returns at once. Leave out when it is about what they said", optional: true },
    note: { about: "What they said about it, in their own words: how the work is done, what to change, or that it holds for every workspace. Needed without a task", optional: true },
  },
  run: async (values) => {
    if (values.task?.trim()) return makeSkill(values, workspace);
    if (!values.note?.trim()) throw new Refused("Say what the person wants the skill to be");
    return buildSkill({ note: values.note }, modelsFor(workspace), workspace);
  },
});

/** Guides for kinds of work, kept by the builder. */
export const skills: Module = {
  name: "skills",
  open({ who, workspace }) {
    if (who === "main") return { told: MAIN, tools: [makerFor(workspace), { name: "list_skills", description: "The skills tasks of this chat can use.", fields: {}, run: async () => listSkills(workspace) }] };
    if (who === "helper") return {};
    return {
      told: skillsFor(workspace), reads: skillFolders(workspace), after: afterWork,
      onStep(step, round: Used) {
        if (!step.startsWith("$ ")) return;
        const first = skillsOpened(workspace, step).filter((s) => !round.skills?.some((r) => r.file === s.file));
        if (first.length) round.skills = [...round.skills ?? [], ...first];
      },
    };
  },
  api: { "GET /api/skills": readSkills, "POST /api/skills/delete": deleteSkill },
};
