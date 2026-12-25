import { useState } from "preact/hooks";
import type { ShownFile } from "../../../../src/access/files/types";
import type { Piece } from "../../../../src/agents/chat/types";
import { Icon } from "../../components/icon/Icon";
import { Markdown } from "../../components/markdown/Markdown";
import { markedLine } from "../../lib/markdown";
import { Connect } from "./Connect";

/** One line each. Those with more to say open for it. */
export const Rows = ({ rows }: { rows: { name: string; value?: string; more?: string }[] }) => (
  <ul class="cards">{rows.map((r, i) => {
    const line = <><span class="name">{markedLine(r.name)}</span>{r.value && <small>{r.value}</small>}</>;
    return <li key={i}>{r.more ? <details><summary>{line}<Icon name="open" /></summary><div class="more"><Markdown text={r.more} /></div></details> : <div class="line">{line}</div>}</li>;
  })}</ul>
);

/** A video, picture or sound shows in place. The name opens any file on its own. */
function File({ file: { path, name, size, look } }: { file: ShownFile }) {
  const [failed, setFailed] = useState(false), to = `/api/file?path=${encodeURIComponent(path)}`, src = { src: to, onError: () => setFailed(true) };
  return (
    <li>
      {failed ? <p class="line dim">It cannot be shown here. It may have been moved, or is of a kind this browser does not know.</p>
        : look === "video" ? <video {...src} src={`${to}#t=0.001`} controls playsInline preload="metadata" aria-label={name} /> // from there, or iPhones show nothing until it plays
        : look === "audio" ? <audio {...src} controls preload="metadata" aria-label={name} />
        : look === "image" && <a href={to} target="_blank" rel="noreferrer"><img {...src} alt={name} /></a>}
      <div class="line"><a class="name" href={to} target="_blank" rel="noreferrer">{name}</a><small>{size}</small><a class="button quiet" href={to} download={name} aria-label={`Save ${name}`}>Save</a></div>
    </li>
  );
}

/** What Seraphim shows instead of writing it out. Buttons stay until one is `picked`, also when the person has gone on: the server is told which answer they belong to. */
export function Pieces({ show, workspace, picked, onPick }: { show: Piece[]; workspace: string; picked?: string; onPick: (text: string) => void }) {
  return <>{show.map((p, i) => {
    if (p.kind === "buttons") return <div key={i} class="picks">{p.options.map((o) => <button key={o} type="button" class={o === picked ? "button primary" : "button"} disabled={!!picked} onClick={() => onPick(o)}>{o}</button>)}</div>;
    if (p.kind === "connect") return <Connect key={i} services={p.services} workspace={workspace} onDone={(name) => onPick(`${name} is connected`)} />;
    return (
      <figure key={i}>
        {p.title && <figcaption>{p.title}</figcaption>}
        {p.kind === "rows" ? <Rows rows={p.rows} />
          : p.kind === "files" ? <ul class="cards files">{p.files.map((f) => <File key={f.path} file={f} />)}</ul>
          : p.kind === "diagram" ? <div class="diagram" tabIndex={0} style={{ "--wide": p.wide }}><img src={`data:image/svg+xml,${encodeURIComponent(p.svg)}`} alt={p.title ?? "Diagram"} /></div> // as a picture it runs nothing and loads nothing
          : <dl class="bars">{p.bars.map((b, n) => <div key={n}><dt>{b.name}</dt><dd>{b.text}</dd><i style={{ width: `${(100 * b.value) / (Math.max(...p.bars.map((x) => x.value)) || 1)}%` }} /></div>)}</dl>}
      </figure>
    );
  })}</>;
}
