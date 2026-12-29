import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Question, Used } from "../src/server/core/providers/types.ts";

const home = mkdtempSync(join(tmpdir(), "app-"));
process.env.HOME = home; // never touches the real data
const KEY = "!echo $HOME $$ $!"; // pi would run or expand this if it were not escaped
const asked: { url?: string; body: string }[] = [];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; }).on("end", () => {
    if (req.headers.authorization !== `Bearer ${KEY}`) return res.writeHead(401).end("{}");
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "openai/gpt-5" }, { id: "house" }] }));
    if (req.url !== "/v1/chat/completions") return res.writeHead(404).end("<html>");
    if (body.includes("TOO LONG")) return res.writeHead(400).end(JSON.stringify({ error: { message: "This model's maximum context length is 9 tokens.", code: "context_length_exceeded" } }));
    asked.push({ url: req.url, body });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const usage = body.includes("fill it up") ? { prompt_tokens: 125_000, completion_tokens: 1, total_tokens: 125_001 } : undefined;
    for (const choice of [{ delta: { content: "hello" } }, { delta: {}, finish_reason: "stop" }]) res.write(`data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", model: "m", usage, choices: [{ index: 0, ...choice }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
}).listen(0, "127.0.0.1");
await new Promise((ready) => server.on("listening", ready));
after(() => { server.close(); server.closeAllConnections(); });
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
const { provider: pi } = await import("../src/server/modules/pi/provider.ts");
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

test("a custom API is asked for until it works, then its models answer with the exact key", async () => {
  const tries = [["Mine", "ftp://x", KEY], ["openai", address, KEY], ["a/b", address, KEY], ["Mine", address, "wrong"], ["Mine", address, KEY]], shown: Question[] = [];
  await pi.signIn("custom", { signal: new AbortController().signal, show() {}, ask: async (q) => { shown.push(q); return tries[shown.length - 1]; } });
  assert.deepEqual(shown.map((q) => q.error?.split(" ").slice(0, 3).join(" ")), [undefined, "The address must", "There is already", "The name must", "That key was"]);
  assert.deepEqual(shown.at(-1)!.fields!.map((f) => f.value), ["Mine", address, undefined]); // what was typed stays, except the key

  const accounts = await pi.look(), connected = accounts.filter((a) => a.connected);
  assert.deepEqual(connected.map((a) => [a.id, a.provider]), [["Mine/custom", "Mine"]]);
  assert.deepEqual(connected[0].models.map((m) => [m.id, m.thinking.length > 1]), [["Mine/house", false], ["Mine/openai/gpt-5", true]]);
  assert.ok(!JSON.stringify(accounts).includes("echo"));
  assert.equal(statSync(join(home, ".seraphim", "apis.json")).mode & 0o777, 0o600);

  let said = "";
  const chat = pi.open({ folder: home, instructions: "", tools: [] }), send = (model: string, thinking: string) => chat.send("hi", model, thinking, (part) => { said += part; }, new AbortController().signal);
  await send("Mine/openai/gpt-5", "high"); await send("Mine/house", "off");
  assert.equal(said, "hellohello");
  assert.deepEqual(asked.map(({ body }) => [JSON.parse(body).model, JSON.parse(body).reasoning_effort]), [["openai/gpt-5", "high"], ["house", undefined]]);

  let compacted = 0, heard = "";
  const long = pi.open({ folder: home, instructions: "KEEP THIS", tools: [], onCompact: () => { compacted++; } }), say = (text: string) => long.send(text, "Mine/house", "off", (part) => { heard += part; }, new AbortController().signal);
  await say(`OLDEST ${"word ".repeat(30_000)}`); await say(`fill it up ${"word ".repeat(30_000)}`); await say("and now?"); long.close();
  assert.equal(compacted, 1); // by itself, when the model's room runs out
  assert.equal(heard, "hellohellohello"); // the summary is not part of the answer
  assert.match(asked.at(-1)!.body, /KEEP THIS/); assert.doesNotMatch(asked.at(-1)!.body, /OLDEST/);

  const used: Used[] = [], tidied = pi.open({ folder: home, instructions: "", tools: [], onCompact: () => { compacted++; }, onUse: (u) => used.push(u), tidy: { over: 50_000, keep: () => "KEEP THE HERON" } }), tell2 = (text: string) => tidied.send(text, "Mine/house", "off", () => {}, new AbortController().signal);
  compacted = 0; await tell2(`OLDEST ${"word ".repeat(20_000)}`); await tell2("short"); assert.ok(!asked.some((a) => a.body.includes("KEEP THE HERON")));
  await tell2(`more ${"word ".repeat(30_000)}`); await tell2("and now?"); tidied.close(); // waits until it is shortened
  assert.equal(compacted, 1); assert.ok(asked.slice(-3, -1).some((a) => a.body.includes("KEEP THE HERON"))); assert.doesNotMatch(asked.at(-1)!.body, /OLDEST/);
  const counted = pi.open({ folder: home, instructions: "", tools: [], onUse: (u) => used.push(u) }); await counted.send("fill it up", "Mine/house", "off", () => {}, new AbortController().signal); counted.close(); assert.deepEqual(used, [{ tokens: 125_001, cost: undefined }]); // it has no prices, and said nothing of the others

  const over = pi.open({ folder: home, instructions: "", tools: [] });
  await assert.rejects(over.send("TOO LONG", "Mine/house", "off", () => {}, new AbortController().signal), /did not answer|maximum context/); over.close();

  let file: string | undefined;
  const kept = { folder: home, instructions: "", tools: [], onSession: (id: string) => { file = id; } }, tell = async (text: string) => { const c = pi.open({ ...kept, session: file }); await c.send(text, "Mine/house", "off", () => {}, new AbortController().signal); return c; };
  await tell("remember the pear"); const later = await tell("what was it?"); // as after a restart
  assert.match(asked.at(-1)!.body, /remember the pear.*hello.*what was it/s);
  assert.ok(existsSync(file!)); later.close(); assert.ok(!existsSync(file!));

  await pi.signOut("Mine/custom");
  assert.ok(!(await pi.look()).some((a) => a.connected));
  await assert.rejects(send("Mine/house", "off"), /no longer connected/); // also in a chat that was already open
  chat.close();
});
