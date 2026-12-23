import { useEffect, useRef, useState } from "preact/hooks";
import type { Account } from "../../../../src/providers/types";
import type { SignIn as Flow } from "../../../../src/signin/types";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import "./signin.css";

/** The accounts of one provider, or the sign-in going on now. `onChange` runs after anything that can change the models. */
export function SignIn({ provider, accounts, onChange }: { provider: string; accounts: Account[]; onChange: () => Promise<void> }) {
  const { data: flow, reload } = usePolling<Flow | null>("/api/signin", 1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const going = useRef(false);
  useEffect(() => { if (going.current && !flow) void onChange(); going.current = !!flow; }, [flow]); // it ended, here or in another window

  const call = async (path: string, body: unknown = {}, then = reload) => {
    setBusy(true); setError("");
    await api(path, body).then(then).catch((e: Error) => setError(e.message));
    setBusy(false);
  };
  const sent = (e: Event, name: string) => { e.preventDefault(); return String(new FormData(e.currentTarget as HTMLFormElement).get(name) ?? ""); };
  const problem = error && <p class="down" role="alert">{error}</p>;

  if (flow) {
    const { question } = flow, answer = (value: string) => call("/api/signin/answer", { id: question!.id, value });
    return (
      <section class="signin" aria-label="Sign in">
        <div class="row"><b>{flow.name}</b><button type="button" class="button small" onClick={() => call("/api/signin/cancel")}>{flow.error ? "Back" : "Cancel"}</button></div>
        {flow.notes.map((n, i) => <p key={i} class="dim">{n.message} {n.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}</p>)}
        {question?.options && <><p>{question.message}</p><div class="choices">{question.options.map((o) => <button key={o.id} type="button" class="button small" disabled={busy} onClick={() => answer(o.id)}>{o.label}</button>)}</div></>}
        {question && !question.options && (
          <form key={question.id} class="fields" onSubmit={(e) => answer(sent(e, "answer"))}>
            <label class="wide">{question.message}<input name="answer" type={(question.secret ? "password" : "text") as "text"} placeholder={question.placeholder} autocomplete="off" spellcheck={false} /></label>
            <button class="button small" disabled={busy}>Continue</button>
          </form>
        )}
        {!question && !flow.error && <p class="dim working">Working</p>}
        {flow.error && <p class="down" role="alert">{flow.error}</p>}
        {problem}
      </section>
    );
  }
  const others = accounts.filter((a) => !a.signedIn);
  return (
    <section class="signin" aria-label="Accounts">
      {accounts.filter((a) => a.signedIn).map((a) => (
        <div key={a.id} class="row"><span><span class="up">Signed in</span> {a.name}</span><button type="button" class="button small" disabled={busy} onClick={() => call("/api/signout", { provider, account: a.id }, onChange)}>Sign out</button></div>
      ))}
      <form key={provider} class="row" onSubmit={(e) => call("/api/signin", { provider, account: sent(e, "account") })}>
        <select name="account" aria-label="Account to sign in to">
          {[...new Set(others.map((a) => a.group))].map((group) => <optgroup key={group} label={group}>{others.filter((a) => a.group === group).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}
        </select>
        <button class="button" disabled={busy}>Sign in</button>
      </form>
      {problem}
    </section>
  );
}
