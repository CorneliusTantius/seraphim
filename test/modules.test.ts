import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

test("the core knows no module by name, neither in the backend nor on the page", () => {
  for (const core of ["src/server/core", "src/web/core"]) {
    const files = readdirSync(core, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    assert.ok(files.length > 10);
    for (const f of files) assert.doesNotMatch(readFileSync(join(core, f), "utf8"), /(from|import\(?) ?"[./]*\/modules\//, `${core}/${f} imports a module. Let the module add it through ${core}/modules.ts instead`);
  }
});
