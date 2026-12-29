import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Shown } from "../src/server/core/chat/types.ts";
import type { Provider, Tool } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-")));
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { concludeCard, newChat, readChat, sawAnswers, sendMessage, stopAnswer } = await import("../src/server/core/chat/index.ts");

/** Answers with what it was given, waits on "wait" until stopped, and fails on "fail". */
const resumed: (string | undefined)[] = [], leadTools: Tool[][] = [];
const fake = (name: string, closed: string[]): Provider => ({
  look: async () => [{ id: "key", provider: name, way: "API key", connected: true, models: [{ id: "a/b", name: "AB", thinking: ["low", "high"] }, { id: "plain", name: "Plain", thinking: [] }] }],
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => { if (setup.tools !== "coding" && setup.tools.some((t) => t.name === "show")) leadTools.push(setup.tools); return {
    async send(text, model, thinking, onText, stop) {
      resumed.push(setup.session); setup.onSession?.("kept");
      onText(`${name} ${model} ${thinking} `, true);
      if (text === "fail") throw new Error("no credit");
      if (text === "wait") await new Promise((_, no) => stop.addEventListener("abort", () => no(new Error("aborted"))));
      onText(text, false);
    },
    close: () => void closed.push(name),
  }; },
});
const closed: string[] = [];
providers.one = fake("one", closed); providers.two = fake("two", closed);

test("providers keep to the app's folder, whatever the shell has set", async () => {
  process.env.ANTHROPIC_API_KEY = "stray";
  const { claudeEnv } = await import("../src/server/modules/claude/home.ts?stray" as "../src/server/modules/claude/home.ts"), { PI_DIR } = await import("../src/server/modules/pi/provider.ts");
  assert.deepEqual([claudeEnv.CLAUDE_CONFIG_DIR, PI_DIR], ["claude", "pi"].map((d) => join(home, ".seraphim", d)));
  assert.ok(!("ANTHROPIC_API_KEY" in claudeEnv));
});

test("one provider that fails leaves the others usable", async () => {
  providers.broken = { ...providers.one, look: async () => { throw new Error("no network"); } };
  const { accounts, errors } = await (await import("../src/server/core/providers/index.ts")).listAccounts();
  delete providers.broken;
  assert.deepEqual(errors, ["no network"]);
  assert.deepEqual(accounts.find((a) => a.provider === "one")!.models.map((m) => m.id), ["one/a/b", "one/plain"]);
});

/** As the page gets it, without the numbers of the messages. */
const read = (): Omit<Shown, "id">[] => JSON.parse(JSON.stringify(readChat({}).messages)).map(({ id: _, ...m }: Shown) => m);
const settled = async () => { while (readChat({}).live.length) await new Promise((r) => setTimeout(r, 1)); return read(); };
const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };

test("nothing is sent before a model is picked", () => assert.throws(() => sendMessage({ text: "hi" }), /Pick a model/));

test("only a connected model and one of its thinking levels can be saved", async () => {
  for (const bad of [{ model: "constructor/a", thinking: "low" }, { model: "onea/b", thinking: "low" }, { model: "one/x", thinking: "low" }, { model: "one/a/b", thinking: "max" }, { model: "one/plain", thinking: "low" }, { thinking: "low" }])
    await assert.rejects(saveSettings(bad), { constructor: (await import("../src/server/core/errors.ts")).Refused });
  assert.deepEqual(await saveSettings({ model: "one/a/b", thinking: "high" }), { model: "one/a/b", thinking: "high", tasks: 5 });
});

test("an answer uses the saved choice, and what is sent meanwhile waits for its turn", async () => {
  sendMessage({ text: "hi" });
  assert.deepEqual(sendMessage({ text: "again" }).live, [2, 4]);
  assert.deepEqual(await settled(), [{ from: "you", text: "hi" }, { from: "ai", text: "one a/b high hi", fresh: true }, { from: "you", text: "again" }, { from: "ai", text: "one a/b high again", fresh: true }]);
  sawAnswers({ ids: [2, 99, "x"] }); sendMessage({ text: "third" });
  assert.deepEqual((await settled()).map((m) => [m.fresh, m.old]), [[undefined, undefined], [undefined, true], [undefined, undefined], [true, undefined], [undefined, undefined], [true, undefined]]); // one that was not seen yet stays as it is
  newChat({});
});

test("a failure is shown, a stop is not one, and both leave the chat usable", async () => {
  sendMessage({ text: "fail" });
  assert.equal((await settled()).at(-1)!.error, "no credit");
  sendMessage({ text: "wait" }); stopAnswer({});
  assert.deepEqual((await settled()).at(-1), { from: "ai", text: "one a/b high ", fresh: true });
  sendMessage({ text: "ok" });
  assert.equal((await settled()).length, 6);
});

