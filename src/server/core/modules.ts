import type { Verdict, Work } from "./judge/types.ts";
import { providers } from "./providers/index.ts";
import type { Provider, Tool } from "./providers/types.ts";
import type { Round } from "./tasks/types.ts";

/** Something the core can do without. It is a folder in `src/server/modules/` and a line in the list there, and the core only knows it by what it says here. All but the name can be left out. */
export type Module = {
  /** The ids of a provider's accounts and models start with it. */
  name: string;
  /** An SDK with its accounts and models. */
  provider?: Provider;
  /** What it adds to one session of an agent. */
  open?: (session: Session) => Part;
  /** Something of its own that the main agent can put under an answer. `about` and `lines` say when and how, and `read` turns the lines into what the page draws. */
  piece?: { kind: string; about: string; lines: string; read: (lines: string[], workspace: string) => object };
  /** Its API calls, such as "GET /api/memories". `given` is the body, or for a GET what the address says. */
  api?: Record<string, (given: Record<string, unknown>) => unknown>;
};

/** Of the main agent, of the one that does a task, or of a helper after one. `about` is what it begins with. A helper only gets what it is `told`. */
export type Session = { who: "main" | "task" | "helper"; workspace: string; about: string };
export type Part = {
  /** Goes at the end of the instructions as it is, so it starts with a new line. */
  told?: string;
  tools?: Tool[];
  /** Folders that a task may look into as well. */
  reads?: string[];
  /** Adds to a message before the agent gets it. */
  addTo?: (message: string) => string;
  /** The SDK has shortened the conversation: only the instructions are sure to be left. */
  compacted?: () => void;
  /** Hears what a task runs, and can keep something of its own on the round. */
  onStep?: (step: string, round: Round) => void;
  /** Called as a task ends, for what is to be done about it. */
  after?: (work: Work) => After;
};
export type After = {
  /** What the judge is asked besides its score, and what it needs for that. */
  asks?: { rules: string; tools: Tool[]; told: string };
  /** Once the judge is done, at the same time as the jobs of the others. */
  judged?: Job;
  /** Once all of those are over. */
  last?: Job;
};
/** `cannot` is for the log when it fails: "The librarian could not review". There is no verdict when the judge failed. */
export type Job = { cannot: string; run: (verdict?: Verdict) => Promise<unknown> };

export const modules: Module[] = [];
export function use(all: Module[]) {
  for (const m of all) { modules.push(m); if (m.provider) providers[m.name] = m.provider; }
}

/** What all of them add to one session. */
export function openParts(session: Session) {
  const parts = modules.flatMap((m) => m.open?.(session) ?? []);
  return {
    told: parts.map((p) => p.told ?? "").join(""), tools: parts.flatMap((p) => p.tools ?? []), reads: parts.flatMap((p) => p.reads ?? []),
    addTo: (message: string) => parts.reduce((text, p) => p.addTo?.(text) ?? text, message),
    compacted: () => { for (const p of parts) p.compacted?.(); },
    onStep: (step: string, round: Round) => { for (const p of parts) p.onStep?.(step, round); },
    after: (work: Work) => parts.flatMap((p) => p.after?.(work) ?? []),
  };
}
export type Parts = ReturnType<typeof openParts>;
