import "./sync/restored.ts"; // first: puts a copy fetched from GitHub in place, before anything reads its files
import { use } from "../core/modules.ts";
import { claude } from "./claude/index.ts";
import { connections } from "./connections/index.ts";
import { memory } from "./memory/index.ts";
import { pi } from "./pi/index.ts";
import { skills } from "./skills/index.ts";
import { sync } from "./sync/index.ts";
import { terminal } from "./terminal/index.ts";

/** Add a module here. Agents are told about them in this order, and memory looks for what fits a message before skills add to it. */
use([claude, pi, connections, memory, skills, terminal, sync]);
