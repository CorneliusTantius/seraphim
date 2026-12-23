import { useEffect, useState } from "preact/hooks";
import type { Providers } from "../../../../src/providers/types";
import type { Settings as Saved } from "../../../../src/settings/types";
import { Modal } from "../../components/modal/Modal";
import { api } from "../../lib/api";
import { SignIn } from "./SignIn";

export function Settings({ settings, onSaved, onClose }: { settings: Saved; onSaved: () => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState(settings);
  const [providers, setProviders] = useState<Providers>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const change = (part: Partial<Saved>) => setDraft((old) => ({ ...old, ...part }));
  const load = () => api<Providers>("/api/providers").then((all) => { setProviders(all); return all; });
  useEffect(() => { load().catch((e: Error) => setError(e.message)); }, []);

  const provider = providers?.[draft.provider], levels = provider?.models.find((m) => m.id === draft.model)?.thinking ?? [];
  const pickModel = (from: string, id?: string, all = providers) => { // keeps the thinking level when the new model has it too
    const model = all?.[from]?.models.find((m) => m.id === id) ?? all?.[from]?.models[0], has = model?.thinking ?? [];
    change({ provider: from, model: model?.id ?? "", thinking: [draft.thinking, "medium", has[0] ?? ""].find((t) => has.includes(t)) ?? "" });
  };

  const accountsChanged = async () => { // after a first sign-in, offers a model right away
    const all = await load(), models = all[draft.provider]?.models ?? [];
    if (models.length && !models.some((m) => m.id === draft.model)) pickModel(draft.provider, undefined, all);
  };

  const retitled = draft.title !== settings.title;
  const repicked = draft.provider !== settings.provider || draft.model !== settings.model || draft.thinking !== settings.thinking;
  const changed = retitled || repicked;
  const save = async (e: Event) => {
    e.preventDefault();
    setStatus("Saving"); setError("");
    await api<Saved>("/api/settings", { ...(retitled && { title: draft.title }), ...(repicked && { provider: draft.provider, model: draft.model, thinking: draft.thinking }) }).then(async (saved) => { setDraft(saved); await onSaved(); setStatus("Saved"); }, (e: Error) => { setStatus(""); setError(e.message); });
  };
  return (
    <Modal title="Settings" status={status === "Saving" ? status : changed ? "Not saved yet" : status} onClose={onClose}
      mayClose={() => !changed || confirm("Close without saving your changes?")}
      actions={<button type="submit" form="settings" class="button small" disabled={!changed || status === "Saving"}>Save</button>}>
      {error && <p class="down" role="alert">{error}</p>}
      <form id="settings" class="fields" onSubmit={save}>
        <label class="wide">Title<input value={draft.title} maxLength={40} onInput={(e) => change({ title: e.currentTarget.value })} /></label>
        {!providers && !error && <p class="dim working">Loading models</p>}
        {providers && <>
          <label>Provider<select value={draft.provider} onChange={(e) => pickModel(e.currentTarget.value)}>{Object.entries(providers).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}</select></label>
          <label>Thinking<select value={draft.thinking} disabled={!levels.length} onChange={(e) => change({ thinking: e.currentTarget.value })}>
            {levels.length ? levels.map((t) => <option key={t}>{t}</option>) : <option value={draft.thinking}>None</option>}
          </select></label>
          <label class="wide">Model<select value={draft.model} disabled={!provider?.models.length} onChange={(e) => pickModel(draft.provider, e.currentTarget.value)}>
            {!provider?.models.some((m) => m.id === draft.model) && <option value={draft.model}>Pick a model</option>}
            {provider?.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
          {provider?.error ? <p class="down">{provider.error}</p> : !provider?.models.length && <p class="dim">Sign in below to see the models.</p>}
          <p class="dim">Changing the provider starts a new chat with your next message.</p>
        </>}
      </form>
      {provider && <SignIn provider={draft.provider} accounts={provider.accounts} onChange={accountsChanged} />}
    </Modal>
  );
}
