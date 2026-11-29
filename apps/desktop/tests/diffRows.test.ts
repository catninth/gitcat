import assert from "node:assert/strict";
import test from "node:test";

import { buildIntralineMap, segmentLine, wordDiff } from "../src/components/diff/intraline";
import { buildDiffMap, hasTextChanges, hideByteOrderMarkChange, toSplitRows } from "../src/components/diff/rows";
import type { DiffHunk, DiffLine } from "../src/lib/types";

function del(old_line: number, content: string): DiffLine {
  return { kind: "deletion", old_line, new_line: null, content };
}
function add(new_line: number, content: string): DiffLine {
  return { kind: "addition", old_line: null, new_line, content };
}
function ctx(line: number, content: string): DiffLine {
  return { kind: "context", old_line: line, new_line: line, content };
}
const NO_NEWLINE: DiffLine = { kind: "no_newline", old_line: null, new_line: null, content: "\ No newline at end of file" };

test("a missing newline on the old side does not split the removed lines from their replacements", () => {
  const lines = [
    ctx(11, "    ingredients:"),
    del(12, "      - {item: 'minecraft:copper_ingot', amount: 7}"),
    del(13, "      - {item: 'minecraft:iron_ingot', amount: 1}"),
    del(14, "  rift-item-rarities: {rarity: uncommon}"),
    NO_NEWLINE,
    add(12, "      - {item: 'minecraft:raw_copper', amount: 7}"),
    add(13, "      - {item: 'minecraft:raw_iron', amount: 1}"),
    add(14, "  rift-item-rarities: {rarity: uncommon}"),
  ];

  const rows = toSplitRows(lines);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.slice(1).map((row) => [row.left?.old_line, row.right?.new_line]), [[12, 12], [13, 13], [14, 14]]);
});

test("no-newline markers take no row in any view", () => {
  const hunk = { header: "", old_start: 1, old_count: 1, new_start: 1, new_count: 1, lines: [del(1, "a"), NO_NEWLINE, add(1, "b"), NO_NEWLINE] } as DiffHunk;
  assert.equal(toSplitRows(hunk.lines).length, 1);
  assert.equal(buildDiffMap([hunk], "inline").totalRows, 2);
});

function changedText(before: string, after: string): [string[], string[]] | null {
  const diff = wordDiff(before, after);
  if (!diff) return null;
  return [diff.old.map(([s, e]) => before.slice(s, e)), diff.new.map(([s, e]) => after.slice(s, e))];
}

test("only the changed characters are highlighted on both sides", () => {
  assert.deepEqual(
    changedText("      - {item: 'minecraft:copper_ingot', amount: 7}", "      - {item: 'minecraft:raw_copper', amount: 7}"),
    [["_ingot"], ["raw_"]],
  );
});

// Observed in GitKraken on the diff lab (D04, D06, D14, D18).
test("a mostly rewritten word is highlighted whole, a slightly edited one is not", () => {
  assert.deepEqual(changedText("keeps its colours after", "keeps its colors after"), [["u"], []]);
  assert.deepEqual(changedText("return scaled + 7;", "return scaled + 70;"), [[], ["0"]]);
  assert.deepEqual(changedText("color: #336699;", "color: #556699;"), [["33"], ["55"]]);
  assert.deepEqual(changedText("emoji: 🐱 cat 🐈", "emoji: 🐱 kitten 🐈"), [["cat"], ["kitten"]]);
  assert.deepEqual(changedText("tabs:\tone two three", "tabs:\tone two THREE"), [["three"], ["THREE"]]);
  assert.deepEqual(
    changedText("closes the dialog without saving.", "closes the dialog and discards the draft."),
    [["without saving"], ["and discards the draft"]],
  );
});

test("whitespace and line ending changes are highlighted where they differ", () => {
  assert.deepEqual(changedText("  host: localhost", "    host: localhost"), [[], ["  "]]);
  assert.deepEqual(changedText("line one", "line one   "), [[], ["   "]]);
  assert.deepEqual(changedText("using System;\r", "using System;"), [["\r"], []]);
  assert.deepEqual(segmentLine("a;\r", null, [[2, 3]]).map((segment) => segment.text), ["a;", " "]);
});

test("an identical line or an unrelated rewrite gets no word highlight", () => {
  assert.equal(wordDiff("same", "same"), null);
  assert.equal(wordDiff("let total = count;", "return fetchAll();"), null);
});

test("only paired lines are highlighted", () => {
  const removed = del(1, "value = 1");
  const added = add(1, "value = 2");
  const extra = add(2, "value = 3");
  const hunk = { header: "", old_start: 1, old_count: 1, new_start: 1, new_count: 2, lines: [removed, added, extra] } as DiffHunk;
  const map = buildIntralineMap([hunk]);
  assert.deepEqual(map.get(removed), [[8, 9]]);
  assert.deepEqual(map.get(added), [[8, 9]]);
  assert.equal(map.has(extra), false);
});

