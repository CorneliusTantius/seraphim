import { useEffect } from "preact/hooks";

/** Says which new answers are on the screen: at once, or when the phone is picked up again. */
export function useSeen(ids: number[], onSeen: (ids: number[]) => void) {
  const news = ids.join();
  useEffect(() => {
    const tell = () => { if (news && !document.hidden) onSeen(news.split(",").map(Number)); };
    tell(); document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [news]);
}
