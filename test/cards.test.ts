import assert from "node:assert/strict";
import { test } from "node:test";
import type { Shown, TaskCard } from "../src/server/core/chat/types.ts";
import { askedFor, isOver, seated, stateOf } from "../src/web/core/chat/cards.ts";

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

test("what is over is what the person concluded, until it goes on", () => {
  assert.equal(isOver(card(1, 1, "done", { concluded: true }), []), true);
  assert.equal(isOver(card(1, 1, "running", { concluded: true }), []), false);
  assert.equal(isOver(card(1, 1, "done"), []), false);
  assert.equal(isOver({ id: 1, from: "ai", text: "Hi", concluded: true }, []), false);
});

test("an angel has a seat for as long as its task is not concluded, and keeps it", () => {
  let was: (number | undefined)[] = [undefined, undefined, undefined];
  const seats = (messages: Shown[]) => { const all = seated(messages, [], was); was = all.map((m) => m?.task!.id); return all.map((m) => m?.id); };
  assert.deepEqual(seats([card(1, 7, "done"), card(2, 9, "running")]), [1, 2, undefined]);
  assert.deepEqual(seats([card(1, 7, "done", { concluded: true }), card(2, 9, "done")]), [undefined, 2, undefined], "the other one stays where it is");
  assert.deepEqual(seats([card(4, 12, "running"), card(1, 7, "done", { concluded: true }), card(2, 9, "done"), card(3, 7, "running")]), [3, 2, 4], "one that goes on is back, and a new one comes in");
  assert.deepEqual(seats([card(4, 12, "running"), card(2, 9, "done"), card(3, 7, "running"), card(5, 13, "running")]), [3, 2, 4], "no seat is free");
  assert.deepEqual(seats([card(4, 12, "running"), card(3, 7, "running"), card(5, 13, "running")]), [3, 5, 4]);
});

test("the request an answer belongs to", () => {
  const chat: Shown[] = [{ id: 1, from: "you", text: "one" }, card(2, 1, "done"), { id: 3, from: "you", text: "two" }, card(4, 2, "done")];
  assert.equal(askedFor(chat, 2), "one");
  assert.equal(askedFor(chat, 4), "two");
  assert.equal(askedFor([card(2, 1, "done")], 2), undefined, "it came along to a new chat");
});
