import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider, Setup } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), project = join(home, "project");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
const git = (folder: string, ...args: string[]) => execFileSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8", stdio: "pipe" }).trim();
mkdirSync(join(project, "sub"), { recursive: true }); git(project, "init", "-q");

mkdirSync(join(home, ".seraphim"));
writeFileSync(join(home, ".seraphim/tasks.json"), JSON.stringify([{ id: 4, title: "old", workspace: project, state: "running", rounds: [{ goal: "g", report: "" }] }]));
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { addWorkspace, removeWorkspace } = await import("../src/server/core/workspaces/index.ts");
const tasks = await import("../src/server/core/tasks/index.ts"), { describeTasks, onTask, readTasks } = tasks;
type Values = Record<string, string | undefined>;
const startTask = (values: Values) => tasks.startTask(values, project), continueTask = (values: Values) => tasks.continueTask(values, project), stopTask = ({ id }: { id: unknown }) => tasks.stopTask({ id, workspace: project });

const opened: Setup[] = [];
providers.one = {
  look: async () => [{ id: "key", provider: "One", way: "API key", connected: true, models: [{ id: "m", name: "M", thinking: [] }] }],
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => { if (setup.tools !== "coding") return { send: async () => {}, close() {} }; opened.push(setup); // the first is the librarian
    let heard = 0; return {
    async send(goal, _model, _thinking, onText, stop) {
      setup.onSession?.(setup.session ?? `s${opened.length}`);
      if (goal.startsWith("wait\n")) goal = "wait";
      heard++; onText("Looking.", true); onText("All ", true); onText("good.", false);
      if (goal === "again") onText(`Request ${heard}`, true);
      if (goal === "fail") throw new Error("no credit");
      if (goal === "wait") await new Promise((_, no) => stop.addEventListener("abort", () => no(new Error("aborted"))));
      if (goal !== "nothing") writeFileSync(join(setup.folder, "new"), "x");
    }, close() {},
  }; },
} satisfies Provider;
await saveSettings({ model: "one/m", thinking: "" });
addWorkspace({ path: project });

const ended = async (id: number) => { for (;;) { const t = readTasks().find((t) => t.id === id)!; if (t.rounds.at(-1)!.endedAt) return t; await new Promise((r) => setTimeout(r, 5)); } };
const begin = async (goal: string, folder?: string, only_reads?: string) => Number(/^Task (\d+)/.exec(await startTask({ title: goal, goal, folder, only_reads }))![1]);

test("a task cut off by a restart is not shown as running", () => assert.equal(readTasks()[0].state, "stopped"));

test("a task works right in the workspace, and never commits by itself", async () => {
  const task = await ended(await begin("change", project));
  assert.deepEqual([task.id, task.state, task.rounds[0].report, task.folder, opened.at(-1)!.folder], [5, "done", "All good.", project, project]);
  assert.match(git(project, "status", "--porcelain"), /new/);
  assert.match(opened.at(-1)!.instructions, /real folder.*uncommitted[^]*lazy senior developer/);
  assert.equal(JSON.parse(readFileSync(join(home, ".seraphim/tasks.json"), "utf8")).at(-1).state, "done");
});

