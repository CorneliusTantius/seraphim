import type { Skill } from "../../../server/modules/skills/types";
import { Kept, used } from "../../core/settings/Kept";
import { Icon } from "../../ui/icon/Icon";
import { Markdown } from "../../ui/markdown/Markdown";

export const Skills = () => <Kept<Skill> title="Skills" about="Guides for work that comes up again, written after tasks that went well. With one, a lighter model can do the next." empty="Nothing yet. You can also tell Seraphim to make a finished task a skill."
  url="/api/skills" idOf={({ name, workspace }) => ({ name, workspace })} nameOf={(s) => s.name} show={(s) => (
    <details>
      <summary><Icon name="open" /><span><b>{s.name}</b><small class="dim">{s.description}</small>{!!s.scores.length && <small>{used(s.scores)}</small>}</span></summary>
      <div class="guide">{!!s.scores.length && <p class="dim">Last time {s.scores.at(-1)!.score} of 5. {s.scores.at(-1)!.why}</p>}<Markdown text={s.text} /></div>
    </details>
  )} />;
