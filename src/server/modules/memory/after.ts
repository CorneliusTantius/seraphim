import type { Work } from "../../core/judge/types.ts";
import type { After } from "../../core/modules.ts";
import type { Tool } from "../../core/providers/types.ts";
import { reviewTask, tidyMemory } from "./librarian.ts";
import { markMemories, readMemories } from "./store.ts";
import type { Mark, Memory } from "./types.ts";

/** For the judge. */
const RULES = `If it was given memories, facts that others saved from earlier work, say with judge_memory what they did for this task:
helped: the work shows that it went by it, and that saved it time or a mistake, or gave the person what they like without having to ask again
wrong: what came out, or what the person said, shows that it is not true or no longer true
unused: all others, such as one about something else, one that was not needed or not followed, or when you are not sure. Most are, and you can leave those out`;

/** The judge says which of the `memories` a task was given did any good, and then the librarian goes through its work. */
export function afterWork(work: Work, memories: Memory[]): After {
  const marks = new Map<number, Mark>();
  const mark: Tool = {
    name: "judge_memory", description: "Says what a memory did for this task.", fields: { memory: { about: "Its number" }, verdict: { about: "\"helped\", \"wrong\" or \"unused\"" }, why: { about: "One sentence: what shows it" } },
    run: async ({ memory, verdict, why }) => {
      const id = Number(memory);
      if (!memories.some((m) => m.id === id)) throw new Error(`It was not given a memory ${memory}`);
      if (verdict === "unused") { marks.delete(id); return "Noted"; } // without this answer, small models call it wrong
      if (!/^(helped|wrong)$/.test(verdict ?? "") || !why?.trim()) throw new Error("Say helped, wrong or unused, and what shows it");
      marks.set(id, { id, helped: verdict === "helped", why: why.trim().slice(0, 300) });
      return "Noted";
    },
  };
  return {
    asks: { rules: RULES, tools: memories.length ? [mark] : [], told: memories.length ? `\nThe memories it was given:\n${memories.map((m) => `- [${m.id}] ${m.text}`).join("\n")}` : "" },
    judged: { cannot: "The librarian could not review", run: (verdict) => {
      const all = verdict ? [...marks.values()] : [], why = new Map(all.flatMap((m) => (m.helped ? [] : [[m.id, m.why]])));
      if (verdict) markMemories(work.id, all);
      const wrong = readMemories().filter((m) => m.workspace && m.workspace === work.workspace && why.has(m.id)).map((m) => ({ ...m, why: why.get(m.id)! })); // a shared one changes only when the person says so
      return reviewTask(work, wrong);
    } },
    last: { cannot: "The memory could not be tidied after", run: () => tidyMemory(work) },
  };
}
