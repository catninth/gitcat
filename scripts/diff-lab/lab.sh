#!/usr/bin/env bash
# GitCat diff lab: builds throwaway repositories that exercise the diff viewer
# (row alignment, line endings, whitespace, intraline highlight, encodings,
# long/huge files, binary, staged vs unstaged, commit diffs) so the same file
# can be compared in GitKraken and GitCat.
#
#   bash scripts/diff-lab/lab.sh build            # (re)build every case
#   bash scripts/diff-lab/lab.sh build D01 D05    # (re)build selected cases
#   bash scripts/diff-lab/lab.sh list             # ids, paths, one-line summary
#   bash scripts/diff-lab/lab.sh inspect D01      # Git's own diff to compare with
#
# LAB_ROOT overrides the output folder (default C:/tmp/gitcat-diff-lab).
# Close the case's tab in GitKraken/GitCat before rebuilding it: Windows keeps
# open files locked.
set -euo pipefail

LAB_ROOT="${LAB_ROOT:-/c/tmp/gitcat-diff-lab}"
LAB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

export GIT_AUTHOR_NAME="Lab" GIT_AUTHOR_EMAIL="lab@lab.invalid"
export GIT_COMMITTER_NAME="Lab" GIT_COMMITTER_EMAIL="lab@lab.invalid"
export GIT_EDITOR=true GIT_TERMINAL_PROMPT=0

# id|slug|summary
CASES=(
  "D01|eol-plus-insert|AGENTS.md: 5 lines inserted mid-file AND whole file LF -> CRLF (your screenshot)"
  "D02|insert-only|same AGENTS.md: the 5 inserted lines only, line endings untouched"
  "D03|eol-only|whole file LF -> CRLF, no text change; plus a file CRLF -> LF"
  "D04|mixed-eol|odd lines CRLF, even LF; line 12 edited, line 21 CRLF -> LF only"
  "D05|whitespace|reindent 2->4 spaces, tabs->spaces, trailing spaces, blank-line-only changes"
  "D06|intraline|word-level edits: typo, number, punctuation, swapped words, half-rewritten line"
  "D07|uneven-replace|8 lines replaced by 3, 2 lines replaced by 7, 1 by 1 totally different"
  "D08|many-hunks|400-line file, 12 scattered edits: some 2-6 lines apart (context merge), some far"
  "D09|moved-block|a 15-line function moved from the top of the file to the bottom"
  "D10|repetitive|C code full of identical '}' / blank lines; new function inserted mid-file"
  "D11|file-edges|lines added at top; newline at EOF removed; newline at EOF added; last line edited"
  "D12|add-delete|untracked new, staged new, deleted, emptied (content->0 bytes), empty->content"
  "D13|encodings|UTF-8 BOM added, BOM removed, Latin-1 file edited, UTF-16LE file edited"
  "D14|unicode-width|emoji, CJK wide chars, combining accents, zero-width space, RTL, tabs in a line"
  "D15|long-lines|600-char line with one word changed; minified one-line JSON with one value changed"
  "D16|huge|60 000-line file (~3 MB) edited at line 10, 30 000 and 59 990"
  "D17|binary|PNG recoloured (same size), PNG resized, .txt containing NUL bytes edited"
  "D18|languages|same small edit in .ts .rs .py .json .css .html .md .yml .xml .sql (syntax colours)"
  "D19|staged-unstaged|one file: hunk A staged, hunk B unstaged, hunk C both (staged then edited again)"
  "D20|commits|clean worktree; history: multi-file commit, rename+edit commit, merge commit, mode change"
)

