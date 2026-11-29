# Diff lab – GitKraken megfigyelések

Referencia: GitKraken, a `lab.sh` esetein, 2026-11-29.

## D01 – beszúrás + egész fájl LF → CRLF

- **Split:** minden sor piros/zöld (változott), de a sorok tartalom szerint párosítva
  vannak, a sorvég nem számít: a bal oldalon csak az 5 beszúrt sor helyén van
  csíkozott (hatch) kitöltés, a többi sor egy vonalban marad.
- **Hunk:** egyetlen hunk (`@@ -1,61 +1,66 @@`), a Git nyers kimenete: előbb az összes
  törölt sor, aztán az összes hozzáadott.
- **Inline:** az új fájl, minden sor zöld; a beszúrt sorok kicsit élénkebbek.
- Sehol nincs külön CRLF/EOL jelzés; a fejlécben `UTF-8` címke van.

**GitCat eltérés (javítva):** az `alignBlock` 40 000 sorpár felett (pl. 200×200 soros
blokk) feladta a hasonlóság szerinti párosítást, és pozíció szerint párosított, így a
beszúrás után minden sor elcsúszott. Ez volt a felhasználó képén. Kisebb blokkban
az üres sorok (tokenjük nincs) a szakasz végére tolódtak. Javítás: előbb egy
Myers-menet párosítja a csak sorvégben eltérő sorokat, a hasonlósági menet csak
a köztük lévő szakaszokon fut. Teszt: `diffRows.test.ts`, „line endings were converted”.

## D02 – csak beszúrás

- **Split:** teljes fájl, változatlan sorok színezés nélkül, bal oldalon hatch az 5
  beszúrt sor helyén, jobbra zöld. Minimap jelöli.
- **Hunk:** `@@ -20,6 +20,11 @@`, két sorszám-oszlop (régi/új), hunkonként
  *Discard Hunk* / *Stage Hunk*. GitCat hunk nézetében is két oszlop van.

## D03 – csak sorvég-váltás

- LF → CRLF és CRLF → LF: egész fájl piros/zöld, 1:1 párosítva. Nincs „csak
  whitespace/EOL” üzenet, nincs sorvég-jelölés.

## D04 – vegyes sorvég (első kör, hibás eset)

A Git Bash `sed -i` minden CR-t eldob, ezért az első build minden páratlan sort
CRLF → LF-re váltotta (azóta Pythonnal szerkeszt, csak a 12. és a 21. sor változik).
Ami így is kiderült:

- **Split:** a csak sorvégben változott sorok 1:1 párosítva, piros/zöld, és a sor
  végén egy kis kiemelt blokk jelzi az eltűnt/megjelent sorvéget. A 12. sorban csak
  a `0` karakter van kiemelve (`7` → `70`).
- **Hunk:** a Git sorrendje (váltakozó -/+ sorok, mert közöttük változatlan sorok vannak).

## D05 – whitespace

- **¶ gomb = whitespace figyelmen kívül hagyása**, nem a láthatatlan karakterek
  megjelenítése. Ha bekapcsolva semmi nem marad: „File contents are unchanged.”
  (config.yml, tabs.go). trailing.txt-ben a csak üres sorokat érintő változások
  megmaradnak (mint `git diff -w`, `--ignore-blank-lines` nélkül).
- **config.yml (reindent):** minden sor 1:1 párosítva, a kiemelés csak a hozzáadott
  behúzáson van.
- **trailing.txt:** a sor végi szóközök/tab kiemelve. A párosítás eltér a Git
  hunkjaitól: GK a `line six` → `line six  ` párt módosításnak veszi, a régi üres
  sort törlésnek, a két új üres sort beszúrásnak. Git ehelyett a régi üres sort
  hagyta változatlannak, és a `line six`-et törölte. GK hunk nézete is a saját
  párosítását mutatja (`@@ -1,8 +1,10 @@`, Git: `@@ -1,7 +1,9 @@`). **GK tehát
  nem a Git hunkjait rajzolja, hanem saját sordiffet számol.**

## D06 – soron belüli kiemelés

