# Seraphim

A chat page over two agent SDKs, each with its own untouched loop: the Claude Agent SDK and the pi SDK. Pick the provider, model and thinking level in Settings.

## Start

```sh
npm install
npm start
```

`npm start` builds the page, starts the server in the background on http://127.0.0.1:20100 and shows a menu: `T` Tailscale on/off, `S` install or remove the systemd service, `R` restart, `H` hide (the server keeps running), `Q` stop.

For development: `npm run dev` rebuilds on changes (reload the page yourself), `npm test`, `npm run typecheck`.

## Providers

Sign in under Settings. The login stays on this computer.

- Claude: a Claude plan, or an Anthropic Console account.
- Pi: every account and API key pi supports. Only pi's providers and its loop are used, never its add-ons.

The chat has no tools yet, so a model can only write text. There is one chat, kept in memory: restarting the server clears it.

## Data

Everything is in `~/.seraphim`, and there are no environment variables to set. The only file outside it is the systemd service, if you install it.

- `settings.json`: title, provider, model and thinking
- `claude/`, `pi/`: each provider's own login, settings and sessions, apart from any Claude Code or pi you use yourself
- `seraphim.log`, `seraphim.pid`: the server

## Layout

Backend, in `src/`:

- `cli.ts`, `server.ts`: the menu, and the server for the page and the API (this computer only)
- `core/`: name and port, data folder, errors
- `providers/`: one file per provider (`claude.ts`, `pi.ts`), listed in `index.ts`; `homes.ts` has their folders
- `chat/`: the conversation
- `signin/`: the sign-in going on now, whichever provider it is for
- `settings/`: title, provider, model and thinking; saves to `~/.seraphim/settings.json`
- `api/`: the list of API calls, one line each

Frontend, in `web/src/`:

- `pages/`: `chat/` and `settings/`
- `components/`: shared parts (Bar, Card, Modal)
- `styles/`: colours, spacing, buttons and fields
- `lib/`: calling the API, polling

## Rules

- Small files, each feature in its own folder.
- A card uses `Card`, which owns the size, padding and scrolling. Spacing is only `--space` and `--half`.
- Data goes in `~/.<id>`, never in the repo.
