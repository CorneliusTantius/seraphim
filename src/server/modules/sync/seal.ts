import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Refused } from "../../core/errors.ts";

export const newKey = () => randomBytes(32).toString("base64url");
const bytes = (key: string) => {
  const all = Buffer.from(key.trim(), "base64url");
  if (all.length !== 32) throw new Refused("That is not a whole key. It has 43 letters, digits, dashes and underscores.");
  return all;
};

/** Nobody can read it without the key, nor change it unseen. */
export function seal(data: Buffer, key: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", bytes(key), iv), sealed = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]);
}

export function unseal(all: Buffer, key: string) {
  const open = createDecipheriv("aes-256-gcm", bytes(key), all.subarray(0, 12), { authTagLength: 16 }).setAuthTag(all.subarray(12, 28));
  try { return Buffer.concat([open.update(all.subarray(28)), open.final()]); } catch { throw new Refused("The key does not fit this copy, or the copy was changed by someone else."); }
}
