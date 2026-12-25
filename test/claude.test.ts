import assert from "node:assert/strict";
import { test } from "node:test";
import { readLimits, readLogin } from "../src/server/modules/claude/provider.ts";

test("tells a plan login, a pay-per-use login and no login apart", () => { // as Claude reports them
  assert.deepEqual(readLogin({ subscriptionType: "Claude Pro", apiProvider: "firstParty" }), { plan: true, key: false });
  assert.deepEqual(readLogin({ tokenSource: "none", apiKeySource: "/login managed key" }), { plan: false, key: true });
  assert.deepEqual(readLogin({ tokenSource: "none", apiProvider: "firstParty" }), { plan: false, key: false });
});

test("only the limits a plan has are shown", () => {
  const at = "2026-12-24T11:40:00+00:00";
  assert.deepEqual(readLimits({ five_hour: { utilization: 0, resets_at: null }, seven_day: { utilization: 86, resets_at: at }, seven_day_opus: null, model_scoped: [{ display_name: "Fable", utilization: 7, resets_at: at }] }), [
    { account: "plan", name: "5-hour limit", used: 0, resetsAt: undefined },
    { account: "plan", name: "Weekly limit", used: 86, resetsAt: Date.parse(at) },
    { account: "plan", name: "Weekly limit for Fable", used: 7, resetsAt: Date.parse(at) },
  ]);
  assert.deepEqual(readLimits(null), []); // a key has none
});
