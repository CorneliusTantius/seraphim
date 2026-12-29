import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { Steps as Read } from "../../../server/core/tasks/types";
import { Icon } from "../../ui/icon/Icon";
import { Markdown } from "../../ui/markdown/Markdown";
import { usePolling } from "../usePolling";
import { long } from "./Card";
import { Request } from "./Message";

/** How long a command took, or has been running. Only a slow one says so. */
const lately = (s: { at: number; out?: string; took?: number }) => s.took ?? Date.now() - s.at;

/** What the agent of a task is doing, to look at only. It follows along, unless the reader scrolled up or opened something. */
export function Steps({ id, workspace }: { id: number; workspace: string }) {
  const { data, error } = usePolling<Read>(`/api/tasks/steps?id=${id}&workspace=${encodeURIComponent(workspace)}`, 1500);
  const at = useRef<HTMLDivElement>(null), atEnd = useRef(true), box = () => at.current!.parentElement!;
  const note = () => { const el = box(); atEnd.current = el.scrollHeight - el.clientHeight - el.scrollTop < 40; };
  useEffect(() => { const el = box(); el.addEventListener("scroll", note); return () => el.removeEventListener("scroll", note); }, []);
  useLayoutEffect(() => { if (atEnd.current) box().scrollTop = box().scrollHeight; }, [data]);
  return (
    <div ref={at} class="log" role="log" aria-label="What it is doing">
      {data && <Request look="asked" text={data.goal} />}
      {!!data?.earlier && <p class="by">{data.earlier} earlier steps are left out</p>}
      {data?.steps.map((s, i) => "said" in s ? <Markdown key={data.earlier + i} text={s.said} /> : (
        <details key={data.earlier + i} onToggle={note}>
          <summary>{s.out === undefined ? <i class="light running" role="img" aria-label="Running" /> : <Icon name="open" />}<code>{s.ran}</code>{lately(s) >= 10_000 && <small>{long(lately(s))}</small>}</summary>
          <pre tabIndex={0}>{s.ran}</pre>
          {s.out !== undefined && <pre tabIndex={0}>{s.out.trim() || "It printed nothing"}</pre>}
        </details>
      ))}
      {error ? <p class="danger" role="alert">{error}</p> : <span class="dots" role="status" aria-label="Working"><i /><i /><i /></span>}
    </div>
  );
}