N=0
cm() {
  N=$((N + 1))
  local d
  d=$(printf '2026-11-01T%02d:%02d:00+01:00' $((8 + N / 60)) $((N % 60)))
  git add -A
  GIT_AUTHOR_DATE=$d GIT_COMMITTER_DATE=$d git commit -q -m "$1"
}
cfg() {
  git -C "$1" config core.autocrlf false
  git -C "$1" config core.safecrlf false
  git -C "$1" config core.filemode false
  git -C "$1" config commit.gpgsign false
  git -C "$1" config user.name Lab
  git -C "$1" config user.email lab@lab.invalid
}
fresh() { rm -rf "$1"; mkdir -p "$1"; }
init_repo() { fresh "$1"; git -C "$1" init -q -b main; cfg "$1"; cd "$1"; }

to_crlf() { sed -i 's/\r$//; s/$/\r/' "$1"; }
to_lf() { sed -i 's/\r$//' "$1"; }
# insert stdin after line $2 of file $1
insert_after() { local f=$1 n=$2 tmp; tmp=$(mktemp); { head -n "$n" "$f"; cat; tail -n +"$((n + 1))" "$f"; } >"$tmp"; mv "$tmp" "$f"; }
py() { python -I - "$@"; }

# ---------------------------------------------------------------- shared text

agents_md() { # the Hungarian markdown from the screenshot, LF
  cat >"$1" <<'EOF'
# RDR2 magyarítás – útmutató AI agenteknek

Ez a mappa a Red Dead Redemption 2 (PC) magyar fordításának munkakönyvtára.
Itt minden megvan ahhoz, hogy egy új munkamenet folytassa a munkát: a kinyert
angol szöveg, a fordítások, az eszközök, a betűtípus-javítás és a kész LML mod.
Olvasd el végig, mielőtt bármihez nyúlsz. A fejezetek a „miért” kérdést is
lefedik, mert több zsákutcát már végigjártunk.

---

## 1. Állapot (2026-11-28)

**Működik a játékban, a felhasználó ellenőrizte:**
- Beállítások menü (`settings.yldb`, 450 bejegyzés) teljesen magyar.
- 284 menüfelirat a `global.yldb`-ben: Szünet menü, Grafika, Megjelenítés,
  Be/Ki, Alacsony/Közepes/Magas stb.
- Egy küldetés: **„A Teremtés utóhatásai” (The Aftermath of Genesis)**, Pearson
  vadászküldetése Colterben. Fájljai: `prsnaud.yldb` (párbeszéd) és
  `rprsn.yldb` (célok és tippek).
- **Prológus (Colter):** `wnt1`, `wnt2`, `wnt4` (célok, tippek) és `wnt1aud`, `wnt2aud`, `wnt4aud`
  (párbeszéd) lefordítva (2026-11-28, játékban még nem ellenőrizve). Források:
  `translations/wnt*_ui_hu.json`, `wnt*_dialog_hu.json`. A 3. rész (wnt3) nincs külön fájlban.
- Saját betűtípus-kiegészítés: ő/ű/Ő/Ű került abba a 10 fontba, amelyből
  hiányzott.

**Még nincs lefordítva:** szinte minden más. Összesen 256 890 bejegyzés van
(kb. 1 millió szó). Egy korábbi, külső magyarítás (magyaritasok.hu, v0.2) kb.
25%-ot fordított le. Ezt nem használjuk, és a fájljai nincsenek telepítve
(`visual.dll`). Ne telepítsd az LML mellé, mert ütközhet vele.

---

## 2. Mappaszerkezet

```
RDR2_magyaritas/
├─ AGENTS.md                ← ez a fájl
├─ CLAUDE.md                ← csak erre a fájlra mutat
├─ tools/                   ← minden eszköz (Python 3.14, csak stdlib + PIL a font-előnézethez)
│  ├─ build_mod.py          ← EGY LÉPÉSES build (+ --install)
│  ├─ yldb.py               ← .yldb olvasó / szöveg-patcher
│  ├─ build_translation.py  ← EN+HU fordításfájl + ~tagek~ ellenőrzése → sorok
│  ├─ build_hu_yldb.py      ← sorok → magyar .yldb fájlok
│  ├─ gfxfont.py            ← Scaleform DefineCompactedFont olvasó
│  ├─ add_hu_glyphs.py      ← ő/ű/Ő/Ű betűk hozzáadása a fonthoz (+ PNG előnézet)
│  └─ gfx_inspect.py        ← .gfx tagek listázása
├─ translations/
│  ├─ u3_translation.json   ← A FŐ FORDÍTÁSFÁJL, ebből épül a mod
│  └─ *.json                ← részfájlok, amelyekből a fő fájl összeállt (lásd 7. fejezet)
├─ data/strings_en_u3.json  ← az összes angol szöveg (fájl → [{hash, text}]), update_3 verzió
└─ source_en/update_3_american_rel/  ← OpenIV raw export, 2320 mappa
```

---

## 3. Build

Egyetlen parancs: `python -I tools/build_mod.py --install`. A parancs újraépíti
a fordításfájlt, legenerálja a .yldb fájlokat, és bemásolja őket az LML
mappába. Ha a játék fut, előbb lépj ki belőle.
EOF
}
agents_insert() {
  cat <<'EOF'
- **2. fejezet:** „Outlaws from the West” (Sean, `sen1` + `sen1aud`) és
  „Who Is Not Without Sin” (Swanson, `rev1` + `rev1aud`) lefordítva.
- **Állás:** `python -I tools/stats.py` (százalék bejegyzésre és szóra,
  fájlonkénti lista). Minden fordítási kör után futtasd, és közöld az
  eredményt a felhasználóval.
EOF
}

