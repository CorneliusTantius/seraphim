import { rmSync } from "node:fs";
import { join } from "node:path";
import { type AuthType, getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { type AgentSession, createAgentSessionFromServices, createAgentSessionServices, createBashToolDefinition, SessionManager, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import { APP } from "../../core/app.ts";
import { DATA_DIR } from "../../core/paths.ts";
import { LONG } from "../../core/providers/index.ts";
import type { Provider, Setup, Tool } from "../../core/providers/types.ts";
import { quote, taskEnv, walledShell } from "../../core/wall.ts";
import { addApi, readApis, removeApi, useApis } from "./apis.ts";

/** Its login, settings and sessions, apart from any pi installed for the user. */
export const PI_DIR = join(DATA_DIR, "pi");

/** Only pi's providers and its loop. Its add-ons, skills, prompts, themes and project files stay out. */
const load = async (cwd = DATA_DIR, prompt = {}) => {
  const services = await createAgentSessionServices({ cwd, agentDir: PI_DIR, resourceLoaderOptions: { ...prompt, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true } });
  useApis(services.modelRuntime);
  return services;
};

/** pi's own shell tool, but every command goes through the wall. */
const walledBash = (folder: string, area: string, reads: string[]) => {
  const shell = walledShell(area, reads);
  return createBashToolDefinition(folder, { exposeSessionEnvironment: false, spawnHook: ({ command, cwd }) => ({ cwd, env: taskEnv, command: `exec ${quote(shell)} ${quote(command)}` }) }) as ToolDefinition;
};

const ownTools = (tools: Tool[]) => tools.map(({ name, description, fields, run }): ToolDefinition => ({
  name, description, label: name,
  parameters: { type: "object", properties: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { type: "string", description: f.about }])), required: Object.keys(fields).filter((k) => !fields[k].optional) },
  execute: async (_id, values, signal) => {
    const stopped = new Promise<never>((_, fail) => signal?.addEventListener("abort", () => fail(new Error("Stopped")))); // pi waits for its tools, also after a stop
    return { content: [{ type: "text", text: await Promise.race([run(values as Record<string, string | undefined>), stopped]) }], details: undefined };
  },
}));

const start = async (setup: Setup) => {
  const { folder, instructions } = setup, kept = join(PI_DIR, "sessions");
  const sessionManager = setup.session ? SessionManager.open(setup.session, kept, folder) : setup.onSession ? SessionManager.create(folder, kept) : SessionManager.inMemory(folder);
  if (setup.tools === "coding") return createAgentSessionFromServices({ services: await load(folder, { appendSystemPrompt: [instructions] }), sessionManager, noTools: "builtin", customTools: [walledBash(folder, setup.area, setup.reads), ...ownTools(setup.also)] });
  return createAgentSessionFromServices({ services: await load(folder, { systemPrompt: instructions }), sessionManager, noTools: "builtin", customTools: ownTools(setup.tools) });
};

