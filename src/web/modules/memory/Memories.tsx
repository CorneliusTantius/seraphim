import type { Memory } from "../../../server/modules/memory/types";
import { Kept } from "../../core/settings/Kept";
import "./memory.css";

export const Memories = () => <Kept<Memory> folded title="Memory" about="What agents remember. Each workspace has its own, and all of them get the shared ones. After each task a judge looks which ones helped and which are wrong." empty="Nothing yet. Tell Seraphim to remember something."
  url="/api/memories" idOf={({ id }) => ({ id })} nameOf={(m) => m.text} show={(m) => <div class="fact"><p>{m.text}</p>{!!m.helped && <small class="dim">Helped {m.helped === 1 ? "once" : `${m.helped} times`}</small>}{m.wrong && <small class="danger">May be wrong: {m.wrong}</small>}</div>} />;