test("a task is given the AGENTS.md of its folder, or else the CLAUDE.md, but none from another workspace", async () => {
  const folder = join(project, "guided"), told = async () => { await ended(await begin("nothing", folder)); return opened.at(-1)!.instructions; };
  const other = join(home, "linked"); mkdirSync(other); addWorkspace({ path: other }); writeFileSync(join(other, "AGENTS.md"), "not for tasks");
  mkdirSync(folder); symlinkSync(join(other, "AGENTS.md"), join(folder, "AGENTS.md"));
  assert.doesNotMatch(await told(), /not for tasks|The project's (AGENTS|CLAUDE)/);
  writeFileSync(join(folder, "CLAUDE.md"), "use tabs");
  assert.match(await told(), /The project's CLAUDE\.md[^]*use tabs/);
  rmSync(join(folder, "AGENTS.md")); writeFileSync(join(folder, "AGENTS.md"), "use spaces");
  assert.match(await told(), /The project's AGENTS\.md[^]*use spaces/); assert.doesNotMatch(opened.at(-1)!.instructions, /use tabs/);
  rmSync(folder, { recursive: true }); removeWorkspace({ path: other });
});

test("without a project it gets a folder of its own, kept only if something is in it", async () => {
  const kept = await ended(await begin("notes"));
  assert.ok(existsSync(join(kept.folder!, "new")));
  assert.equal((await ended(await begin("nothing"))).folder, undefined);
});

test("only workspaces are open to tasks", async () => {
  await assert.rejects(startTask({ title: "a", goal: "b", folder: home }), /not in a workspace/);
  await assert.rejects(startTask({ title: "a", goal: "b", folder: `${project}-other` }), /not in a workspace/);
  await assert.rejects(startTask({ title: "a", goal: "b", folder: join(project, "no/such") }), /no folder/);
  await assert.rejects(startTask({ title: "a", goal: "b", folder: "project" }), /full path/);
  await assert.rejects(startTask({ title: "a" }), /title and a goal/);
});

const stateOf = (id: number) => readTasks().find((t) => t.id === id)!.state;

test("one task at a time changes a folder: the next waits for it, and those that look can share", async () => {
  const id = await begin("wait", project), near = await begin("wait", join(project, "sub")), look = await begin("wait", project, "yes"), apart = await begin("nothing");
  assert.deepEqual([id, near, look].map(stateOf), ["running", "waiting", "waiting"]);
  assert.equal((await ended(apart)).state, "done"); // not held up by the others
  await assert.rejects(continueTask({ task: `${near}`, goal: "more" }), /still working/);
  stopTask({ id }); await ended(id);
  assert.deepEqual([near, look].map(stateOf), ["running", "waiting"]);
  const second = await begin("wait", project, "yes"), change = await begin("change", project);
  stopTask({ id: near }); await ended(near);
  assert.deepEqual([look, second, change].map(stateOf), ["running", "running", "waiting"]);
  stopTask({ id: look }); await ended(look); assert.equal(stateOf(change), "waiting");
  stopTask({ id: second });
  assert.equal((await ended(change)).state, "done");
});

test("a new project gets a new folder, so that several can be built side by side", async () => {
  const ids = [await begin("wait", join(project, "one")), await begin("wait", `${project}/two/`)];
  assert.deepEqual(readTasks().filter((t) => ids.includes(t.id)).map((t) => t.folder), [join(project, "one"), join(project, "two")]);
  assert.ok(existsSync(join(project, "two")));
  for (const id of ids) { stopTask({ id }); await ended(id); }
});

test("a follow-up goes on in the same session", async () => {
  const id = await begin("change", project), sessions = opened.length;
  await ended(id);
  await continueTask({ task: `${id}`, goal: "again" });
  await assert.rejects(continueTask({ task: `${id}`, goal: "again" }), /still working/);
  const task = await ended(id);
  assert.deepEqual([task.rounds.map((r) => r.goal), task.rounds[1].report, opened.length], [["change", "again"], "Request 2", sessions]);
  const loose = await begin("nothing"); await ended(loose); // its own folder is gone by now, and comes back
  await continueTask({ task: `${loose}`, goal: "more" });
  assert.ok(existsSync(join((await ended(loose)).folder!, "new")));
  await assert.rejects(continueTask({ task: "4", goal: "more" }), /session is over/); // from before a restart
});

test("after a restart a task goes on in the session it had, unless its workspace is gone", async () => {
  const id = await begin("change", project), { session } = await ended(id);
  const start = (name: string): Promise<typeof import("../src/server/core/tasks/index.ts")> => import(`../src/server/core/tasks/index.ts?${name}`), again = await start("again");
  await again.continueTask({ task: `${id}`, goal: "again" }, project);
  assert.deepEqual([opened.at(-1)!.session, opened.at(-1)!.folder], [session, project]);
  while (again.readTasks().some((t) => t.state === "running")) await new Promise((r) => setTimeout(r, 5));
  assert.equal(again.readTasks().find((t) => t.id === id)!.rounds.length, 2);
  removeWorkspace({ path: project });
  await assert.rejects((await start("later")).continueTask({ task: `${id}`, goal: "again" }, project), /not in a workspace/);
  addWorkspace({ path: project });
});

test("failures and stops are told apart, only a few run at once, and a stop is told once and at once", async () => {
  assert.equal((await ended(await begin("fail"))).rounds[0].error, "no credit");
  while (readTasks().some((t) => t.state === "running")) await new Promise((r) => setTimeout(r, 5));
  await saveSettings({ tasks: 2 });
  const ids = await Promise.all(["wait", "wait", "wait", "wait"].map((g) => begin(g)));
  assert.deepEqual([new Set(ids).size, ids.map(stateOf)], [4, ["running", "running", "waiting", "waiting"]]);
  await saveSettings({ tasks: 3 }); tasks.startWaiting();
  assert.deepEqual(ids.map(stateOf), ["running", "running", "running", "waiting"]);
  const told: string[] = []; onTask((t) => { if (t.rounds.at(-1)!.endedAt || t.state === "stopped") told.push(`${t.id} ${t.state}`); }); told.length = 0; // without the one from before the restart
  for (const id of ids.toReversed()) { stopTask({ id }); stopTask({ id }); }
  assert.deepEqual(told.toReversed(), ids.map((id) => `${id} stopped`));
  const [task] = await Promise.all(ids.map(ended));
  assert.equal(told.length, 4); // and not again once they have wound down
  assert.deepEqual([task.state, task.rounds[0].error, task.folder], ["stopped", undefined, undefined]);
  assert.match(describeTasks(project), new RegExp(`Task ${ids[0]} "wait" \\(Coder\\): stopped`));
  assert.throws(() => stopTask({ id: "x" }), /Unknown task/);
});

test("a task tells how far it is, only while it is at work", async () => {
  const id = await begin("wait"), now = () => readTasks().find((t) => t.id === id)!.rounds[0].progress, setup = opened.at(-1)!;
  const tell = (values: Values) => { if (setup.tools !== "coding") throw new Error("no task"); return setup.also.find((t) => t.name === "progress")!.run(values); };
  await tell({ step: "2", of: "4", doing: "Making the audio" });
  assert.deepEqual(now(), { step: 2, of: 4, doing: "Making the audio" });
  for (const bad of [{ step: "5", of: "4" }, { step: "0", of: "4" }, { step: "one", of: "4" }, { step: "1", of: "4000" }, {}] as Values[]) await assert.rejects(tell(bad), /whole numbers/);
  assert.equal(now()!.step, 2);
  stopTask({ id }); await ended(id); assert.equal(now(), undefined);
});

test("the person can follow what a task is doing, each output under its own command", async () => {
  const open = providers.one.open; let go = () => {};
  providers.one.open = (setup) => ({ close() {}, async send(_goal, _model, _thinking, onText) {
    if (setup.tools !== "coding") return;
    onText("First I ", true); onText("look.", false);
    setup.onStep('$ progress {"step":"1"}', "p"); setup.onStep("$ ls", "a"); setup.onStep("$ pwd", "b"); setup.onStep("Shown", "p"); setup.onStep("$ here", "b");
    onText("Then more.", true); await new Promise<void>((r) => { go = r; });
    for (let i = 0; i < 100; i++) setup.onStep(`$ ${i}`, `${i}`);
  } });
  const id = await begin("follow"), read = (workspace = project) => tasks.readSteps({ id: `${id}`, workspace }); await new Promise((r) => setTimeout(r, 100));
  const [, ls, pwd] = read().steps as { at: number; took?: number }[]; assert.ok(ls.at && ls.took === undefined && pwd.took! >= 0);
  assert.deepEqual(read(), { goal: "follow", earlier: 0, steps: [{ said: "First I look." }, { ran: "ls", call: "a", at: ls.at }, { ran: "pwd", call: "b", at: pwd.at, out: "$ here", took: pwd.took }, { said: "Then more." }] });
  assert.throws(() => read("/other"), /Unknown task/);
  go(); await ended(id); providers.one.open = open;
  assert.deepEqual([read().steps.length, read().earlier], [100, 4]);
});

test("a workspace neither sees nor touches the tasks and folders of another", async () => {
  const other = join(home, "other"); mkdirSync(other); addWorkspace({ path: other });
  await assert.rejects(tasks.startTask({ title: "a", goal: "b", folder: project }, other), /belongs to the workspace .*project.*switch/);
  const id = Number(/\d+/.exec(await tasks.startTask({ title: "apart", goal: "change", folder: other }, other))![0]);
  assert.equal((await ended(id)).workspace, other);
  assert.match(tasks.describeTasks(other), /apart/);
  assert.doesNotMatch(tasks.describeTasks(other), /"change"/);
  assert.doesNotMatch(describeTasks(project), /apart/);
  await assert.rejects(continueTask({ task: `${id}`, goal: "more" }), /Unknown task/);
  assert.throws(() => stopTask({ id }), /Unknown task/);
});

test("a task keeps what each of them took for it, and no cost once one is unknown", async () => {
  const { addUsed } = await import("../src/server/core/tasks/used.ts"), id = await begin("change", project), done = await ended(id), hear = opened.at(-1)!.onUse!;
  hear({ tokens: 10, cost: 0.5 }); hear({ tokens: 5, cost: 0.25 }); tasks.countMain({ id, round: 0 }, { tokens: 7, cost: 1 });
  assert.deepEqual({ ...done.rounds[0].used }, { agent: { tokens: 15, cost: 0.75 }, main: { tokens: 7, cost: 1 } });
  addUsed(done.rounds[0], "agent", { tokens: 1 }); addUsed(done.rounds[0], "agent", { tokens: 1, cost: 1 });
  assert.deepEqual({ ...done.rounds[0].used!.agent }, { tokens: 17, cost: undefined });
  await continueTask({ task: `${id}`, goal: "nothing" }); await ended(id); hear({ tokens: 3, cost: 0 });
  assert.equal(done.rounds[1].used!.agent!.tokens, 3); assert.equal(done.rounds[0].used!.agent!.tokens, 17); // each request has its own
});
