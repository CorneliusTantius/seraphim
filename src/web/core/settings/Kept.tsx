import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Score } from "../../../server/core/judge/types";
import { Icon } from "../../ui/icon/Icon";
import { api } from "../api";
import { usePolling } from "../usePolling";

const place = (path: string) => (path ? path.slice(path.lastIndexOf("/") + 1) : "Shared");

export const used = (scores: Score[]) => `Used ${scores.length === 1 ? "once" : `${scores.length} times`} · ${Math.round((scores.reduce((sum, s) => sum + s.score, 0) / scores.length) * 10) / 10} of 5`;

type Props<T> = { folded?: boolean; title: string; about: string; empty: string; url: string; idOf: (item: T) => object; nameOf: (item: T) => string; show: (item: T) => ComponentChildren };

/** A list of what a module keeps, shared first and then by workspace. Of a `folded` one each place only says how many there are until it is opened. */
export function Kept<T extends { workspace: string }>({ folded, title, about, empty, url, idOf, nameOf, show }: Props<T>) {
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