- Karakterszintű, de szóhatárra bővített, ha a szó nagy része változott:
  `40%` → `45%` csak a `0`/`5`; `colours` → `colors` csak az `u`; `space.` → `space!`
  csak az írásjel; `without saving` → `and discards the draft` egész szavak.
  Hunk nézetben is van kiemelés.

## Következtetés: GK = Monaco `DefaultLinesDiffComputer`

Mindhárom eset a VS Code / Monaco „advanced” diffjére illik:
1. a sorokat **trimmelve** hasonlítja (a sorvég és a behúzás nem számít a párosításban),
   majd a csak whitespace-ben eltérő párokat módosításként mutatja, kiemelve a whitespace-t;
2. az üres sorok kis súllyal számítanak, ezért nem „lopják el” az illesztést;
3. a soron belüli diff karakterszintű, szóra bővítve, ha a szó nagyobb része változott.

GitCat ehhez képest: a Git hunkjait rajzolja, az `alignBlock` (CR-mentes illesztés +
token-hasonlóság) csak a blokkon belül párosít, a soron belüli kiemelés szószintű.

## D07 – egyenlőtlen csere (a ¶ végig be volt kapcsolva)

- Hunk-fejlécek egyeznek a Gittel (`-5,14 +5,9`, `-22,7 +17,12`, `-33,7 +33,7`).
- **1. hunk:** Git a régi 14. üres sort kontextusnak hagyja (6 törölt, 2 új, üres
  kontextus, 1 törölt). GK nem: 8 törölt (8–15) és 3 új (8–10, a 10. üres). Split:
  felülre igazítva, a jobb oldalon 5 sor hatch alul. Ugyanaz a jelenség, mint
  D05-ben: az üres sor nem horgony.
- **2. hunk:** a `var scaled = input * 3;` a `var scaled = checked(input * 3);` mellé
  kerül (hasonlósági horgony), fölötte 4, alatta 1 hatch sor; GitCat `alignBlock`
  ugyanígy horgonyoz.
- **3. hunk:** 1:1 csere, egész sor kiemelve (nincs közös rész).

## D08 – sok hunk

- A hunkok pontosan a `git diff -U3` szerintiek: 2, 4 és 6 sor távolságú párok egy
  hunkba olvadnak (`-117,9`, `-197,11`, `-277,13`), a távoliak külön hunkok.
- Soron belül a hozzáfűzött `// edit at N` a megelőző szóközzel együtt kiemelve,
  hunk nézetben is.
- Split: teljes fájl 1:1, a minimapen minden változás jelölve.

## D10 – ismétlődő sorok

- Git a beszúrást az üres sor **után** teszi (`step3b … }` + üres sor, új 27–34).
  GK **előtte**: üres sor + `step3b … }` (új 26–33), vagyis a `}` után kezdi a
  beszúrást. Monaco eltolási heurisztikája; mindkettő érvényes diff.

## Összegzés D01–D10 után

GK a Git hunkjait használja a hunkhatárokhoz és a stage-eléshez, de a hunkon belüli
sorbesorolást maga számolja (Monaco-szerű sordiff):
1. sorvég és szélső whitespace nem számít a párosításnál (D01, D04, D05);
2. üres sor nem horgony, inkább törlés + beszúrás (D05, D07);
3. beszúrás határa eltolva (D10);
4. soron belül karakterszintű kiemelés, szóra bővítve (D06).

GitCat a teljes fájlt egy hunkban kapja meg a split nézethez, így a hunk sorait
újra lehet diffelni a frontenden. Ez csak a megjelenítést érinti: egy újraosztályozott
Git-kontextussor `context` marad, és nem kap sor-szintű műveletet (mint ma az
elnyelt rés).

## D09 – áthelyezett blokk

- Nincs mozgatás-felismerés: a régi 8–21. sor törlés, az új 50–63. sor beszúrás, a
  másik oldalon hatch. Hunkok: `-5,20 +5,6` (= Git) és `-61,6 +47,20` (Git:
  `-61,5 +47,19`).

