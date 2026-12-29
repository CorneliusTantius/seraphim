import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), project = join(home, "project");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
mkdirSync(project);
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { modelsFor, readSettings, saveSettings } = await import("../src/server/core/settings/index.ts"), { addWorkspace } = await import("../src/server/core/workspaces/index.ts");
const { continueTask, readTasks, startTask } = await import("../src/server/core/tasks/index.ts"), { newChat, pickChatModel, readChat, sendMessage } = await import("../src/server/core/chat/index.ts"), { ask } = await import("../src/server/core/judge/ask.ts"), { describeModels } = await import("../src/server/core/tasks/model.ts");

/** Those in `down` fail, after a first step when they are asked to "begin". */
let scores: string[] = [];
const down = new Set<string>(), sent: { who: string; text: string; model: string; session?: string }[] = [];
const model = (id: string, thinking = ["low", "medium"]) => ({ id, name: id, thinking });
const fake = (key: string, accounts: Record<string, string[]>): Provider => ({
  look: async () => Object.entries(accounts).map(([id, models]) => ({ id, provider: key, way: id, connected: true, models: models.map((m) => model(m, m === "plain" ? [] : undefined)) })),
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => ({ async send(text, id, thinking, onText) {
    const who = setup.tools === "coding" ? "task" : setup.tools.some((t) => t.name === "show") ? "lead" : "crew";
    sent.push({ who, text, model: `${key}/${id} ${thinking}`.trim(), session: setup.session });
    if (setup.tools !== "coding") { const give = setup.tools.find((t) => t.name === "give_score"), score = scores.at(0); if (give && score) { scores = scores.slice(1); await give.run({ score, why: "Half is missing" }); } }
    if (setup.tools === "coding" && text.includes("begin")) setup.onStep("$ touch half");
    if (down.has(`${key}/${id}`)) onText("half an ans", true);
    if (down.has(`${key}/${id}`)) throw new Error(`${id} is used up`);
    setup.onSession?.(setup.session ?? `${key}-session`);
    onText(`${id} did it`, true);
  }, close() {} }),
});
providers.one = fake("one", { plan: ["big", "small", "plain"], paid: ["gold"] }); providers.two = fake("two", { key: ["other"] });
await saveSettings({ model: "one/big", thinking: "medium" }); addWorkspace({ path: project });

const ended = async (id: number) => { for (;;) { const r = readTasks().find((t) => t.id === id)!.rounds.at(-1)!; if (r.endedAt) return r; await new Promise((x) => setTimeout(x, 5)); } };
const begin = async (values: Record<string, string>) => Number(/\d+/.exec(await startTask({ title: "t", goal: "look", folder: project, ...values }, project))![0]);
const ran = async (values: Record<string, string>) => { const r = await ended(await begin(values)); return `${r.model} ${r.thinking}`.trim(); };
const more = async (id: number, values: Record<string, string> = {}) => { await continueTask({ task: `${id}`, goal: "more", ...values }, project); return ended(id); };

test("what the person set for a level is used, and for one without the main agent picks", async () => {
  await assert.rejects(ran({ level: "easy" }), /no model for easy tasks[^]*Default: one\/big, thinking medium[^]*You may pick from:[^]*one\/small[^]*Only if the person names[^]*one\/gold[^]*two\/other/);
  assert.equal(await ran({ level: "easy", model: "one/small", thinking: "low" }), "one/small low");
  assert.equal(await ran({ level: "easy", model: "one/plain", thinking: "low" }), "one/plain");
  for (const model of ["one/gold", "two/other"]) await assert.rejects(ran({ level: "hard", model }), /another account/);
  for (const bad of [{ level: "huge" }, { level: "easy", model: "small" }, { level: "easy", model: "one/small", thinking: "max" }] as Record<string, string>[]) await assert.rejects(ran(bad), { name: "Error" });
  await saveSettings({ what: "easy", model: "one/small", thinking: "low" });
  assert.equal(await ran({ level: "Easy", model: "one/big" }), "one/small low"); // theirs goes first
  await saveSettings({ what: "easy", model: "", thinking: "" });
  await assert.rejects(ran({ level: "easy" }), /no model for easy/);
  await assert.rejects(saveSettings({ what: "tasks", model: "one/big", thinking: "low" }), /Unknown setting/);
  await assert.rejects(saveSettings({ what: "easy", model: "one/nope", thinking: "low" }), /No connected account/);
});

test("a model the person names goes before everything, and a follow-up stays with it", async () => {
  await saveSettings({ what: "hard", model: "one/big", thinking: "low" });
  assert.equal(await ran({ level: "hard", model: "two/other", named: "yes" }), "two/other low");
  assert.equal(await ran({ level: "hard", thinking: "medium", named: "yes" }), "one/big medium");
  const id = await begin({ level: "hard", model: "one/small", thinking: "medium", named: "yes" }); await ended(id);
  assert.equal((await more(id)).model, "one/small");
  assert.equal((await more(id, { model: "one/big", named: "yes" })).model, "one/big");
  await assert.rejects(more(id, { model: "two/other", named: "yes" }), /cannot go on with this session/);
});

test("a model that fails says so, and no other one steps in", async () => {
  down.add("one/big"); const before = sent.length;
  assert.equal((await ended(await begin({ goal: "begin" }))).error, "big is used up");
  await assert.rejects(ask({ rules: "", prompt: "go", workspace: project, tools: [], picked: { model: "one/big", thinking: "low" } }), /big is used up/);
  down.clear();
  assert.deepEqual(new Set(sent.slice(before).map((s) => s.model.split(" ")[0])), new Set(["one/big"]));
});

