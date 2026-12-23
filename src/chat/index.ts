import { Refused } from "../core/errors.js";
import { providers } from "../providers/index.js";
import type { Conversation } from "../providers/types.js";
import { readSettings } from "../settings/index.js";
import type { Chat, Message } from "./types.js";

// shortcut: one chat, kept in memory, so a server restart clears it; save it once there is a list of chats.
let messages: Message[] = [], current: { provider: string; conversation: Conversation } | undefined, running: AbortController | undefined;

export const readChat = (): Chat => ({ messages, busy: !!running });

/** Starts the answer and returns at once. The page reads the chat again while it grows. */
export function sendMessage({ text }: Record<string, unknown>): Chat {
  if (typeof text !== "string" || !text.trim()) throw new Refused("Write a message first");
  if (running) throw new Refused("Still answering the last message");
  const { provider, model, thinking } = readSettings();
  if (!model || !Object.hasOwn(providers, provider)) throw new Refused("Pick a model in Settings first");
  if (current && current.provider !== provider) newChat(); // each SDK keeps its own history
  const { conversation } = (current ??= { provider, conversation: providers[provider].open() });
  const answer: Message = { from: "ai", text: "" }, stop = (running = new AbortController());
  messages.push({ from: "you", text }, answer);
  void conversation.send(text, model, thinking, (part) => { answer.text += part; }, stop.signal)
    .catch((e: Error) => { if (!stop.signal.aborted) answer.error = e.message; })
    .finally(() => { if (running === stop) running = undefined; });
  return readChat();
}

/** Keeps what was already answered. */
export function stopAnswer(): Chat {
  running?.abort();
  return readChat();
}

export function newChat(): Chat {
  running?.abort();
  current?.conversation.close();
  messages = []; current = running = undefined;
  return readChat();
}
