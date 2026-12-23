import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Source } from "../src/chat/types.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
after(() => rmSync(home, { recursive: true }));
const { sources } = await import("../src/chat/sources.ts"), { saveSettings } = await import("../src/settings/index.ts");
const { newChat, readChat, sendMessage, stopAnswer } = await import("../src/chat/index.ts");

/** Answers with what it was given, waits on "wait" until stopped, and fails on "fail". */
const fake = (name: string, closed: string[]): Source => ({
  name,
  models: async () => [{ id: "a/b", name: "AB", thinking: ["low", "high"] }, { id: "plain", name: "Plain", thinking: [] }],
  open: () => ({
    async send(text, model, thinking, onText, stop) {
      onText(`${name} ${model} ${thinking} `);
      if (text === "fail") throw new Error("no credit");
      if (text === "wait") await new Promise((_, no) => stop.addEventListener("abort", () => no(new Error("aborted"))));
      onText(text);
    },
    close: () => void closed.push(name),
  }),
});
const closed: string[] = [];
sources.one = fake("one", closed); sources.two = fake("two", closed);
const settled = async () => { while (readChat().busy) await new Promise((r) => setTimeout(r, 1)); return readChat().messages; };

test("nothing is sent before a model is picked", () => assert.throws(() => sendMessage({ text: "hi" }), /Pick a model/));

test("only a real source, model and thinking level can be saved", async () => {
  for (const bad of [{ source: "constructor", model: "a/b", thinking: "low" }, { source: "one", model: "x", thinking: "low" }, { source: "one", model: "a/b", thinking: "max" }, { source: "one", model: "plain", thinking: "low" }, { model: "a/b" }])
    await assert.rejects(saveSettings(bad), { constructor: (await import("../src/errors.ts")).Refused });
  assert.deepEqual(await saveSettings({ source: "one", model: "a/b", thinking: "high" }), { title: "Seraphim", source: "one", model: "a/b", thinking: "high" });
});

test("an answer uses the saved choice, one at a time", async () => {
  sendMessage({ text: "hi" });
  assert.throws(() => sendMessage({ text: "again" }), /Still answering/);
  assert.deepEqual(await settled(), [{ from: "you", text: "hi" }, { from: "ai", text: "one a/b high hi" }]);
});

test("a failure is shown, a stop is not one, and both leave the chat usable", async () => {
  sendMessage({ text: "fail" });
  assert.equal((await settled()).at(-1)!.error, "no credit");
  sendMessage({ text: "wait" }); stopAnswer();
  assert.deepEqual((await settled()).at(-1), { from: "ai", text: "one a/b high " });
  sendMessage({ text: "ok" });
  assert.equal((await settled()).length, 8);
});

test("another source starts over, and so does a new chat while one is answering", async () => {
  await saveSettings({ source: "two", model: "plain", thinking: "" });
  sendMessage({ text: "wait" });
  assert.deepEqual([readChat().messages.length, closed], [2, ["one"]]);
  assert.deepEqual(newChat(), { messages: [], busy: false });
  sendMessage({ text: "hi" });
  assert.equal((await settled())[1].text, "two plain  hi");
});
