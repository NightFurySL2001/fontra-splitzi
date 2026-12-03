// The splitzi sidebar panel: components of the selected character, its
// siblings, filtered by character set, and Make components.
//
// Plug-ins can't import Fontra's modules, but Fontra's own web components are
// registered custom elements, so the glyph grid of the Related Glyphs panel
// ("glyph-cell-view") is taken from the registry. If it isn't there (a future
// Fontra), a plain list is shown instead.

import {
  DEPTH_DIRECT,
  DEPTH_ROOTS,
  REGIONS,
  SplitData,
  buildPartIndex,
  existingComponentGlyph,
  siblings,
  unicodeName,
} from "./splitzi-core.js";

const PANEL_TAG = "splitzi-panel";
const SETTINGS_KEY = "fontra-splitzi-settings";
const CHARSET_FONT = "font"; // list the characters drawn in the font

const TEXT = {
  en: {
    title: "Splitzi",
    loading: "Loading character data…",
    loadFailed: "Couldn't load the character data: ",
    noGlyph: "Select a character glyph.",
    noChar: "This glyph has no CJK character.",
    root: "root",
    deeper: "more than 1 layer",
    region: "Region",
    depth: "Split",
    depthDirect: "Direct parts",
    depthRoots: "Down to roots",
    makeComponents: "Make components",
    makeComponentsTitle:
      "Create the missing component glyphs, as copies of their characters' glyphs",
    charset: "Characters",
    charsetTitle: "Which characters to list: the font's, or a character set's, drawn or not",
    inFont: "Drawn in the font",
    parts: "Components",
    variants: (char) => `${char} and its components`,
    with: (part, position) => `With ${part}${position ? ` (${position})` : ""}`,
    usedBy: (part, position) => `Characters with ${part}${position ? ` (${position})` : ""}`,
    created: (n) => `Created ${n} component glyph${n === 1 ? "" : "s"}.`,
    nothingToMake: "All components exist already.",
    notDrawn: (chars) => `Not created, not drawn yet: ${chars}`,
    readOnly: "The font is read-only.",
    addComponent: "Add as component",
    previewGlyph: "Preview selected glyph",
    insertAfter: "Insert after selected glyph",
    noTarget: "Select an editable glyph in the editor first.",
    added: (n, glyphName) => `Added ${n} component${n === 1 ? "" : "s"} to ${glyphName}.`,
    missing: (names) => `Not added, the glyph doesn't exist yet (Make components): ${names}`,
    cyclic: (names) => `Not added, it would contain itself: ${names}`,
    positions: { L: "left", R: "right", T: "top", B: "bottom", SO: "outside", SI: "inside" },
    regions: {
      ".": "Default",
      G: "G mainland China",
      H: "H Hong Kong",
      T: "T Taiwan",
      J: "J Japan",
      K: "K Korea",
      V: "V Vietnam",
      U: "U UTC",
    },
  },
  zh: {
    title: "拆字",
    loading: "正在加载字符数据…",
    loadFailed: "无法加载字符数据：",
    noGlyph: "请选择一个汉字字形。",
    noChar: "这个字形没有对应的汉字。",
    root: "根部件",
    deeper: "多于一层",
    region: "地区",
    depth: "拆分",
    depthDirect: "直接部件",
    depthRoots: "拆到根部件",
    makeComponents: "创建部件",
    makeComponentsTitle: "创建缺少的部件字形（复制其字符的字形）",
    charset: "字符",
    charsetTitle: "列出哪些字：字体中已有的字，或某个字符集的字（无论是否已绘制）",
    inFont: "字体中已绘制的字",
    parts: "部件",
    variants: (char) => `${char} 及其部件`,
    with: (part, position) => `含 ${part}${position ? `（${position}）` : ""}`,
    usedBy: (part, position) => `含 ${part}${position ? `（${position}）` : ""} 的字`,
    created: (n) => `已创建 ${n} 个部件字形。`,
    nothingToMake: "所有部件都已存在。",
    notDrawn: (chars) => `未创建，尚未绘制：${chars}`,
    readOnly: "字体为只读。",
    addComponent: "添加为部件",
    previewGlyph: "预览所选字形",
    insertAfter: "插入到所选字形之后",
    noTarget: "请先在编辑器中选择一个可编辑的字形。",
    added: (n, glyphName) => `已向 ${glyphName} 添加 ${n} 个部件。`,
    missing: (names) => `未添加，字形尚不存在（请先创建部件）：${names}`,
    cyclic: (names) => `未添加，会包含其自身：${names}`,
    positions: { L: "左", R: "右", T: "上", B: "下", SO: "外", SI: "内" },
    regions: {
      ".": "默认",
      G: "G 中国大陆",
      H: "H 香港",
      T: "T 台湾",
      J: "J 日本",
      K: "K 韩国",
      V: "V 越南",
      U: "U UTC",
    },
  },
};

