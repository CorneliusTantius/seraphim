import type { Module } from "../../core/modules.ts";
import type { Tool } from "../../core/providers/types.ts";
import { modelsFor } from "../../core/settings/index.ts";
import { afterWork } from "./after.ts";
import { fileNote } from "./librarian.ts";
import { deleteMemory, memoryFor, readMemories, searchMemory } from "./store.ts";

const MAIN = `
A librarian keeps the memory that outlives this chat, and goes through every finished task by itself. What is said in this chat only reaches it through you: use remember when the person asks for it, or when they tell or correct you on something that will still matter in a month, such as how they like things done or how a project works. Then say in a few words what was saved, and only what the answer says was.
You are given the memory of this workspace and the shared one, and so is every task. When there is a lot, not all of it fits, so use search_memory before you say that you do not know something about a project.`;
const TASK = "\n\nIf memory is given below and says that there are more, look with search_memory for what this task is about before you work out yourself how something is done here, or say that you cannot know it.";

const rememberFor = (workspace: string): Tool => ({
  name: "remember", description: "Has the librarian save, correct or forget something.",
  fields: { note: { about: "What the person said, in their own words, with what is needed to understand it. Name the project it is about, or say that it holds everywhere" } },
  run: async ({ note }) => fileNote(note ?? "", modelsFor(workspace), workspace),
});

/** Facts that outlive a session, kept by the librarian. */
export const memory: Module = {
  name: "memory",
  open({ who, workspace, about }) {
    const { start, addTo, compacted, search, given } = memoryFor(workspace), found = start(about);
    if (who === "helper") return { told: found };
    if (who === "main") return { told: MAIN + found, tools: [rememberFor(workspace), searchMemory(workspace)], addTo, compacted };
    return { told: TASK + found, tools: [search], addTo, compacted, after: (work) => afterWork(work, given()) };
  },
  api: { "GET /api/memories": readMemories, "POST /api/memories/delete": deleteMemory },
};
