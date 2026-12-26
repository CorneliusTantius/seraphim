import assert from "node:assert/strict";
import { test } from "node:test";
import { find, PLACES } from "../src/web/core/settings/find.ts";

const names = (asked: string) => find(PLACES, asked).map((p) => p.name);

test("a setting is found by its name, its tab or another word for it", () => {
  assert.deepEqual(names("dark"), ["Light mode"]);
  assert.deepEqual(names("  TASKS once "), ["Tasks at once"]);
  assert.deepEqual(names("appear"), ["Light mode", "Less text"]);
  assert.deepEqual(names("nonsense"), []);
  assert.deepEqual(names("ode"), [], "only from the start of a word");
});

test("what has it in its name comes first", () => {
  assert.equal(names("workspace")[0], "Workspaces");
  assert.deepEqual(names("judge"), ["Model of the judge"]);
  assert.equal(names("model")[0], "Default model");
});
