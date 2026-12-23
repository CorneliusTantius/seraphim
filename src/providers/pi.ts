import { type AuthType, getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { type AgentSession, createAgentSessionFromServices, createAgentSessionServices, SessionManager } from "@earendil-works/pi-coding-agent";
import { APP } from "../core/app.js";
import { DATA_DIR } from "../core/paths.js";
import { PI_DIR } from "./homes.js";
import type { Provider } from "./types.js";

/** Only pi's providers and its loop. Its add-ons, skills, prompts, themes and project files stay out. */
const load = () => createAgentSessionServices({ cwd: DATA_DIR, agentDir: PI_DIR, resourceLoaderOptions: { noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true } });

/** Every provider pi is signed in to. */
export const pi: Provider = {
  name: "Pi",
  async look() {
    const { modelRuntime } = await load();
    try {
      const saved = await modelRuntime.listCredentials(), signedIn = (id: string, type: string) => saved.some((c) => c.providerId === id && c.type === type);
      const accounts = modelRuntime.getProviders().flatMap(({ id, name, auth: { oauth, apiKey } }) => [
        ...(oauth && id !== "anthropic" ? [{ id: `${id}/oauth`, name: oauth.name, group: "Account", signedIn: signedIn(id, "oauth") }] : []), // a Claude plan belongs to the Claude provider
        ...(apiKey?.login ? [{ id: `${id}/api_key`, name: `${name} API key`, group: "API key", signedIn: signedIn(id, "api_key") }] : []),
      ]).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
      const models = (await modelRuntime.getAvailable()).map((m) => ({ id: `${m.provider}/${m.id}`, name: `${m.provider}: ${m.name}`, thinking: getSupportedThinkingLevels(m) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return { models, accounts };
    } finally { await modelRuntime.dispose(); }
  },
  async signIn(account, { signal, show, ask }) {
    const { modelRuntime, settingsManager } = await load(), [id, type] = account.split("/");
    try {
      await modelRuntime.login(id, type as AuthType, {
        signal,
        prompt: (p) => ask({ message: p.message, secret: p.type === "secret", placeholder: "placeholder" in p ? p.placeholder : undefined, options: p.type === "select" ? p.options.map((o) => ({ id: o.id, label: o.label })) : undefined }, p.signal),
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
    const { modelRuntime } = await load();
    try { await modelRuntime.logout(account.split("/")[0]); } finally { await modelRuntime.dispose(); }
  },
  open() {
    let session: AgentSession | undefined, closed = false;
    return {
      async send(text, id, thinking, onText, stop) {
        if (!session) {
          const made = (await createAgentSessionFromServices({ services: await load(), sessionManager: SessionManager.inMemory(DATA_DIR), noTools: "all" })).session;
          if (closed) return made.dispose();
          session = made;
        }
        const at = id.indexOf("/"), model = session.modelRuntime.getModel(id.slice(0, at), id.slice(at + 1)); // a model's own id may hold more slashes
        if (!model) throw new Error(`Pi no longer offers ${id}. Pick another model in Settings.`);
        await session.setModel(model); // for this chat only: pi keeps its own default
        session.setThinkingLevel(thinking as typeof session.thinkingLevel);
        if (stop.aborted) return;
        const abort = () => void session?.abort(), quiet = session.subscribe((e) => { if (e.type === "message_update" && e.assistantMessageEvent.type === "text_delta") onText(e.assistantMessageEvent.delta); });
        stop.addEventListener("abort", abort);
        try {
          await session.prompt(text, { expandPromptTemplates: false });
          const last = session.messages.at(-1);
          if (last?.role === "assistant" && last.stopReason === "error") throw new Error(last.errorMessage || "The model did not answer");
        } finally { quiet(); stop.removeEventListener("abort", abort); }
      },
      close() { closed = true; session?.dispose(); },
    };
  },
};
