/** Calls our own server. Throws the server's message, ready to show. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("The server is not reachable"); });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
