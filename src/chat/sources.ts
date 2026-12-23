import { Refused } from "../errors.js";
import { claude } from "./claude.js";
import { pi } from "./pi.js";
import type { Source, Sources } from "./types.js";

/** Add a source here and it shows up in Settings. */
export const sources: Record<string, Source> = { claude, pi };

/** What Settings offers. One source that fails leaves the others usable. */
export const listSources = async (): Promise<Sources> => Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([id, { name, models }]) =>
  [id, { name, ...(await models().then((models) => ({ models }), (e: Error) => ({ models: [], error: e.message }))) }])));

/** Throws unless this source really has this model with this thinking level. */
export async function checkChoice(source: unknown, model: unknown, thinking: unknown) {
  if (typeof source !== "string" || !Object.hasOwn(sources, source)) throw new Refused("Unknown source");
  const found = (await sources[source].models()).find((m) => m.id === model);
  if (!found) throw new Refused(`${sources[source].name} does not have that model`);
  if (found.thinking.length ? !found.thinking.includes(thinking as string) : thinking !== "") throw new Refused("That model does not have that thinking level");
}
