# Ophanim

A small template for a personal web app: one page of cards, a Node server, and a menu to run it. No environment variables and no database.

## Start

```sh
npm install
npm start
```

`npm start` builds the page, starts the server in the background on http://127.0.0.1:20110 and shows a menu: `T` Tailscale on/off, `S` install or remove the systemd service, `R` restart, `H` hide (the server keeps running), `Q` stop.

For development: `npm run dev` rebuilds on changes (reload the page yourself), `npm test`, `npm run typecheck`.

## Start a new app from it

1. Copy the repo and change `id`, `name` and `port` in `src/app.ts`, and `name` in `package.json`.
2. Run `npm install`, which also updates the name in `package-lock.json`.
3. Add your first card.

## Layout

- `src/app.ts`: name and port
- `src/cli.ts`: the menu
- `src/server.ts`: serves the page and the API, on this computer only
- `src/api/`: the list of API calls, one line each
- `src/settings/`: example feature; saves to `~/.ophanim/settings.json`
- `web/src/cards/`: one folder per card; `status/` is the example
- `web/src/components/`: shared parts (Bar, Card, Modal, Fold, Pills, Select, Stats)
- `web/src/lib/`: calling the API, polling, formatting
- `web/src/styles/`: colours, spacing, buttons, tables

## Rules

- Small files, each feature in its own folder.
- A card uses `Card`, which owns the size, padding and scrolling. Spacing is only `--space` and `--half`.
- Data goes in `~/.<id>`, never in the repo.
