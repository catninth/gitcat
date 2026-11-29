import type { DiffHunk, DiffLine } from "../../lib/types";

/** A half-open `[start, end)` range of characters that changed within a line. */
export type ChangeRange = readonly [number, number];

export type IntralineMap = ReadonlyMap<DiffLine, readonly ChangeRange[]>;

/**
 * A run of changed lines. `deletions` holds the old side and `additions` the
 * new side. A short unchanged gap between two changes (see `joinsChanges`) is
 * absorbed into the block, so either list may also hold `context` lines --
 * they appear once on each side, in order.
 */
export interface ChangeBlock {
  deletions: DiffLine[];
  additions: DiffLine[];
}

export type HunkPart =
  | { kind: "context"; line: DiffLine }
  | { kind: "change"; block: ChangeBlock };

const visibleLength = (text: string) => text.replace(/\s+/g, "").length;

// Git keeps a lone blank line (or a stray brace) unchanged between two
// changes, which splits one rewrite into an addition run, a context row and a
// deletion run. Read as a diff that is correct; side by side it pushes the two
// halves of the rewrite apart. The gap is shown as part of the change when it
// holds at most four visible characters and one of its neighbours is larger
// than five lines -- the rule Monaco's diff editor (and GitKraken with it) uses.
function joinsChanges(before: ChangeBlock, gap: readonly DiffLine[], after: ChangeBlock): boolean {
  const gapChars = gap.reduce((sum, line) => sum + visibleLength(line.content), 0);
  return gapChars <= 4
    && (before.deletions.length + before.additions.length > 5
      || after.deletions.length + after.additions.length > 5);
}

// Splits a hunk into context lines and runs of deletions/additions.
// "\ No newline at end of file" markers are dropped: one can sit between the
// deletions and additions of a run, and must not split it, or the removed and
// added lines stop pairing up.
export function hunkParts(lines: readonly DiffLine[]): HunkPart[] {
  const raw: HunkPart[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.kind === "context") {
      raw.push({ kind: "context", line });
      index += 1;
      continue;
    }

    if (line.kind === "no_newline") {
      index += 1;
      continue;
    }

    const block: ChangeBlock = { deletions: [], additions: [] };
    while (index < lines.length && lines[index].kind !== "context") {
      const changed = lines[index];
      if (changed.kind === "deletion") block.deletions.push(changed);
      else if (changed.kind === "addition") block.additions.push(changed);
      index += 1;
    }
    raw.push({ kind: "change", block });
  }

  const parts: HunkPart[] = [];
  for (let at = 0; at < raw.length; at += 1) {
    const part = raw[at];
    const last = parts[parts.length - 1];
    if (part.kind === "change" || last?.kind !== "change") {
      parts.push(part);
      continue;
    }

    let end = at;
    const gap: DiffLine[] = [];
    while (end < raw.length && raw[end].kind === "context") {
      gap.push((raw[end] as { kind: "context"; line: DiffLine }).line);
      end += 1;
    }
    const next = raw[end];
    if (next?.kind === "change" && joinsChanges(last.block, gap, next.block)) {
      last.block.deletions.push(...gap, ...next.block.deletions);
      last.block.additions.push(...gap, ...next.block.additions);
      at = end;
      continue;
    }
    parts.push(part);
  }

  return parts;
}

const TOKEN = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;

function tokenize(text: string): string[] {
  return text.match(TOKEN) ?? [];
}

// Lines this long, or this different, are not worth an LCS table: the
// highlight would only say "everything changed".
const MAX_CELLS = 250_000;

// Letters (with their combining marks) and digits form the words a partial
// change may be widened to.
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
// A common run shorter than this between two changes is a coincidence (one
// shared letter in two different words), not something that stayed.
const MIN_MATCH_RUN = 3;

/**
 * Character-level difference between a removed and an added line, the way
 * GitKraken (Monaco) shows it: only the characters that changed, widened to
 * the whole word when most of that word changed. Whitespace and line endings
 * count, so a reindented line or a converted CRLF shows where it differs.
 * Returns `null` when the lines share nothing worth pointing at -- then the
 * whole-line color already says it all.
 */
