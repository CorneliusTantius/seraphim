import type { Score } from "./types.ts";

/** Of a skill or a profile as it is now, or of all the versions before. */
export function average({ scores, version }: { scores: Score[]; version: string }, now: boolean) {
  const some = scores.filter((s) => (s.version === version) === now);
  return some.length ? some.reduce((sum, s) => sum + s.score, 0) / some.length : undefined;
}
