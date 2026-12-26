import assert from "node:assert/strict";
import { test } from "node:test";
import type { Shown, TaskCard } from "../src/server/core/chat/types.ts";
import { askedFor, seated, stateOf } from "../src/web/core/chat/cards.ts";

const card = (id: number, task: number, state: TaskCard["state"], extra: Partial<Shown> = {}): Shown => ({ id, from: "ai", text: "", task: { id: task, title: `${task}`, state, startedAt: 0, model: "", thinking: "" }, ...extra });

test("what there is to check, and what is at work", () => {
  assert.equal(stateOf(card(1, 1, "running"), []), "working");
  assert.equal(stateOf(card(1, 1, "waiting"), []), "working");
  assert.equal(stateOf(card(1, 1, "done"), [1]), "working", "its answer is being written");
  for (const state of ["done", "failed", "stopped"] as const) assert.equal(stateOf(card(1, 1, state), []), "due");
  assert.equal(stateOf(card(1, 1, "done", { concluded: true }), []), undefined);
  assert.equal(stateOf({ id: 1, from: "ai", text: "Hi", fresh: true }, []), "due");
  assert.equal(stateOf({ id: 1, from: "ai", text: "Hi" }, []), undefined, "seen");
  assert.equal(stateOf({ id: 1, from: "you", text: "Hi" }, []), undefined);
});

test("a task keeps its seat, with its last card, until a newer one needs it", () => {
  const ids = (all: ReturnType<typeof seated>) => all.map((m) => m?.id);
  const some = [card(1, 7, "done"), card(2, 9, "done"), card(3, 7, "running")];
  assert.deepEqual(ids(seated(some, 3)), [3, 2, undefined]);
  assert.deepEqual(ids(seated([some[0], card(4, 12, "running"), ...some.slice(1)], 3)), [3, 2, 4], "its card can come in between");
  assert.deepEqual(ids(seated([...some, card(4, 12, "done"), card(5, 13, "running")], 3)), [5, 2, 4]);
});

test("the request an answer belongs to", () => {
  const chat: Shown[] = [{ id: 1, from: "you", text: "one" }, card(2, 1, "done"), { id: 3, from: "you", text: "two" }, card(4, 2, "done")];
  assert.equal(askedFor(chat, 2), "one");
  assert.equal(askedFor(chat, 4), "two");
  assert.equal(askedFor([card(2, 1, "done")], 2), undefined, "it came along to a new chat");
});
