import { createMermaid } from "mermaid";
import { connectable } from "../../access/connections/index.ts";
import { Refused } from "../../core/errors.ts";
import { describeFile } from "../../access/files/index.ts";
import type { Piece } from "./types.ts";

const NUMBER = /^(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?!\d|[.,]\d)\s*(.*)$/;

const WIDEST = 500; // what still fits a phone at two thirds of its size
const mermaid = createMermaid();
mermaid.initialize({ // the colours of web/src/styles/tokens.css, which a picture cannot reach
  theme: "base", fontFamily: "system-ui, sans-serif",
  themeVariables: { darkMode: true, background: "#161617", primaryColor: "#202022", primaryTextColor: "#eeeeef", primaryBorderColor: "#6b6b6e", lineColor: "#9b9b9e", secondaryColor: "#2a2a2c", tertiaryColor: "#161617", textColor: "#eeeeef", fontSize: "15px" },
  flowchart: { nodeSpacing: 20, rankSpacing: 28, padding: 8, wrappingWidth: 130 }, state: { nodeSpacing: 20, rankSpacing: 28 }, er: { nodeSpacing: 40, rankSpacing: 40 }, sequence: { actorMargin: 16, width: 100, diagramMarginX: 8, messageMargin: 28 },
});

/** Reads what the main agent wants to show. It writes plain lines, because every model gets those right. What it gets wrong is told back to it. Files are looked for in `workspace`. */
export async function readPiece({ kind, title, lines }: Record<string, string | undefined>, workspace: string): Promise<Piece> {
  const all = (lines ?? "").split("\n").map((l) => l.trim()).filter(Boolean), name = title?.trim() || undefined;
  if (!all.length) throw new Refused("There are no lines to show");
  if (kind === "buttons") {
    if (all.length > 4 || all.some((l) => l.length > 60)) throw new Refused("Give at most 4 buttons of at most 60 characters");
    return { kind, options: [...new Set(all)] };
  }
  if (kind === "connect") {
    if (all.length > 4) throw new Refused("Offer at most 4 services, the ones that matter most");
    return { kind, services: [...new Set(all.map((l) => connectable(l, workspace)))] };
  }
  if (kind === "diagram") {
    const { svg } = await mermaid.render("diagram", lines!).catch((e: Error) => { throw new Refused(`Mermaid cannot draw it: ${e.message}`); });
    const wide = Math.ceil(Number(/viewBox="\S+ \S+ (\S+)/.exec(svg)?.[1]) || 300);
    if (wide > WIDEST) throw new Refused(`That is ${wide} wide, and a phone fits ${WIDEST}. Draw it again with less side by side: only the main steps, shorter labels, and ways out such as errors gathered in one box or left for the text`);
    return { kind, title: name, svg, wide };
  }
  const cells = all.map((l) => l.split("|").map((c) => c.trim()));
  if (all.length > 6) throw new Refused("Give at most 6 lines: those that matter most, and the rest summed up in the last");
  if (kind === "rows") return { kind, title: name, rows: cells.map(([name, value, ...more]) => ({ name, value: value || undefined, more: more.join(" | ") || undefined })) };
  if (kind === "files") return { kind, title: name, files: all.map((path) => describeFile(path, workspace)) };
  if (kind !== "bars") throw new Refused("The kind is buttons, rows, bars, files, diagram or connect");
  const units = new Set<string>(), bars = cells.map(([name, text = ""]) => {
    const [, before, whole, part = "", after] = NUMBER.exec(text) ?? [];
    if (!whole || /[-−]/.test(before)) throw new Refused(`"${name}" needs a number from 0 up after the |`);
    units.add(`${before.trim()} ${after}`);
    return { name, text, value: Number(whole.replaceAll(",", "") + part) };
  });
  if (units.size > 1) throw new Refused("Give every bar in the same unit, such as 900 MB and 8000 MB"); // or their lengths would lie
  return { kind, title: name, bars };
}
