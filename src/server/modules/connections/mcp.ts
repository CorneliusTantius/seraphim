import { type CallToolResult, limitMcpContent, McpAuthRequiredError, McpClient, StreamableHttpTransport, toMcpModelContent } from "@earendil-works/pi-mcp";
import { completeMcpSignIn, createMcpAuthProvider, listenForLoopbackSignIn, McpOAuthAuthorizationRequiredError, type McpOAuthStateStore, type OAuthChallenge, startMcpSignIn, waitForLoopbackSignIn } from "@earendil-works/pi-mcp/oauth";
import { APP } from "../../core/app.ts";
import type { Talk } from "../../core/providers/types.ts";

/** One MCP server and how to get in. `refused` is set once it turned us away: it wants a login or key, or another one. `challenge` is what it said about that. */
export type Reach = { url: string; key?: string; store: McpOAuthStateStore; refused?: boolean; challenge?: OAuthChallenge };

const locks = new Map<string, Promise<unknown>>();
/** Renewing a login makes the old one useless, so two tasks must not do it at the same time. */
const locked = ({ url, store }: Reach) => ({ ...store, withRefreshLock<T>(work: () => Promise<T>) {
  const next = (locks.get(url) ?? Promise.resolve()).then(work, work);
  locks.set(url, next.catch(() => {}));
  return next;
} });

/** Connects, does one thing and hangs up. shortcut: servers over the internet only, and a new connection for each call; add local programs and keep connections open once either is missed. */
export async function reach<T>(to: Reach, use: (client: McpClient) => Promise<T>, stop?: AbortSignal) {
  const client = new McpClient({ name: APP.id, version: "1.0.0", connectTimeoutMs: 20_000, requestTimeoutMs: 120_000 });
  const close = () => void client.close().catch(() => {});
  stop?.addEventListener("abort", close);
  try {
    await client.connect(new StreamableHttpTransport({
      url: to.url, openGetStream: false,
      ...(to.key ? { headers: { authorization: `Bearer ${to.key}` } } : { authProvider: createMcpAuthProvider({ serverUrl: to.url, store: locked(to), clientName: APP.name, settings: () => ({}), onChallenge: (challenge) => { to.challenge = challenge; } }) }),
    }));
    return await use(client);
  } catch (e) {
    if (to.key && e instanceof McpAuthRequiredError) { to.refused = true; throw new Error("That key was not accepted"); }
    if (e instanceof McpOAuthAuthorizationRequiredError) to.refused = true;
    throw e;
  } finally { stop?.removeEventListener("abort", close); close(); }
}

/** The person approves in the browser. That comes back by itself on this computer, and by pasting from another one. */
export async function signIn(to: Reach, talk: Talk) {
  const about = { serverUrl: to.url, store: locked(to), settings: {}, clientName: APP.name, signal: talk.signal, challenge: to.challenge };
  const { callback, redirectUrl } = await listenForLoopbackSignIn(about);
  try {
    const authorization = await startMcpSignIn({ ...about, redirectUrl }).catch((e: Error) => { throw /dynamic client registration/.test(e.message) ? new Error("This service only lets apps it knows sign in. Make a key there, if it has them, and give that.") : e; });
    if (authorization.kind === "authorized") return;
    talk.show("Approve in the browser, then come back here.", [{ url: authorization.authorizationUrl, label: "Sign in" }]);
    talk.show(`Is this page open on another device than ${APP.name} runs on? Then you end up on a page that does not load. Copy its whole address and paste it here.`);
    const response = await waitForLoopbackSignIn({ callback, authorization, signal: talk.signal, promptForRedirectUrl: async (until) => (await talk.ask({ fields: [{ label: "Address", placeholder: "http://127.0.0.1…" }] }, until))[0] });
    await completeMcpSignIn({ ...about, redirectUrl, authorization, response });
  } finally { await callback.close(); }
}

/** What came back, as text and not too long. shortcut: pictures are left out; pass them on once a task needs to see one. */
export async function textOf(name: string, result: CallToolResult) {
  const { content } = await limitMcpContent(await toMcpModelContent(name, result));
  const text = content.map((c) => (c.type === "text" ? c.text : "[a picture, which cannot be shown here]")).join("\n");
  if (result.isError) throw new Error(text || "It failed without saying why");
  return text || "Done. It returned nothing.";
}
