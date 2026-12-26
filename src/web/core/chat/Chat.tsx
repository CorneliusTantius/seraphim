import { useEffect, useState } from "preact/hooks";
import { APP } from "../../../server/core/app";
import type { Chat as Saved } from "../../../server/core/chat/types";
import type { Account } from "../../../server/core/providers/types";
import type { Workspace } from "../../../server/core/workspaces/types";
import { Bar } from "../../ui/bar/Bar";
import { Icon } from "../../ui/icon/Icon";
import { Modal } from "../../ui/modal/Modal";
import { api } from "../api";
import { modules } from "../modules";
import { usePolling } from "../usePolling";
import { Angels } from "./Angels";
import { isOn } from "./cards";
import { Composer } from "./Composer";
import { modelName, ModelPicker } from "./ModelPicker";
import { Switcher } from "./Switcher";
import { Transcript, type View } from "./Transcript";
import "./chat.css";

type Props = { quiet: boolean; workspace: string; workspaces: Workspace[]; onSwitch: (path: string) => void; connected?: Account[]; onSettings: (tab?: "Accounts" | "Workspaces") => void };

/** The chat of one workspace. Another one gets a page of its own, so nothing of this one is left on it. With `quiet` it shows the agents instead of the text. */
export function Chat({ quiet, workspace, workspaces, onSwitch, connected, onSettings }: Props) {
  const { data, error, reload } = usePolling<Saved>(`/api/chat?workspace=${encodeURIComponent(workspace)}`, (chat) => (chat?.live.length ? 300 : chat?.messages.some((m) => isOn(m.task)) ? 1000 : 2000));
  const [sending, setSending] = useState(false), live = data?.live ?? [], busy = sending || !!live.length;
  const [failed, setFailed] = useState(""), [clearing, setClearing] = useState(false);
  const messages = data?.messages ?? [], choice = data?.choice;
  const usable = connected ? connected.some((a) => a.models.some((m) => m.id === choice?.model)) : !!choice?.model; // while it loads, trust the last choice
  const none = !!connected && !connected.length, startsOver = !!messages.length && usable && choice!.model.split("/")[0] !== data!.sdk;

  useEffect(() => { if (!error) setFailed(""); }, [error]); // the server is back
  const call = (path: string, sent = {}) => { setFailed(""); return api<Saved>(path, { ...sent, workspace }).then(() => reload()).then(() => true, (e: Error) => { setFailed(e.message); return false; }); };
  const send = async (text: string, about?: number) => {
    if (none) onSettings("Accounts");
    if (!usable) { setFailed(none ? "" : "Pick a model first"); return false; }
    setSending(true);
    const sent = await call("/api/chat", { text, about });
    setSending(false);
    return sent;
  };
  const view: View = {
    messages, live, busy, workspace, nameOf: (id) => modelName(connected, id), onPick: (text, about) => void send(text, about), onStop: (id) => void call("/api/tasks/stop", { id }),
    onConclude: (id, concluded) => void call("/api/chat/conclude", { id, concluded }), onSeen: (ids) => void api("/api/chat/seen", { workspace, ids }).then(reload, () => {}),
  };

  return (
    <>
      <Bar title={APP.name} beside={!!workspaces.length && <Switcher workspaces={workspaces} workspace={workspace} elsewhere={data?.elsewhere ?? {}} onSwitch={onSwitch} onAdd={() => onSettings("Workspaces")} />}>
        {!!messages.length && <button type="button" class="button quiet icon" aria-label="New chat" onClick={() => setClearing(true)}><Icon name="plus" /></button>}
        {!!workspace && modules.map(({ button: Button }, i) => Button && <Button key={i} workspace={workspace} />)}
        <button type="button" class="button quiet icon" aria-label="Settings" onClick={() => onSettings()}><Icon name="settings" /></button>
      </Bar>
      {clearing && (
        <Modal title="Start a new chat?" onClose={() => setClearing(false)}>
          <p>This clears the current chat, and you can't get it back.{messages.some((m) => isOn(m.task)) && " Tasks still running move to the new chat."}</p>
          <form method="dialog" class="confirm">
            <button class="button">Cancel</button>
            <button class="button primary" onClick={() => void call("/api/chat/new")}>New chat</button>
          </form>
        </Modal>
      )}
      {quiet ? <Angels {...view} /> : (
        <Transcript {...view}>
          {data && !messages.length && (
            <div class="empty">
              <h2>{none ? "Connect an account to start" : "What's on your mind?"}</h2>
              {none && <button type="button" class="button primary" onClick={() => onSettings("Accounts")}>Get started</button>}
            </div>
          )}
        </Transcript>
      )}
      <Composer draft={workspace} busy={busy} note={startsOver ? "This model can't read the current chat, so your next message starts a new one." : ""} problem={failed || error} onSend={send} onStop={() => void call("/api/chat/stop")}>
        {choice && (none ? <button type="button" class="button quiet" onClick={() => onSettings("Accounts")}>Connect an account</button> : <ModelPicker choice={choice} connected={connected} onPick={(next) => void call("/api/chat/model", next)} />)}
      </Composer>
    </>
  );
}
