import { useState } from "preact/hooks";
import type { Settings as Saved } from "../../../src/settings/types";
import { Modal } from "../components/modal/Modal";
import { api } from "../lib/api";

export function Settings({ settings, onSaved, onClose }: { settings: Saved; onSaved: () => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState(settings.title);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const changed = title !== settings.title;
  const save = async (e: Event) => {
    e.preventDefault();
    setStatus("Saving"); setError("");
    await api<Saved>("/api/settings", { title }).then(async (saved) => { setTitle(saved.title); await onSaved(); setStatus("Saved"); }, (e: Error) => { setStatus(""); setError(e.message); });
  };
  return (
    <Modal title="Settings" status={status === "Saving" ? status : changed ? "Not saved yet" : status} onClose={onClose}
      mayClose={() => !changed || confirm("Close without saving your changes?")}
      actions={<button type="submit" form="settings" class="button small" disabled={!changed || status === "Saving"}>Save</button>}>
      {error && <p class="down" role="alert">{error}</p>}
      <form id="settings" class="fields" onSubmit={save}>
        <label class="wide">Title<input value={title} maxLength={40} onInput={(e) => setTitle(e.currentTarget.value)} /></label>
      </form>
    </Modal>
  );
}
