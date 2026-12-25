import { aboutWork, ask, record } from "../../core/judge/ask.ts";
import type { Work } from "../../core/judge/types.ts";
import type { Tool } from "../../core/providers/types.ts";
import { crewModel } from "../../core/settings/index.ts";
import type { Choice } from "../../core/settings/types.ts";
import { describeWorkspaces } from "../../core/workspaces/index.ts";
import { forget, remember, searchMemory, tidied, untidy } from "./store.ts";
import type { Memory } from "./types.ts";

/** The only one that writes memory. */
const RULES = `You are the librarian: you keep the memory that other agents are given before they start work. You do no other work, and nobody answers questions.
Save a fact only if it will still matter in a month and would save the next agent time or a mistake:
- what the person wants or how they like things done, when they said so as a rule or corrected something
- how a project works, when its README or AGENTS.md leaves it out or gets it wrong, even if a closer look at the code would show it: what to run and how, what goes together, what to watch out for and why
- what turned out to work after something else did not
Do not save:
- what you cannot point to in what you were given. Never guess what the person is like or prefers, and never turn one request into a rule.
- what was done, found or changed this time, or what is only true today: counts, versions, dates, states, open problems
- what the README or AGENTS.md already says, or what a file is about
- failures nobody solved, one-off errors, or that a tool or command "does not work". Save the fix, if there was one.
- passwords, keys, tokens, or where to find them
- how an agent's own tools are called, such as use_connection: every agent is told that
- how to do a whole kind of work, step by step: that is a skill, and others keep those
One subject each, in one to three plain sentences, clear to someone who knows nothing of this work. Name the repo or project it is about, since one workspace can hold several and shares its memory between them. Say why if that helps. Hold the memories you are given against what happened: if one is wrong or no longer true, correct it with replaces. If one is already about the same subject, do not put a second next to it: use replaces with one short text that says all of it that is still true. Do not save what is already there.
Most of the time there is nothing to save. Then save nothing.
Close with one short sentence: what you did, or "Nothing to save."`;

const MOST = 2; // new ones after one task: without this, some models keep a note of everything they read

/** It never sees another workspace. `sharedToo` is for what the person says: only that may change what holds everywhere. `mayForget` says which ones may be taken back. */
const toolsFor = (workspace: string, sharedToo: boolean, did: string[], mayForget?: (id: number) => boolean): Tool[] => {
  let fresh = 0;
  const noted = (run: typeof remember) => async (values: Parameters<typeof remember>[0]) => {
    const adds = run === remember && !values.replaces?.trim() && !sharedToo;
    if (adds && fresh >= MOST) throw new Error(`${MOST} new ones are enough for one task. The rest can only go into one that is there, with replaces.`);
    const done = await run(values, workspace, sharedToo); did.push(done); if (adds) fresh++; return done;
  };
  return [
    {
      name: "remember", description: "Saves a lasting fact, or puts it into the ones that are there.", run: noted(remember),
      fields: {
        text: { about: "The fact" }, ...(sharedToo && workspace ? { where: { about: "\"shared\" only if it holds everywhere. Leave out if it is about this workspace", optional: true } } : {}),
        replaces: { about: "The number of the memory this corrects or adds to, or several if it takes the place of all of them", optional: true },
        different: { about: "\"yes\" once you were told of a similar one and this is another fact", optional: true },
      },
    },
    ...(mayForget ? [{ name: "forget", description: sharedToo ? "Takes back a memory the person no longer wants." : "Takes back one of the memories a judge says are wrong.", fields: { memory: { about: "Its number" } }, run: async (values: Parameters<typeof forget>[0]) => {
      if (!mayForget(Number(values.memory))) throw new Error("The judge did not say that one is wrong, so it stays.");
      return noted(forget)(values);
    } }] : []),
    searchMemory(workspace),
  ];
};