const t = (navigator.language || "").toLowerCase().startsWith("zh") ? TEXT.zh : TEXT.en;

const styles = `
  :host {
    display: block;
    height: 100%;
    overflow-y: auto;
    box-sizing: border-box;
    font-size: 0.9em;
  }
  .controls {
    padding: 1em 1em 0.5em 1em;
    display: grid;
    gap: 0.5em;
  }
  .title {
    font-weight: bold;
    overflow-wrap: anywhere;
  }
  .hint {
    opacity: 0.8;
  }
  .hint:empty {
    display: none;
  }
  .row {
    display: flex;
    gap: 0.5em;
    align-items: center;
    flex-wrap: wrap;
  }
  .row label {
    display: flex;
    gap: 0.3em;
    align-items: center;
  }
  select, input, button {
    font: inherit;
    max-width: 100%;
    min-width: 0;
  }
  .controls, .row, .row label {
    min-width: 0;
  }
  .charset-label {
    flex: 1 1 auto;
  }
  .charset {
    flex: 1 1 8em;
  }
  .message {
    min-height: 1.2em;
    opacity: 0.8;
  }
  .message:empty {
    display: none;
  }
  .cells {
    padding: 0 1em 1em 1em;
  }
  glyph-cell-view {
    display: block;
    height: auto;
  }
  .fallback button {
    margin: 0.1em;
  }
`;

// Shown next to the pointer while a glyph is dragged over the canvas
const DRAG_GHOST_STYLE = `
  position: fixed;
  z-index: 10000;
  pointer-events: none;
  padding: 0.2em 0.5em;
  border-radius: 4px;
  background: var(--fontra-red-color, #e33);
  color: white;
  font-size: 0.9rem;
  white-space: nowrap;
`;

const DRAG_THRESHOLD = 4; // pixels before a mousedown becomes a drag

const IDENTITY = {
  translateX: 0,
  translateY: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  skewY: 0,
  tCenterX: 0,
  tCenterY: 0,
};

function insideRect(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch (error) {
    return {};
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    // private mode: settings aren't kept
  }
}

function codePointFromGlyphName(glyphName) {
  const match = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(glyphName || "");
  return match ? parseInt(match[1] || match[2], 16) : undefined;
}

// "_comp_L.uni6728" -> {char: "木", position: "L"}
function parseComponentGlyphName(glyphName) {
  const match = /^_comp(?:_([A-Z]+))?\.(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(
    glyphName || ""
  );
  if (!match) {
    return null;
  }
  return {
    char: String.fromCodePoint(parseInt(match[2] || match[3], 16)),
    position: match[1] || "",
  };
}

function hasDrawing(varGlyph) {
  return Object.values(varGlyph?.layers || {}).some(
    (layer) => layer.glyph?.path?.numPoints > 0 || layer.glyph?.components?.length > 0
  );
}

function throttle(func, ms) {
  let timer = null;
  return () => {
    if (timer) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      func();
    }, ms);
  };
}

export class SplitziPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setup(editor, pluginPath) {
    this.editor = editor;
    this.fontController = editor.fontController;
    this.pluginPath = pluginPath;
    this.identifier = "splitzi";
    this.iconPath = new URL("./images/splitzi.svg", import.meta.url).href;
    this.settings = {
      region: ".",
      depth: DEPTH_DIRECT,
      charset: CHARSET_FONT,
      ...loadSettings(),
    };
    this.visible = false;
    this.data = null;
    this.charsets = [];
    this.partIndexes = new Map(); // depth -> index
    this.build();

