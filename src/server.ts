import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { api } from "./api/index.js";
import { APP } from "./core/app.js";

const webDist = fileURLToPath(new URL("../web/dist/", import.meta.url));
const mime: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

createServer(async (req, res) => {
  const json = (code: number, body: unknown) => void res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (!URL.canParse(req.url ?? "/", "http://x")) return json(400, { error: "bad address" }); // an uncaught throw here would stop the server
  const path = new URL(req.url ?? "/", "http://x").pathname;
  // Stops other websites from reaching the API by pointing their own name at this machine.
  if (path.startsWith("/api/") && !/^(127\.0\.0\.1|localhost|[\w-]+\.[\w-]+\.ts\.net)(:\d+)?$/.test(req.headers.host ?? "")) return json(403, { error: "bad host" });
  if (path.startsWith("/api/")) return api(req, path).then(({ status, body }) => json(status, body));

  const file = normalize(join(webDist, path === "/" ? "index.html" : path));
  if (!file.startsWith(webDist)) return json(403, { error: "forbidden" });
  const data = await readFile(file).catch(() => null); // read before writeHead, or a missing file crashes the server
  if (!data) return json(404, { error: "not found" });
  res.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" }).end(data);
}).listen(APP.port, "127.0.0.1", () => console.log(`${APP.id} on http://127.0.0.1:${APP.port}`));
