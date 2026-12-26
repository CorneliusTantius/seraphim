import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../../core/paths.ts";

/** What was fetched from GitHub lies here until the next start: everything else reads its files once, and would save the old ones over them. */
export const RESTORED = join(DATA_DIR, "restored");

/** Puts it in place. What was there moves to a folder of its own, since nothing else has it. */
if (existsSync(RESTORED)) {
  const before = join(DATA_DIR, `before-${Date.now()}`);
  mkdirSync(before, { mode: 0o700 });
  for (const name of readdirSync(RESTORED)) {
    if (existsSync(join(DATA_DIR, name))) renameSync(join(DATA_DIR, name), join(before, name));
    renameSync(join(RESTORED, name), join(DATA_DIR, name));
  }
  rmdirSync(RESTORED);
}
