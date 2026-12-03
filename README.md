# fontra-splitzi

A [Fontra](https://github.com/fontra/fontra) plug-in side panel for CJK characters component glyphs,
and lists the characters that share a component.

## Install

For public daily usage, add `NightFurySL2001/fontra-splitzi` in **Fontra › Plugin Manager**, 
then reload the page. Fontra loads the repository through jsDelivr. The
repository-root [`plugin.json`](plugin.json) points to the implementation under
`src/fontra_splitzi/plugin/`.

This plugin follows the [Fontra plug-in protocol](https://docs.fontra.xyz/how-tos/writing-plugins/).
Fontra calls `init(editor, pluginPath)` when the glyph editor opens. The package also has
a `fontra.webcontent` entry point, so an installed copy is served by the Fontra server at
`/splitzi/`.

For development, you can install it with these ways:

**A. As a Python package (like fontra-rcjk)**: install it in the same environment as
Fontra, then go to **Fontra › Plugin Manager** and add `/splitzi/`:

```sh
pip install -e path/to/fontra-splitzi
```

The trailing slash matters in plugin manager: Fontra treats an address with exactly 
one `/` as a GitHub `owner/repo`.

**B. As a local plug-in in a Fontra source checkout**: copy or symlink
`src/fontra_splitzi/plugin` to `fontra/src/fontra/localplugins/splitzi` and add
`/localplugins/splitzi`. Git ignores that folder.

Fontra caches static files. After you change the plug-in, restart the server and reload with
the browser cache disabled.

## The panel

It follows the selected glyph.

- **Components**: the component glyphs of the selected character. A glyph that doesn't
  exist yet is shown greyed out.
- **With X (position)**: one section per component, with the listed characters that
  have the same component at the same position.
- With a root selected (亻, 木), it follows **Split**. **Direct parts**: the listed
  characters it is a direct part of (one level up), one section per position. **Down to
  roots**: one section, **(more than 1 layer)**, with the characters that have it only
  further down (想 = 相 + 心 for 木), all positions together.
- With a component glyph selected (`_comp_L.uni6728`): the listed characters that use it.
  A position-less glyph (`_comp.uni6728`) counts for every position.
- A character and each of its component glyphs show the same list first: the character
  (木) and its components in every position (`_comp.uni6728`, `_comp_L.uni6728`, …: the
  ones the font has and the ones the listed characters use). Characters that aren't used
  as a component don't get this list.
- Double-click a glyph to put it in place of the selected glyph; Alt-double-click inserts
  it after.
- **Add as component:** right-click a glyph and choose **Add as component**, or drag it
  from the panel onto the canvas. It's added to the glyph being edited (in all its editing
  layers), untransformed, so a component glyph made with Make components lands where it
  was drawn. If the glyph you right-click or drag is selected, all selected glyphs are
  added. Glyphs that don't exist yet are skipped (use Make components first). The menu
  also has Preview selected glyph and Insert after selected glyph. One undo step.

The panel's title is always `glyph name (char)`, followed by `[root]` when the character is
a root, for example `uni4ED4-JP (仔)` or `uni4EBB (亻) [root]`. Component glyphs get no
`[root]`: `_comp_L.uni4EBB (亻)`. A glyph with no CJK character shows just its name, with
a note below.

Settings (kept in the browser):

- **Region**: which IDS sequence to use when a character has regional forms (`.` default,
  G H T J K V U).
- **Split**: **Direct parts** (想 → 相 + 心) or **Down to roots** (想 → 木 + 目 + 心).
- **Characters**: which characters the sections list. **Drawn in the font** (the default)
  lists the font's characters. A character set lists only that set's characters, drawn or
  not; the ones not in the font are shown greyed out, and opening one creates it. The sets
  come from Unicode's Unihan data: GB 2312, 通用规范汉字表 (2013), Big5, Jōyō kanji and
  JIS X 0208 (`tools/build_charsets.py` builds `src/fontra_splitzi/plugin/data/charsets.json`).

The whole panel scrolls as one; the sections don't scroll on their own.

### Component names

`_comp_<position>.uniXXXX`, or `_comp_<position>.uXXXXX` above U+FFFF. The position comes
from the innermost structure the part is in:

| Structure | Positions |
|---|---|
| ⿰ | `L`, `R` |
| ⿱ | `T`, `B` |
| ⿲ / ⿳ | `L` / `T`, none, `R` / `B` |
| ⿴ ⿵ ⿶ ⿷ ⿸ ⿹ ⿺ ⿼ ⿽ | `SO` (outside), `SI` (inside) |
| ⿻ | none |
| ⿾ ⿿ | the position of the mirrored or rotated part |

A part with no position is `_comp.uniXXXX`. When looking for a component, the positioned
name is tried first, then `_comp.uniXXXX`. Stroke chains (`#(…)`) aren't components.

### Make components

Creates the selected character's missing component glyphs, each as a copy of its
character's glyph (all sources and layers, no code point). A component whose character
isn't drawn in the font is not created. Each new glyph can be undone.

## Character data

`tools/build_data.py` reads the IDS data in `data-src/ids.txt` (from
[yi-bai/ids](https://github.com/yi-bai/ids), MIT; the notation is described at
[bai-ids](https://nightfurysl2001.github.io/bai-ids)) and writes
`src/fontra_splitzi/plugin/data/ids.json`:

```json
{"format": 1, "chars": {
  "相": {"ids": ["⿰木目"]},
  "叱": {"ids": ["⿰口𠤎", ["⿰口七", "V"]]},
  "口": {"root": true}
}}
```

- `ids`: the sequences, with `{…}` labels and `[…]` overlap details removed. Only
  sequences for `.` (all regions) or the regions G H T J K V U are kept, with only those
  tags; lowercase stroke variants, UCV numbers (`q…`) and the other sources (P Q M S B)
  are left out. A character with no sequence for those keeps its first one as `.` (晋 is
  only listed as `(q3883,)`). A sequence tagged other than `.` alone is
  `[sequence, "tag,tag"]`. The default sequence is the first tagged `.`, else the first.
  `alt`: alternate sequences, same form.
- `root: true`: the character is a **root**, which is never broken down into parts. Roots
  have no `ids` or `alt`. The rule that made each one a root is in
  `data-src/roots-report.tsv`.

### Root rules

Applied to each character's default sequence, in this order:

| Reason | Rule | Examples |
|---|---|---|
| `list` | listed in `data-src/roots.txt` | |
| `strokes` | the sequence is a stroke chain `#(…)` | 一 口 人 |
| `overlap` | the top structure is ⿻ | 木 十 大 子 |
| `stroke-part` | a top-level part is a single stroke. A stroke listed in `roots.txt` (the radicals 乙 乚 亅 乛) is a component, not a stroke, unless it is a basic stroke (一 丨 丿 丶), so 亿 = 亻 + 乙 is split | 日 (囗 + 一), 鳥, 亻, 广, 心 |
| `stroke-pair` | exactly two parts, both stroke chains: written as `#(…)`, or a character described as one (口 人 又) | 回 叹 囚 |
| `loop` | breaking it down leads back to itself | |
| `unlisted` | used as a part, but has no entry | |

`data-src/roots.txt` overrides the rules: characters on a line are always roots, a line
starting with `!` lists characters that are never roots (unless they have no parts to break
down into). A character a rule already makes a root keeps that rule's name; `list` counts
only the roots the file adds.

`tools/seed_roots.py` fills the generated part of `roots.txt` (between its marker lines;
the rest of the file is kept):

- every Kangxi radical and CJK radical supplement character, as itself and as its
  equivalent unified ideograph from Unicode's `data-src/EquivalentUnifiedIdeograph.txt`
  (⾔ → 言, ⻈ → 纟), when it occurs in the IDS data;
- `!` removals for stroke-pair roots that are one component used twice (从 = 人 + 人,
  吕 = 口 + 口), so they are still split. Radicals are never removed.

`--blocks` exports only the characters in some CJK Unified Ideographs blocks
(`basic`, `ext-a` … `ext-j`, comma separated; default `all`), plus every character their
breakdown uses wherever it is, such as Ext-B parts (𠂉) and radicals (⺈). Roots are still
decided on the whole data set, so a character is a root or not whatever blocks are
exported. `--blocks basic,ext-a` exports 29,094 characters (27,584 in the blocks, 1,510
parts outside), about 1 MB.

`data-src/roots-report.tsv` lists every root with how many characters use it, directly and
anywhere in their breakdown, to check the result.

## Development

```sh
python tools/build_charsets.py      # character sets (downloads Unihan)
python tools/seed_roots.py          # refresh the generated part of roots.txt
python tools/build_data.py          # rebuild ids.json and the report
python tools/build_data.py --blocks basic,ext-a   # only CJK Unified Ideographs + Ext-A
python -m unittest discover tests  # the data tools
npm test                           # the plug-in's logic (splitzi-core.js)
```

Fontra caches static files. After changing the plug-in, restart the server and reload
with the browser cache disabled. A new jsDelivr release can also take time to appear.

## License

MIT. The IDS data is MIT, Copyright (c) 2021 Yi Bai (`data-src/LICENSE-ids.txt`).
`EquivalentUnifiedIdeograph.txt` and the Unihan data behind `charsets.json` are Unicode
data (https://www.unicode.org/terms_of_use.html).
