import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Provider } from "../src/server/core/providers/types.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
await import("../src/server/modules/index.ts");
const { providers } = await import("../src/server/core/providers/index.ts"), { answerSignIn, cancelSignIn, readSignIn, startSignIn } = await import("../src/server/core/signin/index.ts");

const keys: string[] = [], ended: string[] = [];
providers.one = {
  look: async () => [{ id: "key", provider: "One", way: "API key", connected: false, models: [] }],
  async signIn(_account, { signal, show, ask }) {
    signal.addEventListener("abort", () => ended.push("cancelled"));
    show("Look", [{ url: "https://one.test/", label: "Open" }, { url: "javascript:alert(1)", label: "Bad" }]);
    const [key] = await ask({ fields: [{ label: "Key", secret: true }] });
    if (key === "bad") throw new Error("wrong key");
    keys.push(key);
  },
  signOut: async () => {}, open: () => { throw new Error("not used"); },
} satisfies Provider;
const start = () => startSignIn({ account: "one/key" }), tick = () => new Promise((r) => setTimeout(r, 1));

test("a sign-in shows safe links, asks once, and never shows the answer", async () => {
  const { notes, question } = (await start())!;
  assert.deepEqual(notes, [{ message: "Look", links: [{ url: "https://one.test/", label: "Open" }] }]);
  assert.throws(() => answerSignIn({ id: question!.id, values: [" "] }), /Fill it in/);
  assert.ok(!JSON.stringify(answerSignIn({ id: question!.id, values: [" s3cret "] })).includes("s3cret"));
  assert.throws(() => answerSignIn({ id: question!.id, values: ["again"] }), /over/);
  await tick();
  assert.deepEqual([readSignIn(), keys], [null, ["s3cret"]]);
});

test("a failure stays on screen until it is dismissed", async () => {
  const id = (await start())!.question!.id;
  answerSignIn({ id, values: ["bad"] }); await tick();
  assert.deepEqual([readSignIn()?.error, readSignIn()?.question], ["wrong key", undefined]);
  assert.equal(cancelSignIn(), null);
});

test("a new sign-in replaces the old one, whose question no longer counts", async () => {
  ended.length = 0;
  const old = (await start())!.question!.id;
  await start(); await tick();
  assert.deepEqual([ended, readSignIn()?.error], [["cancelled"], undefined]);
  assert.throws(() => answerSignIn({ id: old, values: ["late"] }), /over/);
  cancelSignIn(); await tick();
  assert.equal(readSignIn(), null);
  await assert.rejects(startSignIn({ account: "one/nope" }), /Unknown account/);
  await assert.rejects(startSignIn({ account: "constructor/key" }), /Unknown account/);
});
