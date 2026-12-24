import { APP } from "../core/app.ts";
import { Refused } from "../core/errors.ts";
import { readJson, saveJson } from "../core/json.ts";
import { providers, split } from "../providers/index.ts";
import type { Conversation, OnText } from "../providers/types.ts";
import { fallbackFor, readSettings } from "../settings/index.ts";
import type { Choice } from "../settings/types.ts";
import { onTask, readTasks, stopTask } from "../tasks/index.ts";
import type { Task } from "../tasks/types.ts";
import { middle } from "../core/text.ts";
import { memoryFor } from "../memory/index.ts";
import { isWorkspace } from "../workspaces/index.ts";
import { leadSetup } from "./lead.ts";
import { readPiece } from "./show.ts";
import type { Chat, Message, Shown } from "./types.ts";

/** One chat for each workspace, by its path. Without any workspace there is one under "". Each goes on after a restart, until the person starts a new one. */
const FILE = "chats.json";
type Saved = { messages: Message[]; model?: string; thinking?: string; session?: string; live?: number[]; ended?: { id: number; text: string; report: string }[] };
const chats = new Map<string, ReturnType<typeof openChat>>();
const save = (): void => saveJson(FILE, Object.fromEntries([...chats].map(([workspace, chat]) => [workspace, chat.saved()])));

function chatOf(workspace: string) {
  let chat = chats.get(workspace);
  if (!chat) chats.set(workspace, (chat = openChat(workspace, { messages: [] })));
  return chat;
}

/** The one a call from the page is about. */
function asked({ workspace }: Record<string, unknown>) {
  const path = typeof workspace === "string" ? workspace : "";
  if (path && !isWorkspace(path)) throw new Refused("That workspace is not in the list anymore");
  return path;
}

for (const [workspace, saved] of Object.entries(readJson<Record<string, Saved>>(FILE, {}))) chats.set(workspace, openChat(workspace, saved));
onTask((task) => chatOf(task.workspace).hear(task));
for (const chat of chats.values()) chat.next();

export function readChat(from: Record<string, unknown>): Chat {
  const workspace = asked(from), chat = chatOf(workspace).read();
  const elsewhere = Object.fromEntries([...chats].flatMap(([path, other]) => { const state = path !== workspace && isWorkspace(path) && other.state(); return state ? [[path, state]] : []; }));
  return { ...chat, elsewhere };
}
/** Starts the answer and returns at once. `about` is the answer whose button was tapped. The page reads the chat again while it grows. */
export function sendMessage(from: Record<string, unknown>): Chat { chatOf(asked(from)).send(from.text, from.about); return readChat(from); }
/** Keeps what was already answered. */
export function stopAnswer(from: Record<string, unknown>): Chat { chatOf(asked(from)).stop(); return readChat(from); }
/** `ids` are the answers that were on the screen. */
export function sawAnswers(from: Record<string, unknown>): Chat { chatOf(asked(from)).saw(from.ids); return readChat(from); }
/** The person is finished with the card of a task, or after all not. */
export function concludeCard(from: Record<string, unknown>): Chat { chatOf(asked(from)).conclude(from.id, from.concluded === true); return readChat(from); }
export function newChat(from: Record<string, unknown>): Chat { chatOf(asked(from)).clear(); return readChat(from); }
export function stopTaskOf(from: Record<string, unknown>): Chat { stopTask(from); return readChat(from); }

