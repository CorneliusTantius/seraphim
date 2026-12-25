import { Refused } from "../../core/errors.ts";
import type { Module } from "../../core/modules.ts";
import { begin } from "../../core/signin/index.ts";
import { addConnection, connectable, connectionsFor, listConnections, readConnections, removeConnection, shareConnection } from "./store.ts";

/** What the main agent is told: only tasks can use them. */
const MAIN = "\nA task can also use the services the person has connected for this workspace, such as a chat or a ticket app; you cannot. When something is about one, look in list_connections and give it to a task. If the one it needs is not connected here but can be, put it in show as connect and say in a few words what it is for: the person signs in right there, and you hear when it is done and go on with what they asked. Offer one only when it helps with what they want now, and never ask for a key or password in the chat.";

/** Services that tasks can use through their MCP server. */
export const connections: Module = {
  name: "connections",
  open({ who, workspace }) {
    if (who === "main") return { told: MAIN, tools: [{ name: "list_connections", description: "The services that tasks of this chat can use, and those the person could connect.", fields: {}, run: async () => listConnections(workspace) }] };
    return who === "task" ? connectionsFor(workspace) : {};
  },
  piece: {
    kind: "connect", about: "services that are not connected yet, each with a button to sign in", lines: "only the name, from list_connections",
    read(lines, workspace) {
      if (lines.length > 4) throw new Refused("Offer at most 4 services, the ones that matter most");
      return { services: [...new Set(lines.map((l) => connectable(l, workspace)))] };
    },
  },
  api: {
    "GET /api/connections": readConnections,
    "POST /api/connections": ({ workspace, service }) => begin(service ? String(service) : "New connection", (talk) => addConnection(talk, String(workspace), service)),
    "POST /api/connections/share": shareConnection,
    "POST /api/connections/remove": removeConnection,
  },
};
