#!/usr/bin/env node
// `npm start`, or `seraphim-ai` when installed as a package: runs the server and shows a tiny menu.
// With the systemd user service installed (S toggles it), systemd runs the server: it starts at boot and comes back after a crash.
// Without it, the server is a detached background process tracked by the pid file.
// H (or Ctrl+C) leaves the server running; Q stops it; R restarts it; T and C open and close the ways in from other devices. Only T closes Tailscale, so it is there again whenever the server is, also after a reboot; Q closes Cloudflare, and the next start opens it again.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { emitKeypressEvents } from "node:readline";
import { join } from "node:path";
import { APP } from "./core/app.ts";
import { links, rememberLinks, reopenLinks } from "./core/links.ts";
import { DATA_DIR, PACKAGED, SOURCE, START } from "./core/paths.ts";
import { wallProblem } from "./core/wall.ts";

const serverFile = PACKAGED ? "dist/server/index.js" : "src/server/index.ts";
const { id, name, port } = APP;
const pidFile = join(DATA_DIR, `${id}.pid`);
const logFile = join(DATA_DIR, `${id}.log`);
const local = `http://127.0.0.1:${port}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// shortcut: a recycled pid after a reboot would look alive; delete the pid file by hand if the menu shows a wrong "running".
const serverPid = () => { try { const p = Number(readFileSync(pidFile, "utf8")); return alive(p) ? p : undefined; } catch { return undefined; } };
const ready = () => fetch(`${local}/api/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
const tail = () => { try { return readFileSync(logFile, "utf8").trim().split("\n").slice(-8).join("\n"); } catch { return ""; } };

// --- systemd user service ---
const UNIT = `${id}.service`, unitFile = join(homedir(), ".config", "systemd", "user", UNIT);
const sc = (...a: string[]) => spawnSync("systemctl", ["--user", ...a], { encoding: "utf8" });
// "degraded" (some other unit failed) still runs services fine
const hasSystemd = /^(running|degraded|starting)/.test(sc("is-system-running").stdout ?? "");
const installed = () => hasSystemd && existsSync(unitFile);
const svcPid = () => { const p = Number(sc("show", "-p", "MainPID", "--value", UNIT).stdout); return p > 0 ? p : undefined; };
const linger = () => /Linger=yes/.test(spawnSync("loginctl", ["show-user", process.env.USER ?? "", "-p", "Linger"], { encoding: "utf8" }).stdout ?? "");
const unit = () => `[Unit]
Description=${name} server
After=network-online.target

[Service]
WorkingDirectory=${SOURCE.replace(/\/$/, "")}
Environment="PATH=${process.env.PATH}"
ExecStart="${process.execPath}" ${serverFile}
Restart=on-failure
RestartSec=5
StandardOutput=append:${logFile}
StandardError=append:${logFile}

[Install]
WantedBy=default.target
`;
const fail = (r: ReturnType<typeof sc>) => (r.status === 0 ? "" : (r.stderr || r.stdout || "systemctl failed").trim());
async function waitReady() { for (let i = 0; i < 100; i++) { if (await ready()) return true; await sleep(100); } return false; }

// Returns a message for the menu (empty on success).
async function svcToggle(): Promise<string> {
  if (installed()) {
    const e = fail(sc("disable", "--now", UNIT));
    if (e) return e;
    rmSync(unitFile, { force: true });
    sc("daemon-reload");
    await start(); // keep it running, now as a plain background process
    return "Service removed: the server runs in the background again, and will not start at boot.";
  }
  await stop(); // the background process would hold the port
  mkdirSync(join(homedir(), ".config", "systemd", "user"), { recursive: true });
  writeFileSync(unitFile, unit());
  const e = fail(sc("daemon-reload")) || fail(sc("enable", "--now", UNIT));
  if (e) { rmSync(unitFile, { force: true }); sc("daemon-reload"); await start(); return e; }
  if (!(await waitReady())) return `service did not come up. Last log lines:\n${tail()}`;
  return linger() ? "Service installed: starts at boot and restarts after a crash."
    : "Service installed. To start at boot before you log in, run once: sudo loginctl enable-linger $USER";
}

