import { useState } from "preact/hooks";
import type { Synced } from "../../../server/modules/sync/types";
import { api } from "../../core/api";
import { usePolling } from "../../core/usePolling";

/** Everything Seraphim knows, encrypted on the person's GitHub, and back from there. */
export function Sync() {
  const { data, error, reload } = usePolling<Synced>("/api/sync", (s) => (s?.busy ? 1000 : 30_000));
  const [failed, setFailed] = useState(""), [key, setKey] = useState("");
  const call = (path: string, body: object) => { setFailed(""); return api(path, body).then(reload, (e: Error) => setFailed(e.message)); };
  const fetchIt = (e: Event) => { e.preventDefault(); void call("/api/sync/fetch", { key }).then(() => setKey("")); };
  if (data?.ready) return <><h3>Almost there</h3><p role="status">Your copy is here. Restart Seraphim to use it: press R in its menu. What was here before stays in a folder next to it.</p></>;
  return (
    <>
      <header class="row"><h3>Sync to GitHub</h3><button type="button" class="button primary" disabled={!data || data.busy} onClick={() => void call("/api/sync", {})}>{data?.busy ? "Working…" : "Sync now"}</button></header>
      <p class="dim">Keeps an encrypted copy of everything in your private repo seraphim-dotfiles: chats, tasks, memory, skills, agents, settings, logins and keys. Your project folders are not in it.</p>
      {[failed || data?.error, error].filter(Boolean).map((e) => <p key={e} class="danger" role="alert">{e}</p>)}
      {data?.other && <div class="ways"><button type="button" class="button" onClick={() => void call("/api/sync", { over: true })}>Replace it with what is here</button></div>}
      {data?.at && <p role="status">Last synced {new Date(data.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}. <a href={data.url} target="_blank" rel="noreferrer">Open the repo</a></p>}
      {data?.at && <p class="dim">Only its key opens the copy. See it on this computer with <code>cat ~/.seraphim/sync.key</code> and keep it in your password manager: if this computer is lost, nothing else opens it.</p>}
      <section class="add" aria-label="Set up this computer">
        <header><h3>Set up this computer</h3></header>
        <p class="dim">Fetches the copy from your other computer and uses it in place of what is here.</p>
        <form onSubmit={fetchIt}>
          <label class="field">Key<input type="password" required autocomplete="off" value={key} onInput={(e) => setKey(e.currentTarget.value)} /></label>
          <button class="button" disabled={!data || data.busy}>Fetch my copy</button>
        </form>
      </section>
    </>
  );
}
