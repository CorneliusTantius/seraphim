import { readFileSync } from "node:fs";
import { join } from "node:path";
import { connectionsFor } from "../../access/connections/index.ts";
import { providers } from "../../access/providers/index.ts";
import type { Conversation, Tool } from "../../access/providers/types.ts";
import { allowedFile, areaOf, within } from "../../access/workspaces/index.ts";
import { Refused } from "../../core/errors.ts";
import { DATA_DIR } from "../../core/paths.ts";
import { middle } from "../../core/text.ts";
import { memoryFor } from "../../knowledge/memory/index.ts";
import { skillFolders, skillsFor, skillsOpened } from "../../knowledge/skills/index.ts";
import type { Used } from "../crew/ask.ts";
import { profileOf } from "../profiles/index.ts";
import { taskInstructions } from "./prompts.ts";
import type { Round, Step, Task } from "./types.ts";

/** Who does a task. `steps` are for the judge, `log` is what the person can follow. */
export type Agent = {
  key: string; conversation: Conversation; memory: ReturnType<typeof memoryFor>; profile: Used;
  place: string; own: boolean; workspace: string;
  steps: string[]; log: Step[];
};

/** For work that needs no project. */
export const ownFolder = (id: number) => join(DATA_DIR, "work", `${id}`);

/** The agent for a new task, or for one from before a restart: that one goes on in the session its SDK kept. To give every task another tool, add it to `also`. */
export function openAgent(task: Task, key: string, place: string, goal: string, save: () => void): Agent {
  const own = place === ownFolder(task.id), area = own ? place : areaOf(place), workspace = own ? task.workspace : area;
  const memory = memoryFor(workspace), connections = connectionsFor(workspace), profile = profileOf(task.workspace, task.profile);
  const steps: string[] = [], log: Step[] = [];
  const conversation = providers[key].open({
    folder: place, area, reads: skillFolders(workspace),
    tools: "coding", also: [progressOf(task), memory.search, ...connections.tools],
    session: task.session, onSession: (id) => { task.session = id; save(); },
    onStep: (step, call) => {
      const short = middle(step, 1500);
      steps.push(short); noteStep(log, short, call); noteSkills(task.rounds.at(-1)!, step, workspace);
    },
    onCompact: memory.compacted,
    instructions: taskInstructions({ place, area, own, profile: profile.text, more: `${own ? "" : guideOf(place, area)}${connections.told}${skillsFor(workspace)}${memory.start(`${task.title} ${goal}`)}` }),
  });
  return { key, conversation, memory, profile, place, own, workspace, steps, log };
}

/** What the project tells agents, so that none can forget to read it. One that is a link out of `area` is left out: the task could not read that itself. */
function guideOf(place: string, area: string) {
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    try {
      const file = allowedFile(name, place);
      if (within(file, area)) return `\n\nThe project's ${name}. It adds to what is said above and takes nothing away from it.\n----------\n${middle(readFileSync(file, "utf8").trim(), 20_000)}\n----------`;
    } catch { /* it has none */ }
  }
  return "";
}

/** Its own word on how far it is stays out: the dots say that. */
function noteStep(log: Step[], step: string, call?: string) {
  const ran = call && log.find((s) => "ran" in s && s.call === call);
  if (ran && "ran" in ran) ran.out = step; // looked for first: what comes out may start with a $ as well
  else if (step.startsWith("$ ") && !step.startsWith("$ progress {")) log.push({ ran: step.slice(2), call });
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

function noteSkills(round: Round, step: string, workspace: string) {
  if (!step.startsWith("$ ")) return;
  const first = skillsOpened(workspace, step).filter((s) => !round.skills?.some((r) => r.file === s.file));
  if (first.length) round.skills = [...round.skills ?? [], ...first];
}
