import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const home = realpathSync(mkdtempSync(join(tmpdir(), "app-"))), all = join(home, "all");
process.env.HOME = home; // never touches the real data
process.on("exit", () => rmSync(home, { recursive: true, force: true })); // last of all: pi may still save something of its own
for (const f of ["all/a/.git", "all/b/.git", "all/notes", "outside"]) mkdirSync(join(home, f), { recursive: true });
writeFileSync(join(all, "file"), ""); symlinkSync(join(home, "outside"), join(all, "link"));
const { addWorkspace, allowedFolder, describeWorkspaces, readWorkspaces, removeWorkspace } = await import("../src/server/core/workspaces/index.ts");

test("a folder is listed with the repos in it, a repo as itself", () => {
  assert.match(describeWorkspaces(""), /no workspaces yet/);
  assert.deepEqual(addWorkspace({ path: "~/all/" }), [{ path: all, isRepo: false, repos: ["a", "b"], missing: false }]);
  assert.deepEqual(addWorkspace({ path: join(all, "a") })[1], { path: join(all, "a"), isRepo: true, repos: [], missing: false });
  assert.match(describeWorkspaces(all), new RegExp(`${all}\n  ${all}/a \\(a repo\\)\n  ${all}/b \\(a repo\\)`));
  assert.ok(!describeWorkspaces(join(all, "a")).includes(join(all, "b"))); // only its own
});

test("wrong folders are refused", () => {
  for (const [path, why] of [["all", /full path/], [undefined, /full path/], ["~/nope", /no folder/], ["~/all/file", /no folder/], ["~/all", /already/], ["~", /your logins/], ["/", /your logins/], ["~/.seraphim", /your logins/]] as const) assert.throws(() => addWorkspace({ path }), why);
});

test("nothing outside a workspace is allowed, not even through a link or a similar name", () => {
  mkdirSync(`${all}-2`);
  assert.equal(allowedFolder("~/all/b"), join(all, "b"));
  assert.equal(allowedFolder(process.cwd()), realpathSync(process.cwd())); // the app's own source
  for (const path of [home, `${all}-2`, join(all, "link"), join(all, "..", "outside")]) assert.throws(() => allowedFolder(path), /not in a workspace/);
});

test("a folder that is gone is marked, and removing one leaves the folder alone", () => {
  rmSync(join(all, "a"), { recursive: true });
  assert.equal(readWorkspaces()[1].missing, true);
  assert.equal(removeWorkspace({ path: join(all, "a") }).length, 1);
  assert.deepEqual(removeWorkspace({ path: all }), []);
  assert.throws(() => allowedFolder(all), /not in a workspace/);
});
