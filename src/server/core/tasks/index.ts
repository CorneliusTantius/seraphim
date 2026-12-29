import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { APP } from "../app.ts";
import { Refused } from "../errors.ts";
import { readJson, saveJson } from "../json.ts";
import { afterTask } from "../judge/index.ts";
import type { By } from "../judge/types.ts";
import { PACKAGED, SOURCE } from "../paths.ts";
import { mainOf, pickProfile, profileOf } from "../profiles/index.ts";
import { split } from "../providers/index.ts";
import type { OnText, Used } from "../providers/types.ts";
import { modelsFor, readSettings } from "../settings/index.ts";
import { type Choice, LEVELS } from "../settings/types.ts";
import { middle } from "../text.ts";
import { allowedFolder, areaOf, folderToWorkIn, isWorkspace, within } from "../workspaces/index.ts";
import { type Agent, openAgent, ownFolder } from "./agent.ts";
import { pickModel } from "./model.ts";
import { QUIET } from "./prompts.ts";
import type { Round, Steps, Task } from "./types.ts";
import { addUsed } from "./used.ts";

/** Turns the answer of a task into something else. `workspace` is the one it worked in. */
type Make = (answer: string, by: { picked: Choice; workspace: string; stop: AbortSignal; onUse: (used: Used) => void }) => Promise<string>;

const FILE = "tasks.json";
const tasks = readJson<Task[]>(FILE, []);
const cutOff = tasks.filter((t) => t.state === "running" || t.state === "waiting");
for (const t of cutOff) { t.state = "stopped"; t.rounds.at(-1)!.error = `${APP.name} was restarted`; }
const agents = new Map<number, Agent>();
const running = new Map<number, AbortController>();
let line: { task: Task; start: () => void }[] = []; // those that wait, first come first served
const goesOn = (task: Task) => !!task.session || agents.has(task.id); // one whose model never answered has no session yet
const save = () => saveJson(FILE, tasks);
let told = (_: Task) => {};
/** Hears of every task that is new, goes on or ends, and first of those that a restart cut off. One the person stopped has no error. */
export const onTask = (listener: typeof told) => { told = listener; cutOff.splice(0).forEach(told); };

export const readTasks = (): readonly Task[] => tasks;
/** What the main agent took to write the card of a round. */
export function countMain({ id, round }: { id: number; round: number }, used: Used) { const of = tasks.find((t) => t.id === id)?.rounds[round]; if (of) { addUsed(of, "main", used); save(); } }

/** For the main agent of `workspace`: its latest tasks. */
export const describeTasks = (workspace: string) => tasks.filter((t) => t.workspace === workspace).slice(-10).map(describeTask).join("\n\n") || "No tasks yet";

const describeTask = (t: Task) => [
  `Task ${t.id} "${t.title}"${t.profile ? ` (${t.profile})` : ""}: ${t.state}${goesOn(t) ? "" : ", cannot be continued"}`,
  t.folder && `in ${t.folder}`,
  ...t.rounds.slice(-3).flatMap((r) => [
    `Asked: ${r.goal}`, `Model: ${r.model} ${r.thinking}`, r.error && `Error: ${r.error}`, `Report: ${middle(r.report, 1500) || "none yet"}`,
    r.verdict && `A judge gave it ${r.verdict.score} of 5: ${r.verdict.why}`,
  ]),
].filter(Boolean).join("\n");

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
  work(task, agent, choice, goal, reads, { wrote, level: levelOf(asked) });
  return `Task ${id} ${begun(task)} in ${place}. ${QUIET}`;
}

function agentFor(task: Task, key: string, place: string, goal: string) {
  const agent = openAgent(task, key, place, goal, save);
  agents.set(task.id, agent);
  return agent;
}

/** What the agent of a task did for the last request, for the person to follow. shortcut: only in memory, so gone after a restart; save it once somebody wants to look back. */
export function readSteps({ id, workspace }: Record<string, unknown>): Steps {
  const task = find(Number(id), workspace), log = agents.get(task.id)?.log ?? [], most = 100;
  return { goal: task.rounds.at(-1)!.goal, steps: task.state === "waiting" ? [] : log.slice(-most), earlier: task.state === "waiting" ? 0 : Math.max(0, log.length - most) };
}

/** Another request for the agent of an earlier task, in the same session, but by its profile as it is now. With `make`, the report is what that makes of its answer, and nobody looks at the work again. */
export async function continueTask({ task: id, title, goal, only_reads, ...asked }: Record<string, string | undefined>, workspace: string, wrote?: string, make?: Make) {
  const task = find(Number(id), workspace), reads = isYes(only_reads), picked = await pickModel(asked, workspace, usual(task));
  if (!goal?.trim()) throw new Refused("Say what to do next");
  if (running.has(task.id) || task.state === "waiting") throw new Refused("It is still working. Continue it when it is done.");
  if (!goesOn(task)) throw new Refused("Its session is over. Start a new task, and put what matters from the old report in the goal.");
  const own = ownFolder(task.id), place = !task.folder || task.folder === own ? own : allowedFolder(task.folder);
  const { key } = split(task.rounds.at(-1)!.model), fits = split(picked.model).key === key; // another SDK cannot read this session
  if (!fits && isYes(asked.named)) throw new Refused(`${picked.model} cannot go on with this session. Start a new task with it, and put what matters from the old report in the goal.`);
  let agent = agents.get(task.id);
  if (agent && task.session && agent.profile.version !== profileOf(workspace, task.profile).version) { agent.conversation.close(); agent = undefined; }
  work(task, agent ?? agentFor(task, key, place, goal), fits ? picked : usual(task), goal, reads, { title: title?.trim(), wrote, level: levelOf(asked) }, make);
  return `Task ${task.id} ${begun(task)}, in the same session. ${QUIET}`;
}

