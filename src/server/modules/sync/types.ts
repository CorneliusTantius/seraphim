/** `at` and `url` are of the last time it worked, `error` says why the last try did not. `other`: the copy there comes from another computer. `ready`: what was fetched is used from the next start on. */
export type Synced = { busy: boolean; ready: boolean; at?: number; url?: string; error?: string; other?: boolean };
