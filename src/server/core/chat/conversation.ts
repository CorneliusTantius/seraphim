import { APP } from "../app.ts";
import { Refused } from "../errors.ts";
import { openParts, type Parts } from "../modules.ts";
import { toldMain } from "../profiles/index.ts";
import { providers, split } from "../providers/index.ts";
import type { Conversation, OnText } from "../providers/types.ts";
import { modelsFor } from "../settings/index.ts";
import type { Choice } from "../settings/types.ts";
import { countMain, readTasks } from "../tasks/index.ts";
import type { Task } from "../tasks/types.ts";
import { middle } from "../text.ts";
import { leadSetup } from "./lead.ts";
import { cardWanted, keptOf, taskNote } from "./prompts.ts";
import { readPiece } from "./show.ts";
import type { Message, Shown } from "./types.ts";

/** `picked` is the model the person chose in this chat. Without one it goes by the settings. */
export type Saved = { messages: Message[]; picked?: Choice; model?: string; thinking?: string; session?: string; live?: number[]; ended?: { id: number; text: string; report: string }[] };

/** The chat of one workspace, as it was `saved`. */
export function openChat(workspace: string, saved: Saved, save: () => void) {
  let { messages, picked, session, ended = [] } = saved; // `ended` is what finished tasks have to say, kept until it is passed on
  let current: { key: string; conversation: Conversation; parts: Parts; id: string; thinking: string; told: string } | undefined, running: AbortController | undefined;
  let writing: Message | undefined, queue: { text: string; message: Message }[] = []; // what the person sent while another answer was being written
  /** The person's last messages, up to the one that is being answered. */
  const wrote = () => messages.slice(0, writing ? messages.indexOf(writing) : undefined).filter((m) => m.from === "you").slice(-3).map((m) => middle(m.text, 1500)).join("\n\n");
  const open = (key: string, about: string) => {
    const parts = openParts({ who: "main", workspace, about }), conversation: Conversation = providers[key].open({
      ...leadSetup(workspace, parts, show, wrote), session,
      tidy: { over: 40_000, keep: () => keptOf(messages.flatMap((m) => (m.task && !messages.some((o) => o.task?.id === m.task!.id && !o.concluded) ? [m.task.id] : []))) },
      onUse: (used) => { if (writing?.task) countMain(writing.task, used); },
      onSession: (id) => { if (current?.conversation === conversation) { session = id; save(); } }, // the person may have started a new chat by then
    });
    return { conversation, parts };
  };
  if (saved.model && session) {
    const { key, id } = split(saved.model);
    current = { key, ...open(key, messages.findLast((m) => m.from === "you")?.text ?? ""), id, thinking: saved.thinking ?? "", told: toldMain(workspace) };
  }
  for (const m of messages) if (saved.live?.includes(m.id)) m.error = `${APP.name} was restarted`;

  const taskOf = (m: Message) => m.task && readTasks().find((t) => t.id === m.task!.id);
  const atWork = (m: Message) => { const t = taskOf(m); return !!t && isOn(t) && t.rounds.length - 1 === m.task!.round; };
  const live = () => [writing, ...queue.map((q) => q.message)].flatMap((m) => (m ? [m.id] : []));
  const fill = (from: Message["from"], text: string): Message => ({ id: Math.max(0, ...messages.map((m) => m.id)) + 1, from, text });

  /** The default of the workspace, unless the person picked another model in this chat. */
  const choice = (): Choice => { const { model, thinking } = picked ?? modelsFor(workspace); return { model, thinking }; };

  function read() {
    return { messages: messages.map((m): Shown => ({ ...m, task: card(taskOf(m), m.task?.round) })), live: live(), sdk: current?.key, choice: choice() };
  }

  /** The person has had these on the screen. */
  function saw(ids: unknown) {
    for (const m of messages) if (Array.isArray(ids) && ids.includes(m.id)) delete m.fresh;
    save();
  }

  function conclude(id: unknown, concluded: boolean) {
    const message = messages.find((m) => m.id === id && m.task);
    if (!message || atWork(message)) throw new Refused("There is no finished task to conclude");
    message.concluded = concluded || undefined;
    save();
  }

  /** Puts something under the answer that is being written. */
  async function show(values: Record<string, string | undefined>) {
    const piece = await readPiece(values, workspace);
    if (!writing) throw new Refused("There is no answer to show it under");
    const all = (writing.show ??= []), last = all.findIndex((p) => p.kind === "buttons");
    if (piece.kind !== "buttons" && all.filter((p) => p.kind !== "buttons").length > 1) throw new Refused("Two things are enough for one answer, next to buttons. Leave out the rest");
    all.splice(piece.kind === "buttons" || last < 0 ? all.length : last, 0, piece); // the answer to a question comes last
    return writing.task ? "It will be there when the person opens the card. Now write the 1 to 3 short points of the card." : "It will be under your text. Now write that text once: one short sentence, at most 15 words, without what is shown.";
  }

  function send(text: unknown, about?: unknown) {
    if (typeof text !== "string" || !text.trim()) throw new Refused("Write a message first");
    const { model, thinking } = choice();
    if (!model) throw new Refused("Pick a model first");
    const { key, id } = split(model);
    if (current && current.key !== key) { // each SDK keeps its own history
      if (running) throw new Refused("Still answering the last message");
      const kept = picked; clear(); picked = kept;
    }
    if (current && session && !running && current.told !== toldMain(workspace)) { current.conversation.close(); current = undefined; } // it goes on in the same session, by the profiles as they are now
    current = { ...(current ?? { ...open(key, text), told: toldMain(workspace) }), key, id, thinking };
    const busy = live();
    for (const m of messages) if (m.from === "ai" && !m.fresh && !busy.includes(m.id) && !atWork(m)) m.old = true;
    const tapped = messages.find((m) => m.id === about && m.from === "ai");
    if (tapped) tapped.picked = text;
    messages.push(fill("you", text)); const message = fill("ai", ""); messages.push(message);
    queue.push({ text: tapped ? `${text}\n\n(A tap on a button under this answer of yours: "${middle(tapped.text, 600)}")` : text, message });
    save();
    next();
  }

  /** One answer at a time. The person goes first, then what finished tasks have to say. */
  function next() {
    if (running) return;
    const first = queue.shift();
    if (first) answer(first.text, first.message); else tell();
  }

  /** `passing` are the reports in the prompt. The person never sees those, so they stand in when the answer about them fails. */
  function answer(prompt: string, message: Message, passing: typeof ended = []) {
    const { conversation, parts, id, thinking } = current!, stop = (running = new AbortController());
    const onText: OnText = (part, starts) => { message.text += starts && message.text ? `\n\n${part}` : part; };
    writing = message; message.text = "";
    delete message.show; delete message.error; delete message.old;
    save();
    void conversation.send(parts.addTo(prompt), id, thinking, onText, stop.signal)
      .catch((e: Error) => { if (!stop.signal.aborted) message.error = e.message; })
      .finally(() => {
        if (running !== stop) return; // a new chat
        if (!message.text) message.text = passing.map((e) => e.report).join("\n\n");
        const said = message.text || message.show || message.error, cards = messages[messages.indexOf(message) + 1]?.task;
        if (cards && !message.task && !message.show && !message.error && /^((I['’]ve |I have )?started\b[^.?!\n]*\W*)?$/i.test(message.text)) messages = messages.filter((m) => m !== message); // the cards under it say so already
        else if (said || !message.task) message.fresh = true;
        running = writing = undefined; ended = ended.filter((e) => !passing.includes(e));
        save(); next();
      });
  }

  /** A task is new or goes on, and gets a card, or it ends. */
  function hear(task: Task): void {
    const { error, report } = task.rounds.at(-1)!;
    if (isOn(task)) {
      let at = writing ? messages.indexOf(writing) + 1 : messages.length;
      while (messages[at]?.from === "ai") at++; // under the request it is for, after those that came before it
      messages.splice(at, 0, { ...fill("ai", ""), task: { id: task.id, round: task.rounds.length - 1 } });
      return save();
    }
    const text = taskNote(task);
    if ((task.state !== "stopped" || error) && !ended.some((e) => e.text === text)) ended.push({ id: task.id, text, report: report || error || "" }); // what the person stopped needs no word; a restart can report the same cut off task twice
    save(); queueMicrotask(next); // once all that a restart cut off are in
  }

  /** Has the main agent write the answer on the card of a finished task. */
  function tell() {
    const message = messages.find((m) => ended.some((e) => e.id === m.task?.id) && !atWork(m) && taskOf(m)?.rounds.length === m.task!.round + 1);
    if (!message) return;
    const passing = ended.filter((e) => e.id === message.task!.id), at = messages.indexOf(message);
    const from = messages.findLastIndex((m, i) => i < at && m.from === "you"), next = messages.findIndex((m, i) => i > at && m.from === "you");
    const others = messages.slice(from + 1, next < 0 ? undefined : next).filter((m) => m.task && m !== message)
      .map((m) => `"${card(taskOf(m), m.task!.round)?.title}" (${atWork(m) ? "still at work" : "done"})`);
    if (!current) {
      const { model, thinking } = choice();
      if (!model) return;
      const { key, id } = split(model);
      current = { key, ...open(key, passing[0].text), id, thinking, told: toldMain(workspace) };
    }
    answer(cardWanted(passing.map((e) => e.text), from < 0 ? "" : messages[from].text, others), message, passing);
  }

  /** What is still at work comes along. */
  function clear() {
    running?.abort();
    current?.conversation.close();
    messages = messages.filter(atWork); ended = []; queue = []; picked = session = current = running = writing = undefined;
    save();
  }

  return {
    read, send, pick: (next: Choice) => { picked = next; save(); }, saw, conclude, clear, hear, next, stop: () => running?.abort(),
    state: () => (running || messages.some(atWork) ? "working" as const : messages.some((m) => m.fresh) ? "new" as const : undefined),
    saved: (): Saved => ({ messages, picked, model: current && `${current.key}/${current.id}`, thinking: current?.thinking, session, live: live(), ended }),
  };
}

function isOn(t: Task) { return t.state === "running" || t.state === "waiting"; }

/** As it was in that round: a later one has a card of its own. */
function card(task: Task | undefined, round = 0) {
  if (!task) return;
  const { id, state, rounds, profile } = task, { title = task.title, startedAt, endedAt, error, model, thinking, progress, used } = rounds[round];
  return { id, title, state: round === rounds.length - 1 ? state : error ? "failed" as const : "done" as const, startedAt, endedAt, profile, model, thinking, progress, used };
}
