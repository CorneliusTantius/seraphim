import { type EffortLevel, type Options, query } from "@anthropic-ai/claude-agent-sdk";
import { DATA_DIR } from "../paths.js";
import type { Source } from "./types.js";

/** Plain chat: no tools, and none of the settings, hooks or connectors of Claude Code on this computer. */
const plain: Options = { cwd: DATA_DIR, tools: [], settingSources: [], strictMcpConfig: true };

/** Uses the Claude Code login of this computer, or ANTHROPIC_API_KEY. */
export const claude: Source = {
  name: "Claude",
  async models() {
    const asking = query({ prompt: silence(), options: { ...plain, persistSession: false } });
    try {
      return (await asking.supportedModels()).filter((m) => m.value !== "default") // the same model as one of the others
        .map((m) => ({ id: m.value, name: m.displayName, thinking: m.supportedEffortLevels ?? [] }));
    } finally { asking.close(); }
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
          if (m.type === "result" && m.is_error) throw new Error(m.subtype === "success" ? m.result : m.errors.join("\n") || m.subtype);
        }
      },
      close() {},
    };
  },
};

/** Opens a session without saying anything, to ask it questions that cost nothing. */
async function* silence(): AsyncGenerator<never> { await new Promise(() => {}); }
