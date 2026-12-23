import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Provider } from "../src/providers/types.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
after(() => rmSync(home, { recursive: true }));
const { providers } = await import("../src/providers/index.ts"), { saveSettings } = await import("../src/settings/index.ts");
const { newChat, readChat, sendMessage, stopAnswer } = await import("../src/chat/index.ts");

/** Answers with what it was given, waits on "wait" until stopped, and fails on "fail". */
const fake = (name: string, closed: string[]): Provider => ({
  name,
  look: async () => ({ models: [{ id: "a/b", name: "AB", thinking: ["low", "high"] }, { id: "plain", name: "Plain", thinking: [] }], accounts: [] }),
  signIn: async () => {}, signOut: async () => {},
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
providers.one = fake("one", closed); providers.two = fake("two", closed);
test("providers keep to the app's folder, whatever the shell has set", async () => {
  process.env.ANTHROPIC_API_KEY = "stray";
  const { claudeEnv, PI_DIR } = await import("../src/providers/homes.ts?stray" as "../src/providers/homes.ts");
  assert.deepEqual([claudeEnv.CLAUDE_CONFIG_DIR, PI_DIR], ["claude", "pi"].map((d) => join(home, ".seraphim", d)));
  assert.ok(!("ANTHROPIC_API_KEY" in claudeEnv));
});

const settled = async () => { while (readChat().busy) await new Promise((r) => setTimeout(r, 1)); return readChat().messages; };

test("nothing is sent before a model is picked", () => assert.throws(() => sendMessage({ text: "hi" }), /Pick a model/));

test("only a real provider, model and thinking level can be saved", async () => {
  for (const bad of [{ provider: "constructor", model: "a/b", thinking: "low" }, { provider: "one", model: "x", thinking: "low" }, { provider: "one", model: "a/b", thinking: "max" }, { provider: "one", model: "plain", thinking: "low" }, { model: "a/b" }])
    await assert.rejects(saveSettings(bad), { constructor: (await import("../src/core/errors.ts")).Refused });
  assert.deepEqual(await saveSettings({ provider: "one", model: "a/b", thinking: "high" }), { title: "Seraphim", provider: "one", model: "a/b", thinking: "high" });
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

test("another provider starts over, and so does a new chat while one is answering", async () => {
  await saveSettings({ provider: "two", model: "plain", thinking: "" });
  sendMessage({ text: "wait" });
  assert.deepEqual([readChat().messages.length, closed], [2, ["one"]]);
  assert.deepEqual(newChat(), { messages: [], busy: false });
  sendMessage({ text: "hi" });
  assert.equal((await settled())[1].text, "two plain  hi");
});
