import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { type AgentSession, createAgentSessionFromServices, createAgentSessionServices, SessionManager } from "@earendil-works/pi-coding-agent";
import { DATA_DIR } from "../paths.js";
import type { Source } from "./types.js";

/** Pi with the user's own logins and provider add-ons from ~/.pi/agent. Skills, prompts and project files stay out. */
const load = () => createAgentSessionServices({ cwd: DATA_DIR, resourceLoaderOptions: { noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true } });

/** Every provider pi is signed in to. */
export const pi: Source = {
  name: "Pi",
  async models() {
    const { modelRuntime } = await load();
    try {
      return (await modelRuntime.getAvailable()).map((m) => ({ id: `${m.provider}/${m.id}`, name: `${m.provider}: ${m.name}`, thinking: getSupportedThinkingLevels(m) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } finally { await modelRuntime.dispose(); }
  },
  open() {
    let session: AgentSession | undefined, closed = false;
    return {
      async send(text, id, thinking, onText, stop) {
        if (!session) {
          const made = (await createAgentSessionFromServices({ services: await load(), sessionManager: SessionManager.inMemory(DATA_DIR), noTools: "all" })).session;
          await made.bindExtensions({});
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
