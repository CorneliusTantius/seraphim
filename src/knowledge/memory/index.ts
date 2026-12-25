import { chmodSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "../../core/errors.ts";
import { DATA_DIR } from "../../core/paths.ts";
import { SECRET } from "../../core/secret.ts";
import type { Tool } from "../../access/providers/types.ts";
import type { Mark, Memory } from "./types.ts";

const FILE = join(DATA_DIR, "memory.db"), LONGEST = 800, ROOM = 8000; // letters: one memory, and all that an agent is given at once
const db = new DatabaseSync(FILE);
chmodSync(FILE, 0o600);
// One table that can be searched by word. What an agent replaces or forgets keeps its row with a `goneAt`, so that it can be looked back on.
db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS memories USING fts5(text, workspace UNINDEXED, savedAt UNINDEXED, goneAt UNINDEXED, tokenize = 'porter unicode61')");
db.exec("CREATE TABLE IF NOT EXISTS marks (memory INTEGER, task INTEGER, helped INTEGER, why TEXT, PRIMARY KEY (memory, task))"); // what the judge says, once for each task
db.exec("PRAGMA secure_delete = ON; INSERT INTO memories (memories, rank) VALUES ('secure-delete', 1)"); // or what was deleted could still be read in the file
db.exec("CREATE TABLE IF NOT EXISTS tidied (workspace TEXT PRIMARY KEY, letters INTEGER)"); // how much was left the last time
const COLUMNS = `rowid AS id, workspace, text, savedAt, (SELECT count(*) FROM marks WHERE memory = memories.rowid AND helped) AS helped,
  (SELECT iif(helped, NULL, why) FROM marks WHERE memory = memories.rowid ORDER BY marks.rowid DESC LIMIT 1) AS wrong`;
const rows = (sql: string, ...values: (string | number)[]) => db.prepare(sql).all(...values) as Memory[];

/** Newest first. */
export const readMemories = () => rows(`SELECT ${COLUMNS} FROM memories WHERE goneAt IS NULL ORDER BY rowid DESC`);

/** The person's own delete: nothing of it is kept. */
export function deleteMemory({ id }: Record<string, unknown>) {
  for (const from of ["memories WHERE rowid", "marks WHERE memory"]) db.prepare(`DELETE FROM ${from} = ?`).run(Number(id) || 0);
  return readMemories();
}

/** Keeps what the judge says after a task. A follow-up of the same task is judged again, and the later word counts. */
export function markMemories(task: number, marks: Mark[]) {
  for (const { id, helped, why } of marks) db.prepare("INSERT OR REPLACE INTO marks (memory, task, helped, why) VALUES (?, ?, ?, ?)").run(id, task, +helped, why);
}

/** What an agent of `workspace` may see: its own and the shared ones, never those of another. */
const seenBy = (workspace: string) => readMemories().filter((m) => !m.workspace || m.workspace === workspace);

/** One to correct or take back. */
function pick(id: string, workspace: string, sharedToo: boolean) {
  const found = seenBy(workspace).find((m) => m.id === Number(id));
  if (!found) throw new Refused(`There is no memory ${id}`);
  if (!sharedToo && found.workspace !== workspace) throw new Refused(`Memory ${id} is shared, so it is not yours to change`);
  return found;
}

/** Saves for `workspace`, or with `sharedToo` also for everywhere if it says so. A correction stays where the old fact was, and one text can take the place of several. One that looks like another is only saved once the agent has said how they relate, or old and new would both be handed out. */
export async function remember({ text, where, replaces, different }: Record<string, string | undefined>, workspace: string, sharedToo = false) {
  const olds = [...new Set(replaces?.match(/\d+/g) ?? [])].map((id) => pick(id, workspace, sharedToo)), few = olds.length > 1 ? 0.25 : 0.5; // when several become one, less of each is left
  const place = olds.length ? olds[0].workspace : sharedToo && where?.trim() === "shared" ? "" : workspace, fact = text?.trim().replace(/\s+/g, " ") ?? "";
  if (!fact || fact.length > LONGEST) throw new Refused(`A memory has at most ${LONGEST} letters`);
  if (/^nothing (to|worth)\b/i.test(fact)) throw new Refused("Then there is no need to save anything."); // small models do this
  if (SECRET.test(fact)) throw new Refused("That looks like it holds a password or a key. Those are never saved.");
  const close = seenBy(workspace).filter((m) => !olds.some((o) => o.id === m.id) && alike(m.text, fact));
  const told = `\n${close.map((m) => `- [${m.id}] ${m.workspace || "shared"}: ${m.text}`).join("\n")}`;
  if (olds.some((o) => o.workspace !== place)) throw new Refused("Those are not of the same place: one is shared and the other is not");
  const old = olds.find((o) => !alike(o.text, fact, few));
  if (old) throw new Refused(`Not saved: memory ${old.id} is about something else, "${old.text}".${close.length ? ` Did you mean one of these?${told}` : " Save this without replaces, and use forget if the old one is wrong."}`);
  if (close.length && !olds.length && !/^yes$/i.test(different?.trim() ?? "")) throw new Refused(`Not saved yet, because this looks like:${told}\nIf it says the same, leave it. If it corrects one or belongs to it, pass its number as replaces, with a text that says all of it that is still true. If it is about something else, pass different: "yes".`);
  const { lastInsertRowid } = db.prepare("INSERT INTO memories (text, workspace, savedAt) VALUES (?, ?, ?)").run(fact, place, Date.now());
  for (const o of olds) { drop(o); db.prepare("UPDATE OR IGNORE marks SET memory = ? WHERE memory = ? AND helped").run(lastInsertRowid, o.id); } // what it did for others still counts
  return `Saved as memory ${lastInsertRowid}, ${place ? `for ${place} and everything in it` : "shared"}: ${fact}`;
}

/** At least half the words of the shorter one are in the other, or as large a part as `share` says. */
function alike(a: string, b: string, share = 0.5) {
  const [x, y] = [a, b].map((t) => new Set(wordsOf(t).map((w) => w.slice(0, 5))));
  return [...x].filter((w) => y.has(w)).length >= Math.max(1, Math.min(x.size, y.size)) * share; // one without any words is like nothing
}

export async function forget({ memory }: Record<string, string | undefined>, workspace: string) {
  const old = pick(memory ?? "", workspace, true);
  drop(old);
  return `Forgot memory ${old.id}: ${old.text}`;
}

const drop = ({ id }: Memory) => db.prepare("UPDATE memories SET goneAt = ? WHERE rowid = ?").run(Date.now(), id);

const lettersOf = (workspace: string) => readMemories().reduce((sum, m) => sum + (m.workspace === workspace ? m.text.length : 0), 0);
/** The memories of a workspace once they are many and a good deal was added since the last time, for the librarian to tidy. */
export function untidy(workspace: string) {
  const last = db.prepare("SELECT letters FROM tidied WHERE workspace = ?").get(workspace)?.letters as number | undefined, now = lettersOf(workspace);
  return workspace && now > ROOM / 2 && now > (last ?? 0) + ROOM / 4 ? readMemories().filter((m) => m.workspace === workspace).reverse() : [];
}
export const tidied = (workspace: string) => void db.prepare("INSERT OR REPLACE INTO tidied (workspace, letters) VALUES (?, ?)").run(workspace, lettersOf(workspace));

/** `found` hears what an agent was shown that way. */
export const searchMemory = (workspace: string, found = (_: Memory[]) => {}): Tool => ({
  name: "search_memory", description: "Finds memories by word: those of this workspace and the shared ones.",
  fields: { words: { about: "Words that may be in it. Leave out for the newest ones", optional: true } },
  run: async ({ words }) => {
    const some = (words?.trim() ? matching(words, workspace) : newest(workspace)).slice(0, 20);
    found(some);
    return list(some) || "Nothing found";
  },
});

/** Too common to say what a text is about. */
const EMPTY = new Set("the and for are was were has have had not but you your its that this with from what when where which who how why can could should would will does did into about than then them they there here all any some just like our out one use get make please".split(" "));

const wordsOf = (text: string) => [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu))].filter((w) => !EMPTY.has(w));

