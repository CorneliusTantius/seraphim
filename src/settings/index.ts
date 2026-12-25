import { Refused } from "../core/errors.ts";
import { readJson, saveJson } from "../core/json.ts";
import { checkChoice } from "../access/providers/index.ts";
import { isWorkspace } from "../access/workspaces/index.ts";
import { type Choice, CREW, type Helper, LEVELS, type Models, type Settings } from "./types.ts";

const FILE = "settings.json";

export const readSettings = (): Settings => ({ model: "", thinking: "", tasks: 5, ...readJson<Partial<Settings>>(FILE, {}) });

/** What counts in a workspace: its own picks, and the main ones for the rest. */
export function modelsFor(workspace: string): Models {
  const { tasks: _, own, ...main } = readSettings(), { default: usual, ...rest } = own?.[workspace] ?? {};
  return { ...main, ...usual, ...rest };
}
/** The model of one of the crew: what the person set, or the one of the work it looks at, so that nothing goes to another provider by itself. */
export const crewModel = (helper: Helper, workspace: string, work: Choice): Choice => modelsFor(workspace)[helper] ?? work;

/** Changes how many tasks run at once, or the model for `what` with its thinking level: the main one, or that of a `workspace`. An empty model takes it away, except for the main default. */
export async function saveSettings({ workspace, what = "default", model, thinking, tasks }: Record<string, unknown>): Promise<Settings> {
  const one = [...LEVELS, ...CREW].find((l) => l === what);
  if (what !== "default" && !one) throw new Refused("Unknown setting");
  if (workspace !== undefined && !(typeof workspace === "string" && isWorkspace(workspace))) throw new Refused("That workspace is not in the list anymore");
  const picked = model === "" && (one || workspace) ? undefined : { model, thinking } as Settings;
  if (tasks === undefined && picked) await checkChoice(model, thinking);
  const settings = readSettings(); // only now, or it could undo what was saved meanwhile
  if (tasks !== undefined) { if (!Number.isInteger(tasks) || (tasks as number) < 1 || (tasks as number) > 10) throw new Refused("Between 1 and 10 tasks can run at once"); settings.tasks = tasks as number; }
  else if (workspace) settings.own = { ...settings.own, [workspace as string]: { ...settings.own?.[workspace as string], [one ?? "default"]: picked } };
  else Object.assign(settings, one ? { [one]: picked } : picked);
  saveJson(FILE, settings);
  return settings;
}
