import { useState } from "preact/hooks";
import { Models, type ModelsProps } from "./Models";
import { Workspaces } from "./Workspaces";

export type GeneralProps = ModelsProps & { onTasks: (tasks: number) => Promise<void> };

/** Which models are used, how tasks run, and where they may work. */
export function General({ settings, onTasks, ...models }: GeneralProps) {
  const [failed, setFailed] = useState("");
  const change = (e: { currentTarget: HTMLSelectElement }) => { setFailed(""); onTasks(Number(e.currentTarget.value)).catch((x: Error) => setFailed(x.message)); };
  return (
    <>
      <Models settings={settings} {...models} />
      <hr />
      <label class="row"><h3>Tasks at once</h3>
        {settings && <select class="short" value={settings.tasks} onChange={change}>{Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>}
      </label>
      <p class="dim">More than this wait in line. Each one at work uses your plan.</p>
      {failed && <p class="danger" role="alert">{failed}</p>}
      <hr />
      <Workspaces settings={settings} {...models} />
    </>
  );
}
