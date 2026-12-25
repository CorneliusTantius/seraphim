/** `model` starts with its provider's key, as in "claude/haiku", and is empty until one is picked. */
export type Choice = { model: string; thinking: string };
/** How hard a task is. */
export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];
/** Those that work after a task. */
export const CREW = ["judge", "librarian", "builder"] as const;
export type Helper = (typeof CREW)[number];
/** What a model can be picked for. */
export type What = "default" | Level | Helper;
/** The choice at the top is the default. For a level without a choice the main agent picks the model, and one of the crew without one takes that of the task. */
export type Models = Choice & Partial<Record<Level | Helper, Choice>>;
/** `tasks` is how many may run at once. `own` has what a workspace, by its path, does differently. */
export type Settings = Models & { tasks: number; own?: Record<string, Partial<Record<What, Choice>>> };
