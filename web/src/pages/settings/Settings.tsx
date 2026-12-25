import { useState } from "preact/hooks";
import { Modal } from "../../components/modal/Modal";
import { Accounts, type AccountsProps } from "./Accounts";
import { Agents } from "./Agents";
import { Connections } from "./Connections";
import { General, type GeneralProps } from "./General";
import { Memories, Skills } from "./Kept";
import { Workspaces } from "./Workspaces";
import "./settings.css";

/** One tab per subject. Add its name here and its page below. */
const TABS = ["General", "Workspaces", "Accounts", "Connections", "Agents", "Memory", "Skills"] as const;
export type Tab = (typeof TABS)[number];

export function Settings({ start, workspace, general, accounts, onClose }: { start: Tab; workspace: string; general: GeneralProps; accounts: AccountsProps; onClose: () => void }) {
  const [tab, setTab] = useState(start);
  return (
    <Modal title="Settings" onClose={onClose}>
      <div class="settings">
        <nav aria-label="Settings">{TABS.map((t) => <button key={t} type="button" class="button quiet" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
        <div class="page">
          {tab === "General" && <General {...general} />}
          {tab === "Workspaces" && <Workspaces {...general} />}
          {tab === "Accounts" && <Accounts {...accounts} />}
          {tab === "Connections" && <Connections workspace={workspace} />}
          {tab === "Agents" && <Agents workspace={workspace} />}
          {tab === "Memory" && <Memories />}
          {tab === "Skills" && <Skills />}
        </div>
      </div>
    </Modal>
  );
}
