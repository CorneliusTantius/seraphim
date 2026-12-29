import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Refused } from "../errors.ts";
import type { By } from "../judge/types.ts";
import { openParts, type Parts } from "../modules.ts";
import { DATA_DIR } from "../paths.ts";
import { profileOf } from "../profiles/index.ts";
import { providers } from "../providers/index.ts";
import type { Conversation, Tool } from "../providers/types.ts";
import { middle } from "../text.ts";
import { allowedFile, areaOf, within } from "../workspaces/index.ts";
import { taskInstructions } from "./prompts.ts";
import type { Step, Task } from "./types.ts";
import { addUsed } from "./used.ts";

/** Who does a task. `steps` are for the judge, `log` is what the person can follow. */
export type Agent = {
  key: string; conversation: Conversation; parts: Parts; profile: By;
  place: string; own: boolean; workspace: string;
  steps: string[]; log: Step[];
};

/** For work that needs no project. */
export const ownFolder = (id: number) => join(DATA_DIR, "work", `${id}`);

/** The agent for a new task, or for one from before a restart: that one goes on in the session its SDK kept. To give every task another tool, add it to `also`, or to a module. */
export function openAgent(task: Task, key: string, place: string, goal: string, save: () => void): Agent {
  const own = place === ownFolder(task.id), area = own ? place : areaOf(place), workspace = own ? task.workspace : area;
  const parts = openParts({ who: "task", workspace, about: `${task.title} ${goal}` }), profile = profileOf(task.workspace, task.profile);
  const steps: string[] = [], log: Step[] = [];
  const conversation = providers[key].open({
    folder: place, area, reads: parts.reads,
    tools: "coding", also: [progressOf(task), ...parts.tools],
    session: task.session, onSession: (id) => { task.session = id; save(); },
    onStep: (step, call) => {
      const short = middle(step, 1500);
      steps.push(short); noteStep(log, short, call); parts.onStep(step, task.rounds.at(-1)!);
    },
    onCompact: parts.compacted, onUse: (used) => addUsed(task.rounds.at(-1)!, "agent", used),
    instructions: taskInstructions({ place, area, own, profile: profile.text, more: `${own ? "" : guideOf(place, area)}${parts.told}` }),
  });
  return { key, conversation, parts, profile, place, own, workspace, steps, log };
}

/** What the project tells agents, so that none can forget to read it. One that is a link out of `area` is left out: the task could not read that itself. */
function guideOf(place: string, area: string) {
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    try {
      const file = allowedFile(name, place);
      if (within(file, area)) return `\n\nThe project's ${name}. Go by it. It takes nothing away from what is said above.\n----------\n${middle(readFileSync(file, "utf8").trim(), 20_000)}\n----------`;
    } catch { /* it has none */ }
  }
  return "";
}

/** Its own word on how far it is stays out: the dots say that. */
function noteStep(log: Step[], step: string, call?: string) {
  const ran = call && log.find((s) => "ran" in s && s.call === call);
  if (ran && "ran" in ran) { ran.out = step; ran.took = Date.now() - ran.at; } // looked for first: what comes out may start with a $ as well
  else if (step.startsWith("$ ") && !step.startsWith("$ progress {")) log.push({ ran: step.slice(2), call, at: Date.now() });
}

/** Lets the agent of a task say how far it is. */
const progressOf = (task: Task): Tool => ({
  name: "progress", description: "Shows the person how far you are: a dot for each step, lit once it is done.",
  fields: { step: { about: "The number of the step you begin now, from 1" }, of: { about: "How many steps this request takes, the last check included: 2 or 3 for something small, 8 at most. Change it if the work turns out different" }, doing: { about: "This step in at most 5 plain words, for someone who does not code, such as \"Making the audio\"" } },
  run: async ({ step, of, doing = "" }) => {
    const all = Number(of), at = Number(step);
    if (![all, at].every(Number.isInteger) || at < 1 || at > all || all > 10) throw new Refused("step and of are whole numbers, step from 1 to of, and of at most 10");
    task.rounds.at(-1)!.progress = { step: at, of: all, doing: middle(doing.trim(), 80) };
    return "Shown";
  },
});
