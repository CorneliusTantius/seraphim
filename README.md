# Seraphim

A chat page over two agent SDKs, each with its own untouched loop: the Claude Agent SDK and the pi SDK. Pick the source, model and thinking level in Settings.

## Start

```sh
npm install
npm start
```

`npm start` builds the page, starts the server in the background on http://127.0.0.1:20100 and shows a menu: `T` Tailscale on/off, `S` install or remove the systemd service, `R` restart, `H` hide (the server keeps running), `Q` stop.

For development: `npm run dev` rebuilds on changes (reload the page yourself), `npm test`, `npm run typecheck`.

## Where models come from

- Claude: the Claude Code login on this computer, or `ANTHROPIC_API_KEY`.
- Pi: every provider `pi` is signed in to (`pi auth login <provider>`), including provider add-ons installed in pi.

Seraphim never asks for or stores a key. The chat has no tools yet, so a model can only write text. There is one chat, kept in memory: restarting the server clears it.

## Layout

- `src/app.ts`: name and port
- `src/cli.ts`: the menu
- `src/server.ts`: serves the page and the API, on this computer only
- `src/api/`: the list of API calls, one line each
- `src/chat/`: the chat, and one file per source (`claude.ts`, `pi.ts`), listed in `sources.ts`
- `src/settings/`: title, source, model and thinking; saves to `~/.seraphim/settings.json`
- `web/src/chat/`, `web/src/settings/`: the chat card and the settings modal
- `web/src/components/`: shared parts (Bar, Card, Modal, Fold, Pills, Select, Stats)
- `web/src/lib/`: calling the API, polling, formatting
- `web/src/styles/`: colours, spacing, buttons, tables

## Rules

- Small files, each feature in its own folder.
- A card uses `Card`, which owns the size, padding and scrolling. Spacing is only `--space` and `--half`.
- Data goes in `~/.<id>`, never in the repo.
