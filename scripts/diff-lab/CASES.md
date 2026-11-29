# Diff lab – GitKraken összehasonlító protokoll

Generátor: `scripts/diff-lab/lab.sh` (Git Bash). Kimenet: `C:\tmp\gitcat-diff-lab\`.

```bash
bash scripts/diff-lab/lab.sh build          # minden eset újra
bash scripts/diff-lab/lab.sh build D05      # egy eset újra (előtte zárd be a tabot!)
bash scripts/diff-lab/lab.sh list           # id + megnyitandó mappa
bash scripts/diff-lab/lab.sh inspect D05    # Git saját diffje (stat, hunk-fejlécek myers/histogram)
```

Minden eset önálló repo; a WIP sor (vagy D20-nál egy commit) fájljára kattintva
kell a diff nézetet összevetni.

## Alapcsomag – minden esetnél

1. **Split nézet** (GK: *Diff View* + jobb felső split ikon), az első változásnál
   és ha a fájl hosszú, a végén is. Látszódjon a sorszám-oszlop és a minimap.
2. **Hunk nézet** (GK: a split melletti ikon) ugyanarról.
3. Ha GK ugyanazt mutatja, mint GitCat, elég egy mondat: „ugyanaz”.

Ugyanezt GitCatben is (Split / Hunk / Inline), hogy egymás mellé tehessük.

## Esetek

| ID | Állapot | Fő kérdés |
| --- | --- | --- |
| D01 | AGENTS.md: 5 sor beszúrva + egész fájl LF → CRLF (a te képed) | GK sorpárosítása (hatch a beszúrásnál) EOL-váltásnál; jelzi-e a CRLF-et |
| D02 | ugyanaz, EOL érintetlen | alapeset: csak a beszúrt sorok |
| D03 | csak LF → CRLF, ill. CRLF → LF | „whitespace only / line endings” üzenet vagy teljes diff? |
| D04 | vegyes CRLF/LF; 1 sor szerkesztve, 1 sor vége átfordítva | látszik-e a csak-EOL sor |
| D05 | reindent, tab → space, trailing space, üres sorok | whitespace jelölés (¶ gomb), ignore whitespace hatása |
| D06 | szó-szintű változások | intraline kiemelés: szó vagy karakter szintű? |
| D07 | 8→3, 2→7, 1→1 csere | párosítás, hatch, hova kerülnek a többletsorok |
| D08 | 400 sor, 12 szórt változás | hunkok összevonása (2/4/6 sor távolság), kontextus, ugrás a következőre (↑↓), minimap |
| D09 | blokk áthelyezve | move-detektálás vagy törlés+beszúrás |
| D10 | ismétlődő `}` sorok, új függvény középen | melyik `}`-t jelöli újnak |
| D11 | elejére beszúrás, EOF newline el/hozzá, utolsó sor | „No newline at end of file” megjelenítése |
| D12 | untracked/staged új, törölt, kiürített, üresből tartalom | egész-fájl nézet, üres fájl szövege |
| D13 | BOM +/−, Latin-1, UTF-16 | kódolás felismerése, BOM jelzése |
| D14 | emoji, CJK, combining, ZWSP, RTL, tab | oszlopigazítás, intraline kiemelés pontossága |
| D15 | 600 karakteres sor, minified JSON | wrap vs vízszintes görgetés, intraline |
| D16 | 60 000 soros fájl | teljesítmény, méretlimit-üzenet |
| D17 | PNG átszínezve / átméretezve, NUL bájtos txt | kép-diff, bináris jelzés |
| D18 | 10 nyelv, ugyanaz a csere | szintaxis-színezés |
| D19 | staged / unstaged / mindkettő hunk egy fájlban | Staged–Unstaged kapcsoló, mit mutat melyik |
| D20 | commitok: többfájlos, rename+edit, mode change, merge | commit-diff, mode change kijelzés, merge commit diffje |
