/** One lasting fact. `workspace` is the folder it belongs to, or empty when it holds everywhere. The judge says how many tasks it `helped`, and why it was `wrong` if it was the last time. */
export type Memory = { id: number; workspace: string; text: string; savedAt: number; helped: number; wrong: string | null };
/** What the judge says of a memory that made a difference to a task. */
export type Mark = { id: number; helped: boolean; why: string };
