import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APP } from "../app.js";
import { Refused } from "../errors.js";
import { DATA_DIR } from "../paths.js";
import type { Settings } from "./types.js";

const file = join(DATA_DIR, "settings.json");

/** Everything in the file. A damaged file throws instead of quietly starting over. */
const saved = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

/** Only what the page may see. If a key or password is ever saved here, never add it to this. */
export const readSettings = (): Settings => ({ title: saved().title ?? APP.name });

/** Takes only what changed and leaves the rest as it is saved. */
export function saveSettings({ title }: Record<string, unknown>): Settings {
  const settings = readSettings();
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim() || title.length > 40) throw new Refused("The title must be 1 to 40 characters");
    settings.title = title.trim();
  }
  writeFileSync(`${file}.tmp`, JSON.stringify({ ...saved(), ...settings }, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file); // a crash halfway leaves the old file whole
  return settings;
}
