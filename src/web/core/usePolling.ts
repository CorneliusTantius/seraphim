import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { api } from "./api";

/** Reads `path` now and again every `ms`, which can depend on what it said, while the page is visible. After a failure the last good data stays, next to the error. */
export function usePolling<T>(path: string, ms: number | ((data?: T) => number)) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const asked = useRef(0), shown = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++asked.current;
    const next = await api<T>(path).then((data) => ({ data, error: undefined }), (e: Error) => ({ error: e.message }));
    if (mine < shown.current) return; // a newer answer was faster
    shown.current = mine;
    setState((old) => ({ ...old, ...next }));
  }, [path]);

  const every = typeof ms === "number" ? ms : ms(state.data);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && shown.current === asked.current) void reload(); }, every); // on a slow line they do not pile up
    const back = () => { if (!document.hidden && every <= 60_000) void reload(); }; // at once when a phone wakes up; what is read less often takes the server some work
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", back); };
  }, [reload, every]);

  return { ...state, reload };
}
