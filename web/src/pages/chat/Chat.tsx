import { useEffect, useRef, useState } from "preact/hooks";
import { APP } from "../../../../src/core/app";
import type { Chat as Saved } from "../../../../src/chat/types";
import type { Account, Model } from "../../../../src/providers/types";
import type { Settings } from "../../../../src/settings/types";
import type { Workspace } from "../../../../src/workspaces/types";
import { Bar } from "../../components/bar/Bar";
import { Icon } from "../../components/icon/Icon";
import { Modal } from "../../components/modal/Modal";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import { isOn } from "./Card";
import { Composer } from "./Composer";
import { Message } from "./Message";
import { modelName, ModelPicker } from "./ModelPicker";
import { Switcher } from "./Switcher";
import "./chat.css";

type Props = { workspace: string; workspaces: Workspace[]; onSwitch: (path: string) => void; settings?: Settings; connected?: Account[]; onPick: (model?: Model, thinking?: string) => Promise<void>; onSettings: (tab?: "Accounts") => void };

/** The chat of one workspace. Another one gets a page of its own, so nothing of this one is left on it. */
export function Chat({ workspace, workspaces, onSwitch, settings, connected, onPick, onSettings }: Props) {
  const { data, error, reload } = usePolling<Saved>(`/api/chat?workspace=${encodeURIComponent(workspace)}`, (chat) => (chat?.live.length ? 300 : chat?.messages.some((m) => isOn(m.task)) ? 1000 : 2000));
  const [sending, setSending] = useState(false), live = data?.live ?? [], busy = sending || !!live.length;
  const [failed, setFailed] = useState(""), [clearing, setClearing] = useState(false);
  const box = useRef<HTMLElement>(null), atEnd = useRef(true);
  const messages = data?.messages ?? [];
  const [seen, setSeen] = useState<number[]>([]); // the answers on the screen
  const fresh = messages.flatMap((m) => (m.fresh ? [m.id] : [])), unseen = fresh.filter((i) => !seen.includes(i)), working = messages.flatMap((m) => (isOn(m.task) && !seen.includes(m.id) ? [m.id] : []));
  const usable = connected ? connected.some((a) => a.models.some((m) => m.id === settings?.model)) : !!settings?.model; // while it loads, trust the last choice
  const none = !!connected && !connected.length, startsOver = !!messages.length && usable && settings!.model.split("/")[0] !== data!.sdk;

  useEffect(() => { // follow the answer, unless the reader scrolled up or just opened something
    let opened = false, room = 0; // how far down it went when the page last looked: what came in since is not the reader scrolling up
    const el = box.current!, note = () => { atEnd.current = Math.min(room, el.scrollHeight - el.clientHeight) - el.scrollTop < 40; };
    const grown = new ResizeObserver(() => { room = el.scrollHeight - el.clientHeight; if (opened) { opened = false; note(); } else if (atEnd.current) el.scrollTop = el.scrollHeight; });
    const click = (e: Event) => { const on = e.target as Element; if (on.closest("summary,.fold") && !on.closest("dialog")) opened = true; };
    el.addEventListener("scroll", note); el.addEventListener("click", click); grown.observe(el); grown.observe(el.firstElementChild!);
    return () => { el.removeEventListener("scroll", note); el.removeEventListener("click", click); grown.disconnect(); };
  }, []);

  useEffect(() => {
    const on = new Set<number>(), look = new IntersectionObserver((all) => { for (const e of all) on[e.isIntersecting ? "add" : "delete"](Number((e.target as HTMLElement).dataset.at)); setSeen([...on]); }, { root: box.current, rootMargin: "-24px 0px" });
    for (const el of box.current!.querySelectorAll("[data-at]")) look.observe(el);
    return () => look.disconnect();
  }, [messages.map((m) => m.id).join()]);
  const news = fresh.filter((i) => seen.includes(i)).join();
  useEffect(() => { // at once, or when the phone is picked up again
    const tell = () => { if (news && !document.hidden) void api("/api/chat/seen", { workspace, ids: news.split(",").map(Number) }).then(reload, () => {}); };
    tell(); document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [news]);
  const jump = () => box.current!.querySelector(`[data-at="${unseen[0] ?? working[0]}"]`)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });

  useEffect(() => { if (!error) setFailed(""); }, [error]); // the server is back
  const call = (path: string, sent = {}) => { setFailed(""); return api<Saved>(path, { ...sent, workspace }).then(() => reload()).then(() => true, (e: Error) => { setFailed(e.message); return false; }); };
  const send = async (text: string, about?: number) => {
    if (none) onSettings("Accounts");
    if (!usable) { setFailed(none ? "" : "Pick a model first"); return false; }
    setSending(true); atEnd.current = true;
    const sent = await call("/api/chat", { text, about });
    setSending(false);
    return sent;
  };
  /** The request the message at `i` belongs to, once every card under it is concluded. The chat leaves it out then, and the popups of its cards show it. */
  const finished = (i: number) => {
    const at = messages.findLastIndex((m, n) => n <= i && m.from === "you"), next = messages.findIndex((m, n) => n > at && m.from === "you"), answers = messages.slice(at + 1, next < 0 ? undefined : next);
    return at >= 0 && answers.length && answers.every((m) => m.concluded) ? messages[at].text : undefined;
  };
  const stop = (id: number) => void call("/api/tasks/stop", { id });

  return (
    <>
      <Bar title={APP.name} beside={!!workspaces.length && <Switcher workspaces={workspaces} workspace={workspace} elsewhere={data?.elsewhere ?? {}} onSwitch={onSwitch} onAdd={() => onSettings()} />}>
        {!!messages.length && <button type="button" class="button quiet" onClick={() => setClearing(true)}><Icon name="plus" />New chat</button>}
        <button type="button" class="button quiet icon" aria-label="Settings" onClick={() => onSettings()}><Icon name="settings" /></button>
      </Bar>
      {clearing && (
        <Modal title="Start a new chat?" onClose={() => setClearing(false)}>
          <p>This clears the current chat, and you can't get it back.{messages.some((m) => isOn(m.task)) && " Tasks still running move to the new chat."}</p>
          <form method="dialog" class="confirm">
            <button class="button">Cancel</button>
            <button class="button primary" onClick={() => void call("/api/chat/new")}>New chat</button>
          </form>
        </Modal>
      )}
      <main ref={box} class="talk" tabIndex={0}>
        <div class="column" role="log" aria-label="Chat" aria-busy={busy}>
          {messages.map((m, i) => <Message key={m.id} message={m} nameOf={(id) => modelName(connected, id)} finished={finished(i)} live={live.includes(m.id)} onPick={(text) => void send(text, m.id)} onStop={stop} onConclude={(concluded) => void call("/api/chat/conclude", { id: m.id, concluded })} />)}
          {data && settings && !messages.length && (
            <div class="empty">
              <h2>{none ? "Connect an account to start" : "What's on your mind?"}</h2>
              {none && <button type="button" class="button primary" onClick={() => onSettings("Accounts")}>Get started</button>}
            </div>
          )}
        </div>
      </main>
      {!!(unseen.length || working.length) && <button type="button" class="button away" onClick={jump}>{[working.length && `${working.length} working`, unseen.length && `${unseen.length} new`].filter(Boolean).join(" · ")}</button>}
      <Composer draft={workspace} busy={busy} note={startsOver ? "This model can't read the current chat, so your next message starts a new one." : ""} problem={failed || error} onSend={send} onStop={() => void call("/api/chat/stop")}>
        {settings && (none ? <button type="button" class="button quiet" onClick={() => onSettings("Accounts")}>Connect an account</button> : <ModelPicker choice={settings} connected={connected} onPick={(m, thinking) => void onPick(m, thinking).then(() => setFailed(""), (e: Error) => setFailed(e.message))} />)}
      </Composer>
    </>
  );
}
