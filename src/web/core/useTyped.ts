import { useEffect, useRef, useState } from "preact/hooks";

/** Lets text that arrives in lumps flow in evenly. Text that is already complete shows at once. */
export function useTyped(text: string, live: boolean) {
  const [shown, setShown] = useState(live && !matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : Infinity);
  const last = useRef(0);
  useEffect(() => {
    if (shown >= text.length) return;
    const id = requestAnimationFrame((now) => {
      const part = Math.min(now - last.current, 100) / (live ? 250 : 100); // by time, not by frame, or a slow phone falls behind; a finished answer hurries
      last.current = now;
      setShown((n) => n + Math.max(2, Math.ceil((text.length - n) * part)));
    });
    return () => cancelAnimationFrame(id);
  }, [text, shown, live]);
  return text.slice(0, shown);
}
