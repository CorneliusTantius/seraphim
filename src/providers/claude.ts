import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { type EffortLevel, type Options, type Query, query } from "@anthropic-ai/claude-agent-sdk";
import { DATA_DIR } from "../core/paths.js";
import { claudeEnv } from "./homes.js";
import type { Provider } from "./types.js";

/** Plain chat: no tools, and none of the settings, hooks or connectors of Claude Code on this computer. */
const plain: Options = { cwd: DATA_DIR, env: claudeEnv, tools: [], settingSources: [], strictMcpConfig: true };

/** shortcut: the SDK has these but leaves them out of its types, so an update may change them; use the documented way once there is one. */
type Login = Query & {
  claudeAuthenticate: (withPlan: boolean) => Promise<{ automaticUrl: string; manualUrl: string }>;
  claudeOAuthCallback: (code: string, state: string) => Promise<unknown>;
  claudeOAuthWaitForCompletion: () => Promise<unknown>;
};

export const claude: Provider = {
  name: "Claude",
  async look() {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } });
    try {
      const { tokenSource, apiKeySource } = await asking.accountInfo();
      const key = !!apiKeySource && apiKeySource !== "none", plan = !key && !!tokenSource && tokenSource !== "none";
      const accounts = [{ id: "plan", name: "Claude plan", group: "Account", signedIn: plan }, { id: "console", name: "Anthropic Console (pay per use)", group: "Account", signedIn: key }];
      if (!key && !plan) return { models: [], accounts }; // it lists models even when nobody is signed in
      const models = (await asking.supportedModels()).filter((m) => m.value !== "default") // the same model as one of the others
        .map((m) => ({ id: m.value, name: m.displayName, thinking: m.supportedEffortLevels ?? [] }));
      return { models, accounts };
    } finally { asking.close(); }
  },
  async signIn(account, { signal, show, ask }) {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } }) as Login, over = new AbortController();
    signal.addEventListener("abort", () => asking.close());
    try {
      const { automaticUrl, manualUrl } = await asking.claudeAuthenticate(account === "plan");
      show("Approve in the browser, then come back here.", [{ url: automaticUrl, label: "Sign in" }]);
      show("Is this page open on another device than Seraphim runs on? Then use this link and paste the code it gives you.", [{ url: manualUrl, label: "Get a code" }]);
      const pasted = ask({ message: "Code" }, over.signal).then((text) => {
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
  open() {
    let session: string | undefined;
    return {
      async send(prompt, model, thinking, onText, stop) {
        const abortController = new AbortController();
        stop.addEventListener("abort", () => abortController.abort());
        const effort = (thinking || undefined) as EffortLevel | undefined;
        for await (const m of query({ prompt, options: { ...plain, model, effort, resume: session, includePartialMessages: true, abortController } })) {
          if (m.type === "stream_event") {
            session = m.session_id; // only now: a session the model never answered cannot be resumed
            if (m.event.type === "content_block_delta" && m.event.delta.type === "text_delta") onText(m.event.delta.text);
          }
          if (m.type === "result" && m.is_error) throw new Error(m.subtype === "success" ? m.result.replace("Please run /login", "sign in from Settings") : m.errors.join("\n") || m.subtype);
        }
      },
      close() {},
    };
  },
};

/** Opens a session without saying anything, to ask it questions that cost nothing. */
async function* silence(): AsyncGenerator<never> { await new Promise(() => {}); }
