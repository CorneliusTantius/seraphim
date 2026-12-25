const LOST = "The server is not reachable";

/** Calls our own server. Throws the server's message, ready to show. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { signal: AbortSignal.timeout(30_000), ...(body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) })
    .catch(() => { throw new Error(LOST); });
  const data = await r.json().catch(() => { throw new Error(LOST); }); // whatever stands in between answers with a page of its own
  if (!r.ok) throw new Error(data.error);
  return data;
}