code_file() { # $1 file, $2 function count: a plausible C# file, LF
  local f=$1 n=$2 i
  mkdir -p "$(dirname "$f")"
  {
    echo "using System;"
    echo "using System.Collections.Generic;"
    echo
    echo "namespace Lab.Diff"
    echo "{"
    echo "    public static class Generated"
    echo "    {"
    for i in $(seq 1 "$n"); do
      printf '        /// <summary>Computes value number %d.</summary>\n' "$i"
      printf '        public static int Value%03d(int input)\n' "$i"
      echo "        {"
      printf '            var scaled = input * %d;\n' "$i"
      printf '            return scaled + %d;\n' $((i * 7))
      echo "        }"
      echo
    done
    echo "    }"
    echo "}"
  } >"$f"
}

# ---------------------------------------------------------------- line endings

case_D01() {
  init_repo "$1"
  agents_md AGENTS.md; cm "base"
  agents_insert | insert_after AGENTS.md 22
  to_crlf AGENTS.md
}

case_D02() {
  init_repo "$1"
  agents_md AGENTS.md; cm "base"
  agents_insert | insert_after AGENTS.md 22
}

case_D03() {
  init_repo "$1"
  agents_md lf-to-crlf.md
  agents_md crlf-to-lf.md; to_crlf crlf-to-lf.md
  cm "base"
  to_crlf lf-to-crlf.md
  to_lf crlf-to-lf.md
}

case_D04() {
  init_repo "$1"
  code_file Mixed.cs 4
  # every odd line CRLF, even lines LF
  sed -i '1~2s/$/\r/' Mixed.cs
  cm "base"
  # Git Bash's sed -i drops every CR it reads, so edit the bytes in Python
  py Mixed.cs <<'PYEOF'
import sys
p = sys.argv[1]
L = open(p, "rb").read().split(b"\n")
L[11] = L[11].replace(b"return scaled + 7;", b"return scaled + 70;")  # line 12 (LF): edit
L[20] = L[20].rstrip(b"\r")                                          # line 21: CRLF -> LF only
open(p, "wb").write(b"\n".join(L))
PYEOF
}

# ---------------------------------------------------------------- whitespace

