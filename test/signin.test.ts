import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Provider } from "../src/providers/types.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
after(() => rmSync(home, { recursive: true }));
const { providers } = await import("../src/providers/index.ts"), { answerSignIn, cancelSignIn, readSignIn, startSignIn } = await import("../src/signin/index.ts");

const keys: string[] = [], ended: string[] = [];
providers.one = {
  name: "One", look: async () => ({ models: [], accounts: [{ id: "key", name: "One key", group: "API key", signedIn: false }] }),
  async signIn(_account, { signal, show, ask }) {
    signal.addEventListener("abort", () => ended.push("cancelled"));
    show("Look", [{ url: "https://one.test/", label: "Open" }, { url: "javascript:alert(1)", label: "Bad" }]);
    const key = await ask({ message: "Key", secret: true });
    if (key === "bad") throw new Error("wrong key");
    keys.push(key);
  },
  signOut: async () => {}, open: () => { throw new Error("not used"); },
} satisfies Provider;
const start = () => startSignIn({ provider: "one", account: "key" }), tick = () => new Promise((r) => setTimeout(r, 1));

test("a sign-in shows safe links, asks once, and never shows the answer", async () => {
  const { notes, question } = (await start())!;
  assert.deepEqual(notes, [{ message: "Look", links: [{ url: "https://one.test/", label: "Open" }] }]);
  assert.throws(() => answerSignIn({ id: question!.id, value: " " }), /Fill it in/);
  assert.ok(!JSON.stringify(answerSignIn({ id: question!.id, value: " s3cret " })).includes("s3cret"));
  assert.throws(() => answerSignIn({ id: question!.id, value: "again" }), /over/);
  await tick();
  assert.deepEqual([readSignIn(), keys], [null, ["s3cret"]]);
});

test("a failure stays on screen until it is dismissed", async () => {
  const id = (await start())!.question!.id;
  answerSignIn({ id, value: "bad" }); await tick();
  assert.deepEqual([readSignIn()?.error, readSignIn()?.question], ["wrong key", undefined]);
  assert.equal(cancelSignIn(), null);
});

test("a new sign-in replaces the old one, whose question no longer counts", async () => {
  ended.length = 0;
  const old = (await start())!.question!.id;
  await start(); await tick();
  assert.deepEqual([ended, readSignIn()?.error], [["cancelled"], undefined]);
  assert.throws(() => answerSignIn({ id: old, value: "late" }), /over/);
  cancelSignIn(); await tick();
  assert.equal(readSignIn(), null);
  await assert.rejects(startSignIn({ provider: "one", account: "nope" }), /Unknown account/);
  await assert.rejects(startSignIn({ provider: "constructor", account: "key" }), /Unknown provider/);
});
