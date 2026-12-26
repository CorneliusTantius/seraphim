import type { ComponentType } from "preact";
import { useState } from "preact/hooks";
import { Icon } from "../../ui/icon/Icon";
import { Modal } from "../../ui/modal/Modal";
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";

/** Opens the terminal of the workspace. Closing it leaves what runs there running. */
export function TerminalButton({ workspace }: { workspace: string }) {
  const [open, setOpen] = useState(false), [Screen, setScreen] = useState<ComponentType<{ workspace: string }>>(), [failed, setFailed] = useState(false);
  const show = () => { setOpen(true); setFailed(false); import("./Screen").then((m) => setScreen(() => m.Screen), () => setFailed(true)); }; // only then, as it is larger than all the rest of the page
  return (
    <>
      <button type="button" class="button quiet icon" aria-label="Terminal" onClick={show}><Icon name="terminal" /></button>
      {open && <Modal title={`Terminal in ${workspace.slice(workspace.lastIndexOf("/") + 1)}`} onClose={() => setOpen(false)}>
        <div class="terminal">{Screen ? <Screen workspace={workspace} /> : failed ? <p class="danger" role="alert">The terminal could not be loaded. Close it and try again.</p> : <div class="loading" role="status" aria-label="Loading the terminal"><i /></div>}</div>
      </Modal>}
    </>
  );
}
