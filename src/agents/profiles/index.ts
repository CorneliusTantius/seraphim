import { createHash } from "node:crypto";
import { Refused } from "../../core/errors.ts";
import { readJson, saveJson } from "../../core/json.ts";
import { SECRET } from "../../core/secret.ts";
import { swapOnce } from "../../core/text.ts";
import { average } from "../../knowledge/skills/index.ts";
import type { Score } from "../../knowledge/skills/types.ts";
import { isWorkspace } from "../../access/workspaces/index.ts";
import { MAIN, START } from "./start.ts";
import type { Change, Flaw, Named, Profile } from "./types.ts";

/** For each workspace by its path what is not as it started, so that nothing one of them learned gets into another. */
const FILE = "profiles.json", LONGEST = 6000, TIMES = 3;
type Kept = { about?: string; text?: string; before?: string; last?: Change; scores?: Score[]; flaws?: Flaw[] };
const kept = readJson<Record<string, Record<string, Kept>>>(FILE, {});
const save = () => saveJson(FILE, kept);
const mine = (workspace: string, name: string) => ((kept[workspace] ??= {})[name] ??= {});
const versionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);

export const profilesOf = (workspace: string): Profile[] => [...new Set([...START.map((s) => s.name), ...Object.keys(kept[workspace] ?? {})])].map((name) => {
  const start = START.find((s) => s.name === name), own = kept[workspace]?.[name] ?? {}, text = own.text ?? start?.text ?? "";
  return { name, about: own.about ?? start?.about ?? "", text, version: versionOf(text), before: own.before, last: own.last, scores: own.scores ?? [], flaws: own.flaws ?? [], added: !start };
});
const find = (workspace: string, name: string) => profilesOf(workspace).find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
export const mainOf = (workspace: string) => find(workspace, MAIN)!;
/** The one of a task. The person may have deleted it since. */
export const profileOf = (workspace: string, name = "") => find(workspace, name) ?? profilesOf(workspace)[0];

const forTasks = (workspace: string) => profilesOf(workspace).filter((p) => p.name !== MAIN);
export const describeProfiles = (workspace: string) => forTasks(workspace).map((p) => `- ${p.name}: ${p.about}`).join("\n");
/** For a new task, by what the main agent says. */
export function pickProfile(workspace: string, name?: string) {
  const all = forTasks(workspace), found = name?.trim() ? all.find((p) => p.name.toLowerCase() === name.trim().toLowerCase()) : all[0];
  if (!found) throw new Refused(`There is no profile ${name}. Take one of these:\n${describeProfiles(workspace)}`);
  return found.name;
}
/** Changes with all that the main agent is told of them. */
export const toldMain = (workspace: string) => versionOf(describeProfiles(workspace) + mainOf(workspace).text);

function put(workspace: string, { name, text: before }: Profile, text: string, last: Change) {
  if (!text.trim()) throw new Refused("Say how it should work");
  if (text.length > LONGEST) throw new Refused(`That may have at most ${LONGEST} letters`);
  if (SECRET.test(text)) throw new Refused("That looks like it holds a password or a key. Those are never saved: leave it out.");
  Object.assign(mine(workspace, name), { text: START.some((s) => s.name === name && s.text === text) ? undefined : text, before, last });
  save();
}

/** Puts one passage right, or takes it out. */
export function changeProfile(workspace: string, name: string, { passage = "", better = "" }: Record<string, string | undefined>, why: string) {
  const now = find(workspace, name);
  if (!now) throw new Refused("It was deleted");
  put(workspace, now, swapOnce(now.text, passage, better), { at: Date.now(), why, passage, better });
}

/** Back to the text before the last change. Doing it again brings that one back, so nothing the person wrote is lost. */
export function takeBack(workspace: string, name: string, why?: string) {
  const now = find(workspace, name);
  if (now?.before === undefined) throw new Refused("There is nothing to undo");
  put(workspace, now, now.before, { at: Date.now(), why, undone: !now.last?.undone });
}

/** One for each task: a follow-up may change what it is worth. */
export function addProfileScore(workspace: string, name: string, score: Score) {
  const now = find(workspace, name);
  if (!now) return;
  mine(workspace, now.name).scores = [...now.scores.filter((s) => s.task !== score.task), score]; save();
}

/** Counts the tasks a flaw showed up in. Once there are enough of them it is given back, to be seen to, and is off the list. */
export function noteFlaw(workspace: string, name: string, task: number, { what, seen, why }: Named): Flaw | undefined {
  const now = find(workspace, name);
  if (!now) return;
  const old = now.flaws.find((f) => f.id === seen), flaw: Flaw = { id: old?.id ?? Math.max(0, ...now.flaws.map((f) => f.id)) + 1, what, tasks: [...old?.tasks.filter((t) => t.task !== task) ?? [], { task, why }] };
  const enough = flaw.tasks.length >= TIMES;
  mine(workspace, now.name).flaws = [...now.flaws.filter((f) => f !== old), ...(enough ? [] : [flaw])].slice(-20); save();
  return enough ? flaw : undefined;
}
/** For when nobody could see to it: the next task that shows it tries again. */
export function keepFlaw(workspace: string, name: string, flaw: Flaw) {
  const now = find(workspace, name);
  if (now) { mine(workspace, now.name).flaws = [...now.flaws, { ...flaw, id: Math.max(0, ...now.flaws.map((f) => f.id)) + 1 }]; save(); }
}

/** Whether it does worse since its last change, looked at with every third task that has the new text. */
export function isWorse({ scores, version, before }: Profile) {
  if (before === undefined) return false;
  const now = scores.filter((s) => s.version === version), then = scores.filter((s) => s.version === versionOf(before));
  return now.length > 0 && now.length % TIMES === 0 && then.length >= TIMES && average({ scores: now, version }, true)! < average({ scores: then, version }, false)!;
}

// --- for the page ---

function placeOf(workspace: unknown) {
  if (typeof workspace !== "string" || (workspace && !isWorkspace(workspace))) throw new Refused("That workspace is not in the list anymore");
  return workspace;
}
export const readProfiles = ({ workspace }: Record<string, unknown>) => profilesOf(placeOf(workspace));

/** The person's own words, for one that is there or a `fresh` one. */
export function saveProfile({ workspace: at, name, about, text, fresh }: Record<string, unknown>) {
  const workspace = placeOf(at), id = String(name ?? "").trim().replace(/\s+/g, " "), old = find(workspace, id), what = String(about ?? "").trim().replace(/\s+/g, " ");
  if (!/^[\p{Lu}][\p{L}\p{N} -]{0,29}$/u.test(id)) throw new Refused("A name starts with a capital letter and has at most 30 letters, digits, spaces and dashes");
  if (fresh ? old : !old) throw new Refused(fresh ? "There is one of that name already" : "It was deleted");
  if (!what || what.length > 200) throw new Refused("Say in at most 200 letters which work it is for");
  const now = old ?? { name: id, text: "" } as Profile, words = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (words !== now.text || !old) put(workspace, now, words, { at: Date.now() });
  const own = mine(workspace, now.name);
  if (!old) delete own.before;
  own.about = START.some((s) => s.name === now.name && s.about === what) ? undefined : what; save();
  return profilesOf(workspace);
}
export function undoProfile({ workspace, name }: Record<string, unknown>) { const at = placeOf(workspace); takeBack(at, String(name)); return profilesOf(at); }
/** Only one the person added. */
export function deleteProfile({ workspace, name }: Record<string, unknown>) {
  const at = placeOf(workspace), found = find(at, String(name));
  if (found?.added) { delete kept[at][found.name]; save(); }
  return profilesOf(at);
}