test("another provider starts over, and so does a new chat while one is answering", async () => {
  await saveSettings({ model: "two/plain", thinking: "" });
  sendMessage({ text: "wait" });
  assert.deepEqual([readChat({}).messages.length, readChat({}).sdk, closed.length], [2, "two", 2]);
  assert.deepEqual(newChat({}), { messages: [], live: [], sdk: undefined, choice: { model: "two/plain", thinking: "" }, elsewhere: {} });
  sendMessage({ text: "hi" });
  assert.equal((await settled())[1].text, "two plain  hi");
});

test("every task has a card of its own under the request, and the answer is written on it", async () => {
  const { continueTask, startTask, stopTask } = await import("../src/server/core/tasks/index.ts"), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const look = () => read().map((m) => [m.from, m.task && `${m.task.title} ${m.task.state}`]);
  newChat({});
  await startTask({ title: "early", goal: "look first" }, ""); await until(() => !!read()[0]?.text);
  assert.match((await settled())[0].text, /"early": done/); // in a new chat too, or nobody would hear of it
  sendMessage({ text: "wait" });
  await startTask({ title: "quick", goal: "look around" }, ""); await startTask({ title: "slow", goal: "wait" }, "");
  sendMessage({ text: "something else" }); stopAnswer({}); await until(() => !!read()[3]?.text);
  assert.deepEqual(look(), [["ai", "early done"], ["you", undefined], ["ai", undefined], ["ai", "quick done"], ["ai", "slow running"], ["you", undefined], ["ai", undefined]]);
  const quick = (await settled())[3];
  assert.match(quick.text, /not from the person[^]*"quick": done[^]*Report: two plain {2}look around[^]*They asked: "wait"[^]*leave their part out: "slow" \(still at work\)/);
  assert.equal(quick.fresh, true);
  assert.throws(() => concludeCard({ id: readChat({}).messages[4].id, concluded: true }), /no finished task/);
  const cards = readChat({}).messages; stopTask({ id: cards[4].task!.id, workspace: "" }); await wait(20);
  assert.deepEqual([(await settled())[4].text, look()[4]], ["", ["ai", "slow stopped"]]); // needs no word
  const done = (concluded: boolean) => concludeCard({ id: cards[3].id, concluded }).messages[3].concluded;
  assert.deepEqual([done(true), done(false)], [true, undefined]); assert.throws(() => concludeCard({ id: 1e6 }), /no finished task/);
  sendMessage({ text: "wait" }); await continueTask({ task: `${cards[3].task!.id}`, title: "more", goal: "wait" }, ""); stopAnswer({}); await wait(20);
  assert.deepEqual([look()[3], look().at(-1)], [["ai", "quick done"], ["ai", "more running"]]); // a follow-up gets a new card, and the old one stays
  newChat({}); assert.deepEqual(look(), [["ai", "more running"]]);
  stopTask({ id: readChat({}).messages[0].task!.id, workspace: "" }); await wait(20); newChat({});
});

test("a word that a task has started is left out, and a tapped button says which answer it belongs to", async () => {
  const { startTask } = await import("../src/server/core/tasks/index.ts"), open = providers.two.open;
  let said = ""; providers.two.open = (setup) => { const c = open(setup); return setup.tools === "coding" ? c : { ...c, async send(text, _m, _t, onText) { said = text; if (text === "go") await startTask({ title: "job", goal: "look" }, ""); onText(text === "go" ? "I've started both, read-only: the scripts and the sizes." : "Fine", true); } }; };
  newChat({}); sendMessage({ text: "go" }); await until(() => !!read()[1]?.text && !!read()[1].task);
  assert.deepEqual((await settled()).map((m) => [m.text, m.task?.title]), [["go", undefined], ["Fine", "job"]]);
  sendMessage({ text: "Fix it", about: readChat({}).messages[1].id }); await settled();
  assert.match(said, /^Fix it\n\n\(A tap on a button under this answer of yours: "Fine"\)/);
  assert.equal(read()[1].picked, "Fix it");
  providers.two.open = open; newChat({});
});

test("what a task found is not lost when the answer about it fails", async () => {
  const { startTask } = await import("../src/server/core/tasks/index.ts"), open = providers.two.open;
  newChat({}); providers.two.open = (setup) => { const c = open(setup); return { ...c, send: async (text, ...rest) => { if (text.startsWith("A note")) throw new Error("no credit"); await c.send(text, ...rest); } }; };
  sendMessage({ text: "wait" }); await startTask({ title: "find", goal: "look" }, ""); stopAnswer({}); await new Promise((r) => setTimeout(r, 200));
  const { text, error } = (await settled()).at(-1)!;
  assert.deepEqual([text, error], ["two plain  look", "no credit"]);
  providers.two.open = open; newChat({});
});

