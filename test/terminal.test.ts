import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Opened, Written } from "../src/server/modules/terminal/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), workspace = join(home, "work");
process.env.HOME = home; process.env.SHELL = "/bin/bash";
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
mkdirSync(workspace); writeFileSync(join(workspace, "near"), "it is here"); writeFileSync(join(home, "private"), "a secret");
const { terminal } = await import("../src/server/modules/terminal/index.ts"), { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), { wallProblem } = await import("../src/server/core/wall.ts");
const skip = wallProblem() || false, call = async <T>(name: string, given: object = {}) => await terminal.api![name]({ workspace, ...given }) as T;
const open = () => call<Opened>("POST /api/terminal", { cols: 90, rows: 20 }), type = (id: string, keys: string) => call("POST /api/terminal/keys", { id, keys });
/** Reads on until `wanted` is there. */
async function until(id: string, wanted: RegExp, from = 0) {
  let all = "", at = from;
  for (;;) {
    const news = await call<Written>("GET /api/terminal", { id, from: String(at) });
    all += news.text; at = news.at;
    if (wanted.test(all)) return { all, at };
    assert.ok(!news.over, `it ended with: ${all}`);
  }
}

test("only a workspace has a terminal", async () => {
  await assert.rejects(open(), /needs a workspace/);
  await assert.rejects(call("POST /api/terminal", { workspace: "/" }), /needs a workspace/);
  addWorkspace({ path: workspace });
});

test("it runs what is typed, in the workspace and behind the wall", { skip, timeout: 30_000 }, async () => {
  const { id, old } = await open();
  assert.equal(old, 0);
  await type(id, "pwd; cat near; stty size; [ -t 0 ] && echo real-$((40+2))\r");
  const { all, at } = await until(id, /real-42/);
  assert.match(all, /it is here/); assert.match(all, /20 90/);
  await type(id, `cat ${home}/private; echo done-$((1+1))\r`);
  const walled = await until(id, /done-2/, at);
  assert.doesNotMatch(walled.all, /a secret/); assert.match(walled.all, /No such file|not permitted/);
  await call("POST /api/terminal/size", { id, cols: 50, rows: 10 });
  await type(id, "stty size\r"); await until(id, /10 50/, walled.at);
});

test("it goes on when the page is gone, and says when it has ended", { skip, timeout: 30_000 }, async () => {
  const first = await open(), again = await open();
  assert.equal(again.id, first.id); assert.ok(again.old > 0);
  await until(again.id, /real-42/);
  await type(first.id, "exit\r");
  for (let at = again.old, over = false; !over;) ({ at, over } = await call<Written>("GET /api/terminal", { id: first.id, from: String(at) }));
  await assert.rejects(type(first.id, "ls\r"), /has ended/);
  const next = await open();
  assert.notEqual(next.id, first.id); assert.equal(next.old, 0);
  assert.equal((await call<Written>("GET /api/terminal", { id: first.id, from: "0" })).over, true, "the old one stays ended");
  await type(next.id, "exit\r");
});
