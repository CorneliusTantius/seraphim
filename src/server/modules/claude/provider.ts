import { type ChildProcessByStdio, execFile, spawn } from "node:child_process";
import { createRequire } from "node:module";
import type { Readable, Writable } from "node:stream";
import { promisify } from "node:util";
import { type AccountInfo, createSdkMcpServer, type EffortLevel, type Options, type Query, query, type SDKControlGetUsageResponse, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { APP } from "../../core/app.ts";
import { DATA_DIR, PACKAGED } from "../../core/paths.ts";
import { LONG } from "../../core/providers/index.ts";
import type { Limit, Provider, Setup, Tool } from "../../core/providers/types.ts";
import { taskEnv, walledShell } from "../../core/wall.ts";
import { claudeEnv } from "./home.ts";

/** No tools, and none of the settings, hooks or connectors of Claude Code on this computer. Without `verbatimPrompts` an @path in a message would pull that file in, past the wall, and a /word would be run as a command. */
const plain: Options = { cwd: DATA_DIR, verbatimPrompts: true, env: claudeEnv, tools: [], settingSources: [], strictMcpConfig: true, settingsDelivery: "initialize", settings: { autoCompactEnabled: true, autoCompactWindow: LONG } };

const ownTools = (tools: Tool[]): Options["mcpServers"] => ({ [APP.id]: createSdkMcpServer({ name: APP.id, alwaysLoad: true, tools: tools.map(({ name, description, fields, run }) =>
  tool(name, description, Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.optional ? z.string().optional().describe(f.about) : z.string().describe(f.about)])),
    async (values) => ({ content: [{ type: "text", text: await run(values as Record<string, string | undefined>) }] }))) }) });

/** A task gets no background commands: the SDK waits for them, so one left-over dev server would keep it from ever being done. A command may take five minutes unless the agent says otherwise: the usual two cut off clones and pushes on a slow line, which then start over. */
const optionsFor = (setup: Setup): Options => setup.tools === "coding"
  ? { ...plain, cwd: setup.folder, additionalDirectories: [setup.area], tools: ["Bash"],
      env: { ...taskEnv, CLAUDE_CONFIG_DIR: claudeEnv.CLAUDE_CONFIG_DIR, CLAUDE_CODE_SHELL_PREFIX: walledShell(setup.area, setup.reads), CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1",
        BASH_DEFAULT_TIMEOUT_MS: "300000" },
      permissionMode: "bypassPermissions", allowDangerouslySkipPermissions: true, // or it refuses files such as .npmrc and .husky, with nobody there to approve; the wall is what limits a task
      ...(setup.also.length ? { mcpServers: ownTools(setup.also) } : {}),
      systemPrompt: { type: "preset", preset: "claude_code", append: setup.instructions },
      settings: { ...plain.settings as object, attribution: false } }
  : { ...plain, cwd: setup.folder, systemPrompt: setup.instructions, allowedTools: [`mcp__${APP.id}`], mcpServers: ownTools(setup.tools) };

/** shortcut: the SDK has these but leaves them out of its types, so an update may change them; use the documented way once there is one. */
type Login = Query & {
  claudeAuthenticate: (withPlan: boolean) => Promise<{ automaticUrl: string; manualUrl: string }>;
  claudeOAuthCallback: (code: string, state: string) => Promise<unknown>;
  claudeOAuthWaitForCompletion: () => Promise<unknown>;
};

/** A plan login names its plan and no source. Signed out, the source is "none". */
export function readLogin({ subscriptionType, tokenSource = "none", apiKeySource = "none" }: AccountInfo) {
  const plan = !!subscriptionType, key = !plan && apiKeySource !== "none";
  return { plan: plan || (!key && tokenSource !== "none"), key };
}

/** The limits this plan has; the others come back empty. */
export function readLimits(found: SDKControlGetUsageResponse["rate_limits"]): Limit[] {
  const { five_hour, seven_day, seven_day_opus, seven_day_sonnet, model_scoped } = found ?? {};
  const all = [["5-hour limit", five_hour], ["Weekly limit", seven_day], ["Weekly limit for Opus", seven_day_opus], ["Weekly limit for Sonnet", seven_day_sonnet], ...(model_scoped ?? []).map((m) => [`Weekly limit for ${m.display_name}`, m] as const)] as const;
  return all.flatMap(([name, w]) => (typeof w?.utilization === "number" ? [{ account: "plan", name, used: w.utilization, resetsAt: w.resets_at ? Date.parse(w.resets_at) : undefined }] : []));
}

