import { Refused } from "../errors.ts";
import { byModel } from "../judge/score.ts";
import { mainOf } from "../profiles/index.ts";
import { listAccounts } from "../providers/index.ts";
import type { Account } from "../providers/types.ts";
import { modelsFor } from "../settings/index.ts";
import { type Choice, LEVELS, type Models } from "../settings/types.ts";
import { middle } from "../text.ts";

type Asked = Record<string, string | undefined>;
const connected = async () => (await listAccounts()).accounts.filter((a) => a.connected);
const isIn = (account: Account | undefined, model: string) => !!account?.models.some((m) => m.id === model);

/** Which model a request gets. One the person `named` goes first, then what they set for its level, then the one the main agent would take. That one has to be of the same account as the default, since another may cost money. Without a level it is `last`, or the default. */
export async function pickModel({ level: wanted, model, thinking, named }: Asked, workspace: string, last?: Choice): Promise<Choice> {
  const settings = modelsFor(workspace), theirs = /^(yes|true)$/i.test(named?.trim() ?? ""), word = wanted?.trim().toLowerCase(), level = LEVELS.find((l) => l === word);
  if (word && !level) throw new Refused(`The level is one of ${LEVELS.join(", ")}`);
  const set = level && settings[level], usual = set ?? last ?? { model: settings.model, thinking: settings.thinking }, id = model?.trim() || (theirs ? usual.model : ""), think = thinking?.trim().toLowerCase();
  if (!theirs && (set || !level)) return usual;
  const accounts = await connected(), account = accounts.find((a) => isIn(a, id)), found = account?.models.find((m) => m.id === id);
  if (!found) throw new Refused(`${id ? `"${id}" is not the id of a connected model` : `The person set no model for ${level} tasks, so you pick it`}. Call this again with an id from here as model.\n\n${describe(accounts, settings)}`);
  if (!theirs && !isIn(account, settings.model)) throw new Refused(`${id} is of another account, which may cost the person money. Take one of the account their default is of.\n\n${describe(accounts, settings)}`);
  if (think && found.thinking.length && !found.thinking.includes(think)) throw new Refused(`${id} can think ${found.thinking.join(", ")}`);
  return { model: id, thinking: [think, usual.thinking, "medium", found.thinking[0]].find((t) => t && found.thinking.includes(t)) ?? "" };
}

/** For the main agent of `workspace`. */
export async function describeModels(workspace: string) {
  const { scores } = mainOf(workspace);
  return `${describe(await connected(), modelsFor(workspace))}${scores.length ? `\n\nWhat a judge gave the latest tasks on each, out of 5: ${byModel(scores)}` : ""}`;
}

function describe(accounts: Account[], settings: Models) {
  const say = (c?: Choice) => (c ? `${c.model}${c.thinking && `, thinking ${c.thinking}`}` : ""), own = accounts.filter((a) => isIn(a, settings.model)), others = accounts.filter((a) => !isIn(a, settings.model));
  const list = (some: Account[]) => some.map((a) => `${a.provider}, ${a.way}\n${a.models.map((m) => `- ${m.id} (${m.name})${m.thinking.length ? `, can think ${m.thinking.join(", ")}` : ""}`).join("\n")}`).join("\n");
  return `Default: ${say(settings)}
${LEVELS.map((l) => `For ${l} tasks: ${say(settings[l]) || "not set, you pick one"}`).join("\n")}

You may pick from:
${list(own) || "none"}${others.length ? `\n\nOnly if the person names one of these:\n${middle(list(others), 8000)}` : ""}`;
}
