import { join } from "node:path";
import { DATA_DIR, PACKAGED } from "../../core/paths.ts";

/** Anthropic does not let an app that others install offer the login of a Claude plan, so there one is neither offered nor picked up from another copy. */
const claude = PACKAGED ? "claude-console" : "claude";

/** Its login, settings and sessions are in a folder of ours, apart from any Claude Code installed for the user. It only takes that this way. Settings left in the user's shell are dropped, so nothing outside the folder changes how it runs. */
export const claudeEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/.test(k))), CLAUDE_CONFIG_DIR: join(DATA_DIR, claude) };
