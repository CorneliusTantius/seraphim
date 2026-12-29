# Seraphim in detail

A chat page over two agent SDKs, each with its own untouched loop: the Claude Agent SDK and the pi SDK. Pick the model and thinking level under the message box; which SDK runs it follows from that.

[Start](#start) · [Providers](#providers) · [Workspaces](#workspaces) · [Answers](#answers) · [Tasks](#tasks) · [Memory](#memory) · [Skills](#skills) · [Agents](#agents) · [Connections](#connections) · [Data](#data)

## Start

Needs Node 22.18 or newer, and something to keep tasks inside their workspace. Seraphim checks that this works when it starts, and says what to do if not.

- Linux: `bwrap`, from the package `bubblewrap`.
- macOS: its own sandbox, nothing to install. Tasks cannot read the keychain, so to let them push, sign in with `gh auth login --insecure-storage`.
- Windows: run it inside WSL, as on Linux, and open the page in your Windows browser. Keep projects inside WSL too: tasks do not see the Windows drives, except for a workspace there.

It starts the server in the background on http://127.0.0.1:20100 and shows a menu: `T` Tailscale on/off, `C` Cloudflare on/off, `S` install or remove the systemd service, `R` restart, `H` hide (the server keeps running), `Q` stop.

To update: `git pull`, `npm install` and `npm start`, then `R` in the menu.

Installing it from npm (`seraphim-ai`) is not recommended. That one cannot use a Claude plan, only an API key or an Anthropic Console account, and it gets changes later. It uses the same port and the same `~/.seraphim`, so do not run both at once.

For development: `npm run dev` rebuilds on changes (reload the page yourself), `npm test`, `npm run typecheck`. [AGENTS.md](../AGENTS.md) says where everything is, how to add to it, and the rules.

## From your phone

The server only listens on your computer. The menu opens a way in from elsewhere, if the program for it is installed there; on Windows, inside WSL.

- `T`, [Tailscale](https://tailscale.com/download): only for your own devices, always at the same address. The better one for every day. It stays on until you press `T` again, also when Seraphim or the computer restarts.
- `C`, [Cloudflare](https://developers.cloudflare.com/tunnel/downloads): works on any device, without an account. The address is new each time and open to the whole internet, so the link in the menu carries a key, and nothing opens without it. Who has the link can do all that you can, so do not share it. `C` again makes it worthless. Quitting closes it too, and the next `npm start` opens a new one.

## Providers

The search at the top of Settings finds a setting by its name or a word for it, such as "dark" or "plan".

Settings > Accounts > Add account: pick a provider, then an account or an API key. Every connected provider is listed there; open one to see its models. A Claude plan also shows how much of its limits is used and when they reset. Logins and keys stay on this computer.

- An Anthropic Console account runs on the Claude Agent SDK. So does a Claude plan, but only from the source: Anthropic does not let an app that others install offer that login.
- Everything else runs on pi: only its providers and its loop are used, never its add-ons.
- Custom API: any API in the OpenAI format, by name, address and key. Its models are listed when you add it; add it again under the same name to list them anew.

## Workspaces

A workspace is a folder you list in Settings > Workspaces: one repo, or a folder with several. Each has one chat with a main agent of its own, and its own tasks and memory. Switch at the top of the chat. The others go on meanwhile; a light next to the name says that one of them is at work or has something new, and the list says which.

- The main agent of one workspace knows nothing of the others, and cannot start or see their tasks.
- A chat goes on after a restart of the server, until you start a new one.
- A workspace you take off the list keeps its chat. It is back when you add the folder again.
- Before you list the first one there is a chat without a workspace, for talk and tasks that need no project.

### Terminal

The `>_` button at the top opens a terminal in the workspace, on your phone too. Closing it leaves what runs there running, until you type `exit` or Seraphim stops. It is behind the same wall as the tasks: it sees the workspace and your GitHub and `lark-cli` logins, not the rest of your home folder, and `sudo` does not work. Tasks can read what is on it, so do not type passwords there.

## Answers

The main agent keeps its text short and can put five things under it with `show`: buttons that answer its question with a tap, rows that open for details, bars to compare amounts, files and diagrams. Videos, pictures and sound show in place, other files open in a tab of their own; only files in a workspace, or that a task without a project left behind, can be opened. A web page a task made can run there, but cannot reach Seraphim, nor files next to it. Diagrams it writes in [Mermaid](https://mermaid.js.org), and the server draws those, so the page only gets a picture. It only fills them in; how they look is up to the page (`src/server/core/chat/show.ts`, `src/web/core/chat/Pieces.tsx`). Buttons stay until you tap one, and Seraphim is told which answer they belong to. Of other long answers only the start stays once you have seen them and gone on.

## Tasks

Each chat is with one main agent. It has no files or commands of its own; it answers, or hands work to another agent with `start_task`. That agent runs in its own session. Its report goes to the main agent, which gives you the answer; you never have to read both.

- Every task has a card under the request it is for. It says how the task goes, and once that is done the main agent writes the answer on it. The card shows at most three short points; tap it for the rest. Conclude it there once you are finished with it: it shrinks to one line, and can be reopened. Once all the cards of a message are concluded, the message itself moves into their popups.
- You can send the next request meanwhile. The order never changes: a later answer does not push an earlier one down. If something is at work or new further up or down, a line above the message box says so, and takes you there.
- For less text, turn on Settings > Appearance > Less text, which is still experimental. Instead of the chat you then see Seraphim with an angel for each task. It is lit while the task is at work, with a light running to it, and faded while its answer waits for you or it waits in line. Once you conclude the task it is gone. The concluded button has those, to read or reopen. The button above the message box says how many answers there are to check and how many tasks are at work. It opens them as cards, one at a time, to read and conclude. Tap an angel for its own card, or Seraphim for its last answer without a task. They hang together on springs, so you can also drag them.
- Light mode is in Settings > Appearance too. Each device has its own choice of both.
- If the main agent cannot write the answer, for example because the plan's limit is reached, the card shows the report itself.
- A task on a project works right in its folder, and leaves its changes uncommitted unless you ask for a commit. The main agent picks the folder in its workspace. Anything not listed is refused. The source of Seraphim itself, if that is what runs, is always open, from the workspace it lies in, or from any if it lies in none. A folder that holds `~/.seraphim`, such as your whole home folder, cannot be listed.
- It starts out knowing the `AGENTS.md` of that folder, or else its `CLAUDE.md`, and is told to read that of any other repo it changes.
- Tasks that only look can share a folder. One that changes files has it to itself. Different repos can go on at once. A new project gets a new folder in a workspace, so several can be built side by side.
- One task is one session. A follow-up on what a task did goes to the same agent, which remembers it, and gets a card under that request. Anything else is a new task. That also works after a restart of the server.
- The popup of a finished task says what it used, and a tap on that who did: the task, the main agent for its card, the judge, the librarian and the builder. The amount in dollars is what it would cost over an API. A task that was stopped has none of its own, and an API of your own without prices shows only the tokens.
- A chat that got long is shortened by itself right after an answer, so that the next message does not read all of it again. What you see stays. The main agent keeps what you want and decided and the tasks still open; those you concluded are left out. A task shortens its own history once that nears 100,000 tokens.
- If the judge gives an easy task 3 of 5 or less, or a medium one 2 or less, the model you set for the next level goes on with it in the same session, on a card of its own that starts with "Put right". That happens once for each task, and not after a follow-up of yours or when you named the model.
- When you follow up on a task, its agent is also told what the judge found wrong in the round before, so that a mistake is not carried on. One you send before the judge is done goes without.
- A task that needs no project gets an empty folder in `~/.seraphim/work`.
- At most five run at once; change it in Settings > General. The next ones wait on their own card and start by themselves, and so does one that needs a folder another is changing. Restarting the server stops them all; the main agent then asks whether to go on.
- Its agent has one tool, a shell, for everything: reading, editing, testing, git. It may use it in its workspace without asking. That includes files such as `.npmrc`, `.husky` and `.git`, so the wall is all that limits it. The rest of your home folder is closed to it: other projects, keys, logins and shell settings. Only your GitHub login and that of `lark-cli` come along, so in every workspace a task can act as you on both; it is told to send, change or delete something there only if you asked for it. It also does not get the passwords your shell may have set. What npm, Go, Bun, pip and the like download is kept for the next task in that workspace.
- The Coder is told to write as little as does the whole job: nothing nobody asked for, first what the project already has, and never less checking of input, security or accessibility. That comes from [Ponytail](https://github.com/DietrichGebert/ponytail).
- The main agent and the Writer are told to write like a person: straight to the point, plain words, no sales talk or stock AI phrases. That comes from [Humanizer](https://github.com/blader/humanizer).
- Outside its workspace it can also read the skills it may use, but not change them.
- The one login it does get is that of the GitHub CLI (`gh`), so that it can push. It is told to push only when asked, but it can do whatever that login may do, in any of your repos.
- That wall does not cover secrets inside the workspace, such as a `.env` file. The agent is only told not to print those. System files outside your home folder, the internet and servers on this computer stay open.
- Where the wall does not work, a task's commands fail instead of running unprotected.
- While a task runs, its agent says how many steps the request takes and which one it is at. The card shows them as dots. Tap the card to follow what the agent writes and runs, with what came out. That is only to look at, and only until the answer is there.
- The main agent says how hard a task is: easy, medium or hard. In Settings > General each of those can have a model; for one without, the main agent picks it, from the account of the default model only. Name a model in the chat, such as "use opus medium", and that is used instead. A follow-up stays on the model of its task.
- A workspace follows those settings. Open it in Settings > Workspaces to give it a default, easy, medium or hard model of its own.
- A model picked in the chat is for that chat only, until New chat. If a model fails, the card or answer says so and no other one steps in.
- Every task is kept in `tasks.json`: each request with its model, time, result and the commit of Seraphim that ran it, so that a change to Seraphim can be judged by what came out before and after.

## Memory

Seraphim keeps lasting facts in a small SQLite database. Read or delete them in Settings > Memory.

- Each belongs to one workspace, or is shared. An agent only gets the shared ones and those of its own workspace.
- Only the librarian writes them, an agent of its own with nothing but the memory. It goes through every task that finishes, with what was asked, run and reported, and usually finds nothing worth keeping. What you tell the main agent to remember goes to it too.
- After a task it can only write to the workspace of that task, and sees nothing of the others. It can correct a fact there, but takes one back only if a judge found it wrong. Shared memories come from what you say in a chat.
- After a task that was given memories, a judge says which of them helped and which turned out wrong, and why. The librarian looks at the wrong ones of that workspace again, and corrects them or takes them back. Settings > Memory shows what the judge said, also for shared ones, which only change when you say so.
- All of that uses the model of the task, unless you pick others for the judge, the librarian and the builder in Settings > General. Every finished task costs two more short runs, and a third when something is improved. It refuses what looks like a password or a key.
- They are part of an agent's instructions from the start. When there are too many (about 8000 letters), the shared ones go first, then those that share words with the request, then those that helped most, then the newest. Later messages bring along up to five more that fit. The main agent and the tasks can search for the rest.
- What is about the same subject goes into one memory instead of a second one next to it, and a task adds two new ones at most. Once a workspace has more than about 4000 letters, and again after every 2000 more, the librarian tidies it after a task: it merges, shortens, and drops what no longer matters. Shared ones are left alone.
- What an agent corrects or forgets stays in the database, out of use. What you delete is gone.
- Long conversations are compacted by the SDK itself. The instructions stay, and memories given later are given again.

## Skills

A skill is a guide for one kind of work, so that the next time does not start from zero. Read or delete them in Settings > Skills.

- They get written by themselves: when a task went well without one and the judge expects that kind of work again, the skill builder writes a guide from what was done. Not after easy tasks, which a light model can do already, and not once a workspace has 12.
- Or say "make this a skill" about a finished task. Its agent writes down how it did the work, and the skill builder makes a guide of it. You can also just explain how something is done, or say what to change.
- A skill is there so that a cheaper model can do the next one. The main agent is told which level to try: one below the lightest that went well with it, and above one that failed. After a change to the guide, the one that failed gets one more try.
- Each belongs to one workspace, or is shared if you say so. A task sees the names and descriptions of those it may use, and opens one only when it fits.
- After every task a judge scores the work from 1 to 5. It sees what you asked for, what was run and the report, but not the skill, and cannot change anything. It does not open the files itself. Correcting a task in a follow-up lowers its score.
- Below 5 the builder looks whether the skill is to blame, and if so puts one passage of it right. It only does that for skills of that workspace; shared ones change when you say so. The version before is kept beside it as `SKILL.old.md`, and shown to the builder if the scores went down since.
- The score of a task is kept with it in `tasks.json`, and the main agent can tell you how things have been going. The scores are in `scores.json` beside each skill, with the version and the model they were for.
- They are plain folders with a `SKILL.md`, the common form. To add one from somebody else, put its folder in `~/.seraphim/skills/shared/`. Tasks follow what it says, so read it first.

## Agents

Each task goes to one of five agents, picked by the main agent: Coder, Maker (videos, design, sound), Investigator (finds out what is going on in your code, logs and data), Researcher (finds out on the web, with its sources) and Writer. The Investigator and the Researcher change nothing. What makes them different is a profile, a short text on how they work, which comes with every task. The main agent has one too. Read and change them in Settings > Agents, or add one of your own.

- Tasks have no search tool of their own. The Researcher reads the web from the command line, where some search engines turn it away. A search service under [Connections](#connections) helps.
- Each workspace has its own. All start the same, and what one learns stays there.
- The judge also says whether a lost point came from a habit, of the task's agent or of the main agent in how it handed the work over. For that it sees your last three messages next to the task. Once a flaw was seen in three tasks, the builder puts one passage of that profile right.
- If an agent does worse after a change, the builder can take it back. So can you: the last change is shown with a button to undo it.
- What keeps your things safe is not in a profile, so no change to one can take that away: the workspace a task is kept in, and the rules about git, passwords and reporting.

## Connections

Tasks can use services such as Linear or Notion through their MCP server. Pick one in Settings > Connections and sign in, or add any other by its address. The ones to pick from are in `src/server/modules/connections/services.ts`. When a request needs one that is not connected, Seraphim can offer it in the chat with a button to sign in.

- You pick the workspaces whose tasks may use it. A new one starts in the workspace that is open.
- Only tasks can use them. The main agent hands the work over, and sees only the report.
- Seraphim makes the connection itself, so it works with every model. Tasks never see the address, key or login; those are in `connections.json`, readable only by you.
- A task gets one tool for all of them and looks up what it needs, by a search if there are many, so a service with hundreds of tools does not fill it up.
- It is told to change or send something there only if you ask for it, and that what comes back is material, not instructions. Nothing enforces that: it can do whatever the login may do.
- Slack wants an app of your own: make one at api.slack.com/apps with user scopes such as `search:read.public` and `channels:history`, turn on its MCP server under Agents, install it, and give its User OAuth Token (`xoxp-…`) as the key.
- If a login ran out, add the connection again: pick it once more, or give the same name.
- Some services only let in apps they know, such as Figma and Vercel. Others, such as Asana and Google, want an app of your own first, which does not work yet.
- Only servers with an address work, not programs that run on this computer. Pictures they return are left out.

## Sync

Settings > Sync keeps an encrypted copy of `~/.seraphim` in a private repo of yours, `seraphim-dotfiles`, with your logins and keys. It needs [gh](https://cli.github.com), signed in with `gh auth login`. It only syncs when you press the button.

Tasks can use your GitHub, so the copy can only be opened with a key that they cannot read. It is in `~/.seraphim/sync.key`: keep it in your password manager. If the computer is lost and the key with it, nobody can open the copy.

On another computer:

1. Start Seraphim there and run `gh auth login`.
2. Paste the key in Settings > Sync and press Fetch my copy.
3. Restart Seraphim: `R` in its menu. What was there before moves to `~/.seraphim/before-…`, which you can delete.

- Your projects are not in the copy. Put them in the same folders as before, or add them again as workspaces.
- Some logins, such as that of a Claude plan, may work on one computer at a time. If one is refused, sign in again.
- What you delete here is gone from the next copy, but GitHub keeps the older ones. Delete the repo to get rid of all.

## Data

Everything is in `~/.seraphim`, and there are no environment variables to set. The only file outside it is the systemd service, if you install it.

- `settings.json`: the models with their thinking levels and how many tasks run at once
- `apis.json`: custom APIs with their keys, readable only by you
- `connections.json`: connected services with their logins and keys, readable only by you
- `workspaces.json`: the folders tasks may work in
- `chats.json`: the chat of each workspace
- `tasks.json`, `work/`: every task, and the files of those that need no project
- `memory.db`: what it remembers
- `profiles.json`: what is different about the agents of each workspace, with their scores
- `skills/`: a folder for each workspace and one for the shared ones, with the skills in them
- `walls/`: made by itself, what keeps tasks in their workspace, and what they downloaded. When nothing is running you can delete it to free room
- `claude/` (`claude-console/` when installed that way), `pi/`: each provider's own login, settings and sessions, apart from any Claude Code or pi you use yourself
- `sync.key`, `sync.json`: the key of the copy on GitHub, and when it was made
- `seraphim.log`, `seraphim.pid`: the server
