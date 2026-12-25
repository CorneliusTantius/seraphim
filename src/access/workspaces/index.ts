import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { APP } from "../../core/app.ts";
import { Refused } from "../../core/errors.ts";
import { readJson, saveJson } from "../../core/json.ts";
import { DATA_DIR, PACKAGED, SOURCE } from "../../core/paths.ts";
import type { Workspace } from "./types.ts";

const FILE = "workspaces.json";
const paths = () => readJson<string[]>(FILE, []);
const isRepo = (path: string) => existsSync(join(path, ".git"));
/** The app's own source code. An installed copy has none to work on. */
const own = PACKAGED ? [] : [realpathSync.native(SOURCE)]; // native: on a Mac it also gives the name as it is on disk, which the wall goes by

/** True when `path` is `folder` or somewhere in it. */
export const within = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);

export const readWorkspaces = (): Workspace[] => paths().map((path) => {
  try {
    const repos = isRepo(path) ? [] : readdirSync(path).filter((name) => isRepo(join(path, name)));
    return { path, isRepo: isRepo(path), repos, missing: !statSync(path).isDirectory() };
  } catch { return { path, isRepo: false, repos: [], missing: true }; }
});

export function addWorkspace({ path }: Record<string, unknown>) {
  const real = realFolder(path), known = paths();
  if (within(realpathSync.native(DATA_DIR), real) || within(real, realpathSync.native(DATA_DIR))) throw new Refused(`That would let tasks reach your logins and ${APP.name}'s own data. Pick the folder with your projects.`);
  if (known.includes(real)) throw new Refused("That folder is already in the list");
  saveJson(FILE, [...known, real].sort());
  return readWorkspaces();
}

/** Only takes it off the list. The folder itself is left alone. */
export function removeWorkspace({ path }: Record<string, unknown>) {
  saveJson(FILE, paths().filter((p) => p !== path));
  return readWorkspaces();
}

export const isWorkspace = (path: string) => paths().includes(path);

/** Also true for a folder around it. */
export const isOwnSource = (path: string) => own.some((o) => within(path, o) || within(o, path));

/** For the main agent of a workspace, which has to pick where a task works. The app itself is on it unless it lies in another one. */
export const describeWorkspaces = (workspace: string) => [
  ...readWorkspaces().filter((w) => !w.missing && w.path === workspace).map((w) => [`${w.path}${w.isRepo ? " (a repo)" : ""}`, ...w.repos.map((name) => `  ${join(w.path, name)} (a repo)`)].join("\n")),
  ...(workspace ? [] : ["The person has no workspaces yet. They can add one in Settings > Workspaces."]),
  ...own.filter((o) => [workspace, o].includes(areaOf(o))).map((o) => `${o} (${APP.name}'s own source code)`),
].join("\n");

/** The real path of a folder a task may work in, or a refusal the agent can act on. */
export function allowedFolder(path: string) {
  const real = realFolder(path);
  if (![...paths(), ...own].some((w) => within(real, w))) throw new Refused(`${real} is not in a workspace. The person can add it in Settings > Workspaces.`);
  return real;
}

/** The real path of a file the person may open: one in a workspace, or that a task without a project left in its own folder. `from` is where a relative path starts. */
export function allowedFile(path: string, from = "/") {
  const full = resolve(from || "/", path.trim().replace(/^~(?=\/|$)/, homedir()));
  let real: string;
  try { real = realpathSync.native(full); if (!statSync(real).isFile()) throw 0; } catch { throw new Refused(`There is no file ${full}`); }
  if (![...paths(), ...own, join(realpathSync.native(DATA_DIR), "work")].some((w) => within(real, w))) throw new Refused(`${full} is not in a workspace`);
  return real;
}

/** The same for a task, which may also start a project: then the last part of the path is new, and still has to be made. */
export function folderToWorkIn(path: string) {
  const full = resolve(fullPath(path));
  return existsSync(full) || !existsSync(dirname(full)) ? allowedFolder(full) : join(allowedFolder(dirname(full)), basename(full));
}

/** All that a task in `folder` may reach: the workspace around it, the innermost if one lies in another. */
export const areaOf = (folder: string) => paths().filter((w) => within(folder, w)).sort((a, b) => b.length - a.length)[0] ?? own.find((o) => within(folder, o)) ?? folder;

function fullPath(path: unknown) {
  const full = typeof path === "string" ? path.trim().replace(/^~(?=\/|$)/, homedir()) : "";
  if (!isAbsolute(full)) throw new Refused("Give the full path of the folder, starting with / or ~");
  return full;
}

function realFolder(path: unknown) {
  const full = fullPath(path);
  try { if (statSync(full).isDirectory()) return realpathSync.native(full); } catch { /* said below */ }
  throw new Refused(`There is no folder ${full}`);
}
