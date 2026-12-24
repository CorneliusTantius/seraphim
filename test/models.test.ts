import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider } from "../src/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), project = join(home, "project");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
mkdirSync(project);
const { providers } = await import("../src/providers/index.ts"), { saveSettings } = await import("../src/settings/index.ts"), { addWorkspace } = await import("../src/workspaces/index.ts");
const { continueTask, readTasks, startTask } = await import("../src/tasks/index.ts"), { newChat, readChat, sendMessage } = await import("../src/chat/index.ts"), { ask } = await import("../src/crew/ask.ts");

/** Those in `down` fail, after a first step when they are asked to "begin". */
const down = new Set<string>(), sent: { who: string; text: string; model: string; session?: string }[] = [];
const model = (id: string, thinking = ["low", "medium"]) => ({ id, name: id, thinking });
const fake = (key: string, accounts: Record<string, string[]>): Provider => ({
  look: async () => Object.entries(accounts).map(([id, models]) => ({ id, provider: key, way: id, connected: true, models: models.map((m) => model(m, m === "plain" ? [] : undefined)) })),
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => ({ async send(text, id, thinking, onText) {
    const who = setup.tools === "coding" ? "task" : setup.tools.some((t) => t.name === "show") ? "lead" : "crew";
    sent.push({ who, text, model: `${key}/${id} ${thinking}`.trim(), session: setup.session });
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

test("the fallback goes on in the same session, and the next request is for the first model again", async () => {
  down.add("one/big");
  const id = await begin({ goal: "begin" });
  assert.equal((await ended(id)).error, "big is used up"); // none picked
  await saveSettings({ what: "fallback", model: "one/small", thinking: "low" });
  const round = await more(id, { goal: "begin again" });
  assert.deepEqual([round.model, round.instead, round.error, round.report], ["one/small", { model: "one/big", thinking: "medium" }, undefined, "small did it"]);
  assert.match(sent.findLast((s) => s.who === "task")!.text, /^You were cut off[^]*begin again/);
  down.clear();
  assert.deepEqual([(await more(id)).model, readTasks().find((t) => t.id === id)!.rounds.at(-1)!.instead], ["one/big", undefined]);
  down.add("one/big"); down.add("one/small");
  assert.equal((await ended(await begin({}))).error, "big is used up\nThe fallback failed too: small is used up");
  down.clear();
});

test("a fallback of another SDK gets a session of its own and what happened so far, and keeps the task", async () => {
  await saveSettings({ what: "fallback", model: "two/other", thinking: "low" });
  const id = await begin({ goal: "first" }); await ended(id);
  down.add("one/big");
  assert.equal((await more(id, { goal: "begin second" })).report, "other did it");
  const { text, session } = sent.findLast((s) => s.who === "task")!;
  assert.match(text, /^Another agent began this[^]*Asked: first\nReport: big did it[^]*\$ touch half[^]*The request:\nbegin second/);
  assert.deepEqual([session, readTasks().find((t) => t.id === id)!.session], [undefined, "two-session"]);
  down.clear();
  assert.equal((await more(id)).model, "two/other"); // the other SDK has the session now
});

test("in the chat the fallback answers too, and the chat hears of it later", async () => {
  const at = { workspace: project }, settled = async () => { while (readChat(at).live.length) await new Promise((r) => setTimeout(r, 2)); return readChat(at).messages; }, last = () => sent.findLast((s) => s.who === "lead")!;
  await settled(); newChat(at);
  sendMessage({ ...at, text: "hello" }); await settled();
  down.add("one/big"); sendMessage({ ...at, text: "and now" });
  const answer = (await settled()).at(-1)!;
  assert.deepEqual([answer.text, answer.by, answer.error], ["other did it", "two/other", undefined]); // without what the first one had begun
  assert.match(last().text, /The person: hello\nYour answer: big did it[^]*Now:\nand now[^]*read list_tasks/);
  down.clear();
  for (const heard of [true, false]) { sendMessage({ ...at, text: "back" }); await settled(); assert.equal(/another model did:[^]*The person: and now\nYour answer: other did it[^]*Now:\nback/.test(last().text), heard); }
  assert.equal(last().model, "one/big medium");
  await saveSettings({ what: "fallback", model: "one/small", thinking: "low" });
  down.add("one/big"); sendMessage({ ...at, text: "same" });
  assert.deepEqual([(await settled()).at(-1)!.text, last().model, last().text.startsWith("same")], ["small did it", "one/small low", true]);
  down.add("one/small"); sendMessage({ ...at, text: "both" });
  assert.match((await settled()).at(-1)!.error!, /big is used up\nThe fallback failed too: small is used up/);
  down.clear(); newChat(at);
});

test("the crew falls back as well, but never does a thing twice", async () => {
  const asked = { rules: "", prompt: "go", workspace: project, tools: [], picked: { model: "one/big", thinking: "low" } };
  down.add("one/big");
  assert.equal(await ask(asked), "small did it");
  const open = providers.one.open; let saved = 0;
  providers.one.open = (setup) => ({ ...open(setup), async send() { if (setup.tools !== "coding") await setup.tools[0].run({}); throw new Error("too late"); } });
  await assert.rejects(ask({ ...asked, tools: [{ name: "save", description: "", fields: {}, run: async () => `${++saved}` }] }), /too late/);
  assert.equal(saved, 1);
  providers.one.open = open; down.clear();
});