case_D05() {
  init_repo "$1"
  cat >config.yml <<'EOF'
server:
  host: localhost
  port: 8080
  routes:
    - path: /api
      target: http://backend
    - path: /static
      target: http://cdn
logging:
  level: info
  file: app.log
EOF
  printf 'func main() {\n\tfmt.Println("a")\n\tfmt.Println("b")\n\tif x {\n\t\tfmt.Println("c")\n\t}\n}\n' >tabs.go
  printf 'line one\nline two\nline three\nline four\n\nline six\nline seven\n' >trailing.txt
  cm "base"
  # 2 -> 4 space reindent of the whole file
  sed -i 's/^\( *\)/\1\1/' config.yml
  # tabs -> 4 spaces in half of the file
  sed -i '2,4s/\t/    /g' tabs.go
  # trailing spaces on two lines, a tab on one, blank lines added and removed
  printf 'line one   \nline two\n\nline three\t\nline four\nline six  \n\n\nline seven\n' >trailing.txt
}

# ---------------------------------------------------------------- alignment

case_D06() {
  init_repo "$1"
  cat >notes.md <<'EOF'
# Release notes

The installer now remembers the folder you picked last time.
Startup is 40% faster on a cold cache.
Fixed a crash when the repository path contained a space.
The commit graph keeps its colours after a fetch.
Pressing Escape closes the dialog without saving.
Search matches author names, commit messages and file paths.
Large diffs are loaded lazily so the window stays responsive.
EOF
  cm "base"
  cat >notes.md <<'EOF'
# Release notes

The installer now remembers the folder you picked the last time.
Startup is 45% faster on a cold cache.
Fixed a crash when the repository path contained a space!
The commit graph keeps its colors after a fetch.
Pressing Escape closes the dialog and discards the draft.
Search matches commit messages, author names and file paths.
Big diffs are now streamed in pages so the window never freezes while scrolling.
EOF
}

case_D07() {
  init_repo "$1"
  code_file Replace.cs 6; cm "base"
  py Replace.cs <<'EOF'
import sys
p = sys.argv[1]
L = open(p, encoding="utf-8", newline="").read().split("\n")
# lines 8-15 (function 1 + its blank) -> 3 lines
L[7:15] = ["        // function 1 was folded into Value002",
           "        public const int Seed = 42;",
           ""]
# a 2-line body -> 7 lines
i = L.index("            var scaled = input * 3;")
L[i:i+2] = ["            if (input < 0)",
            "            {",
            "                throw new ArgumentOutOfRangeException(nameof(input));",
            "            }",
            "            var scaled = checked(input * 3);",
            "            Console.WriteLine(scaled);",
            "            return scaled + 21;"]
# one line -> one completely different line
i = L.index("        /// <summary>Computes value number 5.</summary>")
L[i] = "        [Obsolete(\"use the lookup table\")]"
open(p, "w", encoding="utf-8", newline="").write("\n".join(L))
EOF
}

case_D08() {
  init_repo "$1"
  code_file Many.cs 57; cm "base"   # ~410 lines
  local n
  # far apart: own hunks
  for n in 20 95 170 250 330 400; do sed -i "${n}s/\$/ \/\/ edit at $n/" Many.cs; done
  # 2, 4 and 6 lines apart: merge or not with 3 lines of context
  for n in 120 122 200 204 280 286; do sed -i "${n}s/\$/ \/\/ edit at $n/" Many.cs; done
}

case_D09() {
  init_repo "$1"
  code_file Moved.cs 8; cm "base"
  py Moved.cs <<'EOF'
import sys
p = sys.argv[1]
L = open(p, encoding="utf-8", newline="").read().split("\n")
start = L.index("        /// <summary>Computes value number 1.</summary>")
block = L[start:start + 14]          # functions 1 and 2 with their blank lines
del L[start:start + 14]
end = L.index("    }")              # class closing brace
L[end:end] = block
open(p, "w", encoding="utf-8", newline="").write("\n".join(L))
EOF
}

