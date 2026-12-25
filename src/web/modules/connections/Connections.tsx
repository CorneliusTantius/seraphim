import { useState } from "preact/hooks";
import type { Workspace } from "../../../server/core/workspaces/types";
import { SERVICES } from "../../../server/modules/connections/services";
import type { Connection } from "../../../server/modules/connections/types";
import { api } from "../../core/api";
import { useFlow } from "../../core/settings/Flow";
import { usePolling } from "../../core/usePolling";
import { Icon } from "../../ui/icon/Icon";

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1) || path;

/** The services tasks may use, and in which workspaces. A new one starts in the workspace that is open. */
export function Connections({ workspace }: { workspace: string }) {
  const { data, error, reload } = usePolling<Connection[]>("/api/connections", 30_000), spaces = usePolling<Workspace[]>("/api/workspaces", 30_000);
  const [failed, setFailed] = useState(""), [adding, setAdding] = useState(false), { flow, busy, call, problem } = useFlow(() => void reload());
  const change = (path: string, body: object) => { setFailed(""); return api(path, body).then(reload, (e: Error) => { setFailed(e.message); return reload(); }); };
  const add = (service?: string) => void call("/api/connections", { workspace, service }).then(() => setAdding(false)), pick = !flow && (adding || data?.length === 0);
  return (
    <>
      <header class="row"><h3>Connections</h3>{!!data?.length && <button type="button" class="button" disabled={adding || !!flow} onClick={() => setAdding(true)}><Icon name="plus" />Add connection</button>}</header>
      <p class="dim">Services your tasks can use, through their MCP server. Open one in the list to pick the workspaces.</p>
      {[failed, error].filter(Boolean).map((e) => <p key={e} class="danger" role="alert">{e}</p>)}
      {flow || problem}
      {pick && (
        <section class="add" aria-label="Add connection">
          <header><h3>Add connection</h3>{!!data?.length && <button type="button" class="button quiet" onClick={() => setAdding(false)}>Cancel</button>}</header>
          <div class="ways">
            {SERVICES.map((s) => <button key={s.name} type="button" class="button" disabled={busy} onClick={() => add(s.name)}>{s.name}</button>)}
            <button type="button" class="button quiet" disabled={busy} onClick={() => add()}>Another one</button>
          </div>
        </section>
      )}
      {!data && !error && <div class="loading" role="status" aria-label="Loading connections"><i /></div>}
      {!!data?.length && (
        <ul class="list">
          {data.map((c) => (
            <li key={c.name}>
              <details>
                <summary><Icon name="open" /><span><b>{c.name}</b><small class="dim">{c.host} · {c.workspaces.map(nameOf).join(", ") || "no workspace"}</small></span></summary>
                <ul class="inside">{spaces.data?.map(({ path }) => (
                  <li key={path}><label class="check"><input type="checkbox" checked={c.workspaces.includes(path)} onChange={(e) => void change("/api/connections/share", { name: c.name, workspaces: e.currentTarget.checked ? [...c.workspaces, path] : c.workspaces.filter((w) => w !== path) })} />{nameOf(path)}</label></li>
                ))}</ul>
              </details>
              <button type="button" class="button quiet" aria-label={`Disconnect ${c.name}`} onClick={() => void change("/api/connections/remove", { name: c.name })}>Disconnect</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
