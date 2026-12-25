export type Model = { id: string; name: string; thinking: string[] };
/** One way to reach a provider's models: an account or a key. `models` stays empty until it is connected. */
export type Account = { id: string; provider: string; way: string; connected: boolean; models: Model[] };
/** How much of a plan is used up, in percent, until it starts again at `resetsAt`. */
export type Limit = { account: string; name: string; used: number; resetsAt?: number };

export type Link = { url: string; label: string };
export type Field = { label: string; secret?: boolean; optional?: boolean; placeholder?: string; value?: string };
/** Either fields to fill in, or options to pick one from. `error` says what was wrong with the last answer. */
export type Question = { fields?: Field[]; message?: string; options?: { id: string; label: string }[]; error?: string };
/** How a sign-in talks to the person. An answer has one value per field, or the id of the picked option. `until` takes a question back once it no longer matters. */
export type Talk = { signal: AbortSignal; show: (message: string, links?: Link[]) => void; ask: (question: Question, until?: AbortSignal) => Promise<string[]> };

/** Something the model can call. Every value is text; what `run` returns, or throws, goes back to the model. */
export type Tool = { name: string; description: string; fields: Record<string, { about: string; optional?: boolean }>; run: (values: Record<string, string | undefined>) => Promise<string> };
/** `tools` is either the app's own list, or "coding" for a shell and nothing else. It starts in `folder` and reaches `area`, the workspace around it, but nothing else in the home folder save for looking into the folders in `reads`. */
/** `also` are tools of the app that a shell gets beside it. `onStep` hears each command, starting with "$ ", and then what came out of it, both with the id of the `call`, since several can run at once. `onCompact` hears that the SDK has shortened a long conversation, which it does by itself before it no longer fits. `onSession` hears under what id the SDK keeps the conversation; given back as `session`, it goes on after a restart. Without `onSession` nothing is kept, and it is good for one request. */
export type Setup = { folder: string; instructions: string; onCompact?: () => void; session?: string; onSession?: (id: string) => void } & ({ tools: Tool[] } | { tools: "coding"; area: string; reads: string[]; also: Tool[]; onStep: (step: string, call?: string) => void });

/** `starts` is true for the first part of a new piece of text, such as the one after a tool was used. */
export type OnText = (part: string, starts: boolean) => void;
/** One conversation. The SDK behind it keeps the history and runs its own loop. */
export type Conversation = {
  send: (text: string, model: string, thinking: string, onText: OnText, stop: AbortSignal) => Promise<void>;
  /** It will not be needed again. */
  close: () => void;
};
/** One SDK with its own logins. The page never shows which one is behind an account. */
export type Provider = {
  look: () => Promise<Account[]>;
  /** What a subscription has left. Only for those that can tell. */
  limits?: () => Promise<Limit[]>;
  signIn: (account: string, talk: Talk) => Promise<void>;
  signOut: (account: string) => Promise<void>;
  open: (setup: Setup) => Conversation;
};
