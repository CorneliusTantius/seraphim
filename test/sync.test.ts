import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Synced } from "../src/server/modules/sync/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), data = join(home, ".seraphim"), hub = join(home, "hub"), bin = join(home, "bin");
process.env.HOME = home; process.env.PATH = `${bin}:${process.env.PATH}`;
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
mkdirSync(bin); mkdirSync(hub);
// Stands in for GitHub: a repo in a folder, and a file that says who may see it.
writeFileSync(join(bin, "gh"), `#!/bin/sh
case "$1 $2" in
"repo view") [ -f ${hub}/who ] || { echo "GraphQL: Could not resolve to a Repository with the name 'me/$3'." >&2; exit 1; }; echo "{\\"url\\":\\"file://${hub}/repo\\",\\"visibility\\":\\"$(cat ${hub}/who)\\",\\"owner\\":{\\"login\\":\\"me\\"}}";;
"repo create") [ "$4" = --private ] && git init --quiet --bare ${hub}/repo && printf PRIVATE > ${hub}/who;;
esac`, { mode: 0o755 });

const { memory } = await import("../src/server/modules/memory/index.ts"), { sync } = await import("../src/server/modules/sync/index.ts");
const put = (name: string, text: string) => writeFileSync(join(data, name), text), has = (name: string) => readFileSync(join(data, name), "utf8");
async function done(call: string, given = {}) {
  sync.api![call](given);
  for (;;) { const s = sync.api!["GET /api/sync"]({}) as Synced; if (!s.busy) return s; await new Promise((r) => setTimeout(r, 20)); }
}
const sealed = () => execFileSync("git", ["-C", join(hub, "repo"), "show", "HEAD:seraphim.sealed"]), copies = () => Number(execFileSync("git", ["-C", join(hub, "repo"), "rev-list", "--count", "HEAD"]));
let key = "";

test("the copy has everything, in a private repo that shows none of it", async () => {
  put("chats.json", "the chat"); put("apis.json", "sk-the-key"); put("links.json", "only here");
  mkdirSync(join(data, "claude/telemetry"), { recursive: true }); put("claude/.credentials.json", "the login"); put("claude/telemetry/x", "noise");
  const s = await done("POST /api/sync");
  assert.equal(s.error, undefined); assert.ok(s.at); assert.equal(copies(), 1);
  assert.deepEqual(execFileSync("git", ["-C", join(hub, "repo"), "ls-tree", "--name-only", "HEAD"], { encoding: "utf8" }).trim().split("\n"), ["README.md", "seraphim.sealed"]);
  assert.doesNotMatch(sealed().toString("latin1"), /the chat|sk-the-key|the login/);
  key = has("sync.key"); assert.equal(statSync(join(data, "sync.key")).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(s).includes(key), "a task could read it from the API"); assert.ok(!existsSync(join(data, "sync")));
});

test("only the right key fetches it, and it is used from the next start on", async () => {
  put("chats.json", "a newer chat"); put("apis.json", "none");
  assert.match((await done("POST /api/sync/fetch", { key: "short" })).error!, /not a whole key/);
  assert.match((await done("POST /api/sync/fetch", { key: "A".repeat(43) })).error!, /does not fit/);
  assert.ok(!existsSync(join(data, "restored")));
  assert.equal((await done("POST /api/sync/fetch", { key: ` ${key}\n` })).ready, true);
  assert.equal(has("chats.json"), "a newer chat");
  assert.throws(() => sync.api!["POST /api/sync"]({}), /Restart/);
  await import(`../src/server/modules/sync/restored.ts?${"again"}`);
  assert.equal(has("chats.json"), "the chat"); assert.equal(has("apis.json"), "sk-the-key"); assert.equal(has("claude/.credentials.json"), "the login");
  assert.equal(has("links.json"), "only here"); assert.equal(has("sync.key"), key); assert.ok(!existsSync(join(data, "claude/telemetry"))); assert.ok(statSync(join(data, "memory.db")).size);
  assert.equal(has(`${readdirSync(data).find((n) => n.startsWith("before-"))}/chats.json`), "a newer chat");
  assert.ok(memory);
});

test("a copy from another computer is not replaced unless the person says so", async () => {
  assert.equal((await done("POST /api/sync")).error, undefined, "after fetching, this one goes on from there");
  rmSync(join(data, "sync.json"));
  const s = await done("POST /api/sync");
  assert.equal(s.other, true); assert.match(s.error!, /another computer/); assert.equal(copies(), 2);
  assert.equal((await done("POST /api/sync", { over: true })).error, undefined); assert.equal(copies(), 3, "the older ones are kept");
});

test("nothing goes to a repo others can see", async () => {
  writeFileSync(join(hub, "who"), "PUBLIC");
  assert.match((await done("POST /api/sync")).error!, /not private/); assert.equal(copies(), 3);
});