export function wordDiff(
  before: string,
  after: string,
): { old: ChangeRange[]; new: ChangeRange[] } | null {
  if (before === after) return null;

  const a = Array.from(before);
  const b = Array.from(after);

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix
    && suffix < b.length - prefix
    && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) suffix += 1;

  const midA = a.length - prefix - suffix;
  const midB = b.length - prefix - suffix;
  if ((midA + 1) * (midB + 1) > MAX_CELLS) return null;

  // matchA[i] is the index in `b` that a[i] is kept as, or -1.
  const matchA = new Int32Array(a.length).fill(-1);
  const matchB = new Int32Array(b.length).fill(-1);
  const keep = (i: number, j: number) => {
    matchA[i] = j;
    matchB[j] = i;
  };
  for (let i = 0; i < prefix; i += 1) keep(i, i);
  for (let i = 1; i <= suffix; i += 1) keep(a.length - i, b.length - i);

  const width = midB + 1;
  const table = new Uint32Array((midA + 1) * width);
  for (let i = midA - 1; i >= 0; i -= 1) {
    for (let j = midB - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[prefix + i] === b[prefix + j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < midA && j < midB;) {
    if (a[prefix + i] === b[prefix + j]) {
      pairs.push([prefix + i, prefix + j]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  for (let start = 0; start < pairs.length;) {
    let end = start + 1;
    while (
      end < pairs.length
      && pairs[end][0] === pairs[end - 1][0] + 1
      && pairs[end][1] === pairs[end - 1][1] + 1
    ) end += 1;
    if (end - start >= MIN_MATCH_RUN) for (let k = start; k < end; k += 1) keep(pairs[k][0], pairs[k][1]);
    start = end;
  }

  // Two lines that share only a bracket or two were rewritten, not edited.
  const shared = (chars: readonly string[], match: Int32Array) => chars.reduce(
    (sum, char, index) => sum + (match[index] >= 0 && char.trim() !== "" ? 1 : 0),
    0,
  );
  const sharedChars = Math.min(shared(a, matchA), shared(b, matchB));
  if (sharedChars === 0 || sharedChars * 4 < Math.min(visibleLength(before), visibleLength(after))) return null;

  return {
    old: changedRanges(a, widenToWords(a, matchA, b, matchB)),
    new: changedRanges(b, widenToWords(b, matchB, a, matchA)),
  };
}

function wordAt(chars: readonly string[], index: number): [number, number] | null {
  if (!WORD_CHAR.test(chars[index])) return null;
  let start = index;
  while (start > 0 && WORD_CHAR.test(chars[start - 1])) start -= 1;
  let end = index + 1;
  while (end < chars.length && WORD_CHAR.test(chars[end])) end += 1;
  return [start, end];
}

// A word whose characters mostly changed is marked whole: "cat" -> "kitten"
// reads as a new word, "colours" -> "colors" as one dropped letter. The test is
// Monaco's: the kept characters of the word and of its counterpart on the other
// side must make up at least two thirds of both words together.
function widenToWords(
  chars: readonly string[],
  match: Int32Array,
  other: readonly string[],
  otherMatch: Int32Array,
): boolean[] {
  const changed = Array.from(match, (partner) => partner < 0);

  for (let index = 0; index < chars.length;) {
    const word = wordAt(chars, index);
    if (!word) {
      index += 1;
      continue;
    }
    const [start, end] = word;
    index = end;
    let kept = 0;
    let counterpart: [number, number] | null = null;
    for (let at = start; at < end; at += 1) {
      if (match[at] < 0) continue;
      kept += 1;
      counterpart ??= wordAt(other, match[at]);
    }
    if (kept === end - start) continue;

    let equal = kept;
    let total = end - start;
    if (counterpart) {
      for (let at = counterpart[0]; at < counterpart[1]; at += 1) if (otherMatch[at] >= 0) equal += 1;
      total += counterpart[1] - counterpart[0];
    }
    if (equal < (total * 2) / 3) for (let at = start; at < end; at += 1) changed[at] = true;
  }

  return changed;
}

// Changed characters as UTF-16 ranges. A single whitespace character between
// two changes reads as one change.
function changedRanges(chars: readonly string[], changed: readonly boolean[]): ChangeRange[] {
  const runs: [number, number][] = [];
  changed.forEach((isChanged, index) => {
    if (!isChanged) return;
    const last = runs[runs.length - 1];
    if (last && (last[1] === index || (last[1] === index - 1 && /^\s$/.test(chars[index - 1])))) last[1] = index + 1;
    else runs.push([index, index + 1]);
  });

  const offsets = [0];
  for (const char of chars) offsets.push(offsets[offsets.length - 1] + char.length);
  return runs.map(([start, end]) => [offsets[start], offsets[end]] as const);
}

// Characters of the longest common token subsequence of two lines, whitespace
// excluded. Blank lines share nothing, so they never anchor an alignment.
function sharedTokenChars(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0 || (a.length + 1) * (b.length + 1) > MAX_CELLS) return 0;
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j]
        ? table[(i + 1) * width + j + 1] + a[i].length
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  return table[0];
}

// Above this many line pairs a block is paired by position: the alignment
// would cost more than it is worth on a rewrite that large.
const MAX_ALIGN_PAIRS = 40_000;
// A pair anchors the alignment only when the lines share at least this
// fraction of their visible characters (Dice coefficient).
const ANCHOR_SIMILARITY = 0.4;

export type AlignedPair = readonly [DiffLine | null, DiffLine | null];

function pairByPosition(old: readonly DiffLine[], next: readonly DiffLine[], into: AlignedPair[]) {
  const count = Math.max(old.length, next.length);
  for (let index = 0; index < count; index += 1) into.push([old[index] ?? null, next[index] ?? null]);
}

// Beyond this many edits the two sides of a block have little text in common
// and the exact pass stops looking; the similarity pass takes over.
const MAX_EXACT_EDITS = 1_000;

// A line that only changed its line ending (CRLF <-> LF) still has to be
// reported by Git, but it is the same line.
const lineText = (line: DiffLine) => line.content.endsWith("\r") ? line.content.slice(0, -1) : line.content;

/**
 * Index pairs of the longest run of lines that are identical apart from their
 * line ending (Myers' O((N+M)D) diff, so a whole-file rewrite that touched only
 * line endings stays cheap). Absorbed context lines never match: they sit on
 * both sides on purpose and are placed by the similarity pass.
 */
function equalLinePairs(old: readonly DiffLine[], next: readonly DiffLine[]): [number, number][] {
  return matchKeys(
    old.map((line) => (line.kind === "context" ? null : lineText(line))),
    next.map((line) => (line.kind === "context" ? null : lineText(line))),
  ) ?? [];
}

/**
 * Index pairs of the longest common subsequence of two key lists, where a
 * `null` key matches nothing. Myers' O((N+M)D): cheap when the lists are
 * mostly equal, which is the common case. Returns `null` when more than
 * `MAX_EXACT_EDITS` edits separate them.
 */
function matchKeys(a: readonly (string | null)[], b: readonly (string | null)[]): [number, number][] | null {
  const n = a.length;
  const m = b.length;
  const same = (i: number, j: number) => a[i] !== null && a[i] === b[j];
  const limit = Math.min(n + m, MAX_EXACT_EDITS);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= limit; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
        ? v[offset + k + 1]
        : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && same(x, y)) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, offset, n, m, same);
    }
  }
  return null;
}

