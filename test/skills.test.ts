import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { Provider, Setup, Tool } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), work = join(home, "work"), play = join(home, "play");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(work); mkdirSync(play);
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), tasks = await import("../src/server/core/tasks/index.ts");
const { deleteSkill, readSkills, saveSkill, skillsFor } = await import("../src/server/modules/skills/store.ts"), { makeSkill } = await import("../src/server/modules/skills/index.ts");

const asked: { tools: string[]; prompt: string }[] = [], opened: Setup[] = [];
let act = async (_: Record<string, Tool["run"]>) => {}, command = "true";
providers.one = {
  look: async () => [{ id: "key", provider: "One", way: "API key", connected: true, models: [{ id: "m", name: "M", thinking: [] }] }],
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => { if (setup.tools === "coding") opened.push(setup); return {
    async send(prompt, _model, _thinking, onText) {
      if (setup.tools === "coding") { setup.onStep(`$ ${command}`); return onText("How I did it", true); }
      asked.push({ tools: setup.tools.map((t) => t.name), prompt });
      await act(Object.fromEntries(setup.tools.map((t) => [t.name, t.run])));
      onText("Done.", true);
    }, close() {},
  }; },
} satisfies Provider;
await saveSettings({ model: "one/m", thinking: "" });
addWorkspace({ path: work }); addWorkspace({ path: play });
const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };
const last = () => tasks.readTasks().at(-1)!, over = async (rounds: number) => { await until(() => last().rounds.length === rounds && !!last().rounds.at(-1)!.endedAt); return last(); };
const video = { name: "make-video", description: 'A video: "from code"', guide: "Copy sim-0000 first." };

test("a skill is a standard SKILL.md, seen only in its own workspace", async () => {
  await saveSkill(video, work);
  await saveSkill({ name: "notes", description: "Release notes", guide: "---\nname: x\n---\nBe short.", where: "shared" }, work);
  await saveSkill({ name: "odd", description: "Odd", guide: "x" }, play);
  const [shared, inPlay, inWork] = ["", play, work].map((w) => readSkills().find((s) => s.workspace === w)!);
  assert.deepEqual([shared.name, shared.text, inPlay.name, inWork.description, inWork.text], ["notes", "Be short.", "odd", 'A video: "from code"', "Copy sim-0000 first."]);
  assert.match(readFileSync(inWork.file, "utf8"), /^---\nname: make-video\ndescription: "A video/);
  assert.match(skillsFor(work), /notes[^]*make-video|make-video[^]*notes/); assert.doesNotMatch(skillsFor(work), /odd|Copy sim/);
  assert.equal(readSkills().length, 3);
});

test("bad names, secrets and one of the same name are refused, and the version before is kept", async () => {
  for (const [values, why] of [[{ name: "../up" }, /small letters/], [{ guide: "key sk-abcdefgh12345", replaces: "yes" }, /password/], [{ guide: " " }, /empty/], [{}, /Copy sim-0000 first/]] as const) await assert.rejects(saveSkill({ ...video, ...values }, work), why);
  await saveSkill({ ...video, guide: "Better.", replaces: "yes" }, work);
  const { file, text } = readSkills().find((s) => s.name === "make-video")!;
  assert.equal(text, "Better."); assert.match(readFileSync(join(dirname(file), "SKILL.old.md"), "utf8"), /Copy sim-0000/);
});

test("one from somebody else, or with a broken head, is read too", () => {
  const add = (name: string, text: string) => { const folder = join(home, ".seraphim/skills/shared", name); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, "SKILL.md"), text); };
  add("theirs", "---\ndescription: >\n  Two\n  lines\nlicense: MIT\n---\nHi"); add("broken", "---\ndescription: a: b: [\n---\nHi");
  assert.equal(readSkills().find((s) => s.name === "theirs")!.description, "Two lines");
  assert.match(readSkills().find((s) => s.name === "broken")!.text, /Hi/);
  deleteSkill({ name: "broken", workspace: "" }); deleteSkill({ name: "../shared", workspace: "" });
  assert.deepEqual([existsSync(join(home, ".seraphim/skills/shared/broken")), readSkills().length], [false, 4]);
});

const by = (tool: string) => asked.filter((a) => a.tools.includes(tool)), rest = () => new Promise((r) => setTimeout(r, 60));
/** What the judge says, and what the builder does then. */
const crew = (score: string, build: (use: Tool["run"]) => Promise<unknown> = async () => {}) => { act = async ({ give_score, save_skill, change_skill }) => { await give_score?.({ score, why: `Because ${score}` }); if (save_skill ?? change_skill) await build(save_skill ?? change_skill); }; };

