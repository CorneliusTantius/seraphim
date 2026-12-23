import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, test } from "node:test";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
after(() => rmSync(home, { recursive: true }));
const { api } = await import("../src/api/index.ts"), { APP } = await import("../src/core/app.ts");

const none = { provider: "claude", model: "", thinking: "" };
const call = (method: string, path: string, body = "", origin?: string) =>
  api(Object.assign(Readable.from([body]), { method, headers: { host: "localhost:1", origin } }) as unknown as IncomingMessage, path);

test("health answers, an unknown path does not", async () => {
  assert.equal((await call("GET", "/api/health")).status, 200);
  assert.equal((await call("GET", "/api/nothing")).status, 404);
});

test("settings are checked, saved and read back", async () => {
  assert.deepEqual((await call("GET", "/api/settings")).body, { title: APP.name, ...none });
  assert.equal((await call("POST", "/api/settings", '{"title":" Mine "}')).status, 200);
  assert.deepEqual((await call("GET", "/api/settings")).body, { title: "Mine", ...none });
  for (const bad of ['{"title":" "}', '{"title":5}', "{"]) assert.equal((await call("POST", "/api/settings", bad)).status, 400);
  assert.deepEqual((await call("GET", "/api/settings")).body, { title: "Mine", ...none });
});

test("another website cannot change anything", async () => {
  assert.equal((await call("POST", "/api/settings", '{"title":"x"}', "https://evil.example")).status, 403);
  assert.equal((await call("POST", "/api/settings", '{"title":"ok"}', "http://localhost:1")).status, 200);
});
