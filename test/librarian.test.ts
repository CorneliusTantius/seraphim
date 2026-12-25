import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider, Setup, Tool } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), project = join(home, "project");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(project);
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), { readMemories } = await import("../src/server/modules/memory/store.ts");
const tasks = await import("../src/server/core/tasks/index.ts"), { readTasks } = tasks, { fileNote } = await import("../src/server/modules/memory/librarian.ts");

const startTask = (values: Record<string, string>) => tasks.startTask(values, project), continueTask = (values: Record<string, string>) => tasks.continueTask(values, project);
const reviews: { setup: Setup; prompt: string }[] = [];
let judged = false; // until then the judge is content, and left out here
let act = async (_: Record<string, Tool["run"]>) => {}, closed = 0;
providers.one = {
  look: async () => [{ id: "key", provider: "One", way: "API key", connected: true, models: [{ id: "m", name: "M", thinking: [] }] }],
  signIn: async () => {}, signOut: async () => {},
  open: (setup) => ({
    async send(prompt, _model, _thinking, onText) {
      if (setup.tools === "coding") {
        if (prompt === "fail") throw new Error("no credit");
        setup.onStep("$ npm test"); setup.onStep(`start${"x".repeat(5000)}needs the database`);
        return onText(`Did ${prompt}`, true);
      }
      const give = setup.tools.find((t) => t.name === "give_score");
      if (give && !judged) return void await give.run({ score: "5", why: "Fine" });
      reviews.push({ setup, prompt });
      await act(Object.fromEntries(setup.tools.map((t) => [t.name, t.run])));
      onText("Done.", true);
    },
    close() { if (setup.tools !== "coding" && setup.tools.some((t) => t.name === "remember")) closed++; },
  }),
} satisfies Provider;
await saveSettings({ model: "one/m", thinking: "" });
addWorkspace({ path: project });
const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };

test("every finished task is reviewed, with what was run, and saved for its own workspace only", async () => {
  act = async ({ remember }) => { await remember({ text: "The tests need the database on", where: "shared" }); };
  await startTask({ title: "Tests", goal: "run the tests", folder: project });
  await until(() => closed === 1);
  const { prompt, setup } = reviews[0];
  assert.match(prompt, /Asked: run the tests[^]*\$ npm test\nstart[^]*cut[^]*needs the database[^]*Did run the tests/);
  assert.ok(prompt.length < 4000);
  assert.deepEqual((setup.tools as Tool[]).map((t) => t.name), ["remember", "search_memory"]); // a task never makes it forget
  assert.deepEqual(readMemories().map((m) => [m.workspace, m.text]), [[project, "The tests need the database on"]]);
});

test("a follow-up is reviewed too, with what came before and only its own commands", async () => {
  act = async () => {};
  await continueTask({ task: "1", goal: "no, use pnpm here" });
  await until(() => closed === 2);
  assert.match(reviews[1].prompt, /Asked before: run the tests[^]*Asked: no, use pnpm here/);
  assert.equal(reviews[1].prompt.split("$ npm test").length, 2);
  assert.match(reviews[1].setup.instructions, /need the database/); // it knows what is there already
});

test("a failed task is not reviewed, and a librarian that fails leaves the task as it was", async () => {
  judged = true;
  await startTask({ title: "a", goal: "fail" });
  await until(() => readTasks().at(-1)!.state === "failed");
  act = async () => { throw new Error("no network"); };
  const heard: string[] = [], error = console.error; console.error = (m) => { heard.push(m); };
  await startTask({ title: "b", goal: "fine", folder: project });
  await until(() => heard.length > 1); console.error = error;
  assert.equal(reviews.length, 4); // the judge, and the librarian all the same
  assert.match(heard.join("|"), /^The judge could not look at task 3: no network\|The librarian could not review task 3: no network$/);
  assert.equal(readTasks().at(-1)!.state, "done");
});

test("a note from the chat may go anywhere, and the answer names only what was really saved", async () => {
  act = async ({ remember }) => { await remember({ text: "They like short answers", where: "shared" }); };
  const picked = { model: "one/m", thinking: "" };
  assert.match(await fileNote("I like short answers", picked, project), /^Saved as memory \d+, shared: They like/);
  assert.match(reviews.at(-1)!.prompt, new RegExp(project));
  act = async () => {};
  assert.match(await fileNote("nice weather", picked, project), /^Nothing was saved/);
});

