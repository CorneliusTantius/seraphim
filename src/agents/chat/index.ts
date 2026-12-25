import { checkChoice } from "../../access/providers/index.ts";
import { isWorkspace } from "../../access/workspaces/index.ts";
import { Refused } from "../../core/errors.ts";
import { readJson, saveJson } from "../../core/json.ts";
import type { Choice } from "../../settings/types.ts";
import { onTask, stopTask } from "../tasks/index.ts";
import { openChat, type Saved } from "./conversation.ts";
import type { Chat } from "./types.ts";

/** One chat for each workspace, by its path. Without any workspace there is one under "". Each goes on after a restart, until the person starts a new one. */
const FILE = "chats.json";
const chats = new Map<string, ReturnType<typeof openChat>>();
const save = (): void => saveJson(FILE, Object.fromEntries([...chats].map(([workspace, chat]) => [workspace, chat.saved()])));

function chatOf(workspace: string) {
  let chat = chats.get(workspace);
  if (!chat) chats.set(workspace, (chat = openChat(workspace, { messages: [] }, save)));
  return chat;
}

/** The one a call from the page is about. */
function asked({ workspace }: Record<string, unknown>) {
  const path = typeof workspace === "string" ? workspace : "";
  if (path && !isWorkspace(path)) throw new Refused("That workspace is not in the list anymore");
  return path;
}

for (const [workspace, saved] of Object.entries(readJson<Record<string, Saved>>(FILE, {}))) chats.set(workspace, openChat(workspace, saved, save));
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
/** Which model answers in this chat. The settings stay as they are. */
export async function pickChatModel({ model, thinking, ...from }: Record<string, unknown>): Promise<Chat> {
  await checkChoice(model, thinking);
  chatOf(asked(from)).pick({ model, thinking } as Choice);
  return readChat(from);
}
export function newChat(from: Record<string, unknown>): Chat { chatOf(asked(from)).clear(); return readChat(from); }
export function stopTaskOf(from: Record<string, unknown>): Chat { stopTask(from); return readChat(from); }
