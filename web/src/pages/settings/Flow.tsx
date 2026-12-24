import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SignIn } from "../../../../src/signin/types";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";

/** Anything that asks the person things step by step, such as a sign-in. `flow` is what to show while one is going on, also if it began in another window. */
export function useFlow(onDone: () => void) {
  const { data: flow, reload } = usePolling<SignIn | null>("/api/signin", 1000);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const going = useRef(false);
  useEffect(() => { if (going.current && !flow) onDone(); going.current = !!flow; }, [flow]); // it ended, here or in another window

  const call = async (path: string, body: unknown = {}) => {
    setBusy(true); setError("");
    await api(path, body).then(reload, (e: Error) => setError(e.message));
    setBusy(false);
  };
  const problem = error && <p class="danger" role="alert">{error}</p>;
  return { flow: flow && <Flow flow={flow} busy={busy} call={call} problem={problem} />, busy, call, problem };
}

const sent = (e: Event) => { e.preventDefault(); return [...new FormData(e.currentTarget as HTMLFormElement).values()].map(String); };

function Flow({ flow, busy, call, problem }: { flow: SignIn; busy: boolean; call: (path: string, body?: unknown) => Promise<void>; problem: ComponentChildren }) {
  const { question } = flow, answer = (values: string[]) => call("/api/signin/answer", { id: question!.id, values });
  return (
    <section class="add" aria-label={flow.name}>
      <header><h3>{flow.name}</h3><button type="button" class="button quiet" onClick={() => call("/api/signin/cancel")}>{flow.error ? "Back" : "Cancel"}</button></header>
      {flow.notes.map((n, i) => <p key={i} class="dim">{n.message} {n.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}</p>)}
      {question?.options && <><p>{question.message}</p><div class="ways">{question.options.map((o) => <button key={o.id} type="button" class="button" disabled={busy} onClick={() => answer([o.id])}>{o.label}</button>)}</div></>}
      {question?.fields && (
        <form key={question.id} onSubmit={(e) => answer(sent(e))}>
          {question.error && <p class="danger" role="alert">{question.error}</p>}
          {question.fields.map((f, i) => <label key={i} class="field">{f.label}<input name={`${i}`} type={(f.secret ? "password" : "text") as "text"} defaultValue={f.value} placeholder={f.placeholder} required={!f.optional} autocomplete="off" spellcheck={false} /></label>)}
          <button class="button primary" disabled={busy}>Continue</button>
        </form>
      )}
      {!question && !flow.error && <span class="dots" role="status" aria-label="Working"><i /><i /><i /></span>}
      {flow.error && <p class="danger" role="alert">{flow.error}</p>}
      {problem}
    </section>
  );
}
