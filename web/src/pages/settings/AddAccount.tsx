import { useState } from "preact/hooks";
import type { Account } from "../../../../src/access/providers/types";
import { useFlow } from "./Flow";

/** Pick a provider and a way in, then whatever that way asks. A sign-in already going on shows even when not `open`. */
export function AddAccount({ open, accounts, onClose, onDone }: { open: boolean; accounts: Account[]; onClose?: () => void; onDone: () => void }) {
  const { flow, busy, call, problem } = useFlow(onDone);
  const [provider, setProvider] = useState("");
  if (flow) return flow;
  if (!open) return null;
  const providers = [...new Set(accounts.map((a) => a.provider))].sort((a, b) => a.localeCompare(b));
  const ways = accounts.filter((a) => a.provider === provider);
  return (
    <section class="add" aria-label="Add account">
      <header><h3>Add account</h3>{onClose && <button type="button" class="button quiet" onClick={onClose}>Cancel</button>}</header>
      <label class="field">Provider<select value={provider} onChange={(e) => setProvider(e.currentTarget.value)}><option value="">Pick a provider</option>{providers.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
      {!!ways.length && <div key={provider} class="ways">{ways.map((a) => <button key={a.id} type="button" class="button" disabled={busy} onClick={() => call("/api/signin", { account: a.id })}>{a.way}</button>)}</div>}
      {problem}
    </section>
  );
}
