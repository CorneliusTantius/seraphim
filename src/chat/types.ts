export type Model = { id: string; name: string; thinking: string[] };
export type Sources = Record<string, { name: string; models: Model[]; error?: string }>;
export type Message = { from: "you" | "ai"; text: string; error?: string };
export type Chat = { messages: Message[]; busy: boolean };

/** One conversation. The SDK behind it keeps the history and runs its own loop. */
export type Conversation = {
  send: (text: string, model: string, thinking: string, onText: (part: string) => void, stop: AbortSignal) => Promise<void>;
  close: () => void;
};
/** Where models come from: one SDK, with the logins it already has. */
export type Source = { name: string; models: () => Promise<Model[]>; open: () => Conversation };