test("the judge marks the memories a task was given, and the librarian looks at the wrong ones again", async () => {
  const own = readMemories().find((m) => m.workspace)!, shared = readMemories().find((m) => !m.workspace)!, heard: string[] = [], before = reviews.length;
  const no = (e: Error) => { heard.push(e.message); };
  act = async ({ judge_memory, give_score, forget }) => {
    if (give_score) {
      await judge_memory({ memory: "99", verdict: "wrong", why: "x" }).catch(no); await judge_memory({ memory: `${own.id}`, verdict: "maybe", why: "x" }).catch(no); await judge_memory({ memory: `${own.id}`, verdict: "unused", why: "x" });
      await judge_memory({ memory: `${own.id}`, verdict: "wrong", why: "They ran without it" }); await judge_memory({ memory: `${shared.id}`, verdict: "wrong", why: "They asked for more" });
      return void await give_score({ score: "4", why: "Slow" });
    }
    await forget({ memory: `${shared.id}` }).catch(no); await forget({ memory: `${own.id}` });
  };
  await startTask({ title: "Again", goal: "run the tests again", folder: project });
  await until(() => reviews.length === before + 2 && !readMemories().some((m) => m.id === own.id));
  const [judged, reviewed] = reviews.slice(before);
  assert.match(judged.prompt, new RegExp(`The memories it was given:[^]*\\[${own.id}\\] The tests need`)); assert.doesNotMatch(judged.setup.instructions, /The tests need/); // once is enough
  assert.match(reviewed.prompt, new RegExp(`\\[${own.id}\\] The tests need the database on\\n  The judge: They ran without it`)); assert.doesNotMatch(reviewed.prompt, /asked for more/);
  assert.match(heard.join("|"), /not given a memory 99\|Say helped, wrong or.*\|.*so it stays/);
  assert.deepEqual(readMemories().map((m) => [m.id, m.helped, m.wrong]), [[shared.id, 0, "They asked for more"]]);
  assert.deepEqual(readTasks().at(-1)!.rounds[0].verdict, { score: 4, why: "Slow" });
});

test("a later word of the judge counts, and what the person deletes leaves nothing", async () => {
  const { id } = readMemories()[0], { markMemories, deleteMemory } = await import("../src/server/modules/memory/store.ts");
  markMemories(7, [{ id, helped: false, why: "no" }]); markMemories(8, [{ id, helped: true, why: "yes" }]); markMemories(7, [{ id, helped: true, why: "after all" }]);
  assert.deepEqual([readMemories()[0].helped, readMemories()[0].wrong], [2, null]);
  deleteMemory({ id }); markMemories(9, []);
  assert.equal(readMemories().length, 0);
});

test("a task adds two at most, and once there are too many they are tidied, not again until more came", async () => {
  const errors: string[] = [], no = (e: Error) => { errors.push(e.message); }, about = (i: number) => `Subject${i} ${`${"abcdefghijklmnopqrstuvwx"[i].repeat(4)} `.repeat(62)}`;
  const own = () => readMemories().filter((m) => m.workspace), ran = () => reviews.filter((r) => (r.setup.tools as Tool[]).some((t) => t.name === "merge")).length;
  let n = 0;
  act = async ({ remember, merge, forget }) => {
    if (remember) for (let i = 0; i < 3; i++) await remember({ text: about(n++), different: "yes" }).catch((e) => { n--; no(e); });
    if (!merge) return;
    const [a, b, c] = own().reverse();
    await Promise.resolve().then(() => merge({ text: "new" })).catch(no); await merge({ memories: `${a.id} and ${b.id}`, text: `${a.text} ${b.text}` }); await forget({ memory: `${c.id}` });
  };
  const go = async () => { const c = closed; await startTask({ title: "x", goal: "x", folder: project }); await until(() => closed === c + 1); await new Promise((r) => setTimeout(r, 20)); };
  for (let i = 0; i < 6; i++) await go();
  assert.equal(own().length, 12); assert.equal(ran(), 0); assert.match(errors[0], /2 new ones are enough/);
  await go(); await until(() => ran() === 1 && own().length === 12);
  await go(); await go(); assert.equal(ran(), 1);
  assert.match(errors.join(), /which ones it takes the place of/);
});
