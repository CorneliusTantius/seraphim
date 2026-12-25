/** A service that tasks can use, as the page shows it: never with its key or login. `workspaces` are those whose tasks may. */
export type Connection = { name: string; host: string; workspaces: string[] };
