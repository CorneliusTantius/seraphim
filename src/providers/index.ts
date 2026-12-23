import { Refused } from "../core/errors.js";
import { claude } from "./claude.js";
import { pi } from "./pi.js";
import type { Provider, Providers } from "./types.js";

/** Add a provider here and it shows up in Settings. */
export const providers: Record<string, Provider> = { claude, pi };

/** What Settings offers. One provider that fails leaves the others usable. */
export const listProviders = async (): Promise<Providers> => Object.fromEntries(await Promise.all(Object.entries(providers).map(async ([id, provider]) =>
  [id, { name: provider.name, ...(await provider.look().catch((e: Error) => ({ models: [], accounts: [], error: e.message }))) }])));

/** Throws unless this provider really has this model with this thinking level. */
export async function checkChoice(provider: unknown, model: unknown, thinking: unknown) {
  if (typeof provider !== "string" || !Object.hasOwn(providers, provider)) throw new Refused("Unknown provider");
  const found = (await providers[provider].look()).models.find((m) => m.id === model);
  if (!found) throw new Refused(`${providers[provider].name} does not have that model`);
  if (found.thinking.length ? !found.thinking.includes(thinking as string) : thinking !== "") throw new Refused("That model does not have that thinking level");
}
