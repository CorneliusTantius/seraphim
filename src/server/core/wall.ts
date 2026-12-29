import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, relative } from "node:path";
import { APP } from "./app.ts";
import { DATA_DIR, PACKAGED, START } from "./paths.ts";
import { isWorkspace, within } from "./workspaces/index.ts";

// A task sees its workspace and the system's programs. The rest of the home folder, with its other logins, keys and projects, is hidden from it.
const HOME = realpathSync(homedir());

/** What a task still needs from there to run anything: the folders on the PATH, npm, Rust, the name for git commits, and the GitHub login to push with. */
const NEEDED = [...(process.env.PATH ?? "").split(delimiter), join(dirname(process.execPath), "../lib/node_modules"), join(HOME, ".rustup"), join(HOME, ".gitconfig"), join(HOME, ".config/gh/hosts.yml")]
  .filter((p) => p !== HOME && within(p, HOME));
/** Where lark-cli keeps the person's Lark login. It renews that every few hours, so these can be written to as well. */
const LOGINS = [join(HOME, ".lark-cli"), join(HOME, ".local/share/lark-cli")];

/** The shell this app was started from may hold passwords, so only what programs need goes on. */
export const taskEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TERM|TZ|TMPDIR|NODE_EXTRA_CA_CERTS|(https?|all|no)_proxy)$/i.test(k)));

/** The command line that runs `command` behind the wall. Keeps the current folder. Without a wall nothing runs at all. */
export const walled = (area: string, reads: string[], command: string[]) => ["env", "-i", ...Object.entries(taskEnv).map(([k, v]) => `${k}=${v}`), ...(process.platform === "darwin" ? onMac : onLinux)(area, reads), ...command]; // -i again: Claude reads ~/.bashrc before it gets here

/** What leads around the wall: the services of the desktop, and in WSL the drives of Windows and the socket that starts its programs. */
const ways = () => ["/run/user", "/run/WSL", ...(existsSync("/run/WSL") ? readdirSync("/mnt").filter((name) => name.length === 1).map((name) => `/mnt/${name}`) : [])].filter((p) => existsSync(p));

/** Where npm, pnpm, Yarn, Bun, Go, pip, uv, Rust, Gradle, Maven and test browsers keep what they download. Only these outlast a command, and not the whole home folder: a link a task leaves in there could lead a later mount astray. */
const DOWNLOADS = [".npm", ".local/share/pnpm/store", ".cache/pnpm", ".cache/yarn", ".cache/node", ".bun/install/cache", "go/pkg", ".cache/go-build", ".cache/pip", ".cache/uv", ".cargo/registry", ".cargo/git", ".gradle/caches", ".m2/repository", ".cache/ms-playwright", ".cache/puppeteer"];

/** Each command gets an empty home folder, so without this every one would download everything again. Each workspace has its own; a folder made for one task has none. shortcut: never cleaned up, so it grows; clear it by age once that takes too much room. */
const kept = (area: string) => (isWorkspace(area) ? DOWNLOADS : []).flatMap((p) => { const from = join(`${wallOf(area)}.home`, p); mkdirSync(from, { recursive: true }); return ["--bind", from, join(HOME, p)]; });

const onLinux = (area: string, reads: string[]) => ["bwrap", "--die-with-parent", "--unshare-pid", "--unshare-ipc",
  "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--bind", tmpdir(), tmpdir(), ...[HOME, ...ways()].flatMap((p) => ["--tmpfs", p]), ...kept(area),
  ...[...NEEDED, ...reads].flatMap((p) => ["--ro-bind-try", p, p]), ...LOGINS.flatMap((p) => ["--bind-try", p, p]), "--bind", area, area, "--"];

const wallOf = (area: string) => join(DATA_DIR, "walls", createHash("sha256").update(area).digest("hex").slice(0, 16));

/** The sandbox of macOS, where the last rule that fits counts. It can only forbid, not hide, so tasks get a home folder of their own to write to, with links to what they may use of the real one. */
function onMac(area: string, reads: string[]) {
  const home = `${wallOf(area)}.home`, paths = (all: string[]) => all.map((p) => `(subpath ${JSON.stringify(p)})`).join(" ");
  mkdirSync(home, { recursive: true });
  for (const p of [area, ...NEEDED, ...LOGINS]) {
    const link = join(home, relative(HOME, p));
    if (!within(p, HOME) || !existsSync(p) || existsSync(link)) continue;
    mkdirSync(dirname(link), { recursive: true }); symlinkSync(p, link);
  }
  return [`HOME=${home}`, "sandbox-exec", "-p", `(version 1) (allow default)
(deny process-info* signal) (allow process-info* signal (target same-sandbox))
(deny appleevent-send lsopen job-creation)
(deny file-write*) (allow file-write* ${paths(["/dev", "/private/tmp", realpathSync(tmpdir())])})
(deny file-read* file-write* ${paths([HOME])}) (allow file-read-metadata ${paths([HOME])})
(allow file-read* ${paths([...NEEDED, ...reads])})
(allow file-read* file-write* ${paths([area, home, ...LOGINS])})`];
}

/** Why tasks could not run anything on this computer, and what to do about it. Tries the real thing, since bwrap may be there but blocked. */
export function wallProblem() {
  if (process.platform === "win32") return `On Windows it runs inside WSL, the Linux that comes with Windows:
  1. In PowerShell:  wsl --install
  2. Open Ubuntu from the Start menu. Install Node 22.18 or newer, and:  sudo apt install bubblewrap libatomic1
  3. Get ${APP.name} again in there${PACKAGED ? ":  npm install -g https://github.com/CorneliusTantius/seraphim/releases/latest/download/seraphim-ai.tgz" : ", not under /mnt/c, then:  npm install"} && ${START}
  4. Open http://localhost:${APP.port} in your Windows browser`;
  const [env, ...rest] = walled(realpathSync(tmpdir()), [], ["true"]), { status, stderr, error } = spawnSync(env, rest, { encoding: "utf8" });
  if (status === 0) return "";
  if (process.platform === "darwin") return `The sandbox of macOS does not work here, and tasks need it. It said:\n  ${(stderr || String(error)).trim()}`;
  if (status === 127) return "bwrap is missing, and tasks need it. Install it, then try again:\n  Ubuntu, Debian:  sudo apt install bubblewrap\n  Arch, CachyOS:   sudo pacman -S bubblewrap\n  Fedora:          sudo dnf install bubblewrap";
  return `bwrap is installed but does not work here, and tasks need it. Some systems block it, such as newer Ubuntu or Docker. It said:\n  ${(stderr || String(error)).trim()}`;
}

/** A program that runs the command line it is given behind the wall, for SDKs that take one in place of the shell. It lies where no task can change it. */
export function walledShell(area: string, reads: string[] = []) {
  const file = wallOf(area);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `#!/bin/sh\nexec ${walled(area, reads, ["bash", "-c"]).map(quote).join(" ")} "$@"\n`, { mode: 0o700 });
  renameSync(`${file}.tmp`, file); // whole at any moment: another task in this workspace may be starting it
  return file;
}
export const quote = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;
