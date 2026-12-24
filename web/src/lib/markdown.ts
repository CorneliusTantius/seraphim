import { type ComponentChild, h } from "preact";

/** Markdown as page elements. Never as HTML: a model's text can come from anywhere, so tags in it are shown, not run.
 *  shortcut: the parts models use. Links by reference ([a][1]) and HTML stay as they were typed. */
export const markdown = (text: string): ComponentChild[] => blocks(text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"));

/** The first thing a text really says: its first paragraph below any headings and lines. */
export const gist = (text: string) => text.trim().replace(/^(#{1,6} .*|-{3,})$/gm, "\n").split(/\n\s*\n/).map((b) => b.trim()).find(Boolean) ?? text;

/** Its first three points for a card, without marks: its own list, or else the sentences it starts with. */
export const points = (text: string) => {
  const items = text.split("\n").flatMap((l) => /^\s*(?:[-*+]|\d+[.)])\s+(\S.*)/.exec(l)?.[1] ?? []);
  return (items.length ? items : gist(text).split(/(?<=[.!?;])\s+/)).slice(0, 3).map((p) => p.replace(/\*\*|[`#]/g, "").replace(/[.;]\s*$/, ""));
};

/** One line of it, such as a name with `code` in it. */
export const markedLine = (text: string): ComponentChild[] => inline(text);

const FENCE = /^( {0,3})(`{3,}|~{3,})([^`]*)$/, HEADING = /^ {0,3}(#{1,6})(?: +(.*?))??(?: +#+)? *$/, LINE = /^ {0,3}([-*_])(?: *\1){2,} *$/, QUOTE = /^ {0,3}> ?/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])( +|$)/, UNDER = /^ {0,3}(=+|-+) *$/, DIVIDER = /^ *\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/;
const indent = (line: string) => line.search(/\S|$/);
const blank = (line?: string) => !line?.trim();

/** Splits a row at each | that is not escaped. */
const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"));
const isTable = (lines: string[], i: number) => lines[i].includes("|") && DIVIDER.test(lines[i + 1] ?? "") && cells(lines[i]).length === cells(lines[i + 1]).length;
/** Whether line `i` ends the paragraph above it. Of numbered lists only one from 1 does, or "in\n2024. Then" would become a list. */
const breaks = (lines: string[], i: number) => blank(lines[i]) || [FENCE, HEADING, LINE, QUOTE].some((r) => r.test(lines[i])) || /^ *([-*+]|1[.)]) +\S/.test(lines[i]) || isTable(lines, i);

const DEEPEST = 20; // further in it stays plain text, or a text made of nothing but marks would run out of stack

/** `tight` leaves the paragraphs of a plain list without space around them. */
function blocks(lines: string[], depth = 0, tight = false): ComponentChild[] {
  if (depth > DEEPEST) return [lines.join("\n")];
  const out: ComponentChild[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i], from = i;
    let found: RegExpExecArray | null;
    if (blank(line)) i++;
    else if ((found = FENCE.exec(line))) {
      const [, pad, mark] = found, end = new RegExp(`^ {0,3}${mark[0]}{${mark.length},} *$`);
      while (++i < lines.length && !end.test(lines[i]));
      out.push(code(lines.slice(from + 1, i++).map((l) => l.slice(Math.min(indent(l), pad.length)))));
    } else if ((found = HEADING.exec(line))) { out.push(h(`h${Math.min(found[1].length + 2, 6)}`, null, ...inline(found[2] ?? ""))); i++; } // the page's own headings come first
    else if (LINE.test(line)) { out.push(h("hr", null)); i++; }
    else if (QUOTE.test(line)) {
      while (++i < lines.length && (QUOTE.test(lines[i]) || !breaks(lines, i)));
      out.push(h("blockquote", null, ...blocks(lines.slice(from, i).map((l) => l.replace(QUOTE, "")), depth + 1)));
    } else if (ITEM.test(line)) { const [made, next] = list(lines, i, depth + 1); out.push(made); i = next; }
    else if (isTable(lines, i)) {
      const align = cells(lines[i + 1]).map((c) => (/^:?-+:$/.test(c) ? (c[0] === ":" ? "center" : "right") : c[0] === ":" ? "left" : ""));
      const row = (tag: string, line: string) => { const own = cells(line); return h("tr", null, ...align.map((a, n) => h(tag, a ? { style: { textAlign: a } } : null, ...inline(own[n] ?? "")))); };
      for (i += 2; i < lines.length && !breaks(lines, i); i++);
      out.push(h("div", { class: "wide", tabIndex: 0 }, h("table", null, h("thead", null, row("th", line)), h("tbody", null, ...lines.slice(from + 2, i).map((l) => row("td", l))))));
    } else if (indent(line) >= 4) {
      while (++i < lines.length && (blank(lines[i]) || indent(lines[i]) >= 4));
      out.push(code(lines.slice(from, i).join("\n").trimEnd().split("\n").map((l) => l.slice(4))));
    } else {
      while (++i < lines.length && !UNDER.test(lines[i]) && !breaks(lines, i));
      const text = inline(lines.slice(from, i).map((l) => l.trim()).join("\n"));
      if (i < lines.length && UNDER.test(lines[i])) out.push(h(lines[i++].includes("=") ? "h3" : "h4", null, ...text));
      else out.push(...(tight ? text : [h("p", null, ...text)]));
    }
  }
  return out;
}

const code = (lines: string[]) => h("pre", { tabIndex: 0 }, h("code", null, lines.join("\n")));

/** The list that starts at line `i`, and the line after it. */
function list(lines: string[], i: number, depth: number): [ComponentChild, number] {
  const [, pad, first] = ITEM.exec(lines[i])!, kind = first.at(-1), items: string[][] = [];
  let loose = false;
  for (;;) {
    const [whole, , mark, gap] = ITEM.exec(lines[i])!, inner = gap.length > 4 ? pad.length + mark.length + 1 : whole.length, own = [lines[i].slice(inner)];
    // What belongs to the item is indented. Two spaces are enough, although a numbered one strictly needs three: models get that wrong.
    for (i++; i < lines.length; i++) {
      const deep = indent(lines[i]), next = blank(lines[i]);
      if (!next && deep < pad.length + 2 && (blank(lines[i - 1]) || ITEM.test(lines[i]) || breaks(lines, i))) break;
      own.push(lines[i].slice(Math.min(deep, inner)));
    }
    const gapped = own.length > 1 && blank(own.at(-1));
    while (own.length > 1 && blank(own.at(-1))) own.pop();
    items.push(own);
    const more = i < lines.length ? ITEM.exec(lines[i]) : null, goes = !!more && more[2].at(-1) === kind && !LINE.test(lines[i]) && more[1].length >= pad.length;
    if ((goes && gapped) || own.some((l, n) => n && blank(l) && !blank(own[n + 1]) && indent(own[n + 1]) < 2 && !ITEM.test(own[n + 1]))) loose = true;
    if (!goes) break;
  }
  const start = parseInt(first);
  return [h(start >= 0 ? "ol" : "ul", start >= 0 && start !== 1 ? { start } : null, ...items.map((own) => {
    const todo = /^\[([ xX])\] +(?=\S)/.exec(own[0]);
    if (todo) own[0] = own[0].slice(todo[0].length);
    return h("li", todo ? { class: "todo" } : null, todo && h("input", { type: "checkbox", checked: todo[1] !== " ", disabled: true }), ...blocks(own, depth, !loose));
  })), i];
}

const ENTITY = /&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,6}));/, named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const entities = (text: string) => text.replace(new RegExp(ENTITY, "g"), (_, name, code) => named[name] ?? String.fromCodePoint(+code));
const LINK = /!?\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\( *(<[^<>\n]*>|(?:[^\s()\\]|\\.|\([^\s()]*\))*)(?: +(?:"[^"]*"|'[^']*'))? *\)/y;
const TAGS: Record<string, string> = { "**": "strong", __: "strong", "*": "em", _: "em", "~~": "del" };
const wordy = (c?: string) => !!c && /[\p{L}\p{N}_]/u.test(c);

/** Only addresses that open a page or a mail. A picture stays a link: loading it would tell its site that you looked. */
const link = (to: string, label: ComponentChild[]) => (/^(https?:|mailto:)/i.test(to) ? h("a", { href: to, target: "_blank", rel: "noreferrer" }, ...label) : h("span", null, ...label));

function inline(text: string, depth = 0, linked = false): ComponentChild[] {
  if (depth > DEEPEST) return [text];
  const out: ComponentChild[] = [], open = new Set<string>(); // marks that never close, so that a text full of them stays fast
  let plain = "", i = 0;
  const add = (made: ComponentChild, to: number) => { if (plain) out.push(plain); plain = ""; out.push(made); i = to; };
  while (i < text.length) {
    const c = text[i], at = <T extends RegExp>(r: T) => { r.lastIndex = i; return r.exec(text); };
    let found: RegExpExecArray | null;
    if (c === "\\" && (found = at(/\\([!-/:-@[-`{-~])/y))) { plain += found[1]; i += 2; }
    else if (c === "\\" && text[i + 1] === "\n") i++;
    else if (c === "\n") { plain = plain.trimEnd(); add(h("br", null), i + 1); }
    else if (c === "`") {
      const run = at(/`+/y)![0], end = spanEnd(text, i);
      if (end < 0) { plain += run; i += run.length; }
      else { const inside = text.slice(i + run.length, end - run.length).replaceAll("\n", " "); add(h("code", null, /^ .*\S.* $/.test(inside) ? inside.slice(1, -1) : inside), end); }
    } else if ((c === "[" || (c === "!" && text[i + 1] === "[")) && (found = at(LINK))) {
      const to = unescape(found[2].replace(/^<|>$/g, ""));
      add(link(to, c === "!" ? [unescape(found[1]) || to] : inline(found[1], depth + 1, true)), i + found[0].length);
    } else if (c === "<" && (found = at(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/iy))) add(link(found[1], [found[1]]), i + found[0].length);
    else if (!linked && (c === "h" || c === "H") && !wordy(text[i - 1]) && (found = at(/https?:\/\/[^\s<]+/iy))) {
      let to = found[0].replace(/[?!.,:;*_~'"]+$/, "");
      while (to.endsWith(")") && to.split(")").length > to.split("(").length) to = to.slice(0, -1).replace(/[?!.,:;*_~'"]+$/, "");
      add(link(to, [to]), i + to.length);
    } else if (c === "&" && (found = at(new RegExp(ENTITY, "y")))) { plain += entities(found[0]); i += found[0].length; }
    else if ((c === "*" || c === "_" || c === "~") && (found = at(/\*+|_+|~+/y))) {
      const run = found[0], opens = !/\s/.test(text[i + run.length] ?? " ") && !(c === "_" && wordy(text[i - 1]));
      let mark = "", end = -1;
      for (const m of c === "~" ? (run === "~~" ? [run] : []) : run.length === 1 ? [c] : run.length === 2 ? [c + c] : [c + c, c]) { // of three marks, the one that closes last is the outer one
        const at = opens && !open.has(m) ? closing(text, i + m.length, m) : -1;
        if (opens && at < 0) open.add(m);
        if (at > end) { mark = m; end = at; }
      }
      if (end < 0) { plain += run; i += run.length; }
      else add(h(TAGS[mark], null, ...inline(text.slice(i + mark.length, end), depth + 1, linked)), end + mark.length);
    } else { plain += c; i++; }
  }
  if (plain) out.push(plain);
  return out;
}

const unescape = (text: string) => entities(text.replace(/\\([!-/:-@[-`{-~])/g, "$1"));

/** Where the code that opens at `i` is over, or -1. */
function spanEnd(text: string, i: number) {
  const run = /`+/y; run.lastIndex = i;
  const size = run.exec(text)![0].length, runs = /`+/g; runs.lastIndex = i + size;
  for (let r; (r = runs.exec(text));) if (r[0].length === size) return runs.lastIndex;
  return -1;
}

/** Where `mark` closes, or -1. Marks in code do not count, nor those after a space. */
function closing(text: string, i: number, mark: string) {
  const start = i;
  while (i < text.length) {
    if (text[i] === "\\") i += 2;
    else if (text[i] === "`") { const end = spanEnd(text, i); i = end < 0 ? i + /^`+/.exec(text.slice(i))![0].length : end; }
    else if (text[i] === mark[0]) {
      let run = 1; while (text[i + run] === mark[0]) run++;
      const fits = mark.length === 2 ? run >= 2 : run % 2 === 1; // ** inside *…* belongs to something else
      if (fits && i > start && !/\s/.test(text[i - 1]) && !(mark[0] === "_" && wordy(text[i + run]))) return i + run - mark.length;
      i += run;
    } else i++;
  }
  return -1;
}

/** How a long text the person wrote starts, or all of it when folding would hide next to nothing. */
export function opening(text: string) {
  const start = text.split("\n").slice(0, 5).join("\n").slice(0, 240);
  return text.length > start.length + 100 ? `${start.replace(/\s+\S*$/, "")}…` : text;
}