case_D10() {
  init_repo "$1"
  {
    echo '#include <stdio.h>'
    echo
    local i
    for i in 1 2 3 4 5 6; do
      echo "static int step$i(int x)"
      echo "{"
      echo "    if (x > $i) {"
      echo "        return x - $i;"
      echo "    }"
      echo "    return x;"
      echo "}"
      echo
    done
  } >steps.c
  cm "base"
  py steps.c <<'EOF'
import sys
p = sys.argv[1]
L = open(p, encoding="utf-8", newline="").read().split("\n")
i = L.index("static int step4(int x)")
L[i:i] = ["static int step3b(int x)", "{", "    if (x > 0) {", "        return x;", "    }",
          "    return 0;", "}", ""]
open(p, "w", encoding="utf-8", newline="").write("\n".join(L))
EOF
}

case_D11() {
  init_repo "$1"
  printf 'alpha\nbeta\ngamma\ndelta\n' >top-insert.txt
  printf 'alpha\nbeta\ngamma\ndelta\n' >eof-newline-removed.txt
  printf 'alpha\nbeta\ngamma\ndelta' >eof-newline-added.txt
  printf 'alpha\nbeta\ngamma\ndelta\n' >last-line-edited.txt
  cm "base"
  printf 'NEW 1\nNEW 2\nalpha\nbeta\ngamma\ndelta\n' >top-insert.txt
  printf 'alpha\nbeta\ngamma\ndelta' >eof-newline-removed.txt
  printf 'alpha\nbeta\ngamma\ndelta\n' >eof-newline-added.txt
  printf 'alpha\nbeta\ngamma\nDELTA\n' >last-line-edited.txt
}

case_D12() {
  init_repo "$1"
  agents_md deleted.md
  printf 'this file\nwill be emptied\n' >emptied.txt
  : >was-empty.txt
  cm "base"
  rm deleted.md
  : >emptied.txt
  printf 'now it has\ntwo lines\n' >was-empty.txt
  agents_md untracked-new.md
  code_file staged-new.cs 3; git add staged-new.cs
}

# ---------------------------------------------------------------- characters

case_D13() {
  init_repo "$1"
  agents_md bom-added.md
  { printf '\357\273\277'; agents_md /dev/stdout; } >bom-removed.md
  printf 'Café au lait\nÉlet és öröm\nSzép nap van ma\nÜdvözöl a labor\n' | iconv -f UTF-8 -t LATIN1 >latin1.txt
  printf 'Első sor\nMásodik sor\nHarmadik sor\n' | iconv -f UTF-8 -t UTF-16 >utf16.txt   # with BOM
  cm "base"
  { printf '\357\273\277'; cat bom-added.md; } >tmp && mv tmp bom-added.md
  tail -c +4 bom-removed.md >tmp && mv tmp bom-removed.md
  printf 'Café au lait\nÉlet és nagy öröm\nSzép nap van ma\nÜdvözöl a labor\n' | iconv -f UTF-8 -t LATIN1 >latin1.txt
  printf 'Első sor\nMásodik, módosított sor\nHarmadik sor\n' | iconv -f UTF-8 -t UTF-16 >utf16.txt
}

case_D14() {
  init_repo "$1"
  cat >wide.txt <<'EOF'
plain ascii line for reference
emoji: 🐱 cat 🐈 and 👨‍👩‍👧 family
CJK: 日本語のテキスト と 中文文本
combining: COMBINING vs é (should look identical)
zero width: aZWSPb (there is a U+200B between a and b)
RTL: שלום עולם and مرحبا بالعالم
tabs:	one	two	three
after the tabs, a normal line
EOF
  local comb zw
  comb=$(printf 'é'); zw=$(printf '​')
  sed -i "s/COMBINING/$comb/; s/ZWSP/$zw/" wide.txt
  cm "base"
  sed -i "s/🐱 cat/🐱 kitten/; s/中文文本/中文文字/; s/vs é/vs é!/; s/a${zw}b/a${zw}bc/; s/עולם/עולמי/; s/\tthree/\tTHREE/" wide.txt
}