export const provider: Provider = {
  async look() {
    const { modelRuntime } = await load();
    try {
      const saved = await modelRuntime.listCredentials(), offered = await modelRuntime.getAvailable(), apis = readApis();
      const account = (provider: string, name: string, type: string, way: string, connected: boolean) => ({
        id: `${provider}/${type}`, provider: name, way, connected,
        models: connected ? offered.filter((m) => m.provider === provider).map((m) => ({ id: `${provider}/${m.id}`, name: m.name, thinking: getSupportedThinkingLevels(m) })).sort((a, b) => a.name.localeCompare(b.name)) : [],
      });
      const signedIn = (id: string, type: string) => saved.some((c) => c.providerId === id && c.type === type);
      return [
        { id: "custom", provider: "Custom API", way: "Address and key", connected: false, models: [] },
        ...apis.map(({ name }) => account(name, name, "custom", "Custom API", true)),
        ...modelRuntime.getProviders().filter((p) => !apis.some((a) => a.name === p.id)).flatMap(({ id, name, auth: { oauth, apiKey } }) => [
          ...(oauth && id !== "anthropic" ? [account(id, name, "oauth", oauth.name === name ? "Account" : oauth.name, signedIn(id, "oauth"))] : []), // a Claude plan belongs to the Claude SDK
          ...(apiKey?.login ? [account(id, name, "api_key", "API key", signedIn(id, "api_key"))] : []),
        ]),
      ];
    } finally { await modelRuntime.dispose(); }
  },
  async signIn(account, talk) {
    const { modelRuntime, settingsManager } = await load(), [id, type] = account.split("/"), { signal, show, ask } = talk;
    try {
      if (account === "custom") return await addApi(talk, (name) => modelRuntime.getProviders().some((p) => p.id === name) && !readApis().some((a) => a.name === name));
      await modelRuntime.login(id, type as AuthType, {
        signal,
        prompt: async (p) => (await ask(p.type === "select" ? { message: p.message, options: p.options.map((o) => ({ id: o.id, label: o.label })) }
          : { fields: [{ label: p.message, placeholder: p.placeholder, secret: p.type === "secret", optional: p.type === "text" }] }, p.signal))[0], // some of pi's questions may stay empty; it checks them itself
        notify(e) {
          if (e.type === "auth_url") show(e.instructions ?? "Approve in the browser, then come back here.", [{ url: e.url, label: "Sign in" }]);
          else if (e.type === "device_code") show(`Open the page and enter this code: ${e.userCode}`, [{ url: e.verificationUri, label: "Open the page" }]);
          else show(e.message, e.type === "info" ? e.links?.map((l) => ({ url: l.url, label: l.label ?? l.url })) : []);
        },
      }, { getDeviceId: () => settingsManager.getOrCreateDeviceId(), agentName: APP.name });
      await modelRuntime.refresh({ providers: [id], signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) }); // some providers list their models only once signed in
    } finally { await modelRuntime.dispose(); }
  },
  async signOut(account) {
    if (account.endsWith("/custom")) return removeApi(account.split("/")[0]);
    const { modelRuntime } = await load();
    try { await modelRuntime.logout(account.split("/")[0]); } finally { await modelRuntime.dispose(); }
  },
  open(setup) {
    let session: AgentSession | undefined, closed = false, tidying: Promise<void> | undefined;
    return {
      async send(text, id, thinking, onText, stop) {
        await Promise.race([tidying, new Promise<void>((done) => stop.addEventListener("abort", () => done()))]);
        if (stop.aborted) return;
        if (!session) {
          const made = (await start(setup)).session;
          if (closed) return made.dispose();
          session = made;
          setup.onSession?.(setup.session = made.sessionManager.getSessionFile()!);
        }
        useApis(session.modelRuntime); // one may have been added or removed since this chat began
        const at = id.indexOf("/"), model = session.modelRuntime.getModel(id.slice(0, at), id.slice(at + 1)); // a model's own id may hold more slashes
        if (!model) throw new Error(`That model is no longer connected. Pick another one in Settings.`);
        await session.setModel(model); // for this chat only: pi keeps its own default
        session.setThinkingLevel(thinking as typeof session.thinkingLevel);
        if (model.contextWindow > LONG) session.settingsManager.applyOverrides({ compaction: { reserveTokens: model.contextWindow - LONG } }); // it only knows how much is to stay free
        if (stop.aborted) return;
        const before = session.getSessionStats();
        let starts = false;
        const abort = () => void session?.abort(), quiet = session.subscribe((e) => {
          if (setup.tools === "coding" && e.type === "tool_execution_start") setup.onStep(`$ ${e.toolName === "bash" ? e.args?.command : `${e.toolName} ${JSON.stringify(e.args)}`}`, e.toolCallId);
          if (setup.tools === "coding" && e.type === "tool_execution_end") setup.onStep(((e.result?.content ?? []) as { text?: string }[]).map((c) => c.text ?? "").join("\n"), e.toolCallId);
          if (e.type === "compaction_end" && e.result) setup.onCompact?.();
          if (e.type !== "message_update") return;
          if (e.assistantMessageEvent.type === "text_start") starts = true;
          if (e.assistantMessageEvent.type === "text_delta") { onText(e.assistantMessageEvent.delta, starts); starts = false; }
        });
        stop.addEventListener("abort", abort);
        try {
          await session.prompt(text, { expandPromptTemplates: false });
          const last = session.messages.at(-1);
          if (last?.role !== "assistant") throw new Error("The model did not answer. This may be too long for it."); // pi takes such an answer out again
          if (last.stopReason === "error") throw new Error(last.errorMessage || "The model did not answer");
          if (setup.tidy && !stop.aborted && (session.getContextUsage()?.tokens ?? 0) > setup.tidy.over)
            tidying = session.compact(setup.tidy.keep()).then(() => setup.onCompact?.(), (e: Error) => { if (!closed) console.error(`A chat could not be shortened: ${e.message}`); });
        } finally {
          quiet(); stop.removeEventListener("abort", abort);
          const now = session.getSessionStats(), tokens = now.tokens.total - before.tokens.total, cost = now.cost - before.cost;
          if (tokens > 0) setup.onUse?.({ tokens, cost: cost || undefined }); // an API of the person's own has no prices
        }
      },
      close() { closed = true; session?.dispose(); if (setup.session) rmSync(setup.session, { force: true }); }, // Claude clears its own old ones away
    };
  },
};
