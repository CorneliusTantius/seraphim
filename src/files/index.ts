import { createReadStream, statSync } from "node:fs";
import { open } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, extname } from "node:path";
import { pipeline } from "node:stream";
import type { ShownFile } from "../chat/types.ts";
import { allowedFile } from "../workspaces/index.ts";

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg",
  ".pdf": "application/pdf", ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
};
const typeOf = (path: string) => TYPES[extname(path).toLowerCase()];

/** What the page needs to know to show a file. `path` may be a relative one, from the folder `from`. */
export function describeFile(path: string, from: string): ShownFile {
  const real = allowedFile(path, from), kind = typeOf(real)?.split("/")[0];
  return { path: real, name: basename(real), size: sizeOf(statSync(real).size), look: kind === "video" || kind === "image" || kind === "audio" ? kind : undefined };
}

function sizeOf(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  let n = 0;
  while (bytes >= 999.5 && n < units.length - 1) { bytes /= 1000; n++; }
  return `${bytes < 9.95 && n ? bytes.toFixed(1) : Math.round(bytes)} ${units[n]}`;
}

/** Sends a file as it is, or the part of it that was asked for: phones play a video only that way. Throws before anything is sent. */
export async function sendFile(req: IncomingMessage, res: ServerResponse, path: string | null) {
  const file = allowedFile(path ?? ""), { size, mtimeMs } = statSync(file), etag = `"${size}-${mtimeMs}"`, type = typeOf(file) ?? await plainOrNot(file);
  const head = {
    "content-type": type, etag, "accept-ranges": "bytes", "cache-control": "no-cache", "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(basename(file)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
    "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin", // other websites cannot load it
    ...(/html|svg/.test(type) ? { "content-security-policy": "sandbox allow-scripts" } : {}), // a page a task made may run, but not reach this app
  };
  if (req.headers["if-none-match"] === etag) return void res.writeHead(304, head).end();
  const [, from = "", to = ""] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "") ?? [], part = !!(from || to) && [undefined, etag].includes(req.headers["if-range"] as string | undefined);
  const start = !part ? 0 : from ? Number(from) : Math.max(0, size - Number(to)), end = part && from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (part && start > end) return void res.writeHead(416, { "content-range": `bytes */${size}` }).end();
  res.writeHead(part ? 206 : 200, { ...head, "content-length": end - start + 1, ...(part ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) });
  if (req.method === "HEAD" || !size) return void res.end();
  pipeline(createReadStream(file, { start, end }), res, () => {}); // a player stops halfway all the time
}

/** Text opens in the browser, whatever its name. The rest is saved. */
async function plainOrNot(file: string) {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(8000), 0, 8000, 0);
    return buffer.subarray(0, bytesRead).includes(0) ? "application/octet-stream" : "text/plain; charset=utf-8";
  } finally { await handle.close(); }
}
