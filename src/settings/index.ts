import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APP } from "../app.js";
import { checkChoice } from "../chat/sources.js";
import { Refused } from "../errors.js";
import { DATA_DIR } from "../paths.js";
import type { Settings } from "./types.js";

const file = join(DATA_DIR, "settings.json");

/** Everything in the file. A damaged file throws instead of quietly starting over. */
const saved = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

/** Only what the page may see. If a key or password is ever saved here, never add it to this. */
export const readSettings = (): Settings => {
  const { title = APP.name, source = "claude", model = "", thinking = "" } = saved();
  return { title, source, model, thinking };
};

/** Takes only what changed and leaves the rest as it is saved. */
export async function saveSettings({ title, source, model, thinking }: Record<string, unknown>): Promise<Settings> {
  const choice = source !== undefined || model !== undefined || thinking !== undefined;
  if (choice) await checkChoice(source, model, thinking); // the three only make sense together
  const settings = readSettings();
  if (choice) Object.assign(settings, { source, model, thinking });
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim() || title.length > 40) throw new Refused("The title must be 1 to 40 characters");
    settings.title = title.trim();
  }
  writeFileSync(`${file}.tmp`, JSON.stringify({ ...saved(), ...settings }, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file); // a crash halfway leaves the old file whole
  return settings;
}