## D11 – fájl eleje/vége

GK a fájlt `\n` mentén vágja, így a záró sortörés után **egy üres utolsó sor** van,
és minden sorszám/hunk-fejléc ezt is számolja. `\ No newline at end of file` sehol nincs.

- **eof-newline-added:** a jobb oldalon egy új, üres 5. sor (zöld), balra hatch.
  Hunk `@@ -2,3 +2,4 @@` (Git: `@@ -1,4 +1,4 @@`, `-delta` / `+delta`).
- **eof-newline-removed:** a bal oldali üres 5. sor törölve. Hunk `@@ -2,4 +2,3 @@`.
- **last-line-edited:** `delta` → `DELTA` 1:1, alatta az üres 5. sor kontextus.
- **top-insert:** hatch fent, `NEW 1`/`NEW 2` beszúrás. Egyezik a Gittel.

Ezzel **bizonyított, hogy a GK a hunkokat is maga számolja** (a fejlécek eltérnek a Gittől),
nem csak a hunkon belüli besorolást.

## D12 – hozzáadás/törlés

- **emptied.txt:** bal 1–3 (a 3. az üres záró sor) törölve, jobbra egy üres 1. sor
  beszúrva (`@@ -1,3 +1,1 @@`). Az üres fájl is egy üres sor.
- **was-empty.txt:** fordítva: bal üres 1. sor törölve, jobb 1–3 új.
- **deleted.md + untracked-new.md:** azonos tartalom, GK rename-ként párosítja
  (`deleted.md ⇒ untracked-new.md`), diff helyett „File contents are unchanged.”

## D13 – kódolás

- **bom-added.md:** „File contents are unchanged.” A BOM-változás teljesen rejtett.
- **bom-removed.md:** GK hiba: az 1. sor `# RDR2…` → `DR2…`, vagyis 3 *karaktert*
  vág le 3 bájt helyett. Ezt nem másoljuk; GitCat `hideByteOrderMarkChange` helyes.
- **latin1.txt:** UTF-8-ként dekódolja, minden ékezet `�`, a címke `UTF-8`. Nincs
  kódolásfelismerés.

## D12 (folytatás) – stage-elt új fájl

- Bal oldalon egy üres 1. sor törölve, jobbra 1–31 (a 31. a záró üres sor);
  `@@ -1,1 +1,31 @@`. Ugyanaz a sormodell: a nem létező fájl is egy üres sor.
- Staged nézetben a gomb *Unstage File*, a bal felső gomb *Edit in Working Directory*;
  nincs Blame/History.

## D13 (folytatás) – UTF-16

- Szövegként mutatja, UTF-8-ként dekódolva: a NUL bájtok `NUL` jelként, a BOM `��`,
  címke `UTF-8`. A Git ezt binárisnak tartja. Nem érdemes másolni; ha valamit, akkor
  BOM alapján UTF-16 dekódolást.

## D14 – unicode

- Soron belül karakterszintű: `本`→`字` egy karakter, `é`→`é!` csak a `!`, `ab`→`abc`
  csak a `c`, `cat`→`kitten` és `three`→`THREE` egész szó. Emoji, család-emoji, CJK,
  RTL helyesen jelenik meg, a tab oszlopra igazít.

## D15 – hosszú sorok, tördelés (≡ gomb)

- **A ≡ gomb a sortörés (word wrap).** Bekapcsolva split és hunk nézetben is tördel;
  minden tördelt folytatósor gutterében ott a `-`/`+` jel, a sorszám csak az elsőn.
- Split nézetben a két oldal eltérően tördelhet; a rövidebb oldalt a logikai sor végén
  hatch tölti ki, így a következő sor újra egy vonalban kezdődik.
- Kiemelés: `WORD-FORTY`, `SEVENTY-SEVEN` – csak a változott rész.

## D16 – 60 000 soros fájl

- Gond nélkül betölt, hunkok `git diff -U3` szerint. GK hiba: 5 jegyű sorszámoknál a
  régi és az új sorszám oszlop összecsúszik (`2999729997`). GitCatben a gutter a
  legszélesebb sorszámhoz igazodjon.

