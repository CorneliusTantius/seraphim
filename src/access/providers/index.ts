import { Refused } from "../../core/errors.ts";
import { claude } from "./claude.ts";
import { pi } from "./pi.ts";
import type { Account, Limit, Provider } from "./types.ts";

/** Add a provider here and its accounts show up in Settings. */
export const providers: Record<string, Provider> = { claude, pi };

/** Outside this folder every id starts with the key above, as in "pi/openai/oauth". */
export function split(id: unknown) {
  const [, key = "", own = ""] = /^([^/]+)\/(.+)$/.exec(String(id)) ?? [];
  if (!Object.hasOwn(providers, key)) throw new Refused("Unknown account or model");
  return { key, provider: providers[key], id: own };
}

const look = async (key: string): Promise<Account[]> =>
  (await providers[key].look()).map((a) => ({ ...a, id: `${key}/${a.id}`, models: a.models.map((m) => ({ ...m, id: `${key}/${m.id}` })) }));

/** Every account there is, connected or not. One provider that fails leaves the others usable. */
export async function listAccounts() {
  const looks = await Promise.allSettled(Object.keys(providers).map(look));
  return { accounts: looks.flatMap((l) => (l.status === "fulfilled" ? l.value : [])), errors: looks.flatMap((l) => (l.status === "rejected" ? [String(l.reason?.message ?? l.reason)] : [])) };
}

/** How far the plans are used up. Asking costs nothing. */
export const listLimits = async (): Promise<Limit[]> =>
  (await Promise.all(Object.entries(providers).map(async ([key, p]) => ((await p.limits?.()) ?? []).map((l) => ({ ...l, account: `${key}/${l.account}` }))))).flat();

export async function findAccount(id: unknown) {
  const found = (await look(split(id).key)).find((a) => a.id === id);
  if (!found) throw new Refused("Unknown account or model");
  return found;
}

/** Throws unless a connected account really has this model with this thinking level. */
export async function checkChoice(model: unknown, thinking: unknown) {
  const found = (await look(split(model).key)).flatMap((a) => a.models).find((m) => m.id === model);
  if (!found) throw new Refused("No connected account has that model");
  if (found.thinking.length ? !found.thinking.includes(thinking as string) : thinking !== "") throw new Refused("That model does not have that thinking level");
}
