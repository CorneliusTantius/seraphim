import { useState } from "preact/hooks";
import type { Workspace } from "../../../../src/access/workspaces/types";
import { Icon } from "../../components/icon/Icon";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import { Models, type ModelsProps } from "./Models";

const about = (w: Workspace) => w.missing ? "Not found" : w.isRepo ? "Git repository" : w.repos.length === 1 ? "1 repository" : `${w.repos.length} repositories`;

/** The folders tasks may work in. The main agent picks from these. */
export function Workspaces(models: ModelsProps) {
  const { data, error, reload } = usePolling<Workspace[]>("/api/workspaces", 30_000);
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState("");
  const form = adding || data?.length === 0;
  const call = async (path: string, body: unknown) => {
    setBusy(true); setFailed("");
    const ok = await api(path, body).then(() => true, (e: Error) => { setFailed(e.message); return false; });
    if (ok) await reload();
    setBusy(false);
    return ok;
  };
  const add = async (e: Event) => {
    e.preventDefault();
    if (await call("/api/workspaces", { path: new FormData(e.currentTarget as HTMLFormElement).get("path") })) setAdding(false);
  };
  return (
    <>
      <header class="row"><h3>Workspaces</h3>{!!data?.length && <button type="button" class="button" disabled={adding} onClick={() => setAdding(true)}><Icon name="plus" />Add workspace</button>}</header>
      <p class="dim">Folders where tasks may work, right on the files there. Each has its own chat, tasks and memory. Open one to give it models of its own.</p>
      {error && <p class="danger" role="alert">{error}</p>}
      {!data && !error && <div class="loading" role="status" aria-label="Loading workspaces"><i /></div>}
      {form && (
        <section class="add" aria-label="Add workspace">
          <header><h3>Add workspace</h3>{!!data?.length && <button type="button" class="button quiet" onClick={() => { setAdding(false); setFailed(""); }}>Cancel</button>}</header>
          <form onSubmit={add}>
            <label class="field">Folder: one repo, or a folder with several<input name="path" placeholder="~/projects" required autocomplete="off" autocapitalize="off" spellcheck={false} /></label>
            {failed && <p class="danger" role="alert">{failed}</p>}
            <button class="button primary" disabled={busy}>Add</button>
          </form>
        </section>
      )}
      {!form && failed && <p class="danger" role="alert">{failed}</p>}
      {!!data?.length && (
        <ul class="list">
          {data.map((w) => {
            const label = <span><b>{w.path.slice(w.path.lastIndexOf("/") + 1) || w.path}</b><small class={w.missing ? "danger" : "dim"}>{about(w)}</small><small class="dim">{w.path}</small></span>;
            return (
              <li key={w.path}>
                <details>
                  <summary><Icon name="open" />{label}</summary>
                  <Models {...models} workspace={w.path} />
                  {!!w.repos.length && <ul class="inside">{w.repos.map((r) => <li key={r}>{r}</li>)}</ul>}
                  <button type="button" class="button quiet" disabled={busy} onClick={() => call("/api/workspaces/remove", { path: w.path })}>Remove from the list</button>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