    const throttledUpdate = throttle(() => this.update(), 100);
    editor.sceneSettingsController.addKeyListener(["selectedGlyphName"], () => {
      this.setMessage(""); // the last action's message is about the previous glyph
      if (this.visible) {
        throttledUpdate();
      }
    });
    this.fontController.addChangeListener({ glyphMap: null }, () => {
      this.partIndexes.clear(); // characters were added or removed
      if (this.visible) {
        throttledUpdate();
      }
    });
    return this;
  }

  build() {
    const regionOptions = REGIONS.map(
      (region) => `<option value="${region}">${t.regions[region]}</option>`
    ).join("");
    this.shadowRoot.innerHTML = `
      <style>${styles}</style>
      <div class="controls">
        <div class="title"></div>
        <div class="hint"></div>
        <div class="row">
          <label>${t.region} <select class="region">${regionOptions}</select></label>
          <label>${t.depth}
            <select class="depth">
              <option value="${DEPTH_DIRECT}">${t.depthDirect}</option>
              <option value="${DEPTH_ROOTS}">${t.depthRoots}</option>
            </select>
          </label>
        </div>
        <div class="row">
          <label class="charset-label" title="${t.charsetTitle}">${t.charset}
            <select class="charset">
              <option value="${CHARSET_FONT}">${t.inFont}</option>
            </select>
          </label>
        </div>
        <div class="row">
          <button class="make-components" title="${t.makeComponentsTitle}">${t.makeComponents}</button>
        </div>
        <div class="message"></div>
      </div>
      <div class="cells"></div>
    `;
    const $ = (selector) => this.shadowRoot.querySelector(selector);
    this.elements = {
      title: $(".title"),
      hint: $(".hint"),
      region: $(".region"),
      depth: $(".depth"),
      makeComponents: $(".make-components"),
      charset: $(".charset"),
      message: $(".message"),
      cells: $(".cells"),
    };
    const e = this.elements;
    e.region.value = this.settings.region;
    e.depth.value = this.settings.depth;
    e.region.onchange = () => this.changeSetting("region", e.region.value);
    e.depth.onchange = () => this.changeSetting("depth", e.depth.value);
    e.charset.onchange = () => this.changeSetting("charset", e.charset.value);
    e.makeComponents.onclick = () => this.makeComponents();

    const CellView = customElements.get("glyph-cell-view");
    if (CellView) {
      this.cellView = new CellView(this.fontController, this.editor.sceneSettingsController, {
        glyphSelectionKey: "splitziGlyphSelection",
        closedGlyphSectionsKey: "splitziClosedGlyphSections",
      });
      this.cellView.onOpenSelectedGlyphs = (event) => this.openSelectedGlyphs(event);
      this.cellView.onCellContextMenu = (event, glyphCell) =>
        this.showCellMenu(event, this.cellGlyphNames(glyphCell));
      // drag a cell onto the canvas to add it as a component
      this.cellView.addEventListener("mousedown", (event) => {
        const cell = event.composedPath().find((el) => el.localName === "glyph-cell");
        if (cell) {
          this.startDrag(event, () => this.cellGlyphNames(cell));
        }
      });
      // One scrollbar for the whole panel: the sections grow to their full
      // height instead of each scrolling on its own.
      this.cellView.accordion?.appendStyle?.(`
        :host { height: auto; }
        .ui-accordion-contents { height: auto; }
        .ui-accordion-item-content,
        .font-overview-accordion-item { height: auto; overflow: visible; }
      `);
      e.cells.appendChild(this.cellView);
    } else {
      this.fallback = document.createElement("div");
      this.fallback.className = "fallback";
      e.cells.appendChild(this.fallback);
    }
  }

  changeSetting(key, value, refresh = true) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (key === "region" || key === "depth" || key === "charset") {
      this.partIndexes.clear();
    }
    if (refresh) {
      this.update();
    }
  }

  get splitOptions() {
    return { region: this.settings.region, depth: this.settings.depth };
  }

  async toggle(on) {
    this.visible = on;
    if (on) {
      await this.update();
    }
  }

  async loadData() {
    if (!this.dataPromise) {
      this.dataPromise = (async () => {
        const [ids, charsets] = await Promise.all(
          ["ids.json", "charsets.json"].map(async (name) => {
            const response = await fetch(new URL(`./data/${name}`, import.meta.url));
            if (!response.ok) {
              throw new Error(`${name}: ${response.status}`);
            }
            return response.json();
          })
        );
        this.data = new SplitData(ids);
        this.charsets = charsets.sets;
        const e = this.elements;
        for (const set of this.charsets) {
          const option = document.createElement("option");
          option.value = set.id;
          option.textContent = t === TEXT.zh ? set.labelZh : set.label;
          e.charset.appendChild(option);
        }
        if (!this.charsets.some((set) => set.id === this.settings.charset)) {
          this.settings.charset = CHARSET_FONT;
        }
        e.charset.value = this.settings.charset;
      })();
    }
    return this.dataPromise;
  }

  setMessage(text) {
    this.elements.message.textContent = text || "";
  }

  // --- font characters -----------------------------------------------------------

  // The CJK characters of the font that are in the data: char -> glyph name.
  fontCharacters() {
    const result = new Map();
    for (const [codePoint, glyphName] of Object.entries(this.fontController.characterMap)) {
      const char = String.fromCodePoint(Number(codePoint));
      if (this.data.has(char)) {
        result.set(char, glyphName);
      }
    }
    return result;
  }

  // The characters to list: the font's, or the chosen set's (drawn or not).
  listedCharacters() {
    const set = this.charsets.find((set) => set.id === this.settings.charset);
    if (!set) {
      return [...this.fontCharacters().keys()];
    }
    return [...set.chars].filter((char) => this.data.has(char));
  }

  getPartIndex(depth = this.settings.depth) {
    const options = { ...this.splitOptions, depth };
    if (!this.partIndexes.has(depth)) {
      this.partIndexes.set(depth, buildPartIndex(this.data, this.listedCharacters(), options));
    }
    return this.partIndexes.get(depth);
  }

  charGlyphInfo(char) {
    const codePoint = char.codePointAt(0);
    return {
      glyphName: this.fontController.characterMap[codePoint] || unicodeName(codePoint),
      codePoints: [codePoint],
    };
  }

  selectedCharacter() {
    const glyphName = this.editor.sceneSettings.selectedGlyphName;
    if (!glyphName) {
      return { glyphName };
    }
    // A glyph can have several code points: 林 is U+6797 and also the
    // compatibility ideograph U+F9E1. Use the first that is in the data.
    const codePoints = [
      ...(this.fontController.glyphMap[glyphName] || []),
      codePointFromGlyphName(glyphName),
    ].filter((codePoint) => codePoint !== undefined);
    const char = codePoints
      .map((codePoint) => String.fromCodePoint(codePoint))
      .find((char) => this.data.has(char));
    return { glyphName, char };
  }

  // "glyph name (char) [root]"; a component glyph gets no [root]
  setTitle(glyphName, char, markRoot = true) {
    const isRoot = markRoot && char && this.data.has(char) && this.data.isRoot(char);
    this.elements.title.textContent =
      glyphName + (char ? ` (${char})` : "") + (isRoot ? ` [${t.root}]` : "");
  }

  // The component glyphs of a character, all positions: the ones the font
  // has and the ones the listed characters use, position-less first.
  componentVariants(char) {
    const order = ["", "L", "R", "T", "B", "SO", "SI"];
    const names = new Set();
    const candidates = [
      ...Object.keys(this.fontController.glyphMap),
      ...this.getPartIndex().keys(),
    ];
    for (const name of candidates) {
      if (parseComponentGlyphName(name)?.char === char) {
        names.add(name);
      }
    }
    const rank = (name) => {
      const index = order.indexOf(parseComponentGlyphName(name).position);
      return index < 0 ? order.length : index;
    };
    return [...names].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  }

  // The same list for a character and each of its component glyphs: the
  // character, then its components in every position.
  variantsSection(char) {
    return {
      label: t.variants(char),
      glyphs: [
        this.charGlyphInfo(char),
        ...this.componentVariants(char).map((name) => ({ glyphName: name, codePoints: [] })),
      ],
    };
  }

  // only when the character has component glyphs
  pushVariants(sections, char) {
    if (this.componentVariants(char).length) {
      sections.push(this.variantsSection(char));
    }
  }

  positionLabel(position) {
    return position ? t.positions[position] || position : "";
  }

  // --- display -------------------------------------------------------------------

  async update() {
    const e = this.elements;
    if (!this.data) {
      e.title.textContent = t.loading;
      try {
        await this.loadData();
      } catch (error) {
        e.title.textContent = t.loadFailed + error.message;
        return;
      }
    }
    const { glyphName, char } = this.selectedCharacter();
    const component = parseComponentGlyphName(glyphName);
    const sections = [];
    e.hint.textContent = "";

    if (component) {
      // a component glyph: its character and its other positions, then the
      // listed characters that use this component
      this.setTitle(glyphName, component.char, false);
      sections.push(this.variantsSection(component.char));
      const partIndex = this.getPartIndex();
      const names = component.position
        ? [glyphName]
        : // position-less: used for every position
          [...partIndex.keys()].filter((name) => parseComponentGlyphName(name)?.char === component.char);
      const chars = [...new Set(names.flatMap((name) => partIndex.get(name) || []))];
      sections.push({
        label: t.usedBy(component.char, this.positionLabel(component.position)),
        glyphs: chars.map((c) => this.charGlyphInfo(c)),
      });
    } else if (!glyphName) {
      e.title.textContent = t.noGlyph;
    } else if (!char) {
      this.setTitle(glyphName);
      e.hint.textContent = t.noChar;
    } else if (this.data.isRoot(char)) {
      // a root. Direct parts: the characters it is a direct part of, per
      // position. Down to roots: the characters that have it further down
      // only (more than one layer), all positions together.
      const showDirect = this.settings.depth !== DEPTH_ROOTS;
      this.setTitle(glyphName, char);
      this.pushVariants(sections, char);
      const partIndex = this.getPartIndex(DEPTH_DIRECT);
      const order = ["L", "R", "T", "B", "SO", "SI", ""];
      const names = [...partIndex.keys()]
        .map((name) => [name, parseComponentGlyphName(name)])
        .filter(([, comp]) => comp?.char === char)
        .sort(([, a], [, b]) => order.indexOf(a.position) - order.indexOf(b.position));
      const direct = new Set([char]);
      for (const [name, comp] of names) {
        const chars = partIndex.get(name).filter((c) => c !== char);
        chars.forEach((c) => direct.add(c));
        if (showDirect) {
          sections.push({
            label: t.usedBy(char, this.positionLabel(comp.position)),
            glyphs: chars.map((c) => this.charGlyphInfo(c)),
          });
        }
      }
      const rootsIndex = showDirect ? new Map() : this.getPartIndex(DEPTH_ROOTS);
      const deeper = new Set();
      for (const [name, chars] of rootsIndex) {
        if (parseComponentGlyphName(name)?.char === char) {
          chars.filter((c) => !direct.has(c)).forEach((c) => deeper.add(c));
        }
      }
      if (!showDirect && deeper.size) {
        const sorted = [...deeper].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
        sections.push({
          label: t.usedBy(char, t.deeper),
          glyphs: sorted.map((c) => this.charGlyphInfo(c)),
        });
      }
    } else {
      this.setTitle(glyphName, char);
      this.pushVariants(sections, char);
      const glyphMap = this.fontController.glyphMap;
      const parts = this.data.parts(char, this.splitOptions);
      sections.push({
        label: t.parts,
        glyphs: parts.map((part) => ({
          glyphName: existingComponentGlyph(part, glyphMap) || part.name,
          codePoints: [],
        })),
      });
      for (const { part, chars } of siblings(
        this.data,
        char,
        this.getPartIndex(),
        this.splitOptions
      )) {
        sections.push({
          label: t.with(part.char, this.positionLabel(part.position)),
          glyphs: chars.map((c) => this.charGlyphInfo(c)),
        });
      }
    }
    this.showSections(sections);
  }

  showSections(sections) {
    if (this.cellView) {
      this.cellView.setGlyphSections(sections, true);
      return;
    }
    // fallback: plain buttons
    this.fallback.innerHTML = "";
    for (const section of sections) {
      const title = document.createElement("div");
      title.textContent = `${section.label} (${section.glyphs.length})`;
      this.fallback.appendChild(title);
      for (const info of section.glyphs) {
        const button = document.createElement("button");
        button.textContent = info.codePoints.length
          ? String.fromCodePoint(info.codePoints[0])
          : info.glyphName;
        button.title = info.glyphName;
        button.ondblclick = (event) => this.insertGlyphs([info], event.altKey);
        button.oncontextmenu = (event) => this.showCellMenu(event, [info.glyphName]);
        button.onmousedown = (event) => this.startDrag(event, () => [info.glyphName]);
        this.fallback.appendChild(button);
      }
    }
  }

  openSelectedGlyphs(event) {
    const infos = this.cellView.getSelectedGlyphInfo(true);
    if (infos.length) {
      this.insertGlyphs(infos, event.altKey);
    }
  }

  // Like the Related Glyphs panel: replace the selected glyph, or with Alt
  // insert after it. With no glyph selected, show the glyphs as the text.
  insertGlyphs(infos, insertAfter = false) {
    const glyphInfos = infos.map((info) => ({
      glyphName: info.glyphName,
      character: info.codePoints?.length ? String.fromCodePoint(info.codePoints[0]) : undefined,
    }));
    if (this.editor.sceneSettings.selectedGlyph) {
      this.editor.insertGlyphInfos(glyphInfos, insertAfter ? 1 : 0, !insertAfter);
    } else {
      this.editor.sceneSettings.text = glyphInfos
        .map((info) => info.character || `/${info.glyphName} `)
        .join("");
    }
  }

  // --- add as component: right-click menu and drag to the canvas -----------------

  // The cell's glyph, or all selected glyphs if the cell is one of them
  cellGlyphNames(glyphCell) {
    const selected = this.cellView.getSelectedGlyphInfo(true).map((info) => info.glyphName);
    return selected.includes(glyphCell.glyphName) ? selected : [glyphCell.glyphName];
  }

  // Fontra's own context menu ("menu-panel" is a registered element)
  showCellMenu(event, glyphNames) {
    const MenuPanel = customElements.get("menu-panel");
    if (!MenuPanel || !glyphNames.length) {
      return;
    }
    event.preventDefault();
    const infos = glyphNames.map((glyphName) => ({
      glyphName,
      codePoints: this.fontController.glyphMap[glyphName] || [],
    }));
    const hasGlyph = () => this.editor.sceneSettings.selectedGlyph !== undefined;
    const items = [
      {
        title: t.addComponent,
        enabled: () => this.canAddComponents(),
        callback: () => this.addComponents(glyphNames),
      },
      { title: "-" },
      {
        title: t.previewGlyph,
        enabled: hasGlyph,
        callback: () => this.insertGlyphs(infos, false),
      },
      {
        title: t.insertAfter,
        enabled: hasGlyph,
        callback: () => this.insertGlyphs(infos, true),
      },
    ];
    MenuPanel.closeMenuPanels?.({});
    const { left, top } = document.body.getBoundingClientRect();
    const position = { x: event.clientX + 1 - left, y: event.clientY - 1 - top };
    document.body.appendChild(new MenuPanel(items, { position }));
  }

  // Press on a cell and drag it onto the canvas: on release over the canvas,
  // the glyph(s) are added as components to the selected glyph.
  startDrag(event, getGlyphNames) {
    if (event.button !== 0) {
      return;
    }
    const start = { x: event.clientX, y: event.clientY };
    let glyphNames = null;
    let ghost = null;
    const overCanvas = (e) => {
      const canvas = this.editor.canvasController?.canvas;
      return (
        !!canvas &&
        !insideRect(this.getBoundingClientRect(), e.clientX, e.clientY) &&
        insideRect(canvas.getBoundingClientRect(), e.clientX, e.clientY)
      );
    };
    const onMove = (e) => {
      if (!glyphNames) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) {
          return;
        }
        glyphNames = getGlyphNames();
        ghost = document.createElement("div");
        ghost.style.cssText = DRAG_GHOST_STYLE;
        ghost.textContent = glyphNames.join(" ");
        document.body.appendChild(ghost);
      }
      const over = overCanvas(e);
      ghost.style.left = `${e.clientX + 12}px`;
      ghost.style.top = `${e.clientY + 12}px`;
      // only shown over the canvas, where a drop does something
      ghost.style.display = over ? "" : "none";
      document.body.style.cursor = over ? "copy" : "";
    };
    const onUp = (e) => {
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseup", onUp, true);
      ghost?.remove();
      document.body.style.cursor = "";
      if (glyphNames && overCanvas(e)) {
        this.addComponents(glyphNames);
      }
    };
    window.addEventListener("mousemove", onMove, true);
    window.addEventListener("mouseup", onUp, true);
  }

  canAddComponents() {
    return this.editor.canEditGlyph
      ? this.editor.canEditGlyph()
      : !!this.editor.sceneSettings.selectedGlyph && !this.fontController.readOnly;
  }

  // Add glyphs as components to the selected glyph, in all its editing layers,
  // untransformed (component glyphs are drawn in place), like Fontra's Add
  // Component. Glyphs that don't exist, or that contain the target, are skipped.
  async addComponents(glyphNames) {
    if (!this.canAddComponents()) {
      this.setMessage(t.noTarget);
      return;
    }
    const target = this.editor.sceneSettings.selectedGlyphName;
    const components = [];
    const missing = [];
    const cyclic = [];
    for (const name of glyphNames) {
      const base =
        name in this.fontController.glyphMap ? await this.fontController.getGlyph(name) : null;
      if (!base) {
        missing.push(name);
        continue;
      }
      if (name === target || (await base.getGlyphDependenciesDeep()).has(target)) {
        cyclic.push(name);
        continue;
      }
      components.push({
        name,
        transformation: { ...IDENTITY },
        location: Object.fromEntries(
          (base.glyph.axes || []).map((axis) => [axis.name, axis.defaultValue])
        ),
        customData: {},
      });
    }
    if (components.length) {
      const sceneController = this.editor.sceneController;
      const instance = this.editor.sceneModel.getSelectedPositionedGlyph().glyph.instance;
      const first = instance.components.length;
      await sceneController.editLayersAndRecordChanges((layerGlyphs) => {
        for (const layerGlyph of Object.values(layerGlyphs)) {
          for (const component of components) {
            layerGlyph.components.push(structuredClone(component));
          }
        }
        sceneController.selection = new Set(
          components.map((_, i) => `component/${first + i}`)
        );
        return t.addComponent;
      });
    }
    const messages = [];
    if (components.length) {
      messages.push(t.added(components.length, target));
    }
    if (missing.length) {
      messages.push(t.missing(missing.join(" ")));
    }
    if (cyclic.length) {
      messages.push(t.cyclic(cyclic.join(" ")));
    }
    this.setMessage(messages.join(" "));
  }

  // --- actions -------------------------------------------------------------------

  async makeComponents() {
    if (!this.data) {
      return;
    }
    if (this.fontController.readOnly) {
      this.setMessage(t.readOnly);
      return;
    }
    const { char } = this.selectedCharacter();
    if (!char) {
      return;
    }
    const glyphMap = this.fontController.glyphMap;
    let created = 0;
    const notDrawn = [];
    for (const part of this.data.parts(char, this.splitOptions)) {
      if (existingComponentGlyph(part, glyphMap)) {
        continue;
      }
      const sourceName = this.fontController.characterMap[part.char.codePointAt(0)];
      const source = sourceName ? await this.fontController.getGlyph(sourceName) : null;
      if (!source || !hasDrawing(source.glyph)) {
        notDrawn.push(part.char);
        continue;
      }
      await this.fontController.newGlyph(
        part.name,
        null,
        source.glyph,
        null,
        `${t.makeComponents} ${part.name}`
      );
      created++;
    }
    const messages = [];
    if (created) {
      messages.push(t.created(created));
    }
    if (notDrawn.length) {
      messages.push(t.notDrawn([...new Set(notDrawn)].join(" ")));
    }
    this.setMessage(messages.join(" ") || t.nothingToMake);
    await this.update();
  }
}

if (!customElements.get(PANEL_TAG)) {
  customElements.define(PANEL_TAG, SplitziPanel);
}

export function createSplitziPanel(editor, pluginPath) {
  return document.createElement(PANEL_TAG).setup(editor, pluginPath);
}

export { TEXT };