test("syntax tokens are cut at the change boundaries", () => {
  const segments = segmentLine(
    "foo(bar)",
    [{ text: "foo", cls: "function" }, { text: "(bar)", cls: "punctuation" }],
    [[2, 5]],
  );
  assert.deepEqual(segments, [
    { text: "fo", cls: "function", changed: false },
    { text: "o", cls: "function", changed: true },
    { text: "(b", cls: "punctuation", changed: true },
    { text: "ar)", cls: "punctuation", changed: false },
  ]);
});

// The WikiLink rewrite from the GitKraken comparison: Git keeps old line 5 (blank)
// as context against new line 13, which splits the rewrite in two.
function wikiLinkHunk(): DiffHunk {
  const oldLines = [
    "", "/** Link to an article by its stable id. The validator checks every id at build time. */",
    "export function WikiLink({", "  id,", "  anchor,", "  children,", "}: {", "  id: Id;",
    "  anchor?: string;", "  children?: ReactNode;", "}) {",
  ];
  const newLines = [
    'import { CategoryLink } from "./category-link";', "",
    "type WikiLinkProps = { children?: ReactNode } & (",
    "  { id: Id; category?: never; anchor?: string } | { category: Id; id?: never; anchor?: never }",
    ");", "", "export function WikiLink({ id, category, anchor, children }: WikiLinkProps) {",
    "  if (category !== undefined) return <CategoryLink id={category}>{children}</CategoryLink>;",
  ];
  const lines: DiffLine[] = [ctx(4, 'import type { Id } from "@/lib/model/common";')];
  lines[0] = { ...lines[0], old_line: 4, new_line: 4 };
  newLines.forEach((content, index) => lines.push(add(5 + index, content)));
  lines.push({ kind: "context", old_line: 5, new_line: 13, content: "" });
  oldLines.slice(1).forEach((content, index) => lines.push(del(6 + index, content)));
  lines.push({ kind: "context", old_line: 16, new_line: 14, content: "  const target = requireArticle(id);" });
  return { header: "", old_start: 4, old_count: 13, new_start: 4, new_count: 11, lines };
}

test("a lone blank line between two changes does not split the rewrite", () => {
  const rows = toSplitRows(wikiLinkHunk().lines);
  const numbers = rows.map((row) => [row.left?.old_line ?? null, row.right?.new_line ?? null]);
  assert.deepEqual(numbers, [
    [4, 4],
    [5, 5], [6, 6],
    [null, 7], [null, 8], [null, 9], [null, 10],
    [7, 11], [8, 12], [9, 13],
    [10, null], [11, null], [12, null], [13, null], [14, null], [15, null],
    [16, 14],
  ]);
  assert.equal(rows[0].change, false);
  assert.ok(rows.slice(1, -1).every((row) => row.change));
  // The absorbed blank line keeps its kind, so no line action targets it.
  assert.equal(rows[1].left?.kind, "context");
  assert.equal(rows[9].right?.kind, "context");
});

test("the absorbed gap is counted as a change in the split minimap", () => {
  const map = buildDiffMap([wikiLinkHunk()], "split");
  assert.deepEqual(map.marks.map((mark) => [mark.kind, mark.start, mark.length]), [
    ["change", 1, 2], ["addition", 3, 4], ["change", 7, 3], ["deletion", 10, 6],
  ]);
});

test("a gap with real content, or between two small changes, stays context", () => {
  const brace = [del(1, "a = 1"), add(1, "a = 2"), ctx(2, "keepThisLine();"), del(3, "b = 1"), add(3, "b = 2")];
  assert.equal(toSplitRows(brace).filter((row) => !row.change).length, 1);
  const small = [del(1, "a = 1"), add(1, "a = 2"), ctx(2, ""), del(3, "b = 1"), add(3, "b = 2")];
  assert.equal(toSplitRows(small).filter((row) => !row.change).length, 1);
});

test("an edited line is aligned with its new version, not with whatever sits at its index", () => {
  const lines = [
    del(1, "function load(path) {"),
    add(1, "// Reads the cache first."),
    add(2, "const cache = new Map();"),
    add(3, "function load(path, options) {"),
  ];
  assert.deepEqual(
    toSplitRows(lines).map((row) => [row.left?.old_line ?? null, row.right?.new_line ?? null]),
    [[null, 1], [null, 2], [1, 3]],
  );
  const map = buildIntralineMap([{ header: "", old_start: 1, old_count: 1, new_start: 1, new_count: 3, lines } as DiffHunk]);
  assert.deepEqual(map.get(lines[3])?.map(([start, end]) => lines[3].content.slice(start, end)), [", options"]);
});

