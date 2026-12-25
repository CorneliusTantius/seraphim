import { useEffect, useState } from "preact/hooks";
import type { Account } from "../../src/access/providers/types";
import type { Choice, Settings as Saved, What } from "../../src/settings/types";
import type { Workspace } from "../../src/access/workspaces/types";
import { api } from "./lib/api";
import { usePolling } from "./lib/usePolling";
import { Chat } from "./pages/chat/Chat";
import { choose } from "./pages/chat/ModelPicker";
import { Settings, type Tab } from "./pages/settings/Settings";

export type Found = { accounts: Account[]; errors: string[] };

export function App() {
  const { data: settings, reload } = usePolling<Saved>("/api/settings", 60_000);
  const accounts = usePolling<Found>("/api/accounts", (found) => (found ? 3_600_000 : 5000)); // each look starts a program on the server, so it is mostly read again when Settings opens or closes
  const spaces = usePolling<Workspace[]>("/api/workspaces", 60_000);
  const [picked, setPicked] = useState(() => localStorage.getItem("workspace") ?? ""); // each device may look at another one
  const workspace = !spaces.data || spaces.data.some((w) => w.path === picked) ? picked : (spaces.data[0]?.path ?? "");
  const [open, setOpen] = useState<Tab>();
  const show = (tab?: Tab) => { setOpen(tab); void accounts.reload(); void spaces.reload(); };

  const connected = accounts.data?.accounts.filter((a) => a.connected), first = connected?.flatMap((a) => a.models)[0];
  const pick = async (choice: Choice, what?: What, path?: string) => { await api("/api/settings", { ...choice, what, workspace: path }); await reload(); };
  useEffect(() => { if (settings && !settings.model && first) void pick(choose(first)).catch(() => {}); }, [settings, first?.id]); // only the very first time: later on another account may cost money

  return (
    <>
      {(spaces.data || spaces.error || picked) && <Chat key={workspace} workspace={workspace} workspaces={spaces.data ?? []} onSwitch={(path) => { localStorage.setItem("workspace", path); setPicked(path); }} connected={connected} onSettings={(tab) => show(tab ?? "General")} />}
      {open && <Settings start={open} workspace={workspace} general={{ settings, connected, onPick: pick, onTasks: async (tasks) => { await api("/api/settings", { tasks }); await reload(); } }} accounts={accounts} onClose={() => show()} />}
    </>
  );
}