function backtrack(
  trace: readonly Int32Array[],
  offset: number,
  n: number,
  m: number,
  same: (i: number, j: number) => boolean,
): [number, number][] {
  const pairs: [number, number][] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const v = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : v[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY && same(x - 1, y - 1)) {
      x -= 1;
      y -= 1;
      pairs.push([x, y]);
    }
    if (d > 0) {
      x = prevX;
      y = prevY;
    }
  }
  return pairs.reverse();
}

/**
 * Lays the two sides of a change block next to each other. Lines that differ
 * only in their line ending are put on one row first, the way GitKraken lines
 * up a file whose endings were converted along with a real edit. Between those,
 * lines that are clearly the same line edited are put on one row (the anchors);
 * the lines between two anchors pair up by position, and the shorter side is
 * padded at the end of that stretch. The anchors are the pairs of the line
 * alignment that keeps the most characters in common, so one similar-looking
 * line cannot pull the whole block out of order.
 */
export function alignBlock(block: ChangeBlock): AlignedPair[] {
  const old = block.deletions;
  const next = block.additions;
  const rows: AlignedPair[] = [];
  if (old.length === 0 || next.length === 0) {
    pairByPosition(old, next, rows);
    return rows;
  }

  let fromOld = 0;
  let fromNext = 0;
  for (const [i, j] of equalLinePairs(old, next)) {
    alignSimilar(old.slice(fromOld, i), next.slice(fromNext, j), rows);
    rows.push([old[i], next[j]]);
    fromOld = i + 1;
    fromNext = j + 1;
  }
  alignSimilar(old.slice(fromOld), next.slice(fromNext), rows);
  return rows;
}

