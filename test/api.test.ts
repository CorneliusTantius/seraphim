import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
await import("../src/server/modules/index.ts");
const { api } = await import("../src/server/core/api.ts");

const call = (method: string, path: string, body = "", origin?: string) =>
  api(Object.assign(Readable.from([body]), { method, headers: { host: "localhost:1", origin } }) as unknown as IncomingMessage, path);

test("health answers, an unknown path does not", async () => {
  assert.equal((await call("GET", "/api/health")).status, 200);
  assert.equal((await call("GET", "/api/nothing")).status, 404);
});

test("settings start empty, and a bad choice is refused", async () => {
  assert.deepEqual((await call("GET", "/api/settings")).body, { model: "", thinking: "", tasks: 5 });
  assert.deepEqual((await call("POST", "/api/settings", '{"tasks":7}')).body, { model: "", thinking: "", tasks: 7 });
  for (const bad of ['{"model":"nope/x"}', "{}", "{", '{"tasks":0}', '{"tasks":2.5}', '{"tasks":11}', '{"tasks":"3"}']) assert.equal((await call("POST", "/api/settings", bad)).status, 400);
});

test("another website cannot change anything", async () => {
  assert.equal((await call("POST", "/api/chat/new", "{}", "https://evil.example")).status, 403);
  assert.equal((await call("POST", "/api/chat/new", "{}", "http://localhost:1")).status, 200);
});
