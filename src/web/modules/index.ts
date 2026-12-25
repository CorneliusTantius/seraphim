import { modules } from "../core/modules";
import { Connect } from "./connections/Connect";
import { Connections } from "./connections/Connections";
import { Memories } from "./memory/Memories";
import { Skills } from "./skills/Skills";

/** Add a module here if it has something on the page. Its tab comes in this order. */
modules.push(
  { tab: { title: "Connections", page: Connections }, piece: { kind: "connect", view: Connect } },
  { tab: { title: "Memory", page: Memories } },
  { tab: { title: "Skills", page: Skills } },
);
