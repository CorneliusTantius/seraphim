import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import "./modules/index.ts"; // first: the chats go on as soon as they are loaded, and need their provider
import { api } from "./core/api.ts";
import { APP } from "./core/app.ts";
import { sendFile } from "./core/files/index.ts";
import { letIn } from "./core/links.ts";

const webDist = fileURLToPath(new URL("../../dist/web/", import.meta.url));
const mime: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

process.on("SIGTERM", () => process.exit()); // a normal exit, or the agents would work on without the server

export const server = createServer(async (req, res) => {
  /** The page asks again and again, so an answer that has not changed is not sent again, and a long one is sent small. */
  const send = (code: number, type: string, body: Buffer) => {
    const etag = `"${createHash("sha1").update(body).digest("base64url")}"`, head = { "content-type": type, "cache-control": "no-cache", vary: "accept-encoding", etag };
    if (code === 200 && req.headers["if-none-match"] === etag) return void res.writeHead(304, head).end();
    const small = body.length > 1000 && /\bgzip\b/.test(String(req.headers["accept-encoding"]));
    res.writeHead(code, small ? { ...head, "content-encoding": "gzip" } : head).end(small ? gzipSync(body) : body);
  };
  const json = (code: number, body: unknown) => send(code, "application/json", Buffer.from(JSON.stringify(body)));
  if (!URL.canParse(req.url ?? "/", "http://x")) return json(400, { error: "bad address" }); // an uncaught throw here would stop the server
  const { pathname: path, searchParams } = new URL(req.url ?? "/", "http://x");
  const entry = letIn(req, searchParams.get("key")), closed = `Open the whole link that the menu of ${APP.name} shows, with its key.`;
  if (entry === "no") return path.startsWith("/api/") ? json(403, { error: closed }) : send(403, "text/plain; charset=utf-8", Buffer.from(closed));
  if (entry !== "yes") return void res.writeHead(302, { location: "/", "set-cookie": entry.cookie, "cache-control": "no-store", "referrer-policy": "no-referrer" }).end(); // takes the key out of the address
  if (path === "/api/file" && /^(GET|HEAD)$/.test(req.method ?? "")) return sendFile(req, res, searchParams.get("path")).catch((e: Error) => json(404, { error: e.message }));
  if (path.startsWith("/api/")) return api(req, path).then(({ status, body }) => json(status, body));

  const file = normalize(join(webDist, path === "/" ? "index.html" : path));
  if (!file.startsWith(webDist)) return json(403, { error: "forbidden" });
  const data = await readFile(file).catch(() => null); // read before writeHead, or a missing file crashes the server
  if (!data) return json(404, { error: "not found" });
  send(200, mime[extname(file)] ?? "application/octet-stream", data);
}).listen(APP.port, "127.0.0.1", () => console.log(`${APP.id} on http://127.0.0.1:${APP.port}`));
