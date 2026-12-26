# Working on Seraphim

What the app does is in `docs/guide.md`; keep `README.md` short. This is how its code is put together.

## Map

A core, and modules it can do without. The core never imports a module: it only knows them by the type `Module` in `core/modules.ts`, which says all that one can add. A module may use the core freely.

Backend, in `src/server/`:

- `core/`
  - `app.ts`, `paths.ts`, `json.ts`, `errors.ts`, `secret.ts`, `text.ts`: name and port, data folder, saving files, small helpers
  - `workspaces/`: the folders tasks may work in, and the repos in them. `files/`: sending the files the person opens
  - `providers/`: all accounts and models, whichever SDK they come from; `types.ts` says what a provider, a conversation and a tool are
  - `wall.ts`: what a task can reach
  - `links.ts`: the ways to open the page from another device, and who may come in
  - `signin/`: the sign-in going on now, whatever it is for
  - `settings/`: the models with their thinking levels, and the task limit
  - `profiles/`: how the agents work; `start.ts` has what each workspace starts with
  - `modules.ts`: what a module is, and all they add to a session put together
  - `judge/`: what happens after a task. `judge.ts` scores it, `improve.ts` betters the profiles, `index.ts` calls them and the modules in order, `ask.ts` is how each of these helpers is asked
  - `tasks/`: running work in sessions of its own. `index.ts` has the line, the rounds and what is saved, `agent.ts` the agent that does the work, `model.ts` which model it gets
  - `chat/`: the main agent. `index.ts` has the calls from the page, `conversation.ts` one workspace's chat, `lead.ts` its tools, `show.ts` what it can put under an answer
  - `api.ts`: the list of API calls, one line each
- `modules/`: `index.ts` is the list, and each one's own `index.ts` says what it adds
  - `claude/`, `pi/`: the two SDKs. `provider.ts` is all that talks to one; `pi/apis.ts` has the custom APIs
  - `memory/`: what is remembered. `store.ts` saves, finds and hands it out, `librarian.ts` keeps it, `after.ts` is its part after a task
  - `skills/`: guides to kinds of work, in the same files, with `builder.ts` as the one that keeps them
  - `connections/`: the services tasks can use; `mcp.ts` is all that talks to them
  - `terminal/`: a shell for the person, one for each workspace. It has to stay behind the wall: tasks can reach the API too
  - `sync/`: the copy on GitHub, and back. Tasks can read the person's GitHub, so it is encrypted, and the API never gives the key. `restored.ts` is loaded before all else, to put a fetched copy in place
- `index.ts`, `cli.ts`: the server for the page and the API (this computer only), and the menu

What the main agent and the tasks are told is in the `prompts.ts` of `chat/` and `tasks/`, and what a module adds to that in its `index.ts`. A helper has its own in its file.

Page, in `src/web/`, in the same way. All it takes from the server are types and a few lists:

- `core/`: `chat/`, `settings/` (one file per tab), calling the API and polling; `modules.ts` says what a module can add. A chat shows as text (`chat/Transcript.tsx`) or, with "Less text", as angels and cards (`Angels.tsx`, moved by `springs.ts`, and `Deck.tsx`)
- `modules/`: `index.ts` is the list, with the tabs and pieces of `connections/`, `memory/`, `skills/` and `sync/`, and the button of `terminal/`. Its `Screen.tsx` is only loaded once it is opened, as xterm.js is large
- `ui/`: shared parts that know nothing of the app. `styles/tokens.css` holds every colour, size and timing, for dark and light; buttons and fields build on it

The website is `docs/index.html` with `site.css` and `site.js`, by hand and without a build. GitHub Pages publishes `docs/` from `main`. `pixel.woff2` is its own typeface for headings, where one pixel is a tenth of the font size, so those are in tens.

One request goes like this: `core/api.ts` → `chat/index.ts` → `conversation.ts` → the main agent calls `start_task` → `tasks/index.ts` → `agent.ts` opens a session → its report goes back to the main agent, and `judge/` looks at the work.

## To add

- **A module**: a folder in `src/server/modules/` whose `index.ts` has a `Module`, and its name in the list in `index.ts` there. If it has something on the page, the same in `src/web/modules/`. If the core has no place yet for what it needs, add that to the type, in words that fit any module.
- **A provider**: a module with a `provider`.
- **A service to pick**: a line in `modules/connections/services.ts`.
- **A tool for the main agent or for every task**: in the module it belongs to, in `open`. One that is part of the core goes in `chat/lead.ts` or `tasks/agent.ts`. When to use it goes in its description, or in the instructions if that is not enough.
- **A kind of agent**: an entry in `core/profiles/start.ts`.
- **A helper after a task**: `after` in a module, with `ask` from `core/judge/ask.ts`. Its name in `CREW` in `core/settings/types.ts` gives it a model in Settings.
- **Something new to show under an answer**: a `piece` in a module, or a `Piece` in `core/chat/types.ts`, read in `show.ts` there and drawn in `src/web/core/chat/Pieces.tsx`.
- **A settings tab**: a `tab` in a module on the page, or a file in `src/web/core/settings/`, listed in `Settings.tsx`. The search finds it by its lines in `find.ts`, or by the `words` of the module's tab.
- **An API call**: in `api` of a module, or a line in `core/api.ts`; the work itself belongs in its own file.

## Rules

- Each feature in its own folder, with small files. Types the page needs too are in `types.ts`.
- What is told to a model is code like any other: change it only on purpose, and say so.
- Data goes in `~/.seraphim`, never in the repo, and there are no environment variables.
- Throw `Refused` when the person or a model asked for something that cannot be. Its text goes back to them, so say what to do instead.
- Colours, sizes and spacing come from `tokens.css`, never as plain numbers in a component.
- No library for what a page of our own code does.
- No code for old data or old versions: change it and delete the old way.
- A `shortcut:` comment marks a known limit, and says when to do it properly.

## The package

`npm pack` builds the page and turns `src/server/` into JavaScript, both in `dist/`, because Node does not run TypeScript from an installed package. `PACKAGED` in `core/paths.ts` is true only there. It leaves out the login of a Claude plan, which Anthropic does not allow in an app others install, and work on the app's own source, which is not there.

To release: start the Release workflow by hand on `main` (`.github/workflows/release.yml`) and pick how to raise the version. It runs the checks, saves the version on `main`, makes the tag, and puts the package on the Releases page. Publishing to npm is commented out there.

## Check

`npm run typecheck && npm test`, a few seconds together. Tests use a made-up provider and a home folder of their own: set `process.env.HOME` before importing anything from `src/server/`, then import `src/server/modules/index.ts`, or there are no modules. To test a restart, import a file again with `?name` behind it; only that file starts anew, so what is saved is kept in the `index.ts` of its folder.

Do not start, stop or restart the app: the person runs it, and that ends the tasks at work.
