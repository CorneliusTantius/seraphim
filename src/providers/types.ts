export type Model = { id: string; name: string; thinking: string[] };
/** One way to sign in. `group` is the heading it is listed under. */
export type Account = { id: string; name: string; group: string; signedIn: boolean };
/** What a provider offers right now. */
export type Offer = { models: Model[]; accounts: Account[] };
export type Providers = Record<string, Offer & { name: string; error?: string }>;

export type Link = { url: string; label: string };
export type Question = { message: string; secret?: boolean; placeholder?: string; options?: { id: string; label: string }[] };
/** How a sign-in talks to the person. `until` takes a question back once it no longer matters. */
export type Talk = { signal: AbortSignal; show: (message: string, links?: Link[]) => void; ask: (question: Question, until?: AbortSignal) => Promise<string> };

/** One conversation. The SDK behind it keeps the history and runs its own loop. */
export type Conversation = {
  send: (text: string, model: string, thinking: string, onText: (part: string) => void, stop: AbortSignal) => Promise<void>;
  close: () => void;
};
/** Where models come from: one SDK, with its own logins. */
export type Provider = {
  name: string;
  look: () => Promise<Offer>;
  signIn: (account: string, talk: Talk) => Promise<void>;
  signOut: (account: string) => Promise<void>;
  open: () => Conversation;
};
