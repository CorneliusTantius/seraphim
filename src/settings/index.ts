import { Refused } from "../core/errors.ts";
import { readJson, saveJson } from "../core/json.ts";
import { checkChoice } from "../providers/index.ts";
import { type Choice, LEVELS, type Settings } from "./types.ts";

const FILE = "settings.json";

export const readSettings = (): Settings => ({ model: "", thinking: "", tasks: 5, ...readJson<Partial<Settings>>(FILE, {}) });

/** What steps in for `model`, if the person picked something and it is not the one that just failed. */
export const fallbackFor = (model: string): Choice | undefined => { const { fallback } = readSettings(); return fallback?.model === model ? undefined : fallback; };

/** Changes how many tasks run at once, or a model with its thinking level: the default one, or the one for `what`, which an empty model takes away. */
export async function saveSettings({ what, model, thinking, tasks }: Record<string, unknown>): Promise<Settings> {
  if (what !== undefined && what !== "fallback" && !LEVELS.some((l) => l === what)) throw new Refused("Unknown setting");
  if (tasks !== undefined) { if (!Number.isInteger(tasks) || (tasks as number) < 1 || (tasks as number) > 10) throw new Refused("Between 1 and 10 tasks can run at once"); }
  else if (!what || model !== "") await checkChoice(model, thinking);
  const change = tasks !== undefined ? { tasks } : !what ? { model, thinking } : { [what as string]: model === "" ? undefined : { model, thinking } };
  const settings = { ...readSettings(), ...change } as Settings;
  saveJson(FILE, settings);
  return settings;
}
