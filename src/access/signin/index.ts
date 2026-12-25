import { Refused } from "../../core/errors.ts";
import { findAccount, split } from "../providers/index.ts";
import type { Talk } from "../providers/types.ts";
import type { SignIn } from "./types.ts";

type Body = Record<string, unknown>;
let current: { shown: SignIn; stop: AbortController; reply?: (values: string[]) => void } | undefined, asked = 0;

/** null when nobody is signing in. A sign-in that failed stays until it is cancelled or another one starts. */
export const readSignIn = (): SignIn | null => current?.shown ?? null;

export async function startSignIn(body: Body) {
  const account = await findAccount(body.account), { provider, id } = split(account.id);
  return begin(`${account.provider}: ${account.way}`, (talk) => provider.signIn(id, talk));
}

/** Starts anything that has to ask the person things, and returns at once. The page reads it again to see links, questions and the end. */
export function begin(name: string, job: (talk: Talk) => Promise<unknown>) {
  cancelSignIn();
  const stop = new AbortController(), shown: SignIn = { name, notes: [] };
  const mine = (current = { shown, stop } as NonNullable<typeof current>);
  const talk: Talk = {
    signal: stop.signal,
    show: (message, links = []) => void shown.notes.push({ message, links: links.filter((l) => /^https?:\/\//.test(l.url)) }), // these end up as links on the page
    ask: (question, until) => new Promise((yes, no) => {
      const over = until ? AbortSignal.any([stop.signal, until]) : stop.signal, id = ++asked;
      const drop = () => { if (shown.question?.id === id) shown.question = undefined; no(new Error("Cancelled")); };
      if (over.aborted) return drop();
      over.addEventListener("abort", drop);
      if (question.error) shown.notes = []; // it starts over, and old links no longer count
      shown.question = { ...question, id };
      mine.reply = yes;
    }),
  };
  void job(talk).then(
    () => { if (current === mine) current = undefined; },
    (e: Error) => { shown.question = undefined; shown.error = e.message; });
  return readSignIn();
}

export function answerSignIn({ id, values }: Body) {
  const question = current?.shown.question;
  if (!current || question?.id !== id) throw new Refused("That question is over");
  if (!Array.isArray(values) || !values.every((v) => typeof v === "string")) throw new Refused("Fill it in first");
  if (question?.fields ? question.fields.some((f, i) => !f.optional && !values[i]?.trim()) : !question?.options?.some((o) => o.id === values[0])) throw new Refused("Fill it in first");
  current.shown.question = undefined;
  current.reply!(values.map((v) => v.trim()));
  return readSignIn();
}

export function cancelSignIn() {
  current?.stop.abort();
  current = undefined;
  return null;
}

export async function signOut(body: Body) {
  const { provider, id } = split((await findAccount(body.account)).id);
  await provider.signOut(id);
  return { ok: true };
}
