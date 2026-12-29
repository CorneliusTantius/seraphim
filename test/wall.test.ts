import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), area = join(home, "work"), folder = join(area, "repo");
process.env.HOME = home; process.env.SHOP_DB_URL = "postgres://u:secret@db";
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(folder, { recursive: true });
mkdirSync(join(home, ".config/gh"), { recursive: true });
writeFileSync(join(home, ".config/gh/hosts.yml"), "login"); writeFileSync(join(home, ".config/other"), "secret"); writeFileSync(join(home, ".bashrc"), "secret"); writeFileSync(join(area, "near"), "near");
const { taskEnv, walledShell, wallProblem } = await import("../src/server/core/wall.ts"), { areaOf, addWorkspace } = await import("../src/server/core/workspaces/index.ts");
const skip = wallProblem() || false, closed = /No such file|not permitted/;
const sh = async (command: string) => (await promisify(execFile)(walledShell(area), [command], { cwd: folder, env: taskEnv })).stdout.trim();

test("a task reaches its whole workspace", { skip }, async () => {
  assert.equal(await sh("pwd; cat ../near; echo x > made"), `${folder}\nnear`);
  assert.equal(readFileSync(join(folder, "made"), "utf8"), "x\n");
});

test("nothing else of the home folder, nor the shell's passwords, but the GitHub login", { skip }, async () => {
  await assert.rejects(sh("cat ~/.bashrc"), closed); await assert.rejects(sh(`cat ${home}/.bashrc`), closed);
  assert.equal(await sh("cd ~/.config; ls; cat gh/hosts.yml"), "gh\nlogin");
  await sh("ln -s ~/.bashrc link"); await assert.rejects(sh("cat link"), closed);
  await sh("echo gone > ~/.bashrc"); // lands in a throwaway home
  assert.equal(readFileSync(join(home, ".bashrc"), "utf8"), "secret");
  assert.doesNotMatch(await sh("env; cat /proc/*/environ | tr '\\0' '\\n'; ps -Eww -ax || true"), /secret/);
  const late = await promisify(execFile)(walledShell(area), ["env; cat /proc/*/environ || true"], { cwd: folder, env: { ...taskEnv, FROM_BASHRC: "secret" } }); assert.doesNotMatch(late.stdout, /secret/); assert.match(late.stdout, /^PATH=/m);
});

test("the login of lark-cli comes along and can be renewed, once there is one", { skip }, async () => {
  const kept = join(home, ".local/share/lark-cli"), look = "cat ~/.lark-cli/config.json ~/.local/share/lark-cli/token";
  await assert.rejects(sh(look), closed); // nothing there yet
  for (const d of [join(home, ".lark-cli"), kept]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".lark-cli/config.json"), "app\n"); writeFileSync(join(kept, "token"), "old"); writeFileSync(join(kept, "../other"), "secret");
  assert.equal(await sh(look), "app\nold");
  await sh("cd ~/.local/share/lark-cli; echo new > t; mv t token"); assert.equal(readFileSync(join(kept, "token"), "utf8"), "new\n");
  await assert.rejects(sh("cat ~/.local/share/other"), closed);
});

test("a folder it may only look into can be read, not changed", { skip }, async () => {
  const guides = join(home, "guides"), run = async (command: string) => (await promisify(execFile)(walledShell(area, [guides, join(home, "not-there")]), [command], { cwd: folder, env: taskEnv })).stdout.trim();
  mkdirSync(guides); writeFileSync(join(guides, "SKILL.md"), "how");
  assert.equal(await run(`cat ${guides}/SKILL.md`), "how");
  await assert.rejects(run(`echo x > ${guides}/SKILL.md`), /Read-only|not permitted/);
  walledShell(area);
});

test("says what is wrong when bwrap is missing or blocked, and nothing when it works", { skip: skip || (process.platform !== "linux" && "bwrap is for Linux") }, () => {
  const bin = join(home, "bin"), ask = (PATH?: string) => execFileSync(process.execPath, ["-e", `import(${JSON.stringify(new URL("../src/server/core/wall.ts", import.meta.url).href)}).then((w) => console.log(w.wallProblem()))`], { env: { ...process.env, PATH: PATH ?? process.env.PATH }, encoding: "utf8" }).trim();
  mkdirSync(bin); symlinkSync("/usr/bin/env", join(bin, "env"));
  assert.equal(ask(), "");
  assert.match(ask(bin), /bwrap is missing[^]*apt install bubblewrap/);
  writeFileSync(join(bin, "bwrap"), "#!/bin/sh\necho 'setting up uid map: Permission denied' >&2; exit 1\n", { mode: 0o755 });
  assert.match(ask(bin), /does not work here[^]*uid map: Permission denied/);
});

test("the area is the innermost workspace around a folder, or the folder itself without one", () => {
  addWorkspace({ path: area });
  mkdirSync(join(area, "own/deep"), { recursive: true }); addWorkspace({ path: join(area, "own") });
  assert.equal(areaOf(join(area, "own/deep")), join(area, "own"));
  assert.deepEqual([areaOf(folder), areaOf(join(home, "loose"))], [area, join(home, "loose")]);
});

test("what one command downloads is there for the next, in this workspace only", { skip }, async () => {
  const other = join(home, "other"), last = async (command: string, at = area) => (await promisify(execFile)(walledShell(at), [command], { cwd: at, env: taskEnv })).stdout.trim();
  mkdirSync(other); addWorkspace({ path: other });
  await last("echo a > ~/.npm/x; mkdir -p ~/go/pkg/mod && echo b > ~/go/pkg/mod/x; echo c > ~/loose");
  assert.equal(await last("cat ~/.npm/x ~/go/pkg/mod/x"), "a\nb");
  await assert.rejects(last("cat ~/.npm/x", other), closed);
  if (process.platform === "linux") await assert.rejects(last("cat ~/loose"), closed);
});
