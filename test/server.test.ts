import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { get, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { APP } from "../src/server/core/app.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
APP.port = 0; // any free one
const { server } = await import("../src/server/index.ts");
after(() => { server.close(); server.closeAllConnections(); });
if (!server.listening) await new Promise((yes) => server.once("listening", yes));

const ask = (path: string, headers = {}) => new Promise<{ status?: number; headers: IncomingMessage["headers"]; body: Buffer }>((yes, no) => get({ port: (server.address() as AddressInfo).port, host: "127.0.0.1", path, headers }, async (r) => {
  const parts: Buffer[] = [];
  for await (const part of r) parts.push(part);
  yes({ status: r.statusCode, headers: r.headers, body: Buffer.concat(parts) });
}).on("error", no));

test("what has not changed is not sent again, and long answers are sent small", async () => {
  const first = await ask("/api/chat");
  assert.deepEqual([first.status, JSON.parse(String(first.body))], [200, { messages: [], live: [], choice: { model: "", thinking: "" }, elsewhere: {} }]);
  const again = await ask("/api/chat", { "if-none-match": first.headers.etag });
  assert.deepEqual([again.status, again.body.length], [304, 0]);
  const long = await ask("/api/accounts", { "accept-encoding": "gzip" });
  assert.equal(long.headers["content-encoding"], "gzip");
  assert.ok(JSON.parse(String(gunzipSync(long.body))).accounts.length > 5);
});

test("other names for this computer, and files outside the page, are refused", async () => {
  assert.equal((await ask("/api/chat", { host: "evil.example" })).status, 403);
  assert.equal((await ask("/api/chat", { host: "me.tail1234.ts.net:20100" })).status, 200);
  assert.equal((await ask("/", { host: "localhost", "cf-ray": "1" })).status, 403); // came in through Cloudflare, whatever it says
  for (const path of ["/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "//"]) assert.notEqual((await ask(path)).status, 200);
});

test("from the internet nothing opens without the key of the link", async () => {
  const host = "some-words.trycloudflare.com", { saveJson } = await import("../src/server/core/json.ts");
  saveJson("cloudflare.json", { key: "right" });
  for (const path of ["/", "/api/chat", "/api/file?path=/etc/passwd", "/?key=wrong", "/?key="]) assert.equal((await ask(path, { host })).status, 403, path);
  assert.equal((await ask("/api/chat", { host, cookie: "key=wrong" })).status, 403);
  const { status, headers } = await ask("/?key=right", { host });
  assert.deepEqual([status, headers.location], [302, "/"]);
  const cookie = headers["set-cookie"]![0].split(";")[0];
  assert.equal((await ask("/api/chat", { host, cookie: `other=1; ${cookie}` })).status, 200);
  rmSync(join(home, ".seraphim", "cloudflare.json")); // closed: the old key is worth nothing
  assert.equal((await ask("/api/chat", { host, cookie })).status, 403);
  assert.equal((await ask("/?key=undefined", { host })).status, 403);
});
