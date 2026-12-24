import { useState } from "preact/hooks";
import type { Account, Model } from "../../../../src/providers/types";
import { type Level, LEVELS, type Settings } from "../../../../src/settings/types";
import { APP } from "../../../../src/core/app";
import { ModelPicker } from "../chat/ModelPicker";

export type What = Level | "fallback";
export type ModelsProps = { settings?: Settings; connected?: Account[]; onPick: (model?: Model, thinking?: string, what?: What) => Promise<void> };

/** Which model does what. */
export function Models({ settings, connected, onPick }: ModelsProps) {
  const [failed, setFailed] = useState("");
  const row = (label: string, what?: What, none?: string) => (
    <div class="row" key={label}>
      <span>{label}</span>
      <span class="picks"><ModelPicker label={label} none={none} connected={connected} choice={what ? settings![what] : settings} onPick={(model, thinking) => { setFailed(""); onPick(model, thinking, what).catch((e: Error) => setFailed(e.message)); }} /></span>
    </div>
  );
  if (!settings || (connected && !connected.length)) return null;
  return (
    <section class="models" aria-label="Models">
      <h3>Models</h3>
      <div>{row("Default")}{row("Fallback", "fallback", "None")}</div>
      <p class="dim">The fallback steps in when a model fails, such as when your plan is used up.</p>
      <h3>For tasks</h3>
      <div>{LEVELS.map((l) => row(l[0].toUpperCase() + l.slice(1), l, `${APP.name} picks`))}</div>
      <p class="dim">You can also name one in the chat, such as "use opus medium".</p>
      {failed && <p class="danger" role="alert">{failed}</p>}
    </section>
  );
}
