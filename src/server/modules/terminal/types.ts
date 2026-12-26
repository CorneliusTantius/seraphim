/** `old` is how much it had written before this page came to it. */
export type Opened = { id: string; old: number };
/** What it wrote since the page last asked, up to `at`. Nothing follows once it is `over`. */
export type Written = { text: string; at: number; over: boolean };
