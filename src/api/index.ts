import type { IncomingMessage } from "node:http";
import { concludeCard, newChat, pickChatModel, readChat, sawAnswers, sendMessage, stopAnswer, stopTaskOf } from "../agents/chat/index.ts";
import { addConnection, readConnections, removeConnection, shareConnection } from "../access/connections/index.ts";
import { listAccounts, listLimits } from "../access/providers/index.ts";
import { Refused } from "../core/errors.ts";
import { deleteMemory, readMemories } from "../knowledge/memory/index.ts";
import { deleteProfile, readProfiles, saveProfile, undoProfile } from "../agents/profiles/index.ts";
import { readSettings, saveSettings } from "../settings/index.ts";
import { deleteSkill, readSkills } from "../knowledge/skills/index.ts";
import { answerSignIn, begin, cancelSignIn, readSignIn, signOut, startSignIn } from "../access/signin/index.ts";
import { readSteps, startWaiting } from "../agents/tasks/index.ts";
import { addWorkspace, readWorkspaces, removeWorkspace } from "../access/workspaces/index.ts";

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
  if (call === "POST /api/settings") { const saved = await saveSettings(await json(req)); startWaiting(); return saved; }
  if (call === "GET /api/accounts") return listAccounts();
  if (call === "GET /api/limits") return listLimits();
  if (call === "GET /api/signin") return readSignIn();
  if (call === "POST /api/signin") return startSignIn(await json(req));
  if (call === "POST /api/signin/answer") return answerSignIn(await json(req));
  if (call === "POST /api/signin/cancel") return cancelSignIn();
  if (call === "POST /api/signout") return signOut(await json(req));
  if (call === "GET /api/workspaces") return readWorkspaces();
  if (call === "POST /api/workspaces") return addWorkspace(await json(req));
  if (call === "POST /api/workspaces/remove") return removeWorkspace(await json(req));
  if (call === "GET /api/connections") return readConnections();
  if (call === "POST /api/connections") { const { workspace, service } = await json(req); return begin(service ? String(service) : "New connection", (talk) => addConnection(talk, String(workspace), service)); }
  if (call === "POST /api/connections/share") return shareConnection(await json(req));
  if (call === "POST /api/connections/remove") return removeConnection(await json(req));
  if (call === "GET /api/memories") return readMemories();
  if (call === "POST /api/memories/delete") return deleteMemory(await json(req));
  if (call === "GET /api/skills") return readSkills();
  if (call === "POST /api/skills/delete") return deleteSkill(await json(req));
  if (call === "GET /api/agents") return readProfiles(query(req));
  if (call === "POST /api/agents") return saveProfile(await json(req));
  if (call === "POST /api/agents/undo") return undoProfile(await json(req));
  if (call === "POST /api/agents/delete") return deleteProfile(await json(req));
  if (call === "GET /api/chat") return readChat(query(req));
  if (call === "POST /api/chat") return sendMessage(await json(req, 200_000));
  if (call === "POST /api/chat/model") return pickChatModel(await json(req));
  if (call === "POST /api/chat/stop") return stopAnswer(await json(req));
  if (call === "POST /api/chat/seen") return sawAnswers(await json(req));
  if (call === "POST /api/chat/conclude") return concludeCard(await json(req));
  if (call === "POST /api/chat/new") return newChat(await json(req));
  if (call === "GET /api/tasks/steps") return readSteps(query(req));
  if (call === "POST /api/tasks/stop") return stopTaskOf(await json(req));
}

const query = (req: IncomingMessage) => Object.fromEntries(new URL(req.url ?? "/", "http://x").searchParams);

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
