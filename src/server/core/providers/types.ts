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
/** What one request took, all it read again included. `cost` is at the prices of an API, also on a plan, and missing when it is not known. */
export type Used = { tokens: number; cost?: number };
/** What a conversation is opened with. */
export type Setup = {
  folder: string; instructions: string;
  /** Hears that the SDK has shortened a long conversation, which it does by itself before it no longer fits. */
  onCompact?: () => void;
  /** Has it shortened between two requests once it is `over` so many tokens, instead of only when it no longer fits. `keep` says what matters in it. */
  tidy?: { over: number; keep: () => string };
  /** Hears after each request what it took. Not of one that was stopped. */
  onUse?: (used: Used) => void;
  /** Hears under what id the SDK keeps the conversation; given back as `session`, it goes on after a restart. Without it nothing is kept, and it is good for one request. */
  onSession?: (id: string) => void; session?: string;
} & (
  /** The app's own list, and nothing else. */
  | { tools: Tool[] }
  /** A shell. It starts in `folder` and reaches `area`, the workspace around it, but nothing else in the home folder save for looking into the folders in `reads`. `also` are tools of the app beside it. `onStep` hears each command, starting with "$ ", and then what came out of it, both with the id of the `call`, since several can run at once. */
  | { tools: "coding"; area: string; reads: string[]; also: Tool[]; onStep: (step: string, call?: string) => void }
);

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
