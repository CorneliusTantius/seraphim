/** `model` starts with its provider's key, as in "claude/haiku", and is empty until one is picked. */
export type Choice = { model: string; thinking: string };
/** How hard a task is. */
export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];
/** The choice at the top is the default. `tasks` is how many may run at once. The `fallback` steps in when another model fails. For a level without a choice the main agent picks the model. */
export type Settings = Choice & { tasks: number; fallback?: Choice } & Partial<Record<Level, Choice>>;
