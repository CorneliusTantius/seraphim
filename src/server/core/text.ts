import { Refused } from "./errors.ts";

/** What matters most is at the start and the end. */
export const middle = (text: string, most: number) => (text.length <= most ? text : `${text.slice(0, most / 2)}\n[… cut …]\n${text.slice(-most / 2)}`);

/** Puts `better` where `passage` is. The error is for the agent that asked. */
export function swapOnce(text: string, passage: string, better: string) {
  const parts = text.split(passage || "\0");
  if (parts.length !== 2) throw new Refused("The passage has to be there exactly once, letter by letter. Copy a bit more or less of it.");
  return parts.join(better);
}