test("a workspace follows the main settings, but for what it has of its own", async () => {
  const other = join(home, "other"); mkdirSync(other); addWorkspace({ path: other });
  await saveSettings({ what: "hard", model: "one/big", thinking: "low" });
  await saveSettings({ workspace: project, what: "hard", model: "one/small", thinking: "medium" });
  assert.deepEqual([modelsFor(project).hard?.model, modelsFor(other).hard?.model, modelsFor(project).model], ["one/small", "one/big", "one/big"]);
  assert.equal(await ran({ level: "hard" }), "one/small medium");
  await saveSettings({ workspace: project, model: "two/other", thinking: "low" });
  assert.deepEqual([modelsFor(project).model, modelsFor(other).model, readSettings().model], ["two/other", "one/big", "one/big"]);
  assert.match(await describeModels(project), /Default: two\/other[^]*one\/small/);
  for (const what of ["default", "hard"]) await saveSettings({ workspace: project, what, model: "", thinking: "" });
  await saveSettings({ what: "hard", model: "one/plain", thinking: "" });
  assert.deepEqual([modelsFor(project).model, modelsFor(project).hard?.model], ["one/big", "one/plain"]); // follows the main ones again
  await assert.rejects(saveSettings({ workspace: "/etc", model: "one/big", thinking: "low" }), /not in the list/);
  await assert.rejects(saveSettings({ model: "", thinking: "" }), { name: "Error" }); // the main default cannot be taken away
});

test("a follow-up hears what the judge said of the round before, unless all was well", async () => {
  const judged = async (id: number) => { while (!readTasks().find((t) => t.id === id)!.rounds.at(-1)!.verdict) await new Promise((r) => setTimeout(r, 5)); }, told = () => sent.findLast((s) => s.who === "task")!.text;
  scores = ["4", "5"]; const id = await begin({ level: "hard" }); await ended(id); await judged(id); assert.equal(told(), "look");
  await more(id, { only_reads: "yes" }); assert.match(told(), /^more\n\nA judge said of your work before this: Half is missing\n[^]*change no files\.$/);
  await judged(id); await more(id); assert.equal(told(), "more");
});

test("a model picked in a chat is for that chat only, until a new one", async () => {
  const at = { workspace: project }, other = { workspace: join(home, "other") }, before = readSettings();
  const said = async () => { while (readChat(at).live.length) await new Promise((r) => setTimeout(r, 2)); return sent.findLast((s) => s.who === "lead")!.model; };
  await said(); newChat(at);
  await assert.rejects(pickChatModel({ ...at, model: "one/nope", thinking: "low" }), /No connected account/);
  assert.equal((await pickChatModel({ ...at, model: "one/small", thinking: "low" })).choice.model, "one/small");
  sendMessage({ ...at, text: "hi" }); assert.equal(await said(), "one/small low");
  assert.deepEqual([readSettings(), readChat(other).choice.model], [before, "one/big"]);
  await pickChatModel({ ...at, model: "two/other", thinking: "low" }); // starts over, and keeps the pick
  sendMessage({ ...at, text: "hi" }); assert.equal(await said(), "two/other low");
  assert.equal(readChat(at).choice.model, "two/other");
  const again: typeof import("../src/server/core/chat/index.ts") = await import(`../src/server/core/chat/index.ts?${"apart"}`);
  assert.equal(again.readChat(at).choice.model, "two/other"); // also after a restart
  assert.equal(newChat(at).choice.model, "one/big");
});

test("when the judge is not content, the model of the next level goes on, once", async () => {
  await saveSettings({ what: "easy", model: "one/small", thinking: "low" }); await saveSettings({ what: "medium", model: "one/big", thinking: "low" }); await saveSettings({ what: "hard", model: "one/plain", thinking: "" });
  const rounds = async (values: Record<string, string>, given: string[]) => { scores = given; const id = await begin(values); await ended(id); await new Promise((r) => setTimeout(r, 80)); await ended(id); await new Promise((r) => setTimeout(r, 80)); return readTasks().find((t) => t.id === id)!; };
  const task = await rounds({ level: "easy" }, ["3", "2", "1"]);
  assert.deepEqual(task.rounds.map((r) => [r.model, r.level, r.verdict?.score]), [["one/small", "easy", 3], ["one/big", "medium", 2]]);
  assert.match(task.rounds[1].goal, /3 of 5: Half is missing/); assert.equal(task.rounds[1].title, "Put right: t");
  assert.equal(sent.findLast((s) => s.who === "task")!.text.split("Half is missing").length, 2); // said once
  assert.match(sent.findLast((s) => s.who === "crew" && s.text.includes("How well did it do"))!.text, /as medium\. A weaker model did/);
  for (const [values, given] of [[{ level: "easy" }, ["4"]], [{ level: "medium" }, ["3"]], [{ level: "hard" }, ["1"]], [{ level: "easy", model: "one/small", named: "yes" }, ["1"]]] as const) assert.equal((await rounds(values, [...given])).rounds.length, 1);
  scores = ["1"]; await more(task.id); await new Promise((r) => setTimeout(r, 80)); assert.equal(readTasks().find((t) => t.id === task.id)!.rounds.length, 3); // a follow-up of the person's
  await saveSettings({ what: "medium", model: "", thinking: "" }); await saveSettings({ what: "hard", model: "two/other", thinking: "low" });
  assert.equal((await rounds({ level: "easy" }, ["1"])).rounds.length, 1); // another SDK cannot go on with it
  assert.match(await describeModels(project), /latest tasks on each, out of 5:.* one\/small .*3/);
});