test("a byte order mark added or removed on the first line shows as unchanged", () => {
  const hunk = {
    header: "", old_start: 1, old_count: 3, new_start: 1, new_count: 5,
    lines: [del(1, "﻿using Android.App;"), add(1, "using Android.App;"), ctx(2, "using Android.Runtime;"), add(3, ""), add(4, "[assembly: X]")],
  } as DiffHunk;

  const shown = hideByteOrderMarkChange({ hunks: [hunk] }).hunks[0].lines;
  assert.deepEqual(shown[0], { kind: "context", old_line: 1, new_line: 1, content: "using Android.App;" });
  assert.deepEqual(shown.map((line) => line.kind), ["context", "context", "addition", "addition"]);
  assert.deepEqual(buildDiffMap([{ ...hunk, lines: shown }], "split").marks, [{ kind: "addition", start: 2, length: 2 }]);
});

test("a first line that changed beyond its byte order mark stays changed", () => {
  const hunk = { header: "", old_start: 1, old_count: 1, new_start: 1, new_count: 1, lines: [del(1, "﻿a"), add(1, "b")] } as DiffHunk;
  const diff = { hunks: [hunk] };
  assert.equal(hideByteOrderMarkChange(diff), diff);
});

test("a file whose line endings were converted along with an insertion lines up like GitKraken", () => {
  // Git reports every line as changed; GitKraken still pairs each old line
  // with its CRLF twin and pads only the inserted lines. Large enough that
  // the similarity pass alone would give up and pair by position.
  const before = Array.from({ length: 300 }, (_, index) => `line ${index + 1} ${"x".repeat(index % 7)}`);
  const after = [...before.slice(0, 150), "inserted one", "inserted two", ...before.slice(150)];
  const lines = [
    ...before.map((content, index) => del(index + 1, content)),
    ...after.map((content, index) => add(index + 1, `${content}\r`)),
  ];

  const rows = toSplitRows(lines);
  assert.equal(rows.length, 302);
  const padded = rows.filter((row) => !row.left || !row.right);
  assert.deepEqual(padded.map((row) => row.right?.content), ["inserted one\r", "inserted two\r"]);
  for (const row of rows) {
    if (row.left && row.right) assert.equal(`${row.left.content}\r`, row.right.content);
  }
  assert.ok(rows.every((row) => row.change));
});

test("a hunk is laid out by trimmed content, with blank lines matched only between them", () => {
  // trailing.txt from the diff lab (D05). Git keeps the old blank line as
  // context and deletes "line six"; GitKraken pairs "line six" with its
  // trailing-space version and treats the blank lines as removed and added.
  const at = (kind: DiffLine["kind"], old_line: number | null, new_line: number | null, content: string): DiffLine =>
    ({ kind, old_line, new_line, content });
  const lines = [
    at("deletion", 1, null, "line one"), at("addition", null, 1, "line one   "), at("context", 2, 2, "line two"),
    at("deletion", 3, null, "line three"), at("addition", null, 3, ""), at("addition", null, 4, "line three\t"),
    at("context", 4, 5, "line four"), at("addition", null, 6, "line six  "), at("addition", null, 7, ""),
    at("context", 5, 8, ""), at("deletion", 6, null, "line six"), at("context", 7, 9, "line seven"),
  ];
  const rows = toSplitRows(lines);
  assert.deepEqual(rows.map((row) => [row.left?.old_line ?? null, row.right?.new_line ?? null, row.change]), [
    [1, 1, true], [2, 2, false], [null, 3, true], [3, 4, true], [4, 5, false],
    [5, null, true], [6, 6, true], [null, 7, true], [null, 8, true], [7, 9, false],
  ]);
  // The blank line Git kept is shown as removed, but keeps its kind, so no
  // line action targets it.
  assert.equal(rows[5].left?.kind, "context");

  const map = buildIntralineMap([{ header: "", old_start: 1, old_count: 7, new_start: 1, new_count: 9, lines } as DiffHunk]);
  assert.deepEqual(map.get(lines[7]), [[8, 10]]);
});

test("a diff left with only a folded byte order mark has no text changes", () => {
  const hunk = { header: "", old_start: 1, old_count: 2, new_start: 1, new_count: 2, lines: [del(1, "﻿a"), add(1, "a"), ctx(2, "b")] } as DiffHunk;
  assert.equal(hasTextChanges([hunk]), true);
  assert.equal(hasTextChanges(hideByteOrderMarkChange({ hunks: [hunk] }).hunks), false);
  assert.equal(hasTextChanges([]), false);
});