test("a finished task becomes a skill, and its card says what was really saved", async () => {
  crew("5");
  await tasks.startTask({ title: "Game", goal: "make a game", folder: play }, play); await over(1);
  await until(() => by("remember").length === 1); await rest();
  assert.equal(asked.length, 2); // the judge and the librarian: it used no skill, so there is nothing to build
  crew("5", (save) => save({ name: "make-game", description: "A game", guide: "Steps" }));
  await makeSkill({ task: "1", note: "for games" }, play);
  assert.match((await over(2)).rounds[1].report, /^Saved the skill make-game, for .*play/);
  assert.match(asked[2].prompt, /for games[^]*How I did it/); assert.deepEqual(asked[2].tools, ["save_skill", "read_skill"]);
  crew("5");
  await makeSkill({ task: "1" }, play);
  const { state, rounds } = await over(3); await rest();
  assert.equal(state, "failed"); assert.match(rounds[2].error!, /No skill was saved/);
  assert.equal(asked.length, 4); // making one is not looked at again
});

const game = () => readSkills().find((s) => s.name === "make-game")!;
test("a task that used a skill is judged, and the builder is only called when it could go better", async () => {
  command = `cat '${game().file}'`;
  const first = game().version, built = by("change_skill").length;
  await tasks.startTask({ title: "Next", goal: "another game", folder: play }, play); await over(1);
  assert.match(opened.at(-1)!.instructions, /make-game: A game \(.*SKILL\.md\)/);
  await until(() => game().scores.length === 1); await rest();
  assert.deepEqual(game().scores, [{ task: 2, version: first, score: 5, why: "Because 5" }]);
  assert.doesNotMatch(by("give_score").at(-1)!.prompt, /Steps/); // it does not know the guide
  assert.equal(by("change_skill").length, built);

  command = "true"; // the follow-up does not open it again
  const refused: string[] = [];
  const no = (e: Error) => { refused.push(e.message); };
  crew("3", async (change) => {
    await change({ name: "odd", passage: "x", better: "y" }).catch(no); await change({ name: "make-game", passage: "Stairs", better: "y" }).catch(no);
    await change({ name: "make-game", passage: "Steps", better: "Better steps" }); await change({ name: "make-game", passage: "Better", better: "" }).catch(no);
  });
  await tasks.continueTask({ task: "2", goal: "no, like this" }, play); await over(2);
  await until(() => game().text === "Better steps");
  assert.deepEqual(game().scores.map((s) => [s.task, s.version, s.score]), [[2, first, 3]]); // one per task, for the guide it had
  assert.match(by("change_skill").at(-1)!.prompt, /gave it 3 of 5: Because 3[^]*Asked: no, like this[^]*Scores, oldest first: 3\nSteps/);
  assert.match(refused.join(), /only change these: make-game.*exactly once.*changed already/); assert.equal(game().description, "A game");
});

test("the builder sees the version before once the scores went down", async () => {
  command = `cat '${game().file}'`; crew("2");
  await tasks.startTask({ title: "Worse", goal: "one more", folder: play }, play); await over(1);
  await until(() => by("change_skill").at(-1)!.prompt.includes("one more"));
  assert.match(by("change_skill").at(-1)!.prompt, /Scores, oldest first: 3 \(an earlier version\), 2\nBetter steps[^]*The version before:\nSteps/);
});

test("a shared skill is scored but not changed by a task", async () => {
  const { file } = readSkills().find((s) => s.name === "notes")!, built = by("change_skill").length;
  command = `cat '${file}'`; crew("1");
  await tasks.startTask({ title: "Notes", goal: "notes", folder: work }, work); await over(1);
  await until(() => readSkills().find((s) => s.name === "notes")!.scores.length === 1); await rest();
  assert.equal(by("change_skill").length, built);
});

test("a judge that gives no proper score leaves everything as it was", async () => {
  command = `cat '${game().file}'`; crew("great"); act = ((was) => async (t) => { await was(t).catch(() => {}); })(act);
  const heard: string[] = [], error = console.error, before = game().scores.length; console.error = (m) => { heard.push(m); };
  await tasks.startTask({ title: "x", goal: "x", folder: play }, play); await over(1);
  await until(() => heard.length > 0); console.error = error;
  assert.match(heard[0], /The judge could not look at task 5: it gave no score/); assert.equal(game().scores.length, before);
});
