import { useState } from "preact/hooks";
import { Modal } from "../../ui/modal/Modal";
import { modules } from "../modules";
import { Accounts, type AccountsProps } from "./Accounts";
import { Agents } from "./Agents";
import { Appearance, type AppearanceProps } from "./Appearance";
import { General, type GeneralProps } from "./General";
import { Workspaces } from "./Workspaces";
import "./settings.css";

/** The app's own tabs. Add a name here and its page below. Those of the modules follow. */
const TABS = ["General", "Workspaces", "Accounts", "Agents", "Appearance"] as const;
export type Tab = (typeof TABS)[number];

export function Settings({ start, workspace, general, accounts, appearance, onClose }: { start: Tab; workspace: string; general: GeneralProps; accounts: AccountsProps; appearance: AppearanceProps; onClose: () => void }) {
  const [tab, setTab] = useState<string>(start), own = modules.flatMap((m) => m.tab ?? []);
  return (
    <Modal title="Settings" onClose={onClose}>
      <div class="settings">
        <nav aria-label="Settings">{[...TABS, ...own.map((t) => t.title)].map((t) => <button key={t} type="button" class="button quiet" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
        <div class="page">
          {tab === "General" && <General {...general} />}
          {tab === "Workspaces" && <Workspaces {...general} />}
          {tab === "Accounts" && <Accounts {...accounts} />}
          {tab === "Agents" && <Agents workspace={workspace} />}
          {tab === "Appearance" && <Appearance {...appearance} />}
          {own.map(({ title, page: Page }) => title === tab && <Page key={title} workspace={workspace} />)}
        </div>
      </div>
    </Modal>
  );
}
