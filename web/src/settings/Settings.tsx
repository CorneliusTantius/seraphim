import { useEffect, useState } from "preact/hooks";
import type { Sources } from "../../../src/chat/types";
import type { Settings as Saved } from "../../../src/settings/types";
import { Modal } from "../components/modal/Modal";
import { api } from "../lib/api";

export function Settings({ settings, onSaved, onClose }: { settings: Saved; onSaved: () => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState(settings);
  const [sources, setSources] = useState<Sources>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const change = (part: Partial<Saved>) => setDraft((old) => ({ ...old, ...part }));
  useEffect(() => { api<Sources>("/api/sources").then(setSources, (e: Error) => setError(e.message)); }, []);

  const source = sources?.[draft.source], levels = source?.models.find((m) => m.id === draft.model)?.thinking ?? [];
  const pickModel = (from: string, id?: string) => { // keeps the thinking level when the new model has it too
    const model = sources?.[from]?.models.find((m) => m.id === id) ?? sources?.[from]?.models[0], has = model?.thinking ?? [];
    change({ source: from, model: model?.id ?? "", thinking: [draft.thinking, "medium", has[0] ?? ""].find((t) => has.includes(t)) ?? "" });
  };

  const retitled = draft.title !== settings.title;
  const repicked = draft.source !== settings.source || draft.model !== settings.model || draft.thinking !== settings.thinking;
  const changed = retitled || repicked;
  const save = async (e: Event) => {
    e.preventDefault();
    setStatus("Saving"); setError("");
    await api<Saved>("/api/settings", { ...(retitled && { title: draft.title }), ...(repicked && { source: draft.source, model: draft.model, thinking: draft.thinking }) }).then(async (saved) => { setDraft(saved); await onSaved(); setStatus("Saved"); }, (e: Error) => { setStatus(""); setError(e.message); });
  };
  return (
    <Modal title="Settings" status={status === "Saving" ? status : changed ? "Not saved yet" : status} onClose={onClose}
      mayClose={() => !changed || confirm("Close without saving your changes?")}
      actions={<button type="submit" form="settings" class="button small" disabled={!changed || status === "Saving"}>Save</button>}>
      {error && <p class="down" role="alert">{error}</p>}
      <form id="settings" class="fields" onSubmit={save}>
        <label class="wide">Title<input value={draft.title} maxLength={40} onInput={(e) => change({ title: e.currentTarget.value })} /></label>
        {!sources && !error && <p class="dim working">Loading models</p>}
        {sources && <>
          <label>Source<select value={draft.source} onChange={(e) => pickModel(e.currentTarget.value)}>{Object.entries(sources).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}</select></label>
          <label>Thinking<select value={draft.thinking} disabled={!levels.length} onChange={(e) => change({ thinking: e.currentTarget.value })}>
            {levels.length ? levels.map((t) => <option key={t}>{t}</option>) : <option value="">None</option>}
          </select></label>
          <label class="wide">Model<select value={draft.model} disabled={!source?.models.length} onChange={(e) => pickModel(draft.source, e.currentTarget.value)}>
            {!source?.models.some((m) => m.id === draft.model) && <option value="">Pick a model</option>}
            {source?.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
          {source?.error ? <p class="down">{source.error}</p> : !source?.models.length && <p class="dim">No models here. Sign in with this source's own app first.</p>}
          <p class="dim">Changing the source starts a new chat with your next message.</p>
        </>}
      </form>
    </Modal>
  );
}
