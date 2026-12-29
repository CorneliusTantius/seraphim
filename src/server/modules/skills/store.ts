import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { Refused } from "../../core/errors.ts";
import { readJson, saveJson } from "../../core/json.ts";
import { byModel, withScore } from "../../core/judge/score.ts";
import type { Score } from "../../core/judge/types.ts";
import { DATA_DIR } from "../../core/paths.ts";
import { modelsFor } from "../../core/settings/index.ts";
import { LEVELS } from "../../core/settings/types.ts";
import { SECRET } from "../../core/secret.ts";
import { swapOnce } from "../../core/text.ts";
import type { Opened, Skill } from "./types.ts";

// The standard form: a folder per skill with a SKILL.md, and whatever files it needs beside it. So one from somebody else only has to be put here.
const FOLDER = join(DATA_DIR, "skills"), SHARED = "shared", LONGEST = 20_000;
const folderOf = (workspace: string) => join(FOLDER, workspace ? encodeURIComponent(workspace) : SHARED);
const foldersIn = (path: string) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name) : []);

function parse(all: string) {
  try { const { frontmatter, body } = parseFrontmatter(all); return { description: String(frontmatter.description ?? "").replace(/\s+/g, " ").trim(), text: body.trim() }; }
  catch { return { description: "", text: all }; } // written by hand and not quite right
}

const versionOf = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
const scoresOf = (file: string) => relative(DATA_DIR, join(dirname(file), "scores.json"));

export const readSkills = (): Skill[] => foldersIn(FOLDER).flatMap((place) => foldersIn(join(FOLDER, place)).flatMap((name) => {
  const file = join(FOLDER, place, name, "SKILL.md");
  return existsSync(file) ? [{ name, workspace: place === SHARED ? "" : decodeURIComponent(place), file, version: versionOf(file), scores: readJson<Score[]>(scoresOf(file), []), ...parse(readFileSync(file, "utf8")) }] : [];
}));

/** The person's own delete, with every file in it. */
export function deleteSkill({ name, workspace }: Record<string, unknown>) {
  const found = readSkills().find((s) => s.name === name && s.workspace === workspace);
  if (found) rmSync(dirname(found.file), { recursive: true });
  return readSkills();
}

/** What an agent of `workspace` may see: its own and the shared ones, never those of another. */
export const skillsOf = (workspace: string) => readSkills().filter((s) => !s.workspace || s.workspace === workspace);
/** The folders they are in, which may not be there yet. */
export const skillFolders = (workspace: string) => [...new Set([folderOf(""), folderOf(workspace)])];

export const listSkills = (workspace: string) => skillsOf(workspace).map((s) => `- ${s.name}${s.workspace ? "" : " (shared)"}: ${s.description.slice(0, 500)}${s.scores.length ? ` Tasks that used it got, out of 5: ${byModel(s.scores)}.` : ""}`).join("\n") || "No skills yet";

/** For the instructions of a task. It opens one only when it fits, so that many of them do not fill it up. */
export function skillsFor(workspace: string) {
  const found = skillsOf(workspace);
  return found.length ? `\n\nSkills. Guides from earlier work of the same kind. If one fits this task, read its file before you start and follow it, unless what you see or were asked says otherwise. You can read these files, not change them.\n${found.map((s) => `- ${s.name}: ${s.description.slice(0, 500)} (${s.file})`).join("\n")}` : "";
}

/** The lightest level to try a skill's next task on: one below the lightest that went well with it, but above one that failed. That one gets another try once the guide was changed, unless it failed twice in a row. Undefined while nothing is known. */
export function levelFor({ scores, version }: Skill, workspace: string) {
  const settings = modelsFor(workspace), went = LEVELS.map((l) => scores.filter((s) => s.model && s.model === settings[l]?.model).slice(-2).reverse());
  const bad = went.findLastIndex(([last, before]) => last?.score < 4 && (last.version === version || before?.score < 4)), good = went.findIndex(([last], i) => i > bad && last?.score > 3);
  return good < 0 && bad < 0 ? undefined : LEVELS[Math.min(Math.max(good - 1, bad + 1), LEVELS.length - 1)];
}

/** Those that a command of a task opens. */
export const skillsOpened = (workspace: string, command: string): Opened[] => skillsOf(workspace).filter((s) => command.includes(s.file)).map(({ file, version }) => ({ file, version }));

export const addScore = (file: string, score: Score) => saveJson(scoresOf(file), withScore(readJson<Score[]>(scoresOf(file), []), score));
const OLD = "SKILL.old.md";
export const guideBefore = ({ file }: Skill) => { const old = join(dirname(file), OLD); return existsSync(old) ? parse(readFileSync(old, "utf8")).text : undefined; };

/** Saves for `workspace`, or also for everywhere if it says so: only for what the person asked for. */
export async function saveSkill({ name = "", description, guide, where, replaces }: Record<string, string | undefined>, workspace: string) {
  const id = name.trim(), about = description?.trim().replace(/\s+/g, " ") ?? "", { text } = parse(guide ?? "");
  if (!/^[a-z0-9][a-z0-9-]{0,49}$/.test(id)) throw new Refused("A name has only small letters, digits and dashes, such as release-notes");
  if (!about || about.length > 300) throw new Refused("The description has to be one or two sentences of at most 300 letters");
  if (!text) throw new Refused("The guide is empty");
  const place = where?.trim() === SHARED ? "" : workspace, file = join(folderOf(place), id, "SKILL.md"), old = existsSync(file);
  if (old && !/^yes$/i.test(replaces?.trim() ?? "")) throw new Refused(`Not saved yet, because there is one of that name:\n${readFileSync(file, "utf8")}\n\nIf it is for the same kind of work, make one guide of both and pass replaces: "yes". If not, pick another name.`);
  write(file, `---\nname: ${id}\ndescription: ${JSON.stringify(about)}\n---\n\n${text}\n`);
  return `${old ? "Changed" : "Saved"} the skill ${id}, ${place ? `for ${place} and everything in it` : "shared"}: ${about}`;
}

/** Puts one passage of a guide right, for after a task. Rewriting all of it each time would make it longer and longer. */
export async function changeSkill({ name, passage, better }: Record<string, string | undefined>, skills: Skill[]) {
  const file = skills.find((s) => s.name === name?.trim())?.file;
  if (!file) throw new Refused(`You can only change these: ${skills.map((s) => s.name).join(", ")}`);
  write(file, swapOnce(readFileSync(file, "utf8"), passage ?? "", better ?? ""));
  return `Changed the skill ${name}`;
}

function write(file: string, all: string) {
  if (all.length > LONGEST) throw new Refused(`A guide has at most ${LONGEST} letters`);
  if (SECRET.test(all)) throw new Refused("That looks like it holds a password or a key. Those are never saved: leave it out.");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, all);
  if (existsSync(file)) renameSync(file, join(dirname(file), OLD)); // the one before stays, in case the new one is worse
  renameSync(`${file}.tmp`, file);
}
