import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Memory } from "../../../../src/knowledge/memory/types";
import type { Score, Skill } from "../../../../src/knowledge/skills/types";
import { Icon } from "../../components/icon/Icon";
import { Markdown } from "../../components/markdown/Markdown";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";

const place = (path: string) => (path ? path.slice(path.lastIndexOf("/") + 1) : "Shared");

export const used = (scores: Score[]) => `Used ${scores.length === 1 ? "once" : `${scores.length} times`} · ${Math.round((scores.reduce((sum, s) => sum + s.score, 0) / scores.length) * 10) / 10} of 5`;

export const Memories = () => <Kept<Memory> folded title="Memory" about="What agents remember. Each workspace has its own, and all of them get the shared ones. After each task a judge looks which ones helped and which are wrong." empty="Nothing yet. Tell Seraphim to remember something."
  url="/api/memories" idOf={({ id }) => ({ id })} nameOf={(m) => m.text} show={(m) => <div class="fact"><p>{m.text}</p>{!!m.helped && <small class="dim">Helped {m.helped === 1 ? "once" : `${m.helped} times`}</small>}{m.wrong && <small class="danger">May be wrong: {m.wrong}</small>}</div>} />;

export const Skills = () => <Kept<Skill> title="Skills" about="Guides for work that comes up again. Tasks open one when it fits. A judge scores how that went, and the skill is improved if need be." empty="Nothing yet. When a task went well, tell Seraphim to make it a skill."
  url="/api/skills" idOf={({ name, workspace }) => ({ name, workspace })} nameOf={(s) => s.name} show={(s) => (
    <details>
      <summary><Icon name="open" /><span><b>{s.name}</b><small class="dim">{s.description}</small>{!!s.scores.length && <small>{used(s.scores)}</small>}</span></summary>
      <div class="guide">{!!s.scores.length && <p class="dim">Last time {s.scores.at(-1)!.score} of 5. {s.scores.at(-1)!.why}</p>}<Markdown text={s.text} /></div>
    </details>
  )} />;

type Props<T> = { folded?: boolean; title: string; about: string; empty: string; url: string; idOf: (item: T) => object; nameOf: (item: T) => string; show: (item: T) => ComponentChildren };

/** What the crew keeps, shared first and then by workspace. Of a `folded` one each place only says how many there are until it is opened. */
function Kept<T extends { workspace: string }>({ folded, title, about, empty, url, idOf, nameOf, show }: Props<T>) {
  const { data, error, reload } = usePolling<T[]>(url, 5000);
  const [failed, setFailed] = useState("");
  useEffect(() => { if (!error) setFailed(""); }, [error]);
  const remove = (item: T) => api(`${url}/delete`, idOf(item)).then(() => { setFailed(""); return reload(); }, (e: Error) => setFailed(e.message));
  const places = [...new Set(data?.map((item) => item.workspace))].sort(), of = (w: string) => data!.filter((item) => item.workspace === w);
  const items = (w: string) => (
    <ul class="list">
      {of(w).map((item) => (
        <li key={JSON.stringify(idOf(item))}>{show(item)}<button type="button" class="button quiet" aria-label={`Delete: ${nameOf(item)}`} onClick={() => void remove(item)}>Delete</button></li>
      ))}
    </ul>
  );
  return (
    <>
      <header class="row"><h3>{title}</h3></header>
      <p class="dim">{about}</p>
      {(failed || error) && <p class="danger" role="alert">{failed || error}</p>}
      {!data && !error && <div class="loading" role="status" aria-label={`Loading ${title.toLowerCase()}`}><i /></div>}
      {data?.length === 0 && <p>{empty}</p>}
      {!folded && places.map((w) => <section key={w} class="group" aria-label={place(w)}><h4 title={w}>{place(w)}</h4>{items(w)}</section>)}
      {folded && !!places.length && (
        <ul class="list group">
          {places.map((w) => <li key={w}><details><summary title={w}><Icon name="open" /><span><b>{place(w)}</b><small class="dim">{of(w).length === 1 ? "1 entry" : `${of(w).length} entries`}</small></span></summary>{items(w)}</details></li>)}
        </ul>
      )}
    </>
  );
}
