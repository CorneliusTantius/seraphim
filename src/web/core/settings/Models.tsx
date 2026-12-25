import { useState } from "preact/hooks";
import { APP } from "../../../server/core/app";
import type { Account } from "../../../server/core/providers/types";
import { type Choice, CREW, LEVELS, type Settings, type What } from "../../../server/core/settings/types";
import { modelName, ModelPicker } from "../chat/ModelPicker";

export type ModelsProps = { settings?: Settings; connected?: Account[]; onPick: (choice: Choice, what?: What, workspace?: string) => Promise<void> };

/** Which model does what: the main ones, or those of one `workspace`, which follow the main ones until they are changed. */
export function Models({ settings, connected, onPick, workspace }: ModelsProps & { workspace?: string }) {
  const [failed, setFailed] = useState("");
  if (!settings || (connected && !connected.length)) return null;
  const main = (what: What) => (what === "default" ? settings : settings[what]), own = workspace ? settings.own?.[workspace] ?? {} : undefined;
  const row = (what: What) => {
    const label = !own && what === "default" ? "Model" : what[0].toUpperCase() + what.slice(1), usual = main(what), auto = CREW.some((c) => c === what) ? "Same as the task" : `${APP.name} picks`, none = own ? `Main: ${usual?.model ? `${modelName(connected, usual.model)}${usual.thinking && ` ${usual.thinking}`}` : auto}` : what === "default" ? undefined : auto;
    return (
      <div class="row" key={what}>
        <span>{label}</span>
        <span class="picks"><ModelPicker label={label} none={none} connected={connected} choice={own ? own[what] : usual} onPick={(choice) => { setFailed(""); onPick(choice, what, workspace).catch((e: Error) => setFailed(e.message)); }} /></span>
      </div>
    );
  };
  const error = failed && <p class="danger" role="alert">{failed}</p>;
  if (own) return <div class="models own" role="group" aria-label="Models">{(["default", ...LEVELS] as const).map(row)}{error}</div>;
  return (
    <section class="models" aria-label="Models">
      <h3>Default</h3>
      <div>{row("default")}</div>
      <p class="dim">Every chat uses it, unless you pick another one in that chat.</p>
      <hr />
      <h3>For tasks</h3>
      <div>{LEVELS.map(row)}</div>
      <p class="dim">You can also name one in the chat, such as "use opus medium".</p>
      <hr />
      <h3>After a task</h3>
      <div>{CREW.map(row)}</div>
      <p class="dim">The judge scores it, the librarian keeps what is worth remembering, and the builder improves skills and agents.</p>
      {error}
    </section>
  );
}