test("a long chat is shortened without the tasks the person concluded, and a card counts what it took to write", async () => {
  const { continueTask, startTask } = await import("../src/server/core/tasks/index.ts"), open = providers.two.open, setups: Parameters<typeof open>[0][] = [];
  providers.two.open = (setup) => { const c = open(setup), main = setup.tools !== "coding" && setup.tools.some((t) => t.name === "show"); if (main) setups.push(setup); return !main ? c : { ...c, async send(...all) { await c.send(...all); setup.onUse?.({ tokens: 9, cost: 1 }); } }; };
  newChat({}); await saveSettings({ model: "two/plain", thinking: "" }); await startTask({ title: "a", goal: "x" }, ""); await startTask({ title: "b", goal: "x" }, ""); await until(() => read().filter((m) => m.text).length === 2); await settled();
  const [a, b] = read().map((m) => m.task!), { over, keep } = setups.at(-1)!.tidy!;
  assert.ok(over < 100_000); assert.deepEqual([a.used?.main, b.used?.main], [{ tokens: 9, cost: 1 }, { tokens: 9, cost: 1 }]);
  assert.doesNotMatch(keep(), /finished with/); concludeCard({ id: readChat({}).messages[0].id, concluded: true });
  assert.match(keep(), new RegExp(`finished with these tasks, so leave them out: ${a.id}\\.$`));
  await continueTask({ task: `${a.id}`, title: "more", goal: "x" }, ""); assert.doesNotMatch(keep(), /finished with/); // it goes on after all
  await until(() => read().filter((m) => m.text).length === 3); providers.two.open = open; await settled(); newChat({});
});

test("the main agent can show things under its answer, and hears what is wrong with them", async () => {
  const show = async (values: Record<string, string>) => leadTools.at(-1)!.find((t) => t.name === "show")!.run(values);
  await assert.rejects(show({ kind: "buttons", lines: "Yes" }), /no answer/);
  newChat({}); sendMessage({ text: "wait" });
  await show({ kind: "rows", title: "Found", lines: "Login test | flaky | waits 200 ms | always\n\nRest" });
  await show({ kind: "buttons", lines: "Fix it\nLeave it" }); // shown last all the same
  await show({ kind: "bars", lines: "a | 1,200.5 MB\nb | 0 MB" });
  for (const [bad, why] of [[{ kind: "diagram", lines: "flowchart TD\n A[Page --> B" }, /cannot draw it[^]*line 2/], [{ kind: "diagram", lines: `flowchart TD\n${"bcdefgh".split("").map((to) => ` a --> ${to}[One of many boxes]`).join("\n")}` }, /wide, and a phone/], [{ kind: "bars", lines: "a | 900 MB\nb | 8 GB" }, /same unit/], [{ kind: "bars", lines: "a | -3" }, /from 0 up/], [{ kind: "bars", lines: "a | 1.234,5" }, /from 0 up/], [{ kind: "buttons", lines: "1\n2\n3\n4\n5" }, /at most 4/], [{ kind: "pie", lines: "a" }, /kind is/], [{ kind: "rows", lines: " " }, /no lines/], [{ kind: "rows", lines: "1\n2\n3\n4\n5\n6\n7" }, /at most 6/], [{ kind: "rows", lines: "one more" }, /Two things/]] as const) await assert.rejects(show(bad), why);
  stopAnswer({});
  assert.deepEqual((await settled()).at(-1)!.show, [
    { kind: "rows", title: "Found", rows: [{ name: "Login test", value: "flaky", more: "waits 200 ms | always" }, { name: "Rest" }] },
    { kind: "bars", bars: [{ name: "a", text: "1,200.5 MB", value: 1200.5 }, { name: "b", text: "0 MB", value: 0 }] },
    { kind: "buttons", options: ["Fix it", "Leave it"] },
  ]);
  sendMessage({ text: "wait" });
  await show({ kind: "diagram", title: "Flow", lines: "mindmap\n  root((App))\n    Page\n    Server" }); // it needs its spaces
  stopAnswer({});
  const [drawn] = (await settled()).at(-1)!.show!;
  assert.ok(drawn.kind === "diagram" && drawn.wide > 50 && /^<svg[^]*Server/.test(drawn.svg), JSON.stringify(drawn));
});