/** A follow-up stays on the model of its task. */
const usual = (task: Task): Choice => { const { model, thinking } = task.rounds.at(-1)!; return { model, thinking }; };

const begun = (task: Task) => (task.state === "waiting" ? "waits for others to finish and then starts by itself" : "has started");

/** None when the person named the model: it then has nothing to do with how hard the work is. */
const levelOf = ({ level, named }: Record<string, string | undefined>) => (isYes(named) ? undefined : level?.trim().toLowerCase());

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

/** Puts one more round of a task in line. */
function work(task: Task, agent: Agent, choice: Choice, goal: string, reads: boolean, more: Pick<Round, "title" | "wrote" | "level">, make?: Make) {
  const round: Round = { ...more, goal, ...choice, version: "", startedAt: Date.now(), report: "", reads }, stop = new AbortController(), main = mainOf(task.workspace);
  task.rounds.push(round); task.state = "waiting"; task.folder = agent.place;
  line.push({ task, start: () => {
    if (agent.own) mkdirSync(agent.place, { recursive: true });
    task.state = "running"; round.startedAt = Date.now();
    running.set(task.id, stop); agent.steps.length = agent.log.length = 0;
    save(); void run(task, agent, round, stop.signal, main, make);
  } });
  told(task); startWaiting(); save();
}

/** What the judge had to say of the round before, or its agent would never hear of a mistake and carry it on. */
function remarkOn({ rounds }: Task, round: Round) {
  const last = rounds[rounds.indexOf(round) - 1]?.verdict;
  return last && last.score < 5 && !round.goal.includes(last.why) && `A judge said of your work before this: ${last.why}
See for yourself whether that is so, and do not carry a mistake on. If putting it right is not part of this request, only say in your report that it is still open.`;
}

/** One round, from its first word to its end, whichever that is. `main` is the main agent that asked for it, as it was then. */
async function run(task: Task, agent: Agent, round: Round, stop: AbortSignal, main: By, make?: Make) {
  const { log, parts, workspace } = agent;
  const onText: OnText = (part, starts) => {
    const last = log.at(-1);
    if (!starts && last && "said" in last) last.said += part; else log.push({ said: part });
    round.report = starts ? part : round.report + part;
  };
  try {
    round.version = PACKAGED ? JSON.parse(readFileSync(join(SOURCE, "package.json"), "utf8")).version : await promisify(execFile)("git", ["-C", SOURCE, "describe", "--always", "--dirty"]).then((r) => r.stdout.trim(), () => "");
    const text = [round.goal, !make && remarkOn(task, round), round.reads && "This request is only for looking: change no files."].filter(Boolean).join("\n\n");
    if (!stop.aborted) await agent.conversation.send(parts.addTo(text), split(round.model).id, round.thinking, onText, stop);
    if (make && !stop.aborted) round.report = await make(round.report, { picked: { model: round.model, thinking: round.thinking }, workspace, stop, onUse: (used) => addUsed(round, "builder", used) });
    task.state = stop.aborted ? "stopped" : "done";
  } catch (e) {
    task.state = stop.aborted ? "stopped" : "failed";
    if (!stop.aborted) round.error = (e as Error).message;
  }
  try {
    if (agent.own) tidy(task);
    round.endedAt = Date.now(); delete round.progress; running.delete(task.id);
    save();
    if (!stop.aborted) told(task);
    if (task.state === "done" && !make) {
      const { id, title, folder, rounds, workspace: chat } = task;
      const work = { id, title, folder, rounds: [...rounds], steps: [...agent.steps], workspace, chat, profile: agent.profile, main };
      void afterTask(work, parts.after(work), () => stepUp(task, round)).then(save);
    }
    startWaiting();
  } catch (e) { console.error(`Task ${task.id} could not be saved: ${(e as Error).message}`); } // uncaught, a full disk would stop the server
}

/** Light models go first, and one that did not manage hands over to that of the next level, in the same session. Once for each task, so that a judge who is never content does not run up the bill, and not after a follow-up of the person's: that lowers the score even when it is put right. */
async function stepUp(task: Task, round: Round) {
  const { score, why } = round.verdict!, settings = modelsFor(task.workspace), at = LEVELS.indexOf(round.level as typeof LEVELS[number]), now = settings[LEVELS[at]];
  if (score > (at ? 2 : 3) || round.up || at < 0 || now?.model !== round.model || task.rounds.at(-1) !== round) return; // a 3 is worth a second look by the middle one, not by the strongest
  const level = LEVELS.slice(at + 1).find((l) => settings[l] && settings[l].model !== round.model);
  if (!level || split(settings[level]!.model).key !== split(round.model).key) return;
  await continueTask({ task: `${task.id}`, title: `Put right: ${task.title}`, only_reads: round.reads ? "yes" : "", level, goal: `A judge gave this ${score} of 5: ${why}
See for yourself whether that is so. Put right what is, and do not do again what is fine. Your report takes the place of the one before, so make it complete.` }, task.workspace, round.wrote);
  task.rounds.at(-1)!.up = true;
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
