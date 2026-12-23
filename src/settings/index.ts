import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APP } from "../core/app.js";
import { checkChoice } from "../providers/index.js";
import { Refused } from "../core/errors.js";
import { DATA_DIR } from "../core/paths.js";
import type { Settings } from "./types.js";

const file = join(DATA_DIR, "settings.json");

/** A damaged file throws instead of quietly starting over. */
const saved = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

export const readSettings = (): Settings => {
  const { title = APP.name, provider = "claude", model = "", thinking = "" } = saved();
  return { title, provider, model, thinking };
};

/** Takes only what changed and leaves the rest as it is saved. */
export async function saveSettings({ title, provider, model, thinking }: Record<string, unknown>): Promise<Settings> {
  const choice = provider !== undefined || model !== undefined || thinking !== undefined;
  if (choice) await checkChoice(provider, model, thinking); // the three only make sense together
  const settings = readSettings();
  if (choice) Object.assign(settings, { provider, model, thinking });
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim() || title.length > 40) throw new Refused("The title must be 1 to 40 characters");
    settings.title = title.trim();
  }
  writeFileSync(`${file}.tmp`, JSON.stringify(settings, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file); // a crash halfway leaves the old file whole
  return settings;
}
