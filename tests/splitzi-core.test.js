import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import {
  DEPTH_ROOTS,
  SplitData,
  buildPartIndex,
  chooseSequence,
  componentGlyphName,
  existingComponentGlyph,
  parseIDS,
  siblings,
  unicodeName,
} from "../src/fontra_splitzi/plugin/splitzi-core.js";

const realData = new SplitData(
  JSON.parse(
    readFileSync(new URL("../src/fontra_splitzi/plugin/data/ids.json", import.meta.url), "utf8")
  )
);
const names = (parts) => parts.map((p) => p.name);

describe("IDS", () => {
  test("parse", () => {
    assert.deepEqual(parseIDS("⿰木目"), { idc: "⿰", children: ["木", "目"] });
    assert.deepEqual(parseIDS("⿻亅⿱#(丿𠃊)八"), {
      idc: "⿻",
      children: ["亅", { idc: "⿱", children: [{ chain: "(丿𠃊)" }, "八"] }],
    });
    assert.deepEqual(parseIDS("⿰口𠤎"), { idc: "⿰", children: ["口", "𠤎"] });
    assert.throws(() => parseIDS("⿰木"));
    assert.throws(() => parseIDS("⿰木目心"));
  });

  test("choose the sequence for a region", () => {
    const entry = { ids: ["⿰口𠤎", ["⿰口七", "V"], ["⿰口匕", "J,T"]] };
    assert.equal(chooseSequence(entry), "⿰口𠤎");
    assert.equal(chooseSequence(entry, "V"), "⿰口七");
    assert.equal(chooseSequence(entry, "T"), "⿰口匕");
    assert.equal(chooseSequence(entry, "K"), "⿰口𠤎");
    assert.equal(chooseSequence({ ids: [["⿱亚日", "J"]] }), "⿱亚日");
    assert.equal(chooseSequence({ root: true }), null);
  });
});

describe("glyph names", () => {
  test("uni / u names", () => {
    assert.equal(unicodeName(0x4ebb), "uni4EBB");
    assert.equal(unicodeName(0x20b9f), "u20B9F");
    assert.equal(componentGlyphName("亻", "L"), "_comp_L.uni4EBB");
    assert.equal(componentGlyphName("𠂉", "T"), "_comp_T.u20089");
    assert.equal(componentGlyphName("木"), "_comp.uni6728");
  });

  test("existing glyph: positioned, then position-less", () => {
    const part = { char: "木", position: "L", name: "_comp_L.uni6728" };
    assert.equal(existingComponentGlyph(part, { "_comp_L.uni6728": [] }), "_comp_L.uni6728");
    assert.equal(existingComponentGlyph(part, { "_comp.uni6728": [] }), "_comp.uni6728");
    assert.equal(existingComponentGlyph(part, {}), null);
  });
});

describe("parts", () => {
  const data = new SplitData({
    chars: {
      木: { root: true },
      目: { ids: ["⿴囗三"] },
      囗: { root: true },
      三: { root: true },
      相: { ids: ["⿰木目"] },
      心: { root: true },
      想: { ids: ["⿱相心"] },
      林: { ids: ["⿰木木"] },
      街: { ids: ["⿲彳圭亍"] },
      鷹: { ids: [["⿸䧹鳥", ".,J"]] },
      乐: { ids: ["⿻亅⿱#(丿𠃊)八"] },
      謝: { ids: ["⿰言⿰身寸"] },
      甲: { ids: ["⿰乙丙"] },
      乙: { ids: ["⿰甲丙"] },
    },
  });

  test("direct parts with positions", () => {
    assert.deepEqual(names(data.parts("相")), ["_comp_L.uni6728", "_comp_R.uni76EE"]);
    assert.deepEqual(names(data.parts("想")), ["_comp_T.uni76F8", "_comp_B.uni5FC3"]);
    // the same component twice is listed once
    assert.deepEqual(names(data.parts("林")), ["_comp_L.uni6728", "_comp_R.uni6728"]);
    // ⿲: the middle part has no position
    assert.deepEqual(names(data.parts("街")), [
      "_comp_L.uni5F73",
      "_comp.uni572D",
      "_comp_R.uni4E8D",
    ]);
    assert.deepEqual(names(data.parts("鷹")), ["_comp_SO.uni49F9", "_comp_SI.uni9CE5"]);
    // ⿻: no positions; stroke chains are skipped
    assert.deepEqual(names(data.parts("乐")), ["_comp.uni4E85", "_comp_B.uni516B"]);
    // nested structure without a character: the innermost position wins
    assert.deepEqual(names(data.parts("謝")), [
      "_comp_L.uni8A00",
      "_comp_L.uni8EAB",
      "_comp_R.uni5BF8",
    ]);
  });

  test("roots have no parts", () => {
    assert.deepEqual(data.parts("木"), []);
    assert.deepEqual(data.parts("未知"), []);
  });

  test("broken down to roots", () => {
    assert.deepEqual(names(data.parts("想", { depth: DEPTH_ROOTS })), [
      "_comp_L.uni6728",
      "_comp_SO.uni56D7",
      "_comp_SI.uni4E09",
      "_comp_B.uni5FC3",
    ]);
  });

  test("a loop doesn't hang", () => {
    const parts = names(data.parts("甲", { depth: DEPTH_ROOTS }));
    assert.ok(parts.length > 0);
  });
});

describe("siblings", () => {
  const data = new SplitData({
    chars: {
      木: { root: true },
      口: { root: true },
      亻: { root: true },
      目: { root: true },
      寸: { root: true },
      相: { ids: ["⿰木目"] },
      林: { ids: ["⿰木木"] },
      杏: { ids: ["⿱木口"] },
      村: { ids: ["⿰木寸"] },
      休: { ids: ["⿰亻木"] },
      付: { ids: ["⿰亻寸"] },
      仁: { ids: ["⿰亻二"] },
      二: { root: true },
      叮: { ids: ["⿰口丁"] },
      丁: { root: true },
    },
  });

  test("siblings share a component at the same position", () => {
    const index = buildPartIndex(data, ["相", "林", "杏", "村", "休"], {});
    const result = siblings(data, "相", index, {});
    assert.deepEqual(
      result.map(({ part, chars }) => [part.name, chars]),
      [
        ["_comp_L.uni6728", ["林", "村"]], // 杏 has 木 on top, 休 on the right
        ["_comp_R.uni76EE", []],
      ]
    );
  });
});

describe("real data", () => {
  test("examples", () => {
    assert.deepEqual(names(realData.parts("鷹")), ["_comp_SO.uni49F9", "_comp_SI.uni9CE5"]);
    assert.deepEqual(names(realData.parts("想")), ["_comp_T.uni76F8", "_comp_B.uni5FC3"]);
    assert.deepEqual(names(realData.parts("亿")), ["_comp_L.uni4EBB", "_comp_R.uni4E59"]);
    assert.deepEqual(realData.parts("口"), []);
    const deep = names(realData.parts("想", { depth: DEPTH_ROOTS }));
    assert.ok(deep.includes("_comp_L.uni6728") && deep.includes("_comp_B.uni5FC3"), deep);
  });

  test("every character splits without errors", () => {
    let count = 0;
    for (const char of Object.keys(realData.chars)) {
      realData.parts(char, { depth: DEPTH_ROOTS });
      count++;
    }
    assert.ok(count > 100000);
  });
});
