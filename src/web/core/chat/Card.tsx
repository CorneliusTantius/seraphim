import type { ComponentChildren } from "preact";
import type { TaskCard } from "../../../server/core/chat/types";
import { Icon } from "../../ui/icon/Icon";
import { isOn } from "./cards";

const words = { waiting: "Waiting", running: "Working", done: "Done", failed: "Failed", stopped: "Stopped" };
export const long = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`; };
/** Nothing for one that a restart cut off: nobody saw when it ended. */
const lasted = ({ startedAt, endedAt, state }: TaskCard) => (state === "waiting" || (!endedAt && state !== "running") ? "" : ` · ${long((endedAt ?? Date.now()) - startedAt)}`);

/** How a task goes, in a word or two. */
export const how = (task: TaskCard) => `${words[task.state]}${lasted(task)}`;

/** How far one at work is, and who does it. */
export const Far = ({ task, by }: { task: TaskCard; by: string }) => (
  <div class="far">
    {task.progress && <span class="steps" role="img" aria-label={`Step ${task.progress.step} of ${task.progress.of}`}>{Array.from({ length: task.progress.of }, (_, i) => <i key={i} class={i + 1 < task.progress!.step ? "on" : i + 1 === task.progress!.step ? "now" : ""} />)}</span>}
    <span>{task.progress?.doing || "Getting started"}</span><small>{by}</small>
  </div>
);

type Props = { at: number; task: TaskCard; by: string; concluded?: boolean; onOpen: () => void; onStop: () => void; children?: ComponentChildren };

/** One task: what it is, how it goes, and then how its answer starts. A tap opens the rest. One the person has `concluded` is a single line. While it is at work it says how far that is and which agent and model do it, and a tap shows what its agent is doing. */
export function Card({ at, task, by, concluded, onOpen, onStop, children }: Props) {
  const see = !children && isOn(task);
  const line = <><i class={`light ${task.state}`} />{see ? <button type="button" class="see" aria-haspopup="dialog" onClick={onOpen}><b>{task.title}</b></button> : <b>{task.title}</b>}<small>{concluded ? "Concluded" : how(task)}</small></>;
  return (
    <section class={concluded ? "message ai card concluded" : "message ai card"} data-at={at} aria-label={task.title}>
      {children ? <button type="button" class="face" aria-haspopup="dialog" onClick={onOpen}><span class="top">{line}<Icon name="open" /></span>{!concluded && <span class="peek">{children}</span>}</button>
        : <div class="top">{line}{isOn(task) && <button type="button" class="button quiet" aria-label={`Stop: ${task.title}`} onClick={onStop}>Stop</button>}</div>}
      {task.state === "running" && <Far task={task} by={by} />}
    </section>
  );
}
