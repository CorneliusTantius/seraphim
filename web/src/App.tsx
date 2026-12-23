import { useEffect, useState } from "preact/hooks";
import { APP } from "../../src/core/app";
import type { Settings as Saved } from "../../src/settings/types";
import { Chat } from "./pages/chat/Chat";
import { Bar } from "./components/bar/Bar";
import { usePolling } from "./lib/usePolling";
import { Settings } from "./pages/settings/Settings";

export function App() {
  const { data: settings, reload } = usePolling<Saved>("/api/settings", 60_000);
  const [open, setOpen] = useState(false);
  const title = settings?.title ?? APP.name;
  useEffect(() => { document.title = title; }, [title]);
  return (
    <>
      <Bar title={title} onSettings={() => setOpen(true)} />
      <main><Chat settings={settings} /></main>
      {open && settings && <Settings settings={settings} onSaved={reload} onClose={() => setOpen(false)} />}
    </>
  );
}
