import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { APP } from "./app.js";

/** Everything the app saves lives here, never in the repo. */
export const DATA_DIR = join(homedir(), `.${APP.id}`);
mkdirSync(DATA_DIR, { recursive: true });
