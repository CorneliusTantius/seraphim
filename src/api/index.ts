import type { IncomingMessage } from "node:http";
import { newChat, readChat, sendMessage, stopAnswer } from "../chat/index.js";
import { listProviders } from "../providers/index.js";
import { Refused } from "../core/errors.js";
import { readSettings, saveSettings } from "../settings/index.js";
import { answerSignIn, cancelSignIn, readSignIn, signOut, startSignIn } from "../signin/index.js";

type Reply = { status: number; body: unknown };
const startedAt = Date.now();

/** Everything under /api/. */
export async function api(req: IncomingMessage, path: string): Promise<Reply> {
  if (!fromThisSite(req)) return { status: 403, body: { error: "bad origin" } };
  try {
    const body = await route(`${req.method} ${path}`, req);
    return body === undefined ? { status: 404, body: { error: "not found" } } : { status: 200, body };
  } catch (e) {
    return { status: e instanceof Refused ? 400 : 500, body: { error: (e as Error).message } };
  }
}

/** One line per call. The work itself belongs in its own folder in src/. */
async function route(call: string, req: IncomingMessage): Promise<unknown> {
  if (call === "GET /api/health") return { ok: true, startedAt };
  if (call === "GET /api/settings") return readSettings();
  if (call === "POST /api/settings") return saveSettings(await json(req));
  if (call === "GET /api/providers") return listProviders();
  if (call === "GET /api/signin") return readSignIn();
  if (call === "POST /api/signin") return startSignIn(await json(req));
  if (call === "POST /api/signin/answer") return answerSignIn(await json(req));
  if (call === "POST /api/signin/cancel") return cancelSignIn();
  if (call === "POST /api/signout") return signOut(await json(req));
  if (call === "GET /api/chat") return readChat();
  if (call === "POST /api/chat") return sendMessage(await json(req, 200_000));
  if (call === "POST /api/chat/stop") return stopAnswer();
  if (call === "POST /api/chat/new") return newChat();
}

/** Another website open in the same browser must not be able to change anything. Browsers always say where a POST comes from; scripts send nothing. */
function fromThisSite(req: IncomingMessage) {
  const origin = req.headers.origin;
  return req.method === "GET" || !origin || origin.replace(/^https?:\/\//, "") === req.headers.host;
}

async function json(req: IncomingMessage, most = 10_000): Promise<Record<string, unknown>> {
  req.setEncoding("utf8"); // or a character cut in half between two parts is lost
  let text = "";
  for await (const part of req) if ((text += part).length > most) throw new Refused("too much data");
  try { return Object(JSON.parse(text)); } catch { throw new Refused("the body is not JSON"); }
}
