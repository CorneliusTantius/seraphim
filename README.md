<p align="center">
  <img src="docs/pictures/banner.svg" width="100%" alt="Seraphim. Gets better with every task. Your own AI agent.">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/seraphim-ai"><img src="https://img.shields.io/npm/v/seraphim-ai?logo=npm&color=cfcfd1&labelColor=161617" alt="npm version"></a>
  <img src="https://img.shields.io/badge/Node-22.18%2B-cfcfd1?logo=nodedotjs&logoColor=white&labelColor=161617" alt="Node 22.18 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-cfcfd1?labelColor=161617" alt="MIT license"></a>
</p>

<p align="center">
  An AI agent on your own computer. You chat with one agent, it hands the work to others,<br>
  and after every task it remembers, scores itself and improves.
</p>

<p align="center">
  <img src="docs/pictures/chat.jpg" width="100%" alt="The chat: two finished tasks, one at work, and an answer with bars and buttons">
</p>

## Start

```sh
git clone https://github.com/CorneliusTantius/seraphim.git
cd seraphim
npm install
npm start
```

Open http://127.0.0.1:20100 and add an account: a Claude plan, an API key, or [another provider](docs/guide.md#providers).

| | Also needs |
|---|---|
| **Linux** | `bubblewrap` |
| **macOS** | nothing |
| **Windows** | WSL, then as on Linux |

### Or from npm

```sh
npm install -g seraphim-ai
seraphim-ai
```

The same app, but without Claude plans: there Claude needs an API key or a Console account.

## What it does

<table>
<tr>
<td width="50%" valign="top"><img src="docs/pictures/tasks.svg" width="36" alt=""><br><b>Tasks</b><br>Ask for several things at once. Each gets a card, and they run side by side.</td>
<td width="50%" valign="top"><img src="docs/pictures/agents.svg" width="36" alt=""><br><b>Agents</b><br>Coder, Maker, Investigator and Writer, or one of your own.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/pictures/memory.svg" width="36" alt=""><br><b>Memory</b><br>Keeps what is worth knowing, and corrects what turned out wrong.</td>
<td width="50%" valign="top"><img src="docs/pictures/skills.svg" width="36" alt=""><br><b>Skills</b><br>Turns work that went well into a guide for the next time.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/pictures/connections.svg" width="36" alt=""><br><b>Connections</b><br>Linear, Notion, Slack and more, through MCP.</td>
<td width="50%" valign="top"><img src="docs/pictures/wall.svg" width="36" alt=""><br><b>Walled in</b><br>Tasks cannot open the rest of your home folder. <a href="docs/guide.md#tasks">What that covers</a></td>
</tr>
</table>

## How it gets better

<p align="center">
  <img src="docs/pictures/how.svg" width="720" alt="You ask Seraphim, it hands the work to an agent, then a judge scores it, a librarian remembers, and a builder improves the agents">
</p>

## More

- [Everything in detail](docs/guide.md)
- [How the code is put together](AGENTS.md)
- [MIT license](LICENSE)

Built on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) and [pi](https://pi.dev), with ideas from [Ponytail](https://github.com/DietrichGebert/ponytail) and [Humanizer](https://github.com/blader/humanizer).