case_D15() {
  init_repo "$1"
  py long.txt min.json <<'EOF'
import sys, json
words = " ".join(f"word{i:03d}" for i in range(75))
open(sys.argv[1], "w", encoding="utf-8", newline="").write(
    "short line before\n" + words + "\nshort line after\n")
data = {"items": [{"id": i, "name": f"item-{i}", "price": i * 1.5, "tags": ["a", "b"]} for i in range(120)]}
open(sys.argv[2], "w", encoding="utf-8", newline="").write(json.dumps(data, separators=(",", ":")) + "\n")
EOF
  cm "base"
  sed -i 's/word040/WORD-FORTY/' long.txt
  sed -i 's/"name":"item-77"/"name":"item-SEVENTY-SEVEN"/' min.json
}

case_D16() {
  init_repo "$1"
  py huge.log <<'EOF'
import sys
with open(sys.argv[1], "w", encoding="utf-8", newline="") as f:
    for i in range(1, 60001):
        f.write(f"{i:06d} 2026-11-01T08:00:00 INFO worker-{i % 16:02d} processed batch {i * 37 % 1000:03d} ok\n")
EOF
  cm "base"
  sed -i '10s/ ok$/ FAILED/; 30000s/ ok$/ FAILED/; 59990s/ ok$/ FAILED/' huge.log
}

