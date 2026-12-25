import type { Account, Model } from "../../../server/core/providers/types";
import type { Choice } from "../../../server/core/settings/types";

type Props = { choice?: Choice; connected?: Account[]; label?: string; none?: string; onPick: (choice: Choice) => void };

/** This model, thinking as long as the one `before` if it can. Without a model nothing is picked. */
export const choose = (model?: Model, before = ""): Choice => ({ model: model?.id ?? "", thinking: [before, "medium", model?.thinking[0]].find((t) => t && model?.thinking.includes(t)) ?? "" });

/** As people know it, or the end of its id while the list loads or once it is gone. */
export const modelName = (connected: Account[] | undefined, id: string) => connected?.flatMap((a) => a.models).find((m) => m.id === id)?.name ?? id.slice(id.lastIndexOf("/") + 1);

/** A model, and how long it thinks. `connected` is missing while it loads. With `none` it can also be left open, and that is what this is called then. */
export function ModelPicker({ choice, connected, label = "", none, onPick }: Props) {
  const models = connected?.flatMap((a) => a.models) ?? [], now = models.find((m) => m.id === choice?.model), named = (what: string) => (label ? `${label}: ${what}` : what);
  const missing = choice?.model ? modelName(connected, choice.model) : none ?? "Pick a model";
  return (
    <>
      <select class="quiet" aria-label={named("Model")} value={now?.id ?? ""} disabled={!connected} onChange={(e) => onPick(choose(models.find((m) => m.id === e.currentTarget.value), choice?.thinking))}>
        {!now && (choice?.model || !none) && <option value="" disabled hidden selected>{missing}</option>}
        {none && <option value={now || !choice?.model ? "" : "none"}>{none}</option>}
        {connected?.map((a) => <optgroup key={a.id} label={`${a.provider} · ${a.way}`}>{a.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}
      </select>
      {now && now.thinking.length > 1 && (
        <select class="quiet" aria-label={named("Thinking")} value={choice!.thinking} onChange={(e) => onPick({ model: now.id, thinking: e.currentTarget.value })}>
          <optgroup label="Thinking">{now.thinking.map((t) => <option key={t} value={t}>{t}</option>)}</optgroup>
        </select>
      )}
    </>
  );
}
