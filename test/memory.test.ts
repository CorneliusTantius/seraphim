import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), work = join(home, "work"), play = join(home, "play");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(join(work, "shop"), { recursive: true }); mkdirSync(play);
const { addWorkspace } = await import("../src/server/core/workspaces/index.ts");
const { deleteMemory, forget, markMemories, memoryFor, readMemories, remember, searchMemory } = await import("../src/server/modules/memory/store.ts");
addWorkspace({ path: work }); addWorkspace({ path: play });
const wordOf = (text: string) => text.split(" ").at(-1)!, inFile = (text: string) => readFileSync(join(home, ".seraphim/memory.db")).includes(text);
const texts = () => readMemories().map((m) => m.text);

test("a workspace never sees the memory of another, and all see the shared one", async () => {
  await remember({ text: "The shop deploys from  main", }, work);
  await remember({ text: "The game deploys by hand" }, play);
  await remember({ text: "They like short answers", where: "shared" }, "", true);
  assert.deepEqual(readMemories().map((m) => m.workspace), ["", play, work]);
  const [inWork, inPlay, loose] = [work, play, ""].map((w) => memoryFor(w).start("how is deployment done"));
  assert.match(inWork, /short answers[^]*shop deploys from main/); assert.doesNotMatch(inWork, /game/);
  assert.match(inPlay, /game/); assert.doesNotMatch(inPlay, /shop/);
  assert.doesNotMatch(loose, /shop|game/);
  assert.match(await searchMemory(work).run({ words: 'DEPLOYING" OR (' }), /shop/);
  const redis = /memory (\d+)/.exec(await remember({ text: "Running the importer needs Redis" }, play))![1];
  for (const words of ["running", "runs", "import"]) assert.match(await searchMemory(play).run({ words }), /Redis/);
  await forget({ memory: redis }, play);
  assert.doesNotMatch(await searchMemory("").run({}), /shop|game/);
  assert.equal(statSync(join(home, ".seraphim/memory.db")).mode & 0o777, 0o600);
});

test("only clear facts in known places are saved, and once", async () => {
  await assert.rejects(remember({ text: "x".repeat(801), where: "shared" }, "", true), /at most/);
  await assert.rejects(remember({ text: "They like short answers", where: "shared" }, "", true), /looks like:\n- \[3\] shared: They/);
  await assert.rejects(remember({ text: "The shop now deploys from dev", where: "shared" }, work, true), /\[1\] .*work: The shop/); // or it would leak out of its workspace
  await assert.rejects(remember({ text: "new", where: "shared", replaces: "99" }, "", true), /no memory 99/);
  await assert.rejects(remember({ text: "Nothing to save.", where: "shared" }, "", true), /no need/);
  for (const secret of ["postgres://me:hunter2@db.local/x", "ghp_abcdefgh12345678", "Bearer 9f8e7d6c5b4a39281706f5e4d3c2b1a0"]) await assert.rejects(remember({ text: `The login is ${secret}`, where: "shared" }, "", true), /password or a key/);
  assert.equal(readMemories().length, 3);
});

test("whoever serves one workspace can neither read nor change the others, nor the shared ones", async () => {
  const id = (place: string) => `${readMemories().find((m) => m.workspace === place)!.id}`;
  for (const [place, why] of [[work, /no memory/], ["", /not yours/]] as const) {
    await assert.rejects(remember({ text: "The shop deploys from dev", replaces: id(place) }, play), why);
  }
  assert.doesNotMatch(await searchMemory(play).run({ words: "deploys" }), /shop/);
  await assert.rejects(forget({ memory: id(work) }, play), /no memory/);
  await assert.rejects(remember({ text: "The shop deploys from dev", replaces: id(work) }, play, true), /no memory/); // not even when the person is the one who asks
  await assert.rejects(remember({ text: "They like short answers" }, play), /shared: They/);
  assert.match(await remember({ text: "The level editor needs a restart after new sprites", where: "shared" }, play), new RegExp(`for ${play} and`));
  await forget({ memory: id(play) }, play);
  assert.equal(readMemories().length, 3);
});

