import type { Score } from "../../knowledge/skills/types.ts";

/** How an agent works, whatever the task. `about` says which work it is for. `version` changes with every change to the text, and `before` is the text it had before the last one. An `added` one is the person's own. */
export type Profile = { name: string; about: string; text: string; version: string; before?: string; last?: Change; scores: Score[]; flaws: Flaw[]; added: boolean };
/** The last change. With a `why` the builder made it, and put `better` where `passage` was. */
export type Change = { at: number; why?: string; passage?: string; better?: string; undone?: boolean };
/** A habit that cost tasks points, and what showed it in each of them. */
export type Flaw = { id: number; what: string; tasks: { task: number; why: string }[] };
/** What the judge says about one: `seen` is its number if it was there already. */
export type Named = { what: string; seen?: number; why: string };
