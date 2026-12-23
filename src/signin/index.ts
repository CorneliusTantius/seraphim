import { Refused } from "../core/errors.js";
import { providers } from "../providers/index.js";
import type { Talk } from "../providers/types.js";
import type { SignIn } from "./types.js";

type Body = Record<string, unknown>;
let current: { shown: SignIn; stop: AbortController; reply?: (value: string) => void } | undefined, asked = 0;

/** null when nobody is signing in. A sign-in that failed stays until it is cancelled or another one starts. */
export const readSignIn = (): SignIn | null => current?.shown ?? null;

/** Starts and returns at once. The page reads it again to see links, questions and the end. */
export async function startSignIn(body: Body) {
  const { provider, account } = await find(body);
  cancelSignIn();
  const stop = new AbortController(), shown: SignIn = { provider: body.provider as string, name: account.name, notes: [] };
  const mine = (current = { shown, stop } as NonNullable<typeof current>);
  const talk: Talk = {
    signal: stop.signal,
    show: (message, links = []) => void shown.notes.push({ message, links: links.filter((l) => /^https?:\/\//.test(l.url)) }), // these end up as links on the page
    ask: (question, until) => new Promise((yes, no) => {
      const over = until ? AbortSignal.any([stop.signal, until]) : stop.signal, id = ++asked;
      const drop = () => { if (shown.question?.id === id) shown.question = undefined; no(new Error("Cancelled")); };
      if (over.aborted) return drop();
      over.addEventListener("abort", drop);
      shown.question = { ...question, id };
      mine.reply = yes;
    }),
  };
  void provider.signIn(account.id, talk).then(
    () => { if (current === mine) current = undefined; },
    (e: Error) => { shown.question = undefined; shown.error = e.message; });
  return readSignIn();
}

export function answerSignIn({ id, value }: Body) {
  if (typeof value !== "string" || !value.trim()) throw new Refused("Fill it in first");
  if (!current?.shown.question || current.shown.question.id !== id) throw new Refused("That question is over");
  current.shown.question = undefined;
  current.reply!(value.trim());
  return readSignIn();
}

export function cancelSignIn() {
  current?.stop.abort();
  current = undefined;
  return null;
}

export async function signOut(body: Body) {
  const { provider, account } = await find(body);
  await provider.signOut(account.id);
  return { ok: true };
}

async function find({ provider, account }: Body) {
  if (typeof provider !== "string" || !Object.hasOwn(providers, provider)) throw new Refused("Unknown provider");
  const found = (await providers[provider].look()).accounts.find((a) => a.id === account);
  if (!found) throw new Refused("Unknown account");
  return { provider: providers[provider], account: found };
}
