import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP } from "./app.ts";

/** The app's own source code. */
export const SOURCE = fileURLToPath(new URL("../../", import.meta.url));

/** Everything the app saves lives here, never in the repo. */
export const DATA_DIR = join(homedir(), `.${APP.id}`);
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