test("a corrected or forgotten one is out of use, and the person can delete one", async () => {
  const id = readMemories().find((m) => m.workspace === play)!.id;
  await remember({ text: "The game deploys by itself", where: "shared", replaces: `${id}` }, play, true);
  assert.equal(readMemories()[0].workspace, play); // not where the agent put it
  assert.doesNotMatch(memoryFor(play).start("game"), /by hand/);
  await forget({ memory: `${readMemories()[0].id}` }, play);
  assert.deepEqual(texts(), ["They like short answers", "The shop deploys from main"]);
  await assert.rejects(forget({ memory: `${id}` }, play), /no memory/);
  const shared = readMemories().find((m) => !m.workspace)!.id;
  await assert.rejects(remember({ text: "The shop deploys from dev", where: "shared", replaces: `${shared}` }, work, true), /something else[^]*\[1\]/); // a guessed number
  assert.equal(readMemories().length, 2);
  const last = readMemories()[0], word = wordOf(last.text); assert.ok(inFile(word));
  assert.equal(deleteMemory({ id: last.id }).length, 1);
  assert.ok(!inFile(last.text)); // nor can it be read in the file
});

test("a session gets each memory once, only what fits the message, and again after it was compacted", async () => {
  const memory = memoryFor(work);
  assert.match(memory.start("deploy"), /from main/);
  assert.equal(memory.addTo("deploy the shop"), "deploy the shop");
  await remember({ text: "Tests need the database on" }, work);
  assert.equal(memory.addTo("what about the colours"), "what about the colours");
  assert.match(memory.addTo("run the tests"), /^run the tests\n\n<memory>[^]*database on/);
  assert.equal(memory.addTo("run the tests"), "run the tests");
  memory.compacted();
  assert.match(memory.addTo("run the tests"), /database on/);
  assert.equal(memory.addTo("deploy the shop"), "deploy the shop"); // still in its instructions
});

test("with too many to fit, the shared and the fitting ones go first", async () => {
  await remember({ text: "Never use purple", where: "shared" }, "", true);
  for (let i = 0; i < 60; i++) await remember({ text: `Filler ${i} ${"z".repeat(300)}`, different: "yes" }, work);
  const start = memoryFor(work).start("deploy the shop");
  assert.match(start, /from main/); assert.ok(start.length < 8800);
  assert.match(start, /purple/); // how they like things is never left out
  assert.match(start, /more that did not fit/);
  const memory = memoryFor(work); memory.start("nothing"); const before = memory.given().length;
  const left = readMemories().find((m) => m.workspace === work && !memory.given().some((g) => g.id === m.id))!;
  assert.match(await memory.search.run({ words: left.text }), new RegExp(`\\[${left.id}\\]`)); // still found,
  assert.ok(memory.given().length > before && memory.given().some((g) => g.id === left.id)); // and the judge hears of it
});

test("a new one still comes along when five better ones were given before", async () => {
  for (let i = 0; i < 6; i++) await remember({ text: `Release release release ${i} ${"q".repeat(9)}${i}`, different: "yes" }, play);
  const memory = memoryFor(play); memory.start("release");
  await remember({ text: "Before a release somebody has to ring the bell at the office door downstairs", different: "yes" }, play);
  assert.match(memory.addTo("release release"), /ring the bell/);
});

test("one text can take the place of several, which keeps what they did for others", async () => {
  const save = async (text: string) => Number(/memory (\d+)/.exec(await remember({ text, different: "yes" }, work))![1]), before = readMemories().length;
  const [a, b, bell] = [await save("The worker logs carry an outcome field"), await save("Count the worker logs by phone number, not by line"), await save("Ring the bell on Fridays")];
  markMemories(90, [{ id: a, helped: true, why: "x" }]); markMemories(91, [{ id: b, helped: true, why: "x" }]); markMemories(92, [{ id: b, helped: false, why: "x" }]);
  await assert.rejects(remember({ text: "Worker logs: read the outcome field and count by phone number", replaces: `${a}, ${bell}` }, work), new RegExp(`memory ${bell} is about something else`));
  await remember({ text: "Worker logs: read the outcome field and count by phone number", replaces: `${a}, ${b}` }, work);
  assert.equal(readMemories().length, before + 2); assert.deepEqual([readMemories()[0].helped, readMemories()[0].wrong], [2, null]);
  await assert.rejects(remember({ text: "The worker logs", replaces: `${a}` }, work), /no memory/);
});
