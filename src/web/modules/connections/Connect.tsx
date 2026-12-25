import { useEffect, useRef, useState } from "preact/hooks";
import { SERVICES } from "../../../server/modules/connections/services";
import type { Connection } from "../../../server/modules/connections/types";
import { api } from "../../core/api";
import type { PieceProps } from "../../core/modules";
import { useFlow } from "../../core/settings/Flow";
import { usePolling } from "../../core/usePolling";
import { Modal } from "../../ui/modal/Modal";
import "./connections.css";

/** Services Seraphim offers to connect. One that other workspaces have already only has to be allowed here. */
export function Connect({ piece: { services }, workspace, onPick }: PieceProps<{ services: string[] }>) {
  const onDone = (name: string) => onPick(`${name} is connected`);
  const { data, reload } = usePolling<Connection[]>("/api/connections", 10_000), [open, setOpen] = useState(""), [failed, setFailed] = useState("");
  const allow = (c: Connection) => { setFailed(""); void api("/api/connections/share", { name: c.name, workspaces: [...c.workspaces, workspace] }).then(async () => { await reload(); onDone(c.name); }).catch((e: Error) => setFailed(e.message)); };
  const signedIn = async () => { // it also ends when they cancel
    const now = await api<Connection[]>("/api/connections").catch(() => []);
    setOpen(""); void reload();
    if (now.some((c) => c.name === open && c.workspaces.includes(workspace))) onDone(open);
  };
  return (
    <>
      <ul class="cards connect">{services.map((name) => {
        const known = data?.find((c) => c.name === name), url = SERVICES.find((s) => s.name === name)?.url, here = known?.workspaces.includes(workspace);
        return (
          <li key={name}><div class="line">
            <span class="name"><b>{name}</b><small>{known?.host ?? (url && new URL(url).host)}</small></span>
            {here ? <small class="on">Connected</small> : <button type="button" class="button primary" disabled={!data} aria-label={`${known ? "Allow" : "Connect"} ${name}`} onClick={() => (known ? allow(known) : setOpen(name))}>{known ? "Allow here" : "Connect"}</button>}
          </div></li>
        );
      })}</ul>
      {failed && <p class="danger" role="alert">{failed}</p>}
      {open && <SignIn name={open} workspace={workspace} onDone={() => void signedIn()} onClose={() => setOpen("")} />}
    </>
  );
}

/** Starts by itself. One that was left open goes on where it was. */
function SignIn({ name, workspace, onDone, onClose }: { name: string; workspace: string; onDone: () => void; onClose: () => void }) {
  const { flow, now, busy, call, problem } = useFlow(onDone), began = useRef(false);
  useEffect(() => { if (began.current || now === undefined) return; began.current = true; if (now?.name !== name) void call("/api/connections", { workspace, service: name }); }, [now]);
  return <Modal title={`Connect ${name}`} onClose={onClose}>{(now?.name === name && flow) || problem || (busy && <span class="dots" role="status" aria-label="Working"><i /><i /><i /></span>)}</Modal>;
}
