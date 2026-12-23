import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Chat as Saved } from "../../../../src/chat/types";
import type { Settings } from "../../../../src/settings/types";
import { Card } from "../../components/card/Card";
import { api } from "../../lib/api";
import { usePolling } from "../../lib/usePolling";
import "./chat.css";

export function Chat({ settings }: { settings?: Settings }) {
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = usePolling<Saved>("/api/chat", busy ? 300 : 5000);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState("");
  const body = useRef<HTMLDivElement>(null), atEnd = useRef(true);
  const messages = data?.messages ?? [];

  useEffect(() => setBusy(!!data?.busy), [data?.busy]);
  useEffect(() => { // follow the answer, unless the reader scrolled up
    const box = body.current!, note = () => { atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40; };
    box.addEventListener("scroll", note);
    return () => box.removeEventListener("scroll", note);
  }, []);
  useLayoutEffect(() => { if (atEnd.current) body.current!.scrollTop = body.current!.scrollHeight; }, [data]);

  const call = (path: string, sent = {}) => { setFailed(""); return api<Saved>(path, sent).then(() => { void reload(); return true; }, (e: Error) => { setFailed(e.message); return false; }); };
  const send = async () => {
    if (busy || !text.trim()) return;
    setBusy(true); atEnd.current = true;
    if (await call("/api/chat", { text })) setText(""); else setBusy(false);
  };
  const problem = failed || error;

  return (
    <Card title="Chat" body={body} status={settings && (settings.model ? [settings.model, settings.thinking].filter(Boolean).join(" · ") : "No model picked")}
      actions={<button type="button" class="button small" disabled={!messages.length} onClick={() => void call("/api/chat/new")}>New chat</button>}
      footer={
        <form class="ask" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {problem && <p class="down" role="alert">{problem}</p>}
          <textarea aria-label="Message" placeholder="Message" rows={2} value={text} onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); } }} />
          {busy ? <button key="stop" type="button" class="button" onClick={() => void call("/api/chat/stop")}>Stop</button>
            : <button key="send" type="submit" class="button" disabled={!text.trim()}>Send</button>}
        </form>
      }>
      {messages.map((m, i) => (
        <div key={i} class={`message ${m.from}`}>
          {m.text || (m.error ? "" : busy && i === messages.length - 1 ? <span class="dim working">Thinking</span> : <span class="dim">Stopped</span>)}
          {m.error && <p class="down">{m.error}</p>}
        </div>
      ))}
    </Card>
  );
}
