import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./paths.ts";

/** Reads a file in the data folder. A damaged file throws instead of quietly starting over. */
export const readJson = <T>(name: string, empty: T): T => (existsSync(join(DATA_DIR, name)) ? JSON.parse(readFileSync(join(DATA_DIR, name), "utf8")) : empty);

/** Only this user can read what it saves. A crash halfway leaves the old file whole. */
export function saveJson(name: string, data: unknown) {
  const file = join(DATA_DIR, name);
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