/** Shared ones and those of one workspace, best match first. */
function matching(text: string, place: string) {
  const words = wordsOf(text).slice(0, 100).map((w) => `"${w}" OR "${w.slice(0, 5)}"${w.length > 3 ? "*" : ""}`).join(" OR "); // the word itself, or one that begins like it, so that "deployment" finds "deploys"; quoted, so nothing in it is read as search syntax
  return words ? rows(`SELECT ${COLUMNS} FROM memories WHERE memories MATCH ? AND goneAt IS NULL AND workspace IN ('', ?) ORDER BY rank`, `text : (${words})`, place) : [];
}

const newest = (place: string) => rows(`SELECT ${COLUMNS} FROM memories WHERE goneAt IS NULL AND workspace IN ('', ?) ORDER BY rowid DESC LIMIT 200`, place);

/** What fits: the shared ones first, since how the person likes things always matters, then what has to do with `text`, then what helped most, then the newest. */
function recall(text: string, place: string) {
  const all = new Map([...matching(text, place), ...newest(place).sort((a, b) => b.helped - a.helped)].map((m) => [m.id, m]));
  let room = ROOM;
  const found = [...all.values()].sort((a, b) => +!!a.workspace - +!!b.workspace).filter((m) => (room -= m.text.length) >= 0);
  return { found, left: all.size - found.length };
}

const list = (memories: Memory[]) => memories.map((m) => `- [${m.id}] ${m.text}`).join("\n");
const ABOUT = "Facts remembered from earlier work. They may be out of date: trust what you see and what the person says over them.";

/** Gives one session what it should remember. `workspace` is empty for the shared ones only. */
export function memoryFor(workspace: string) {
  const key = (m: Memory) => `${m.id} ${m.text}`;
  let first = new Map<string, Memory>(), given = new Map<string, Memory>();
  return {
    /** For the instructions, which a session never loses. */
    start(text: string) {
      const { found, left } = recall(text, workspace);
      given = new Map(first = new Map(found.map((m) => [key(m), m])));
      return found.length ? `\n\nMemory. ${ABOUT}\n${list(found)}${left ? `\nThere are more that did not fit here.` : ""}` : "";
    },
    /** The message, with the few memories that have to do with it and that the session was not given yet. */
    addTo(message: string) {
      const found = matching(message, workspace).filter((m) => !given.has(key(m))).slice(0, 5);
      for (const m of found) given.set(key(m), m);
      return found.length ? `${message}\n\n<memory>\n${ABOUT}\n${list(found)}\n</memory>` : message;
    },
    /** Once a session was compacted, only its instructions are sure to be left. */
    compacted() { given = new Map(first); },
    search: searchMemory(workspace, (found) => { for (const m of found) given.set(key(m), m); }),
    given: () => [...given.values()],
  };
}
