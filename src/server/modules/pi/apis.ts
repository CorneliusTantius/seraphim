import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { readJson, saveJson } from "../../core/json.ts";
import type { Talk } from "../../core/providers/types.ts";

/** A custom API: any address that speaks the OpenAI format. `models` is what it listed when it was added. */
type Api = { name: string; url: string; key: string; models: string[] };
const FILE = "apis.json";
export const readApis = () => readJson<Api[]>(FILE, []);
export const removeApi = (name: string) => saveJson(FILE, readApis().filter((a) => a.name !== name));

/** Asks until it works or the person cancels. The same name again replaces the old one. shortcut: that is also how new models get in; add a refresh once that is a bother. */
export async function addApi({ signal, ask }: Talk, taken: (name: string) => boolean) {
  for (let name = "", url = "", key = "", error: string | undefined; ; ) {
    [name, url, key] = await ask({ error, fields: [
      { label: "Name", value: name, placeholder: "My gateway" },
      { label: "Address", value: url, placeholder: "https://api.example.com/v1" },
      { label: "Key (leave empty if it needs none)", secret: true, optional: true },
    ] });
    try {
      if (name.length > 40 || name.includes("/")) throw new Error("The name must be at most 40 characters, without /");
      if (taken(name)) throw new Error("There is already a provider with that name");
      if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw new Error("The address must start with http:// or https://");
      const found = await findModels(url.replace(/\/+$/, ""), key, signal);
      return saveJson(FILE, [...readApis().filter((a) => a.name !== name), { name, key, ...found }]);
    } catch (e) {
      if (signal.aborted) throw e;
      error = (e as Error).message;
    }
  }
}

/** People paste the address with or without /v1, so both are tried. */
async function findModels(address: string, key: string, signal: AbortSignal) {
  for (const url of [address, `${address}/v1`]) {
    const answer = await fetch(`${url}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) })
      .catch(() => { throw new Error("That address does not answer"); });
    if (answer.status === 401 || answer.status === 403) throw new Error(key ? "That key was not accepted" : "This API needs a key");
    const list = (await answer.json().catch(() => undefined))?.data;
    const models = Array.isArray(list) ? list.map((m) => m?.id).filter((id) => typeof id === "string") : [];
    if (answer.ok && models.length) return { url, models };
  }
  throw new Error("No models found there. It must be an API in the OpenAI format.");
}

/** Makes pi know exactly the APIs saved now. A model pi knows from elsewhere brings its limits and thinking along; others get pi's usual limits and no thinking. */
export function useApis(pi: ModelRuntime) {
  const apis = readApis(), ours = pi.getRegisteredProviderIds();
  const known = new Map(pi.getModels().filter((m) => !ours.includes(m.provider)).map((m) => [m.id, m]));
  for (const id of ours) if (!apis.some((a) => a.name === id)) pi.unregisterProvider(id);
  for (const { name, url, key, models } of apis) pi.registerProvider(name, {
    name, baseUrl: url, api: "openai-completions", apiKey: literal(key || "none"),
    models: models.map((id) => {
      const { reasoning = false, input = ["text" as const], contextWindow = 128_000, maxTokens = 16_384 } = known.get(id.slice(id.lastIndexOf("/") + 1)) ?? {};
      return { id, name: id, reasoning, input, contextWindow, maxTokens, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
    }),
  });
}

/** pi would run a key that starts with ! as a command, and read $ as a variable. */
export const literal = (key: string) => key.replaceAll("$", () => "$$").replace(/^!/, () => "$!");
