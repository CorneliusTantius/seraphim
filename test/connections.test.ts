import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Provider, Question, Setup, Talk } from "../src/server/core/providers/types.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), work = join(home, "work"), play = join(home, "play");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
mkdirSync(work); mkdirSync(play);
await import("../src/server/modules/index.ts");
const { addWorkspace } = await import("../src/server/core/workspaces/index.ts"), { providers } = await import("../src/server/core/providers/index.ts"), { saveSettings } = await import("../src/server/core/settings/index.ts");
const { SERVICES } = await import("../src/server/modules/connections/services.ts"), { addConnection, connectable, connectionsFor, listConnections, readConnections, removeConnection, shareConnection } = await import("../src/server/modules/connections/store.ts"), { startTask } = await import("../src/server/core/tasks/index.ts");
addWorkspace({ path: work }); addWorkspace({ path: play });

/** A small MCP server: /key wants a key, /login a sign-in, /open nothing. */
let good = "t0", renewals = 0, renews = true, knows = false;
const TOOLS = [{ name: "find", description: "Finds\n  things", inputSchema: { type: "object", properties: { text: { type: "string" } } } }, { name: "break", inputSchema: { type: "object" } }];
let many: object[] = [];
const server = createServer(async (req, res) => {
  let body = ""; for await (const part of req) body += part;
  const path = req.url!.split("?")[0], json = (code: number, data?: unknown, head = {}) => void res.writeHead(code, { "content-type": "application/json", ...head }).end(data === undefined ? "" : JSON.stringify(data));
  if (path === "/.well-known/oauth-protected-resource/login") return json(200, { resource: `${base}/login`, authorization_servers: [base] });
  if (path === "/.well-known/oauth-authorization-server") return json(200, { issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] });
  if (path === "/register" && knows) return json(403, {});
  if (path === "/register") return json(201, { ...JSON.parse(body), client_id: "me" });
  if (path === "/token") {
    const asked = new URLSearchParams(body), renewal = asked.get("grant_type") === "refresh_token";
    if (renewal && (!renews || asked.get("refresh_token") !== `r-${good}`)) return json(400, { error: "invalid_grant" });
    if (renewal) { renewals++; await new Promise((r) => setTimeout(r, 30)); }
    good = `t${Number(good.slice(1)) + 1}`;
    return json(200, { access_token: good, token_type: "Bearer", expires_in: 3600, refresh_token: `r-${good}` });
  }
  if (req.method !== "POST" || !/^\/(open|key|login)$/.test(path)) return json(404, {});
  const sent = req.headers.authorization;
  if (path === "/key" && sent !== "Bearer k3y" || path === "/login" && sent !== `Bearer ${good}`) return json(401, {}, path === "/login" ? { "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/login"` } : {});
  const { id, method, params } = JSON.parse(body);
  if (id === undefined) return void res.writeHead(202).end();
  const result = method === "initialize" ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } }
    : method === "tools/list" ? { tools: [...TOOLS, ...many] }
    : params.name === "find" ? { content: [{ type: "text", text: `Found ${params.arguments.text}` }, { type: "image", data: "aaaa", mimeType: "image/png" }] } : { isError: true, content: [{ type: "text", text: "It broke" }] };
  json(200, { jsonrpc: "2.0", id, result });
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => server.close());

/** Answers the form with each of `forms` in turn, and then what the browser ends on, with `paste` or by itself. */
async function add(forms: string[][], { paste = true, workspace = work } = {}) {
  const errors: (string | undefined)[] = []; let link = "";
  const talk: Talk = {
    signal: AbortSignal.timeout(10_000), show: (_, links) => { link ||= links?.[0]?.url ?? ""; },
    async ask(question: Question) {
      if (question.fields!.length > 1) { errors.push(question.error); return forms.shift() ?? Promise.reject(new Error("no more")); }
      const to = new URL(link), back = `${to.searchParams.get("redirect_uri")}?code=c&state=${to.searchParams.get("state")}`;
      if (paste) return [back];
      await fetch(back); return new Promise(() => {});
    },
  };
  await addConnection(talk, workspace);
  return errors;
}
const use = (values: Record<string, string>, workspace = work) => connectionsFor(workspace).tools[0].run(values);

test("it asks again until it works, and never shows the key", async () => {
  const errors = await add([["a/b", base, ""], ["Shop", "http://example.com/mcp", ""], ["Shop", `${base}/key`, "wrong"], ["Shop", `${base}/key`, "k3y"]]);
  assert.match(errors.join("|"), /^\|The name may.*\|The address must start with https.*\|That key was not accepted$/);
  assert.deepEqual(readConnections(), [{ name: "Shop", host: new URL(base).host, workspaces: [work] }]);
  knows = true;
  const told: (string | undefined)[] = [], forms = [["X", `${base}/login`, ""]];
  await assert.rejects(addConnection({ signal: AbortSignal.timeout(5000), show() {}, ask: async (q) => { told.push(q.error); return forms.shift() ?? Promise.reject(new Error("no more")); } }, work));
  assert.match(told[1]!, /only lets apps it knows/); knows = false;
  assert.equal(statSync(join(home, ".seraphim/connections.json")).mode & 0o777, 0o600);
});

test("a task looks up what there is, then uses it", async () => {
  assert.equal(await use({ connection: "shop" }), "- find: Finds things\n- break: ");
  assert.match(await use({ connection: "Shop", tool: "find" }), /JSON schema:\n\{"type":"object","properties":\{"text"/);
  assert.match(await use({ connection: "Shop", tool: "find", values: '{"text":"bugs"}' }), /^Found bugs\n\[a picture/);
  await assert.rejects(use({ connection: "Shop", tool: "break", values: "{}" }), /It broke/);
  await assert.rejects(use({ connection: "Shop", tool: "find", values: "bugs" }), /JSON object/);
  await assert.rejects(use({ connection: "Shop", tool: "nope" }), /has no tool nope/);
});

test("with many tools it gets their names, and finds the right one by a few words", async () => {
  many = Array.from({ length: 150 }, (_, i) => ({ name: `get_thing_${i}`, description: `Reads thing ${i} ${"and more ".repeat(20)}`, inputSchema: { type: "object" } }));
  many.push({ name: "create_issue", description: "Files a bug", inputSchema: { type: "object" } }, { name: "list_bugs", description: "All open issues", inputSchema: { type: "object" } });
  assert.match(await use({ connection: "Shop" }), /^Its 154 tools, by name only[^]*find, break, get_thing_0/);
  assert.equal(await use({ connection: "Shop", search: "creating an issue" }), "- create_issue: Files a bug\n- list_bugs: All open issues");
  assert.match(await use({ connection: "Shop", search: "weather" }), /^Nothing fits those words. Its 154/);
  many = [];
});

test("only the workspaces it is for can use it, and taking it away counts at once", async () => {
  assert.deepEqual(connectionsFor(play), { tools: [], told: "" }); assert.match(listConnections(play), /workspace: none\n[^]*Shop, /); assert.equal(connectable("shop", play), "Shop"); // one of another workspace only has to be allowed
  const [tool] = connectionsFor(work).tools;
  assert.deepEqual(shareConnection({ name: "Shop", workspaces: [play, "/etc"] })[0].workspaces, [play]);
  await assert.rejects(tool.run({ connection: "Shop" }), /no such connection/);
  assert.match(listConnections(play), /workspace: Shop\n/); assert.throws(() => connectable("shop", play), /already connected/); assert.throws(() => connectable("Linear", ""), /no workspace/);
});

test("signing in works by itself and by pasting, and two tasks renew it only once", async () => {
  for (const paste of [false, true]) await add([["Notes", `${base}/login`, ""]], { paste });
  assert.equal(readConnections().length, 2);
  const file = join(home, ".seraphim/connections.json"), token = good;
  assert.ok(readFileSync(file, "utf8").includes(`"${token}"`));
  assert.match(await use({ connection: "Notes", tool: "find", values: '{"text":"a"}' }), /Found a/);
  const saved = JSON.parse(readFileSync(file, "utf8")); saved.find((c: { name: string }) => c.name === "Notes").login.tokensExpireAt = 1;
  (await import("../src/server/core/json.ts")).saveJson("connections.json", saved);
  assert.deepEqual((await Promise.all(["a", "b"].map((text) => use({ connection: "Notes", tool: "find", values: JSON.stringify({ text }) })))).map((t) => t.slice(0, 7)), ["Found a", "Found b"]);
  assert.equal(renewals, 1);
  good = "t99"; renews = false;
  await assert.rejects(use({ connection: "Notes" }), /does not accept the login or key any more.*same name/);
});

test("a known service goes straight to its login, or asks for its key and says where to make one", async () => {
  knows = false; renews = true;
  SERVICES.push({ name: "Known", url: `${base}/login` }, { name: "Keyed", url: `${base}/key`, key: "https://example.com/keys" });
  const asked: string[] = [], shown: string[] = [], keys = ["wrong", "k3y"];
  const talk: Talk = { signal: AbortSignal.timeout(10_000), show: (_, links) => { shown.push(...(links ?? []).map((l) => l.url)); }, async ask({ fields, error }: Question) {
    asked.push(`${fields!.map((f) => f.label)} ${error ?? ""}`.trim());
    if (fields![0].label === "Key") return [keys.shift()!];
    const to = new URL(shown.at(-1)!); return [`${to.searchParams.get("redirect_uri")}?code=c&state=${to.searchParams.get("state")}`];
  } };
  await addConnection(talk, work, "Known"); assert.deepEqual(asked, ["Address"]);
  await addConnection(talk, work, "Keyed"); assert.deepEqual(asked.slice(1), ["Key", "Key That key was not accepted"]);
  assert.deepEqual(shown.slice(1), ["https://example.com/keys", "https://example.com/keys"]);
  for (const connection of ["Known", "Keyed"]) assert.match(await use({ connection }), /find/);
  for (const name of ["Known", "Keyed"]) removeConnection({ name });
  SERVICES.splice(-2);
  assert.ok(SERVICES.every((s) => /^https:/.test(s.url)));
});

test("a task's agent gets the tool only where there is a connection", async () => {
  const opened: Setup[] = [];
  providers.one = {
    look: async () => [{ id: "key", provider: "One", way: "API key", connected: true, models: [{ id: "m", name: "M", thinking: [] }] }],
    signIn: async () => {}, signOut: async () => {}, open: (setup) => { if (setup.tools === "coding") opened.push(setup); return { send: async () => {}, close() {} }; },
  } satisfies Provider;
  await saveSettings({ model: "one/m", thinking: "" });
  await startTask({ title: "a", goal: "a" }, work);
  removeConnection({ name: "Notes" });
  await startTask({ title: "b", goal: "b" }, work);
  const [first, second] = opened.map((s) => [s.tools === "coding" && s.also.map((t) => t.name), /Connections\. With use_connection.*: Notes\./.test(s.instructions)]);
  assert.deepEqual([first, second], [[["progress", "use_connection", "search_memory"], true], [["progress", "search_memory"], false]]);
});