## D17 – bináris

- `has-nul-bytes.txt`: „Binary file”, címke `BINARY`, a nézetváltó gombok tiltva.
- PNG: **képes diff**: „New image” fent, „Old image” alatta, természetes méretben,
  a „New image” mellett egy megnyitás ikon. Átméretezett képnél is így.

## D18 – szintaxis (ts, rs, py, json, css)

- Mindkét oldal szintaxis-színezett, a soron belüli kiemelés a színezés fölött van.
  `#336699`→`#556699`: csak a `33`/`55`.

## D18 (folytatás) – html, md, yml, xml, sql

- Mindenhol szintaxis-színezés és karakterszintű kiemelés; nincs új jelenség.

## D19 – stage-elt és nem stage-elt változás egy fájlban

- Ha a fájlnak mindkét oldalon van változása, a diff fejlécében **Unstaged | Staged
  kapcsoló** jelenik meg (egyébként csak egy, nem kattintható címke).
- Unstaged: index → munkakönyvtár (B, és C második szerkesztése a staged állapothoz
  képest). Gombok: *Discard Hunk* / *Stage Hunk*, fejlécben *Stage File*, *Edit This File*.
- Staged: HEAD → index (A és C első szerkesztése). Gomb: *Unstage Hunk*, fejlécben
  *Unstage File*, *Edit in Working Directory*.
- GitCat diff-fejlécében nincs ilyen kapcsoló; a panel két sora között kell váltani.

## D20 – commitok

- **Merge commit:** csak az első szülőhöz képest (a feature ág változása látszik,
  „1 modified”, parent: `40e0ff, 5ebbf1`). GitCat is az első szülőt használja
  (`parent_index` 0).
- **Mode change:** sáv a diff tetején: „File Mode Changes from 100644 to 100755”,
  alatta „File contents are unchanged.” GitCat a módot a fejlécben mutatja, a
  törzsben „No text changes to display.” – a 4. teendő ezt is lefedi.
- **Rename + edit:** fejléc `src/Old.cs ⇒ src/Legacy.cs`, a diff a régi tartalomhoz
  képest, a listában „1 renamed”.
- **Hozzáadott fájl:** ugyanaz a sormodell (`@@ -1,1 +1,2 @@`, üres sor törölve).
- Commit nézetben hunkonként **Revert Hunk** gomb; a fejlécben nincs Stage File.

## GitCat teendők (eddig)

Az 1–4. kész (2026-11-29): `alignHunk` (trimmelt Myers-horgonyok, üres sorok csak közöttük),
karakterszintű `wordDiff` szóra bővítéssel, `hasTextChanges`. Teszt: `diffRows.test.ts`.

1. Trimmelt sorpárosítás; az üres sor nem horgony (D01, D04, D05, D07).
2. Whitespace- és sorvég-eltérés kiemelése a párosított sorokon (D04, D05).
3. Karakterszintű, szóra bővített soron belüli kiemelés (D06).
4. Ha nem marad valódi változás (BOM-csere, `-w` után üres), „File contents are
   unchanged.” (mode-only commit is) – ma a BOM-esetben változás nélküli teljes fájl, `-w`-nél „No text
   changes to display.” látszik.
5. Megfontolandó: a záró sortörés változása üres sor beszúrásaként/törléseként
   (GK), a `-delta` / `+delta` pár helyett (D11).
6. Képes diff PNG-re (és más böngésző által megjeleníthető képre): új fent, régi lent (D17).
7. Sortörés kapcsoló (≡), tördelt folytatósorokkal és hatch-kiegyenlítéssel split nézetben (D15).
8. Unstaged | Staged kapcsoló a diff fejlécében, ha a fájl mindkét oldalon változott (D19).
9. Megfontolandó: Revert Hunk commit nézetben (D20).
10. Nem másoljuk: GK BOM-levágási hibája (D13), UTF-16 szemét-megjelenítése (D13),
   összecsúszó sorszám-oszlopok (D16), mozgatás-felismerés hiánya (D09).
