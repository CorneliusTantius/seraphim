import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, openSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import { APP } from "./app.ts";
import { readJson, saveJson } from "./json.ts";
import { DATA_DIR } from "./paths.ts";

// The ways to open the page from another device. The server itself only listens on this computer.

/** `address` is empty while it is off. `open` and `close` give a message for the menu, empty when all went well. */
export type Link = { name: string; get: string; installed: () => boolean; address: () => Promise<string>; open: () => Promise<string>; close: () => Promise<string> };

const local = `http://127.0.0.1:${APP.port}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The first of these that is there. */
const find = (...programs: string[]) => programs.find((p) => spawnSync(p, ["version"], { timeout: 10_000 }).status === 0);

// --- Tailscale: only for the person's own devices, never Funnel. It keeps this up by itself, also after a reboot or while the server is stopped. ---
const program = () => find("tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale", "tailscale.exe") ?? "tailscale"; // the last is the one of Windows, seen from WSL
const ts = (...a: string[]) => spawnSync(program(), a, { encoding: "utf8", timeout: 15_000 }); // it can wait forever for something to be turned on in the browser
const note = (r: ReturnType<typeof ts>) => `${r.stderr ?? ""}${r.stdout ?? ""}`.split("\n").filter((l) => l.trim() && !l.startsWith("Warning:")).join("\n") || String(r.error?.message ?? "");
const served = () => { try { return JSON.parse(ts("serve", "status", "--json").stdout)?.TCP?.[APP.port] as { HTTPS?: boolean } | undefined; } catch { return undefined; } };

const tailscale: Link = {
  name: "Tailscale", get: "https://tailscale.com/download",
  installed: () => !!find(program()),
  async address() {
    const on = served();
    try { return on ? `${on.HTTPS ? "https" : "http"}://${String(JSON.parse(ts("status", "--json").stdout).Self.DNSName).replace(/\.$/, "")}:${APP.port}` : ""; } catch { return ""; }
  },
  async open() {
    // https needs HTTPS certs enabled on the tailnet; plain http is still WireGuard-encrypted, so fall back to it.
    let last = "";
    for (const scheme of ["https", "http"]) {
      const r = ts("serve", "--bg", `--${scheme}=${APP.port}`, local);
      if (r.status === 0) return "";
      last = note(r);
      if (/denied|operator/i.test(last)) return `${last}\nOne-time fix (lets your user manage serve): sudo tailscale set --operator=$USER`;
    }
    return last;
  },
  async close() { const on = served(); return on ? note(ts("serve", `--${on.HTTPS ? "https" : "http"}=${APP.port}`, "off")) : ""; },
};

// --- Cloudflare: a quick tunnel, which needs no account. Its address is new each time and open to the whole internet, so nothing answers there without the key in the link. ---
const TUNNEL = "cloudflare.json", LOG = join(DATA_DIR, "cloudflare.log");
const tunnel = () => readJson<{ key?: string; pid?: number }>(TUNNEL, {});
/** Asks cloudflared itself, on a port of its own, so another program with the same process id is never taken for it. */
const askTunnel = (path: string) => fetch(`http://127.0.0.1:${APP.port + 1}/${path}`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined);

/** Waits until the new address exists, some ten seconds. Who opens it earlier is told for a while that there is no such thing, so this asks Cloudflare and not the computer. */
async function known(host: string) {
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`https://1.1.1.1/dns-query?name=${host}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(3000) }).then((r) => r.json(), () => undefined) as { Answer?: unknown[] } | undefined;
    if (r?.Answer?.length) return;
    await sleep(1000);
  }
}

const cloudflare: Link = {
  name: "Cloudflare", get: "https://developers.cloudflare.com/tunnel/downloads",
  installed: () => !!find("cloudflared"),
  async address() {
    const { hostname } = await askTunnel("quicktunnel").then((r) => r?.json(), () => undefined) as { hostname?: string } | undefined ?? {};
    return hostname && tunnel().key ? `https://${hostname}/?key=${tunnel().key}` : "";
  },
  async open() {
    const log = openSync(LOG, "w", 0o600), config = join(DATA_DIR, "cloudflare.yml");
    writeFileSync(config, "{}\n"); // or it takes up the person's own tunnel, if there is one
    const child = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--config", config, "--metrics", `127.0.0.1:${APP.port + 1}`, "--url", local], { detached: true, stdio: ["ignore", log, log] });
    closeSync(log);
    let died = false;
    child.on("error", () => (died = true)).on("exit", () => (died = true));
    saveJson(TUNNEL, { key: randomBytes(16).toString("base64url"), pid: child.pid });
    for (let i = 0; i < 150 && !died; i++) {
      if ((await askTunnel("ready"))?.ok) { child.unref(); await known(new URL(await cloudflare.address()).hostname); return ""; }
      await sleep(200);
    }
    if (!died) child.kill();
    rmSync(join(DATA_DIR, TUNNEL), { force: true });
    return `Cloudflare did not connect. See ${LOG}`;
  },
  async close() {
    const { pid } = tunnel();
    if (pid && (await askTunnel("quicktunnel"))) try { process.kill(pid); } catch { /* gone already */ }
    rmSync(join(DATA_DIR, TUNNEL), { force: true });
    for (let i = 0; i < 50 && (await askTunnel("quicktunnel")); i++) await sleep(100);
    return "";
  },
};

/** By their key in the menu. */
export const links: Record<string, Link> = { t: tailscale, c: cloudflare };

/** What is open now is opened again when the app next starts. */
export async function rememberLinks() {
  const on = await Promise.all(Object.values(links).map(async (l) => ((await l.address()) ? l.name : "")));
  saveJson("links.json", on.filter(Boolean));
}
export async function reopenLinks() {
  const wanted = readJson<string[]>("links.json", []);
  const notes = await Promise.all(Object.values(links).map(async (l) => {
    if (!wanted.includes(l.name) || !l.installed() || (await l.address())) return "";
    console.log(`Opening ${l.name} again...`);
    return l.open();
  }));
  return notes.filter(Boolean).join("\n");
}

const HOME = /^(127\.0\.0\.1|localhost|[\w-]+\.[\w-]+\.ts\.net)(:\d+)?$/;
/** Who may ask: this computer, the person's own devices, and from anywhere else only who has the key, in the link or since then in a cookie. Also stops other websites from pointing their own name at this computer. */
export function letIn(req: IncomingMessage, given: string | null): "yes" | "no" | { cookie: string } {
  if (HOME.test(req.headers.host ?? "") && !req.headers["cf-ray"]) return "yes";
  const { key } = tunnel();
  if (!key) return "no";
  if (given === key) return { cookie: `key=${key}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax` };
  return (req.headers.cookie ?? "").split(/; */).includes(`key=${key}`) ? "yes" : "no";
}
