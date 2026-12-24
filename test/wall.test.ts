import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
const { taskEnv, walledShell } = await import("../src/providers/wall.ts"), { areaOf, addWorkspace } = await import("../src/workspaces/index.ts");
let skip: string | false = false;
try { execFileSync("bwrap", ["--ro-bind", "/", "/", "true"], { stdio: "ignore" }); } catch { skip = "bwrap does not work here"; }
const sh = async (command: string) => (await promisify(execFile)(walledShell(area), [command], { cwd: folder, env: taskEnv })).stdout.trim();

test("a task reaches its whole workspace", { skip }, async () => {
  assert.equal(await sh("pwd; cat ../near; echo x > made"), `${folder}\nnear`);
  assert.equal(readFileSync(join(folder, "made"), "utf8"), "x\n");
});

test("nothing else of the home folder, nor the shell's passwords, but the GitHub login", { skip }, async () => {
  await assert.rejects(sh("cat ~/.bashrc"), /No such file/);
  assert.equal(await sh("cd ~/.config; ls; cat gh/hosts.yml"), "gh\nlogin");
  await sh("ln -s ~/.bashrc link"); await assert.rejects(sh("cat link"), /No such file/);
  await sh("echo gone > ~/.bashrc"); // lands in a throwaway home
  assert.equal(readFileSync(join(home, ".bashrc"), "utf8"), "secret");
  assert.doesNotMatch(await sh("env; cat /proc/*/environ | tr '\\0' '\\n'"), /secret/);
  const late = await promisify(execFile)(walledShell(area), ["env; cat /proc/*/environ"], { cwd: folder, env: { ...taskEnv, FROM_BASHRC: "secret" } }); assert.doesNotMatch(late.stdout, /secret/); assert.match(late.stdout, /^PATH=/m);
});

test("a folder it may only look into can be read, not changed", { skip }, async () => {
  const guides = join(home, "guides"), run = async (command: string) => (await promisify(execFile)(walledShell(area, [guides, join(home, "not-there")]), [command], { cwd: folder, env: taskEnv })).stdout.trim();
  mkdirSync(guides); writeFileSync(join(guides, "SKILL.md"), "how");
  assert.equal(await run(`cat ${guides}/SKILL.md`), "how");
  await assert.rejects(run(`echo x > ${guides}/SKILL.md`), /Read-only/);
  walledShell(area);
});

test("the area is the innermost workspace around a folder, or the folder itself without one", () => {
  addWorkspace({ path: area });
  mkdirSync(join(area, "own/deep"), { recursive: true }); addWorkspace({ path: join(area, "own") });
  assert.equal(areaOf(join(area, "own/deep")), join(area, "own"));
  assert.deepEqual([areaOf(folder), areaOf(join(home, "loose"))], [area, join(home, "loose")]);
});
