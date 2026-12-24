import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { DATA_DIR } from "../core/paths.ts";
import { within } from "../workspaces/index.ts";

// A task sees its workspace and the system's programs. The rest of the home folder, with its other logins, keys and projects, is hidden from it.
const HOME = realpathSync(homedir());

/** What a task still needs from there to run anything: the folders on the PATH, npm, Rust, the name for git commits, and the GitHub login to push with. */
const NEEDED = [...(process.env.PATH ?? "").split(delimiter), join(dirname(process.execPath), "../lib/node_modules"), join(HOME, ".rustup"), join(HOME, ".gitconfig"), join(HOME, ".config/gh/hosts.yml")]
  .filter((p) => p !== HOME && within(p, HOME));

/** The shell this app was started from may hold passwords, so only what programs need goes on. */
export const taskEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TERM|TZ|TMPDIR|NODE_EXTRA_CA_CERTS|(https?|all|no)_proxy)$/i.test(k)));

/** Keeps the current folder. shortcut: Linux only; use sandbox-exec once this runs on a Mac. Without bwrap nothing runs at all. */
const walled = (area: string, reads: string[], command: string[]) => ["env", "-i", ...Object.entries(taskEnv).map(([k, v]) => `${k}=${v}`), "bwrap", // again only these: Claude reads ~/.bashrc before it gets here
  "--die-with-parent", "--unshare-pid", "--unshare-ipc",
  "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--bind", tmpdir(), tmpdir(), "--tmpfs", HOME, "--tmpfs", "/run/user",
  ...[...NEEDED, ...reads].flatMap((p) => ["--ro-bind-try", p, p]), "--bind", area, area, "--", ...command];

/** A program that runs the command line it is given behind the wall, for SDKs that take one in place of the shell. It lies where no task can change it. */
export function walledShell(area: string, reads: string[] = []) {
  const folder = join(DATA_DIR, "walls"), file = join(folder, createHash("sha256").update(area).digest("hex").slice(0, 16));
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${file}.tmp`, `#!/bin/sh\nexec ${walled(area, reads, ["bash", "-c"]).map(quote).join(" ")} "$@"\n`, { mode: 0o700 });
  renameSync(`${file}.tmp`, file); // whole at any moment: another task in this workspace may be starting it
  return file;
}
export const quote = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;
