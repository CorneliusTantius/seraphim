import { listConnections } from "../../access/connections/index.ts";
import { Refused } from "../../core/errors.ts";
import { DATA_DIR } from "../../core/paths.ts";
import type { Setup, Tool } from "../../access/providers/types.ts";
import { buildSkill } from "../crew/builder.ts";
import { fileNote } from "../crew/librarian.ts";
import { searchMemory } from "../../knowledge/memory/index.ts";
import { modelsFor } from "../../settings/index.ts";
import { listSkills } from "../../knowledge/skills/index.ts";
import { continueTask, describeTasks, makeSkill, startTask } from "../tasks/index.ts";
import { describeModels } from "../tasks/model.ts";
import { describeWorkspaces } from "../../access/workspaces/index.ts";
import { leadInstructions } from "./prompts.ts";

/** How a request to a task says which model it is for. */
const modelFields: Tool["fields"] = {
  model: { about: "Id of a model from list_models: the one the person named, or the one you pick for a level that has none set", optional: true },
  thinking: { about: "How long that model thinks, one of its own words from list_models", optional: true },
  named: { about: "\"yes\" only when the person themselves named the model or how long it thinks. It then goes before their settings", optional: true },
};

/** The agent the person talks to in one workspace. It has no hands of its own: work goes to a task. To let it do more, add to `tools`. `wrote` gives what the person wrote last. */
export const leadSetup = (workspace: string, memory: string, onCompact: () => void, show: Tool["run"], wrote: () => string): Setup => ({
  folder: DATA_DIR, onCompact,
  instructions: leadInstructions(workspace, memory),
  tools: [
    {
      name: "show", description: "Puts something under your text that is quicker to read or tap than words. Use it before you write your answer, once for each thing: it always lands under your text, buttons at the end. Several go well together, such as bars for sizes and buttons for what to do about them.",
      fields: {
        kind: { about: "\"buttons\": likely answers to your question, which the person sends with a tap. \"rows\": several things of the same sort, each on a line that opens for more. \"bars\": amounts to compare. \"files\": files of this workspace that the person can then play, look at or open, such as a video, a picture or a document; a picture, video or sound shows right there. \"diagram\": how something works or hangs together, such as the steps of a process, parts that talk to each other, states or tables. \"connect\": services that are not connected yet, each with a button to sign in" },
        lines: { about: "One per line. buttons: the answer in the person's words, at most 4, a few words each. rows: name | a word or two, such as its state | the details, which stay folded until tapped; the last two can be left out. files: only the full path, as the report gives it. connect: only the name, from list_connections. At most 6 rows, bars or files, the ones that matter most, the rest summed up in the last. bars: name | number with its unit, the same unit everywhere. diagram: Mermaid source, its type on the first line. It is read on a phone, so go from top to bottom (flowchart TD), with about 10 boxes at most, short labels and no colours or styles of your own" },
        title: { about: "A few words above rows, bars or a diagram, if it is not clear what they are", optional: true },
      },
      run: show,
    },
    {
      name: "start_task",
      description: "Puts another agent on one piece of work and returns at once. It knows nothing of this chat.",
      fields: {
        title: { about: "A few words, shown to the person" },
        goal: { about: "What they want, in their own words, with everything they said that matters for it" },
        folder: { about: "Full path of the folder it works in, from list_workspaces, or of a new one in a workspace for a new project. Leave out for work that needs no project.", optional: true },
        only_reads: { about: "\"yes\" when it only looks and changes no files. Such tasks can share a folder; any other one waits until it has it to itself.", optional: true },
        profile: { about: "The name of the agent that does it" },
        level: { about: "How hard it is: easy, medium or hard" },
        ...modelFields,
      },
      run: (values) => startTask(values, workspace, wrote()),
    },
    {
      name: "continue_task",
      description: "Gives a finished task's agent a follow-up in the same session, and returns at once. It remembers its own work, but knows nothing of this chat.",
      fields: {
        task: { about: "The task's number, from list_tasks" },
        title: { about: "A few words for this follow-up, shown to the person" },
        goal: { about: "What they want now, in their own words" },
        only_reads: { about: "\"yes\" when it only looks and changes no files. Such tasks can share a folder; any other one waits until it has it to itself.", optional: true },
        ...modelFields,
      },
      run: (values) => continueTask(values, workspace, wrote()),
    },
    {
      name: "make_skill", description: "Has a skill made or changed. Only when the person asks for it.",
      fields: {
        task: { about: "The number of the finished task whose work it is about, from list_tasks. That runs as a follow-up of the task and returns at once. Leave out when it is about what they said", optional: true },
        note: { about: "What they said about it, in their own words: how the work is done, what to change, or that it holds for every workspace. Needed without a task", optional: true },
      },
      run: async (values) => {
        if (values.task?.trim()) return makeSkill(values, workspace);
        if (!values.note?.trim()) throw new Refused("Say what the person wants the skill to be");
        return buildSkill({ note: values.note }, modelsFor(workspace), workspace);
      },
    },
    {
      name: "remember", description: "Has the librarian save, correct or forget something.",
      fields: { note: { about: "What the person said, in their own words, with what is needed to understand it. Name the project it is about, or say that it holds everywhere" } },
      run: async ({ note }) => fileNote(note ?? "", modelsFor(workspace), workspace),
    },
    searchMemory(workspace),
    { name: "list_workspaces", description: "The folders tasks of this chat may work in, with the repos in them.", fields: {}, run: async () => describeWorkspaces(workspace) },
    { name: "list_models", description: "The models a task can run on, and what the person set for each level.", fields: {}, run: () => describeModels(workspace) },
    { name: "list_connections", description: "The services that tasks of this chat can use, and those the person could connect.", fields: {}, run: async () => listConnections(workspace) },
    { name: "list_skills", description: "The skills tasks of this chat can use.", fields: {}, run: async () => listSkills(workspace) },
    { name: "list_tasks", description: "The latest tasks of this workspace with their state and report.", fields: {}, run: async () => describeTasks(workspace) },
  ],
});
