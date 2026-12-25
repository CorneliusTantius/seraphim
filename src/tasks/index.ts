import { execFile } from "node:child_process";
import { mkdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { APP } from "../core/app.ts";
import { connectionsFor } from "../connections/index.ts";
import { Refused } from "../core/errors.ts";
import { readJson, saveJson } from "../core/json.ts";
import { DATA_DIR, SOURCE } from "../core/paths.ts";
import { middle } from "../core/text.ts";
import { buildSkill } from "../crew/builder.ts";
import type { Used } from "../crew/ask.ts";
import { afterTask } from "../crew/index.ts";
import { memoryFor } from "../memory/index.ts";
import { mainOf, pickProfile, profileOf } from "../profiles/index.ts";
import { providers, split } from "../providers/index.ts";
import { readSettings } from "../settings/index.ts";
import type { Choice } from "../settings/types.ts";
import { skillFolders, skillsFor, skillsOpened } from "../skills/index.ts";
import { allowedFolder, areaOf, folderToWorkIn, isOwnSource, isWorkspace, within } from "../workspaces/index.ts";
import type { Conversation, Tool } from "../providers/types.ts";
import { pickModel } from "./model.ts";
import type { Round, Step, Steps, Task } from "./types.ts";

const FILE = "tasks.json";
const tasks = readJson<Task[]>(FILE, []);
const cutOff = tasks.filter((t) => t.state === "running" || t.state === "waiting");
for (const t of cutOff) { t.state = "stopped"; t.rounds.at(-1)!.error = `${APP.name} was restarted`; }
type Agent = { key: string; conversation: Conversation; memory: ReturnType<typeof memoryFor>; profile: Used; place: string; own: boolean; workspace: string; steps: string[]; log: Step[] };
const agents = new Map<number, Agent>();
const running = new Map<number, AbortController>();
let line: { task: Task; start: () => void }[] = []; // those that wait, first come first served
const goesOn = (task: Task) => !!task.session || agents.has(task.id); // one whose model never answered has no session yet
const save = () => saveJson(FILE, tasks);
let told = (_: Task) => {};
/** Hears of every task that is new, goes on or ends, and first of those that a restart cut off. One the person stopped has no error. */
export const onTask = (listener: typeof told) => { told = listener; cutOff.splice(0).forEach(told); };

export const readTasks = (): readonly Task[] => tasks;

export const describeTasks = (workspace: string) => tasks.filter((t) => t.workspace === workspace).slice(-10).map((t) =>
  [`Task ${t.id} "${t.title}"${t.profile ? ` (${t.profile})` : ""}: ${t.state}${goesOn(t) ? "" : ", cannot be continued"}`, t.folder && `in ${t.folder}`, ...t.rounds.slice(-3).flatMap((r) => [`Asked: ${r.goal}`, `Model: ${r.model} ${r.thinking}`, r.error && `Error: ${r.error}`, `Report: ${middle(r.report, 1500) || "none yet"}`, r.verdict && `A judge gave it ${r.verdict.score} of 5: ${r.verdict.why}`])].filter(Boolean).join("\n")).join("\n\n") || "No tasks yet";

/** Starts a task with an agent of its own and returns without waiting for it. The text is for the main agent of `workspace`, which asked. `wrote` is what the person had told it. */
export async function startTask({ title, goal, folder, only_reads, profile: by, ...asked }: Record<string, string | undefined>, workspace: string, wrote?: string) {
  if (!title?.trim() || !goal?.trim()) throw new Refused("A task needs a title and a goal");
  const profile = pickProfile(workspace, by), choice = await pickModel(asked, workspace);
  const id = (tasks.at(-1)?.id ?? 0) + 1, place = folder?.trim() ? folderToWorkIn(folder) : ownFolder(id), reads = isYes(only_reads);
  const area = areaOf(place);
  if (folder?.trim() && area !== workspace && isWorkspace(area)) throw new Refused(`${place} belongs to the workspace ${area}, which has a chat of its own. The person can switch to it at the top of the page.`);
  mkdirSync(place, { recursive: true });
  const task: Task = { id, title, workspace, profile, state: "waiting", rounds: [] }, agent = agentFor(task, split(choice.model).key, place, goal);
  tasks.push(task);
  work(task, agent, choice, goal, reads, { wrote, level: asked.level });
  return `Task ${id} ${begun(task)} in ${place}. ${QUIET}`;
}

const ownFolder = (id: number) => join(DATA_DIR, "work", `${id}`);

/** The agent for a new task, or for one from before a restart: that one goes on in the session its SDK kept. */
function agentFor(task: Task, key: string, place: string, goal: string): Agent {
  const own = place === ownFolder(task.id), area = own ? place : areaOf(place), workspace = own ? task.workspace : area, memory = memoryFor(workspace), steps: string[] = [], log: Step[] = [], connections = connectionsFor(workspace), profile = profileOf(task.workspace, task.profile);
  const conversation = providers[key].open({ folder: place, area, reads: skillFolders(workspace), also: [progressOf(task), memory.search, ...connections.tools], tools: "coding", session: task.session, onSession: (id) => { task.session = id; save(); }, onStep: (step, call) => { steps.push(middle(step, 1500)); noteStep(log, middle(step, 1500), call); noteSkills(task.rounds.at(-1)!, step, workspace); }, onCompact: memory.compacted, instructions: `You do tasks on your own. Nobody can answer questions while you work, so decide sensibly and say what you assumed.
Work only in ${place} and change nothing outside it. You can look around in ${area}; the rest of the home folder is closed to you, so do not try to get there, and say so if the task needs it. ${own ? "It starts empty and is yours. Leave there what the person should keep." : "It is the person's real folder, not a copy, and may hold work of theirs that is not committed: never undo, overwrite or clean up what you did not make. Leave your changes uncommitted. Commit, push or switch branches only if the task asks for it. Read its AGENTS.md or CLAUDE.md first if it has one, and run the project's own checks before you finish."}${isOwnSource(place) ? ` This is the source of ${APP.name}, the app that is running you: never start, stop or restart it.` : ""}
git and gh use the person's own GitHub login: change something there only if the task asks for it. Never print passwords, keys or tokens, not even to look for them. If you come across one, say only where it is.
Do what was asked and nothing extra. The person sees how far you are as a row of dots: call progress when you begin, and again as each new step begins, always together with the first command of that step, so it costs no time. Nobody reads what you write along the way, so if you are reminded to give an update, just work on. Only your last message is read, by the agent that passes the answer on to the person: a short but complete report in plain words, written once everything is done. Open it with the answer itself. Give the full path of files the person will want to open. Then what you found or did, which files changed, how you checked it, and what is unfinished or uncertain.

In your report and in any text you make, write as a person would: the thing itself, in plain words, without sales talk.

How you work:
${profile.text}

If memory is given below and says that there are more, look with search_memory for what this task is about before you work out yourself how something is done here, or say that you cannot know it.${connections.told}${skillsFor(workspace)}${memory.start(`${task.title} ${goal}`)}` });
  const agent = { key, conversation, memory, profile, place, own, workspace, steps, log };
  agents.set(task.id, agent);
  return agent;
}

/** Its own word on how far it is stays out: the dots say that. */
function noteStep(log: Step[], step: string, call?: string) {
  const ran = call && log.find((s) => "ran" in s && s.call === call);
  if (ran && "ran" in ran) ran.out = step; // looked for first: what comes out may start with a $ as well
  else if (step.startsWith("$ ") && !step.startsWith("$ progress {")) log.push({ ran: step.slice(2), call });
}

/** What the agent of a task did for the last request, for the person to follow. shortcut: only in memory, so gone after a restart; save it once somebody wants to look back. */
export function readSteps({ id, workspace }: Record<string, unknown>): Steps {
  const task = find(Number(id), workspace), log = agents.get(task.id)?.log ?? [], most = 100;
  return { goal: task.rounds.at(-1)!.goal, steps: task.state === "waiting" ? [] : log.slice(-most), earlier: task.state === "waiting" ? 0 : Math.max(0, log.length - most) };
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

/** Has the agent of a finished task write down how such work is done, which the builder then makes a skill of. Only that agent still knows what went wrong on the way. */
export const makeSkill = ({ task, note = "" }: Record<string, string | undefined>, workspace: string) => continueTask({ task, title: "Make it a skill", only_reads: "yes", goal: `The person wants what you did here kept as a skill, so that work of this kind goes faster and better next time.${note.trim() ? ` They said: ${note.trim()}` : ""}
Your last message is the guide itself and nothing else, for an agent that has never done this and gets another case of it, not this one again. At most two pages: when to use it, the steps in order with the exact commands, how to check the result, what went wrong here and how to avoid it, and what the person asked for or corrected. Name the files here that are worth copying or looking at, with their full paths. Leave out what any good agent does anyway, what was only true this time, and passwords or keys.` }, workspace, undefined, note.trim());

/** Another request for the agent of an earlier task, in the same session, but by its profile as it is now. With `skill`, what the person said about it, the answer is made into one. */
export async function continueTask({ task: id, title, goal, only_reads, ...asked }: Record<string, string | undefined>, workspace: string, wrote?: string, skill?: string) {
  const task = find(Number(id), workspace), reads = isYes(only_reads), picked = await pickModel(asked, workspace, usual(task));
  if (!goal?.trim()) throw new Refused("Say what to do next");
  if (running.has(task.id) || task.state === "waiting") throw new Refused("It is still working. Continue it when it is done.");
  if (!goesOn(task)) throw new Refused("Its session is over. Start a new task, and put what matters from the old report in the goal.");
  const own = ownFolder(task.id), place = !task.folder || task.folder === own ? own : allowedFolder(task.folder);
  const { key } = split(task.rounds.at(-1)!.model), fits = split(picked.model).key === key; // another SDK cannot read this session
  if (!fits && isYes(asked.named)) throw new Refused(`${picked.model} cannot go on with this session. Start a new task with it, and put what matters from the old report in the goal.`);
  let agent = agents.get(task.id);
  if (agent && task.session && agent.profile.version !== profileOf(workspace, task.profile).version) { agent.conversation.close(); agent = undefined; }
  work(task, agent ?? agentFor(task, key, place, goal), fits ? picked : usual(task), goal, reads, { title: title?.trim(), wrote, level: asked.level }, skill);
  return `Task ${task.id} ${begun(task)}, in the same session. ${QUIET}`;
}

/** A follow-up stays on the model of its task. */
const usual = (task: Task): Choice => { const { model, thinking } = task.rounds.at(-1)!; return { model, thinking }; };

const QUIET = "The person sees a card for it, with its title. Do not say what you started or are doing: if there is nothing else to tell, your whole answer is the one word Started.";
const begun = (task: Task) => (task.state === "waiting" ? "waits for others to finish and then starts by itself" : "has started");

const isYes = (text?: string) => /^(yes|true)$/i.test(text?.trim() ?? "");

/** Starts whoever can: only so many at once, since each spends from the person's plan, and never two in one folder that would get in each other's way. */
export function startWaiting() {
  const ahead = tasks.filter((t) => running.has(t.id)), most = readSettings().tasks;
  for (const next of [...line]) {
    const { task } = next, reads = task.rounds.at(-1)!.reads;
    const free = !ahead.some((t) => t.folder && !(reads && t.rounds.at(-1)!.reads) && (within(task.folder!, t.folder) || within(t.folder, task.folder!)));
    if (free && running.size < most) { line = line.filter((l) => l !== next); next.start(); }
    ahead.push(task); // nobody overtakes one that waits for the same folder
  }
}

function work(task: Task, agent: Agent, choice: Choice, goal: string, reads: boolean, more: Pick<Round, "title" | "wrote" | "level">, skill?: string) {
  const { place, own, workspace } = agent, main = mainOf(task.workspace);
  const round: Round = { ...more, goal, ...choice, version: "", startedAt: Date.now(), report: "", reads }, stop = new AbortController();
  task.rounds.push(round); task.state = "waiting"; task.folder = place;
  const run = () => (async () => {
    round.version = await promisify(execFile)("git", ["-C", SOURCE, "describe", "--always", "--dirty"]).then((r) => r.stdout.trim(), () => "");
    if (!stop.signal.aborted) await agent.conversation.send(agent.memory.addTo(reads ? `${goal}\n\nThis request is only for looking: change no files.` : goal), split(round.model).id, round.thinking, (part, starts) => {
      const last = agent.log.at(-1);
      if (!starts && last && "said" in last) last.said += part; else agent.log.push({ said: part });
      round.report = starts ? part : round.report + part;
    }, stop.signal);
    if (skill !== undefined && !stop.signal.aborted) round.report = await buildSkill({ draft: round.report, note: skill }, { model: round.model, thinking: round.thinking }, workspace, stop.signal);
  })()
    .then(() => { task.state = stop.signal.aborted ? "stopped" : "done"; }, (e: Error) => { task.state = stop.signal.aborted ? "stopped" : "failed"; if (!stop.signal.aborted) round.error = e.message; })
    .finally(() => { if (own) tidy(task); round.endedAt = Date.now(); delete round.progress; running.delete(task.id); save();
      if (!stop.signal.aborted) told(task);
      if (task.state === "done" && skill === undefined) void afterTask({ id: task.id, title: task.title, folder: task.folder, rounds: [...task.rounds], steps: [...agent.steps], memories: agent.memory.given(), workspace, chat: task.workspace, profile: agent.profile, main }).then(save);
      startWaiting(); })
    .catch((e: Error) => console.error(`Task ${task.id} could not be saved: ${e.message}`)); // uncaught, a full disk would stop the server
  line.push({ task, start: () => {
    if (own) mkdirSync(place, { recursive: true });
    task.state = "running"; round.startedAt = Date.now();
    running.set(task.id, stop); agent.steps.length = agent.log.length = 0;
    save(); void run();
  } });
  told(task); startWaiting(); save();
}

/** Removes a task's own folder if nothing was left in it: rmdir refuses anything else. */
function tidy(task: Task) {
  try { rmdirSync(task.folder!); task.folder = undefined; } catch { /* there is something to keep */ }
}

const find = (id: unknown, workspace: unknown) => tasks.find((t) => t.id === id && t.workspace === workspace) ?? (() => { throw new Refused("Unknown task"); })();

/** What it already did stays. */
export function stopTask({ id, workspace }: Record<string, unknown>) {
  const task = find(id, workspace), stop = running.get(task.id);
  if (task.state !== "waiting" && (!stop || stop.signal.aborted)) return;
  if (stop) stop.abort(); // its agent needs a moment to wind down
  else { line = line.filter((l) => l.task !== task); task.rounds.at(-1)!.endedAt = Date.now(); if (task.folder === ownFolder(task.id)) tidy(task); }
  task.state = "stopped"; startWaiting(); save(); told(task);
}
