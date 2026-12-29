import type { Parts } from "../modules.ts";
import { DATA_DIR } from "../paths.ts";
import type { Setup, Tool } from "../providers/types.ts";
import { continueTask, describeTasks, startTask } from "../tasks/index.ts";
import { describeModels } from "../tasks/model.ts";
import { describeWorkspaces } from "../workspaces/index.ts";
import { leadInstructions } from "./prompts.ts";
import { pieces } from "./show.ts";

/** How a request to a task says which model it is for. */
const modelFields: Tool["fields"] = {
  model: { about: "Its id from list_models, if the person named one or you have to pick", optional: true },
  thinking: { about: "How long it thinks, one of its own words from list_models", optional: true },
  named: { about: "\"yes\" only when the person themselves named the model or how long it thinks. It then goes before their settings", optional: true },
};

/** The agent the person talks to in one workspace. It has no hands of its own: work goes to a task. To let it do more, add to `tools`, or to a module; `parts` is what those add. `wrote` gives what the person wrote last. */
export const leadSetup = (workspace: string, parts: Parts, show: Tool["run"], wrote: () => string): Setup => ({
  folder: DATA_DIR, onCompact: parts.compacted,
  instructions: leadInstructions(workspace, parts.told),
  tools: [
    {
      name: "show", description: "Puts something under your text that is quicker to read or tap than words. Use it before you write your answer, once for each thing.",
      fields: {
        kind: { about: `"buttons": likely answers to your question, sent with a tap. "rows": several things of the same sort, each on a line that opens for more. "bars": amounts to compare. "files": files of this workspace to play, look at or open. "diagram": how something works or hangs together, such as steps, parts, states or tables.${pieces().map((p) => ` "${p.kind}": ${p.about}.`).join("")}` },
        lines: { about: `One per line. buttons: at most 4, in the person's words, a few words each. rows: name | a word or two, such as its state | the details, which stay folded until tapped; the last two can be left out. files: only the full path, as the report gives it. bars: name | number with its unit, the same unit everywhere. At most 6 rows, bars or files, the rest summed up in the last. diagram: Mermaid source, its type on the first line, from top to bottom (flowchart TD), about 10 boxes at most, short labels, no colours or styles of your own.${pieces().map((p) => ` ${p.kind}: ${p.lines}.`).join("")}` },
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
        folder: { about: "Full path of the folder it works in, from list_workspaces, or of a new one for a new project. Leave out for work that needs none", optional: true },
        only_reads: { about: "\"yes\" when it only looks and changes no files. Such tasks can share a folder", optional: true },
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
        only_reads: { about: "\"yes\" when it only looks and changes no files. Such tasks can share a folder", optional: true },
        ...modelFields,
      },
      run: (values) => continueTask(values, workspace, wrote()),
    },
    { name: "list_workspaces", description: "The folders tasks of this chat may work in, with the repos in them.", fields: {}, run: async () => describeWorkspaces(workspace) },
    { name: "list_models", description: "The models a task can run on, and what the person set for each level.", fields: {}, run: () => describeModels(workspace) },
    { name: "list_tasks", description: "The latest tasks of this workspace with their state and report.", fields: {}, run: async () => describeTasks(workspace) },
    ...parts.tools,
  ],
});
