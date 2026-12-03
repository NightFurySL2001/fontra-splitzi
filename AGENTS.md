# AGENTS.md: fontra-splitzi

Notes for coding agents working on this package: decisions that were made on purpose and
aren't obvious from the code. Read `README.md` for the panel, the data format and the root
rules. Keep this file up to date when a decision changes.

## What it is

A Fontra plug-in for CJK fonts. One right-sidebar panel, **Splitzi** (拆字 in a Chinese
browser), that splits characters into component glyphs and lists characters sharing a
component.

- Package `fontra-splitzi`, module `fontra_splitzi`, served at `/splitzi/` through the
  `fontra.webcontent` entry point. Users add `/splitzi/` (trailing slash required) in
  Application settings › Plugins.
- The standalone jsDelivr manifest is the repository-root `plugin.json`. Its `init` path
  points to `src/fontra_splitzi/plugin/init.js`; do not assume the repository root is the
  plug-in directory.
- The panel resolves its icon and JSON data with `new URL("./...", import.meta.url).href`,
  relative to `splitzi-panel.js`. This is required because `pluginPath` is the plug-in
  base URL in Fontra, while jsDelivr exposes the implementation below `src/`. The same
  code must work for jsDelivr and `/splitzi/`.
- Separate from fontra-curvekit; the two don't share code.

## Licence: MIT, so the data must be permissive

- The package is MIT. Shipped IDS data comes only from **yi-bai/ids** (MIT, Copyright (c)
  2021 Yi Bai), in `data-src/ids.txt`, with its notice in `data-src/LICENSE-ids.txt`.
- **Never use CHISE IDS, cjkvi-ids, or GPLv2+-licensed datatools/datasets**, nor anything
  derived from them.
- Unicode data (`EquivalentUnifiedIdeograph.txt`, Unihan for `charsets.json`) is fine
  under Unicode's terms.
- The yi-bai notation isn't in its repo README; it's documented (in Chinese) at
  https://nightfurysl2001.github.io/bai-ids. The author says `[ { ? # .` aren't stable
  yet.

## Component glyph names

The user's own convention, replacing the source plug-in's `_part.uXXXX-LR`:

- `_comp_<POS>.uniXXXX` (BMP) or `_comp_<POS>.uXXXXX` (above U+FFFF), POS in
  `L R T B SO SI`.
- Position-less `_comp.uniXXXX` exists too. A positioned lookup falls back to it, and it
  counts for every position.
- Positions come from the innermost IDC (table in the README). ⿲/⿳ middle and ⿻ have no
  position. Stroke chains `#(…)` are never components.

## Scope decisions

- In: **Make components**, the sibling lists, a **character-set filter**, region and
  split-depth settings.
- **Removed on purpose; don't re-add:** "Next hero", done marking / progress, a breakdown
  display, placeholder ("bomb") glyphs.
- **Make components** copies each missing component from its character's glyph (all
  sources and layers, no code point). A component whose character isn't drawn is **not**
  created; there's no placeholder. Formerly "Forge parts"; the button says "Make
  components".

## Panel decisions

- Modelled on Fontra's Related Glyphs panel; reuses `glyph-cell-view` via
  `customElements.get` (with a plain-button fallback).
- **One scrollbar for the whole panel**: the accordion sections grow to full height
  (`cellView.accordion.appendStyle`) and the panel host scrolls.
- **Title is always `glyph name (char)`**, plus ` [root]` when the character is a root,
  e.g. `uni4ED4-JP (仔)`, `uni4EBB (亻) [root]`. **Component glyphs never show `[root]`**:
  `_comp_L.uni4EBB (亻)`. A glyph with no CJK character shows just its name, with a hint
  line below.
- **Character list** setting: "Drawn in the font" (default) or a character set (GB 2312,
  通用规范汉字表, Big5, Jōyō, JIS X 0208). A set lists its characters drawn or not.
- **Roots** follow the **Split** setting: Direct parts → one section per position with the
  characters it's a direct part of (one level up); Down to roots → only one section,
  "more than 1 layer" (多于一层), with characters that have it further down only.
- **"X and its components"** (X 及其部件) section, first: the character plus its component
  glyphs in every position (the font's and the ones the listed characters use). The same
  list shows for the character and for each of its components (including the selected
  one). Characters not used as a component don't get it.
- **Add as component**: right-click a cell (Fontra's own `menu-panel`, taken from the
  registry) for Add as component / Preview selected glyph / Insert after selected glyph,
  or drag a cell onto the canvas. Both add the glyph (or all selected cells, if the cell
  is selected) to the selected glyph's editing layers, **untransformed** (component glyphs
  are copies drawn in place), with the default axis location, in one undo step. Glyphs
  not in the font yet, and ones that would contain the target, are skipped with a
  message. The drag is pointer-based, not HTML5 drag and drop, so Fontra's canvas file
  drop (background images) never sees it.
- **Right-click menu items**: "Add as component" (添加为部件), "Preview selected glyph"
  (预览所选字形; string key `previewGlyph`; it replaces the selected glyph in the text,
  like double-click; the user renamed it from "Replace selected glyph"), "Insert after
  selected glyph" (插入到所选字形之后).
