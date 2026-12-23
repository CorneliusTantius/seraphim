import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { api } from "./api";

/** Reads `path` now and again every `ms` while the page is visible. After a failure the last good data stays, next to the error. */
export function usePolling<T>(path: string, ms: number) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const wanted = useRef(path);
  wanted.current = path;

  const reload = useCallback(async () => {
    const next = await api<T>(path).then((data) => ({ data, error: undefined }), (e: Error) => ({ error: e.message }));
    if (wanted.current === path) setState((old) => ({ path, data: old.path === path ? old.data : undefined, ...next })); // a late answer for another path is dropped
  }, [path]);

  useEffect(() => {
    void reload();
    const id = setInterval(() => { if (!document.hidden) void reload(); }, ms);
    return () => clearInterval(id);
  }, [reload, ms]);

  return { ...(state.path === path ? state : { data: undefined, error: undefined }), reload };
}
