import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP } from "./app.ts";

/** The folder with the app's own code, and whether that is a copy installed with npm: only there it is JavaScript. */
export const SOURCE = fileURLToPath(new URL("../../../", import.meta.url)), PACKAGED = import.meta.url.endsWith(".js");
/** How the person starts the app. */
export const START = PACKAGED ? "seraphim-ai" : "npm start";

/** Everything the app saves lives here, never in the repo. */
export const DATA_DIR = join(homedir(), `.${APP.id}`);
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