case_D17() {
  init_repo "$1"
  py img/logo.png img/resize.png <<'EOF'
import sys, os, zlib, struct
def png(path, w, h, rgb):
    raw = b"".join(b"\0" + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
png(sys.argv[1], 64, 64, (220, 40, 40))
png(sys.argv[2], 64, 64, (40, 120, 220))
EOF
  printf 'header\0\0\0binary-ish text\nsecond line\n' >has-nul-bytes.txt
  cm "base"
  py img/logo.png img/resize.png <<'EOF'
import sys, os, zlib, struct
def png(path, w, h, rgb):
    raw = b"".join(b"\0" + bytes(rgb) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
png(sys.argv[1], 64, 64, (40, 200, 90))
png(sys.argv[2], 128, 48, (40, 120, 220))
EOF
  printf 'header\0\0\0binary-ish TEXT\nsecond line\n' >has-nul-bytes.txt
}

case_D18() {
  init_repo "$1"
  mkdir -p src
  printf 'export function greet(name: string): string {\n  const greeting = "Hello";\n  return `${greeting}, ${name}!`;\n}\n' >src/a.ts
  printf 'pub fn greet(name: &str) -> String {\n    let greeting = "Hello";\n    format!("{greeting}, {name}!")\n}\n' >src/a.rs
  printf 'def greet(name: str) -> str:\n    greeting = "Hello"\n    return f"{greeting}, {name}!"\n' >src/a.py
  printf '{\n  "greeting": "Hello",\n  "count": 3,\n  "enabled": true\n}\n' >src/a.json
  printf '.greeting {\n  color: #336699;\n  margin: 0 auto;\n}\n' >src/a.css
  printf '<div class="greeting">\n  <p>Hello, <b>world</b>!</p>\n</div>\n' >src/a.html
  printf '# Greeting\n\nSay **Hello** to `world`.\n' >src/a.md
  printf 'greeting:\n  text: Hello\n  count: 3\n' >src/a.yml
  printf '<greeting count="3">\n  <text>Hello</text>\n</greeting>\n' >src/a.xml
  printf 'SELECT greeting, count\nFROM messages\nWHERE count > 3;\n' >src/a.sql
  cm "base"
  sed -i 's/Hello/Szia/g; s/3/5/g; s/#336699/#993366/' src/*
}

# ---------------------------------------------------------------- index / history

case_D19() {
  init_repo "$1"
  code_file Split.cs 12; cm "base"
  sed -i 's/return scaled + 14;/return scaled + 140; \/\/ A staged/' Split.cs
  sed -i 's/return scaled + 42;/return scaled + 420; \/\/ C first edit (staged)/' Split.cs
  git add Split.cs
  sed -i 's/return scaled + 70;/return scaled + 700; \/\/ B unstaged/' Split.cs
  sed -i 's/C first edit (staged)/C second edit (unstaged)/' Split.cs
}

case_D20() {
  init_repo "$1"
  agents_md AGENTS.md; code_file src/Core.cs 5; code_file src/Old.cs 3
  printf '#!/bin/sh\necho build\n' >build.sh
  cm "base"
  sed -i 's/input \* 2/input * 20/' src/Core.cs
  agents_insert | insert_after AGENTS.md 22
  printf 'new file in a commit\n' >CHANGELOG.md
  cm "multi-file: edit, insert, add"
  git mv src/Old.cs src/Legacy.cs; sed -i 's/input \* 3/input * 30/' src/Legacy.cs
  cm "rename + edit"
  git update-index --chmod=+x build.sh; cm "mode change only (+x)"
  git switch -q -c feature
  sed -i 's/return scaled + 7;/return scaled + 77;/' src/Core.cs; cm "feature: edit Value001"
  git switch -q main
  sed -i 's/return scaled + 35;/return scaled + 350;/' src/Core.cs; cm "main: edit Value005"
  GIT_AUTHOR_DATE=2026-11-01T10:00:00+01:00 GIT_COMMITTER_DATE=2026-11-01T10:00:00+01:00 \
    git merge -q --no-ff feature -m "merge feature (clean)"
}

# ---------------------------------------------------------------- driver

row() { local c; for c in "${CASES[@]}"; do [[ ${c%%|*} == "$1" ]] && { echo "$c"; return; }; done; return 1; }
case_dir() { local r; r=$(row "$1") || { echo "unknown case $1" >&2; exit 2; }; IFS='|' read -r id slug _ <<<"$r"; echo "$LAB_ROOT/$id-$slug"; }

build() {
  local id d
  mkdir -p "$LAB_ROOT"
  for id in "$@"; do
    d=$(case_dir "$id")
    printf '%-4s %s ... ' "$id" "$d"
    ( "case_$id" "$d" ) >"$LAB_ROOT/.build-$id.log" 2>&1 && echo ok || { echo FAILED; return 1; }
  done
}

inspect() {
  local d; d=$(case_dir "$1")
  cd "$d"
  echo "=== $1  $d"
  git status --short --untracked-files=all
  echo "--- encodings / line endings"
  git ls-files -z --cached --others --exclude-standard | xargs -0 -r file 2>/dev/null | sed 's/^/  /' | head -20
  echo "--- unstaged (git diff --stat)"; git diff --stat=120
  echo "--- staged (git diff --cached --stat)"; git diff --cached --stat=120
  echo "--- unstaged hunk headers (myers / histogram)"
  git diff -U3 | grep '^@@' | head -30 | sed 's/^/  myers     /' || true
  git diff -U3 --histogram | grep '^@@' | head -30 | sed 's/^/  histogram /' || true
  echo "--- history"; git log --format='%h %s' --stat=100 -8 2>/dev/null | head -60
}

cmd=${1:-help}; shift || true
case $cmd in
  build)
    [[ $# -eq 0 ]] && set -- $(for c in "${CASES[@]}"; do echo "${c%%|*}"; done)
    build "$@" ;;
  list) for c in "${CASES[@]}"; do IFS='|' read -r id _ s <<<"$c"; printf '%-4s %-48s %s\n' "$id" "$(cygpath -w "$(case_dir "$id")")" "$s"; done ;;
  inspect) for id in "$@"; do inspect "$id"; done ;;
  *) sed -n '2,14p' "$0" ;;
esac
