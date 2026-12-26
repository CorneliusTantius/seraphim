import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Opened, Written } from "../../../server/modules/terminal/types";
import { api } from "../../core/api";

/** What a phone's keyboard does not have. */
const KEYS = [["Ctrl C", "\x03"], ["Tab", "\t"], ["Esc", "\x1b"], ["↑", "\x1b[A"], ["↓", "\x1b[B"], ["←", "\x1b[D"], ["→", "\x1b[C"]];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Screen({ workspace }: { workspace: string }) {
  const host = useRef<HTMLDivElement>(null), term = useRef<Terminal>(null), [problem, setProblem] = useState("");
  useEffect(() => {
    const look = getComputedStyle(host.current!), color = (name: string) => look.getPropertyValue(`--${name}`).trim(), touch = matchMedia("(pointer:coarse)").matches;
    const t = new Terminal({
      fontFamily: look.fontFamily, fontSize: touch ? 12 : 13, cursorBlink: true, minimumContrastRatio: 4.5,
      theme: { background: color("bg"), foreground: color("fg"), cursor: color("accent"), cursorAccent: color("bg"), selectionBackground: color("line-lit"), red: color("danger"), green: color("good"), yellow: color("busy") },
    }), fit = new FitAddon();
    let gone = false, id = "", keys = "", sending = false, replaying = false;
    const fail = (e: Error) => { if (!gone) setProblem(e.message); };

    const run = async () => {
      id = "";
      const opened = await api<Opened>("/api/terminal", { workspace, cols: t.cols, rows: t.rows });
      t.reset(); id = opened.id; setProblem("");
      for (let at = 0; !gone;) {
        const news = await api<Written>(`/api/terminal?${new URLSearchParams({ workspace, id, from: String(at) })}`).catch(async (e: Error) => { fail(e); await sleep(1000); });
        if (gone || !news) continue;
        setProblem("");
        replaying = at < opened.old; // what programs asked back then was answered then
        await new Promise<void>((done) => t.write(news.text, done));
        replaying = false; at = news.at;
        if (news.over) { id = ""; t.write("\r\n\x1b[2mEnded. Press Enter for a new one.\x1b[0m"); return; }
      }
    };
    /** In the order they were typed, so one after the other. */
    const send = async () => {
      if (sending) return;
      sending = true;
      while (keys && id) { const some = keys.slice(0, 2000); keys = keys.slice(2000); await api("/api/terminal/keys", { workspace, id, keys: some }).catch(fail); }
      sending = false;
    };
    t.onData((typed) => { if (replaying) return; if (id) { keys += typed; void send(); } else if (typed === "\r") void run().catch(fail); });
    t.onResize(({ cols, rows }) => { if (id) void api("/api/terminal/size", { workspace, id, cols, rows }).catch(() => {}); });

    t.loadAddon(fit); t.open(host.current!); fit.fit(); term.current = t;
    if (!touch) { t.textarea!.autofocus = true; t.focus(); } // the first for a popup that only opens after this. On a phone it would bring up the keyboard
    // It does not scroll under a finger by itself. A program that fills the screen gets it as a wheel, one line at a time.
    let finger = 0;
    const screen = t.element!.querySelector(".xterm-screen")!;
    host.current!.addEventListener("touchstart", (e) => { finger = e.touches[0].clientY; }, { passive: true });
    host.current!.addEventListener("touchmove", (e) => {
      const { clientX, clientY } = e.touches[0], line = screen.clientHeight / t.rows, lines = Math.trunc((finger - clientY) / line);
      finger -= lines * line;
      if (t.buffer.active.type === "normal") t.scrollLines(lines);
      else for (let i = 0; i < Math.abs(lines); i++) screen.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.sign(lines), deltaMode: 1, clientX, clientY, bubbles: true, cancelable: true }));
    }, { passive: true });
    const sized = new ResizeObserver(() => fit.fit());
    sized.observe(host.current!);
    void run().catch(fail);
    return () => { gone = true; sized.disconnect(); t.dispose(); };
  }, []);
  return (
    <>
      <div ref={host} class="screen" />
      {problem && <p class="danger" role="alert">{problem}</p>}
      <div class="keys">{KEYS.map(([name, sent]) => <button key={name} type="button" class="button" onPointerDown={(e) => e.preventDefault()} onClick={() => term.current!.input(sent)}>{name}</button>)}</div>
    </>
  );
}
