# Working on Seraphim

What the app does is in `README.md`. This is how its code is put together.

## Map

Backend, in `src/`. Each group may import from the ones above it in this list, never from those below.

- `core/`: name and port, data folder, saving files, errors
- `access/`: what the app and its tasks can reach
  - `providers/`: one file per SDK (`claude.ts`, `pi.ts`), listed in `index.ts`; `types.ts` says what a provider, a conversation and a tool are; `homes.ts` has their folders, `apis.ts` the custom APIs, `wall.ts` what a task can reach
  - `signin/`: the sign-in going on now, whichever provider it is for
  - `connections/`: the services tasks can use; `mcp.ts` is all that talks to them
  - `workspaces/`: the folders tasks may work in, and the repos in them
  - `files/`: sending the files the person opens
- `settings/`: the models with their thinking levels, and the task limit
- `knowledge/`
  - `memory/`: saving, finding and handing out what is remembered
  - `skills/`: the same for guides to kinds of work
- `agents/`
  - `profiles/`: how the agents work; `start.ts` has what each workspace starts with
  - `chat/`: the main agent. `index.ts` has the calls from the page, `conversation.ts` one workspace's chat, `lead.ts` its tools, `show.ts` what it can put under an answer
  - `tasks/`: running work in sessions of its own. `index.ts` has the line, the rounds and what is saved, `agent.ts` the agent that does the work, `model.ts` which model it gets
  - `crew/`: what happens after a task, one file per helper: `judge.ts`, `librarian.ts`, `builder.ts`; `index.ts` calls them in order
  - What the main agent and the tasks are told is in the `prompts.ts` beside them. A helper of the crew has it in its own file.
- `api/`: the list of API calls, one line each
- `server.ts`, `cli.ts`: the server for the page and the API (this computer only), and the menu

Page, in `web/src/`:

- `pages/`: `chat/` and `settings/` (one file per tab, listed in `Settings.tsx`)
- `components/`: shared parts. `lib/`: calling the API, polling, reading markdown
- `styles/`: `tokens.css` holds every colour, size and timing; buttons and fields build on it

One request goes like this: `api` → `chat/index.ts` → `conversation.ts` → the main agent calls `start_task` → `tasks/index.ts` → `agent.ts` opens a session → its report goes back to the main agent, and `crew/` looks at the work.

## To add

- **A provider**: a file in `access/providers/` that is a `Provider`, and its name in `index.ts` there.
- **A service to pick**: a line in `access/connections/services.ts`.
- **A tool for the main agent**: an entry in `tools` in `agents/chat/lead.ts`. When to use it goes in its description, or in `prompts.ts` if that is not enough.
- **A tool for every task**: in `also` in `agents/tasks/agent.ts`.
- **A kind of agent**: an entry in `agents/profiles/start.ts`.
- **A helper after a task**: a file in `agents/crew/` that uses `ask`, a call in `index.ts` there, and its name in `CREW` in `settings/types.ts`, which gives it a model in Settings.
- **Something new to show under an answer**: a `Piece` in `agents/chat/types.ts`, read in `show.ts`, drawn in `web/src/pages/chat/Pieces.tsx`.
- **A settings tab**: a file in `web/src/pages/settings/`, listed in `Settings.tsx`.
- **An API call**: a line in `api/index.ts`; the work itself belongs in its own folder.

## Rules

- Each feature in its own folder, with small files. Others use its `index.ts`; types the page needs too are in `types.ts`.
- What is told to a model is code like any other: change it only on purpose, and say so.
- Data goes in `~/.seraphim`, never in the repo, and there are no environment variables.
- Throw `Refused` when the person or a model asked for something that cannot be. Its text goes back to them, so say what to do instead.
- Colours, sizes and spacing come from `tokens.css`, never as plain numbers in a component.
- No library for what a page of our own code does.
- No code for old data or old versions: change it and delete the old way.
- A `shortcut:` comment marks a known limit, and says when to do it properly.

## The package

`npm pack` builds the page and turns `src/` into JavaScript in `dist/`, because Node does not run TypeScript from an installed package. `PACKAGED` in `core/paths.ts` is true only there. It leaves out the login of a Claude plan, which Anthropic does not allow in an app others install, and work on the app's own source, which is not there.

To release: raise the version with `npm version minor --no-git-tag-version` (or `patch`), commit and push it, and start the Release workflow by hand on `main` (`.github/workflows/release.yml`). It runs the checks, makes the tag and puts the package on the Releases page. It is not on npm yet: with a token in the secret `NPM_TOKEN` the same workflow also publishes it there.

## Check

`npm run typecheck && npm test`, a few seconds together. Tests use a made-up provider and a home folder of their own: set `process.env.HOME` before importing anything from `src/`. To test a restart, import a file again with `?name` behind it; only that file starts anew, so what is saved is kept in the `index.ts` of its folder.

Do not start, stop or restart the app: the person runs it, and that ends the tasks at work.