test("each workspace has a chat of its own, and tells when something is new in another", async () => {
  const { addWorkspace, removeWorkspace } = await import("../src/server/core/workspaces/index.ts"), { startTask } = await import("../src/server/core/tasks/index.ts");
  const [a, b] = ["a", "b"].map((name) => { const path = join(home, name); mkdirSync(path); addWorkspace({ path }); return path; });
  const done = async (workspace: string) => { while (readChat({ workspace }).live.length) await new Promise((r) => setTimeout(r, 1)); return readChat({ workspace }); };
  sendMessage({ workspace: a, text: "wait" });
  assert.deepEqual(readChat({ workspace: b }).elsewhere, { [a]: "working" });
  sendMessage({ workspace: b, text: "hi" }); // at the same time
  assert.deepEqual((await done(b)).messages.map((m) => m.text), ["hi", "two plain  hi"]);
  stopAnswer({ workspace: a }); await done(a); sawAnswers({ workspace: a, ids: [2] });
  assert.deepEqual(readChat({ workspace: b }).elsewhere, {}); // both were seen
  await startTask({ title: "sizes", goal: "look", folder: a }, a); await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual([readChat({ workspace: b }).elsewhere, readChat({ workspace: b }).messages.length], [{ [a]: "new" }, 2]);
  assert.equal(readChat({ workspace: a }).messages[2].task!.title, "sizes");
  sawAnswers({ workspace: a, ids: [3] });
  assert.deepEqual(readChat({ workspace: b }).elsewhere, {});
  newChat({ workspace: a });
  assert.equal(readChat({ workspace: b }).messages.length, 2);
  const again: typeof import("../src/server/core/chat/index.ts") = await import(`../src/server/core/chat/index.ts?${"apart"}`);
  assert.deepEqual([a, b].map((workspace) => again.readChat({ workspace }).messages.length), [0, 2]);
  sendMessage({ workspace: a, text: "wait" }); const offer = (lines: string) => leadTools.at(-1)!.find((t) => t.name === "show")!.run({ kind: "connect", lines });
  await offer("linear\nNotion"); await assert.rejects(offer("Acme"), /cannot be connected with a tap/); stopAnswer({ workspace: a });
  assert.deepEqual((await done(a)).messages.at(-1)!.show, [{ kind: "connect", services: ["Linear", "Notion"] }]);
  newChat({ workspace: a });
  removeWorkspace({ path: b });
  assert.throws(() => sendMessage({ workspace: b, text: "hi" }), /not in the list/);
});

test("the chat goes on after a restart, and one cut off in the middle says so", async () => {
  const start = (name: string): Promise<typeof import("../src/server/core/chat/index.ts")> => import(`../src/server/core/chat/index.ts?${name}`);
  newChat({}); sendMessage({ text: "hi" }); await settled(); assert.equal(resumed.at(-1), undefined);
  sendMessage({ text: "wait" }); await new Promise((r) => setTimeout(r, 5));
  const second = await start("second");
  assert.deepEqual(second.readChat({}).messages.map((m) => [m.from, m.error]), [["you", undefined], ["ai", undefined], ["you", undefined], ["ai", "Seraphim was restarted"]]);
  second.sendMessage({ text: "still there?" });
  while (second.readChat({}).live.length) await new Promise((r) => setTimeout(r, 1));
  assert.equal(resumed.at(-1), "kept");
  assert.match(second.readChat({}).messages.at(-1)!.text, /^two plain  still there/);
  const { startTask, stopTask } = await import("../src/server/core/tasks/index.ts");
  await startTask({ title: "long", goal: "wait" }, "");
  const id = [...readChat({}).messages, ...second.readChat({}).messages].findLast((m) => m.task)!.task!.id;
  const { onTask }: typeof import("../src/server/core/tasks/index.ts") = await import(`../src/server/core/tasks/index.ts?${"after"}`), cut: string[] = [];
  onTask((t) => cut.push(`${t.title} ${t.state} ${t.rounds.at(-1)!.error}`)); assert.deepEqual(cut, ["long stopped Seraphim was restarted"]);
  stopTask({ id, workspace: "" }); second.newChat({}); newChat({});
  assert.deepEqual((await start("third")).readChat({}), { messages: [], live: [], sdk: undefined, choice: { model: "two/plain", thinking: "" }, elsewhere: {} });
});

test("a note that was not passed on yet is still passed on after a restart", async () => {
  const start = (name: string): Promise<typeof import("../src/server/core/chat/index.ts")> => import(`../src/server/core/chat/index.ts?${name}`);
  const first = await start("waiting"), done = async (chat: typeof first) => { while (chat.readChat({}).live.length) await new Promise((r) => setTimeout(r, 1)); return chat.readChat({}).messages; };
  first.newChat({}); first.sendMessage({ text: "hi" }); await done(first);
  first.sendMessage({ text: "wait" });
  const { startTask } = await import("../src/server/core/tasks/index.ts");
  await startTask({ title: "kept", goal: "look again" }, ""); await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual([first.readChat({}).messages.length, first.readChat({}).messages[4].text], [5, ""]); // still waiting for the chat to be free
  const told = await done(await start("restarted"));
  assert.match(told.at(-1)!.text, /"kept": done[^]*Report: two plain {2}look again/);
  assert.equal((await done(await start("again"))).length, told.length); // and only once
  first.newChat({});
});
