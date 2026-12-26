import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { cp, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { APP } from "../../core/app.ts";
import { Refused } from "../../core/errors.ts";
import { readJson, saveJson } from "../../core/json.ts";
import type { Module } from "../../core/modules.ts";
import { DATA_DIR } from "../../core/paths.ts";
import { RESTORED } from "./restored.ts";
import { newKey, seal, unseal } from "./seal.ts";
import type { Synced } from "./types.ts";

const REPO = `${APP.id}-dotfiles`, SEALED = `${APP.id}.sealed`, FILE = "sync.json", KEY = join(DATA_DIR, "sync.key"), ROOM = join(DATA_DIR, "sync");
/** What stays here: what is made again by itself, what is only about this computer, and what is half saved. */
const LEFT = /^(walls|sync.*|restored|before-.*|links\.json|cloudflare\..*|seraphim\.(log|pid)|claude(-console)?\/(backups|cache|daemon|debug|plugins|rm-guard|session-env|shell-snapshots|telemetry))$|\.tmp$|^memory\.db/;
const README = `The data of ${APP.name}, with its logins and keys, encrypted with a key that only its owner has.

To use it on another computer: start ${APP.name} there, open Settings > Sync, and paste the key under "Set up this computer".
The key is in ~/.${APP.id}/sync.key on the computer this came from.
`;

type Last = { at?: number; url?: string; commit?: string };
let busy = false, error: string | undefined, other = false;
const last = () => readJson<Last>(FILE, {});
const read = (): Synced => { const { at, url } = last(); return { busy, ready: existsSync(RESTORED), at, url, error, other }; };

/** One at a time. It goes on by itself, as it can take longer than a page waits. */
function start(work: () => Promise<unknown>) {
  if (existsSync(RESTORED)) throw new Refused(`Restart ${APP.name} first, to use what was fetched`);
  if (!busy) {
    busy = true; error = undefined; other = false;
    void rm(ROOM, { recursive: true, force: true }).then(work).catch((e: Error) => { error = e.message; }).finally(() => rm(ROOM, { recursive: true, force: true })).catch(() => {}).finally(() => { busy = false; });
  }
  return read();
}

/** Tasks can call this too, and read the person's GitHub. So the key is never asked for or given here: the person looks it up on the computer itself. */
async function send(over: boolean) {
  const { url, owner } = await repo(true), clone = await fetched(url), there = await head(clone);
  if (there && there !== last().commit && !over) { other = true; throw new Refused("The copy on GitHub comes from another computer, or was changed there. Fetch it below, or replace it with what is here. GitHub keeps the older ones."); }
  if (!existsSync(KEY)) await writeFile(KEY, newKey(), { mode: 0o600 });
  await writeFile(join(clone, SEALED), seal(await packed(), readFileSync(KEY, "utf8"))); // shortcut: every copy adds its full size to the repo, and GitHub takes none over 100 MB; drop old sessions once that is near
  await writeFile(join(clone, "README.md"), README);
  await git(clone, "add", "--force", SEALED, "README.md");
  await git(clone, "-c", `user.name=${owner.login}`, "-c", `user.email=${owner.login}@users.noreply.github.com`, "-c", "commit.gpgsign=false", "commit", "--quiet", "--message", "Sync");
  await git(clone, "push", "--quiet", "origin", "HEAD");
  saveJson(FILE, { at: Date.now(), url, commit: await head(clone) } satisfies Last);
}

/** Needs the key each time, so that nothing but the person can put other settings and logins here. */
async function fetchIt(key: string) {
  const { url } = await repo(false), clone = await fetched(url), all = await readFile(join(clone, SEALED)).catch(() => { throw new Refused(`There is no copy in ${REPO} yet`); });
  const data = join(ROOM, "data");
  await mkdir(data, { mode: 0o700 });
  await writeFile(join(ROOM, "all.tar.gz"), unseal(all, key), { mode: 0o600 });
  await run("tar", ["-xzf", join(ROOM, "all.tar.gz"), "-C", data]);
  await writeFile(join(data, "sync.key"), key.trim(), { mode: 0o600 });
  await writeFile(join(data, FILE), JSON.stringify({ at: Date.now(), url, commit: await head(clone) } satisfies Last), { mode: 0o600 });
  await rename(data, RESTORED); // whole or not at all
}

async function packed() {
  const data = join(ROOM, "data"), file = join(ROOM, "all.tar.gz"), memory = join(DATA_DIR, "memory.db");
  await mkdir(data, { mode: 0o700 });
  for (const name of await readdir(DATA_DIR)) if (await goes(join(DATA_DIR, name))) await cp(join(DATA_DIR, name), join(data, name), { recursive: true, verbatimSymlinks: true, filter: goes });
  if (existsSync(memory)) { const db = new DatabaseSync(memory, { readOnly: true }); try { await backup(db, join(data, "memory.db")); } finally { db.close(); } } // whole, even while something is being saved
  await run("tar", ["-czf", file, "-C", data, "."]);
  return readFile(file);
}
const goes = async (path: string) => !LEFT.test(relative(DATA_DIR, path)) && await lstat(path).then((s) => s.isFile() || s.isDirectory() || s.isSymbolicLink(), () => false);

/** The person's own repo for this. Never one that others can see. */
async function repo(make: boolean): Promise<{ url: string; owner: { login: string } }> {
  const look = async () => JSON.parse(await run("gh", ["repo", "view", REPO, "--json", "url,visibility,owner"]));
  const found = await look().catch(async (e: Error) => {
    if (!/could not resolve to a repository/i.test(e.message)) throw e;
    if (!make) throw new Refused(`Your GitHub has no ${REPO} yet. Sync from your other computer first.`);
    await run("gh", ["repo", "create", REPO, "--private"]);
    return look();
  });
  if (found.visibility !== "PRIVATE") throw new Refused(`Your repo ${REPO} is not private. Make it private on GitHub, then try again.`);
  return found;
}

async function fetched(url: string) {
  const clone = join(ROOM, "repo");
  await mkdir(ROOM, { mode: 0o700 });
  await git(ROOM, "clone", "--quiet", "--depth", "1", url, clone);
  return clone;
}
/** Empty for a new repo. */
const head = (clone: string) => git(clone, "rev-parse", "--verify", "--quiet", "HEAD").catch(() => "");
const git = (folder: string, ...args: string[]) => run("git", ["-C", folder, "-c", "core.hooksPath=/dev/null", "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", ...args]);

const run = (program: string, args: string[]) => promisify(execFile)(program, args, { cwd: DATA_DIR, timeout: 600_000, env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" } }).then((r) => r.stdout.trim(), (e: Error & { code?: unknown; stderr?: string }) => {
  if (e.code === "ENOENT") throw new Refused(program === "gh" ? "This needs gh, the GitHub program. Get it from cli.github.com, then run: gh auth login" : `This needs ${program}, which is not installed here`);
  if (/gh auth login/.test(e.stderr ?? "")) throw new Refused("GitHub does not know you on this computer yet. Run this in a terminal there: gh auth login");
  throw new Error(e.stderr?.trim() || e.message);
});

/** Everything the app knows, sealed, in a private repo of the person, and back from there on another computer. */
export const sync: Module = {
  name: "sync",
  api: {
    "GET /api/sync": read,
    "POST /api/sync": ({ over }) => start(() => send(over === true)),
    "POST /api/sync/fetch": ({ key }) => start(() => fetchIt(String(key ?? ""))),
  },
};
