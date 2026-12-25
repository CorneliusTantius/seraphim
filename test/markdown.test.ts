import assert from "node:assert/strict";
import { test } from "node:test";
import { gist, markdown, opening, points } from "../src/web/ui/markdown/read.ts";

/** Writes the elements out, with < and > in text as ‹ and ›, so that text can't pass for a tag. */
const show = (node: any): string => Array.isArray(node) ? node.map(show).join("") : node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node).replace(/</g, "‹").replace(/>/g, "›")
  : `<${node.type}${Object.entries(node.props).filter(([k, v]) => k !== "children" && v !== undefined && !["tabIndex", "target", "rel"].includes(k)).map(([k, v]) => ` ${k}=${typeof v === "object" ? JSON.stringify(v) : v}`).join("")}>${show(node.props.children)}</${node.type}>`;
const is = (text: string, html: string) => assert.equal(show(markdown(text)), html);

test("the usual marks", () => {
  is("**a** *b* ~~c~~ `<d>`", "<p><strong>a</strong> <em>b</em> <del>c</del> <code>‹d›</code></p>");
  is("# One\n\n###### Six\n\ntext\nnext", "<h3>One</h3><h6>Six</h6><p>text<br></br>next</p>");
  is("> q\n\n---\n\n```js\nif (a < b) {}\n```", "<blockquote><p>q</p></blockquote><hr></hr><pre><code>if (a ‹ b) {}</code></pre>");
  is("a &amp; b &lt;c&gt; 5 < 6", "<p>a & b ‹c› 5 ‹ 6</p>");
});

test("lists and tables", () => {
  const html = show(markdown("3. a\n4. **b**\n   - c"));
  assert.match(html, /^<ol start=3><li>.*a.*<\/li><li>.*<strong>b<\/strong>.*<ul><li>.*c.*<\/li><\/ul><\/li><\/ol>$/);
  assert.match(show(markdown("- [x] done")), /<li class=todo>.*<input type=checkbox checked=true disabled=true><\/input>.*done/);
  assert.match(show(markdown("|a|b|\n|-|-:|\n|1|`2`|")), /<th>a<\/th><th style=\{"textAlign":"right"\}>b<\/th>.*<td>1<\/td><td style=.*><code>2<\/code><\/td>/);
});

test("a half-written answer still shows", () => {
  is("```\nnot closed", "<pre><code>not closed</code></pre>");
  assert.match(show(markdown("a **b")), /a \*\*b/);
});

test("nothing a model writes can run or load", () => {
  for (const text of ["<img src=x onerror=alert(1)>", "a <script>alert(1)</script> b", "<div>\n<b>x</b>\n</div>"]) assert.doesNotMatch(show(markdown(text)), /<(img|script|div|b)\b/);
  for (const text of ["[a](javascript:alert(1))", "[a](JaVaScRiPt:alert(1))", "[a](data:text/html,x)", "[a](&#106;avascript:alert(1))", "![a](javascript:x)"]) assert.doesNotMatch(show(markdown(text)), /<a /);
  is("[a](https://x.y) ![p](https://x.y/z.png)", "<p><a href=https://x.y>a</a> <a href=https://x.y/z.png>p</a></p>");
});


test("the gist skips headings", () => {
  assert.equal(gist("## Check\n\n**Heads-up:** x\ny\n\nmore"), "**Heads-up:** x\ny");
  assert.equal(gist("# A\ntext\n\n---\nmore"), "text");
  assert.equal(gist("# Only"), "# Only");
});

test("marks around marks, links and their text", () => {
  is("***a** b* ***c* d**", "<p><em><strong>a</strong> b</em> <strong><em>c</em> d</strong></p>");
  is("[https://a.b](https://a.b)", "<p><a href=https://a.b>https://a.b</a></p>");
  is("&#8209; \\*a\\* snake_case_name 2 * 3 * 4", "<p>\u2011 *a* snake_case_name 2 * 3 * 4</p>");
});

test("a text made of nothing but marks stays quick and does not run out of stack", () => {
  const start = performance.now();
  for (const mark of ["> ", "1. ", "- ", "*", "**a ", "_a ", "[", "`", "~~", "|", "* a\n  ", "[a]("]) markdown(mark.repeat(5000));
  markdown("*_".repeat(3000) + "a" + "_*".repeat(3000));
  assert.ok(performance.now() - start < 2000);
});

test("a card gets at most three points, from a list or from sentences", () => {
  assert.deepEqual(points("- **882 MB**, mostly `node_modules`\n- two\n* three\n- four"), ["882 MB, mostly node_modules", "two", "three"]);
  assert.deepEqual(points("# Sizes\n\nIt is 1.5 MB in `web/dist`; the rest is small. Nothing changed.\n\nMore."), ["It is 1.5 MB in web/dist", "the rest is small", "Nothing changed"]);
});

test("a long request is folded to its start, a short one is left alone", () => {
  assert.equal(opening("one\ntwo\nthree\nfour\nfive\nsix"), "one\ntwo\nthree\nfour\nfive\nsix");
  const long = opening("word ".repeat(200)); assert.ok(long.length <= 241 && long.endsWith("word…"));
  assert.equal(opening(`a\nb\nc\nd\ne f\n${"x".repeat(200)}`), "a\nb\nc\nd\ne…");
});
