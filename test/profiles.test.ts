import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider, Setup, Tool } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), work = join(home, "work"), play = join(home, "play");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(work); mkdirSync(play);
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), tasks = await import("../src/server/core/tasks/index.ts"), { readChat, sendMessage } = await import("../src/server/core/chat/index.ts");
const profiles = await import("../src/server/core/profiles/index.ts"), { MAIN, START } = await import("../src/server/core/profiles/start.ts");

type Use = Record<string, Tool["run"]>;
const opened: Setup[] = [], asked: { tools: string[]; prompt: string; model: string }[] = [];
let judge = async (_: Use) => {}, build = async (_: Use) => {}, lead = async (_: Use) => {};
providers.one = {
  look: async () => [{ id: "key", provider: "One", way: "API key", connected: true, models: ["m", "other"].map((id) => ({ id, name: id, thinking: [] })) }],
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => { opened.push(setup); return {
    async send(prompt, model, _thinking, onText) {
      setup.onSession?.("s");
      if (setup.tools === "coding") return onText("All good.", true);
      const use = Object.fromEntries(setup.tools.map((t) => [t.name, t.run]));
      if ("start_task" in use) { if (!/^A note from/.test(prompt)) await lead(use); return onText("Fine", true); }
      asked.push({ tools: Object.keys(use), prompt, model });
      if ("give_score" in use) { await judge(use); await use.give_score({ score: "3", why: "Meh" }); }
      if ("change_profile" in use) await build(use);
      onText("Done.", true);
    }, close() {},
  }; },
} satisfies Provider;
await saveSettings({ model: "one/m", thinking: "" });
addWorkspace({ path: work }); addWorkspace({ path: play });
const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };
const by = (tool: string) => asked.filter((a) => a.tools.includes(tool)), of = (workspace: string, name: string) => profiles.profilesOf(workspace).find((p) => p.name === name)!;
/** A task from start to the last word of the crew. */
const run = async (values: Record<string, string> = {}) => { const n = by("remember").length; await tasks.startTask({ title: "t", goal: "do it", ...values }, work); await until(() => by("remember").length > n); await new Promise((r) => setTimeout(r, 30)); return tasks.readTasks().at(-1)!; };

test("the person changes, undoes, adds and deletes, each only for one workspace", () => {
  const save = (values: object) => profiles.saveProfile({ workspace: work, name: "Writer", about: "Texts", text: "Be short.", ...values }), start = START.find((s) => s.name === "Writer")!.text;
  save({});
  assert.deepEqual([of(work, "Writer").text, of(work, "Writer").about, of(play, "Writer").text], ["Be short.", "Texts", start]);
  profiles.undoProfile({ workspace: work, name: "Writer" }); assert.equal(of(work, "Writer").text, start);
  profiles.undoProfile({ workspace: work, name: "Writer" }); assert.deepEqual([of(work, "Writer").text, of(work, "Writer").last!.undone], ["Be short.", false]); // so that nothing written is lost
  save({ name: "Tester", fresh: true, text: "Try it." });
  assert.throws(() => profiles.undoProfile({ workspace: work, name: "Tester" }), /nothing to undo/);
  assert.match(profiles.describeProfiles(work), /- Tester: Texts/); assert.doesNotMatch(profiles.describeProfiles(play) + profiles.describeProfiles(work), new RegExp(`Tester.*Tester|${MAIN}`));
  for (const [values, why] of [[{ name: "tester", fresh: true }, /capital/], [{ name: "Coder", fresh: true }, /already/], [{ name: "Nobody" }, /deleted/], [{ text: " " }, /how it should work/], [{ text: "key sk-abcdefgh12345" }, /password/], [{ about: "" }, /which work/], [{ workspace: "/etc" }, /not in the list/]] as const) assert.throws(() => save(values), why);
  profiles.deleteProfile({ workspace: work, name: "Tester" }); profiles.deleteProfile({ workspace: work, name: "Coder" });
  assert.deepEqual(profiles.profilesOf(work).map((p) => p.name), START.map((s) => s.name));
});

test("a task goes to the profile that was picked, on top of the fixed rules", async () => {
  await assert.rejects(tasks.startTask({ title: "t", goal: "g", profile: "Cook" }, work), /no profile Cook[^]*- Maker: /);
  await assert.rejects(tasks.startTask({ title: "t", goal: "g", profile: MAIN }, work), /no profile/);
  const task = await run({ profile: "maker" }), { instructions } = opened.filter((s) => s.tools === "coding").at(-1)!;
  assert.equal(task.profile, "Maker"); assert.ok(instructions.includes(of(work, "Maker").text)); assert.doesNotMatch(instructions, /lazy senior/); assert.match(instructions, /password/);
  assert.deepEqual(of(work, "Maker").scores.map((s) => [s.task, s.score]), [[task.id, 3]]);
});

