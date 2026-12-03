// Fontra editor plug-in entry point (see plugin.json).
//
// Fontra calls init(editor, pluginPath) when the glyph editor opens. `editor`
// is the editor controller, `pluginPath` the plug-in's base URL without a
// trailing slash.

import { TEXT, createSplitziPanel } from "./splitzi-panel.js";

export function init(editor, pluginPath) {
  editor.addSidebarPanel(createSplitziPanel(editor, pluginPath), "right");
  const tab = document.querySelector(`.sidebar-tab[data-sidebar-name="splitzi"]`);
  if (tab) {
    const zh = (navigator.language || "").toLowerCase().startsWith("zh");
    tab.title = zh ? TEXT.zh.title : TEXT.en.title;
  }
}