async function start() {
  if (installed()) { const e = fail(sc("start", UNIT)); if (e) throw new Error(e); if (!(await waitReady())) throw new Error(`service did not come up. Last log lines:\n${tail()}`); return; }
  if (await ready()) throw new Error(`Something already answers on ${local}, and this menu did not start it. Stop that first.`);
  const log = openSync(logFile, "a");
  const child = spawn(process.execPath, [serverFile], { cwd: SOURCE, detached: true, stdio: ["ignore", log, log] });
  closeSync(log);
  let died = false;
  child.on("exit", () => (died = true));
  for (let i = 0; i < 100 && !died; i++) {
    if (await ready()) { child.unref(); writeFileSync(pidFile, String(child.pid)); return; }
    await sleep(100);
  }
  if (!died) child.kill();
  throw new Error(`server did not start. Last log lines:\n${tail()}`);
}

async function stop() {
  if (installed()) { const e = fail(sc("stop", UNIT)); if (e) throw new Error(e); return; }
  const pid = serverPid();
  if (!pid) return;
  process.kill(-pid, "SIGTERM"); // the whole group, so child processes go too
  for (let i = 0; i < 50 && alive(pid); i++) await sleep(100);
  if (alive(pid)) process.kill(-pid, "SIGKILL");
  rmSync(pidFile, { force: true });
}

async function show(msg = "") {
  const ways = await Promise.all(Object.entries(links).map(async ([key, l]) => ({ key, ...l, there: l.installed(), at: await l.address() })));
  if (process.stdout.isTTY) process.stdout.write("\x1b[2J\x1b[H"); // clear screen and move to top
  const svc = installed(), pid = svc ? svcPid() : serverPid();
  console.log(`\n${name.padEnd(11)}${pid ? `running (${svc ? "service, " : ""}pid ${pid})` : "stopped"}  ${local}`);
  if (hasSystemd) console.log(`Service    ${svc ? `installed, starts at boot${linger() ? "" : " (after you log in)"}` : "not installed"}`);
  for (const w of ways) console.log(`${w.name.padEnd(11)}${w.there ? w.at || "off" : `not installed, get it at ${w.get}`}`);
  console.log(`Log        ${logFile}`);
  console.log(`${ways.map((w) => `\n[${w.key.toUpperCase()}] ${w.name} ${w.there ? "on/off" : "(not installed)"}`).join("")}${hasSystemd ? `\n[S] ${svc ? "Remove" : "Install"} systemd service` : ""}\n[R] Restart server\n[H] Hide (keep server running)\n[Q] Quit (stop server${svc ? "; the service still starts at next boot" : ""})`);
  if (msg) console.log(`\n${msg}`);
}

// `npm run cloudflare on|off`, for other programs such as Ophanim: no menu. Prints the address while it is open, or why it did not open.
if (process.argv[2] === "cloudflare") {
  const want = process.argv[3], problem = want === "on" ? (await links.c.address() ? "" : await links.c.open()) : want === "off" ? await links.c.close() : "";
  if (want) await rememberLinks();
  console.log(problem || await links.c.address());
  process.exit(problem ? 1 : 0);
}

const running = () => (installed() ? !!svcPid() : !!serverPid());
if (!running()) {
  const problem = wallProblem();
  if (problem) { console.error(`\n${name} did not start. ${problem}\n`); process.exit(1); }
  await start().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
await show(await reopenLinks());
if (!process.stdin.isTTY) process.exit(0); // e.g. run from a service: server is up, nothing to show

emitKeypressEvents(process.stdin);
process.stdin.setRawMode(true);
process.stdin.resume();
let working = false;
process.stdin.on("keypress", async (_s, k) => {
  if (working && !(k.ctrl && k.name === "c")) return; // or two restarts would run through each other
  working = true;
  if (k.ctrl && k.name === "c" || k.name === "h") { console.log(`\nHidden: the server keeps running. Run ${START} to reopen this menu.`); process.exit(0); }
  if (k.name === "q") { await rememberLinks(); await links.c.close(); await stop(); console.log("\nServer stopped."); process.exit(0); }
  const link = links[k.name];
  if (link?.installed()) {
    const on = await link.address();
    await show(`${on ? "Closing" : "Opening"} ${link.name}...`);
    const msg = await (on ? link.close() : link.open());
    await rememberLinks();
    await show(msg);
  }
  if (k.name === "s" && hasSystemd) { await show("Working..."); await show(await svcToggle().catch((e) => String(e.message ?? e))); }
  if (k.name === "r") {
    await show("Restarting...");
    const e = installed() ? fail(sc("restart", UNIT)) : await stop().then(start).then(() => "", (x) => String(x.message ?? x));
    await show(e || ((await waitReady()) ? "Restarted." : `server did not come back. Last log lines:\n${tail()}`));
  }
  working = false;
});