test("a profile changes once the same flaw was seen in three tasks, and a follow-up goes by the new one", async () => {
  const refused: string[] = [], no = (e: Error) => { refused.push(e.message); }, first = of(work, "Coder"), line = "Finish all that the change touches";
  judge = async ({ name_flaw }) => { await name_flaw({ whose: "agent", seen: "9", why: "x" }).catch(no); await name_flaw({ whose: "agent", flaw: "Says it is checked when it is not", why: "No test ran" }); };
  await run(); judge = async ({ name_flaw }) => { await name_flaw({ whose: "agent", seen: "1", why: "Again" }); };
  await run(); assert.equal(by("change_profile").length, 0); assert.equal(of(work, "Coder").flaws[0].tasks.length, 2);
  assert.match(by("give_score").at(-1)!.prompt, /given to the agent "Coder"[^]*- \[1\] Says it is checked/);
  build = async () => { throw new Error("no network"); };
  const error = console.error; console.error = () => {};
  await run(); console.error = error; assert.equal(of(work, "Coder").flaws[0].tasks.length, 3); // kept for the next one
  judge = async ({ name_flaw }) => { await name_flaw({ whose: "agent", seen: `${of(work, "Coder").flaws[0].id}`, why: "Still" }); };
  build = async ({ change_profile, take_back }) => { assert.equal(take_back, undefined); await change_profile({ passage: "not there", better: "x" }).catch(no); await change_profile({ passage: line, better: `Run the tests. ${line}` }); await change_profile({ passage: line, better: "" }).catch(no); };
  const { id } = await run(), now = of(work, "Coder");
  assert.match(by("change_profile").at(-1)!.prompt, /same flaw in 4 tasks: Says it is checked[^]*No test ran[^]*Still/);
  assert.match(refused.join(), /no flaw 9.*exactly once.*changed already/);
  assert.ok(now.text.includes(`Run the tests. ${line}`)); assert.deepEqual([now.before, now.last!.why, now.flaws.length, of(play, "Coder").text], [first.text, "Says it is checked when it is not", 0, first.text]);

  judge = build = async () => {};
  const n = by("remember").length; await tasks.continueTask({ task: `${id}`, goal: "more" }, work); await until(() => by("remember").length > n);
  const again = opened.filter((s) => s.tools === "coding").at(-1)!;
  assert.ok(again.instructions.includes("Run the tests. ")); assert.equal(again.session, "s");
});

test("one that does worse since its change can be taken back", () => {
  const score = (task: number, score: number) => profiles.addProfileScore(play, "Maker", { task, score, version: of(play, "Maker").version, why: "" }), start = of(play, "Maker").text;
  for (const id of [1, 2, 3]) score(id, 5);
  profiles.changeProfile(play, "Maker", { passage: "cut off", better: "cut" }, "x");
  score(4, 3); score(5, 3); assert.equal(profiles.isWorse(of(play, "Maker")), false);
  score(6, 3); assert.equal(profiles.isWorse(of(play, "Maker")), true);
  profiles.takeBack(play, "Maker", "worse"); assert.deepEqual([of(play, "Maker").text, of(play, "Maker").last!.undone, profiles.isWorse(of(play, "Maker"))], [start, true, false]);
});

test("the judge holds what the person wrote against the task, and the main agent goes by its profile as it is now", async () => {
  const said = async (text: string) => { sendMessage({ text, workspace: work }); await until(() => !readChat({ workspace: work }).live.length); }, main = () => opened.filter((s) => s.tools !== "coding" && s.tools.some((t) => t.name === "start_task"));
  await said("I like blue"); lead = async ({ start_task }) => { await start_task({ title: "t", goal: "make it", profile: "Maker", level: "easy", model: "one/m" }); };
  judge = async ({ name_flaw }) => { await name_flaw({ whose: "main", flaw: "Leaves out what they said before", why: "Blue" }); };
  const n = by("give_score").length; await said("Make the page"); await until(() => by("give_score").length > n && of(work, MAIN).flaws.length === 1);
  assert.match(by("give_score").at(-1)!.prompt, /"Maker", as easy[^]*I like blue\n\nMake the page\n/); assert.equal(of(work, MAIN).scores.at(-1)!.task, tasks.readTasks().at(-1)!.id);
  await until(() => !readChat({ workspace: work }).live.length); lead = judge = async () => {};
  assert.equal(readChat({ workspace: work }).messages.find((m) => m.task)!.task!.profile, "Maker");
  const before = main().length;
  profiles.saveProfile({ workspace: work, name: MAIN, about: "x", text: "Speak like a sailor." }); await said("hey");
  assert.equal(main().length, before + 1); assert.match(main().at(-1)!.instructions, /You are [^]*sailor[^]*- Coder: /); assert.equal(main().at(-1)!.session, "s");
});

test("each of the crew takes the model of the task, or the one that was set for it", async () => {
  assert.equal(by("give_score").at(-1)!.model, "m");
  await saveSettings({ what: "judge", model: "one/other", thinking: "" }); await run();
  assert.deepEqual([by("give_score").at(-1)!.model, by("remember").at(-1)!.model], ["other", "m"]);
  await saveSettings({ what: "judge", model: "", thinking: "" }); await run(); assert.equal(by("give_score").at(-1)!.model, "m");
});
