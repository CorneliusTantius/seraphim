import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import type { IPty } from "@lydell/node-pty";
import { Refused } from "../../core/errors.ts";
import type { Module } from "../../core/modules.ts";
import { taskEnv, walled } from "../../core/wall.ts";
import { isWorkspace } from "../../core/workspaces/index.ts";
import type { Opened, Written } from "./types.ts";

/** `text` is the end of all it wrote, and `at` how much that is in all. */
type Terminal = { id: string; pty: IPty; text: string; at: number; over: boolean; news: EventEmitter };
const KEPT = 200_000, WAIT = 20_000;
/** One for each workspace. It goes on while no page looks at it, until its shell ends or the app stops. */
const terminals = new Map<string, Terminal>();

/** A shell in the workspace, behind the same wall as its tasks. They can reach this API too, so without the wall it would be their way out. */
async function open({ workspace, cols, rows }: Record<string, unknown>): Promise<Opened> {
  const folder = String(workspace), size = { cols: count(cols), rows: count(rows) };
  if (!isWorkspace(folder)) throw new Refused("The terminal needs a workspace. Add one in Settings > Workspaces.");
  const { spawn } = await import("@lydell/node-pty").catch((e: Error) => { throw new Refused(`There is no terminal for this kind of computer: ${e.message}`); }); // only here, so that the app runs without it
  const there = terminals.get(folder);
  if (there && !there.over) { there.pty.resize(size.cols, size.rows); return { id: there.id, old: there.at }; }

  const [program, ...rest] = walled(folder, [], ["env", "TERM=xterm-256color", "COLORTERM=truecolor", taskEnv.SHELL ?? "bash", "-i"]);
  const pty = spawn(program, rest, { ...size, cwd: folder, env: taskEnv }), t: Terminal = { id: randomUUID(), pty, text: "", at: 0, over: false, news: new EventEmitter().setMaxListeners(0) };
  pty.onData((text) => { t.at += text.length; t.text = (t.text + text).slice(-KEPT); t.news.emit("news"); });
  pty.onExit(() => { t.over = true; t.news.emit("news"); });
  terminals.set(folder, t);
  return { id: t.id, old: 0 };
}

/** Answers as soon as there is something new, or after a while without. A plain request like this also gets through every tunnel. */
async function read({ workspace, id, from }: Record<string, unknown>): Promise<Written> {
  const t = terminals.get(String(workspace)), seen = Number(from) || 0;
  if (t?.id !== id) return { text: "", at: seen, over: true };
  if (seen >= t!.at && !t!.over) await once(t!.news, "news", { signal: AbortSignal.timeout(WAIT) }).catch(() => {});
  return { text: t!.text.slice(Math.max(0, seen - t!.at + t!.text.length)), at: t!.at, over: t!.over };
}

/** The one the page has on screen. */
function running({ workspace, id }: Record<string, unknown>) {
  const t = terminals.get(String(workspace));
  if (!t || t.id !== id || t.over) throw new Refused("This terminal has ended");
  return t.pty;
}

const count = (n: unknown) => Math.min(500, Math.max(2, Math.floor(Number(n)) || 80));

/** A terminal on the page, for what the person wants to do themselves. */
export const terminal: Module = {
  name: "terminal",
  api: {
    "POST /api/terminal": open,
    "GET /api/terminal": read,
    "POST /api/terminal/keys": (given) => { running(given).write(String(given.keys)); return {}; },
    "POST /api/terminal/size": (given) => { running(given).resize(count(given.cols), count(given.rows)); return {}; },
  },
};
