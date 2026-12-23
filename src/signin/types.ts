import type { Link, Question } from "../providers/types.js";

/** The sign-in going on now, as the page shows it. What the person answers is never in here. */
export type SignIn = { provider: string; name: string; notes: { message: string; links: Link[] }[]; question?: Question & { id: number }; error?: string };
