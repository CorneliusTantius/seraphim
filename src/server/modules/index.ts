import { use } from "../core/modules.ts";
import { claude } from "./claude/index.ts";
import { connections } from "./connections/index.ts";
import { memory } from "./memory/index.ts";
import { pi } from "./pi/index.ts";
import { skills } from "./skills/index.ts";
import { terminal } from "./terminal/index.ts";

/** Add a module here. Agents are told about them in this order. */
use([claude, pi, connections, skills, memory, terminal]);
