import type { Chat } from "../../../../src/agents/chat/types";
import type { Workspace } from "../../../../src/access/workspaces/types";

type Props = { workspaces: Workspace[]; workspace: string; elsewhere: Chat["elsewhere"]; onSwitch: (path: string) => void; onAdd: () => void };

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1) || path;

/** The workspace this chat is for. The light says that another one is at work or has something new; the list says which. */
export function Switcher({ workspaces, workspace, elsewhere, onSwitch, onAdd }: Props) {
  const states = Object.values(elsewhere), light = states.includes("new") ? "done" : states.length ? "running" : "";
  const label = (path: string) => (workspaces.filter((w) => nameOf(w.path) === nameOf(path)).length > 1 ? path : nameOf(path));
  const change = (e: { currentTarget: HTMLSelectElement }) => {
    const { value } = e.currentTarget;
    e.currentTarget.value = workspace; // the page decides what it shows
    if (value) onSwitch(value); else onAdd();
  };
  return (
    <div class="switcher">
      <select class="quiet" aria-label="Workspace" value={workspace} onChange={change}>
        {workspaces.map((w) => <option key={w.path} value={w.path}>{label(w.path)}{elsewhere[w.path] && ` · ${elsewhere[w.path]}`}</option>)}
        <option value="">Add workspace</option>
      </select>
      {light && <i class={`light ${light}`} role="img" aria-label={light === "done" ? "Something new in another workspace" : "Another workspace is working"} />}
    </div>
  );
}
