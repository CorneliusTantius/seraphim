import { SERVICES } from "../../server/modules/connections/services";
import { modules } from "../core/modules";
import { Connect } from "./connections/Connect";
import { Connections } from "./connections/Connections";
import { Memories } from "./memory/Memories";
import { Skills } from "./skills/Skills";
import { TerminalButton } from "./terminal/TerminalButton";

/** Add a module here if it has something on the page. Its tab comes in this order. */
modules.push(
  { tab: { title: "Connections", words: `mcp services tools add disconnect ${SERVICES.map((s) => s.name).join(" ")}`, page: Connections }, piece: { kind: "connect", view: Connect } },
  { tab: { title: "Memory", words: "remember facts librarian forget delete", page: Memories } },
  { tab: { title: "Skills", words: "guides builder delete", page: Skills } },
  { button: TerminalButton },
);