function openChat(workspace: string, saved: Saved) {
  let { messages, session, ended = [] } = saved; // `ended` is what finished tasks have to say, kept until it is passed on
  let current: { key: string; conversation: Conversation; id: string; thinking: string } | undefined, running: AbortController | undefined;
  let writing: Message | undefined, queue: { text: string; message: Message }[] = []; // what the person sent while another answer was being written
  const memory = memoryFor(workspace);
  const open = (key: string, about: string) => {
    const conversation = providers[key].open({ ...leadSetup(workspace, memory.start(about), memory.compacted, show), session, onSession: (id) => { if (current?.conversation === conversation) { session = id; save(); } } }); // the person may have started a new chat by then
    return conversation;
  };
  if (saved.model && session) {
    const { key, id } = split(saved.model);
    current = { key, conversation: open(key, messages.findLast((m) => m.from === "you")?.text ?? ""), id, thinking: saved.thinking ?? "" };
  }
  for (const m of messages) if (saved.live?.includes(m.id)) m.error = `${APP.name} was restarted`;

  const taskOf = (m: Message) => m.task && readTasks().find((t) => t.id === m.task!.id);
  const atWork = (m: Message) => { const t = taskOf(m); return !!t && isOn(t) && t.rounds.length - 1 === m.task!.round; };
  const live = () => [writing, ...queue.map((q) => q.message)].flatMap((m) => (m ? [m.id] : []));
  const fill = (from: Message["from"], text: string): Message => ({ id: Math.max(0, ...messages.map((m) => m.id)) + 1, from, text });

  function read() {
    return { messages: messages.map((m): Shown => ({ ...m, task: card(taskOf(m), m.task?.round) })), live: live(), sdk: current?.key };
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
    const { model, thinking } = readSettings();
    if (!model) throw new Refused("Pick a model in Settings first");
    const { key, id } = split(model);
    if (current && current.key !== key) { // each SDK keeps its own history
      if (running) throw new Refused("Still answering the last message");
      clear();
    }
    current = { key, conversation: current?.conversation ?? open(key, text), id, thinking };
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
    const { key, conversation, id, thinking } = current!, stop = (running = new AbortController()), missed = messages.filter((m) => m.aside);
    const onText: OnText = (part, starts) => { message.text += starts && message.text ? `\n\n${part}` : part; };
    writing = message; message.text = "";
    delete message.show; delete message.error; delete message.old; delete message.by;
    save();
    void conversation.send(memory.addTo(missed.length ? `While you could not answer, another model did:\n\n${transcript(missed)}\n\nNow:\n${prompt}` : prompt), id, thinking, onText, stop.signal)
      .then(() => { for (const m of missed) delete m.aside; }, async (e: Error) => {
        const next = fallbackFor(`${key}/${id}`);
        if (!next || stop.signal.aborted) throw e;
        await fallBack(next, prompt, message, onText, stop.signal).catch((also: Error) => { throw new Error(`${e.message}\nThe fallback failed too: ${also.message}`); });
      })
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

  /** Has the fallback write this one answer. One of another SDK cannot read the chat, so it is given the end of it. */
  async function fallBack({ model, thinking }: Choice, prompt: string, message: Message, onText: OnText, stop: AbortSignal) {
    const { key, id } = split(model), again = `${prompt}\n\n(An answer to this was begun and cut off. What it started goes on, so read list_tasks before you start anything.)`;
    message.text = ""; message.by = model; delete message.show;
    if (key === current!.key) return current!.conversation.send(again, id, thinking, onText, stop);
    message.aside = true;
    const other = providers[key].open(leadSetup(workspace, memoryFor(workspace).start(prompt), () => {}, show)), before = transcript(messages.slice(0, messages.indexOf(message)).filter((m) => m.from === "ai" && m.text).slice(-10));
    try { await other.send(before ? `The chat so far:\n\n${before}\n\nNow:\n${again}` : again, id, thinking, onText, stop); } finally { other.close(); }
  }

  /** These answers, each with what it was about. */
  const transcript = (answers: Message[]) => answers.map((m) => `${m.task ? `The card of the task "${card(taskOf(m), m.task.round)?.title}"` : `The person: ${middle(messages[messages.indexOf(m) - 1]?.text ?? "", 1500)}`}\nYour answer: ${middle(m.text, 1500)}`).join("\n\n");

  /** A task is new or goes on, and gets a card, or it ends. */
  function hear(task: Task): void {
    const { error, report } = task.rounds.at(-1)!;
    if (isOn(task)) {
      let at = writing ? messages.indexOf(writing) + 1 : messages.length;
      while (messages[at]?.from === "ai") at++; // under the request it is for, after those that came before it
      messages.splice(at, 0, { ...fill("ai", ""), task: { id: task.id, round: task.rounds.length - 1 } });
      return save();
    }
    const text = note(task);
    if ((task.state !== "stopped" || error) && !ended.some((e) => e.text === text)) ended.push({ id: task.id, text, report: report || error || "" }); // what the person stopped needs no word; a restart can report the same cut off task twice
    save(); queueMicrotask(next); // once all that a restart cut off are in
  }

  /** Has the main agent write the answer on the card of a finished task. */
  function tell() {
    const message = messages.find((m) => ended.some((e) => e.id === m.task?.id) && !atWork(m) && taskOf(m)?.rounds.length === m.task!.round + 1);
    if (!message) return;
    const passing = ended.filter((e) => e.id === message.task!.id), at = messages.indexOf(message), from = messages.findLastIndex((m, i) => i < at && m.from === "you");
    const next = messages.findIndex((m, i) => i > at && m.from === "you"), others = messages.slice(from + 1, next < 0 ? undefined : next).filter((m) => m.task && m !== message).map((m) => `"${card(taskOf(m), m.task!.round)?.title}" (${atWork(m) ? "still at work" : "done"})`);
    if (!current) {
      const { model, thinking } = readSettings();
      if (!model) return;
      const { key, id } = split(model);
      current = { key, conversation: open(key, passing[0].text), id, thinking };
    }
    answer(`A note from ${APP.name}, not from the person.\n\n${passing.map((e) => e.text).join("\n\n")}\n\nNow write the answer on this task's card${from < 0 ? "" : `. They asked: "${messages[from].text}"`}. They have not seen any of the report.
First use show for what is worth looking at: files for what was made and is there to be watched, seen or read, rows for findings, parts or steps, bars for amounts, a diagram for how something works or hangs together, and buttons if there is a likely next step. Then write only the text of the card: 1 to 3 lines that start with "- ", each a very short point of at most 5 words, the answer itself first. Such as "- 882 MB, mostly node_modules". Everything else is in what you show, or left out, such as that nothing was changed. Never mention what is shown or that it can be tapped.${others.length ? `\nOther tasks for the same message have cards of their own, so leave their part out: ${others.join(", ")}. Only if none is still at work and they asked for something that needs all of them together, add that here.` : ""}
If a restart cut the task off, ask whether to go on with it. Because of this note, only start what they already asked for and what had to wait for this.`, message, passing);
  }

  /** What is still at work comes along. */
  function clear() {
    running?.abort();
    current?.conversation.close();
    messages = messages.filter(atWork); ended = []; queue = []; session = current = running = writing = undefined;
    save();
  }

  return {
    read, send, saw, conclude, clear, hear, next, stop: () => running?.abort(),
    state: () => (running || messages.some(atWork) ? "working" as const : messages.some((m) => m.fresh) ? "new" as const : undefined),
    saved: (): Saved => ({ messages, model: current && `${current.key}/${current.id}`, thinking: current?.thinking, session, live: live(), ended }),
  };
}

function isOn(t: Task) { return t.state === "running" || t.state === "waiting"; }

/** As it was in that round: a later one has a card of its own. */
function card(task: Task | undefined, round = 0) {
  if (!task) return;
  const { id, state, rounds } = task, { title = task.title, startedAt, endedAt, error, model, thinking, instead, progress } = rounds[round];
  return { id, title, state: round === rounds.length - 1 ? state : error ? "failed" as const : "done" as const, startedAt, endedAt, model, thinking, instead: instead?.model, progress };
}

function note(t: Task) {
  const r = t.rounds.at(-1)!;
  return `Task ${t.id} "${t.title}"${t.folder ? ` in ${t.folder}` : ""}: ${t.state}\nAsked: ${r.goal}\n${r.error ? `Error: ${r.error}\n` : ""}Report: ${r.report || "none"}`;
}