/** After every finished task: goes through all of it, and keeps what is worth keeping. `wrong` are memories the judge says misled it. */
export const reviewTask = (work: Work, wrong: (Memory & { why: string })[]) => ask({
  rules: RULES, ...aboutWork(work, "librarian"),
  tools: toolsFor(work.workspace, false, [], wrong.length ? (id) => wrong.some((m) => m.id === id) : undefined),
  prompt: `Another agent has finished a task. Go through it and keep what is worth keeping. ${work.workspace ? `You save for the workspace ${work.workspace} only.` : "It belongs to no workspace, so what you save is shared: every project gets it."}${wrong.length ? `\nA judge says that these memories are wrong. Check that against the record. If it is so, correct it with replaces, or use forget if nothing true is left of it. If not, leave it.\n${wrong.map((m) => `- [${m.id}] ${m.text}\n  The judge: ${m.why}`).join("\n")}` : ""}\n${record(work)}`,
});

const TIDY = `You are the librarian: you keep the memory that other agents are given before they start work. It has grown long, with several notes on the same subject, and what does not fit is left out. Make it short again. You do no other work, and nobody answers questions.
- Put notes on the same subject into one with merge: a text that says all that is still true and useful, once, in plain sentences. Keep commands, names and numbers exactly. Leave out asides, warnings any good agent would think of, and how it came about.
- Shorten a long one the same way.
- Use forget for what no longer matters: about work that is finished, true only for a while, said in another one, or quickly seen by anyone who looks at the code.
- What the person wants, likes or decided is never lost. If they changed their mind, only the last word counts.
- Add nothing that is not there. When you are not sure whether something still matters, keep it, but short.
Close with one short sentence: what you did.`;
const busy = new Set<string>();

/** After a task, once a workspace has gathered so much that it no longer fits. What goes stays in the database, out of use. */
export async function tidyMemory(work: Work) {
  const { workspace } = work, all = busy.has(workspace) ? [] : untidy(workspace);
  if (!all.length) return;
  busy.add(workspace);
  try {
    await ask({ rules: TIDY, ...aboutWork(work, "librarian"), about: undefined, tools: [
      { name: "merge", description: "Puts one text in the place of one or more memories.", fields: { memories: { about: "Their numbers" }, text: { about: "What stands there instead, at most 800 letters" } },
        run: ({ memories, text }) => {
          if (!/\d/.test(memories ?? "")) throw new Error("Say which ones it takes the place of");
          return remember({ replaces: memories, text }, workspace);
        } },
      { name: "forget", description: "Takes one away.", fields: { memory: { about: "Its number" } },
        run: async (values) => {
          if (all.some((m) => m.id === Number(values.memory) && m.helped)) throw new Error("That one has helped a task, so keep what it says, on its own or in another one");
          return forget(values, workspace);
        } },
    ], prompt: `The memories of the workspace ${workspace}, oldest first. They have ${all.reduce((sum, m) => sum + m.text.length, 0)} letters; try to get well below 6000.\n${all.map((m) => `- [${m.id}]${m.helped ? ` (helped ${m.helped})` : ""} ${m.text}`).join("\n")}` });
    tidied(workspace);
  } finally { busy.delete(workspace); }
}

/** Something the person said in the chat. The answer names what was really saved, so that the main agent cannot claim more. */
export async function fileNote(note: string, picked: Choice, workspace: string) {
  const did: string[] = [];
  const said = await ask({
    rules: RULES, about: note, workspace, picked: crewModel("librarian", workspace, picked),
    tools: toolsFor(workspace, true, did, () => true),
    prompt: `The main agent passes this on from its chat with the person. If they asked for it to be remembered, corrected or forgotten, do so.\n\n${note}\n\n${workspace ? `The chat is that of the workspace below. What is about it or a project in it is saved for it, and only what holds everywhere is shared.` : "There is no workspace, so it is shared."}\n${describeWorkspaces(workspace)}`,
  });
  return `${did.join("\n") || "Nothing was saved or changed."}\nThe librarian says: ${said}`;
}
