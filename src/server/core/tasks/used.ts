import type { Used } from "../providers/types.ts";
import type { Round, Spent } from "./types.ts";

/** Counts what one of them took for a request. A cost that is not known for a part is not known for the whole. */
export function addUsed(round: Round, by: keyof Spent, { tokens, cost }: Used) {
  const was = (round.used ??= {})[by] ?? { tokens: 0, cost: 0 };
  round.used[by] = { tokens: was.tokens + tokens, cost: was.cost === undefined || cost === undefined ? undefined : was.cost + cost };
}