- **Add as component** details: Add as component is enabled only when
  `editor.canEditGlyph()` is true, i.e. a glyph that exists in the font, unlocked, on a
  source location, font not read-only. A glyph that is only a placeholder in the text
  (a character not in the font) can't take components. The new components are
  selected afterwards. The drag starts after 4 px, shows a red name label only over the
  canvas, and drops only when released over the canvas, outside the panel.
- Strings are in English and Simplified Chinese (`TEXT.en` / `TEXT.zh`), chosen by
  `navigator.language`. Keep both in step.
- Settings live in `localStorage` (`fontra-splitzi-settings`).

## Fontra internals used

None of these are a public plug-in API; they're Fontra's editor objects as of the
version in the workspace `fontra/` checkout. Check them first when Fontra is updated.
`editor` is the editor controller Fontra passes to `init(editor, pluginPath)`.

- **Registration** (`init.js`): `editor.addSidebarPanel(element, "right")`; the panel
  element provides `identifier`, `iconPath` and `toggle(on)`. DOM:
  `.sidebar-tab[data-sidebar-name="splitzi"]` for the tab title.
- **Font** (`editor.fontController`): `glyphMap` (name -> code points), `characterMap`
  (code point -> name), `readOnly`, `getGlyph(name)` (a variable glyph controller:
  `.glyph` with `.axes` and `.layers`, `getGlyphDependenciesDeep()`),
  `newGlyph(name, null, varGlyph, null, undoLabel)` (Make components),
  `addChangeListener({ glyphMap: null }, cb)`.
- **Scene**: `editor.sceneSettings.selectedGlyphName`, `.selectedGlyph`, `.text`;
  `editor.sceneSettingsController.addKeyListener(["selectedGlyphName"], cb)`;
  `editor.insertGlyphInfos(infos, where, select)` (double-click / Preview / Insert
  after); `editor.canEditGlyph()`; `editor.sceneModel.getSelectedPositionedGlyph()
  .glyph.instance.components` (index of the new components);
  `editor.sceneController.editLayersAndRecordChanges(cb)` (pushes
  `{name, transformation, location, customData}` onto each editing layer's
  `components`, like Fontra's own Add Component) and `sceneController.selection`;
  `editor.canvasController.canvas` (drop target rectangle).
- **Web components from the registry** (plug-ins can't import them):
  - `customElements.get("glyph-cell-view")`: constructed as
    `new CellView(fontController, sceneSettingsController, {glyphSelectionKey,
    closedGlyphSectionsKey})`; uses `setGlyphSections(sections, true)`,
    `getSelectedGlyphInfo(true)`, `onOpenSelectedGlyphs`, `onCellContextMenu(event,
    glyphCell)`, `accordion.appendStyle(css)`. Cells are `<glyph-cell>` elements with
    `glyphName`, found through `event.composedPath()`.
  - `customElements.get("menu-panel")`: `new MenuPanel(items, {position})` appended to
    `document.body`, `MenuPanel.closeMenuPanels({})` first, the same as Fontra's
    `showMenu`. Items are `{title, enabled: () => bool, callback}`, `{title: "-"}` for a
    divider. Menu items only fire on a real mousedown + mouseup on the item (a synthetic
    `click` does nothing), which matters in browser checks.
- **The canvas drag is pointer-based on purpose**: Fontra's canvas `ondrop` treats any
  HTML5 drop as a background-image file drop and shows "Can't drop files", so HTML5
  drag and drop isn't used.

## Data pipeline

- `tools/build_data.py` turns `data-src/ids.txt` into `src/fontra_splitzi/plugin/data/ids.json`
  and `data-src/roots-report.tsv`. `tools/seed_roots.py` refreshes the generated part of
  `data-src/roots.txt` (between its markers). `tools/build_charsets.py` builds
  `charsets.json` from Unihan.
- Root rules and `roots.txt` overrides are documented in the README; roots are decided on
  the whole data set even when exporting only some blocks.
- Rebuild the JSON after changing the data or the rules; don't hand-edit generated files.

## Code layout

- `splitzi-core.js`: pure logic (IDS parsing, splitting, names, part index, siblings), no
  DOM. Unit-tested with `npm test`.
- `splitzi-panel.js`: the panel (UI, Fontra glue, Make components). Plug-ins can't import
  Fontra modules.

## Testing and checking

- `npm test` for the core logic; `python -m unittest discover tests` for the data tools.
- Check panel behaviour in the real editor when it matters: run Fontra from the workspace
  `.venv` on a spare port against a scratch test font (never the user's own files) and
  drive headless Edge with puppeteer-core. Don't stop the user's own Fontra server.
  The venv is in the workspace root, not in `fontra/`:
  `.venv/Scripts/fontra.exe --http-port 8124 filesystem <scratch folder>`, and stop only
  the process listening on that port afterwards. Reinstall a plug-in after changing its
  packaging with `uv pip install --python .venv/Scripts/python.exe -e ./<plug-in>`.
- The user restarts Fontra or hard-reloads after changes.
- The scratch test font (`SplitziTest.ufo`) has `-CN` / `-JP` glyphs and a few
  `_comp_*` glyphs; characters not in it (e.g. 仔) show as placeholders and can't be
  edited, so editing checks need a glyph that exists (e.g. `/uni4EC1-CN`).
