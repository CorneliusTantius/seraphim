export type Message = { from: "you" | "ai"; text: string; error?: string };
export type Chat = { messages: Message[]; busy: boolean };