function alignSimilar(old: readonly DiffLine[], next: readonly DiffLine[], rows: AlignedPair[]) {
  if (old.length === 0 || next.length === 0 || old.length * next.length > MAX_ALIGN_PAIRS) {
    pairByPosition(old, next, rows);
    return;
  }

  // An absorbed context line is not an edit of anything; anchoring it to its
  // own copy on the other side would split the block apart again.
  const tokens = (line: DiffLine) => line.kind === "context"
    ? []
    : tokenize(line.content).filter((token) => token.trim() !== "");
  const oldTokens = old.map(tokens);
  const nextTokens = next.map(tokens);
  const width = next.length + 1;
  const weight = new Uint32Array(old.length * next.length);
  for (let i = 0; i < old.length; i += 1) {
    for (let j = 0; j < next.length; j += 1) {
      weight[i * next.length + j] = sharedTokenChars(oldTokens[i], nextTokens[j]);
    }
  }

  const best = new Uint32Array((old.length + 1) * width);
  for (let i = old.length - 1; i >= 0; i -= 1) {
    for (let j = next.length - 1; j >= 0; j -= 1) {
      const pair = weight[i * next.length + j];
      best[i * width + j] = Math.max(
        best[(i + 1) * width + j],
        best[i * width + j + 1],
        pair > 0 ? pair + best[(i + 1) * width + j + 1] : 0,
      );
    }
  }

  let fromOld = 0;
  let fromNext = 0;
  const anchor = (i: number, j: number) => {
    pairByPosition(old.slice(fromOld, i), next.slice(fromNext, j), rows);
    rows.push([old[i], next[j]]);
    fromOld = i + 1;
    fromNext = j + 1;
  };

  for (let i = 0, j = 0; i < old.length && j < next.length;) {
    const pair = weight[i * next.length + j];
    if (pair > 0 && best[i * width + j] === pair + best[(i + 1) * width + j + 1]) {
      const similarity = (2 * pair) / (visibleLength(old[i].content) + visibleLength(next[j].content));
      if (similarity >= ANCHOR_SIMILARITY) anchor(i, j);
      i += 1;
      j += 1;
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  pairByPosition(old.slice(fromOld), next.slice(fromNext), rows);
}

// Above this many content lines left unmatched between two anchors, the blank
// lines in that stretch are not matched either: the stretch is one rewrite,
// and a blank line kept in its middle would split it in two.
const MAX_BLANK_ANCHORED_REWRITE = 5;

const trimmed = (line: DiffLine) => line.content.trim();

/**
 * Lays a hunk out the way GitKraken (Monaco) does instead of following Git's
 * line classification. Lines that are equal apart from surrounding whitespace
 * and line ending are lined up first; blank lines only between those; the rest
 * pair up by similarity. A pair whose two sides are not the same Git line is a
 * change, even when Git called one of them context, so a reindented line shows
 * as edited and a blank line Git happened to keep can sit inside a rewrite.
 * The `DiffLine` objects are Git's own, so line actions still follow Git.
 * Returns `null` when the two sides are too far apart for the exact pass.
 */
export function alignHunk(lines: readonly DiffLine[]): AlignedPair[] | null {
  const old = lines.filter((line) => line.kind === "context" || line.kind === "deletion");
  const next = lines.filter((line) => line.kind === "context" || line.kind === "addition");
  const content = (line: DiffLine) => trimmed(line) || null;
  const anchors = matchKeys(old.map(content), next.map(content));
  if (!anchors) return null;

  const rows: AlignedPair[] = [];
  let fromOld = 0;
  let fromNext = 0;
  for (const [i, j] of anchors) {
    alignGap(old.slice(fromOld, i), next.slice(fromNext, j), rows);
    rows.push([old[i], next[j]]);
    fromOld = i + 1;
    fromNext = j + 1;
  }
  alignGap(old.slice(fromOld), next.slice(fromNext), rows);
  return rows;
}

function alignGap(old: readonly DiffLine[], next: readonly DiffLine[], rows: AlignedPair[]) {
  if (old.length === 0 || next.length === 0) {
    pairByPosition(old, next, rows);
    return;
  }

  const contentLines = [...old, ...next].filter((line) => trimmed(line) !== "").length;
  const blank = (line: DiffLine) => (trimmed(line) === "" ? "" : null);
  const blanks = contentLines > MAX_BLANK_ANCHORED_REWRITE
    ? []
    : matchKeys(old.map(blank), next.map(blank)) ?? [];

  let fromOld = 0;
  let fromNext = 0;
  for (const [i, j] of blanks) {
    alignSimilar(old.slice(fromOld, i), next.slice(fromNext, j), rows);
    rows.push([old[i], next[j]]);
    fromOld = i + 1;
    fromNext = j + 1;
  }
  alignSimilar(old.slice(fromOld), next.slice(fromNext), rows);
}

/** Changed character ranges for every removed/added line that has a partner. */
export function buildIntralineMap(hunks: readonly DiffHunk[]): IntralineMap {
  const map = new Map<DiffLine, readonly ChangeRange[]>();
  const highlight = (removed: DiffLine | null, added: DiffLine | null) => {
    if (removed?.kind !== "deletion" || added?.kind !== "addition") return;
    const diff = wordDiff(removed.content, added.content);
    if (!diff) return;
    if (diff.old.length > 0) map.set(removed, diff.old);
    if (diff.new.length > 0) map.set(added, diff.new);
  };

  for (const hunk of hunks) {
    const aligned = alignHunk(hunk.lines);
    if (aligned) {
      for (const [removed, added] of aligned) highlight(removed, added);
      continue;
    }
    for (const part of hunkParts(hunk.lines)) {
      if (part.kind !== "change") continue;
      for (const [removed, added] of alignBlock(part.block)) highlight(removed, added);
    }
  }

  return map;
}

export interface Segment {
  text: string;
  cls: string | null;
  changed: boolean;
}

/** Cuts syntax tokens (or the bare line) at the changed-range boundaries. */
export function segmentLine(
  content: string,
  tokens: readonly { text: string; cls: string }[] | null,
  ranges: readonly ChangeRange[] | undefined,
): Segment[] {
  const pieces = tokens ?? [{ text: content, cls: null as string | null }];
  if (!ranges || ranges.length === 0) {
    return pieces.map((piece) => ({ text: piece.text, cls: piece.cls, changed: false }));
  }

  const segments: Segment[] = [];
  let offset = 0;
  let rangeIndex = 0;

  for (const piece of pieces) {
    const end = offset + piece.text.length;
    let cursor = offset;
    while (cursor < end) {
      while (rangeIndex < ranges.length && ranges[rangeIndex][1] <= cursor) rangeIndex += 1;
      const range = ranges[rangeIndex];
      const inside = range !== undefined && range[0] <= cursor;
      const stop = Math.min(end, range === undefined ? end : inside ? range[1] : range[0]);
      // A removed or added carriage return has no glyph; a space gives the
      // highlight a box to color, like GitKraken's end-of-line mark.
      const raw = piece.text.slice(cursor - offset, stop - offset);
      const text = inside ? raw.replace(/\r/g, " ") : raw;
      const last = segments[segments.length - 1];
      if (last && last.cls === piece.cls && last.changed === inside) last.text += text;
      else segments.push({ text, cls: piece.cls, changed: inside });
      cursor = stop;
    }
    offset = end;
  }

  return segments;
}
