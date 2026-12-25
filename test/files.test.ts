import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { APP } from "../src/server/core/app.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), work = join(home, "work"), own = join(home, ".seraphim/work/3");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
APP.port = 0; // any free one
mkdirSync(join(work, "out"), { recursive: true }); mkdirSync(own, { recursive: true });
await import("../src/server/modules/index.ts");
const { server } = await import("../src/server/index.ts"), { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), { readPiece } = await import("../src/server/core/chat/show.ts");
after(() => { server.close(); server.closeAllConnections(); });
if (!server.listening) await new Promise((yes) => server.once("listening", yes));
addWorkspace({ path: work });
writeFileSync(join(work, "out/a film.mp4"), "0123456789"); writeFileSync(join(work, "page.html"), "<script></script>"); writeFileSync(join(work, "Makefile"), "all:"); writeFileSync(join(work, "blob"), Buffer.from([1, 0, 2])); writeFileSync(join(work, "empty.txt"), "");
writeFileSync(join(own, "notes.md"), "# Hi"); writeFileSync(join(home, ".seraphim/connections.json"), "[]"); writeFileSync(join(home, "secret"), "s"); symlinkSync(join(home, "secret"), join(work, "link")); writeFileSync(join(home, "work2"), "");

const get = (path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/file?path=${encodeURIComponent(path)}`, init);

test("a file comes whole or in the part a player asks for", async () => {
  const film = join(work, "out/a film.mp4"), part = async (range: string, more = {}) => { const r = await get(film, { headers: { range, ...more } }); return [r.status, r.headers.get("content-range"), await r.text()]; };
  const whole = await get(film);
  assert.deepEqual([whole.status, whole.headers.get("content-type"), whole.headers.get("content-length"), whole.headers.get("content-disposition"), await whole.text()], [200, "video/mp4", "10", "inline; filename*=UTF-8''a%20film.mp4", "0123456789"]);
  assert.deepEqual(await part("bytes=0-1"), [206, "bytes 0-1/10", "01"]);
  assert.deepEqual(await part("bytes=7-"), [206, "bytes 7-9/10", "789"]);
  assert.deepEqual(await part("bytes=-3"), [206, "bytes 7-9/10", "789"]);
  assert.deepEqual(await part("bytes=5-99"), [206, "bytes 5-9/10", "56789"]);
  assert.deepEqual(await part("bytes=10-"), [416, "bytes */10", ""]);
  assert.equal((await part("bytes=0-1", { "if-range": '"older"' }))[2], "0123456789"); // it changed in between
  assert.equal((await get(film, { headers: { "if-none-match": whole.headers.get("etag")! } })).status, 304);
  assert.equal(await (await get(film, { method: "HEAD" })).text(), "");
});

test("pages are kept apart from the app, and other kinds open or save", async () => {
  assert.match((await get(join(work, "page.html"))).headers.get("content-security-policy")!, /^sandbox/);
  const type = async (path: string) => (await get(path)).headers.get("content-type");
  assert.deepEqual(await Promise.all([join(work, "Makefile"), join(work, "blob"), join(work, "empty.txt"), join(own, "notes.md")].map(type)), ["text/plain; charset=utf-8", "application/octet-stream", "text/plain; charset=utf-8", "text/plain; charset=utf-8"]);
});

test("nothing outside the workspaces is sent, also not through a link", async () => {
  for (const path of [join(home, "secret"), join(work, "link"), join(work, "../secret"), join(home, "work2"), join(home, ".seraphim/connections.json"), "/etc/passwd", work, join(work, "none"), "", "a\0b"]) assert.equal((await get(path)).status, 404, path);
  assert.equal((await get(join(work, "Makefile"), { method: "POST" })).status, 404);
});

test("the main agent shows files by their path, and hears which one is not there", async () => {
  assert.deepEqual(await readPiece({ kind: "files", lines: `out/a film.mp4\n${work}/page.html` }, work), { kind: "files", title: undefined, files: [
    { path: join(work, "out/a film.mp4"), name: "a film.mp4", size: "10 B", look: "video" }, { path: join(work, "page.html"), name: "page.html", size: "17 B", look: undefined } ] });
  await assert.rejects(readPiece({ kind: "files", lines: "out/b.mp4" }, work), /There is no file .*out\/b\.mp4/);
  await assert.rejects(readPiece({ kind: "files", lines: "../secret" }, work), /not in a workspace/);
});