export const provider: Provider = {
  async look() {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } });
    try {
      const { plan, key } = readLogin(await asking.accountInfo());
      const models = !key && !plan ? [] : (await asking.supportedModels()).filter((m) => m.value !== "default") // the same model as one of the others
        .map((m) => ({ id: m.value, name: m.displayName, thinking: m.supportedEffortLevels ?? [] }));
      return [
        ...(PACKAGED ? [] : [{ id: "plan", provider: "Anthropic", way: "Claude plan", connected: plan, models: plan ? models : [] }]), // see home.ts
        { id: "console", provider: "Anthropic", way: "Anthropic Console (pay per use)", connected: key, models: key ? models : [] },
      ];
    } finally { asking.close(); }
  },
  async limits() {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } });
    // shortcut: the SDK calls this one experimental, so an update may rename it; use the final name once there is one
    try { return readLimits((await asking.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })).rate_limits); } finally { asking.close(); }
  },
  async signIn(account, { signal, show, ask }) {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } }) as Login, over = new AbortController();
    signal.addEventListener("abort", () => asking.close());
    try {
      const { automaticUrl, manualUrl } = await asking.claudeAuthenticate(account === "plan");
      show("Approve in the browser, then come back here.", [{ url: automaticUrl, label: "Sign in" }]);
      show("Is this page open on another device than Seraphim runs on? Then use this link and paste the code it gives you.", [{ url: manualUrl, label: "Get a code" }]);
      const pasted = ask({ fields: [{ label: "Code" }] }, over.signal).then(([text]) => {
        const [code, state = new URL(manualUrl).searchParams.get("state") ?? ""] = text.split("#");
        return asking.claudeOAuthCallback(code, state);
      });
      await Promise.race([asking.claudeOAuthWaitForCompletion(), pasted]);
    } finally { over.abort(); asking.close(); }
  },
  async signOut() {
    const program = createRequire(import.meta.url).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
    await promisify(execFile)(program, ["auth", "logout"], { cwd: DATA_DIR, env: claudeEnv });
  },
  open(setup) {
    const options = optionsFor(setup), closed = new AbortController();
    let session = setup.session, size = 0, tidying: Promise<void> | undefined;
    let total = session ? undefined : 0; // the SDK counts the cost of a session on and on, and nobody knows how far it was before a restart

    /** One request, and all that the SDK says on the way. */
    async function* run(prompt: string, model: string, effort: EffortLevel | undefined, stop: AbortSignal, more: Options = {}) {
      const abortController = new AbortController();
      let program: ChildProcessByStdio<Writable, Readable, null> | undefined;
      stop.addEventListener("abort", () => { program?.kill("SIGINT"); abortController.abort(); }); // like Ctrl+C: by itself the SDK lets it write on for two more seconds
      for await (const m of query({ prompt, options: { ...options, model, effort, resume: session, persistSession: !!setup.onSession, includePartialMessages: true, abortController, ...more,
        spawnClaudeCodeProcess: ({ command, args, cwd, env }) => (program = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "ignore"] })) } })) {
        if (m.type === "system" && m.subtype === "compact_boundary") setup.onCompact?.();
        yield m;
        if (m.type === "result" && m.is_error) throw new Error(m.subtype === "success" ? m.result.replace("Please run /login", "connect it in Settings") : m.errors.join("\n").replace(/^No conversation found.*/s, "This conversation is too old to go on. Start a new one.") || m.subtype); // it clears away what was not used for a month
      }
    }
    /** What was added to the cost of the session. */
    const costOf = (now: number) => { const cost = total === undefined ? undefined : Math.max(0, now - total); total = Math.max(total ?? 0, now); return cost; };
    /** Right after an answer, when reading it all once more is cheap. Were it to fail, the session just stays as long as it is. */
    async function tidy(model: string, effort: EffortLevel | undefined) {
      try { for await (const m of run(`/compact ${setup.tidy!.keep()}`, model, effort, closed.signal, { verbatimPrompts: false })) if (m.type === "result") costOf(m.total_cost_usd); }
      catch (e) { if (!closed.signal.aborted) console.error(`A chat could not be shortened: ${(e as Error).message}`); }
    }
    return {
      async send(prompt, model, thinking, onText, stop) {
        await Promise.race([tidying, new Promise<void>((done) => stop.addEventListener("abort", () => done()))]);
        if (stop.aborted) return;
        const effort = (thinking || undefined) as EffortLevel | undefined;
        let starts = false;
        for await (const m of run(prompt, model, effort, stop)) {
          if (m.type === "stream_event") {
            if (session !== m.session_id) setup.onSession?.(session = m.session_id); // only now: a session the model never answered cannot be resumed
            if (m.event.type === "content_block_start") starts = true;
            if (m.event.type === "content_block_delta" && m.event.delta.type === "text_delta") { onText(m.event.delta.text, starts); starts = false; }
          }
          if (setup.tools === "coding" && (m.type === "assistant" || m.type === "user") && Array.isArray(m.message.content)) for (const block of m.message.content) {
            if (block.type === "tool_use") setup.onStep(`$ ${stepOf(block.name, block.input)}`, block.id);
            if (block.type === "tool_result") setup.onStep(textOf(block.content), block.tool_use_id);
          }
          if (m.type === "assistant") size = tokensOf(m.message.usage);
          if (m.type === "result") setup.onUse?.({ tokens: tokensOf(m.usage), cost: costOf(m.total_cost_usd) });
        }
        if (setup.tidy && size > setup.tidy.over && !stop.aborted) tidying = tidy(model, effort);
      },
      close() { closed.abort(); },
    };
  },
};

type Counted = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
const tokensOf = (u: Counted) => u.input_tokens + u.output_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);

/** A command as it is, or a tool of the app with its values. */
const stepOf = (name: string, input: unknown) => (name === "Bash" ? (input as { command?: string }).command : `${name.replace(`mcp__${APP.id}__`, "")} ${JSON.stringify(input)}`);

const textOf = (content: unknown) => (Array.isArray(content) ? content.map((c) => c.text ?? "").join("\n") : String(content ?? ""));

/** Opens a session without saying anything, to ask it questions that cost nothing. */
async function* silence(): AsyncGenerator<never> { await new Promise(() => {}); }
