import type { Score } from "./types.ts";

/** One for each task and model: a follow-up may change what it is worth, but one on a stronger model says nothing about the first. */
export const withScore = (scores: Score[], score: Score) => [...scores.filter((s) => s.task !== score.task || s.model !== score.model), score];

/** For an agent: how each model did, such as "claude/haiku 5, 4". */
export const byModel = (scores: Score[]) => [...new Set(scores.map((s) => s.model))].map((m) => `${m ?? "unknown model"} ${scores.filter((s) => s.model === m).slice(-5).map((s) => s.score).join(", ")}`).join("; ");

/** Of a skill or a profile as it is now, or of all the versions before. */
export function average({ scores, version }: { scores: Score[]; version: string }, now: boolean) {
  const some = scores.filter((s) => (s.version === version) === now);
  return some.length ? some.reduce((sum, s) => sum + s.score, 0) / some.length : undefined;
}
