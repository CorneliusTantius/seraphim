import { useState } from "preact/hooks";
import type { Profile } from "../../../../src/agents/profiles/types";
import { Icon } from "../../components/icon/Icon";
import { Markdown } from "../../components/markdown/Markdown";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import { used } from "./Kept";

/** How the agents of the open workspace work, and what was changed about it. */
export function Agents({ workspace }: { workspace: string }) {
  const { data, error, reload } = usePolling<Profile[]>(`/api/agents?workspace=${encodeURIComponent(workspace)}`, 5000);
  const [form, setForm] = useState<string>(), [busy, setBusy] = useState(false), [failed, setFailed] = useState(""); // the name of the one in the form, or "" for a new one
  const call = async (path: string, body: object) => {
    setBusy(true); setFailed("");
    if (await api(path, { workspace, ...body }).then(() => true, (e: Error) => { setFailed(e.message); return false; })) { setForm(undefined); await reload(); }
    setBusy(false);
  };
  const open = (name?: string) => { setFailed(""); setForm(name); }, problem = failed && <p class="danger" role="alert">{failed}</p>;
  const edit = (p?: Profile) => (
    <form class="edit" onSubmit={(e) => { e.preventDefault(); void call("/api/agents", { name: p?.name, fresh: !p, ...Object.fromEntries(new FormData(e.currentTarget)) }); }}>
      {!p && <label class="field">Name<input name="name" required maxLength={30} autocomplete="off" /></label>}
      <label class="field">Which work it is for<input name="about" required maxLength={200} defaultValue={p?.about} autocomplete="off" /></label>
      <label class="field">How it works<textarea name="text" required maxLength={6000} defaultValue={p?.text} /></label>
      {problem}
      <div class="ways"><button class="button primary" disabled={busy}>Save</button><button type="button" class="button quiet" onClick={() => open()}>Cancel</button></div>
    </form>
  );
  return (
    <>
      <header class="row"><h3>Agents{workspace && ` in ${workspace.slice(workspace.lastIndexOf("/") + 1)}`}</h3><button type="button" class="button" disabled={form === "" || !data} onClick={() => open("")}><Icon name="plus" />Add agent</button></header>
      <p class="dim">Seraphim gives each task to the one that fits. When the judge sees the same flaw in three tasks, the builder changes a line here. Every workspace has its own.</p>
      {form === undefined && problem}
      {error && <p class="danger" role="alert">{error}</p>}
      {!data && !error && <div class="loading" role="status" aria-label="Loading agents"><i /></div>}
      {form === "" && <section class="add" aria-label="Add agent"><h3>Add agent</h3>{edit()}</section>}
      {!!data && (
        <ul class="list agents">
          {data.map((p) => (
            <li key={p.name}>
              <details>
                <summary><Icon name="open" /><span><b>{p.name}</b><small class="dim">{p.about}</small>{!!p.scores.length && <small>{used(p.scores)}</small>}</span></summary>
                <div class="guide">
                  {form === p.name ? edit(p) : (
                    <>
                      {p.last?.why && <div class="last"><p><b>{p.last.undone ? "Taken back" : "Changed"} {new Date(p.last.at).toLocaleDateString()}</b>{p.last.why}</p>{p.last.passage && <p><del>{p.last.passage}</del></p>}{p.last.better && <p><ins>{p.last.better}</ins></p>}</div>}
                      <div class="ways">
                        <button type="button" class="button" onClick={() => open(p.name)}>Edit</button>
                        {p.before !== undefined && <button type="button" class="button" disabled={busy} onClick={() => void call("/api/agents/undo", { name: p.name })}>{p.last?.undone ? "Redo last change" : "Undo last change"}</button>}
                        {p.added && <button type="button" class="button quiet" disabled={busy} onClick={() => void call("/api/agents/delete", { name: p.name })}>Delete</button>}
                      </div>
                      <Markdown text={p.text} />
                      {!!p.flaws.length && <><p class="dim">Seen so far, and changed after three tasks:</p><ul>{p.flaws.map((f) => <li key={f.id}>{f.what} <span class="dim">({f.tasks.length} of 3)</span></li>)}</ul></>}
                    </>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
