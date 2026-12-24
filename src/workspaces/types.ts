/** A folder the agents may work in: a repo itself, or a folder with repos in it (`repos` has their names). */
export type Workspace = { path: string; isRepo: boolean; repos: string[]; missing: boolean };
