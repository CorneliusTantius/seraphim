import { useState } from "preact/hooks";
import type { Limit } from "../../../../src/access/providers/types";
import type { Found } from "../../App";
import { Icon } from "../../components/icon/Icon";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import { AddAccount } from "./AddAccount";

export type AccountsProps = { data?: Found; error?: string; reload: () => Promise<void> };

const clock = (at: number) => new Date(at).toLocaleString([], { weekday: at - Date.now() < 86_400_000 ? undefined : "short", hour: "numeric", minute: "2-digit" });

/** Every connected provider, with how far its plan is used up. Open one to see its models. */
export function Accounts({ data, error, reload }: AccountsProps) {
  const [adding, setAdding] = useState(false), [leaving, setLeaving] = useState(""), [failed, setFailed] = useState("");
  const limits = usePolling<Limit[]>("/api/limits", 60_000);
  const connected = data?.accounts.filter((a) => a.connected) ?? [], form = adding || (!!data && !connected.length);
  const disconnect = async (account: string) => {
    setLeaving(account); setFailed("");
    await api("/api/signout", { account }).then(reload, (e: Error) => setFailed(e.message));
    setLeaving("");
  };
  return (
    <>
      <header class="row"><h3>Accounts</h3>{!!connected.length && <button type="button" class="button" disabled={adding} onClick={() => setAdding(true)}><Icon name="plus" />Add account</button>}</header>
      {[failed, error, limits.error && `Usage could not be read: ${limits.error}`, ...(data?.errors ?? [])].filter(Boolean).map((e) => <p key={e} class="danger" role="alert">{e}</p>)}
      {!data && !error && <div class="loading" role="status" aria-label="Loading accounts"><i /><i /></div>}
      {data && <AddAccount open={form} accounts={data.accounts.filter((a) => !a.connected)} onClose={connected.length ? () => setAdding(false) : undefined} onDone={() => { setAdding(false); void reload(); }} />}
      {!!connected.length && (
        <ul class="list">
          {connected.map((a) => (
            <li key={a.id}>
              <details>
                <summary><Icon name="open" /><span><b>{a.provider}</b><small class="dim">{a.way} · {a.models.length} {a.models.length === 1 ? "model" : "models"}</small></span></summary>
                <ul class="inside">{a.models.map((m) => <li key={m.id}>{m.name}</li>)}</ul>
              </details>
              <button type="button" class="button quiet" aria-label={`Disconnect ${a.provider}`} disabled={!!leaving} onClick={() => disconnect(a.id)}>{leaving === a.id ? "Disconnecting" : "Disconnect"}</button>
              {limits.data?.some((l) => l.account === a.id) && <dl class="bars limits">{limits.data.filter((l) => l.account === a.id).map((l) => (
                <div key={l.name}><dt>{l.name}</dt><dd>{Math.round(l.used)}% used{l.resetsAt && ` · resets ${clock(l.resetsAt)}`}</dd><i class={l.used >= 90 ? "full" : ""} style={{ "--used": `${l.used}%` }} /></div>
              ))}</dl>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
